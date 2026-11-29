import { describe, expect, it } from 'vitest'
import { SCENE_PROMPTS, buildPrompt } from '../server/worker.js'
import { SCENES } from '../src/data/scenes.js'

describe('generate prompt', () => {
  it('covers every scene in the app', () => {
    for (const scene of SCENES) {
      expect(SCENE_PROMPTS[scene.id], `missing prompt for ${scene.id}`).toBeTruthy()
      expect(SCENE_PROMPTS[scene.id].length).toBeGreaterThan(20)
    }
  })

  it('protects the person while describing the place', () => {
    const prompt = buildPrompt(SCENE_PROMPTS.meeting, '拍一下会议室')
    expect(prompt).toMatch(/same face, identity/i)
    expect(prompt).toContain('meeting room')
    expect(prompt).toMatch(/no text, no watermark/i)
    expect(prompt).toContain('拍一下会议室')
  })

  it('keeps the scene clause optional', () => {
    expect(buildPrompt('sitting at a desk')).not.toContain('Context from the app')
  })
})
