import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

// In development the E2 and E3 engines are reached through this proxy so the
// browser never makes a cross-origin call. E3 sends no CORS headers, so a
// direct browser call to it always fails; the proxy (or the local fallback)
// covers that.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const e2 = env.E2_PROXY_TARGET || 'https://os-engine-mini-project.onrender.com'
  const e3 = env.E3_PROXY_TARGET || 'https://dsa-engine.onrender.com'
  const e1 = env.E1_PROXY_TARGET || 'http://localhost:10000'
  const proxy = (target: string, prefix: string) => ({
    target,
    changeOrigin: true,
    secure: true,
    rewrite: (path: string) => path.replace(new RegExp(`^${prefix}`), ''),
    // Server-to-server calls carry no Origin, so E1's CORS allow-list does not
    // need the dev origin added to it.
    configure: (p: { on: (event: 'proxyReq', fn: (req: { removeHeader: (name: string) => void }) => void) => void }) => {
      p.on('proxyReq', (req) => req.removeHeader('origin'))
    },
  })
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/proxy/e1': proxy(e1, '/proxy/e1'),
        '/proxy/e2': proxy(e2, '/proxy/e2'),
        '/proxy/e3': proxy(e3, '/proxy/e3'),
      },
    },
  }
})
