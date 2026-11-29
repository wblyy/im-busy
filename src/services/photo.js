/**
 * Scene photo URLs, existence probing and preloading.
 *
 * Photos live in `public/scenes/{sceneId}/{slot}.{webp,jpg}`. Every scene is
 * supposed to ship four slots, but the app must never show a broken image if a
 * scene is missing one — so a probe walks webp → jpg → afternoon → any other
 * slot → placeholder.
 */
const BASE = import.meta.env?.BASE_URL ?? '/'
const SCENES_DIR = `${BASE}scenes/`
export const PLACEHOLDER_PHOTO = `${SCENES_DIR}placeholder.svg`

/** Candidate URL for one exact slot, preferring webp. */
export function scenePhotoUrl(sceneId, slot, ext = 'webp') {
  return `${SCENES_DIR}${sceneId}/${slot}.${ext}`
}

/** Cheap HEAD probe: does this URL actually exist on the server? */
export function urlExists(url) {
  return fetch(url, { method: 'HEAD' })
    .then((res) => res.ok)
    .catch(() => false)
}

/**
 * Best usable photo URL for a scene + slot, tolerating missing files.
 * Never rejects — falls back to the placeholder.
 */
export async function resolveScenePhoto(sceneId, slot) {
  const webp = scenePhotoUrl(sceneId, slot, 'webp')
  if (await urlExists(webp)) return webp

  const jpg = scenePhotoUrl(sceneId, slot, 'jpg')
  if (await urlExists(jpg)) return jpg

  if (slot !== 'afternoon') {
    const afternoonWebp = scenePhotoUrl(sceneId, 'afternoon', 'webp')
    if (await urlExists(afternoonWebp)) return afternoonWebp
  }

  for (const other of ['morning', 'evening', 'night']) {
    if (other === slot) continue
    const candidate = scenePhotoUrl(sceneId, other, 'webp')
    if (await urlExists(candidate)) return candidate
  }

  return PLACEHOLDER_PHOTO
}

/** Decode this URL into the image cache; resolves even on failure. */
export function preloadImage(url) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = resolve
    img.onerror = resolve
    img.src = url
  })
}

/** Warm the cache for the scenes either side of the active one. */
export function preloadNeighborScenes(scenes, index, slot) {
  const neighbors = [index - 1, index + 1].filter((i) => i >= 0 && i < scenes.length)
  for (const i of neighbors) preloadImage(scenePhotoUrl(scenes[i].id, slot))
}
