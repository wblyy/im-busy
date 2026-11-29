/**
 * Tiny i18n layer: two flat dictionaries, one persisted language, one event.
 *
 * Components never import the dictionaries directly — they call `t(key)`, so a
 * language switch only has to re-render, never re-wire.
 */
import en from '../locales/en.js'
import zh from '../locales/zh.js'
import { getItem, setItem } from './storage.js'

const DICTIONARIES = { en, zh }
const LANG_KEY = 'im-busy-lang'
const SUPPORTED = Object.keys(DICTIONARIES)

function detectLang() {
  const saved = getItem(LANG_KEY)
  if (saved && DICTIONARIES[saved]) return saved
  const browser = (typeof navigator !== 'undefined' && navigator.language) || ''
  return browser.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

let current = detectLang()

/** Translated string for `key`; unknown keys fall back to the key itself. */
export function t(key) {
  return DICTIONARIES[current]?.[key] ?? key
}

/** Current language code: `en` or `zh`. */
export function getLang() {
  return current
}

/** Switch language, persist it, and broadcast `langchange`. */
export function setLang(lang) {
  if (!SUPPORTED.includes(lang) || lang === current) return
  current = lang
  setItem(LANG_KEY, lang)
  window.dispatchEvent(new CustomEvent('langchange', { detail: { lang } }))
}

/** Flip between the two supported languages. */
export function toggleLang() {
  setLang(current === 'en' ? 'zh' : 'en')
}

/** Pick the label matching `lang` from a `{ en, zh }` pair. */
export function pickLang(pair, lang = current) {
  return pair?.[lang] ?? pair?.en ?? ''
}
