/**
 * "Make your own" flow: upload or shoot a photo, then hand it to the image
 * generator, which returns a photo of the same moment in the selected scene.
 *
 * The generator is an HTTP endpoint (`POST /api/generate`) supplied by the
 * deployment. On a purely static host it is absent, so failure is a normal,
 * retryable state — never a dead end.
 */
import { t, getLang, pickLang } from '../services/i18n.js'
import { esc } from '../utils/html.js'

const GENERATE_ENDPOINT = import.meta.env?.VITE_GENERATE_ENDPOINT || '/api/generate'
const GENERATE_TIMEOUT_MS = 60_000
const MAX_EDGE = 1024

export class CameraCapture {
  constructor() {
    this.el = null
    this.stream = null
    this.video = null
    this.canvas = null
    this._onResult = null
    this._state = 'idle'
    this._capturedDataUrl = null
    this._resultDataUrl = null
    this._scene = null
    this._abortController = null
  }

  setScene(scene) {
    this._scene = scene
  }

  onResult(fn) {
    this._onResult = fn
  }

  mount(el) {
    this.el = el
    const hint =
      (this._scene && pickLang(this._scene.cameraHint, getLang())) || t('camera.hint')

    el.innerHTML = `
      <div class="camera-view">
        <button class="camera-close" type="button" aria-label="${esc(t('camera.close'))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <video class="camera-preview" autoplay playsinline muted style="display:none"></video>
        <canvas class="camera-canvas" style="display:none"></canvas>
        <img class="camera-frozen" style="display:none" alt="" />
        <div class="camera-overlay">
          <div class="camera-hint camera-hint-scene">${esc(hint)}</div>
        </div>
        <div class="camera-loading" style="display:none">
          <div class="camera-loading-text">${esc(t('camera.generating'))}</div>
        </div>
        <div class="camera-error-msg" style="display:none"></div>
        <div class="camera-actions">
          <label class="camera-action-btn camera-upload-btn">
            <input type="file" accept="image/*" style="display:none" />
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            <span>${esc(t('camera.upload'))}</span>
          </label>
          <button class="camera-action-btn camera-take-btn" type="button">
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>
            <span>${esc(t('camera.take'))}</span>
          </button>
        </div>
        <button class="shutter-btn" type="button" style="display:none">
          <div class="shutter-inner"></div>
        </button>
      </div>
    `

    this.video = el.querySelector('.camera-preview')
    this.canvas = el.querySelector('.camera-canvas')

    el.querySelector('.camera-close').addEventListener('click', (e) => {
      e.stopPropagation()
      el.dispatchEvent(new CustomEvent('camera-cancel', { bubbles: true }))
    })
    el.querySelector('.camera-upload-btn input').addEventListener('change', (e) => {
      const file = e.target.files?.[0]
      if (file) this._handleUpload(file)
    })
    el.querySelector('.camera-take-btn').addEventListener('click', () => this._startCameraMode())
    el.querySelector('.shutter-btn').addEventListener('click', () => this._capture())
    el.querySelector('.camera-error-msg').addEventListener('click', () => {
      if (this._state === 'error' && this._capturedDataUrl) this._generate(this._capturedDataUrl)
    })
  }

  _handleUpload(file) {
    const reader = new FileReader()
    reader.onload = () => {
      this._resizeImage(reader.result, MAX_EDGE).then((dataUrl) => {
        this._capturedDataUrl = dataUrl
        this._showPreviewAndGenerate(dataUrl)
      })
    }
    reader.readAsDataURL(file)
  }

  /** Downscale to keep the upload small (and the request fast). */
  _resizeImage(dataUrl, maxEdge) {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        let { width, height } = img
        if (width <= maxEdge && height <= maxEdge) {
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          canvas.getContext('2d').drawImage(img, 0, 0)
          resolve(canvas.toDataURL('image/jpeg', 0.85))
          return
        }
        const scale = Math.min(maxEdge / width, maxEdge / height)
        width = Math.round(width * scale)
        height = Math.round(height * scale)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d').drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.onerror = () => resolve(dataUrl)
      img.src = dataUrl
    })
  }

  _showPreviewAndGenerate(dataUrl) {
    this.el.querySelector('.camera-actions').style.display = 'none'
    this.el.querySelector('.camera-overlay').style.display = 'none'
    const frozen = this.el.querySelector('.camera-frozen')
    frozen.src = dataUrl
    frozen.style.display = ''
    if (this.video) this.video.style.display = 'none'
    this.el.querySelector('.shutter-btn').style.display = 'none'
    this._stopStream()
    this._generate(dataUrl)
  }

  async _startCameraMode() {
    this.el.querySelector('.camera-actions').style.display = 'none'
    this.video.style.display = ''
    this.el.querySelector('.shutter-btn').style.display = ''
    await this._startCamera()
  }

  async _startCamera() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      })
      if (this.video) {
        this.video.srcObject = this.stream
        this._state = 'preview'
      }
    } catch {
      this._showError(t('camera.denied'))
      this._state = 'error'
    }
  }

  _capture() {
    if (this._state !== 'preview' || !this.video) return
    this._state = 'capturing'
    const video = this.video
    const canvas = this.canvas
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
    this._capturedDataUrl = dataUrl
    this._showPreviewAndGenerate(dataUrl)
  }

  async _generate(dataUrl) {
    this._state = 'generating'
    const loading = this.el.querySelector('.camera-loading')
    const errorEl = this.el.querySelector('.camera-error-msg')
    loading.style.display = ''
    errorEl.style.display = 'none'

    const sceneName = this._scene ? pickLang(this._scene.names, getLang()) : 'busy'
    const sceneId = this._scene?.id || ''
    const category = this._scene?.category || 'work'
    const hint = this._scene ? pickLang(this._scene.cameraHint, getLang()) : ''

    this._abortController = new AbortController()
    const timer = setTimeout(() => this._abortController.abort(), GENERATE_TIMEOUT_MS)

    try {
      const res = await fetch(GENERATE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl, sceneId, sceneName, sceneCategory: category, hint }),
        signal: this._abortController.signal,
      })
      clearTimeout(timer)
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
        const err = new Error(body.error || `HTTP ${res.status}`)
        // A static host answers 404/405 for /api/generate: no proxy is wired up.
        err.code = res.status === 404 || res.status === 405 ? 'no_service' : 'provider'
        throw err
      }
      const data = await res.json()
      if (!data.image) throw new Error('No image returned')

      this._resultDataUrl = data.image
      this._state = 'result'
      loading.style.display = 'none'
      const frozen = this.el.querySelector('.camera-frozen')
      frozen.src = data.image
      frozen.style.display = ''
      this._onResult?.(data.image)
    } catch (err) {
      clearTimeout(timer)
      console.error('Image generation failed:', err)
      this._state = 'error'
      loading.style.display = 'none'
      this._showError(err?.code === 'no_service' ? t('camera.noService') : t('camera.error'))
    }
  }

  _showError(text) {
    const el = this.el?.querySelector('.camera-error-msg')
    if (el) {
      el.textContent = text
      el.style.display = ''
    }
  }

  _stopStream() {
    if (!this.stream) return
    this.stream.getTracks().forEach((track) => track.stop())
    this.stream = null
  }

  getResultUrl() {
    return this._resultDataUrl
  }

  unmount() {
    this._abortController?.abort()
    this._stopStream()
    if (this.el) this.el.innerHTML = ''
    this._state = 'idle'
    this._capturedDataUrl = null
    this._resultDataUrl = null
  }
}
