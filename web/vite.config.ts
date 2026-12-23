import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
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

export default defineConfig({
  plugins: [react(), blockForbiddenSecretEnvPlugin()],
  build: {
    chunkSizeWarningLimit: 1500,
  },
  server: {
    proxy: {
      '/api/bkash': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
      '/api/notifications': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
  },
})
