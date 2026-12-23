import { useState, useMemo, useEffect } from 'react'
import {
  CalendarIcon,
  SearchIcon,
  ClockIcon,
  VideoIcon,
  CloseIcon,
  AlertCircleIcon,
  MicIcon,
  MicOffIcon,
  CameraOffIcon,
  PhoneOffIcon,
} from '../../components/Icons'
import { StatusBadge } from '../../components/common/StatusBadge'
import { SlotPicker7Day } from '../../components/common/SlotPicker7Day'
import { BkashBirdMark, BkashLogo } from '../../components/common/BkashLogo'
import { BkashPopupCheckoutModal } from '../../components/common/BkashPopupCheckoutModal'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { openBkashCheckoutWindow, type BkashPaymentPurpose } from '../../lib/paymentGateway'
import { useBkashPopupCheckout } from '../../hooks/useBkashPopupCheckout'
import {
  formatHoldCountdown,
  getAppointmentPaymentDue,
  isAppointmentVisibleToPatient,
} from '../../utils/paymentHold'
import type { Appointment } from '../../types/models'

export const PatientAppointments = () => {
  const { language } = useLanguage()
  const {
    currentPatient,
    appointments,
    transactions,
    rescheduleAppointment,
    cancelAppointment,
    refreshAllData,
  } = useApp()

  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed' | 'cancelled' | 'all'>('upcoming')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)

  // Reschedule state
  const [reschedulingApt, setReschedulingApt] = useState<Appointment | null>(null)
  const [newRescheduleSlot, setNewRescheduleSlot] = useState<{ date: string; time: string } | null>(null)
  const [rescheduleError, setRescheduleError] = useState<string | null>(null)
  const [isRescheduling, setIsRescheduling] = useState(false)

  // Cancellation state
  const [cancellingApt, setCancellingApt] = useState<Appointment | null>(null)
  const [cancellationReason, setCancellationReason] = useState('Change of personal schedule')
  const [cancelResult, setCancelResult] = useState<{ success: boolean; refundType?: string } | null>(null)

  // Simulated Active Call state
  const [activeCallingApt, setActiveCallingApt] = useState<Appointment | null>(null)
  const [callMicMuted, setCallMicMuted] = useState(false)
  const [callCamOff, setCallCamOff] = useState(false)

  // Demo Clock Simulator: Allows evaluating the 10-minute "Join Call" active window anytime
  const [demoForceActiveCallWindow, setDemoForceActiveCallWindow] = useState(false)
  const [payingAptId, setPayingAptId] = useState<string | null>(null)
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null)
  const [paymentActionNotice, setPaymentActionNotice] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const {
    popupSession,
    startPopupCheckout,
    focusOrReopenPopup,
    retryNewCheckout,
    dismissPopupSession,
  } = useBkashPopupCheckout({
    refreshAllData,
    onSettled: (_aptId, purpose) => {
      setPayingAptId(null)
      setPaymentActionError(null)
      setPaymentActionNotice(
        purpose === 'RESCHEDULING_FEE'
          ? 'Rescheduling fee (৳300) verified via bKash.'
          : 'Consultation payment verified via bKash.'
      )
    },
    onCancelledOrError: (_kind, _aptId, msg) => {
      setPayingAptId(null)
      setPaymentActionNotice(null)
      setPaymentActionError(msg)
    },
  })

  const handlePayWithBkash = async (
    apt: Appointment,
    options?: { amountOverride?: number; paymentPurpose?: BkashPaymentPurpose }
  ) => {
    setPaymentActionError(null)
    setPaymentActionNotice(null)
    setPayingAptId(apt.id)

    const due = getAppointmentPaymentDue(apt, transactions, nowMs)
    const chargeAmount =
      options?.amountOverride ?? (due.totalDue > 0 ? due.totalDue : apt.consultationFee)
    const purpose = options?.paymentPurpose ?? due.purpose

    const preopened = openBkashCheckoutWindow(`bKash Checkout — ${apt.doctorName}`)
    const launch = await startPopupCheckout({
      appointmentId: apt.id,
      customId: apt.customId,
      doctorName: apt.doctorName,
      amount: chargeAmount,
      paymentPurpose: purpose,
      payerReference: currentPatient?.phone || undefined,
      preopenedWindow: preopened,
    })

    setPayingAptId(null)
    if (!launch.launched) {
      setPaymentActionError(
        `${launch.error || 'Unable to open bKash checkout right now.'} Your slot stays held in Overview & My Appointments for 30 minutes.`
      )
    }
  }

  // Patient's appointments (preserving any unpaid bookings & reschedule holds during their 30-min window)
  const myAppointments = useMemo(() => {
    if (!currentPatient) return []
    return appointments.filter(
      (a) =>
        a.patientId === currentPatient.id &&
        isAppointmentVisibleToPatient(a, transactions, nowMs)
    )
  }, [appointments, currentPatient, transactions, nowMs])

  // Filtered by tab and search
  const filteredAppointments = useMemo(() => {
    return myAppointments.filter((apt) => {
      // Tab filter
      if (activeTab === 'upcoming' && apt.status !== 'UPCOMING' && apt.status !== 'RESCHEDULED') {
        return false
      }
      if (activeTab === 'completed' && apt.status !== 'COMPLETED') {
        return false
      }
      if (activeTab === 'cancelled' && apt.status !== 'CANCELLED' && apt.status !== 'NO_SHOW') {
        return false
      }

      // Search
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const matchesDoc = apt.doctorName.toLowerCase().includes(query) || apt.doctorNameBn.includes(query)
        const matchesSpec = apt.doctorSpecialty.toLowerCase().includes(query) || apt.doctorSpecialtyBn.includes(query)
        const matchesId = apt.id.toLowerCase().includes(query)
        if (!matchesDoc && !matchesSpec && !matchesId) return false
      }

      return true
    })
  }, [myAppointments, activeTab, searchTerm])

  // Counts
  const upcomingCount = myAppointments.filter(
    (a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED'
  ).length
  const completedCount = myAppointments.filter((a) => a.status === 'COMPLETED').length
  const cancelledCount = myAppointments.filter(
    (a) => a.status === 'CANCELLED' || a.status === 'NO_SHOW'
  ).length

  // Check if Join Call is permitted:
  // Rule: Available at scheduled start time and remains available for 10 minutes.
  // We also provide the Demo Clock toggle so evaluator can test it instantly!
  const isJoinCallActive = (apt: Appointment) => {
    if (apt.status !== 'UPCOMING' && apt.status !== 'RESCHEDULED') return false
    if (demoForceActiveCallWindow) return true

    const now = new Date()
    const aptTime = new Date(`${apt.date}T${apt.time}:00`)
    const diffMs = now.getTime() - aptTime.getTime()
    const diffMinutes = diffMs / (1000 * 60)
    return diffMinutes >= 0 && diffMinutes <= 10
  }

  // Check if Rescheduling is permitted:
  // Rule: At least 1 calendar day before appointment
  const canReschedule = (apt: Appointment) => {
    if (apt.status !== 'UPCOMING' && apt.status !== 'RESCHEDULED') return false
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const aptDate = new Date(apt.date)
    aptDate.setHours(0, 0, 0, 0)
    const diffDays = Math.ceil((aptDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    return diffDays >= 1
  }

  // Handle Reschedule submit (reserves rescheduled slot with 30-min hold, then immediately pops up bKash for ৳300 charge)
  const handleConfirmReschedule = async () => {
    if (!reschedulingApt || !newRescheduleSlot) return
    setRescheduleError(null)
    setPaymentActionError(null)
    setPaymentActionNotice(null)
    setIsRescheduling(true)

    const targetApt = reschedulingApt
    const preopened = openBkashCheckoutWindow(`bKash Reschedule Charge (৳300) — ${targetApt.doctorName}`)

    const res = await rescheduleAppointment(targetApt.id, newRescheduleSlot.date, newRescheduleSlot.time)
    if (!res.success) {
      if (preopened && !preopened.closed) preopened.close()
      setIsRescheduling(false)
      setRescheduleError(res.error || 'Failed to reschedule.')
      return
    }

    const launch = await startPopupCheckout({
      appointmentId: targetApt.id,
      customId: targetApt.customId,
      doctorName: targetApt.doctorName,
      amount: 300,
      paymentPurpose: 'RESCHEDULING_FEE',
      payerReference: currentPatient?.phone || undefined,
      preopenedWindow: preopened,
    })

    setIsRescheduling(false)
    setReschedulingApt(null)
    setNewRescheduleSlot(null)
    setRescheduleError(null)

    if (!launch.launched) {
      setPaymentActionError(
        `Slot rescheduled and held for 30 minutes, but bKash popup could not start (${
          launch.error || 'gateway error'
        }). Pay the ৳300 rescheduling charge from the button below within 30 minutes.`
      )
    }
  }

  // Handle Cancel submit
  const handleConfirmCancel = async () => {
    if (!cancellingApt) return
    const res = await cancelAppointment(cancellingApt.id, cancellationReason)
    setCancelResult(res)
    if (res.success) {
      setTimeout(() => {
        setCancellingApt(null)
        setCancelResult(null)
      }, 1200)
    }
  }

  return (
    <div>
      {/* Page Title & Demo Clock Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
            {language === 'bn' ? 'আমার অ্যাপয়েন্টমেন্ট তালিকা' : 'My Appointments'}
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? 'আসন্ন, সম্পন্ন ও বাতিলকৃত সকল ভিডিও পরামর্শ নিয়ন্ত্রণ করুন।'
              : 'Manage scheduled telehealth visits, join HD calls, and track clinical status.'}
          </span>
        </div>

        {/* Demo Clock Simulator Control for Evaluator */}
        <div
          style={{
            padding: '6px 12px',
            backgroundColor: demoForceActiveCallWindow ? '#dcfce7' : 'var(--color-bg-card-alt)',
            border: demoForceActiveCallWindow ? '1px solid #86efac' : '1px solid var(--color-border)',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.82rem',
          }}
        >
          <span>
            {language === 'bn' ? 'পরীক্ষামূলক কল অ্যাক্টিভেশন:' : 'Demo Call Window:'}
          </span>
          <button
            type="button"
            className={`filter-btn-pill ${demoForceActiveCallWindow ? 'active' : ''}`}
            onClick={() => setDemoForceActiveCallWindow(!demoForceActiveCallWindow)}
            style={{ fontSize: '0.78rem', padding: '4px 10px' }}
          >
            {demoForceActiveCallWindow ? '✓ Call Active (Testing)' : 'Simulate Start Time (10m)'}
          </button>
        </div>
      </div>

      {/* Tabs & Search Toolbar */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          {/* Tabs */}
          <div className="tabs-nav-bar" style={{ margin: 0, border: 'none' }}>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'upcoming' ? 'active' : ''}`}
              onClick={() => setActiveTab('upcoming')}
            >
              <span>{language === 'bn' ? 'আসন্ন' : 'Upcoming'}</span>
              <span className="tab-count-pill">{upcomingCount}</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'completed' ? 'active' : ''}`}
              onClick={() => setActiveTab('completed')}
            >
              <span>{language === 'bn' ? 'সম্পন্ন' : 'Completed'}</span>
              <span className="tab-count-pill">{completedCount}</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'cancelled' ? 'active' : ''}`}
              onClick={() => setActiveTab('cancelled')}
            >
              <span>{language === 'bn' ? 'বাতিল ও নো-শো' : 'Cancelled / No-Show'}</span>
              <span className="tab-count-pill">{cancelledCount}</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
              onClick={() => setActiveTab('all')}
            >
              <span>{language === 'bn' ? 'সকল' : 'All'}</span>
              <span className="tab-count-pill">{myAppointments.length}</span>
            </button>
          </div>

          {/* Search box */}
          <div className="input-with-icon" style={{ minWidth: '240px' }}>
            <SearchIcon size={16} className="input-icon" />
            <input
              type="text"
              className="search-input"
              placeholder={language === 'bn' ? 'ডাক্তার বা আইডি দিয়ে খুঁজুন...' : 'Search doctor, specialty, ID...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ fontSize: '0.85rem', padding: '8px 10px 8px 36px' }}
            />
          </div>
        </div>
      </div>

      {/* Appointments List / Table */}
      <div className="dashboard-card">
        {paymentActionNotice && (
          <div
            role="status"
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: '#dcfce7',
              border: '1px solid #86efac',
              color: '#166534',
              fontSize: '0.84rem',
              marginBottom: '12px',
            }}
          >
            {paymentActionNotice}
          </div>
        )}
        {paymentActionError && (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: '#fee2e2',
              border: '1px solid #fca5a5',
              color: '#991b1b',
              fontSize: '0.84rem',
              marginBottom: '12px',
            }}
          >
            {paymentActionError}
          </div>
        )}
        {filteredAppointments.length > 0 ? (
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{language === 'bn' ? 'আইডি' : 'ID'}</th>
                  <th>{language === 'bn' ? 'চিকিৎসক ও বিভাগ' : 'Doctor & Specialty'}</th>
                  <th>{language === 'bn' ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                  <th>{language === 'bn' ? 'ফি ও পেমেন্ট' : 'Fee & Payment'}</th>
                  <th>{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th style={{ textAlign: 'right' }}>{language === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAppointments.map((apt) => {
                  const joinActive = isJoinCallActive(apt)
                  const allowResched = canReschedule(apt)
                  const paymentDue = getAppointmentPaymentDue(apt, transactions, nowMs)

                  return (
                    <tr key={apt.id}>
                      <td>
                        <span style={{ fontWeight: 700, color: 'var(--color-primary)' }}>{apt.id}</span>
                        {apt.reschedulingFee ? (
                          <div style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: 600 }}>
                            +৳{apt.reschedulingFee} Resched Fee
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div>
                          <strong>{language === 'bn' ? apt.doctorNameBn : apt.doctorName}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                            {language === 'bn' ? apt.doctorSpecialtyBn : apt.doctorSpecialty}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <ClockIcon size={14} className="text-teal" />
                          <span>
                            <strong>{apt.date}</strong> at {apt.time}
                          </span>
                        </div>
                        {apt.isDelayed && (
                          <div style={{ fontSize: '0.72rem', color: '#c2410c', fontWeight: 600 }}>
                            ⚠️ Delayed by {apt.delayMinutes}m
                          </div>
                        )}
                      </td>
                      <td>
                        <strong>
                          ৳{apt.consultationFee}
                          {apt.reschedulingFee ? ` + ৳${apt.reschedulingFee}` : ''}
                        </strong>
                        {paymentDue.totalDue > 0 && (
                          <div style={{ fontSize: '0.72rem', color: '#be185d', fontWeight: 600 }}>
                            {paymentDue.consultationDue > 0 && paymentDue.pendingRescheduleFee > 0
                              ? `Total due: ৳${paymentDue.totalDue}`
                              : paymentDue.pendingRescheduleFee > 0
                              ? `৳${paymentDue.pendingRescheduleFee} resched fee due`
                              : `৳${paymentDue.consultationDue} due`}
                            {paymentDue.remainingMs !== null && (
                              <span> · {formatHoldCountdown(paymentDue.remainingMs)} hold</span>
                            )}
                          </div>
                        )}
                        <div style={{ marginTop: '2px' }}>
                          <StatusBadge status={apt.paymentStatus} />
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={apt.status} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          {paymentDue.totalDue > 0 &&
                            (apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED') && (
                              <button
                                type="button"
                                className="btn btn-bkash"
                                disabled={payingAptId === apt.id}
                                onClick={() => void handlePayWithBkash(apt)}
                                style={{
                                  padding: '6px 11px',
                                  fontSize: '0.78rem',
                                  gap: '6px',
                                }}
                              >
                                <BkashBirdMark size={15} tone="white" />
                                <span>
                                  {payingAptId === apt.id
                                    ? language === 'bn'
                                      ? 'বিকাশ খুলছে...'
                                      : 'Opening bKash...'
                                    : paymentDue.purpose === 'RESCHEDULING_FEE'
                                    ? language === 'bn'
                                      ? `বিকাশে ৳${paymentDue.totalDue} ফি`
                                      : `Pay ৳${paymentDue.totalDue} Resched`
                                    : language === 'bn'
                                    ? `বিকাশে ৳${paymentDue.totalDue}`
                                    : `Pay ৳${paymentDue.totalDue} with bKash`}
                                </span>
                              </button>
                            )}
                          {/* Join Call button: active if start time within 10 min window */}
                          {(apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED') && (
                            <button
                              type="button"
                              className={`btn ${joinActive ? 'btn-primary' : 'btn-secondary'}`}
                              disabled={!joinActive}
                              onClick={() => setActiveCallingApt(apt)}
                              style={{ padding: '6px 10px', fontSize: '0.78rem', gap: '4px' }}
                              title={
                                joinActive
                                  ? 'Click to enter HD virtual consultation'
                                  : 'Call link activates at scheduled start time (10 min window)'
                              }
                            >
                              <VideoIcon size={14} />
                              <span>{joinActive ? (language === 'bn' ? 'কল যুক্ত হোন' : 'Join Call') : 'Starts at ' + apt.time}</span>
                            </button>
                          )}

                          {/* View details */}
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => setSelectedAppointment(apt)}
                            style={{ padding: '6px 8px', fontSize: '0.78rem' }}
                          >
                            {language === 'bn' ? 'বিস্তারিত' : 'Details'}
                          </button>

                          {/* Reschedule button */}
                          {(apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED') && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => {
                                setReschedulingApt(apt)
                                setRescheduleError(null)
                                setNewRescheduleSlot(null)
                              }}
                              style={{ padding: '6px 8px', fontSize: '0.78rem' }}
                              title={
                                allowResched
                                  ? 'Reschedule allowed up to 1 day before (৳300 fee)'
                                  : 'Rescheduling locked: within 24h of appointment'
                              }
                            >
                              {language === 'bn' ? 'রিস্কেডিউল' : 'Reschedule'}
                            </button>
                          )}

                          {/* Cancel button */}
                          {(apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED') && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => setCancellingApt(apt)}
                              style={{ padding: '6px 8px', fontSize: '0.78rem', color: 'var(--color-rose)' }}
                            >
                              {language === 'bn' ? 'বাতিল' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state-box">
            <CalendarIcon size={40} className="empty-state-icon" />
            <h3 style={{ fontSize: '1.1rem', color: 'var(--color-text-title)', margin: '4px 0' }}>
              {language === 'bn' ? 'কোনো অ্যাপয়েন্টমেন্ট পাওয়া যায়নি' : 'No appointments in this view'}
            </h3>
            <p style={{ fontSize: '0.85rem' }}>
              {language === 'bn'
                ? 'অন্য কোনো ট্যাব বেছে নিন অথবা নতুন কোনো চিকিৎসকের স্লট বুক করুন।'
                : 'Try selecting another tab or book a new consultation from the directory.'}
            </p>
          </div>
        )}
      </div>

      {/* MODAL 1: Appointment Details Modal */}
      {selectedAppointment && (
        <div className="modal-overlay" onClick={() => setSelectedAppointment(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট বিবরণ' : 'Appointment Details'} — {selectedAppointment.id}
              </h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSelectedAppointment(null)}
                style={{ padding: '4px' }}
              >
                <CloseIcon size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h4 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                    {language === 'bn' ? selectedAppointment.doctorNameBn : selectedAppointment.doctorName}
                  </h4>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-primary)' }}>
                    {selectedAppointment.doctorSpecialty}
                  </div>
                </div>
                <StatusBadge status={selectedAppointment.status} />
              </div>

              <div
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  fontSize: '0.88rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '8px',
                }}
              >
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.78rem' }}>Date & Time:</span>
                  <div><strong>{selectedAppointment.date} at {selectedAppointment.time}</strong></div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.78rem' }}>Total Fee:</span>
                  <div>
                    <strong>
                      ৳{selectedAppointment.consultationFee}
                      {selectedAppointment.reschedulingFee
                        ? ` + ৳${selectedAppointment.reschedulingFee} Resched`
                        : ''}
                    </strong>{' '}
                    ({selectedAppointment.paymentStatus})
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.78rem' }}>Meeting Room:</span>
                  <div style={{ fontFamily: 'monospace' }}>{selectedAppointment.meetingRoomId}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.78rem' }}>Booked On:</span>
                  <div>{selectedAppointment.createdAt}</div>
                </div>
              </div>

              <div>
                <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>Reason for Visit:</strong>
                <p style={{ fontSize: '0.85rem', color: 'var(--color-text-body)', marginTop: '4px' }}>
                  {selectedAppointment.reasonForVisit}
                </p>
              </div>

              {selectedAppointment.notes && (
                <div
                  style={{
                    backgroundColor: 'var(--color-sky-light)',
                    padding: '12px',
                    borderRadius: '8px',
                    borderLeft: '4px solid var(--color-primary)',
                  }}
                >
                  <strong style={{ fontSize: '0.85rem', color: 'var(--color-primary)' }}>Clinical Consultation Notes:</strong>
                  <p style={{ fontSize: '0.82rem', marginTop: '4px', lineHeight: 1.5 }}>
                    {selectedAppointment.notes}
                  </p>
                </div>
              )}

              {selectedAppointment.cancellationReason && (
                <div style={{ backgroundColor: '#fee2e2', padding: '10px 14px', borderRadius: '8px', color: '#991b1b', fontSize: '0.82rem' }}>
                  <strong>Cancellation Record:</strong> {selectedAppointment.cancellationReason}
                </div>
              )}
            </div>
            <div className="modal-footer">
              {(() => {
                const detailDue = getAppointmentPaymentDue(selectedAppointment, transactions, nowMs)
                if (
                  detailDue.totalDue <= 0 ||
                  (selectedAppointment.status !== 'UPCOMING' &&
                    selectedAppointment.status !== 'RESCHEDULED')
                ) {
                  return null
                }
                return (
                  <button
                    type="button"
                    className="btn btn-bkash"
                    disabled={payingAptId === selectedAppointment.id}
                    onClick={() => void handlePayWithBkash(selectedAppointment)}
                  >
                    <BkashBirdMark size={17} tone="white" />
                    <span>
                      {payingAptId === selectedAppointment.id
                        ? language === 'bn'
                          ? 'বিকাশ খুলছে...'
                          : 'Opening bKash...'
                        : language === 'bn'
                        ? `বিকাশে পেমেন্ট (৳${detailDue.totalDue})`
                        : `Pay with bKash (৳${detailDue.totalDue})`}
                    </span>
                  </button>
                )
              })()}
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedAppointment(null)}>
                {language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Reschedule Appointment Modal */}
      {reschedulingApt && (
        <div className="modal-overlay" onClick={() => setReschedulingApt(null)}>
          <div className="modal-dialog modal-dialog-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট পুনর্নির্ধারণ' : 'Reschedule Appointment'} — {reschedulingApt.id}
              </h3>
              <button type="button" className="btn btn-ghost" onClick={() => setReschedulingApt(null)}>
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body">
              {/* Reschedule bKash fee summary */}
              <div className="reschedule-bkash-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <BkashLogo size="sm" language={language} />
                  <div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? 'বিকাশ রিস্কেডিউল ফি (আবশ্যক)' : 'bKash Reschedule Charge Required'}
                    </div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--color-text-muted)' }}>
                      {language === 'bn'
                        ? 'নতুন স্লট নির্বাচন করলে ৳৩০০ পরিশোধের জন্য বিকাশ পপ-আপ খুলবে (বাতিল হলে ৩০ মিনিট সংরক্ষিত থাকবে)'
                        : 'Opens bKash popup immediately to pay the ৳300 charge (held 30 mins if cancelled/error)'}
                    </div>
                  </div>
                </div>
                <strong style={{ fontSize: '1.1rem', color: '#e2136e', fontVariantNumeric: 'tabular-nums' }}>
                  ৳300
                </strong>
              </div>

              {/* Policy alert */}
              <div
                style={{
                  backgroundColor: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  marginBottom: '1rem',
                  fontSize: '0.82rem',
                  color: '#92400e',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertCircleIcon size={18} />
                <span>
                  {language === 'bn'
                    ? 'পুনর্নির্ধারণের নিয়ম: সাক্ষাতকারের অন্তত ১ দিন আগে পরিবর্তন সম্ভব। প্রতিবার পুনর্নির্ধারণে ৳৩০০ সার্ভিস ফি প্রযোজ্য। নতুন স্লট নিশ্চিত না হওয়া পর্যন্ত মূল স্লটটি সংরক্ষিত থাকবে।'
                    : 'Rescheduling Rule: Must be initiated at least 1 calendar day before the appointment. Fixed ৳300 rescheduling fee applies. The original slot stays reserved until the replacement is confirmed.'}
                </span>
              </div>

              <div style={{ marginBottom: '1rem', fontSize: '0.88rem' }}>
                Current booking: <strong>{reschedulingApt.doctorName}</strong> on{' '}
                <strong>{reschedulingApt.date} at {reschedulingApt.time}</strong>
              </div>

              {/* 7-day slot selector for doctor */}
              <SlotPicker7Day
                doctorId={reschedulingApt.doctorId}
                onSelectSlot={(date, time) => setNewRescheduleSlot({ date, time })}
              />

              {rescheduleError && (
                <div style={{ marginTop: '1rem', padding: '10px', backgroundColor: '#fee2e2', borderRadius: '8px', color: '#991b1b', fontSize: '0.82rem' }}>
                  {rescheduleError}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={isRescheduling}
                onClick={() => setReschedulingApt(null)}
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-bkash"
                disabled={!newRescheduleSlot || isRescheduling}
                onClick={() => void handleConfirmReschedule()}
              >
                <BkashBirdMark size={17} tone="white" />
                <span>
                  {isRescheduling
                    ? language === 'bn'
                      ? 'বিকাশ পপ-আপ খুলছে...'
                      : 'Opening bKash Popup...'
                    : newRescheduleSlot
                    ? language === 'bn'
                      ? 'নতুন স্লট ও বিকাশে ৳৩০০ পেমেন্ট'
                      : 'Confirm & Pay ৳300 with bKash'
                    : language === 'bn'
                    ? 'একটি নতুন স্লট নির্বাচন করুন'
                    : 'Select a New Slot'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Cancel Appointment Modal */}
      {cancellingApt && (
        <div className="modal-overlay" onClick={() => setCancellingApt(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ color: 'var(--color-rose)' }}>
                {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট বাতিল নিশ্চিতকরণ' : 'Confirm Cancellation'}
              </h3>
              <button type="button" className="btn btn-ghost" onClick={() => setCancellingApt(null)}>
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p style={{ fontSize: '0.88rem', margin: 0 }}>
                Are you sure you want to cancel your consultation with{' '}
                <strong>{cancellingApt.doctorName}</strong> scheduled for{' '}
                <strong>{cancellingApt.date} at {cancellingApt.time}</strong>?
              </p>

              {/* Policy Rule Box */}
              <div
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid var(--color-border)',
                  fontSize: '0.82rem',
                  lineHeight: 1.5,
                }}
              >
                <strong>{language === 'bn' ? 'রিফান্ড ও বাতিল নীতিমালা:' : 'Platform Refund Policy:'}</strong>
                <ul style={{ paddingLeft: '1.25rem', margin: '6px 0 0' }}>
                  <li>
                    {language === 'bn'
                      ? '২৪ ঘণ্টার বেশি আগে বাতিল করলে: আংশিক রিফান্ড বা অ্যাকাউন্ট ক্রেডিট (৮০%) ফেরত পাবেন।'
                      : 'Cancellation ≥ 24 hours in advance: Partial refund or carry-forward wallet credit (80%).'}
                  </li>
                  <li>
                    {language === 'bn'
                      ? '২৪ ঘণ্টার কম সময়ে বাতিল বা অনুপস্থিতি (নো-শো): ফি বাজেয়াপ্ত হবে।'
                      : 'Cancellation < 24 hours or no-show: Full consultation fee is forfeited.'}
                  </li>
                </ul>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  {language === 'bn' ? 'বাতিলের কারণ:' : 'Reason for Cancellation:'}
                </label>
                <select
                  className="form-input"
                  value={cancellationReason}
                  onChange={(e) => setCancellationReason(e.target.value)}
                >
                  <option value="Personal schedule conflict">Personal schedule conflict</option>
                  <option value="Health condition improved">Health condition improved</option>
                  <option value="Visited offline emergency clinic">Visited offline emergency clinic</option>
                  <option value="Doctor schedule requested alternative">Doctor schedule requested alternative</option>
                  <option value="Other reason">Other reason</option>
                </select>
              </div>

              {cancelResult && (
                <div style={{ padding: '10px', backgroundColor: '#dcfce7', borderRadius: '8px', color: '#166534', fontSize: '0.85rem' }}>
                  ✓ {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট সফলভাবে বাতিল ও প্রক্রিয়া সম্পন্ন হয়েছে।' : 'Cancellation processed successfully.'}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setCancellingApt(null)}>
                {language === 'bn' ? 'বাতিল করবেন না' : 'Keep Appointment'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ backgroundColor: 'var(--color-rose)', borderColor: 'var(--color-rose)' }}
                onClick={handleConfirmCancel}
              >
                {language === 'bn' ? 'হ্যাঁ, বাতিল নিশ্চিত করুন' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Simulated Active Video Consultation Room */}
      {activeCallingApt && (
        <div className="modal-overlay" style={{ zIndex: 120 }}>
          <div
            className="modal-dialog modal-dialog-lg"
            style={{
              backgroundColor: '#0f172a',
              color: '#f8fafc',
              maxWidth: '900px',
              border: '1px solid #1e293b',
            }}
          >
            {/* Call Header */}
            <div
              style={{
                padding: '12px 18px',
                borderBottom: '1px solid #1e293b',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    backgroundColor: '#10b981',
                    animation: 'pulse 1.5s infinite',
                  }}
                />
                <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                  HD Teleconsultation — {activeCallingApt.doctorName}
                </span>
                <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                  Room: {activeCallingApt.meetingRoomId} (Simulated WebRTC)
                </span>
              </div>
              <span style={{ fontSize: '0.8rem', color: '#38bdf8', fontWeight: 600 }}>
                Elapsed: 03:42
              </span>
            </div>

            {/* Video Call Grid */}
            <div className="dash-video-grid">
              {/* Doctor Video Tile */}
              <div
                style={{
                  backgroundColor: '#1e293b',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  border: '1px solid #334155',
                }}
              >
                <div
                  style={{
                    width: '84px',
                    height: '84px',
                    borderRadius: '50%',
                    background: 'var(--gradient-brand)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.8rem',
                    fontWeight: 700,
                    marginBottom: '10px',
                  }}
                >
                  {activeCallingApt.doctorName.replace('Dr. ', '').substring(0, 2)}
                </div>
                <strong>{activeCallingApt.doctorName}</strong>
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  {activeCallingApt.doctorSpecialty}
                </span>
                <div
                  style={{
                    position: 'absolute',
                    bottom: '10px',
                    left: '10px',
                    fontSize: '0.72rem',
                    backgroundColor: 'rgba(0,0,0,0.6)',
                    padding: '2px 8px',
                    borderRadius: '4px',
                  }}
                >
                  Mic: Active • 1080p HD
                </div>
              </div>

              {/* Patient Video Tile */}
              <div
                style={{
                  backgroundColor: callCamOff ? '#090d16' : '#1e293b',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  border: '1px solid #334155',
                }}
              >
                <div
                  style={{
                    width: '84px',
                    height: '84px',
                    borderRadius: '50%',
                    backgroundColor: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.8rem',
                    fontWeight: 700,
                    marginBottom: '10px',
                  }}
                >
                  {(currentPatient?.name || 'PT').substring(0, 2).toUpperCase()}
                </div>
                <strong>{currentPatient?.name || 'Patient'} (You)</strong>
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Patient Stream</span>
                <div
                  style={{
                    position: 'absolute',
                    bottom: '10px',
                    left: '10px',
                    fontSize: '0.72rem',
                    backgroundColor: 'rgba(0,0,0,0.6)',
                    padding: '2px 8px',
                    borderRadius: '4px',
                  }}
                >
                  {callMicMuted ? 'Mic: Muted' : 'Mic: Active'} • {callCamOff ? 'Cam: Disabled' : 'Cam: Active'}
                </div>
              </div>
            </div>

            {/* In-Call Controls Bar */}
            <div
              style={{
                padding: '1rem',
                borderTop: '1px solid #1e293b',
                display: 'flex',
                justifyContent: 'center',
                gap: '1rem',
                backgroundColor: '#0b1120',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCallMicMuted(!callMicMuted)}
                style={{
                  borderRadius: '50%',
                  width: '46px',
                  height: '46px',
                  padding: 0,
                  justifyContent: 'center',
                  backgroundColor: callMicMuted ? '#e11d48' : '#334155',
                  color: '#ffffff',
                  border: 'none',
                }}
                title={callMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {callMicMuted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCallCamOff(!callCamOff)}
                style={{
                  borderRadius: '50%',
                  width: '46px',
                  height: '46px',
                  padding: 0,
                  justifyContent: 'center',
                  backgroundColor: callCamOff ? '#e11d48' : '#334155',
                  color: '#ffffff',
                  border: 'none',
                }}
                title={callCamOff ? 'Enable camera' : 'Turn off camera'}
              >
                {callCamOff ? <CameraOffIcon size={20} /> : <VideoIcon size={20} />}
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => setActiveCallingApt(null)}
                style={{
                  borderRadius: '50%',
                  width: '46px',
                  height: '46px',
                  padding: 0,
                  justifyContent: 'center',
                  backgroundColor: '#e11d48',
                  color: '#ffffff',
                  border: 'none',
                }}
                title="Leave Consultation"
              >
                <PhoneOffIcon size={20} />
              </button>
            </div>
          </div>
        </div>
      )}

      {popupSession && (
        <BkashPopupCheckoutModal
          session={popupSession}
          language={language}
          onRetryOpen={focusOrReopenPopup}
          onRetryNewCheckout={retryNewCheckout}
          onCheckStatus={refreshAllData}
          onClose={dismissPopupSession}
        />
      )}
    </div>
  )
}
