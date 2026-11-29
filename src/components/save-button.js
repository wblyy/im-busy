/**
 * Save FAB. Owns the busy/success/error visual states and the toast, and
 * delegates the actual save to the EXIF service.
 *
 * Rule: never claim a save that did not happen. `manual` means we handed the
 * image to the user to long-press instead, so no success toast fires.
 */
import { t } from '../services/i18n.js'
import { saveWithExif } from '../services/exif.js'

const DOWNLOAD_ICON =
  '<svg width="22" height="22" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M4 16v4a2 2 0 002 2h12a2 2 0 002-2v-4"/><polyline points="8 12 12 16 16 12"/><line x1="12" y1="16" x2="12" y2="3"/></svg>'

export class SaveButton {
  constructor(el) {
    this.el = el
    this.scene = null
    this.getPhotoUrl = null
    this.getExifSettings = null
    this.busy = false
  }

  init({ getPhotoUrl, getExifSettings }) {
    this.getPhotoUrl = getPhotoUrl
    this.getExifSettings = getExifSettings || null
    this.render()
  }

  render() {
    this.el.innerHTML = `
      <button class="fab-save" id="fabSave">
        <span class="fab-icon">${DOWNLOAD_ICON}</span>
      </button>
    `
    this.el.querySelector('#fabSave').onclick = () => this.handleSave()
  }

  setScene(scene) {
    this.scene = scene
  }

  updateLang() {
    /* toast copy is resolved at call time, nothing cached */
  }

  _showToast(text, kind = '') {
    document.querySelector('.toast')?.remove()
    const toast = document.createElement('div')
    toast.className = `toast ${kind}`
    toast.textContent = text
    document.body.appendChild(toast)
    requestAnimationFrame(() => toast.classList.add('visible'))
    setTimeout(
      () => {
        toast.classList.remove('visible')
        setTimeout(() => toast.remove(), 300)
      },
      kind === 'error' ? 2500 : 1800,
    )
  }

  async handleSave() {
    if (this.busy || !this.scene || !this.getPhotoUrl) return
    const url = this.getPhotoUrl()
    if (!url) return

    const btn = this.el.querySelector('#fabSave')
    const icon = btn.querySelector('.fab-icon')
    const settings = this.getExifSettings ? this.getExifSettings() : {}

    try {
      this.busy = true
      btn.classList.add('saving')
      icon.innerHTML = '<span style="font-size:18px">⏳</span>'
      this._showToast(t('toast.saving'))

      const gps = settings.gps || this.scene.gps
      const how = await saveWithExif(url, gps, undefined, { device: settings.device })

      navigator.vibrate?.(10)
      btn.classList.remove('saving')
      btn.classList.add('success')
      icon.innerHTML = '<span style="font-size:20px;font-weight:700">✓</span>'
      if (how !== 'manual') this._showToast(t('toast.saved'), 'success')
      setTimeout(() => {
        btn.classList.remove('success')
        icon.innerHTML = DOWNLOAD_ICON
        this.busy = false
      }, 800)
    } catch (err) {
      if (err?.name === 'AbortError') {
        btn.classList.remove('saving')
        icon.innerHTML = DOWNLOAD_ICON
        this.busy = false
        return
      }
      console.error('Save failed:', err)
      btn.classList.remove('saving')
      btn.classList.add('error')
      icon.innerHTML = '<span style="font-size:20px;font-weight:700">✗</span>'
      this._showToast(t('toast.saveFail'), 'error')
      setTimeout(() => {
        btn.classList.remove('error')
        icon.innerHTML = DOWNLOAD_ICON
        this.busy = false
      }, 1200)
    }
  }
}
