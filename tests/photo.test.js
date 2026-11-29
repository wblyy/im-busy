import { afterEach, describe, expect, it, vi } from 'vitest'
import { PLACEHOLDER_PHOTO, resolveScenePhoto, scenePhotoUrl } from '../src/services/photo.js'

const BASE = import.meta.env.BASE_URL
const url = (path) => `${BASE}scenes/${path}`

function stubFetch(available) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => ({ ok: available.includes(url) })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('photo URLs', () => {
  it('defaults to webp', () => {
    expect(scenePhotoUrl('gym', 'morning')).toBe(url('gym/morning.webp'))
    expect(scenePhotoUrl('gym', 'morning', 'jpg')).toBe(url('gym/morning.jpg'))
  })

  it('prefers the exact webp slot', async () => {
    stubFetch([url('gym/morning.webp')])
    await expect(resolveScenePhoto('gym', 'morning')).resolves.toBe(url('gym/morning.webp'))
  })

  it('falls back to jpg when webp is missing', async () => {
    stubFetch([url('gym/morning.jpg')])
    await expect(resolveScenePhoto('gym', 'morning')).resolves.toBe(url('gym/morning.jpg'))
  })

  it('falls back to the afternoon shot before trying other slots', async () => {
    stubFetch([url('gym/afternoon.webp')])
    await expect(resolveScenePhoto('gym', 'morning')).resolves.toBe(url('gym/afternoon.webp'))
  })

  it('uses the placeholder when a scene has no photos at all', async () => {
    stubFetch([])
    await expect(resolveScenePhoto('ghost', 'night')).resolves.toBe(PLACEHOLDER_PHOTO)
  })
})
