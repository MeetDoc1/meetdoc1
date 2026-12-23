#!/usr/bin/env node
import { execFileSync } from 'node:child_process'

const FORBIDDEN_FILE_PATTERNS = [
  /(^|\/)\.env($|\.(?!example$).+)/i,
  /\.(pem|key|p12|pfx|keystore|jks)$/i,
  /(service[-_]?account|credentials)\.json$/i,
]

const SECRET_PATTERNS = [
  { name: 'Anthropic API Key', regex: /sk-ant-api0[0-9]-[A-Za-z0-9_-]{20,}/ },
  { name: 'Groq API Key', regex: /\bgsk_[A-Za-z0-9]{20,}\b/ },
  { name: 'Supabase Secret Key', regex: /\bsb_secret_[A-Za-z0-9_-]{16,}\b/ },
  { name: 'Resend API Key', regex: /\bre_[A-Za-z0-9_]{20,}\b/ },
  { name: 'Google OAuth Client Secret', regex: /\bGOCSPX-[A-Za-z0-9_-]{16,}\b/ },
  { name: 'Private Key Block', regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
]

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8' })
}

export function scanStagedChanges() {
  const stagedRaw = runGit(['diff', '--cached', '--name-only', '--diff-filter=ACMR'])
  const stagedFiles = stagedRaw
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean)

  const errors = []

  for (const file of stagedFiles) {
    if (FORBIDDEN_FILE_PATTERNS.some((pat) => pat.test(file))) {
      errors.push(`Blocked secret/env file staged for commit: ${file}`)
    }
  }

  for (const file of stagedFiles) {
    if (file.endsWith('.env.example')) continue
    let diff = ''
    try {
      diff = runGit(['diff', '--cached', '-U0', '--', file])
    } catch {
      continue
    }
    const addedLines = diff
      .split(/\r?\n/)
      .filter((line) => line.startsWith('+') && !line.startsWith('+++'))

    for (const line of addedLines) {
      for (const { name, regex } of SECRET_PATTERNS) {
        if (regex.test(line)) {
          errors.push(`Detected possible ${name} in staged diff for "${file}". Move it to a gitignored .env file.`)
        }
      }
    }
  }

  return errors
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('check-staged-secrets.mjs')) {
  const issues = scanStagedChanges()
  if (issues.length > 0) {
    console.error('\n[SECURITY BLOCK] Secret or credential leak detected before commit:\n')
    for (const msg of issues) console.error(`  - ${msg}`)
    console.error('\nFix: Unstage the file with `git reset HEAD <file>` and place secrets only inside gitignored backend/.env or payments/.env.\n')
    process.exit(1)
  }
}
