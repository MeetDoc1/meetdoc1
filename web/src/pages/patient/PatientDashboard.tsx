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
  InfoIcon,
} from '../../components/Icons'
import { StatusBadge } from '../../components/common/StatusBadge'
import { BkashBirdMark } from '../../components/common/BkashLogo'
import { BkashPopupCheckoutModal } from '../../components/common/BkashPopupCheckoutModal'
import { ConsultationVideoRoom } from '../../components/common/ConsultationVideoRoom'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { openBkashCheckoutWindow } from '../../lib/paymentGateway'
import { useBkashPopupCheckout } from '../../hooks/useBkashPopupCheckout'
import {
  formatHoldCountdown,
  getAppointmentPaymentDue,
  isAppointmentVisibleToPatient,
} from '../../utils/paymentHold'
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
  } = useApp()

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
    return appointments.filter(
      (a) =>
        a.patientId === currentPatient.id &&
        isAppointmentVisibleToPatient(a, transactions, nowMs)
    )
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
  const isOverviewJoinEligible = (() => {
    if (!upcomingApt || upcomingApt.paymentStatus === 'PENDING') return false
    if (upcomingApt.status === 'IN_PROGRESS') return true
    const aptTime = new Date(`${upcomingApt.date}T${upcomingApt.time}:00+06:00`)
    if (Number.isNaN(aptTime.getTime())) return false
    const diffMinutes = (nowMs - aptTime.getTime()) / (1000 * 60)
    return diffMinutes >= -10 && diffMinutes <= 30
  })()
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span className="role-badge-pill role-badge-patient">
              {language === 'bn' ? 'রোগী পোর্টাল' : 'Patient Portal'}
            </span>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              ID: {currentPatient.customId || currentPatient.id}
            </span>
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-text-title)', margin: '4px 0' }}>
            {t.dashboard.welcomeBack}, {patientName}!
          </h2>
          <p style={{ color: 'var(--color-text-body)', margin: '4px 0 0', fontSize: '0.92rem' }}>
            {language === 'bn'
              ? 'আপনার ভার্চুয়াল স্বাস্থ্যসেবা কেন্দ্র। বিশেষজ্ঞ চিকিৎসকের পরামর্শ নিন এবং প্রেসক্রিপশন সংরক্ষণ করুন।'
              : 'Your personalized telehealth hub. Consult verified specialists, track appointments, and access digital prescriptions.'}
          </p>
        </div>

        {/* Health Profile Pill Tags */}
        <div
          style={{
            display: 'flex',
            gap: '12px',
            flexWrap: 'wrap',
            background: 'var(--color-bg-card)',
            padding: '12px 16px',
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
              {currentPatient.age} {language === 'bn' ? 'বছর' : 'yrs'}
            </strong>
          </div>
          <div style={{ width: '1px', backgroundColor: 'var(--color-border)' }} />
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
              {language === 'bn' ? 'অ্যালার্জি' : 'Allergies'}
            </div>
            <strong style={{ fontSize: '0.85rem', color: 'var(--color-text-title)' }}>
              {currentPatient.allergies[0] || 'None'}
            </strong>
          </div>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        <Link
          to="/patient/find-doctors"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'চিকিৎসক অনুসন্ধান' : 'Find Specialists'}</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              {language === 'bn' ? 'ডাক্তার খুঁজুন' : 'Book a Doctor'}
            </div>
            <div className="stat-card-sub">{language === 'bn' ? '১,২০০+ প্রত্যয়িত চিকিৎসক' : 'Browse 30+ medical specialties'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-blue">
            <SearchIcon size={22} />
          </div>
        </Link>

        <Link
          to="/patient/ai-assistant"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'এআই ট্রিয়াজ' : 'Symptom Triage'}</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              CuraAI Assistant
            </div>
            <div className="stat-card-sub">{language === 'bn' ? 'তাৎক্ষণিক লক্ষণ পর্যালোচনা' : 'Evaluate symptoms in 60s'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-teal">
            <BotIcon size={22} />
          </div>
        </Link>

        <Link
          to="/patient/appointments"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'অ্যাপয়েন্টমেন্ট' : 'My Schedule'}</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              {patientApts.length} {language === 'bn' ? 'টি সেশন' : 'Total Visits'}
            </div>
            <div className="stat-card-sub">{language === 'bn' ? 'রিস্কেডিউল ও বাতিল নিয়ন্ত্রণ' : 'Manage & join video calls'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-green">
            <CalendarIcon size={22} />
          </div>
        </Link>

        <Link
          to="/patient/medical-records"
          className="stat-card"
          style={{ textDecoration: 'none', cursor: 'pointer' }}
        >
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'স্বাস্থ্য রেকর্ড' : 'Health Vault'}</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
              {medicalRecords.length} {language === 'bn' ? 'টি নথি' : 'Records'}
            </div>
            <div className="stat-card-sub">{language === 'bn' ? 'ডিজিটাল প্রেসক্রিপশন ও রিপোর্ট' : 'E-Prescriptions & lab reports'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-amber">
            <FileTextIcon size={22} />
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
                <div style={{ minWidth: '200px' }}>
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
                      ? `৳${due.totalDue} Rescheduling Charge Due`
                      : `৳${due.totalDue} Consultation Payment Due`}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-bkash"
                  disabled={payingAptId === apt.id}
                  onClick={() => void handlePayWithBkash(apt)}
                  style={{ padding: '7px 14px', fontSize: '0.8rem', gap: '6px' }}
                >
                  <BkashBirdMark size={15} tone="white" />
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
                  <CalendarIcon size={18} className="text-teal" />
                  <span>
                    <strong>{upcomingApt.date}</strong> at <strong>{upcomingApt.time}</strong> ({upcomingApt.durationMinutes} min duration)
                  </span>
                </div>

                <p style={{ fontSize: '0.82rem', color: 'var(--color-text-body)', margin: '6px 0 14px' }}>
                  <strong>{language === 'bn' ? 'পরামর্শের বিষয়:' : 'Reason for visit:'}</strong> {upcomingApt.reasonForVisit}
                </p>

                {/* Call & Payment actions */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {upcomingDue && upcomingDue.totalDue > 0 ? (
                    <button
                      type="button"
                      className="btn btn-bkash"
                      disabled={payingAptId === upcomingApt.id}
                      onClick={() => void handlePayWithBkash(upcomingApt)}
                      style={{ flex: 1, justifyContent: 'center', gap: '6px', fontSize: '0.85rem' }}
                    >
                      <BkashBirdMark size={15} tone="white" />
                      <span>
                        {payingAptId === upcomingApt.id
                          ? 'Opening bKash...'
                          : `Pay ৳${upcomingDue.totalDue} with bKash`}
                      </span>
                    </button>
                  ) : isOverviewJoinEligible ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setActiveCallingApt(upcomingApt)}
                      style={{ flex: 1, justifyContent: 'center', gap: '6px', fontSize: '0.85rem' }}
                    >
                      <VideoIcon size={16} />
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
                    <Link
                      to="/patient/appointments"
                      className="btn btn-primary"
                      style={{ flex: 1, justifyContent: 'center', gap: '6px', fontSize: '0.85rem' }}
                    >
                      <VideoIcon size={16} />
                      <span>{language === 'bn' ? 'ভিডিও কলে যুক্ত হোন' : 'Join Video Call'}</span>
                    </Link>
                  )}
                  <Link
                    to="/patient/appointments"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.85rem' }}
                  >
                    {language === 'bn' ? 'ব্যবস্থাপনা' : 'Manage'}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="empty-state-box" style={{ padding: '2rem 1rem' }}>
                <ClockIcon size={36} className="empty-state-icon" />
                <p style={{ fontWeight: 600, color: 'var(--color-text-title)' }}>
                  {language === 'bn' ? 'কোনো আসন্ন অ্যাপয়েন্টমেন্ট নেই' : 'No upcoming appointments scheduled'}
                </p>
                <p style={{ fontSize: '0.85rem', marginBottom: '1rem' }}>
                  {language === 'bn' ? 'বিশেষজ্ঞ চিকিৎসকের পরামর্শ নিতে এখনই স্লট বুক করুন।' : 'Need medical guidance? Book a slot with top verified clinicians.'}
                </p>
                <Link to="/patient/find-doctors" className="btn btn-primary">
                  <span>{language === 'bn' ? 'ডাক্তার ডিরেক্টরি দেখুন' : 'Browse Specialist Directory'}</span>
                  <ArrowRightIcon size={16} />
                </Link>
              </div>
            )}
          </div>

          {/* Booking guidance banner */}
          <div
            style={{
              marginTop: '1.25rem',
              padding: '10px 14px',
              backgroundColor: 'var(--color-sky-light)',
              borderRadius: '8px',
              border: '1px solid var(--color-primary-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '0.82rem',
              color: 'var(--color-text-body)',
            }}
          >
            <InfoIcon size={18} className="text-teal" />
            <span>
              {language === 'bn'
                ? 'ভিডিও কল শিডিউল শুরুর সময়ে সক্রিয় হয় এবং পরবর্তী ১০ মিনিট পর্যন্ত সংযোগের সুযোগ থাকে।'
                : 'Video link activates at scheduled start time and remains joinable for 10 minutes.'}
            </span>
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
                      <span style={{ fontWeight: 600 }}>{apt.id}</span>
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
          appointmentRef={activeCallingApt.customId || activeCallingApt.id}
          localUserId={currentPatient.id}
          localName={currentPatient.name}
          localRole="patient"
          remoteDisplayName={activeCallingApt.doctorName}
          remoteSubtitle={activeCallingApt.doctorSpecialty}
          showChatDrawer={true}
          onLeaveCall={() => setActiveCallingApt(null)}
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

