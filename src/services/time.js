/**
 * Time-of-day slots.
 *
 * The whole product pivots on "what time is it" — the default scene, the photo
 * that gets shown first, and the UI atmosphere colour all derive from it.
 */
export const TIME_SLOTS = {
  morning: { start: 6, end: 12, label: { en: 'Morning', zh: '早上' } },
  afternoon: { start: 12, end: 18, label: { en: 'Afternoon', zh: '下午' } },
  evening: { start: 18, end: 22, label: { en: 'Evening', zh: '傍晚' } },
  night: { start: 22, end: 6, label: { en: 'Night', zh: '夜晚' } },
}

/** Slot keys in display order (dots in the photo viewer). */
export const SLOT_KEYS = Object.keys(TIME_SLOTS)

/** True when `hour` falls inside [start, end), handling the wrap past midnight. */
export function isHourInSlot(hour, start, end) {
  return start > end ? hour >= start || hour < end : hour >= start && hour < end
}

/** Slot name for a given hour (0-23). */
export function slotForHour(hour) {
  for (const key of SLOT_KEYS) {
    const { start, end } = TIME_SLOTS[key]
    if (isHourInSlot(hour, start, end)) return key
  }
  return 'afternoon'
}

/** Slot name for right now. */
export function getCurrentSlot(now = new Date()) {
  return slotForHour(now.getHours())
}

/** Localised slot label, e.g. "早上". */
export function slotLabel(slot, lang = 'en') {
  return TIME_SLOTS[slot]?.label[lang] ?? TIME_SLOTS[slot]?.label.en ?? slot
}
