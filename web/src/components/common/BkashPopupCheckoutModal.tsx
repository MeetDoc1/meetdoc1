import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  CloseIcon,
  ShieldCheckIcon,
} from '../Icons'
import { BkashBirdMark, BkashLogo } from './BkashLogo'
import { BkashSandboxHelper } from './BkashSandboxHelper'
import type { BkashPaymentPurpose } from '../../lib/paymentGateway'

export type BkashPopupSessionState =
  | {
      phase: 'waiting'
      appointmentId: string
      customId?: string
      doctorName: string
      amount: number
      purpose: BkashPaymentPurpose
      bkashURL: string
      popupBlocked: boolean
    }
  | {
      phase: 'success'
      appointmentId: string
      customId?: string
      doctorName: string
      amount: number
      trxID?: string
      purpose: BkashPaymentPurpose
    }
  | {
      phase: 'cancelled' | 'error'
      appointmentId: string
      customId?: string
      doctorName: string
      amount: number
      purpose: BkashPaymentPurpose
      message: string
    }

interface BkashPopupCheckoutModalProps {
  session: BkashPopupSessionState
  language: 'en' | 'bn'
  onRetryOpen: () => void
  onRetryNewCheckout: () => void
  onCheckStatus: () => Promise<void>
  onClose: () => void
  viewAppointmentsPath?: string
}

export const BkashPopupCheckoutModal = ({
  session,
  language,
  onRetryOpen,
  onRetryNewCheckout,
  onCheckStatus,
  onClose,
  viewAppointmentsPath = '/patient/appointments',
}: BkashPopupCheckoutModalProps) => {
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && session.phase !== 'waiting') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [session.phase, onClose])

  const handleManualSync = async () => {
    setChecking(true)
    try {
      await onCheckStatus()
    } finally {
      setChecking(false)
    }
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="bKash Popup Payment Status"
      style={{ zIndex: 110 }}
      onClick={() => {
        if (session.phase !== 'waiting') onClose()
      }}
    >
      <div
        className="modal-dialog"
        style={{ maxWidth: '480px', borderRadius: '22px', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bkash-pass-top-band" />
        <div
          className="modal-header"
          style={{ padding: '14px 20px', borderBottom: '1px solid var(--color-border)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <BkashLogo size="sm" language={language} />
            <span className="bkash-mode-pill">
              {session.purpose === 'RESCHEDULING_FEE'
                ? language === 'bn'
                  ? 'রিস্কেডিউল ফি'
                  : 'Reschedule Charge'
                : language === 'bn'
                ? 'কনসালটেশন ফি'
                : 'Booking Payment'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close payment modal"
            style={{ padding: '6px' }}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: '1.5rem 1.4rem', textAlign: 'center' }}>
          {session.phase === 'waiting' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
              <div className="bkash-bridge-visual" aria-hidden="true">
                <div className="bkash-bridge-node">
                  <img
                    src="/meetdoc-mark.png"
                    alt="MeetDoc"
                    style={{ width: '30px', height: '30px', objectFit: 'contain' }}
                  />
                </div>
                <div className="bkash-bridge-track">
                  <div className="bkash-bridge-pulse" />
                </div>
                <div className="bkash-bridge-node is-bkash">
                  <img
                    src="/bkash-logo.png"
                    alt="bKash"
                    style={{ width: '48px', height: '48px', objectFit: 'cover' }}
                  />
                </div>
              </div>

              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--color-text-title)' }}>
                  {session.popupBlocked
                    ? language === 'bn'
                      ? 'বিকাশ পপ-আপ উইন্ডো খুলুন'
                      : 'Open bKash Payment Popup'
                    : language === 'bn'
                    ? 'বিকাশ পপ-আপ উইন্ডো খোলা হয়েছে'
                    : 'bKash Checkout Popup Open'}
                </h3>
                <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--color-text-muted)', lineHeight: 1.45 }}>
                  {session.popupBlocked ? (
                    <>
                      Popup blocked — tap below to pay <strong>৳{session.amount}</strong>.
                    </>
                  ) : (
                    <>
                      Complete <strong>৳{session.amount}</strong> for <strong>{session.doctorName}</strong> in the popup.
                    </>
                  )}
                </p>
              </div>

              <div style={{ width: '100%' }}>
                <BkashSandboxHelper language={language} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                <button
                  type="button"
                  className="btn btn-bkash w-full"
                  onClick={onRetryOpen}
                  style={{ minHeight: '44px' }}
                >
                  <BkashBirdMark size={18} tone="white" />
                  <span>
                    {session.popupBlocked
                      ? `Open bKash Popup (৳${session.amount})`
                      : 'Focus Popup'}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary w-full"
                  disabled={checking}
                  onClick={() => void handleManualSync()}
                  style={{ minHeight: '40px', fontSize: '0.82rem' }}
                >
                  <span>{checking ? 'Checking...' : 'Refresh Status'}</span>
                </button>
              </div>
            </div>
          )}

          {session.phase === 'success' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '16px',
                  background: '#dcfce7',
                  color: '#15803d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CheckCircleIcon size={28} />
              </div>
              <h3 style={{ margin: 0, fontSize: '1.16rem', fontWeight: 800, color: 'var(--color-text-title)' }}>
                {language === 'bn' ? 'পেমেন্ট সফল হয়েছে' : 'Payment Confirmed'}
              </h3>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-body)', lineHeight: 1.45 }}>
                <strong>৳{session.amount}</strong> • <strong>{session.doctorName}</strong>
                {session.trxID ? ` • TrxID ${session.trxID}` : ''}
              </p>
              <div style={{ display: 'flex', gap: '8px', width: '100%', marginTop: '6px' }}>
                <Link
                  to={viewAppointmentsPath}
                  onClick={onClose}
                  className="btn btn-primary"
                  style={{ flex: 1, minHeight: '42px', justifyContent: 'center' }}
                >
                  <span>My Appointments</span>
                  <ArrowRightIcon size={15} />
                </Link>
                <button type="button" className="btn btn-secondary" onClick={onClose} style={{ minHeight: '42px' }}>
                  Done
                </button>
              </div>
            </div>
          )}

          {(session.phase === 'cancelled' || session.phase === 'error') && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '16px',
                  background: session.phase === 'cancelled' ? '#fef3c7' : '#fee2e2',
                  color: session.phase === 'cancelled' ? '#b45309' : '#b91c1c',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {session.phase === 'cancelled' ? <ClockIcon size={28} /> : <AlertCircleIcon size={28} />}
              </div>
              <h3 style={{ margin: 0, fontSize: '1.14rem', fontWeight: 800, color: 'var(--color-text-title)' }}>
                {session.phase === 'cancelled'
                  ? 'Payment Cancelled'
                  : 'Payment Incomplete'}
              </h3>
              <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--color-text-body)', lineHeight: 1.45 }}>
                {session.message}
              </p>
              <div
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  fontSize: '0.76rem',
                  color: 'var(--color-text-body)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  textAlign: 'left',
                }}
              >
                <ShieldCheckIcon size={15} style={{ flexShrink: 0, color: 'var(--color-primary)' }} />
                <span>
                  Held for <strong>30 min</strong> in <strong>Overview</strong> & <strong>My Appointments</strong>.
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', marginTop: '4px' }}>
                <button
                  type="button"
                  className="btn btn-bkash w-full"
                  onClick={onRetryNewCheckout}
                  style={{ minHeight: '44px' }}
                >
                  <BkashBirdMark size={18} tone="white" />
                  <span>Retry bKash Payment (৳{session.amount})</span>
                </button>
                <Link
                  to={viewAppointmentsPath}
                  onClick={onClose}
                  className="btn btn-secondary w-full"
                  style={{ minHeight: '42px', justifyContent: 'center' }}
                >
                  <span>Go to My Appointments</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
