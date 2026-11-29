/**
 * Fallback save UI for iframe contexts.
 *
 * Inside a cross-origin iframe the download attribute silently does nothing on
 * iOS Safari, so instead of claiming a save that never happened we show the
 * image and ask the user to long-press it.
 */
import { t } from './i18n.js'
import { esc } from '../utils/html.js'

export function showManualSave(imageDataUrl) {
  document.querySelector('.manual-save')?.remove()

  const el = document.createElement('div')
  el.className = 'manual-save'
  el.innerHTML = `
    <div class="manual-save-card">
      <p class="manual-save-hint">${esc(t('manualSave.hint'))}</p>
      <img class="manual-save-img" alt="" />
      <button class="manual-save-close" type="button">${esc(t('manualSave.close'))}</button>
    </div>
  `
  el.querySelector('.manual-save-img').src = imageDataUrl
  el.querySelector('.manual-save-close').onclick = () => el.remove()
  document.body.appendChild(el)
}
