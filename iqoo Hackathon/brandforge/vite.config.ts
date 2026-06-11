import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import fs from 'fs'

// Read a JSON request body off a Node IncomingMessage (Vite's connect server doesn't parse bodies).
function readJsonBody(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk: any) => { raw += chunk })
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}) } catch (e) { reject(e) } })
    req.on('error', reject)
  })
}

// Dev-only endpoint: POST /api/generate-image { prompt, brandName }
//   1. generates a brand visual with OpenRouter (Gemini 2.5 Flash Image) on the server,
//   2. SAVES the PNG into public/generated-images/  (open this folder to verify generation),
//   3. returns { imageUrl } pointing at that saved file — served same-origin by Vite, so the
//      phone can display it with no CORS / mixed-content / paywall issues.
function imageAgentPlugin(apiKey: string): Plugin {
  const outDir = path.resolve(__dirname, 'public/generated-images')
  return {
    name: 'brandforge-image-agent',
    configureServer(server) {
      fs.mkdirSync(outDir, { recursive: true })
      server.middlewares.use('/api/generate-image', async (req, res) => {
        const sendJson = (code: number, obj: any) => {
          res.statusCode = code
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(obj))
        }
        if (req.method !== 'POST') return sendJson(405, { error: 'Method Not Allowed' })
        try {
          if (!apiKey) return sendJson(500, { error: 'No VITE_OPENROUTER_API_KEY on the server (.env.local).' })
          const body = await readJsonBody(req)
          const brandName = body.brandName || 'BrandForge'
          const concept = body.prompt || 'premium specialty coffee product photo'
          const fullPrompt = `Create a single, scroll-stopping social media visual for the brand "${brandName}". Concept: ${concept}. Style: premium commercial product photography, vibrant, clean composition, social-media ready, no text or watermark.`

          const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'X-Title': 'BrandForge App',
            },
            body: JSON.stringify({
              model: 'google/gemini-2.5-flash-image',
              messages: [{ role: 'user', content: fullPrompt }],
              modalities: ['image', 'text'],
            }),
          })
          if (!r.ok) {
            const t = await r.text().catch(() => r.statusText)
            return sendJson(502, { error: `OpenRouter ${r.status}: ${String(t).slice(0, 200)}` })
          }
          const data: any = await r.json()
          const dataUrl: string | undefined = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url
          if (!dataUrl) return sendJson(502, { error: 'OpenRouter returned no image data.' })

          const match = /^data:(image\/[\w+]+);base64,(.+)$/s.exec(dataUrl)
          const ext = match ? match[1].split('/')[1].replace('+xml', '') : 'png'
          const b64 = match ? match[2] : dataUrl.split(',')[1]
          const safe = String(brandName).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'brandforge'
          const fileName = `${safe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
          fs.writeFileSync(path.join(outDir, fileName), Buffer.from(b64, 'base64'))
          console.log(`[image-agent] saved public/generated-images/${fileName}`)

          return sendJson(200, { imageUrl: `/generated-images/${fileName}`, fileName })
        } catch (err: any) {
          return sendJson(500, { error: String(err?.message || err) })
        }
      })
    },
  }
}

export default defineConfig(({ command, mode }) => {
  // Load env (incl. .env.local) so the dev server can call OpenRouter for server-side image gen.
  const env = loadEnv(mode, process.cwd(), '')

  // Serve dev over HTTPS so phones get a SECURE CONTEXT (required for WebGPU + SharedArrayBuffer).
  // Without HTTPS, `navigator.gpu` is undefined on a LAN IP and MediaPipe/Gemma cannot start.
  const keyPath = path.resolve(__dirname, 'certs/key.pem')
  const certPath = path.resolve(__dirname, 'certs/cert.pem')
  const useHttps =
    command === 'serve' && fs.existsSync(keyPath) && fs.existsSync(certPath)

  return {
    publicDir: command === 'serve' ? 'public' : false,
    plugins: [
      react(),
      tailwindcss(),
      imageAgentPlugin(env.VITE_OPENROUTER_API_KEY || ''),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'robots.txt'],
        manifest: {
          name: 'BrandForge',
          short_name: 'BrandForge',
          description: 'On-device brand manager and content synthesizer',
          theme_color: '#ff6b00',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png'
            }
          ]
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 30 * 1024 * 1024 // up to 30MB to cache WebAssembly runtimes perfectly!
        }
      })
    ],
    server: {
      host: true, // listen on 0.0.0.0 so the phone can reach it over the LAN
      ...(useHttps
        ? {
            https: {
              key: fs.readFileSync(keyPath),
              cert: fs.readFileSync(certPath)
            }
          }
        : {}),
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless'
      }
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src')
      }
    }
  }
})
