import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarIcon,
  SearchIcon,
  BotIcon,
  FileTextIcon,
  ClockIcon,
  VideoIcon,
  ShieldCheckIcon,
  ArrowRightIcon,
  BellIcon,
} from '../../components/Icons'
import { StatusBadge } from '../../components/common/StatusBadge'
import { BkashBirdMark } from '../../components/common/BkashLogo'
import { BkashPopupCheckoutModal } from '../../components/common/BkashPopupCheckoutModal'
import { ConsultationVideoRoom } from '../../components/common/ConsultationVideoRoom'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import { openBkashCheckoutWindow } from '../../lib/paymentGateway'
import { useBkashPopupCheckout } from '../../hooks/useBkashPopupCheckout'
import {
  formatHoldCountdown,
  getAppointmentPaymentDue,
  isAppointmentVisibleToPatient,
} from '../../utils/paymentHold'
import {
  canPatientEnterCall,
  getAppointmentEndMs,
  withEffectiveAppointmentStatus,
} from '../../utils/callEligibility'
import type { Appointment } from '../../types/models'

export const PatientDashboard = () => {
  const { t, language } = useLanguage()
  const {
    currentPatient,
    appointments,
    transactions,
    notifications,
    medicalRecords,
    dataLoading,
    refreshAllData,
    syncPatientsFromSupabase,
    enterConsultationCall,
    heartbeatConsultationCall,
    leaveConsultationCall,
    uploadCallScreenshot,
  } = useApp()

  useEffect(() => {
    void syncPatientsFromSupabase?.()
  }, [syncPatientsFromSupabase])

  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [payingAptId, setPayingAptId] = useState<string | null>(null)
  const [paymentActionError, setPaymentActionError] = useState<string | null>(null)
  const [activeCallingApt, setActiveCallingApt] = useState<Appointment | null>(null)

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
    onSettled: () => {
      setPayingAptId(null)
      setPaymentActionError(null)
    },
    onCancelledOrError: (_kind, _aptId, msg) => {
      setPayingAptId(null)
      setPaymentActionError(msg)
    },
  })

  const visiblePatientApts = useMemo(() => {
    if (!currentPatient) return []
    return appointments
      .filter(
        (a) =>
          a.patientId === currentPatient.id &&
          isAppointmentVisibleToPatient(a, transactions, nowMs)
      )
      .map((a) => withEffectiveAppointmentStatus(a, nowMs))
  }, [appointments, currentPatient, transactions, nowMs])

  const pendingHoldItems = useMemo(() => {
    return visiblePatientApts
      .filter((a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED' || a.status === 'PENDING')
      .map((apt) => ({
        apt,
        due: getAppointmentPaymentDue(apt, transactions, nowMs),
      }))
      .filter(({ due }) => due.isHoldActive && due.totalDue > 0)
  }, [visiblePatientApts, transactions, nowMs])

  const handlePayWithBkash = async (apt: Appointment) => {
    setPaymentActionError(null)
    setPayingAptId(apt.id)
    const due = getAppointmentPaymentDue(apt, transactions, nowMs)
    const preopened = openBkashCheckoutWindow(`bKash Checkout — ${apt.doctorName}`)
    const launch = await startPopupCheckout({
      appointmentId: apt.id,
      customId: apt.customId,
      doctorName: apt.doctorName,
      amount: due.totalDue > 0 ? due.totalDue : apt.consultationFee,
      paymentPurpose: due.purpose,
      payerReference: currentPatient?.phone || undefined,
      preopenedWindow: preopened,
    })
    setPayingAptId(null)
    if (!launch.launched) {
      setPaymentActionError(
        `${launch.error || 'Unable to launch bKash checkout.'} Your slot remains held in Overview & My Appointments for 30 minutes.`
      )
    }
  }

  if (dataLoading && !currentPatient) {
    return (
      <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>
        Loading patient health portal from Supabase...
      </div>
    )
  }

  if (!currentPatient) {
    return (
      <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>
        No patient profile record found for this account. Please refresh or contact support.
      </div>
    )
  }

  // Filter appointments for this patient (including active 30-min pending payment holds)
  const patientApts = visiblePatientApts
  const upcomingApt =
    pendingHoldItems[0]?.apt ||
    patientApts.find(
      (a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED' || a.status === 'IN_PROGRESS'
    )
  const upcomingDue = upcomingApt ? getAppointmentPaymentDue(upcomingApt, transactions, nowMs) : null
  const isOverviewJoinEligible = upcomingApt ? canPatientEnterCall(upcomingApt, nowMs) : false
  const upcomingEndMs = upcomingApt ? getAppointmentEndMs(upcomingApt) : null
  const overviewWindowPassedWithoutDoctor = Boolean(
    upcomingApt &&
      upcomingApt.status !== 'IN_PROGRESS' &&
      upcomingEndMs !== null &&
      nowMs > upcomingEndMs
  )
  const recentCompleted = patientApts.filter((a) => a.status === 'COMPLETED').slice(0, 3)
  const patientNotifs = notifications.slice(0, 4)

  const patientName = language === 'bn' ? currentPatient.nameBn : currentPatient.name

  return (
    <div>
      {/* Welcome & Patient Health Summary Banner */}
      <div
        className="dashboard-card"
        style={{
          background: 'var(--gradient-card)',
          borderColor: 'var(--color-primary-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
            <span className="role-badge-pill role-badge-patient">
              {language === 'bn' ? 'রোগী পোর্টাল' : 'Patient Portal'}
            </span>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              {formatDisplayId(currentPatient.customId, currentPatient.id, 'Patient')}
            </span>
          </div>
          <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--color-text-title)', margin: '2px 0 0' }}>
            {t.dashboard.welcomeBack}, {patientName}
          </h2>
        </div>

        {/* Health Profile Pill Tags */}
        <div
          style={{
            display: 'flex',
            gap: '12px',
            flexWrap: 'wrap',
            background: 'var(--color-bg-card)',
            padding: '10px 14px',
            borderRadius: '12px',
            border: '1px solid var(--color-border)',
          }}
        >
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
              {language === 'bn' ? 'রক্তের গ্রুপ' : 'Blood Group'}
            </div>
            <strong style={{ fontSize: '1rem', color: 'var(--color-rose)' }}>{currentPatient.bloodGroup}</strong>
          </div>
          <div style={{ width: '1px', backgroundColor: 'var(--color-border)' }} />
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
              {language === 'bn' ? 'বয়স' : 'Age'}
            </div>
            <strong style={{ fontSize: '1rem', color: 'var(--color-text-title)' }}>
              {currentPatient.age > 0
                ? `${currentPatient.age} ${language === 'bn' ? 'বছর' : 'yrs'}`
                : '—'}
            </strong>
          </div>
          <div style={{ width: '1px', backgroundColor: 'var(--color-border)' }} />
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
              {language === 'bn' ? 'অ্যালার্জি' : 'Allergies'}
            </div>
            <strong style={{ fontSize: '0.85rem', color: 'var(--color-text-title)' }}>
              {(currentPatient.allergies ?? []).length > 0
                ? (currentPatient.allergies ?? []).join(', ')
                : 'None'}
            </strong>
          </div>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
          gap: '0.85rem',
          marginBottom: '1.25rem',
        }}
      >
        <Link
          to="/patient/find-doctors"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'চিকিৎসক' : 'Specialists'}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              {language === 'bn' ? 'ডাক্তার খুঁজুন' : 'Book a Doctor'}
            </div>
          </div>
          <div className="stat-card-icon-wrap icon-blue">
            <SearchIcon size={20} />
          </div>
        </Link>

        <Link
          to="/patient/ai-assistant"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'এআই ট্রিয়াজ' : 'AI Triage'}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              CuraAI Assistant
            </div>
          </div>
          <div className="stat-card-icon-wrap icon-teal">
            <BotIcon size={20} />
          </div>
        </Link>

        <Link
          to="/patient/appointments"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'অ্যাপয়েন্টমেন্ট' : 'My Schedule'}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              {patientApts.length} {language === 'bn' ? 'টি সেশন' : 'Visits'}
            </div>
          </div>
          <div className="stat-card-icon-wrap icon-green">
            <CalendarIcon size={20} />
          </div>
        </Link>

        <Link
          to="/patient/medical-records"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'স্বাস্থ্য রেকর্ড' : 'Health Vault'}</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              {medicalRecords.length} {language === 'bn' ? 'টি নথি' : 'Records'}
            </div>
          </div>
          <div className="stat-card-icon-wrap icon-amber">
            <FileTextIcon size={20} />
          </div>
        </Link>
      </div>

      {/* 30-Minute Pending Payment Holds (First-time & Reschedule Charges) */}
      {(pendingHoldItems.length > 0 || paymentActionError) && (
        <div
          className="dashboard-card"
          style={{
            marginBottom: '1.5rem',
            borderColor: 'rgba(226, 19, 110, 0.28)',
            background: 'var(--color-bg-card)',
          }}
        >
          <div className="dashboard-card-header" style={{ marginBottom: '0.85rem' }}>
            <h3 className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ClockIcon size={19} style={{ color: '#e2136e' }} />
              <span>
                {language === 'bn'
                  ? 'অপেক্ষমাণ পেমেন্ট (৩০ মিনিট সংরক্ষিত)'
                  : 'Pending Payment Holds (30-Min Window)'}
              </span>
            </h3>
            <Link
              to="/patient/appointments"
              style={{ fontSize: '0.8rem', color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 600 }}
            >
              {language === 'bn' ? 'সব দেখুন →' : 'Open My Appointments →'}
            </Link>
          </div>

          {paymentActionError && (
            <div
              role="alert"
              style={{
                padding: '9px 12px',
                borderRadius: '8px',
                backgroundColor: '#fee2e2',
                border: '1px solid #fca5a5',
                color: '#991b1b',
                fontSize: '0.82rem',
                marginBottom: '10px',
              }}
            >
              {paymentActionError}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {pendingHoldItems.map(({ apt, due }) => (
              <div
                key={apt.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.94rem', color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? apt.doctorNameBn : apt.doctorName}
                    </strong>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        backgroundColor: '#fce7f3',
                        color: '#be185d',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {due.remainingMs !== null
                        ? `${formatHoldCountdown(due.remainingMs)} left`
                        : '30m hold'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '3px' }}>
                    {apt.date} at {apt.time} •{' '}
                    {due.purpose === 'RESCHEDULING_FEE'
                      ? `৳${due.totalDue} Rescheduling`
                      : `৳${due.totalDue} Consultation`}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-bkash btn-sm"
                  disabled={payingAptId === apt.id}
                  onClick={() => void handlePayWithBkash(apt)}
                >
                  <BkashBirdMark size={14} tone="white" />
                  <span>
                    {payingAptId === apt.id
                      ? 'Opening bKash...'
                      : due.purpose === 'RESCHEDULING_FEE'
                      ? `Pay ৳${due.totalDue} Resched`
                      : `Pay ৳${due.totalDue} with bKash`}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Grid: Upcoming Card & Notifications */}
      <div className="dash-two-col-grid">
        {/* Next Upcoming Appointment Card */}
        <div className="dashboard-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="dashboard-card-header">
              <h3 className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ClockIcon size={20} className="text-teal" />
                <span>{language === 'bn' ? 'পরবর্তী আসন্ন অ্যাপয়েন্টমেন্ট' : 'Upcoming Consultation'}</span>
              </h3>
              {upcomingApt && <StatusBadge status={upcomingApt.status} />}
            </div>

            {upcomingApt ? (
              <div
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                  <div>
                    <h4 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? upcomingApt.doctorNameBn : upcomingApt.doctorName}
                    </h4>
                    <span style={{ fontSize: '0.85rem', color: 'var(--color-primary)', fontWeight: 600 }}>
                      {language === 'bn' ? upcomingApt.doctorSpecialtyBn : upcomingApt.doctorSpecialty}
                    </span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ fontSize: '1.15rem', color: 'var(--color-text-title)' }}>
                      ৳{upcomingApt.consultationFee}
                    </strong>
                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                      {upcomingApt.paymentStatus}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    padding: '8px 12px',
                    backgroundColor: 'var(--color-bg-card)',
                    borderRadius: '8px',
                    border: '1px solid var(--color-border)',
                    margin: '12px 0',
                    fontSize: '0.88rem',
                  }}
                >
                  <CalendarIcon size={17} className="text-teal" />
                  <span>
                    <strong>{upcomingApt.date}</strong> · <strong>{upcomingApt.time}</strong> ({upcomingApt.durationMinutes}m)
                  </span>
                </div>

                {upcomingApt.reasonForVisit && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--color-text-body)', margin: '6px 0 12px' }}>
                    {upcomingApt.reasonForVisit}
                  </p>
                )}

                {/* Call & Payment actions */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {upcomingDue && upcomingDue.totalDue > 0 ? (
                    <button
                      type="button"
                      className="btn btn-bkash btn-sm"
                      disabled={payingAptId === upcomingApt.id}
                      onClick={() => void handlePayWithBkash(upcomingApt)}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      <BkashBirdMark size={14} tone="white" />
                      <span>
                        {payingAptId === upcomingApt.id
                          ? 'Opening bKash...'
                          : `Pay ৳${upcomingDue.totalDue} with bKash`}
                      </span>
                    </button>
                  ) : isOverviewJoinEligible ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        if (enterConsultationCall) {
                          const res = await enterConsultationCall(upcomingApt.id, 'patient')
                          if (!res.success) {
                            const allowEarlyJoin =
                              upcomingApt.status === 'IN_PROGRESS' &&
                              /not arrived yet/i.test(res.error || '')
                            if (!allowEarlyJoin) {
                              setPaymentActionError(res.error || 'Unable to join video consultation.')
                              return
                            }
                          }
                        }
                        setActiveCallingApt(upcomingApt)
                      }}
                      style={{ flex: 1, justifyContent: 'center' }}
                    >
                      <VideoIcon size={15} />
                      <span>
                        {upcomingApt.status === 'IN_PROGRESS'
                          ? language === 'bn'
                            ? 'ডাক্তার লাইভ • কলে যুক্ত হোন'
                            : 'Doctor Live • Join Video Call'
                          : language === 'bn'
                          ? 'ভিডিও কলে যুক্ত হোন'
                          : 'Join Video Call'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="btn btn-secondary btn-sm"
                      style={{ flex: 1, justifyContent: 'center', gap: '6px', fontSize: '0.85rem' }}
                    >
                      <VideoIcon size={16} />
                      <span>
                        {upcomingApt.callClosed
                          ? language === 'bn'
                            ? 'কল শেষ হয়েছে'
                            : 'Call Ended'
                          : overviewWindowPassedWithoutDoctor
                          ? language === 'bn'
                            ? 'ডাক্তার যোগ দেননি'
                            : 'Doctor Not Joined'
                          : language === 'bn'
                          ? `শুরু ${upcomingApt.time}`
                          : `Starts at ${upcomingApt.time}`}
                      </span>
                    </button>
                  )}
                  <Link
                    to="/patient/appointments"
                    className="btn btn-secondary btn-sm"
                  >
                    {language === 'bn' ? 'ব্যবস্থাপনা' : 'Manage'}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="empty-state-box" style={{ padding: '1.5rem 1rem' }}>
                <ClockIcon size={32} className="empty-state-icon" />
                <p style={{ fontWeight: 600, color: 'var(--color-text-title)', marginBottom: '0.85rem' }}>
                  {language === 'bn' ? 'কোনো আসন্ন অ্যাপয়েন্টমেন্ট নেই' : 'No upcoming appointments'}
                </p>
                <Link to="/patient/find-doctors" className="btn btn-primary btn-sm">
                  <span>{language === 'bn' ? 'ডাক্তার খুঁজুন' : 'Find a Doctor'}</span>
                  <ArrowRightIcon size={15} />
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Notifications & Recent Activity Preview */}
        <div className="dashboard-card">
          <div className="dashboard-card-header">
            <h3 className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BellIcon size={20} className="text-teal" />
              <span>{t.dashboard.notifications}</span>
            </h3>
            <Link
              to="/patient/notifications"
              style={{ fontSize: '0.82rem', color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 600 }}
            >
              {language === 'bn' ? 'সবগুলো দেখুন →' : 'View all →'}
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {patientNotifs.map((notif) => (
              <div
                key={notif.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: notif.read ? 'var(--color-bg-card-alt)' : 'var(--color-primary-light)',
                  border: '1px solid var(--color-border)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                }}
              >
                <div style={{ marginTop: '2px', color: notif.read ? 'var(--color-text-muted)' : 'var(--color-primary)' }}>
                  <ShieldCheckIcon size={18} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--color-text-title)' }}>
                      {language === 'bn' ? notif.titleBn : notif.title}
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>{notif.timestamp}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-text-body)', margin: '2px 0 0' }}>
                    {language === 'bn' ? notif.messageBn : notif.message}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Completed Consultations & Medical Vault Table */}
      <div className="dashboard-card">
        <div className="dashboard-card-header">
          <h3 className="dashboard-card-title">
            {language === 'bn' ? 'সাম্প্রতিক সম্পন্ন পরামর্শ ও প্রেসক্রিপশন' : 'Recent Completed Consultations'}
          </h3>
          <Link
            to="/patient/appointments"
            style={{ fontSize: '0.82rem', color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 600 }}
          >
            {language === 'bn' ? 'সকল সেশন দেখুন →' : 'All consultation history →'}
          </Link>
        </div>

        {recentCompleted.length > 0 ? (
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{language === 'bn' ? 'রেফারেন্স আইডি' : 'Appointment ID'}</th>
                  <th>{language === 'bn' ? 'চিকিৎসক' : 'Doctor'}</th>
                  <th>{language === 'bn' ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                  <th>{language === 'bn' ? 'ফি' : 'Fee'}</th>
                  <th>{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th>{language === 'bn' ? 'প্রেসক্রিপশন' : 'E-Prescription'}</th>
                  <th>{language === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {recentCompleted.map((apt) => (
                  <tr key={apt.id}>
                    <td>
                      <span style={{ fontWeight: 600 }}>
                        {formatDisplayId(apt.customId, apt.id, 'Appointment')}
                      </span>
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
                      {apt.date} • {apt.time}
                    </td>
                    <td>৳{apt.consultationFee}</td>
                    <td>
                      <StatusBadge status={apt.status} />
                    </td>
                    <td>
                      {apt.prescription ? (
                        <span style={{ color: 'var(--color-secondary)', fontWeight: 600, fontSize: '0.82rem' }}>
                          ✓ {apt.prescription.diagnosis}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>Uploaded</span>
                      )}
                    </td>
                    <td>
                      <Link
                        to="/patient/medical-records"
                        className="btn btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                      >
                        {language === 'bn' ? 'প্রেসক্রিপশন দেখুন' : 'View Record'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state-box" style={{ padding: '2rem' }}>
            <p>{language === 'bn' ? 'কোনো পূর্ববর্তী পরামর্শের ইতিহাস নেই।' : 'No completed past consultations yet.'}</p>
          </div>
        )}
      </div>

      {activeCallingApt && (
        <ConsultationVideoRoom
          variant="modal"
          meetingRoomId={activeCallingApt.meetingRoomId}
          appointmentRef={formatDisplayId(activeCallingApt.customId, activeCallingApt.id, 'Appointment')}
          localUserId={currentPatient.id}
          localName={currentPatient.name}
          localRole="patient"
          remoteDisplayName={activeCallingApt.doctorName}
          remoteSubtitle={activeCallingApt.doctorSpecialty}
          showChatDrawer={true}
          doctorPresent={Boolean(activeCallingApt.doctorInCall)}
          patientPresent={Boolean(activeCallingApt.patientInCall)}
          callStartedAt={activeCallingApt.callStartedAt}
          onCaptureScreenshot={
            uploadCallScreenshot
              ? async (payload) => {
                  await uploadCallScreenshot({
                    appointmentId: activeCallingApt.id,
                    meetingRoomId: activeCallingApt.meetingRoomId,
                    appointmentCustomId: activeCallingApt.customId,
                    doctorName: activeCallingApt.doctorName,
                    patientName: currentPatient.name,
                    capturedByRole: 'patient',
                    doctorPresent: payload.doctorPresent,
                    patientPresent: payload.patientPresent,
                    elapsedSeconds: payload.elapsedSeconds,
                    captureSource: payload.captureSource,
                    blob: payload.blob,
                  })
                }
              : undefined
          }
          onHeartbeatCall={
            heartbeatConsultationCall
              ? () => void heartbeatConsultationCall(activeCallingApt.id, 'patient')
              : undefined
          }
          onUnexpectedLeave={() => {
            void leaveConsultationCall?.(activeCallingApt.id, 'patient')
          }}
          onLeaveCall={() => {
            const closingId = activeCallingApt.id
            setActiveCallingApt(null)
            void leaveConsultationCall?.(closingId, 'patient')
          }}
        />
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

