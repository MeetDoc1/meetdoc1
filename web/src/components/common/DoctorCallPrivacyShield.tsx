import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

interface DoctorCallPrivacyShieldProps {
  enabled: boolean
  doctorName: string
  roomLabel: string
  isBn?: boolean
  children: ReactNode
}

const CAPTURE_LOCKOUT_MS = 5_000

function isScreenshotOrInspectShortcut(event: KeyboardEvent): string | null {
  const key = event.key
  const lower = key.toLowerCase()

  if (key === 'PrintScreen' || event.code === 'PrintScreen') {
    return 'PrintScreen key blocked'
  }
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && lower === 's') {
    return 'Screen capture shortcut blocked'
  }
  if (event.metaKey && event.shiftKey && ['3', '4', '5'].includes(key)) {
    return 'macOS screenshot shortcut blocked'
  }
  if ((event.ctrlKey || event.metaKey) && lower === 'p') {
    return 'Print / PDF capture blocked'
  }
  if (
    key === 'F12' ||
    ((event.ctrlKey || event.metaKey) && event.shiftKey && ['i', 'j', 'c'].includes(lower))
  ) {
    return 'Developer inspection blocked during call'
  }
  return null
}

/**
 * Doctor-only anti-screenshot & patient dignity privacy shield for live consultation rooms.
 * - Immediately blacks out the patient video stage on screenshot shortcuts, print, DevTools,
 *   or window focus loss (e.g., Windows Snipping Tool Win+Shift+S).
 * - Disables right-click, drag, and text selection inside the video stage.
 * - Stamps a subtle live forensic watermark (Doctor Name · Room · Time) across every frame.
 * - Completely transparent pass-through when enabled is false (Patients / Admins unaffected).
 */
export function DoctorCallPrivacyShield({
  enabled,
  doctorName,
  roomLabel,
  isBn = false,
  children,
}: DoctorCallPrivacyShieldProps) {
  const [curtainReason, setCurtainReason] = useState<string | null>(null)
  const [focusLost, setFocusLost] = useState(false)
  const [blockedAttempts, setBlockedAttempts] = useState(0)
  const [watermarkClock, setWatermarkClock] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  )
  const lockoutTimerRef = useRef<number | null>(null)

  const triggerCaptureBlock = useCallback((reason: string) => {
    setCurtainReason(reason)
    setBlockedAttempts((prev) => prev + 1)

    // Best-effort clipboard scrub on PrintScreen (no-op if browser disallows)
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText('').catch(() => {})
      }
    } catch {
      // Ignore clipboard permission errors
    }

    if (lockoutTimerRef.current !== null) {
      window.clearTimeout(lockoutTimerRef.current)
    }
    lockoutTimerRef.current = window.setTimeout(() => {
      setCurtainReason(null)
      lockoutTimerRef.current = null
    }, CAPTURE_LOCKOUT_MS)
  }, [])

  useEffect(() => {
    if (!enabled) return
    const clockTimer = window.setInterval(() => {
      setWatermarkClock(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      )
    }, 10_000)
    return () => window.clearInterval(clockTimer)
  }, [enabled])

  useEffect(() => {
    if (!enabled) return

    const onKeyDown = (event: KeyboardEvent) => {
      const reason = isScreenshotOrInspectShortcut(event)
      if (!reason) return
      event.preventDefault()
      event.stopPropagation()
      triggerCaptureBlock(reason)
    }

    const onKeyUp = (event: KeyboardEvent) => {
      // Some OSes only emit PrintScreen on keyup
      if (event.key === 'PrintScreen' || event.code === 'PrintScreen') {
        event.preventDefault()
        triggerCaptureBlock('PrintScreen key blocked')
      }
    }

    const onWindowBlur = () => {
      setFocusLost(true)
    }

    const onWindowFocus = () => {
      setFocusLost(false)
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        setFocusLost(true)
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('focus', onWindowFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('focus', onWindowFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (lockoutTimerRef.current !== null) {
        window.clearTimeout(lockoutTimerRef.current)
        lockoutTimerRef.current = null
      }
    }
  }, [enabled, triggerCaptureBlock])

  if (!enabled) {
    return <>{children}</>
  }

  const isBlackedOut = Boolean(curtainReason) || focusLost
  const watermarkText = `${doctorName} · ${roomLabel} · ${watermarkClock}`

  return (
    <div
      className="doctor-privacy-shield-root"
      onContextMenu={(e) => {
        e.preventDefault()
        triggerCaptureBlock('Right-click disabled during consultation')
      }}
      onDragStart={(e) => e.preventDefault()}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* Underlying video stage — hidden & blurred whenever capture shield trips */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          filter: isBlackedOut ? 'blur(28px)' : 'none',
          opacity: isBlackedOut ? 0.04 : 1,
          transition: 'opacity 0.08s ease, filter 0.08s ease',
        }}
      >
        {children}
      </div>

      {/* Subtle diagonal forensic watermark stamped over Doctor's live view */}
      {!isBlackedOut && (
        <div
          aria-hidden="true"
          data-testid="doctor-forensic-watermark"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 8,
            overflow: 'hidden',
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            alignContent: 'space-around',
            justifyItems: 'center',
            padding: '24px',
          }}
        >
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              style={{
                transform: 'rotate(-22deg)',
                fontSize: '0.78rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: 'rgba(255, 255, 255, 0.22)',
                textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)',
                whiteSpace: 'nowrap',
              }}
            >
              {watermarkText}
            </span>
          ))}
        </div>
      )}

      {/* Instant Blackout Curtain on screenshot shortcut or focus loss (Snipping Tool) */}
      {isBlackedOut && (
        <div
          role="alert"
          data-testid="doctor-screenshot-blocked-curtain"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 25,
            background: 'rgba(2, 6, 23, 0.97)',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '24px',
            gap: '10px',
          }}
        >
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '14px',
              background: 'rgba(239, 68, 68, 0.18)',
              color: '#f87171',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <line x1="9" y1="9" x2="15" y2="15" />
              <line x1="15" y1="9" x2="9" y2="15" />
            </svg>
          </div>
          <strong style={{ fontSize: '1.08rem', color: '#fecaca' }}>
            {isBn
              ? 'স্ক্রিনশট / স্ক্রিন ক্যাপচার ব্লক করা হয়েছে'
              : 'Screenshot / Screen Capture Blocked'}
          </strong>
          <span
            style={{ fontSize: '0.84rem', color: '#cbd5e1', maxWidth: '380px', lineHeight: 1.5 }}
          >
            {curtainReason
              ? `${curtainReason}. `
              : isBn
                ? 'কলের উইন্ডো ফোকাস হারালে রোগীর গোপনীয়তা রক্ষায় ভিডিও স্বয়ংক্রিয়ভাবে লুকানো হয়। '
                : 'Patient video is automatically hidden when the call window loses focus (e.g., Snipping Tool or external capture). '}
            {isBn
              ? 'চিকিৎসা কলের সময় স্ক্রিনশট নেওয়া কঠোরভাবে নিষিদ্ধ।'
              : 'Capturing patient video during consultations is strictly prohibited.'}
          </span>
          {blockedAttempts > 0 && (
            <span
              style={{
                fontSize: '0.74rem',
                padding: '3px 10px',
                borderRadius: '999px',
                background: 'rgba(239, 68, 68, 0.2)',
                color: '#fca5a5',
                fontWeight: 600,
              }}
            >
              {isBn
                ? `ব্লককৃত প্রচেষ্টা: ${blockedAttempts}`
                : `Blocked capture attempts: ${blockedAttempts}`}
            </span>
          )}
          {!curtainReason && focusLost && (
            <button
              type="button"
              onClick={() => setFocusLost(false)}
              style={{
                marginTop: '6px',
                padding: '8px 16px',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.24)',
                background: 'rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isBn ? 'কলের ভিডিও পুনরায় দেখুন' : 'Resume Consultation View'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
