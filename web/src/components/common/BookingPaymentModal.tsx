import { useState, useEffect } from 'react'
import {
  CloseIcon,
  VideoIcon,
  ShieldCheckIcon,
  CreditCardIcon,
  ClockIcon,
  AlertCircleIcon,
  ArrowRightIcon,
} from '../Icons'
import { BkashBirdMark, BkashLogo } from './BkashLogo'
import type { Doctor } from '../../types/doctor'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import {
  fetchBkashStatus,
  isPaymentGatewayConfigured,
  openBkashCheckoutWindow,
  type BkashGatewayStatus,
} from '../../lib/paymentGateway'
import { useBkashPopupCheckout } from '../../hooks/useBkashPopupCheckout'
import { BkashPopupCheckoutModal } from './BkashPopupCheckoutModal'
import { formatTime12Hour } from '../../utils/scheduleUtils'

const SANDBOX_TEST_WALLETS = ['01929918378'] as const

interface BookingPaymentModalProps {
  doctor: Doctor
  date: string
  time: string
  onClose: () => void
  onSuccess: (appointmentRef: string, paymentNotice?: string) => void
}

export const BookingPaymentModal: React.FC<BookingPaymentModalProps> = ({
  doctor,
  date,
  time,
  onClose,
  onSuccess,
}) => {
  const { language } = useLanguage()
  const { bookAppointment, currentPatient, refreshAllData } = useApp()

  const [reason, setReason] = useState('')
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([])
  const [paymentMethod, setPaymentMethod] = useState<'bKash' | 'Nagad' | 'Visa/Mastercard'>('bKash')
  const [phoneNumber, setPhoneNumber] = useState(currentPatient?.phone || '')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [handoffState, setHandoffState] = useState<'idle' | 'reserving' | 'redirecting'>('idle')
  const [bookedRef, setBookedRef] = useState<string | null>(null)
  const [bkashStatus, setBkashStatus] = useState<BkashGatewayStatus>({
    provider: 'bKash',
    configured: false,
    settlementConfigured: false,
    mode: 'sandbox',
  })

  const {
    popupSession,
    startPopupCheckout,
    focusOrReopenPopup,
    retryNewCheckout,
    dismissPopupSession,
  } = useBkashPopupCheckout({
    refreshAllData,
  })

  useEffect(() => {
    let active = true
    void fetchBkashStatus().then((status) => {
      if (active) setBkashStatus(status)
    })
    return () => {
      active = false
    }
  }, [])

  const isBkashReady = paymentMethod === 'bKash' && bkashStatus.configured

  const commonSymptoms = [
    'Fever',
    'Headache',
    'Cough & Cold',
    'Skin Rash',
    'Stomach Ache',
    'Fatigue',
    'Dizziness',
    'Anxiety',
  ]

  const toggleSymptom = (sym: string) => {
    setSelectedSymptoms((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    )
  }

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setHandoffState('reserving')
    setError(null)

    const shouldTryBkashPopup = paymentMethod === 'bKash'
    const preopened = shouldTryBkashPopup
      ? openBkashCheckoutWindow(`bKash Checkout — ${doctor.name}`)
      : null

    const res = await bookAppointment({
      doctorId: doctor.id,
      date,
      time,
      reason: reason.trim() || 'Telemedicine health consultation',
      symptoms: selectedSymptoms,
      paymentMethod,
      customerPhone: phoneNumber.trim() || undefined,
    })

    if (res.success && (res.customId || res.appointmentId)) {
      const refLabel = formatDisplayId(res.customId, res.appointmentId, 'Confirmed Booking')
      setBookedRef(refLabel)

      if (shouldTryBkashPopup && res.appointmentId) {
        const launch = await startPopupCheckout({
          appointmentId: res.appointmentId,
          customId: res.customId,
          doctorName: doctor.name,
          amount: doctor.consultationFee,
          paymentPurpose: 'ALL',
          payerReference: phoneNumber.trim() || currentPatient?.phone || undefined,
          preopenedWindow: preopened,
        })

        setIsSubmitting(false)
        setHandoffState('idle')

        if (!launch.launched) {
          setError(
            `${launch.error || 'Unable to launch bKash popup.'} ` +
              `Your appointment (${refLabel}) is held for 30 minutes in Patient Overview & My Appointments so you can complete payment anytime.`
          )
        }
        return
      }

      if (preopened && !preopened.closed) preopened.close()
      setIsSubmitting(false)
      setHandoffState('idle')
      onSuccess(refLabel, res.paymentNotice)
    } else {
      if (preopened && !preopened.closed) preopened.close()
      setIsSubmitting(false)
      setHandoffState('idle')
      setError(res.error || 'Failed to complete booking.')
    }
  }

  const doctorName = language === 'bn' ? doctor.nameBn : doctor.name
  const doctorSpecialty = language === 'bn' ? doctor.specialtyBn : doctor.specialty
  const doctorInitial = doctor.name.replace(/^Dr\.\s*/i, '').charAt(0).toUpperCase() || 'D'
  const formattedFee = doctor.consultationFee.toLocaleString('en-BD')

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={() => {
        if (handoffState !== 'redirecting') onClose()
      }}
    >
      <div
        className="modal-dialog modal-dialog-checkout"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '11px',
                background: 'var(--color-primary-light)',
                border: '1px solid var(--color-primary-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-primary)',
                flexShrink: 0,
              }}
            >
              <VideoIcon size={19} />
            </div>
            <div>
              <h3 id="checkout-modal-title" className="modal-title">
                {language === 'bn'
                  ? 'অ্যাপয়েন্টমেন্ট ও পেমেন্ট নিশ্চিতকরণ'
                  : 'Confirm Appointment & Checkout'}
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn'
                  ? 'অনলাইন এইচডি ভিডিও কনসালটেশন • ২০ মিনিট'
                  : 'HD Telehealth Consultation • 20 min session'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="checkout-header-steps" aria-hidden="true">
              <span className="is-current">1. Details</span>
              <span>→</span>
              <span>2. bKash</span>
              <span>→</span>
              <span>3. Pass</span>
            </div>
            {handoffState !== 'redirecting' && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '8px', minWidth: '38px', minHeight: '38px' }}
                onClick={onClose}
                aria-label="Close checkout dialog"
              >
                <CloseIcon size={20} />
              </button>
            )}
          </div>
        </div>

        {handoffState === 'redirecting' ? (
          <div className="bkash-handoff-stage">
            <div className="bkash-bridge-visual" aria-hidden="true">
              <div className="bkash-bridge-node">
                <img
                  src="/meetdoc-mark.png"
                  alt="MeetDoc"
                  style={{ width: '34px', height: '34px', objectFit: 'contain' }}
                />
              </div>
              <div className="bkash-bridge-track">
                <div className="bkash-bridge-pulse" />
              </div>
              <div className="bkash-bridge-node is-bkash">
                <img
                  src="/bkash-logo.png"
                  alt="bKash"
                  style={{ width: '56px', height: '56px', objectFit: 'cover' }}
                />
              </div>
            </div>
            <div>
              <h4 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--color-text-title)', margin: 0 }}>
                {language === 'bn'
                  ? 'নিরাপদ বিকাশ গেটওয়েতে নিয়ে যাওয়া হচ্ছে...'
                  : 'Connecting to bKash Secure Gateway...'}
              </h4>
              <p style={{ fontSize: '0.86rem', color: 'var(--color-text-muted)', marginTop: '6px', maxWidth: '400px' }}>
                {language === 'bn'
                  ? `আপনার স্লট সংরক্ষিত হয়েছে। ৳${formattedFee} অনুমোদনের জন্য অফিসিয়াল বিকাশ পেজে রিডাইরেক্ট করা হচ্ছে।`
                  : `Your slot with ${doctorName} is reserved. Authorizing ৳${formattedFee} BDT via bKash Tokenized Checkout.`}
              </p>
            </div>
            <span className="bkash-mode-pill">
              <ShieldCheckIcon size={13} />
              <span>256-bit Encrypted Handoff</span>
            </span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleConfirmBooking(e)}>
            {/* Scrollable Body (Fits in one glance on Desktop; only scrolls cleanly on tiny viewports) */}
            <div className="modal-body">
              {error && (
                <div
                  role="alert"
                  style={{
                    padding: '10px 14px',
                    borderRadius: '12px',
                    backgroundColor: '#fee2e2',
                    border: '1px solid #fca5a5',
                    color: '#991b1b',
                    fontSize: '0.83rem',
                    lineHeight: 1.45,
                    marginBottom: '1rem',
                  }}
                >
                  {error}
                </div>
              )}

              <div className="checkout-split-body">
                {/* LEFT PANE: Visit Details, Symptoms & Wallet Number */}
                <div className="checkout-left-pane">
                  <div>
                    <label
                      htmlFor="checkout-visit-reason"
                      className="form-label"
                      style={{ fontWeight: 700, fontSize: '0.84rem' }}
                    >
                      {language === 'bn' ? 'পরামর্শের কারণ' : 'Reason for Visit'}
                    </label>
                    <textarea
                      id="checkout-visit-reason"
                      rows={3}
                      required
                      className="form-input"
                      placeholder={
                        language === 'bn'
                          ? 'আপনার প্রধান লক্ষণ বা স্বাস্থ্য সমস্যা সংক্ষেপে লিখুন...'
                          : 'Describe your main symptoms or health concern...'
                      }
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </div>

                  <div>
                    <span
                      className="form-label"
                      style={{ fontWeight: 700, fontSize: '0.84rem', display: 'block', marginBottom: '6px' }}
                    >
                      {language === 'bn' ? 'সাধারণ লক্ষণ (ঐচ্ছিক)' : 'Common Symptoms (Optional)'}
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {commonSymptoms.map((sym) => {
                        const active = selectedSymptoms.includes(sym)
                        return (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => toggleSymptom(sym)}
                            className={`filter-btn-pill ${active ? 'active' : ''}`}
                            style={{ fontSize: '0.78rem', padding: '5px 11px', cursor: 'pointer' }}
                          >
                            {sym}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-wallet-phone"
                      className="form-label"
                      style={{ fontWeight: 700, fontSize: '0.84rem' }}
                    >
                      {paymentMethod === 'bKash'
                        ? language === 'bn'
                          ? 'বিকাশ ওয়ালেট নম্বর'
                          : 'bKash Wallet Number'
                        : language === 'bn'
                        ? 'যোগাযোগের মোবাইল নম্বর'
                        : 'Contact Phone Number'}
                    </label>
                    <input
                      id="checkout-wallet-phone"
                      type="tel"
                      className="form-input"
                      placeholder="01XXXXXXXXX"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                    />
                    {isBkashReady && bkashStatus.mode === 'sandbox' && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '5px',
                          marginTop: '8px',
                          fontSize: '0.71rem',
                          color: 'var(--color-text-muted)',
                        }}
                      >
                        <span style={{ fontWeight: 700 }}>Sandbox:</span>
                        {SANDBOX_TEST_WALLETS.map((wallet) => (
                          <button
                            key={wallet}
                            type="button"
                            className={`bkash-sandbox-chip ${phoneNumber.trim() === wallet ? 'is-selected' : ''}`}
                            onClick={() => setPhoneNumber(wallet)}
                            title="Tap to fill official bKash sandbox test wallet"
                          >
                            {wallet}
                          </button>
                        ))}
                        <span>OTP 123456 · PIN 12121</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT PANE: Order Summary & Payment Method Card */}
                <div className="checkout-right-pane">
                  {/* Doctor & Slot Summary */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div className="checkout-pass-avatar" aria-hidden="true">
                      {doctorInitial}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <strong
                        style={{
                          fontSize: '0.95rem',
                          color: 'var(--color-text-title)',
                          display: 'block',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {doctorName}
                      </strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                        {doctorSpecialty}
                      </div>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: 'var(--color-primary)',
                          fontWeight: 700,
                          marginTop: '3px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <ClockIcon size={13} />
                        <span>
                          {date} • {formatTime12Hour(time)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Fee Breakdown */}
                  <div className="checkout-order-rows">
                    <div className="checkout-order-row">
                      <span>{language === 'bn' ? 'কনসালটেশন ফি (২০ মি.)' : 'Consultation Fee (20 min)'}</span>
                      <strong style={{ color: 'var(--color-text-title)', fontVariantNumeric: 'tabular-nums' }}>
                        {doctor.currency}
                        {formattedFee}
                      </strong>
                    </div>
                    <div className="checkout-order-row">
                      <span>{language === 'bn' ? 'স্লট সুরক্ষা ও রসিদ' : 'Slot Lock & Digital Receipt'}</span>
                      <span style={{ color: 'var(--color-primary)', fontWeight: 700 }}>
                        {language === 'bn' ? 'বিনামূল্যে' : 'Included'}
                      </span>
                    </div>
                    <div className="checkout-order-row is-total">
                      <span>{language === 'bn' ? 'মোট প্রদেয়' : 'Total Due'}</span>
                      <span style={{ fontSize: '1.18rem', fontVariantNumeric: 'tabular-nums' }}>
                        {doctor.currency}
                        {formattedFee}
                      </span>
                    </div>
                  </div>

                  {/* Payment Method Selector */}
                  <div>
                    <span
                      className="form-label"
                      style={{
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        marginBottom: '6px',
                      }}
                    >
                      <CreditCardIcon size={14} />
                      <span>{language === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}</span>
                    </span>
                    <div className="bkash-method-grid">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('bKash')}
                        className={`payment-method-card is-bkash ${paymentMethod === 'bKash' ? 'active' : ''}`}
                      >
                        <BkashLogo size="sm" language={language} />
                        <span className="payment-method-sub">
                          {bkashStatus.configured && <span className="payment-method-live-dot" />}
                          <span>
                            {bkashStatus.configured
                              ? language === 'bn'
                                ? 'তাৎক্ষণিক'
                                : 'Instant'
                              : 'Reserve'}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('Nagad')}
                        className={`payment-method-card ${paymentMethod === 'Nagad' ? 'active' : ''}`}
                      >
                        <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                          {language === 'bn' ? 'নগদ' : 'Nagad'}
                        </span>
                        <span className="payment-method-sub">
                          {language === 'bn' ? 'রিজার্ভ' : 'Reserve'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('Visa/Mastercard')}
                        className={`payment-method-card ${paymentMethod === 'Visa/Mastercard' ? 'active' : ''}`}
                      >
                        <span style={{ fontWeight: 700, fontSize: '0.82rem' }}>Card</span>
                        <span className="payment-method-sub">
                          {language === 'bn' ? 'রিজার্ভ' : 'Reserve'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Compact Gateway Status Pill */}
                  {isBkashReady ? (
                    <div className="bkash-status-banner" style={{ padding: '10px 12px', gap: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <strong style={{ fontSize: '0.78rem' }}>bKash Tokenized Checkout</strong>
                        <span className="bkash-mode-pill" style={{ padding: '2px 8px', fontSize: '0.67rem' }}>
                          {bkashStatus.mode === 'live' ? 'Live' : 'Sandbox'}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.74rem', lineHeight: 1.4, opacity: 0.92 }}>
                        {language === 'bn'
                          ? 'অফিশিয়াল বিকাশ পেজে অনুমোদনের সাথে সাথেই আপনার অ্যাপয়েন্টমেন্ট PAID হবে।'
                          : 'Authorizes on the official bKash gateway and marks your booking PAID immediately.'}
                      </span>
                    </div>
                  ) : (
                    !isPaymentGatewayConfigured && (
                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: '10px',
                          background: 'var(--color-bg-card)',
                          border: '1px solid var(--color-border)',
                          fontSize: '0.75rem',
                          color: 'var(--color-text-body)',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '7px',
                        }}
                      >
                        <AlertCircleIcon
                          size={15}
                          style={{ flexShrink: 0, marginTop: '1px', color: 'var(--color-amber)' }}
                        />
                        <span>
                          {paymentMethod === 'bKash'
                            ? 'Gateway offline — confirming reserves your slot with PENDING payment.'
                            : `${paymentMethod} reserves your slot as PENDING. Switch to bKash for instant online checkout.`}
                        </span>
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Always-Visible Pinned Footer */}
            <div className="modal-footer checkout-footer-bar">
              <div className="checkout-footer-trust">
                <ShieldCheckIcon size={15} className="text-teal" />
                <span>
                  {language === 'bn'
                    ? 'এনক্রিপ্টেড বিকাশ পপ-আপ ও ৩০ মিনিট স্লট সুরক্ষা'
                    : 'bKash Popup Checkout • 30-min payment hold guarantee'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                  disabled={isSubmitting}
                  style={{ minHeight: '44px' }}
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className={paymentMethod === 'bKash' ? 'btn btn-bkash' : 'btn btn-primary'}
                  disabled={isSubmitting}
                  style={{ minHeight: '44px', paddingInline: '20px' }}
                >
                  {paymentMethod === 'bKash' && <BkashBirdMark size={20} tone="white" />}
                  <span>
                    {isSubmitting
                      ? language === 'bn'
                        ? 'স্লট সংরক্ষণ হচ্ছে...'
                        : 'Reserving Slot...'
                      : paymentMethod === 'bKash'
                      ? language === 'bn'
                        ? `বিকাশে ৳${formattedFee} পেমেন্ট`
                        : `Pay ${doctor.currency}${formattedFee} with bKash`
                      : isPaymentGatewayConfigured
                      ? `Pay & Book (${doctor.currency}${formattedFee})`
                      : `Reserve Slot (Pending)`}
                  </span>
                  {paymentMethod === 'bKash' && !isSubmitting && <ArrowRightIcon size={15} />}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {popupSession && (
        <BkashPopupCheckoutModal
          session={popupSession}
          language={language}
          onRetryOpen={focusOrReopenPopup}
          onRetryNewCheckout={retryNewCheckout}
          onCheckStatus={refreshAllData}
          onClose={() => {
            const wasSuccess = popupSession.phase === 'success'
            const settledRef = formatDisplayId(
              popupSession.customId || bookedRef,
              popupSession.appointmentId,
              'Confirmed Booking'
            )
            dismissPopupSession()
            if (wasSuccess && settledRef) {
              onSuccess(settledRef, 'Payment verified with bKash.')
            } else {
              onClose()
            }
          }}
        />
      )}
    </div>
  )
}
