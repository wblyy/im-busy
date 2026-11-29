/**
 * localStorage that never throws.
 *
 * The app runs inside cross-origin iframes (Trooly's interview player used to
 * be one), in private windows, and on locked-down mobile browsers. Every one of
 * those can make `localStorage` throw on access, so nothing here is allowed to
 * bubble an exception into the UI. When localStorage is unavailable we fall
 * back to an in-memory map: settings just do not survive a reload.
 */
const memory = new Map()

function probe() {
  try {
    const key = '__im_busy_probe__'
    localStorage.setItem(key, '1')
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

const available = typeof window !== 'undefined' && probe()

export function getItem(key) {
  if (available) {
    try {
      return localStorage.getItem(key)
    } catch {
      /* fall through to memory */
    }
  }
  return memory.get(key) ?? null
}

export function setItem(key, value) {
  if (available) {
    try {
      localStorage.setItem(key, value)
      return
    } catch {
      /* fall through to memory */
    }
  }
  memory.set(key, String(value))
}
