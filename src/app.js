/**
 * The app is a conversation, not a tool page.
 *
 * Someone you know asks where you are and for a photo. Instead of a "busy photo
 * generator" with a download button, the reply is a message you compose: a big
 * outgoing bubble holding the scene photo, the scene chips and one "send"
 * button. Sending is saving — on a phone the share sheet opens, so the photo can
 * go straight into the chat you are already in.
 */
import { PhotoViewer } from './components/photo-viewer.js'
import { SceneSelector } from './components/scene-selector.js'
import { QuickPickBar } from './components/quick-pick-bar.js'
import { CameraCapture } from './components/camera-capture.js'
import { SCENES } from './data/scenes.js'
import { getCurrentSlot } from './services/time.js'
import { t, getLang, toggleLang, pickLang } from './services/i18n.js'
import { getTheme, initTheme, toggleTheme } from './services/theme.js'
import { getItem, setItem } from './services/storage.js'
import { quickPickSceneId, quickSceneIds } from './services/smart-defaults.js'
import { preloadNeighborScenes } from './services/photo.js'
import { saveWithExif } from './services/exif.js'
import { esc } from './utils/html.js'

const HINT_KEY = 'im-busy-hint-shown'
const TIME_TICK_MS = 60_000
const HINT_VISIBLE_MS = 2_600
const AFTER_SEND_DELAY_MS = 700
const TYPING_MS = 850

export class App {
  constructor() {
    this.scenes = SCENES
    this.timeSlot = getCurrentSlot()
    this.currentScene = null
    this.viewer = null
    this.selector = null
    this.quickPick = null
    this.camera = null
    this._cameraActive = false
    this._sending = false
    this._sent = false
    this._camSwipeDown = null
    this._camSwipeUp = null
    this._timeInterval = setInterval(() => this._onTick(), TIME_TICK_MS)
  }

  mount() {
    initTheme()
    const root = document.getElementById('app')
    root.innerHTML = `
      <div class="chat">
        <div class="chat-brand">I'M BUSY</div>

        <header class="chat-header">
          <div class="chat-peer">
            <div class="chat-avatar">❤️</div>
            <div class="chat-peer-text">
              <div class="chat-name">${esc(t('notify.sender'))}</div>
              <div class="chat-status" id="chatStatus">${esc(t('chat.status'))}</div>
            </div>
          </div>
          <div class="header-actions">
            <button class="theme-btn" id="themeBtn" type="button" aria-label="${esc(t('theme.toggle'))}">
              ${themeIcon()}
            </button>
            <button class="lang-btn" id="langBtn" type="button">${esc(t('lang.toggle'))}</button>
          </div>
        </header>

        <main class="chat-thread" id="thread">
          <div class="chat-day">${esc(t('chat.day'))}</div>
          <div class="msg incoming" id="msg1"></div>
          <div class="msg incoming" id="msg2"></div>

          <div class="chat-hint" id="firstHint" style="display:none">${esc(t('first.hint'))}</div>

          <div class="composer" id="composer">
            <div class="reply-photo-wrap">
              <div class="reply-photo" id="photoStage"></div>
            </div>
            <div class="reply-caption">
              <span class="reply-emoji" id="replyEmoji"></span>
              <span class="reply-name" id="replyName"></span>
            </div>
            <div class="reply-chips" id="quickPickBar"></div>
            <div class="reply-actions">
              <button class="reply-more" id="allScenes" type="button">${esc(t('chat.allScenes'))}</button>
              <button class="reply-send" id="sendBtn" type="button" aria-label="${esc(t('chat.send'))}">
                <span class="send-label">${esc(t('chat.send'))}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l15-7-5.5 14-3-5.5-6.5-1.5z"/></svg>
              </button>
            </div>
            <div class="sent-line" id="sentLine"></div>
          </div>
        </main>

        <div class="chat-bar">
          <button class="chat-attach" id="attachBtn" type="button" aria-label="${esc(t('chat.attach'))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>
          </button>
          <button class="chat-input" id="sceneEntry" type="button">${esc(t('chat.replyPlaceholder'))}</button>
        </div>

        <div class="camera-stage" id="cameraStage" style="display:none"></div>
      </div>

      <div class="scene-sheet" id="sceneSheet" hidden>
        <div class="scene-sheet-backdrop" id="sceneSheetBackdrop"></div>
        <div class="scene-sheet-panel" role="dialog" aria-modal="true" aria-label="${esc(t('chat.sheetTitle'))}">
          <div class="scene-sheet-head">
            <span>${esc(t('chat.sheetTitle'))}</span>
            <button class="scene-sheet-close" id="sceneSheetClose" type="button" aria-label="${esc(t('manualSave.close'))}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
          <div class="scene-sheet-body" id="sceneBrowse"></div>
        </div>
      </div>
    `

    this.viewer = new PhotoViewer(document.getElementById('photoStage'), { compact: true })
    this.viewer.lang = getLang()

    this.selector = new SceneSelector(document.getElementById('sceneBrowse'), this.scenes)
    this.selector.lang = getLang()
    this.selector.render()

    this.quickPick = new QuickPickBar(document.getElementById('quickPickBar'))
    this.quickPick.setScenes(quickSceneIds())
    this.quickPick.onSelect((id) => this.selectScene(id))
    this.quickPick.onMore(() => this._openScenes())

    document.getElementById('sceneBrowse').addEventListener('scenechange', (e) => {
      this.selectScene(e.detail.sceneId)
      this._closeScenes()
    })

    document.getElementById('sendBtn').addEventListener('click', () => this._send())
    document.getElementById('allScenes').addEventListener('click', () => this._openScenes())
    document.getElementById('sceneEntry').addEventListener('click', () => this._openScenes())
    document.getElementById('attachBtn').addEventListener('click', () => this._openCamera())
    document.getElementById('sceneSheetClose').addEventListener('click', () => this._closeScenes())
    document.getElementById('sceneSheetBackdrop').addEventListener('click', () => this._closeScenes())
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this._closeScenes()
    })

    document.getElementById('langBtn').addEventListener('click', () => toggleLang())
    document.getElementById('themeBtn').addEventListener('click', () => {
      toggleTheme()
      document.getElementById('themeBtn').innerHTML = themeIcon()
    })
    window.addEventListener('langchange', () => this.updateLang())
    window.addEventListener('atmospherechange', (e) => {
      document.documentElement.setAttribute('data-atmosphere', e.detail.slot)
    })

    this._renderMessages()
    this.selectScene(quickPickSceneId())
    document.documentElement.setAttribute('data-atmosphere', this.timeSlot)
    this._showHintOnce()
  }

  /* --------------------------------------------------------------- scene */

  selectScene(sceneId) {
    const scene = this.scenes.find((s) => s.id === sceneId)
    if (!scene) return
    if (this._cameraActive) this._closeCamera()
    this._resetCompose()

    this.currentScene = scene
    this.selector.setActive(sceneId)
    this.viewer.load(scene, this.timeSlot)
    this.quickPick.setActive(sceneId)
    this._renderMessages()
    this._renderCaption()

    setTimeout(() => {
      const index = this.scenes.indexOf(scene)
      preloadNeighborScenes(this.scenes, index, this.timeSlot)
    }, 300)
  }

  _renderCaption() {
    if (!this.currentScene) return
    const emoji = document.getElementById('replyEmoji')
    const name = document.getElementById('replyName')
    if (emoji) emoji.textContent = this.currentScene.emoji
    if (name) name.textContent = pickLang(this.currentScene.names, getLang())
  }

  /* ---------------------------------------------------------------- send */

  async _send() {
    if (this._sending || this._sent || !this.currentScene) return
    const url = this.viewer.getCurrentPhotoUrl()
    if (!url) return

    const button = document.getElementById('sendBtn')
    const settings = this.viewer.getExifSettings()
    const gps = settings.gps || this.currentScene.gps

    this._sending = true
    button.classList.add('sending')
    button.disabled = true
    this._setSendLabel(t('chat.sending'))

    try {
      const how = await saveWithExif(url, gps, undefined, { device: settings.device })
      this._sending = false
      button.classList.remove('sending')
      button.disabled = false
      this._setSendLabel(t('chat.send'))

      if (how === 'manual') {
        // The image is on screen waiting for a long-press; not a send yet.
        return
      }
      navigator.vibrate?.(12)
      this._markSent()
    } catch (err) {
      this._sending = false
      button.classList.remove('sending')
      button.disabled = false
      this._setSendLabel(t('chat.send'))
      if (err?.name === 'AbortError') return
      console.error('Send failed:', err)
      button.classList.add('failed')
      this._toast(t('toast.saveFail'), 'error')
      setTimeout(() => button.classList.remove('failed'), 1200)
    }
  }

  _setSendLabel(text) {
    const label = document.querySelector('#sendBtn .send-label')
    if (label) label.textContent = text
  }

  _markSent() {
    if (this._sent) return
    this._sent = true
    document.getElementById('composer').classList.add('sent')
    document.getElementById('sentLine').innerHTML = `
      <span class="sent-meta">${clockNow()} ✓✓</span>
      <span class="sent-saved">${esc(t('chat.sent'))}</span>
      <button class="sent-edit" id="editBtn" type="button">${esc(t('chat.edit'))}</button>
    `
    document.getElementById('editBtn').addEventListener('click', () => this._resetCompose())
    this._toast(t('chat.sent'), 'success')

    // The partner answers what was actually sent: typing first, then a line that
    // matches the scene.
    setTimeout(() => {
      const typing = document.createElement('div')
      typing.className = 'msg incoming typing'
      typing.id = 'typingMsg'
      typing.innerHTML = '<span></span><span></span><span></span>'
      document.getElementById('thread').appendChild(typing)
      typing.scrollIntoView({ behavior: 'smooth', block: 'end' })

      setTimeout(() => {
        const after = document.createElement('div')
        after.className = 'msg incoming after'
        after.id = 'afterMsg'
        after.innerHTML = this._messageHtml(this._sceneReply())
        typing.replaceWith(after)
        after.scrollIntoView({ behavior: 'smooth', block: 'end' })
      }, TYPING_MS)
    }, AFTER_SEND_DELAY_MS)
  }

  /** A bubble body with its WhatsApp-style timestamp. */
  _messageHtml(text) {
    return `<span class="msg-text">${esc(text)}</span><span class="msg-time">${clockNow()}</span>`
  }

  _renderMessages() {
    const write = (id, text) => {
      const el = document.getElementById(id)
      if (el) el.innerHTML = this._messageHtml(text)
    }
    write('msg1', t('chat.msg1'))
    write('msg2', t('chat.msg2'))
    const after = document.getElementById('afterMsg')
    if (after) after.innerHTML = this._messageHtml(this._sceneReply())
  }

  /** The partner's line for the scene that was just sent. */
  _sceneReply() {
    const key = `chat.reply.${this.currentScene?.id}`
    const line = t(key)
    return line === key ? t('chat.after') : line
  }

  _resetCompose() {
    if (!this._sent) return
    this._sent = false
    document.getElementById('composer').classList.remove('sent')
    const line = document.getElementById('sentLine')
    if (line) line.innerHTML = ''
    document.getElementById('typingMsg')?.remove()
    document.getElementById('afterMsg')?.remove()
  }

  /* ------------------------------------------------------------ scene UI */

  _openScenes() {
    const sheet = document.getElementById('sceneSheet')
    sheet.hidden = false
    requestAnimationFrame(() => sheet.classList.add('visible'))
    this.selector.setActive(this.currentScene?.id)
  }

  _closeScenes() {
    const sheet = document.getElementById('sceneSheet')
    if (!sheet || sheet.hidden) return
    sheet.classList.remove('visible')
    setTimeout(() => {
      sheet.hidden = true
    }, 240)
  }

  /* -------------------------------------------------------------- camera */

  _openCamera() {
    if (this._cameraActive) return
    this._cameraActive = true
    const stage = document.getElementById('cameraStage')
    stage.style.display = ''

    this.camera = new CameraCapture()
    this.camera.setScene(this.currentScene)
    this.camera.onResult((dataUrl) => this._onCameraResult(dataUrl))
    this.camera.mount(stage)

    this._camSwipeDown = (e) => {
      this._camStartX = e.clientX
      this._camStartTime = Date.now()
    }
    this._camSwipeUp = (e) => {
      const dx = e.clientX - (this._camStartX || 0)
      const dt = Date.now() - (this._camStartTime || 0)
      if (dx > 60 && dt < 500) this._closeCamera()
    }
    stage.addEventListener('camera-cancel', () => this._closeCamera())
    stage.addEventListener('pointerdown', this._camSwipeDown)
    stage.addEventListener('pointerup', this._camSwipeUp)
  }

  _onCameraResult(dataUrl) {
    document.getElementById('cameraStage').style.display = 'none'
    this._resetCompose()
    this.viewer.showGeneratedImage(dataUrl)
    this._teardownCamera()
    this._cameraActive = false
  }

  _closeCamera() {
    if (!this._cameraActive) return
    document.getElementById('cameraStage').style.display = 'none'
    this._teardownCamera()
    this._cameraActive = false
  }

  _teardownCamera() {
    const stage = document.getElementById('cameraStage')
    if (this._camSwipeDown) stage.removeEventListener('pointerdown', this._camSwipeDown)
    if (this._camSwipeUp) stage.removeEventListener('pointerup', this._camSwipeUp)
    this.camera?.unmount()
    this.camera = null
  }

  /* ---------------------------------------------------------------- misc */

  _onTick() {
    const slot = getCurrentSlot()
    if (slot === this.timeSlot) return
    this.timeSlot = slot
    this.quickPick.setScenes(quickSceneIds())
    if (this.currentScene) {
      this.quickPick.setActive(this.currentScene.id)
      this.viewer.load(this.currentScene, slot)
    }
  }

  updateLang() {
    const lang = getLang()
    const setText = (id, value) => {
      const el = document.getElementById(id)
      if (el) el.textContent = value
    }
    setText('langBtn', t('lang.toggle'))
    setText('allScenes', t('chat.allScenes'))
    setText('sceneEntry', t('chat.replyPlaceholder'))
    setText('chatStatus', t('chat.status'))
    const sheetTitle = document.querySelector('.scene-sheet-head span')
    if (sheetTitle) sheetTitle.textContent = t('chat.sheetTitle')
    if (!this._sending && !this._sent) this._setSendLabel(t('chat.send'))
    const hint = document.getElementById('firstHint')
    if (hint) hint.textContent = t('first.hint')
    const themeBtn = document.getElementById('themeBtn')
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', t('theme.toggle'))
      themeBtn.innerHTML = themeIcon()
    }
    const attach = document.getElementById('attachBtn')
    if (attach) attach.setAttribute('aria-label', t('chat.attach'))
    this.viewer.setLang(lang)
    this.selector.setLang(lang)
    this.quickPick.setLang(lang)
    this._renderMessages()
    this._renderCaption()
  }

  _toast(text, kind = '') {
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

  _showHintOnce() {
    if (getItem(HINT_KEY)) return
    const hint = document.getElementById('firstHint')
    if (!hint) return
    hint.style.display = ''
    setItem(HINT_KEY, '1')
    setTimeout(() => {
      hint.classList.add('hidden')
      setTimeout(() => hint.remove(), 600)
    }, HINT_VISIBLE_MS)
  }

  destroy() {
    clearInterval(this._timeInterval)
  }
}

function clockNow() {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** Sun when the light theme is active, moon when the dark one is. */
function themeIcon() {
  const light = getTheme() === 'light'
  return light
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.6A8.6 8.6 0 1 1 9.4 3.5a6.9 6.9 0 0 0 11.1 11.1z"/></svg>'
}
