import { describe, expect, it } from 'vitest'
import en from '../src/locales/en.js'
import zh from '../src/locales/zh.js'

describe('locales', () => {
  it('exposes exactly the same keys in both languages', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  })

  it('has no empty strings', () => {
    for (const [key, value] of Object.entries({ ...en, ...zh })) {
      expect(value, key).toBeTruthy()
      expect(String(value).trim().length, key).toBeGreaterThan(0)
    }
  })

  it('keeps the chat copy that carries the product metaphor', () => {
    for (const key of ['chat.msg1', 'chat.msg2', 'chat.send', 'chat.sent', 'chat.after']) {
      expect(en[key], key).toBeTruthy()
      expect(zh[key], key).toBeTruthy()
    }
  })
})

describe('partner replies', () => {
  it('has a line for every scene in both languages', async () => {
    const { SCENES } = await import('../src/data/scenes.js')
    for (const scene of SCENES) {
      const key = `chat.reply.${scene.id}`
      expect(en[key], `en ${key}`).toBeTruthy()
      expect(zh[key], `zh ${key}`).toBeTruthy()
      // the line should react to the scene, not repeat the generic fallback
      expect(en[key]).not.toBe(en['chat.after'])
      expect(zh[key]).not.toBe(zh['chat.after'])
    }
  })
})
