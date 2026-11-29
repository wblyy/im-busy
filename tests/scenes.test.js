import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SCENES, SCENE_BY_ID } from '../src/data/scenes.js'
import { CATEGORIES } from '../src/data/categories.js'
import { SLOT_KEYS } from '../src/services/time.js'
import { quickPickSceneId, quickSceneIds } from '../src/services/smart-defaults.js'
import { DEVICE_BRANDS } from '../src/data/devices.js'

const SCENES_DIR = path.resolve(__dirname, '../public/scenes')

describe('scene data', () => {
  it('has 24 scenes with unique ids', () => {
    expect(SCENES).toHaveLength(24)
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(24)
    expect(Object.keys(SCENE_BY_ID)).toHaveLength(24)
  })

  it('every scene is complete and well-formed', () => {
    for (const scene of SCENES) {
      expect(scene.id).toMatch(/^[a-z0-9-]+$/)
      expect(CATEGORIES[scene.category], `${scene.id} category`).toBeTruthy()
      expect(scene.emoji.length).toBeGreaterThan(0)
      expect(scene.names.en.length).toBeGreaterThan(0)
      expect(scene.names.zh.length).toBeGreaterThan(0)
      expect(scene.cameraHint.en.length).toBeGreaterThan(0)
      expect(scene.cameraHint.zh.length).toBeGreaterThan(0)
      expect(scene.gps.lat).toBeGreaterThanOrEqual(-90)
      expect(scene.gps.lat).toBeLessThanOrEqual(90)
      expect(scene.gps.lng).toBeGreaterThanOrEqual(-180)
      expect(scene.gps.lng).toBeLessThanOrEqual(180)
    }
  })

  it('ships four photos for every scene', () => {
    for (const scene of SCENES) {
      for (const slot of SLOT_KEYS) {
        const webp = path.join(SCENES_DIR, scene.id, `${slot}.webp`)
        const jpg = path.join(SCENES_DIR, scene.id, `${slot}.jpg`)
        expect(fs.existsSync(webp) || fs.existsSync(jpg), `${scene.id}/${slot}`).toBe(true)
      }
    }
  })

  it('quick pick always points at real scenes', () => {
    for (let hour = 0; hour < 24; hour++) {
      expect(SCENE_BY_ID[quickPickSceneId(hour)], `default scene at ${hour}:00`).toBeTruthy()
      const ids = quickSceneIds(hour)
      expect(ids).toHaveLength(5)
      for (const id of ids) expect(SCENE_BY_ID[id], `quick pill ${id}`).toBeTruthy()
    }
  })

  it('offers a device table the EXIF editor can render', () => {
    const brands = Object.keys(DEVICE_BRANDS)
    expect(brands.length).toBeGreaterThanOrEqual(9)
    for (const brand of brands) {
      expect(DEVICE_BRANDS[brand].length).toBeGreaterThan(0)
      expect(DEVICE_BRANDS[brand].every((m) => typeof m === 'string' && m.length > 0)).toBe(true)
    }
  })
})
