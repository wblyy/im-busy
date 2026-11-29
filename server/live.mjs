/**
 * Run the production Worker code on this machine, with real provider keys.
 *
 * Same port and same routes as the mock, so the Vite dev proxy reaches it and
 * you can validate image quality before deploying anything:
 *
 *   PROVIDER=fal FAL_KEY=xxxx node server/live.mjs
 *   PROVIDER=gemini GEMINI_API_KEY=xxxx node server/live.mjs
 *   PROVIDER=ark ARK_API_KEY=xxxx node server/live.mjs
 *
 * Then open http://127.0.0.1:5173/im-busy/ and use "Make your own".
 */
import http from 'node:http'
import worker from './worker.js'

const PORT = Number(process.env.PORT || 8787)

// Everything the Worker reads from env, taken from the shell.
const env = {
  PROVIDER: process.env.PROVIDER || 'mock',
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || '*',
  DAILY_LIMIT: process.env.DAILY_LIMIT || '0',
  FAL_KEY: process.env.FAL_KEY,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  ARK_API_KEY: process.env.ARK_API_KEY,
  ARK_MODEL: process.env.ARK_MODEL,
}

if (env.PROVIDER !== 'mock') {
  const keyFor = { fal: 'FAL_KEY', gemini: 'GEMINI_API_KEY', ark: 'ARK_API_KEY' }[env.PROVIDER]
  if (!keyFor || !env[keyFor]) {
    console.error(`PROVIDER=${env.PROVIDER} needs ${keyFor || 'a provider key'} in the environment`)
    process.exit(1)
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const request = new Request(`http://127.0.0.1:${PORT}${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    })
    const response = await worker.fetch(request, env)
    response.headers.forEach((value, key) => res.setHeader(key, value))
    res.writeHead(response.status)
    res.end(Buffer.from(await response.arrayBuffer()))
    console.log(`${req.method} ${req.url} → ${response.status}`)
  } catch (err) {
    console.error('proxy error', err)
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: String(err?.message || err) }))
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`live generate proxy on http://127.0.0.1:${PORT} (provider=${env.PROVIDER})`)
})
