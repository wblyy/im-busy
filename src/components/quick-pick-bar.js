/**
 * Quick pick bar: five time-aware scene pills plus a "More" pill that scrolls
 * to the full grid. Labels are shortened versions of the scene names so they
 * fit on one line.
 */
import { SCENE_BY_ID } from '../data/scenes.js'
import { getLang } from '../services/i18n.js'
import { esc } from '../utils/html.js'

export class QuickPickBar {
  constructor(el) {
    this.el = el
    this.sceneIds = []
    this.activeId = null
    this.lang = getLang()
    this._onSelect = null
    this._onMore = null
  }

  setScenes(ids) {
    this.sceneIds = ids
    this.render()
  }

  setActive(id) {
    this.activeId = id
    // A scene chosen from the full list may not be one of this hour's five
    // picks. Pin it first so the active chip is always visible.
    if (id && !this.sceneIds.includes(id)) {
      this.sceneIds = [id, ...this.sceneIds].slice(0, 6)
      this.render()
    }
    for (const pill of this.el.querySelectorAll('.quick-pill[data-id]')) {
      pill.classList.toggle('active', pill.dataset.id === id)
    }
  }

  onSelect(fn) {
    this._onSelect = fn
  }

  onMore(fn) {
    this._onMore = fn
  }

  setLang(lang) {
    this.lang = lang
    this.render()
  }

  render() {
    const pills = this.sceneIds
      .map((id) => {
        const scene = SCENE_BY_ID[id]
        if (!scene) return ''
        const active = id === this.activeId ? ' active' : ''
        const label =
          this.lang === 'zh' ? this._shortZh(scene.names.zh) : this._shortEn(scene.names.en)
        return `<button class="quick-pill${active}" data-id="${esc(id)}">
        <span class="pill-emoji">${esc(scene.emoji)}</span>${esc(label)}
      </button>`
      })
      .join('')
    const more = this.lang === 'zh' ? '更多 ▾' : 'More ▾'

    this.el.innerHTML = pills + `<button class="quick-pill more">${more}</button>`
    this.el.onclick = (e) => {
      const pill = e.target.closest('.quick-pill')
      if (!pill) return
      if (pill.classList.contains('more')) {
        this._onMore?.()
        return
      }
      const id = pill.dataset.id
      if (!id || id === this.activeId) return
      this.setActive(id)
      this._onSelect?.(id)
    }
  }

  /** "在健身房呢" → "健身房" */
  _shortZh(name) {
    return name.replace(/^在/, '').replace(/呢$/, '').replace(/^跟朋友/, '').replace(/中$/, '').slice(0, 4)
  }

  /** "In a Meeting" → "Meeting" */
  _shortEn(name) {
    const words = name.split(' ')
    if (words.length <= 2) return name
    const filler = ['In', 'At', 'On', 'Out', 'Getting', 'a', 'the']
    const kept = words.filter((w) => !filler.includes(w)).slice(0, 2).join(' ')
    return kept || words.slice(0, 2).join(' ')
  }
}
