/**
 * Top-level controller: builds the shell once, then keeps the four components
 * (photo viewer, scene grid, quick pick bar, save FAB) and the camera stage in
 * sync with the single piece of state that matters — the active scene.
 */
import { PhotoViewer } from './components/photo-viewer.js'
import { SceneSelector } from './components/scene-selector.js'
import { QuickPickBar } from './components/quick-pick-bar.js'
import { SaveButton } from './components/save-button.js'
import { CameraCapture } from './components/camera-capture.js'
import { SCENES } from './data/scenes.js'
import { getCurrentSlot } from './services/time.js'
import { t, getLang, toggleLang } from './services/i18n.js'
import { getItem, setItem } from './services/storage.js'
import { quickPickSceneId, quickSceneIds } from './services/smart-defaults.js'
import { preloadNeighborScenes } from './services/photo.js'
import { esc } from './utils/html.js'
import { getTheme, initTheme, toggleTheme } from './services/theme.js'

const HINT_KEY = 'im-busy-hint-shown'
const TIME_TICK_MS = 60_000
const BUBBLE_SHOW_MS = 800
const BUBBLE_HIDE_MS = 4_000
const HINT_VISIBLE_MS = 2_000

export class App {
  constructor() {
    this.scenes = SCENES
    this.timeSlot = getCurrentSlot()
    this.currentScene = null
    this.viewer = null
    this.selector = null
    this.saveBtn = null
    this.quickPick = null
    this.camera = null
    this._cameraActive = false
    this._camSwipeDown = null
    this._camSwipeUp = null
    this._timeInterval = setInterval(() => this._onTick(), TIME_TICK_MS)
  }

  mount() {
    initTheme()
    const root = document.getElementById('app')
    root.innerHTML = `
      <!-- Immersive Header -->
      <header class="immersive-header">
        <h1 class="app-title">${esc(t('app.title'))}</h1>
        <div class="header-actions">
          <button class="theme-btn" id="themeBtn" type="button" aria-label="${esc(t('theme.toggle'))}">
            ${themeIcon()}
          </button>
          <button class="lang-btn" id="langBtn" type="button">${esc(t('lang.toggle'))}</button>
        </div>
      </header>

      <!-- Photo area wrapper (for FAB positioning) -->
      <div class="photo-area">
        <div class="photo-stage" id="photoStage"></div>
        <div id="fabArea"></div>
      </div>

      <!-- Camera Capture (hidden until camera-request) -->
      <div class="camera-stage" id="cameraStage" style="display:none"></div>

      <!-- First-time Hint -->
      <div class="first-hint" id="firstHint" style="display:none">${esc(t('first.hint'))}</div>

      <!-- Quick Pick Bar -->
      <div class="quick-pick-bar" id="quickPickBar"></div>

      <!-- Scene Browse (inline, scrollable) -->
      <div class="scene-browse" id="sceneBrowse"></div>

      <!-- Fake notification bubble -->
      <div class="notify-bubble" id="notifyBubble">
        <div class="notify-avatar">💬</div>
        <div class="notify-body">
          <div class="notify-sender">${esc(t('notify.sender'))}</div>
          <div class="notify-text">${esc(t('notify.text'))}</div>
        </div>
      </div>
    `

    this.viewer = new PhotoViewer(document.getElementById('photoStage'))
    this.viewer.lang = getLang()

    this.selector = new SceneSelector(document.getElementById('sceneBrowse'), this.scenes)
    this.selector.lang = getLang()
    this.selector.render()

    this.saveBtn = new SaveButton(document.getElementById('fabArea'))
    this.saveBtn.init({
      getPhotoUrl: () => this.viewer.getCurrentPhotoUrl(),
      getExifSettings: () => this.viewer.getExifSettings(),
    })

    this.quickPick = new QuickPickBar(document.getElementById('quickPickBar'))
    this.quickPick.setScenes(quickSceneIds())
    this.quickPick.onSelect((id) => this.selectScene(id))
    this.quickPick.onMore(() => {
      document.getElementById('sceneBrowse').scrollIntoView({ behavior: 'smooth' })
    })

    document.getElementById('sceneBrowse').addEventListener('scenechange', (e) => {
      this.selectScene(e.detail.sceneId)
      window.scrollTo({ top: 0, behavior: 'smooth' })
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
    document.getElementById('photoStage').addEventListener('camera-request', () => this._openCamera())

    this.selectScene(quickPickSceneId())
    document.documentElement.setAttribute('data-atmosphere', this.timeSlot)
    this._showBubble()
    this._showHintOnce()
  }

  selectScene(sceneId) {
    const scene = this.scenes.find((s) => s.id === sceneId)
    if (!scene) return
    if (this._cameraActive) this._closeCamera()

    this.currentScene = scene
    this.selector.setActive(sceneId)
    this.viewer.load(scene, this.timeSlot)
    this.saveBtn.setScene(scene)
    this.quickPick.setActive(sceneId)

    // Warm the neighbouring scenes once the current one has settled.
    setTimeout(() => {
      const index = this.scenes.indexOf(scene)
      preloadNeighborScenes(this.scenes, index, this.timeSlot)
    }, 300)
  }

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

  /* ------------------------------------------------------------------ camera */

  _openCamera() {
    if (this._cameraActive) return
    this._cameraActive = true
    const stage = document.getElementById('cameraStage')
    const photoStage = document.getElementById('photoStage')
    stage.style.display = ''
    photoStage.style.display = 'none'

    this.camera = new CameraCapture()
    this.camera.setScene(this.currentScene)
    this.camera.onResult((dataUrl) => this._onCameraResult(dataUrl))
    this.camera.mount(stage)

    // Swipe right to leave the camera without generating anything.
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
    document.getElementById('photoStage').style.display = ''
    this.viewer.showGeneratedImage(dataUrl)
    this._teardownCamera()
    this._cameraActive = false
  }

  _closeCamera() {
    if (!this._cameraActive) return
    document.getElementById('cameraStage').style.display = 'none'
    document.getElementById('photoStage').style.display = ''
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

  /* -------------------------------------------------------------------- misc */

  updateLang() {
    const lang = getLang()
    document.querySelector('.app-title').textContent = t('app.title')
    document.getElementById('langBtn').textContent = t('lang.toggle')
    const themeBtn = document.getElementById('themeBtn')
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', t('theme.toggle'))
      themeBtn.innerHTML = themeIcon()
    }
    const hint = document.getElementById('firstHint')
    if (hint) hint.textContent = t('first.hint')
    this.viewer.setLang(lang)
    this.selector.setLang(lang)
    this.saveBtn.updateLang()
    this.quickPick.setLang(lang)
  }

  _showBubble() {
    const bubble = document.getElementById('notifyBubble')
    if (!bubble) return
    setTimeout(() => bubble.classList.add('visible'), BUBBLE_SHOW_MS)
    setTimeout(() => {
      bubble.classList.add('hiding')
      setTimeout(() => bubble.remove(), 500)
    }, BUBBLE_HIDE_MS)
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

/** Sun when the light theme is active, moon when the dark one is. */
function themeIcon() {
  const light = getTheme() === 'light'
  return light
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.6A8.6 8.6 0 1 1 9.4 3.5a6.9 6.9 0 0 0 11.1 11.1z"/></svg>'
}
