/**
 * Photo viewer — the screen the product is actually about.
 *
 * Shows one scene photo at a time, with the four time slots as swipeable
 * "pages" (plus a custom slot holding an AI-generated photo), an EXIF badge
 * overlaying it, and a bottom-sheet editor for device / location.
 */
import { t, getLang, pickLang } from '../services/i18n.js'
import { SLOT_KEYS, getCurrentSlot } from '../services/time.js'
import { scenePhotoUrl, resolveScenePhoto, preloadImage, PLACEHOLDER_PHOTO } from '../services/photo.js'
import { DEVICE_BRANDS, BRAND_NAMES, brandForModel } from '../data/devices.js'
import { esc } from '../utils/html.js'

/** Slot key that holds a photo produced by the "make your own" flow. */
export const CUSTOM_SLOT = '__custom__'
const PROBE_CACHE = new Map()

export class PhotoViewer {
  constructor(el, { compact = false } = {}) {
    this.el = el
    // Compact = the photo lives inside a chat bubble: no scene title and no
    // "make your own" pill, because the bubble owns those affordances.
    this.compact = compact
    this.scene = null
    this.sceneId = null
    this.currentSlot = null
    this.slotIndex = 0
    this.availableSlots = []
    this.lang = getLang()
    this._loadId = 0
    this._generatedImageUrl = null
    this._exifDevice = null
    this._exifLocation = null
    this._exifEditorOpen = false
    this._swipe = { startX: 0, startY: 0, dx: 0, active: false, cancelled: false, startTime: 0, locked: false }
    this._animating = false
  }

  /** Show `scene` starting at `primarySlot` (usually the current time slot). */
  async load(scene, primarySlot) {
    this.scene = scene
    this.sceneId = scene.id
    this.currentSlot = primarySlot
    this._generatedImageUrl = null
    this._closeExifEditor()
    const loadId = ++this._loadId
    this.renderPhoto(scenePhotoUrl(scene.id, primarySlot), loadId)
    this._emitAtmosphere()
  }

  setLang(lang) {
    this.lang = lang
    if (!this.scene || this.compact) return
    const nameEl = this.el.querySelector('.scene-name')
    if (nameEl) nameEl.textContent = pickLang(this.scene.names, this.lang)
    const btnLabel = this.el.querySelector('.ai-gen-btn span')
    if (btnLabel) btnLabel.textContent = t('upload.btn')
  }

  /* ------------------------------------------------------------------ render */

  renderPhoto(src, loadId) {
    const name = this.scene ? pickLang(this.scene.names, this.lang) : ''
    const emoji = this.scene ? this.scene.emoji : ''
    const badge = this.scene ? this._exifBadgeHtml() : ''

    const overlay = this.compact
      ? `<div class="time-indicators time-indicators-floating">${this._dotsHtml()}</div>`
      : `
        <div class="scene-overlay">
          <div class="scene-info">
            <span class="scene-emoji">${esc(emoji)}</span>
            <span class="scene-name">${esc(name)}</span>
          </div>
          <div class="overlay-bottom-row">
            <div class="time-indicators">${this._dotsHtml()}</div>
            <button class="ai-gen-btn" type="button">
              <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
              <span>${esc(t('upload.btn'))}</span>
            </button>
          </div>
        </div>`

    this.el.innerHTML = `
      <div class="photo-frame">
        <img class="photo-img" src="${esc(src)}" alt="Scene photo" draggable="false" fetchpriority="high" />
        ${badge}
        ${overlay}
      </div>
    `

    const frame = this.el.querySelector('.photo-frame')
    const img = this.el.querySelector('.photo-img')

    frame.addEventListener('pointerdown', (e) => this._onSwipeStart(e))
    frame.addEventListener('pointermove', (e) => this._onSwipeMove(e))
    frame.addEventListener('pointerup', () => this._onSwipeEnd())
    frame.addEventListener('pointercancel', () => this._onSwipeEnd())

    frame.querySelector('.ai-gen-btn')?.addEventListener('click', (e) => {
      e.stopPropagation()
      this.el.dispatchEvent(new CustomEvent('camera-request', { bubbles: true }))
    })

    const badgeEl = frame.querySelector('.exif-badge')
    if (badgeEl) {
      badgeEl.addEventListener('pointerdown', (e) => e.stopPropagation())
      badgeEl.addEventListener('click', (e) => {
        e.stopPropagation()
        this._toggleExifEditor()
      })
    }

    img.onload = async () => {
      if (loadId !== this._loadId) return
      await this._probeSlots(this.sceneId)
      if (loadId !== this._loadId) return
      this._preloadOtherSlots()
    }
    img.onerror = async () => {
      if (loadId !== this._loadId) return
      const fallback = await resolveScenePhoto(this.sceneId, this.currentSlot)
      if (loadId !== this._loadId) return
      img.onerror = null
      img.src = fallback
      await this._probeSlots(this.sceneId)
      if (loadId !== this._loadId) return
      this._preloadOtherSlots()
    }
  }

  renderLoading() {
    this.el.innerHTML = `<div class="photo-frame"><div class="photo-skeleton"></div></div>`
  }

  renderEmpty(text) {
    this.el.innerHTML = `
      <div class="photo-frame photo-empty">
        <div class="photo-empty-icon">📷</div>
        <div class="photo-empty-text">${esc(text)}</div>
      </div>
    `
  }

  _dotsHtml() {
    let html = ''
    if (this._generatedImageUrl) {
      const active = this.currentSlot === CUSTOM_SLOT ? ' active' : ''
      html += `<div class="time-dot custom-dot${active}" data-slot="${CUSTOM_SLOT}"></div>`
    }
    html += SLOT_KEYS.map(
      (slot) => `<div class="time-dot${slot === this.currentSlot ? ' active' : ''}" data-slot="${slot}"></div>`,
    ).join('')
    return html
  }

  _updateTimeDots() {
    const el = this.el.querySelector('.time-indicators')
    if (el) el.innerHTML = this._dotsHtml()
  }

  /* -------------------------------------------------------------- exif badge */

  _exifBadgeHtml() {
    const loc = this._exifLocation || this.scene.gps
    const time = this._clockString()
    const device = this._exifDevice || this._guessDeviceShort()
    return `
      <div class="exif-badge" style="pointer-events: auto; cursor: pointer;">
        <div class="exif-line"><span class="exif-icon">📍</span><span class="exif-val-loc">${esc(formatLatLng(loc))}</span></div>
        <div class="exif-line"><span class="exif-val-dev">${esc(device)}</span></div>
        <div class="exif-line"><span class="exif-val-time">${esc(time)}</span></div>
      </div>
    `
  }

  _updateExifBadge() {
    const badge = this.el.querySelector('.exif-badge')
    if (!badge) return
    const loc = this._exifLocation || this.scene.gps
    const set = (sel, value) => {
      const node = badge.querySelector(sel)
      if (node) node.textContent = value
    }
    set('.exif-val-loc', formatLatLng(loc))
    set('.exif-val-dev', this._exifDevice || this._guessDeviceShort())
    set('.exif-val-time', this._clockString())
  }

  _clockString(now = new Date()) {
    const p = (n) => String(n).padStart(2, '0')
    return `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`
  }

  _guessDeviceShort() {
    const ua = navigator.userAgent
    if (/iPhone/.test(ua)) return 'iPhone 15 Pro'
    if (/Huawei|HUAWEI/.test(ua)) return 'P60 Pro'
    if (/Xiaomi|Redmi/.test(ua)) return 'Xiaomi 14'
    if (/Samsung/.test(ua)) return 'Galaxy S24'
    if (/Pixel/.test(ua)) return 'Pixel 8 Pro'
    return 'iPhone 15'
  }

  /** What the save button should bake into the JPEG. */
  getExifSettings() {
    return {
      device: this._exifDevice || this._guessDeviceShort(),
      gps: this._exifLocation || (this.scene ? this.scene.gps : null),
      time: new Date(),
    }
  }

  /* -------------------------------------------------------------- exif editor */

  _toggleExifEditor() {
    if (this._exifEditorOpen) this._closeExifEditor()
    else this._openExifEditor()
  }

  _openExifEditor() {
    this._exifEditorOpen = true
    document.querySelector('.exif-editor')?.remove()

    const loc = this._exifLocation || this.scene.gps
    const device = this._exifDevice || this._guessDeviceShort()
    const brand = brandForModel(device)
    const brandOptions = BRAND_NAMES.map(
      (b) => `<option value="${esc(b)}"${b === brand ? ' selected' : ''}>${esc(b)}</option>`,
    ).join('')
    const modelOptions = DEVICE_BRANDS[brand]
      .map((m) => `<option value="${esc(m)}"${m === device ? ' selected' : ''}>${esc(m)}</option>`)
      .join('')

    const sheet = document.createElement('div')
    sheet.className = 'exif-editor'
    sheet.innerHTML = `
      <div class="exif-editor-backdrop"></div>
      <div class="exif-editor-sheet">
        <div class="exif-editor-handle"><div class="exif-editor-handle-bar"></div></div>
        <div class="exif-editor-title">${esc(t('exif.title'))}</div>
        <div class="exif-editor-section">
          <div class="exif-editor-label">${esc(t('exif.device'))}</div>
          <div class="exif-select-row">
            <select class="exif-select exif-brand-select">${brandOptions}</select>
            <select class="exif-select exif-model-select">${modelOptions}</select>
          </div>
        </div>
        <div class="exif-editor-section">
          <div class="exif-editor-label">${esc(t('exif.location'))}</div>
          <div class="exif-loc-row">
            <input class="exif-loc-input" type="text" value="${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}" placeholder="${esc(t('exif.locPlaceholder'))}" />
            <button class="exif-loc-gps-btn" type="button" title="${esc(t('exif.gpsBtn'))}">📍</button>
          </div>
          <div class="exif-addr-row">
            <input class="exif-addr-input" type="text" placeholder="${esc(t('exif.addrPlaceholder'))}" />
            <button class="exif-addr-search-btn" type="button">${esc(t('exif.addrSearch'))}</button>
          </div>
          <div class="exif-loc-status"></div>
        </div>
        <div class="exif-editor-section">
          <div class="exif-editor-label">${esc(t('exif.time'))}</div>
          <div class="exif-time-display">${esc(new Date().toLocaleTimeString())} (${esc(t('exif.timeAuto'))})</div>
        </div>
        <button class="exif-editor-done">${esc(t('exif.done'))}</button>
      </div>
    `
    // Mounted on <body>: the photo card is a stacking context, and a sheet
    // rendered inside it would slide under the quick bar and scene grid.
    document.body.appendChild(sheet)
    requestAnimationFrame(() => {
      sheet.querySelector('.exif-editor-backdrop').classList.add('visible')
      sheet.querySelector('.exif-editor-sheet').classList.add('visible')
    })

    const brandSelect = sheet.querySelector('.exif-brand-select')
    const modelSelect = sheet.querySelector('.exif-model-select')
    const locInput = sheet.querySelector('.exif-loc-input')
    const gpsBtn = sheet.querySelector('.exif-loc-gps-btn')
    const addrInput = sheet.querySelector('.exif-addr-input')
    const addrBtn = sheet.querySelector('.exif-addr-search-btn')
    const status = sheet.querySelector('.exif-loc-status')

    const flashStatus = (text, kind, ttl) => {
      status.textContent = text
      status.className = `exif-loc-status ${kind}`
      if (ttl) setTimeout(() => (status.textContent = ''), ttl)
    }

    brandSelect.addEventListener('change', (e) => {
      e.stopPropagation()
      const models = DEVICE_BRANDS[brandSelect.value] || []
      modelSelect.innerHTML = models.map((m) => `<option value="${m}">${m}</option>`).join('')
      this._exifDevice = models[0] || null
      this._updateExifBadge()
    })

    modelSelect.addEventListener('change', (e) => {
      e.stopPropagation()
      this._exifDevice = modelSelect.value
      this._updateExifBadge()
    })

    gpsBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      if (!navigator.geolocation) {
        flashStatus(t('exif.gpsUnavail'), 'error')
        return
      }
      flashStatus(t('exif.gpsLoading'), 'loading')
      gpsBtn.disabled = true
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords
          this._exifLocation = { lat: latitude, lng: longitude }
          locInput.value = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
          flashStatus(t('exif.gpsOk'), 'success', 2000)
          gpsBtn.disabled = false
          this._updateExifBadge()
        },
        () => {
          flashStatus(t('exif.gpsFail'), 'error', 3000)
          gpsBtn.disabled = false
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      )
    })

    addrBtn.addEventListener('click', async (e) => {
      e.stopPropagation()
      const query = addrInput.value.trim()
      if (!query) return
      flashStatus(t('exif.addrSearching'), 'loading')
      addrBtn.disabled = true
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
        )
        const results = await res.json()
        if (results?.length) {
          const lat = parseFloat(results[0].lat)
          const lng = parseFloat(results[0].lon)
          this._exifLocation = { lat, lng }
          locInput.value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`
          flashStatus(results[0].display_name.substring(0, 40), 'success', 3000)
          this._updateExifBadge()
        } else {
          flashStatus(t('exif.addrNotFound'), 'error', 3000)
        }
      } catch {
        flashStatus(t('exif.addrFail'), 'error', 3000)
      }
      addrBtn.disabled = false
    })

    locInput.addEventListener('change', () => {
      const parts = locInput.value.split(',').map((s) => parseFloat(s.trim()))
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        this._exifLocation = { lat: parts[0], lng: parts[1] }
        this._updateExifBadge()
      }
    })

    sheet.querySelector('.exif-editor-done').addEventListener('click', (e) => {
      e.stopPropagation()
      this._closeExifEditor()
    })
    sheet.querySelector('.exif-editor-backdrop').addEventListener('click', () => this._closeExifEditor())
  }

  _closeExifEditor() {
    this._exifEditorOpen = false
    const sheet = document.querySelector('.exif-editor')
    if (!sheet) return
    sheet.querySelector('.exif-editor-backdrop')?.classList.remove('visible')
    sheet.querySelector('.exif-editor-sheet')?.classList.remove('visible')
    setTimeout(() => sheet.remove(), 200)
  }

  /* ------------------------------------------------------------------ swiping */

  _onSwipeStart(e) {
    if (this._animating || this._exifEditorOpen) return
    const s = this._swipe
    s.active = true
    s.cancelled = false
    s.dx = 0
    s.startX = e.clientX
    s.startY = e.clientY
    s.startTime = Date.now()
    s.locked = false
    e.target.setPointerCapture?.(e.pointerId)
    const img = this.el.querySelector('.photo-img')
    if (img) img.style.transition = 'none'
  }

  _onSwipeMove(e) {
    const s = this._swipe
    if (!s.active || s.cancelled) return
    const dx = e.clientX - s.startX
    const dy = e.clientY - s.startY

    if (!s.locked && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      s.locked = true
      // Vertical gesture: let the page scroll, do not steal it.
      if (Math.abs(dy) > Math.abs(dx)) {
        s.cancelled = true
        const img = this.el.querySelector('.photo-img')
        if (img) {
          img.style.transition = ''
          img.style.transform = ''
        }
        return
      }
    }
    if (!s.locked) return

    s.dx = dx
    const img = this.el.querySelector('.photo-img')
    if (img) img.style.transform = `translateX(${dx}px)`
  }

  _onSwipeEnd() {
    const s = this._swipe
    if (!s.active) return
    s.active = false
    if (s.cancelled) return

    const img = this.el.querySelector('.photo-img')
    const dx = s.dx
    const elapsed = Date.now() - s.startTime
    const absDx = Math.abs(dx)
    const velocity = elapsed > 0 ? absDx / elapsed : 0

    const isTap = absDx < 10 && elapsed < 300
    if (isTap) {
      if (img) {
        img.style.transition = ''
        img.style.transform = ''
      }
      return
    }

    const isFlick = absDx > 40 || (velocity > 0.25 && absDx > 15)
    if (!isFlick) {
      this._snapBack(img)
      return
    }

    const direction = dx < 0 ? 1 : -1
    const atEnd = this.slotIndex === this.availableSlots.length - 1
    const atStart = this.slotIndex === 0
    if ((direction === 1 && atEnd) || (direction === -1 && atStart)) {
      this._snapBack(img)
      return
    }

    const width = this.el.offsetWidth || 360
    this._animating = true
    if (img) {
      img.style.transition = 'transform 0.2s cubic-bezier(0.25, 1, 0.5, 1)'
      img.style.transform = `translateX(${dx < 0 ? -width : width}px)`
    }
    setTimeout(() => this._cycleSlotAnimated(direction), 180)
  }

  _snapBack(img) {
    if (!img) return
    img.style.transition = 'transform 0.25s cubic-bezier(0.25, 1, 0.5, 1)'
    img.style.transform = 'translateX(0)'
    setTimeout(() => {
      img.style.transition = ''
      img.style.transform = ''
    }, 260)
  }

  _cycleSlotAnimated(direction) {
    const next = this.slotIndex + direction
    if (next < 0 || next >= this.availableSlots.length) {
      this._animating = false
      return
    }
    this.slotIndex = next
    this.currentSlot = this.availableSlots[next]
    const isCustom = this.currentSlot === CUSTOM_SLOT
    const src = isCustom ? this._generatedImageUrl : scenePhotoUrl(this.sceneId, this.currentSlot)
    const img = this.el.querySelector('.photo-img')

    if (img) {
      const width = this.el.offsetWidth || 360
      img.style.transition = 'none'
      img.style.transform = `translateX(${direction > 0 ? width : -width}px)`
      img.src = src
      void img.offsetWidth // force reflow so the slide-in animates
      img.style.transition = 'transform 0.25s cubic-bezier(0.25, 1, 0.5, 1)'
      img.style.transform = 'translateX(0)'
      setTimeout(() => {
        img.style.transition = ''
        img.style.transform = ''
        this._animating = false
      }, 260)
    } else {
      this._animating = false
    }

    const badge = this.el.querySelector('.exif-badge')
    if (badge) badge.style.display = isCustom ? 'none' : ''
    this._updateTimeDots()
    if (!isCustom) this._emitAtmosphere()
  }

  /** Programmatic slot change (used by tests / keyboard). */
  cycleSlot(direction = 1) {
    if (this.availableSlots.length <= 1) return
    const next = this.slotIndex + direction
    if (next < 0 || next >= this.availableSlots.length) return
    this.slotIndex = next
    this.currentSlot = this.availableSlots[next]
    const isCustom = this.currentSlot === CUSTOM_SLOT
    const src = isCustom ? this._generatedImageUrl : scenePhotoUrl(this.sceneId, this.currentSlot)
    const img = this.el.querySelector('.photo-img')
    if (img) img.src = src
    this._updateTimeDots()
    if (!isCustom) this._emitAtmosphere()
  }

  /* ------------------------------------------------------------ custom photo */

  /** Show a user-supplied / generated photo as an extra first slot. */
  showGeneratedImage(dataUrl) {
    this._generatedImageUrl = dataUrl
    this._rebuildSlots()
    this.slotIndex = 0
    this.currentSlot = CUSTOM_SLOT
    const img = this.el.querySelector('.photo-img')
    if (img) {
      img.src = dataUrl
      img.style.display = ''
    }
    const badge = this.el.querySelector('.exif-badge')
    if (badge) badge.style.display = 'none'
    this._updateTimeDots()
  }

  /** Drop the custom slot (used when leaving the camera flow). */
  clearGeneratedImage() {
    this._generatedImageUrl = null
    this._rebuildSlots()
    this.slotIndex = Math.max(0, this.availableSlots.indexOf(this.currentSlot))
  }

  /** URL of whatever is on screen right now. */
  getCurrentPhotoUrl() {
    if (this.currentSlot === CUSTOM_SLOT && this._generatedImageUrl) return this._generatedImageUrl
    const img = this.el.querySelector('.photo-img')
    if (img) return img.src
    return this.sceneId ? scenePhotoUrl(this.sceneId, this.currentSlot) : PLACEHOLDER_PHOTO
  }

  /* -------------------------------------------------------------------- slots */

  _rebuildSlots() {
    const base = PROBE_CACHE.get(this.sceneId) || SLOT_KEYS.slice()
    this.availableSlots = this._generatedImageUrl ? [CUSTOM_SLOT, ...base] : base.slice()
  }

  async _probeSlots(sceneId) {
    const cached = PROBE_CACHE.get(sceneId)
    if (!cached) {
      const results = await Promise.all(
        SLOT_KEYS.map(async (slot) => {
          try {
            const res = await fetch(scenePhotoUrl(sceneId, slot), { method: 'HEAD' })
            return res.ok ? slot : null
          } catch {
            return null
          }
        }),
      )
      PROBE_CACHE.set(sceneId, results.filter(Boolean).length ? results.filter(Boolean) : SLOT_KEYS.slice())
    }
    if (this.sceneId !== sceneId) return
    this._rebuildSlots()
    this.slotIndex = this.availableSlots.indexOf(this.currentSlot)
    if (this.slotIndex === -1) this.slotIndex = 0
  }

  _preloadOtherSlots() {
    for (const slot of this.availableSlots) {
      if (slot === this.currentSlot || slot === CUSTOM_SLOT) continue
      preloadImage(scenePhotoUrl(this.sceneId, slot))
    }
  }

  _emitAtmosphere() {
    const slot = this.currentSlot === CUSTOM_SLOT ? getCurrentSlot() : this.currentSlot
    window.dispatchEvent(new CustomEvent('atmospherechange', { detail: { slot } }))
  }
}

function formatLatLng(loc) {
  const lat = `${Math.abs(loc.lat).toFixed(2)}${loc.lat >= 0 ? 'N' : 'S'}`
  const lng = `${Math.abs(loc.lng).toFixed(2)}${loc.lng >= 0 ? 'E' : 'W'}`
  return `${lat} ${lng}`
}
