/**
 * Light / dark theme.
 *
 * The product was born on pure black, which reads as a demo rather than an
 * object. The dark theme is now warm near-black, and a warm paper light theme
 * is offered for people who want a lighter surface. Preference is persisted;
 * `?theme=light|dark` overrides it for a single visit (handy for sharing links).
 */
import { getItem, setItem } from './storage.js'

const THEME_KEY = 'im-busy-theme'
const SUPPORTED = ['dark', 'light']

function fromQuery() {
  if (typeof location === 'undefined') return null
  const value = new URLSearchParams(location.search).get('theme')
  return SUPPORTED.includes(value) ? value : null
}

export function getTheme() {
  const query = fromQuery()
  if (query) return query
  const saved = getItem(THEME_KEY)
  if (SUPPORTED.includes(saved)) return saved
  return 'dark'
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme)
  document.documentElement.style.colorScheme = theme
}

export function setTheme(theme) {
  if (!SUPPORTED.includes(theme)) return
  applyTheme(theme)
  setItem(THEME_KEY, theme)
  window.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }))
}

export function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark')
}

export function initTheme() {
  applyTheme(getTheme())
}
