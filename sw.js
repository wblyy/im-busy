/**
 * Service worker — offline cache for scene photos and the app shell.
 *
 * Every path is resolved against the registration scope, because the app is
 * deployed under a sub-path (/im-busy/ on GitHub Pages). Hard-coded absolute
 * paths would 404 there and make install() reject, leaving the app with no
 * offline cache at all.
 */

const CACHE = 'im-busy-v5'
const BASE = new URL(self.registration.scope).pathname // e.g. "/im-busy/"
const SCENES = `${BASE}scenes/`

const PRECACHE = [`${SCENES}placeholder.svg`]

self.addEventListener('install', (e) => {
  // A missing precache entry must not block activation — the app still works
  // online, and scene photos get cached on first use.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE).catch(() => undefined)))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  )
  self.clients.claim()
})

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Scene photos: cache-first (large files, don't change)
  if (url.pathname.startsWith(SCENES)) {
    e.respondWith(
      caches.match(request).then(cached =>
        cached || fetch(request).then(resp => {
          if (resp.ok) {
            const clone = resp.clone()
            caches.open(CACHE).then(c => c.put(request, clone))
          }
          return resp
        })
      )
    )
    return
  }

  // App shell (HTML, JS, CSS): network-first, fall back to cache
  e.respondWith(
    fetch(request)
      .then(resp => {
        if (resp.ok) {
          const clone = resp.clone()
          caches.open(CACHE).then(c => c.put(request, clone))
        }
        return resp
      })
      .catch(() => caches.match(request))
  )
})
