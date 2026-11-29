/**
 * Tiny i18n layer: two flat dictionaries, one persisted language, one event.
 *
 * The product ships English-first (the audience is US/UK), so a first visit is
 * English regardless of browser language. The header toggle and `?lang=zh`
 * switch to Chinese, and the choice is remembered.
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

function fromQuery() {
  if (typeof location === 'undefined') return null
  const value = new URLSearchParams(location.search).get('lang')
  return SUPPORTED.includes(value) ? value : null
}

function detectLang() {
  const query = fromQuery()
  if (query) return query
  const saved = getItem(LANG_KEY)
  if (saved && DICTIONARIES[saved]) return saved
  return 'en'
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
