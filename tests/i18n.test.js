import { beforeEach, describe, expect, it, vi } from 'vitest'

async function freshI18n() {
  vi.resetModules()
  localStorage.clear()
  return import('../src/services/i18n.js')
}

describe('i18n', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('defaults to English even on a Chinese browser', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN')
    const { getLang } = await freshI18n()
    expect(getLang()).toBe('en')
  })

  it('defaults to English on any other browser too', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE')
    const { getLang } = await freshI18n()
    expect(getLang()).toBe('en')
  })

  it('returns the key itself for unknown entries', async () => {
    const { t } = await freshI18n()
    expect(t('nope.not.here')).toBe('nope.not.here')
  })

  it('persists an explicit language and emits langchange', async () => {
    const mod = await freshI18n()
    const events = []
    window.addEventListener('langchange', (e) => events.push(e.detail.lang))
    mod.setLang('zh')
    expect(mod.getLang()).toBe('zh')
    expect(localStorage.getItem('im-busy-lang')).toBe('zh')
    expect(events).toEqual(['zh'])
    expect(mod.t('app.title')).toBe('忙着呢')
  })

  it('lets ?lang= override everything for one visit', async () => {
    localStorage.setItem('im-busy-lang', 'zh')
    window.history.replaceState({}, '', '/?lang=en')
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-CN')
    const { getLang } = await freshI18n()
    expect(getLang()).toBe('en')
  })

  it('picks from { en, zh } pairs with an English fallback', async () => {
    const { pickLang } = await freshI18n()
    expect(pickLang({ en: 'At the Gym', zh: '在健身房' }, 'zh')).toBe('在健身房')
    expect(pickLang({ en: 'At the Gym' }, 'zh')).toBe('At the Gym')
  })
})
