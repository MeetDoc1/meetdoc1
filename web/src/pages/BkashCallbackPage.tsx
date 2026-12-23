import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CalendarIcon,
  ClockIcon,
  GlobeIcon,
  LogoIcon,
  MoonIcon,
  ShieldCheckIcon,
  SunIcon,
  VideoIcon,
} from '../components/Icons'
import { BkashBirdMark, BkashLogo } from '../components/common/BkashLogo'
import {
  createBkashPaymentSession,
  executeBkashPaymentSession,
  publishBkashResultToOpener,
  type BkashPaymentPurpose,
} from '../lib/paymentGateway'
import { useApp } from '../context/AppContext'
import { useLanguage } from '../context/useLanguage'
import { useTheme } from '../context/useTheme'
import { formatTime12Hour } from '../utils/scheduleUtils'

type CallbackViewState =
  | { kind: 'verifying' }
  | {
      kind: 'success'
      trxID: string
      amount?: string
      customId?: string
      settled: boolean
      settlementNotice?: string | null
      verifiedAt: string
    }
  | { kind: 'cancelled'; customId?: string; message: string }
  | { kind: 'error'; customId?: string; message: string }

const BURST_PARTICLES = [
  { bx: '-130px', by: '-70px', br: '-35deg', color: '#E2136E', delay: '0.05s' },
  { bx: '-95px', by: '-110px', br: '42deg', color: '#5E9D0C', delay: '0.08s' },
  { bx: '-42px', by: '-122px', br: '-24deg', color: '#F59E0B', delay: '0.04s' },
  { bx: '24px', by: '-128px', br: '30deg', color: '#E2136E', delay: '0.07s' },
  { bx: '84px', by: '-108px', br: '-48deg', color: '#5E9D0C', delay: '0.09s' },
  { bx: '132px', by: '-68px', br: '55deg', color: '#212C61', delay: '0.06s' },
  { bx: '-142px', by: '-12px', br: '28deg', color: '#F59E0B', delay: '0.1s' },
  { bx: '144px', by: '-8px', br: '-32deg', color: '#E2136E', delay: '0.11s' },
  { bx: '-112px', by: '42px', br: '-52deg', color: '#5E9D0C', delay: '0.12s' },
  { bx: '110px', by: '46px', br: '44deg', color: '#F59E0B', delay: '0.12s' },
] as const

function formatMoney(raw?: string): string {
  if (!raw) return ''
  const parsed = Number.parseFloat(raw)
  if (!Number.isFinite(parsed)) return raw
  return parsed.toLocaleString('en-BD', {
    minimumFractionDigits: parsed % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

export const BkashCallbackPage = () => {
  const [searchParams] = useSearchParams()
  const { refreshAllData, currentPatient, appointments } = useApp()
  const { language, toggleLanguage } = useLanguage()
  const { theme, toggleTheme } = useTheme()
  const executedRef = useRef(false)

  const paymentID = searchParams.get('paymentID') || ''
  const status = (searchParams.get('status') || '').toLowerCase()
  const appointmentId = searchParams.get('appointmentId') || ''
  const customId = searchParams.get('customId') || undefined
  const existingTrxId = searchParams.get('trxID') || ''
  const queryAmount = searchParams.get('amount') || undefined
  const queryMessage = searchParams.get('message') || ''
  const paymentPurpose: BkashPaymentPurpose =
    searchParams.get('purpose') === 'RESCHEDULING_FEE' ? 'RESCHEDULING_FEE' : 'ALL'

  const [verifyStage, setVerifyStage] = useState(0)
  const [copiedTrx, setCopiedTrx] = useState(false)
  const [copiedReceipt, setCopiedReceipt] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)

  const isPopupWindow =
    typeof window !== 'undefined' &&
    (Boolean(window.opener && !window.opener.closed) || window.name === 'meetdoc_bkash_checkout')

  const [viewState, setViewState] = useState<CallbackViewState>(() => {
    const nowLabel = new Date().toLocaleString('en-BD', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    if (existingTrxId && status === 'success') {
      return {
        kind: 'success',
        trxID: existingTrxId,
        amount: queryAmount,
        customId,
        settled: true,
        verifiedAt: nowLabel,
      }
    }
    if (status === 'cancel' || status === 'cancelled') {
      return {
        kind: 'cancelled',
        customId,
        message:
          'You cancelled the bKash checkout. Your appointment remains held in Overview & My Appointments for 30 minutes.',
      }
    }
    if (status === 'failure' || status === 'failed') {
      return {
        kind: 'error',
        customId,
        message:
          queryMessage ||
          'bKash could not authorize this payment. Your appointment remains held in Overview & My Appointments for 30 minutes.',
      }
    }
    if (!paymentID) {
      return {
        kind: 'error',
        customId,
        message: 'Missing bKash paymentID in callback URL.',
      }
    }
    return { kind: 'verifying' }
  })

  useEffect(() => {
    if (viewState.kind !== 'verifying') return
    const t1 = window.setTimeout(() => setVerifyStage(1), 450)
    const t2 = window.setTimeout(() => setVerifyStage(2), 1150)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [viewState.kind])

  useEffect(() => {
    if (viewState.kind !== 'verifying' || executedRef.current) return
    executedRef.current = true

    void (async () => {
      try {
        const res = await executeBkashPaymentSession({
          paymentID,
          appointmentId: appointmentId || undefined,
          paymentPurpose,
        })
        await refreshAllData()
        const nextSuccess: CallbackViewState = {
          kind: 'success',
          trxID: res.trxID,
          amount: res.amount || queryAmount,
          customId: customId || res.merchantInvoiceNumber || undefined,
          settled: res.settled,
          settlementNotice: res.settlementNotice,
          verifiedAt: new Date().toLocaleString('en-BD', {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        }
        setViewState(nextSuccess)
        publishBkashResultToOpener({
          status: 'success',
          appointmentId: appointmentId || undefined,
          customId: nextSuccess.customId,
          paymentPurpose,
          trxID: res.trxID,
          amount: nextSuccess.amount,
        })
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to verify bKash payment execution. Please check your appointments.'
        setViewState({
          kind: 'error',
          customId,
          message: msg,
        })
        publishBkashResultToOpener({
          status: 'error',
          appointmentId: appointmentId || undefined,
          customId,
          paymentPurpose,
          message: msg,
        })
      }
    })()
  }, [appointmentId, customId, paymentID, paymentPurpose, queryAmount, refreshAllData, viewState.kind])

  // Notify opener immediately when bKash returned cancelled / failed synchronously
  useEffect(() => {
    if (viewState.kind === 'cancelled' || viewState.kind === 'error') {
      publishBkashResultToOpener({
        status: viewState.kind,
        appointmentId: appointmentId || undefined,
        customId,
        paymentPurpose,
        message: viewState.message,
      })
    } else if (viewState.kind === 'success' && existingTrxId) {
      publishBkashResultToOpener({
        status: 'success',
        appointmentId: appointmentId || undefined,
        customId,
        paymentPurpose,
        trxID: viewState.trxID,
        amount: viewState.amount,
      })
    }
  }, [appointmentId, customId, existingTrxId, paymentPurpose, viewState])

  const matchedAppointment = useMemo(() => {
    if (!appointmentId && !customId) return null
    return (
      appointments.find(
        (a) =>
          (appointmentId && a.id === appointmentId) ||
          (customId && a.customId && a.customId === customId)
      ) || null
    )
  }, [appointmentId, appointments, customId])

  const handleCopyTrx = async (trxID: string) => {
    try {
      await navigator.clipboard.writeText(trxID)
      setCopiedTrx(true)
      window.setTimeout(() => setCopiedTrx(false), 1800)
    } catch {
      // Clipboard unavailable in insecure contexts
    }
  }

  const handleCopyReceiptSummary = async () => {
    if (viewState.kind !== 'success') return
    const lines = [
      'MeetDoc × bKash Official Payment Receipt',
      `Status: PAID (${viewState.settled ? 'Verified in Supabase' : 'Verified with bKash'})`,
      `TrxID: ${viewState.trxID}`,
      viewState.amount ? `Amount: ৳${formatMoney(viewState.amount)} BDT` : null,
      viewState.customId ? `Appointment Ref: ${viewState.customId}` : null,
      matchedAppointment
        ? `Doctor: ${matchedAppointment.doctorName} (${matchedAppointment.date} at ${formatTime12Hour(matchedAppointment.time)})`
        : null,
      `Purpose: ${paymentPurpose === 'RESCHEDULING_FEE' ? 'Rescheduling Fee' : 'Consultation Fee'}`,
      `Verified: ${viewState.verifiedAt}`,
    ].filter(Boolean)

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopiedReceipt(true)
      window.setTimeout(() => setCopiedReceipt(false), 2000)
    } catch {
      // Ignore clipboard failure
    }
  }

  const handleRetryPayment = async () => {
    if (!appointmentId) return
    setRetryError(null)
    setIsRetrying(true)
    try {
      const checkout = await createBkashPaymentSession({
        appointmentId,
        customId,
        amount: queryAmount ? Number(queryAmount) : paymentPurpose === 'RESCHEDULING_FEE' ? 300 : 1,
        paymentPurpose,
        payerReference: currentPatient?.phone || undefined,
        callbackOrigin: window.location.origin,
      })
      window.location.assign(checkout.bkashURL)
    } catch (err) {
      setIsRetrying(false)
      setRetryError(
        err instanceof Error ? err.message : 'Unable to start a new bKash checkout session.'
      )
    }
  }

  const resolvedAmount =
    viewState.kind === 'success'
      ? viewState.amount ||
        (paymentPurpose === 'RESCHEDULING_FEE'
          ? '300'
          : matchedAppointment
          ? String(matchedAppointment.consultationFee + (matchedAppointment.reschedulingFee || 0))
          : undefined)
      : undefined

  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg-page)' }}>
      {/* Focused Checkout Top Bar (No misleading Login/Register button after payment) */}
      <header className="bkash-standalone-nav">
        <div className="bkash-standalone-nav-inner">
          <Link to="/" className="nav-brand" aria-label="MeetDoc Home" style={{ gap: '9px' }}>
            <LogoIcon size={30} />
            <div className="brand-text">
              <span className="brand-title" style={{ fontSize: '1.08rem' }}>
                Meet<span className="brand-accent">Doc</span>
              </span>
              <span className="brand-tag" style={{ fontSize: '0.62rem' }}>
                {language === 'bn' ? 'নিরাপদ পেমেন্ট পোর্টাল' : 'SECURE CHECKOUT'}
              </span>
            </div>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={toggleLanguage}
              className="btn btn-ghost"
              style={{ padding: '6px 10px', minHeight: '38px', fontSize: '0.82rem', gap: '5px' }}
              aria-label="Toggle language"
            >
              <GlobeIcon size={15} />
              <span>{language === 'bn' ? 'EN' : 'বাংলা'}</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-ghost"
              style={{ padding: '8px', minWidth: '38px', minHeight: '38px' }}
              aria-label="Toggle dark mode"
            >
              {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
            </button>
            <Link
              to="/patient/appointments"
              className="btn btn-secondary"
              style={{ padding: '7px 14px', minHeight: '38px', fontSize: '0.82rem' }}
            >
              <span>{language === 'bn' ? 'আমার অ্যাপয়েন্টমেন্ট' : 'My Appointments'}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="bkash-result-page">
        <div className={`bkash-result-shell ${viewState.kind === 'success' ? 'is-wide' : ''}`}>
          {/* STATE 1: VERIFYING */}
          {viewState.kind === 'verifying' && (
            <div className="bkash-pass-ticket">
              <div className="bkash-pass-top-band" />
              <div className="bkash-pass-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <img
                    src="/meetdoc-mark.png"
                    alt="MeetDoc"
                    style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                  />
                  <span style={{ fontWeight: 800, fontSize: '0.94rem', color: 'var(--color-text-title)' }}>
                    MeetDoc
                  </span>
                  <span style={{ color: 'var(--color-border-hover)', fontWeight: 600 }}>×</span>
                  <BkashLogo size="sm" language={language} />
                </div>
                <span className="bkash-mode-pill">
                  {language === 'bn' ? 'যাচাই চলছে' : 'Verifying'}
                </span>
              </div>

              <div className="bkash-pass-hero" style={{ paddingBottom: '8px' }}>
                <div className="bkash-bridge-visual" aria-hidden="true">
                  <div className="bkash-bridge-node is-bkash">
                    <img
                      src="/bkash-logo.png"
                      alt="bKash"
                      style={{ width: '56px', height: '56px', objectFit: 'cover' }}
                    />
                  </div>
                  <div className="bkash-bridge-track">
                    <div className="bkash-bridge-pulse" />
                  </div>
                  <div className="bkash-bridge-node">
                    <img
                      src="/meetdoc-mark.png"
                      alt="MeetDoc"
                      style={{ width: '34px', height: '34px', objectFit: 'contain' }}
                    />
                  </div>
                </div>
                <h1 className="auth-heading" style={{ fontSize: '1.35rem', margin: 0 }}>
                  {language === 'bn' ? 'বিকাশ পেমেন্ট যাচাই করা হচ্ছে...' : 'Verifying Your bKash Payment'}
                </h1>
                <p className="auth-subheading" style={{ maxWidth: '400px', margin: 0 }}>
                  {language === 'bn'
                    ? 'লেনদেন নিশ্চিত হওয়া পর্যন্ত অনুগ্রহ করে এই পেজটি বন্ধ করবেন না।'
                    : 'Confirming transaction signature with bKash and settling your appointment.'}
                </p>
              </div>

              <div className="bkash-verify-steps" role="status" aria-live="polite">
                {[
                  language === 'bn'
                    ? 'বিকাশ গেটওয়ে টোকেন যাচাই'
                    : 'Authorizing token with bKash Gateway',
                  language === 'bn'
                    ? 'TrxID ও পেমেন্ট স্ট্যাটাস নিশ্চিতকরণ'
                    : 'Verifying TrxID & payment completion',
                  language === 'bn'
                    ? 'MeetDoc অ্যাপয়েন্টমেন্ট লেজার আপডেট'
                    : 'Settling consultation pass in Supabase',
                ].map((label, idx) => {
                  const isDone = verifyStage > idx
                  const isActive = verifyStage === idx
                  return (
                    <div
                      key={label}
                      className={`bkash-verify-step ${isDone ? 'is-done' : ''} ${isActive ? 'is-active' : ''}`}
                    >
                      <span className="bkash-verify-dot" />
                      <span>{label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* STATE 2: SUCCESS — 2-COLUMN EDITORIAL FINTECH RECEIPT + CONSULTATION COMMAND PANEL */}
          {viewState.kind === 'success' && (
            <div className="bkash-success-grid">
              {/* LEFT COLUMN: Perforated Official Receipt Ticket */}
              <div style={{ position: 'relative' }}>
                <div className="bkash-burst-layer" aria-hidden="true">
                  {BURST_PARTICLES.map((p, idx) => (
                    <span
                      key={idx}
                      className="bkash-burst-dot"
                      style={
                        {
                          backgroundColor: p.color,
                          animationDelay: p.delay,
                          '--bx': p.bx,
                          '--by': p.by,
                          '--br': p.br,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </div>

                <section className="bkash-pass-ticket" aria-label="Official bKash Payment Receipt">
                  <div className="bkash-pass-top-band" />

                  <div className="bkash-pass-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <img
                        src="/meetdoc-mark.png"
                        alt="MeetDoc"
                        style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                      />
                      <span style={{ fontWeight: 800, fontSize: '0.94rem', color: 'var(--color-text-title)' }}>
                        MeetDoc
                      </span>
                      <span style={{ color: 'var(--color-border-hover)', fontWeight: 600 }}>×</span>
                      <BkashLogo size="sm" language={language} />
                    </div>
                    <span className="bkash-mode-pill">
                      {language === 'bn' ? 'অফিশিয়াল রসিদ' : 'Official Receipt'}
                    </span>
                  </div>

                  <div className="bkash-pass-hero">
                    <div className="bkash-verified-seal" aria-hidden="true">
                      <div className="bkash-verified-seal-inner">
                        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
                          <path
                            className="bkash-check-path"
                            d="M6.5 14.5L11.8 19.8L21.5 9.2"
                            stroke="#FFFFFF"
                            strokeWidth="3.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>
                    </div>

                    <span className="bkash-status-verified-pill">
                      <ShieldCheckIcon size={13} />
                      <span>{language === 'bn' ? 'যাচাইকৃত ও পরিশোধিত' : 'Verified & Paid'}</span>
                    </span>

                    {resolvedAmount && (
                      <div className="bkash-hero-amount">
                        ৳{formatMoney(resolvedAmount)}
                        <span
                          style={{
                            fontSize: '0.95rem',
                            fontWeight: 700,
                            color: 'var(--color-text-muted)',
                            marginLeft: '6px',
                          }}
                        >
                          BDT
                        </span>
                      </div>
                    )}

                    <div>
                      <h1
                        className="auth-heading"
                        style={{ fontSize: '1.26rem', margin: 0, color: 'var(--color-text-title)' }}
                      >
                        {paymentPurpose === 'RESCHEDULING_FEE'
                          ? language === 'bn'
                            ? 'রিস্কেডিউল ফি পরিশোধ সম্পন্ন'
                            : 'Rescheduling Fee Confirmed'
                          : language === 'bn'
                          ? 'বিকাশ পেমেন্ট সম্পন্ন হয়েছে'
                          : 'bKash Payment Confirmed'}
                      </h1>
                      <p className="auth-subheading" style={{ marginTop: '4px', marginBottom: 0, fontSize: '0.85rem' }}>
                        {paymentPurpose === 'RESCHEDULING_FEE'
                          ? language === 'bn'
                            ? 'নতুন স্লট এবং ৳৩০০ বিকাশ লেনদেন সফলভাবে নথিভুক্ত হয়েছে।'
                            : 'Your rescheduled slot and ৳300 bKash fee are verified.'
                          : language === 'bn'
                          ? 'আপনার ভিডিও কনসালটেশন স্লট লক হয়েছে এবং রসিদ তৈরি হয়েছে।'
                          : 'Your consultation slot is locked and settled via bKash.'}
                      </p>
                    </div>
                  </div>

                  {/* Perforated Ticket Tear Line */}
                  <div className="bkash-ticket-divider" aria-hidden="true">
                    <div className="bkash-ticket-dash" />
                  </div>

                  {/* Cryptographic Receipt Ledger */}
                  <div className="bkash-pass-ledger" style={{ paddingBottom: '24px' }}>
                    <div className="bkash-receipt-row">
                      <span className="bkash-receipt-label">
                        {language === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                      </span>
                      <BkashLogo size="sm" language={language} />
                    </div>

                    <div className="bkash-receipt-row">
                      <span className="bkash-receipt-label">
                        {language === 'bn' ? 'পেমেন্টের বিবরণ' : 'Payment For'}
                      </span>
                      <span className="bkash-receipt-value">
                        {paymentPurpose === 'RESCHEDULING_FEE'
                          ? language === 'bn'
                            ? 'রিস্কেডিউলিং ফি'
                            : 'Rescheduling Fee'
                          : language === 'bn'
                          ? 'অ্যাপয়েন্টমেন্ট ফি'
                          : 'Appointment Fee'}
                      </span>
                    </div>

                    <div className="bkash-receipt-row">
                      <span className="bkash-receipt-label">bKash TrxID</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <code
                          style={{
                            fontWeight: 800,
                            fontSize: '0.88rem',
                            color: 'var(--color-text-title)',
                            letterSpacing: '0.02em',
                          }}
                        >
                          {viewState.trxID}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyTrx(viewState.trxID)}
                          className={`bkash-sandbox-chip ${copiedTrx ? 'is-selected' : ''}`}
                          style={{ fontFamily: 'inherit', fontSize: '0.7rem' }}
                        >
                          {copiedTrx ? '✓ Copied' : 'Copy'}
                        </button>
                      </span>
                    </div>

                    {viewState.customId && (
                      <div className="bkash-receipt-row">
                        <span className="bkash-receipt-label">
                          {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট রেফারেন্স' : 'Appointment Ref'}
                        </span>
                        <span className="bkash-receipt-value">{viewState.customId}</span>
                      </div>
                    )}

                    <div className="bkash-receipt-row">
                      <span className="bkash-receipt-label">
                        {language === 'bn' ? 'যাচাইয়ের সময়' : 'Verified At'}
                      </span>
                      <span className="bkash-receipt-value" style={{ fontWeight: 600 }}>
                        {viewState.verifiedAt}
                      </span>
                    </div>

                    <div className="bkash-receipt-row">
                      <span className="bkash-receipt-label">
                        {language === 'bn' ? 'লেজার স্ট্যাটাস' : 'Ledger Status'}
                      </span>
                      <span
                        className="bkash-receipt-value"
                        style={{ color: viewState.settled ? '#15803d' : '#b45309' }}
                      >
                        {viewState.settled ? 'PAID • Synced in Supabase' : 'Verified (Pending Sync)'}
                      </span>
                    </div>

                    {!viewState.settled && viewState.settlementNotice && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '8px 12px',
                          borderRadius: '10px',
                          background: '#fef3c7',
                          color: '#92400e',
                          fontSize: '0.78rem',
                        }}
                      >
                        {viewState.settlementNotice}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* RIGHT COLUMN: Consultation Pass, Actions & Next-Steps Command Panel */}
              <aside className="bkash-side-column" aria-label="Consultation Pass and Actions">
                {/* Consultation Pass Summary Card */}
                <div className="bkash-side-card">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '12px',
                    }}
                  >
                    <strong style={{ fontSize: '0.9rem', color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? 'কনসালটেশন পাস' : 'Consultation Pass'}
                    </strong>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '3px 9px',
                        borderRadius: '9999px',
                        background: 'var(--color-primary-light)',
                        border: '1px solid var(--color-primary-border)',
                        color: 'var(--color-primary)',
                        fontSize: '0.71rem',
                        fontWeight: 700,
                      }}
                    >
                      <VideoIcon size={12} />
                      <span>HD Video • 20m</span>
                    </span>
                  </div>

                  {matchedAppointment ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                      <div className="checkout-pass-avatar" aria-hidden="true">
                        {matchedAppointment.doctorName.replace(/^Dr\.\s*/i, '').charAt(0).toUpperCase() || 'D'}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: '0.95rem', color: 'var(--color-text-title)', display: 'block' }}>
                          {language === 'bn' ? matchedAppointment.doctorNameBn : matchedAppointment.doctorName}
                        </strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                          {language === 'bn'
                            ? matchedAppointment.doctorSpecialtyBn
                            : matchedAppointment.doctorSpecialty}
                        </div>
                        <div
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            color: 'var(--color-primary)',
                            marginTop: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <CalendarIcon size={13} />
                          <span>
                            {matchedAppointment.date} • {formatTime12Hour(matchedAppointment.time)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        background: 'var(--color-bg-card-alt)',
                        border: '1px solid var(--color-border)',
                        marginBottom: '16px',
                        fontSize: '0.82rem',
                        color: 'var(--color-text-body)',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: 'var(--color-text-title)' }}>
                        {viewState.customId || 'Confirmed Telehealth Booking'}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        {language === 'bn'
                          ? 'আপনার রোগী ড্যাশবোর্ডে বিস্তারিত সময়সূচি ও কল লিংক যুক্ত হয়েছে।'
                          : 'Your scheduled slot & HD call link are live in My Appointments.'}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                    {isPopupWindow && (
                      <button
                        type="button"
                        className="btn btn-bkash w-full"
                        style={{ minHeight: '46px' }}
                        onClick={() => window.close()}
                      >
                        <span>{language === 'bn' ? 'পপ-আপ বন্ধ করুন এবং ফিরে যান' : 'Done — Close Popup Window'}</span>
                      </button>
                    )}
                    <Link
                      to="/patient/appointments"
                      className="btn btn-primary w-full"
                      style={{ minHeight: '46px' }}
                    >
                      <span>{language === 'bn' ? 'আমার অ্যাপয়েন্টমেন্ট দেখুন' : 'View My Appointments'}</span>
                      <ArrowRightIcon size={16} />
                    </Link>

                    <div className="bkash-pass-secondary-row">
                      <button
                        type="button"
                        className="btn btn-secondary w-full"
                        style={{ minHeight: '44px', fontSize: '0.82rem' }}
                        onClick={() => window.print()}
                      >
                        <span>{language === 'bn' ? 'রসিদ প্রিন্ট / PDF' : 'Print / PDF'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary w-full"
                        style={{ minHeight: '44px', fontSize: '0.82rem' }}
                        onClick={() => void handleCopyReceiptSummary()}
                      >
                        <span>
                          {copiedReceipt
                            ? language === 'bn'
                              ? '✓ কপি হয়েছে'
                              : '✓ Copied'
                            : language === 'bn'
                            ? 'রসিদ কপি'
                            : 'Copy Receipt'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Vertical Next-Steps Timeline */}
                <div className="bkash-side-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <strong style={{ fontSize: '0.9rem', color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? 'পরবর্তী ধাপসমূহ' : 'What Happens Next'}
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                      {language === 'bn' ? 'স্বয়ংক্রিয়ভাবে সংরক্ষিত' : 'Auto-synced'}
                    </span>
                  </div>

                  <div className="bkash-vertical-steps">
                    <div className="bkash-vstep is-done">
                      <span className="bkash-vstep-badge">✓</span>
                      <div>
                        <div style={{ fontSize: '0.83rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
                          {language === 'bn' ? 'স্লট ও পেমেন্ট নিশ্চিত' : 'Slot Locked & Settled'}
                        </div>
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px', lineHeight: 1.4 }}>
                          {language === 'bn'
                            ? 'বিকাশ লেনদেন যাচাই হয়েছে এবং আপনার সময়সূচি লক করা হয়েছে।'
                            : 'Verified bKash payment recorded in your doctor’s live schedule.'}
                        </p>
                      </div>
                    </div>

                    <div className="bkash-vstep">
                      <span className="bkash-vstep-badge">02</span>
                      <div>
                        <div style={{ fontSize: '0.83rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
                          {language === 'bn' ? 'এইচডি ভিডিও রুমে যুক্ত হোন' : 'Join HD Video Call'}
                        </div>
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px', lineHeight: 1.4 }}>
                          {language === 'bn'
                            ? 'নির্ধারিত সময়ে My Appointments থেকে সরাসরি কল যুক্ত হোন।'
                            : 'Join Call activates inside My Appointments at your scheduled start time.'}
                        </p>
                      </div>
                    </div>

                    <div className="bkash-vstep">
                      <span className="bkash-vstep-badge">03</span>
                      <div>
                        <div style={{ fontSize: '0.83rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
                          {language === 'bn' ? 'ডিজিটাল প্রেসক্রিপশন সংগ্রহ' : 'Digital Prescription'}
                        </div>
                        <p style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px', lineHeight: 1.4 }}>
                          {language === 'bn'
                            ? 'পরামর্শের পর Medical Records থেকে প্রেসক্রিপশন ডাউনলোড করুন।'
                            : 'Download clinical notes and prescription anytime in Medical Records.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          )}

          {/* STATE 3: CANCELLED OR ERROR */}
          {(viewState.kind === 'cancelled' || viewState.kind === 'error') && (
            <div className="bkash-pass-ticket">
              <div className="bkash-pass-top-band" />
              <div className="bkash-pass-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <img
                    src="/meetdoc-mark.png"
                    alt="MeetDoc"
                    style={{ width: '24px', height: '24px', objectFit: 'contain' }}
                  />
                  <span style={{ fontWeight: 800, fontSize: '0.94rem', color: 'var(--color-text-title)' }}>
                    MeetDoc
                  </span>
                  <span style={{ color: 'var(--color-border-hover)', fontWeight: 600 }}>×</span>
                  <BkashLogo size="sm" language={language} />
                </div>
                <span className="bkash-mode-pill">Tokenized Checkout</span>
              </div>

              <div className="bkash-pass-hero" style={{ paddingBottom: '16px' }}>
                <div
                  style={{
                    width: '58px',
                    height: '58px',
                    borderRadius: '18px',
                    background: viewState.kind === 'cancelled' ? '#fef3c7' : '#fee2e2',
                    color: viewState.kind === 'cancelled' ? '#b45309' : '#b91c1c',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {viewState.kind === 'cancelled' ? (
                    <ClockIcon size={28} />
                  ) : (
                    <AlertCircleIcon size={28} />
                  )}
                </div>

                <div>
                  <h1 className="auth-heading" style={{ fontSize: '1.3rem', margin: 0 }}>
                    {viewState.kind === 'cancelled'
                      ? language === 'bn'
                        ? 'বিকাশ পেমেন্ট বাতিল করা হয়েছে'
                        : 'bKash Checkout Cancelled'
                      : language === 'bn'
                      ? 'বিকাশ পেমেন্ট সম্পন্ন হয়নি'
                      : 'Payment Could Not Be Completed'}
                  </h1>
                  <p
                    className="auth-subheading"
                    style={{ marginTop: '6px', marginBottom: 0, maxWidth: '420px', fontSize: '0.88rem' }}
                  >
                    {viewState.message}
                  </p>
                </div>
              </div>

              <div className="bkash-pass-actions">
                {viewState.kind === 'error' && (
                  <div className="bkash-status-banner" style={{ textAlign: 'left', fontSize: '0.78rem' }}>
                    <div>
                      <strong>Sandbox Wallet Tip:</strong> Retry using the sandbox test wallet{' '}
                      <code>01929918378</code> (OTP <code>123456</code> · PIN <code>12121</code>).
                    </div>
                  </div>
                )}

                {retryError && (
                  <div
                    role="alert"
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: '#fee2e2',
                      border: '1px solid #fca5a5',
                      color: '#991b1b',
                      fontSize: '0.82rem',
                      textAlign: 'left',
                    }}
                  >
                    {retryError}
                  </div>
                )}

                {appointmentId && (
                  <button
                    type="button"
                    className="btn btn-bkash w-full"
                    disabled={isRetrying}
                    onClick={() => void handleRetryPayment()}
                    style={{ minHeight: '46px' }}
                  >
                    <BkashBirdMark size={20} tone="white" />
                    <span>
                      {isRetrying
                        ? language === 'bn'
                          ? 'বিকাশে রিডাইরেক্ট হচ্ছে...'
                          : 'Connecting to bKash...'
                        : language === 'bn'
                        ? 'আবার বিকাশে চেষ্টা করুন'
                        : 'Retry Payment with bKash'}
                    </span>
                    {!isRetrying && <ArrowRightIcon size={15} />}
                  </button>
                )}

                <div className="bkash-pass-secondary-row">
                  {isPopupWindow ? (
                    <button
                      type="button"
                      className="btn btn-primary w-full"
                      style={{ minHeight: '44px' }}
                      onClick={() => window.close()}
                    >
                      <span>{language === 'bn' ? 'উইন্ডো বন্ধ করুন' : 'Close Popup'}</span>
                    </button>
                  ) : (
                    <Link
                      to="/patient/appointments"
                      className="btn btn-primary w-full"
                      style={{ minHeight: '44px' }}
                    >
                      <span>{language === 'bn' ? 'অ্যাপয়েন্টমেন্ট দেখুন' : 'My Appointments'}</span>
                    </Link>
                  )}
                  <Link to="/doctors" className="btn btn-secondary w-full" style={{ minHeight: '44px' }}>
                    <span>{language === 'bn' ? 'চিকিৎসক খুঁজুন' : 'Browse Doctors'}</span>
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
