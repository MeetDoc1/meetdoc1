import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useLanguage } from '../context/useLanguage'
import {
  getCurrentIpBlockStatus,
  sendClientHeartbeat,
  subscribeIpBlockStatus,
  type IpBlockStatus,
} from '../lib/securityClient'

const ACTIVE_HEARTBEAT_INTERVAL_MS = 15_000
const BLOCKED_RECHECK_INTERVAL_MS = 10_000

function formatExpiry(iso: string | null | undefined, isBn: boolean): string {
  if (!iso) {
    return isBn ? 'অ্যাডমিন আনব্লক না করা পর্যন্ত' : 'Until unblocked by admin'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return isBn ? 'অ্যাডমিন আনব্লক না করা পর্যন্ত' : 'Until unblocked by admin'
  }
  return date.toLocaleString(isBn ? 'bn-BD' : undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export function SecurityBlockGate({ children }: { children: ReactNode }) {
  const { authUser } = useApp()
  const { language } = useLanguage()
  const location = useLocation()
  const isBn = language === 'bn'

  const [blockStatus, setBlockStatus] = useState<IpBlockStatus | null>(() =>
    getCurrentIpBlockStatus()
  )
  const [checking, setChecking] = useState(false)

  const activeRole: 'public' | 'patient' | 'doctor' | 'admin' = authUser?.role || 'public'
  const userLabel = authUser?.fullName || (activeRole === 'public' ? 'Guest Visitor' : activeRole)

  useEffect(() => {
    return subscribeIpBlockStatus(setBlockStatus)
  }, [])

  // Send heartbeat on mount, auth change, and route navigation
  useEffect(() => {
    void sendClientHeartbeat({
      role: activeRole,
      userLabel,
      route: location.pathname,
    })
  }, [activeRole, userLabel, location.pathname])

  // Periodic background check so an active user is locked out shortly after admin blocks them,
  // and automatically unlocked once the admin clicks Unblock.
  useEffect(() => {
    const intervalMs = blockStatus?.blocked
      ? BLOCKED_RECHECK_INTERVAL_MS
      : ACTIVE_HEARTBEAT_INTERVAL_MS

    const timer = window.setInterval(() => {
      void sendClientHeartbeat({
        role: activeRole,
        userLabel,
        route: location.pathname,
        force: true,
      })
    }, intervalMs)

    return () => window.clearInterval(timer)
  }, [activeRole, userLabel, location.pathname, blockStatus?.blocked])

  const handleRecheck = async () => {
    setChecking(true)
    try {
      await sendClientHeartbeat({
        role: activeRole,
        userLabel,
        route: location.pathname,
        force: true,
      })
    } finally {
      setChecking(false)
    }
  }

  if (blockStatus?.blocked) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="meetdoc-blocked-title"
        style={{
          minHeight: '100vh',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background:
            'radial-gradient(circle at top, rgba(220, 38, 38, 0.12), transparent 55%), var(--surface-ground, #f8fafc)',
          color: 'var(--text-primary, #0f172a)',
        }}
      >
        <div
          style={{
            maxWidth: '480px',
            width: '100%',
            background: 'var(--surface-card, #ffffff)',
            border: '1px solid rgba(220, 38, 38, 0.28)',
            borderRadius: '20px',
            padding: '32px 28px',
            textAlign: 'center',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.12)',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '18px',
              margin: '0 auto 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(220, 38, 38, 0.12)',
              color: '#dc2626',
            }}
          >
            <svg
              width="34"
              height="34"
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

          <h1
            id="meetdoc-blocked-title"
            style={{
              fontSize: '1.5rem',
              fontWeight: 700,
              margin: '0 0 10px',
              color: '#b91c1c',
            }}
          >
            {isBn ? 'অ্যাডমিন দ্বারা আপনাকে ব্লক করা হয়েছে' : 'You are blocked by admin'}
          </h1>

          <p
            style={{
              fontSize: '0.95rem',
              lineHeight: 1.6,
              margin: '0 0 20px',
              color: 'var(--text-secondary, #475569)',
            }}
          >
            {isBn
              ? 'মিটডক সিকিউরিটি অ্যাডমিন আপনার অ্যাক্সেস সাময়িকভাবে স্থগিত করেছেন। আনব্লক না করা পর্যন্ত আপনি প্ল্যাটফর্ম ব্যবহার করতে পারবেন না।'
              : 'Your access to MeetDoc has been restricted by a platform administrator. You cannot use the platform until you are unblocked.'}
          </p>

          <div
            style={{
              textAlign: 'left',
              background: 'rgba(220, 38, 38, 0.05)',
              border: '1px solid rgba(220, 38, 38, 0.16)',
              borderRadius: '12px',
              padding: '14px 16px',
              marginBottom: '22px',
              fontSize: '0.875rem',
              display: 'grid',
              gap: '8px',
            }}
          >
            {blockStatus.reason && (
              <div>
                <strong>{isBn ? 'কারণ:' : 'Reason:'}</strong> {blockStatus.reason}
              </div>
            )}
            {blockStatus.ip && (
              <div>
                <strong>{isBn ? 'আইপি ঠিকানা:' : 'IP Address:'}</strong>{' '}
                <code>{blockStatus.ip}</code>
              </div>
            )}
            <div>
              <strong>{isBn ? 'মেয়াদ:' : 'Blocked Until:'}</strong>{' '}
              {formatExpiry(blockStatus.expiresAt, isBn)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRecheck()}
            disabled={checking}
            style={{
              width: '100%',
              padding: '11px 18px',
              borderRadius: '10px',
              border: 'none',
              background: '#b91c1c',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '0.95rem',
              cursor: checking ? 'wait' : 'pointer',
              opacity: checking ? 0.75 : 1,
            }}
          >
            {checking
              ? isBn
                ? 'অ্যাক্সেস যাচাই করা হচ্ছে...'
                : 'Checking access...'
              : isBn
                ? 'অ্যাক্সেস স্ট্যাটাস পুনরায় যাচাই করুন'
                : 'Check Access Status'}
          </button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
