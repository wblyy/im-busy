/**
 * Browse grid: every scene, grouped by category, inline under the photo.
 *
 * Emits a bubbling `scenechange` CustomEvent with `{ sceneId }`.
 */
import { CATEGORIES } from '../data/categories.js'
import { pickLang } from '../services/i18n.js'
import { scenePhotoUrl } from '../services/photo.js'
import { esc } from '../utils/html.js'

export class SceneSelector {
  constructor(el, scenes) {
    this.el = el
    this.scenes = scenes
    this.activeId = null
    this.lang = 'en'
  }

  render() {
    const grouped = {}
    for (const scene of this.scenes) {
      ;(grouped[scene.category] ||= []).push(scene)
    }

    let html = '<div class="scene-grid">'
    for (const [categoryId, scenes] of Object.entries(grouped)) {
      const category = CATEGORIES[categoryId]
      if (!category) continue
      html += '<div class="category-section">'
      html += `<div class="category-header"><span class="category-emoji">${esc(category.emoji)}</span> ${esc(pickLang(category.label, this.lang))}</div>`
      html += '<div class="scene-cards">'
      for (const scene of scenes) {
        const active = scene.id === this.activeId ? ' active' : ''
        const name = pickLang(scene.names, this.lang)
        const thumb = scenePhotoUrl(scene.id, 'afternoon')
        html += `
          <button class="scene-card${active}" data-id="${esc(scene.id)}">
            <img class="scene-card-thumb" src="${esc(thumb)}" alt="${esc(name)}" loading="lazy" draggable="false" />
            <div class="scene-card-label">
              <span class="scene-card-emoji">${esc(scene.emoji)}</span>
              <span class="scene-card-name">${esc(name)}</span>
            </div>
          </button>
        `
      }
      html += '</div></div>'
    }
    html += '</div>'

    this.el.innerHTML = html
    this.el.onclick = (e) => {
      const card = e.target.closest('.scene-card')
      if (!card) return
      const id = card.dataset.id
      if (id === this.activeId) return
      this.setActive(id)
      this.el.dispatchEvent(new CustomEvent('scenechange', { detail: { sceneId: id }, bubbles: true }))
    }
  }

  setActive(id) {
    this.activeId = id
    for (const card of this.el.querySelectorAll('.scene-card')) {
      card.classList.toggle('active', card.dataset.id === id)
    }
  }

  setLang(lang) {
    this.lang = lang
    const active = this.activeId
    this.render()
    if (active) this.setActive(active)
  }
}
