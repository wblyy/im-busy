import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  localStorage.clear()
})

describe('storage', () => {
  it('round-trips values through localStorage', async () => {
    const { getItem, setItem } = await import('../src/services/storage.js')
    setItem('k', 'v')
    expect(getItem('k')).toBe('v')
  })

  it('survives a throwing localStorage by using memory', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    })
    vi.resetModules()
    const { getItem, setItem } = await import('../src/services/storage.js')
    expect(() => setItem('k', 'v2')).not.toThrow()
    expect(getItem('k')).toBe('v2')
  })
})
