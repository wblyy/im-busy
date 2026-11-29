/**
 * im-busy generate proxy — Cloudflare Worker
 *
 * The PWA is served from GitHub Pages, which cannot hold an API key or run
 * code. This Worker is the only server the app talks to: it holds the provider
 * key, builds a scene prompt from the request, calls one image-editing model,
 * and returns the result as a data URL so the page can draw it into a canvas
 * (a remote URL would taint the canvas and break the EXIF save).
 *
 * The client contract is unchanged from the original app:
 *   POST /generate  { image: "data:image/jpeg;base64,…", sceneId, sceneName,
 *                     sceneCategory, hint }
 *   → 200 { image: "data:image/jpeg;base64,…", provider }
 *   → 4xx/5xx { error: "human readable" }
 *
 * Providers (set PROVIDER):
 *   fal    — FLUX.1 Kontext [pro], $0.04/image, FAL_KEY
 *   gemini — Gemini Flash Image ("nano banana"), GEMINI_API_KEY, GEMINI_MODEL
 *   ark    — 火山方舟 Seedream 4.0（国内、支付宝）, ARK_API_KEY, ARK_MODEL
 *   mock   — echoes the input; for wiring tests only
 */

const MAX_INPUT_BYTES = 6 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 55_000;

/** How the person should be re-placed, per scene. Short and concrete works best. */
export const SCENE_PROMPTS = {
  meeting:
    'sitting in a modern office meeting room, colleagues and a whiteboard in the background, midday light',
  overtime:
    'at a desk in a dark office at night, monitor glow on the face, papers and a coffee cup nearby',
  'home-office':
    'working at a home desk, laptop and a mug, soft daylight through a window, plants in the background',
  gym: 'in a gym, weight racks and mirrors behind, cool overhead lighting, athletic clothes',
  running: 'running outdoors on a park path, trees and morning haze behind, athletic clothes',
  yoga: 'in a yoga studio, wooden floor and mats, soft window light, calm atmosphere',
  subway: 'standing inside a subway car, handrails and windows, commuters blurred in the background',
  driving: 'sitting in the driver seat of a car, steering wheel and dashboard visible, daylight through the windshield',
  bus: 'sitting on a city bus, window with street behind, other passengers out of focus',
  supermarket: 'in a supermarket aisle, shelves of products behind, fluorescent store lighting',
  mall: 'inside a shopping mall, storefronts and escalators behind, bright indoor light',
  restaurant: 'at a restaurant table, plates and glasses in front, warm evening light, other diners blurred',
  cafe: 'at a cafe table with a coffee cup, wooden counter and window light behind',
  cooking: 'in a home kitchen cooking, pans and ingredients on the counter, warm task lighting',
  haircut: 'sitting in a barber chair inside a hair salon, mirrors and tools behind, salon lighting',
  hospital: 'in a hospital corridor waiting area, seats and signage behind, cool clinical light',
  bank: 'in a bank lobby queue, counters and signage behind, bright indoor light',
  library: 'in a library between bookshelves, warm reading light, quiet atmosphere',
  park: 'walking in a city park, trees and a path behind, late afternoon sun',
  cinema: 'sitting in a cinema row, screen glow and empty seats around, dim ambient light',
  hotel: 'in a hotel room, bed and window with city view behind, warm lamps',
  airport: 'at an airport gate, departure board and seats behind, bright terminal light',
  'driving-lesson':
    'in the driver seat of a driving school car with an instructor beside, dashboard visible, daylight',
  'convenience-store': 'inside a convenience store, shelves and a cooler behind, bright fluorescent light',
}

export const buildPrompt = (scene, hint) =>
  [
    'Edit this photo. Keep the person exactly the same: same face, identity, hair, body, clothing, pose and camera angle.',
    `Only change the surroundings and lighting so it looks like the person is ${scene}.`,
    hint ? `Context from the app: ${hint}.` : '',
    'Make it look like a real phone snapshot: natural available light, realistic colours, slight grain, sharp focus on the person.',
    'No text, no watermark, no borders, no collage, no extra fingers, do not beautify or reshape the face.',
  ]
    .filter(Boolean)
    .join(' ')

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const cors = corsHeaders(env, request)
    // Accept both /generate (Worker-native) and /api/generate (what the app
    // calls, and what the Vite dev proxy forwards).
    const path = url.pathname.replace(/^\/api(?=\/)/, '')

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }

    if (path === '/health') {
      return json({ ok: true, provider: providerName(env) }, 200, cors)
    }

    if (path !== '/generate') {
      return json({ error: 'Not found' }, 404, cors)
    }
    if (request.method !== 'POST') {
      return json({ error: 'Use POST' }, 405, cors)
    }

    let body
    try {
      body = await request.json()
    } catch {
      return json({ error: 'Invalid JSON body' }, 400, cors)
    }

    const image = body?.image
    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
      return json({ error: 'image must be a base64 data URL' }, 400, cors)
    }
    if (image.length > MAX_INPUT_BYTES) {
      return json({ error: 'image too large' }, 413, cors)
    }

    const limited = await rateLimit(request, env)
    if (limited) return json({ error: limited }, 429, cors)

    const sceneId = typeof body.sceneId === 'string' ? body.sceneId : ''
    const sceneName = typeof body.sceneName === 'string' ? body.sceneName : 'busy'
    const hint = typeof body.hint === 'string' ? body.hint : ''
    const scene = SCENE_PROMPTS[sceneId] || `busy with ${sceneName}`
    const prompt = buildPrompt(scene, hint)

    try {
      const out = await generate(providerName(env), { image, prompt, env })
      if (!out || !out.startsWith('data:image/')) {
        throw new Error('provider returned no image')
      }
      return json({ image: out, provider: providerName(env) }, 200, cors)
    } catch (err) {
      console.error('generate failed', err?.stack || err)
      const message = err?.message || 'generation failed'
      const status = /timeout|timed out/i.test(message) ? 504 : 502
      return json({ error: message }, status, cors)
    }
  },
}

function providerName(env) {
  return (env.PROVIDER || 'mock').toLowerCase()
}

function corsHeaders(env, request) {
  const origin = request.headers.get('Origin') || ''
  const allowed = (env.ALLOWED_ORIGINS || '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const allowOrigin = allowed.includes('*')
    ? '*'
    : allowed.includes(origin)
      ? origin
      : allowed[0] || 'null'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS, GET',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(payload, status, cors) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
  })
}

/**
 * Fixed-window per-IP limit. In-memory, so it is per isolate — enough to stop a
 * runaway loop, not a determined attacker. Set DAILY_LIMIT=0 to disable.
 */
const buckets = new Map()
async function rateLimit(request, env) {
  const limit = Number(env.DAILY_LIMIT ?? 30)
  if (!Number.isFinite(limit) || limit <= 0) return null
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const day = new Date().toISOString().slice(0, 10)
  const key = `${ip}:${day}`
  const used = buckets.get(key) || 0
  if (used >= limit) return `Daily limit of ${limit} generations reached`
  buckets.set(key, used + 1)
  return null
}

async function generate(provider, { image, prompt, env }) {
  if (provider === 'mock') {
    await new Promise((r) => setTimeout(r, 800))
    return image
  }
  if (provider === 'fal') return fal(image, prompt, env)
  if (provider === 'gemini') return gemini(image, prompt, env)
  if (provider === 'ark') return ark(image, prompt, env)
  throw new Error(`unknown PROVIDER "${provider}"`)
}

function withTimeout() {
  return typeof AbortSignal !== 'undefined' && AbortSignal.timeout
    ? AbortSignal.timeout(PROVIDER_TIMEOUT_MS)
    : undefined
}

/** FLUX.1 Kontext [pro] — https://fal.ai/models/fal-ai/flux-pro/kontext */
async function fal(image, prompt, env) {
  const res = await fetch('https://fal.run/fal-ai/flux-pro/kontext', {
    method: 'POST',
    headers: { Authorization: `Key ${env.FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_url: image, // fal accepts a base64 data URI here
      aspect_ratio: '3:4',
      output_format: 'jpeg',
      safety_tolerance: '3',
      sync_mode: true, // ask for a data URI back instead of a hosted file
    }),
    signal: withTimeout(),
  })
  if (!res.ok) throw new Error(`fal ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json()
  const url = data?.images?.[0]?.url
  if (!url) throw new Error('fal returned no image')
  if (url.startsWith('data:')) return url
  // Fall back to inlining a hosted file so the page can still draw it.
  const bin = await fetch(url)
  if (!bin.ok) throw new Error(`fal image fetch ${bin.status}`)
  const mime = bin.headers.get('content-type') || 'image/jpeg'
  return `data:${mime};base64,${toBase64(await bin.arrayBuffer())}`
}

/** Gemini Flash Image ("nano banana") — generativelanguage.googleapis.com */
async function gemini(image, prompt, env) {
  const model = env.GEMINI_MODEL || 'gemini-3.1-flash-image'
  const [meta, base64] = image.split(',')
  const mime = meta.match(/data:(.*?);/)?.[1] || 'image/jpeg'
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }],
          },
        ],
        generationConfig: { responseModalities: ['IMAGE'] },
      }),
      signal: withTimeout(),
    },
  )
  if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json()
  const parts = data?.candidates?.[0]?.content?.parts || []
  const inline = parts.find((p) => p.inlineData || p.inline_data)
  const payload = inline?.inlineData || inline?.inline_data
  if (!payload?.data) throw new Error('gemini returned no image')
  return `data:${payload.mimeType || payload.mime_type || 'image/jpeg'};base64,${payload.data}`
}

/** 火山方舟 Seedream 4.0 — https://www.volcengine.com/docs/82379 */
async function ark(image, prompt, env) {
  const res = await fetch('https://ark.cn-beijing.volces.com/api/v3/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.ARK_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.ARK_MODEL || 'doubao-seedream-4-0-250828',
      prompt,
      image,
      size: '1024x1536',
      response_format: 'b64_json',
      watermark: false,
    }),
    signal: withTimeout(),
  })
  if (!res.ok) throw new Error(`ark ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json()
  const item = data?.data?.[0]
  if (item?.b64_json) return `data:image/jpeg;base64,${item.b64_json}`
  if (item?.url) {
    const bin = await fetch(item.url)
    const mime = bin.headers.get('content-type') || 'image/jpeg'
    return `data:${mime};base64,${toBase64(await bin.arrayBuffer())}`
  }
  throw new Error('ark returned no image')
}

function toBase64(buffer) {
  let binary = ''
  const bytes = new Uint8Array(buffer)
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}
