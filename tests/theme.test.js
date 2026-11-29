import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function freshTheme() {
  vi.resetModules()
  return import('../src/services/theme.js')
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  window.history.replaceState({}, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('theme', () => {
  it('defaults to the warm dark theme', async () => {
    const { getTheme, initTheme } = await freshTheme()
    expect(getTheme()).toBe('dark')
    initTheme()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('applies and persists a switch', async () => {
    const { setTheme, getTheme, initTheme } = await freshTheme()
    initTheme()
    const events = []
    window.addEventListener('themechange', (e) => events.push(e.detail.theme))
    setTheme('light')
    expect(getTheme()).toBe('light')
    expect(localStorage.getItem('im-busy-theme')).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(events).toEqual(['light'])
  })

  it('toggles between the two themes', async () => {
    const { toggleTheme, getTheme } = await freshTheme()
    toggleTheme()
    expect(getTheme()).toBe('light')
    toggleTheme()
    expect(getTheme()).toBe('dark')
  })

  it('ignores unknown theme names', async () => {
    const { setTheme, getTheme } = await freshTheme()
    setTheme('hacker')
    expect(getTheme()).toBe('dark')
  })

  it('lets ?theme= override the stored preference for one visit', async () => {
    localStorage.setItem('im-busy-theme', 'dark')
    window.history.replaceState({}, '', '/?theme=light')
    const { getTheme } = await freshTheme()
    expect(getTheme()).toBe('light')
  })
})
