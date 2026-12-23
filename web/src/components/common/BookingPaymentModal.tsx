import { useState, useEffect } from 'react'
import {
  CloseIcon,
  VideoIcon,
  ShieldCheckIcon,
  CreditCardIcon,
  ClockIcon,
  AlertCircleIcon,
} from '../Icons'
import type { Doctor } from '../../types/doctor'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import {
  createBkashPaymentSession,
  fetchBkashStatus,
  isPaymentGatewayConfigured,
  type BkashGatewayStatus,
} from '../../lib/paymentGateway'
import { formatTime12Hour } from '../../utils/scheduleUtils'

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
  const { bookAppointment, currentPatient } = useApp()

  const [reason, setReason] = useState('')
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([])
  const [paymentMethod, setPaymentMethod] = useState<'bKash' | 'Nagad' | 'Visa/Mastercard'>('bKash')
  const [phoneNumber, setPhoneNumber] = useState(currentPatient?.phone || '')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [bkashStatus, setBkashStatus] = useState<BkashGatewayStatus>({
    provider: 'bKash',
    configured: false,
    settlementConfigured: false,
    mode: 'sandbox',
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
    setError(null)

    const res = await bookAppointment({
      doctorId: doctor.id,
      date,
      time,
      reason: reason.trim() || 'Telemedicine health consultation',
      symptoms: selectedSymptoms,
      paymentMethod,
      customerPhone: phoneNumber.trim() || undefined,
    })

    setIsSubmitting(false)

    if (res.success && (res.customId || res.appointmentId)) {
      if (isBkashReady && res.appointmentId) {
        try {
          setIsSubmitting(true)
          const checkout = await createBkashPaymentSession({
            appointmentId: res.appointmentId,
            customId: res.customId,
            amount: doctor.consultationFee,
            payerReference: phoneNumber.trim() || currentPatient?.phone || undefined,
            callbackOrigin: window.location.origin,
          })
          window.location.assign(checkout.bkashURL)
          return
        } catch (bkashErr) {
          setIsSubmitting(false)
          setError(
            `${bkashErr instanceof Error ? bkashErr.message : 'Unable to launch bKash checkout.'} ` +
              `Your slot (${res.customId || res.appointmentId}) is reserved with payment status PENDING.`
          )
          return
        }
      }
      onSuccess(res.customId || res.appointmentId || '', res.paymentNotice)
    } else {
      setError(res.error || 'Failed to complete booking.')
    }
  }

  const doctorName = language === 'bn' ? doctor.nameBn : doctor.name
  const doctorSpecialty = language === 'bn' ? doctor.specialtyBn : doctor.specialty

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className="modal-dialog"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '580px' }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: 'var(--color-primary-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-primary)',
              }}
            >
              <VideoIcon size={20} />
            </div>
            <div>
              <h3 className="modal-title">
                {language === 'bn'
                  ? 'অ্যাপয়েন্টমেন্ট ও পেমেন্ট নিশ্চিতকরণ'
                  : 'Confirm Appointment & Checkout'}
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn'
                  ? 'অনলাইন এইচডি ভিডিও কনসালটেশন (২০ মিনিট)'
                  : 'Online Telehealth Consultation (20 mins)'}
              </span>
            </div>
          </div>
          <button type="button" className="btn btn-ghost" style={{ padding: '6px' }} onClick={onClose}>
            <CloseIcon size={20} />
          </button>
        </div>

        <form onSubmit={(e) => void handleConfirmBooking(e)}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Summary strip */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: 'var(--color-bg-card-alt)',
                border: '1px solid var(--color-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div>
                <strong style={{ fontSize: '0.95rem', color: 'var(--color-text-title)' }}>
                  {doctorName}
                </strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  {doctorSpecialty}
                </div>
                <div
                  style={{
                    fontSize: '0.82rem',
                    color: 'var(--color-primary)',
                    fontWeight: 600,
                    marginTop: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ClockIcon size={14} />
                  <span>
                    {date} • {formatTime12Hour(time)} (20 min)
                  </span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                  Consultation Fee
                </div>
                <strong style={{ fontSize: '1.25rem', color: 'var(--color-primary)' }}>
                  {doctor.currency}
                  {doctor.consultationFee}
                </strong>
              </div>
            </div>

            {/* Payment gateway status notice */}
            {isBkashReady ? (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: '#fdf2f8',
                  border: '1px solid #f472b6',
                  color: '#9d174d',
                  fontSize: '0.8rem',
                  display: 'flex',
                  gap: '8px',
                  alignItems: 'flex-start',
                }}
              >
                <ShieldCheckIcon size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  <strong>
                    bKash Tokenized Checkout ({bkashStatus.mode === 'live' ? 'Live' : 'Sandbox'}):
                  </strong>{' '}
                  Confirming reserves your slot and redirects you to bKash to authorize ৳{doctor.consultationFee}. Your booking is marked <code>PAID</code> automatically upon verification.
                </span>
              </div>
            ) : (
              !isPaymentGatewayConfigured && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    backgroundColor: '#fef3c7',
                    border: '1px solid #f59e0b',
                    color: '#92400e',
                    fontSize: '0.8rem',
                    display: 'flex',
                    gap: '8px',
                    alignItems: 'flex-start',
                  }}
                >
                  <AlertCircleIcon size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>
                    <strong>Payment Gateway Not Connected:</strong> Confirming will reserve this slot in Supabase with <code>payment_status = PENDING</code>. Add your bKash credentials in Vercel Environment Variables to enable live/sandbox bKash checkout.
                  </span>
                </div>
              )
            )}

            {error && (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: '#fee2e2',
                  border: '1px solid #fca5a5',
                  color: '#991b1b',
                  fontSize: '0.84rem',
                }}
              >
                {error}
              </div>
            )}

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Reason for Visit
              </label>
              <textarea
                rows={2}
                required
                className="form-input"
                placeholder="Describe your main symptoms or health concern..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Common Symptoms (Optional)
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {commonSymptoms.map((sym) => {
                  const active = selectedSymptoms.includes(sym)
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => toggleSymptom(sym)}
                      className={`filter-btn-pill ${active ? 'active' : ''}`}
                      style={{ fontSize: '0.78rem', padding: '4px 10px' }}
                    >
                      {sym}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                <CreditCardIcon size={14} style={{ marginRight: '6px' }} />
                Preferred Payment Method
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {(['bKash', 'Nagad', 'Visa/Mastercard'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`filter-btn-pill ${paymentMethod === method ? 'active' : ''}`}
                    style={{ padding: '8px', fontSize: '0.82rem', justifyContent: 'center' }}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Contact / Wallet Phone Number
              </label>
              <input
                type="tel"
                className="form-input"
                placeholder="+880 17XX-XXXXXX"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.78rem',
                color: 'var(--color-text-muted)',
              }}
            >
              <ShieldCheckIcon size={16} className="text-teal" />
              <span>
                Slot concurrency and double-booking prevention are enforced atomically in PostgreSQL.
              </span>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting
                ? isBkashReady
                  ? 'Redirecting to bKash...'
                  : 'Booking in Supabase...'
                : isBkashReady
                ? `Pay with bKash (${doctor.currency}${doctor.consultationFee})`
                : isPaymentGatewayConfigured
                ? `Pay & Book (${doctor.currency}${doctor.consultationFee})`
                : `Reserve Slot (Pending Payment)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
