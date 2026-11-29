import { describe, expect, it } from 'vitest'
import { getCurrentSlot, isHourInSlot, slotForHour } from '../src/services/time.js'

describe('time slots', () => {
  it('maps every hour to exactly one slot', () => {
    const slots = Array.from({ length: 24 }, (_, h) => slotForHour(h))
    expect(slots.slice(6, 12).every((s) => s === 'morning')).toBe(true)
    expect(slots.slice(12, 18).every((s) => s === 'afternoon')).toBe(true)
    expect(slots.slice(18, 22).every((s) => s === 'evening')).toBe(true)
    expect([22, 23, 0, 1, 5].every((h) => slotForHour(h) === 'night')).toBe(true)
  })

  it('treats slot boundaries as half-open intervals', () => {
    expect(isHourInSlot(6, 6, 12)).toBe(true)
    expect(isHourInSlot(12, 6, 12)).toBe(false)
    expect(isHourInSlot(22, 22, 6)).toBe(true)
    expect(isHourInSlot(5, 22, 6)).toBe(true)
    expect(isHourInSlot(6, 22, 6)).toBe(false)
  })

  it('reads the current slot from a date', () => {
    expect(getCurrentSlot(new Date(2026, 10, 30, 7, 30))).toBe('morning')
    expect(getCurrentSlot(new Date(2026, 10, 30, 23, 0))).toBe('night')
  })
})
