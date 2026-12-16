import { useEffect, useState } from 'react'
import { CheckIcon } from '../Icons'

export const SANDBOX_WALLET_NUMBER = '01929918378'
export const SANDBOX_OTP = '123456'
export const SANDBOX_PIN = '12121'

interface BkashSandboxHelperProps {
  language?: 'en' | 'bn'
}

function copyTextFallback(value: string): boolean {
  if (typeof document === 'undefined') return false
  const el = document.createElement('textarea')
  el.value = value
  el.setAttribute('readonly', '')
  el.style.position = 'fixed'
  el.style.opacity = '0'
  document.body.appendChild(el)
  el.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(el)
  }
}

export const BkashSandboxHelper: React.FC<BkashSandboxHelperProps> = ({ language = 'en' }) => {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  const handleCopy = async () => {
    let ok: boolean
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(SANDBOX_WALLET_NUMBER)
        ok = true
      } catch {
        ok = copyTextFallback(SANDBOX_WALLET_NUMBER)
      }
    } else {
      ok = copyTextFallback(SANDBOX_WALLET_NUMBER)
    }
    if (ok) setCopied(true)
  }

  return (
    <div className="bkash-sandbox-card" role="group" aria-label="bKash Sandbox Test Credentials">
      <div className="bkash-sandbox-top">
        <span className="bkash-mode-pill" style={{ padding: '2px 8px', fontSize: '0.67rem' }}>
          {language === 'bn' ? 'স্যান্ডবক্স টেস্ট' : 'Sandbox Test'}
        </span>
        <div className="bkash-sandbox-kv">
          <span className="bkash-sandbox-tag">
            OTP <strong>{SANDBOX_OTP}</strong>
          </span>
          <span className="bkash-sandbox-tag">
            PIN <strong>{SANDBOX_PIN}</strong>
          </span>
        </div>
      </div>

      <div className="bkash-sandbox-copy-row">
        <code className="bkash-sandbox-number">{SANDBOX_WALLET_NUMBER}</code>
        <button
          type="button"
          className={`bkash-copy-btn ${copied ? 'is-copied' : ''}`}
          onClick={() => void handleCopy()}
          aria-label="Copy sandbox bKash number"
        >
          {copied ? (
            <>
              <CheckIcon size={13} />
              <span>{language === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
            </>
          ) : (
            <>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>{language === 'bn' ? 'কপি' : 'Copy'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}
