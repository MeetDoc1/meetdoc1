import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin, type ProxyOptions } from 'vite'
import { defineConfig } from 'vitest/config'

const FORBIDDEN_VITE_KEY_SUBSTRINGS = [
  'SECRET',
  'ANTHROPIC',
  'GROQ',
  'SERVICE_ROLE',
  'BKASH_APP_KEY',
  'BKASH_PASSWORD',
  'BKASH_USERNAME',
  'RESEND',
]

const FORBIDDEN_SECRET_VALUE_PREFIXES = [
  /^sk-ant-api0[0-9]-/,
  /^gsk_[A-Za-z0-9]{20,}/,
  /^sb_secret_/,
  /^re_[A-Za-z0-9_]{20,}/,
  /^GOCSPX-/,
]

function blockForbiddenSecretEnvPlugin(): Plugin {
  return {
    name: 'meetdoc-block-frontend-secrets',
    config(_, { mode }) {
      const env = loadEnv(mode, process.cwd(), '')
      for (const [key, value] of Object.entries(env)) {
        if (!key.startsWith('VITE_')) continue
        const upperKey = key.toUpperCase()
        if (FORBIDDEN_VITE_KEY_SUBSTRINGS.some((sub) => upperKey.includes(sub))) {
          throw new Error(
            `[SECURITY BLOCK] "${key}" must NOT be exposed in web/.env with a VITE_ prefix. Move it to backend/.env or payments/.env.`
          )
        }
        const trimmed = (value || '').trim()
        if (FORBIDDEN_SECRET_VALUE_PREFIXES.some((pat) => pat.test(trimmed))) {
          throw new Error(
            `[SECURITY BLOCK] "${key}" appears to contain a private API secret token. Never expose secret tokens to client bundles.`
          )
        }
      }
    },
  }
}

const loggedOfflineProxyTargets = new Set<string>()

function createGracefulApiProxy(target: string, serviceLabel: string): ProxyOptions {
  return {
    target,
    changeOrigin: true,
    configure(proxy) {
      proxy.on('error', (err, _req, res) => {
        if (!loggedOfflineProxyTargets.has(target)) {
          loggedOfflineProxyTargets.add(target)
          console.warn(
            `[vite] ${serviceLabel} (${target}) is not running — continuing in frontend-only mode.`
          )
        }
        if (res && 'writeHead' in res && !res.headersSent) {
          res.writeHead(503, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              status: 'offline',
              whisper_ready: false,
              detail: `${serviceLabel} (${target}) is offline: ${err.message}`,
            })
          )
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), blockForbiddenSecretEnvPlugin()],
  build: {
    chunkSizeWarningLimit: 1500,
  },
  server: {
    proxy: {
      '/api/bkash': createGracefulApiProxy('http://127.0.0.1:8001', 'Local payments server'),
      '/api/notifications': createGracefulApiProxy('http://127.0.0.1:8001', 'Local payments server'),
      '/api': createGracefulApiProxy('http://127.0.0.1:8000', 'Local FastAPI backend'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
  },
})
