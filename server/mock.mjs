/**
 * Local stand-in for the generate Worker.
 *
 * `npm run dev` proxies /api to this server so the whole camera → generate →
 * custom slot → save flow can be exercised without a provider key. It echoes
 * the uploaded photo back, tinted, after a short delay.
 *
 *   node server/mock.mjs        # :8787
 */
import http from 'node:http'

const PORT = Number(process.env.PORT || 8787)

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS, GET')

  if (req.method === 'OPTIONS') {
    res.writeHead(204).end()
    return
  }
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, provider: 'mock' }))
    return
  }
  if (req.url !== '/api/generate' || req.method !== 'POST') {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Not found' }))
    return
  }

  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
    if (raw.length > 8 * 1024 * 1024) req.destroy()
  })
  req.on('end', async () => {
    try {
      const { image, sceneName } = JSON.parse(raw)
      if (!image?.startsWith('data:image/')) throw new Error('image required')
      console.log(`[mock] generate scene=${sceneName || '?'} bytes=${image.length}`)
      // Simulate provider latency so the loading state is visible.
      await new Promise((r) => setTimeout(r, 1200))
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ image, provider: 'mock' }))
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: err.message }))
    }
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock generate server on http://127.0.0.1:${PORT}/api/generate`)
})
