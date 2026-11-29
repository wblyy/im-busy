/**
 * Light / dark theme.
 *
 * Default is the light WhatsApp look — beige wallpaper, white incoming bubbles,
 * pale green replies. Dark is the WhatsApp dark variant and can be switched from
 * the header. Preference is persisted; `?theme=light|dark` overrides it for one
 * visit (handy for sharing links or screenshots).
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
  return 'light'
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
  setTheme(getTheme() === 'light' ? 'dark' : 'light')
}

export function initTheme() {
  applyTheme(getTheme())
}
