import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CalendarIcon,
  ClockIcon,
  VideoIcon,
  DollarSignIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  FileTextIcon,
} from '../../components/Icons'
import { PatientPastRecordsModal } from '../../components/doctor/PatientPastRecordsModal'
import { DoctorAvailabilityToggle } from '../../components/doctor/DoctorAvailabilityToggle'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import type { Appointment } from '../../types/models'
import { formatDisplayId } from '../../utils/displayId'
import {
  canDoctorConsultNow,
  getAppointmentStartMs,
  startDoctorConsultationSession,
  withEffectiveAppointmentStatus,
} from '../../utils/callEligibility'

const TEN_MINUTES_MS = 10 * 60 * 1000
const FIVE_MINUTES_MS = 5 * 60 * 1000

function getNextVisitCountdown(msUntilStart: number, isBn: boolean): {
  label: string
  isSoon: boolean
  isWithinFiveMin: boolean
} {
  if (msUntilStart <= 0) {
    return {
      label: isBn ? 'এখনই শুরু হচ্ছে' : 'Starting Soon',
      isSoon: true,
      isWithinFiveMin: true,
    }
  }

  const totalSeconds = Math.ceil(msUntilStart / 1000)
  const days = Math.floor(totalSeconds / 86_400)
  const hours = Math.floor((totalSeconds % 86_400) / 3_600)
  const minutes = Math.floor((totalSeconds % 3_600) / 60)
  const seconds = totalSeconds % 60
  const secStr = String(seconds).padStart(2, '0')
  const isSoon = msUntilStart < TEN_MINUTES_MS
  const isWithinFiveMin = msUntilStart <= FIVE_MINUTES_MS

  if (isSoon) {
    const timePart = minutes > 0 ? `${minutes}m ${secStr}s` : `${seconds}s`
    return {
      label: isBn ? `শীঘ্রই শুরু · ${timePart}` : `Starting Soon · ${timePart}`,
      isSoon: true,
      isWithinFiveMin,
    }
  }

  if (days > 0) {
    return {
      label: isBn ? `${days} দিন ${hours} ঘণ্টা বাকি` : `Starts in ${days}d ${hours}h`,
      isSoon: false,
      isWithinFiveMin: false,
    }
  }

  if (hours > 0) {
    return {
      label: isBn
        ? `${hours} ঘণ্টা ${minutes} মি. বাকি`
        : `Starts in ${hours}h ${minutes}m ${secStr}s`,
      isSoon: false,
      isWithinFiveMin: false,
    }
  }

  return {
    label: isBn
      ? `${minutes} মি. ${secStr} সে. বাকি`
      : `Starts in ${minutes}m ${secStr}s`,
    isSoon: false,
    isWithinFiveMin: false,
  }
}

export const DoctorDashboard = () => {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const {
    currentDoctor,
    appointments,
    transactions,
    blackoutDates,
    schedule,
    patients = [],
    medicalRecords = [],
    dataLoading,
    updateAppointmentStatus,
    enterConsultationCall,
    getMedicalRecordDownloadUrl,
    syncPatientsFromSupabase,
  } = useApp()

  useEffect(() => {
    void syncPatientsFromSupabase?.()
  }, [syncPatientsFromSupabase])
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const [startingAptId, setStartingAptId] = useState<string | null>(null)
  const [consultError, setConsultError] = useState<string | null>(null)
  const [recordsModalTarget, setRecordsModalTarget] = useState<{
    patientId: string
    patientName: string
  } | null>(null)

  if (dataLoading && !currentDoctor) {
    return (
      <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>
        Loading doctor clinical workspace from Supabase...
      </div>
    )
  }

  if (!currentDoctor) {
    return (
      <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>
        No doctor record found for this authenticated user.
      </div>
    )
  }

  // Doctor's appointments (with client-side past-due status consistency)
  const docApts = appointments
    .filter((a) => a.doctorId === currentDoctor.id)
    .map((a) => withEffectiveAppointmentStatus(a, nowMs))
  const upcomingApts = docApts.filter(
    (a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED' || a.status === 'IN_PROGRESS'
  )
  const nextApt = upcomingApts[0]
  const nextAptStartMs = nextApt ? getAppointmentStartMs(nextApt) : null
  const msUntilNextApt = nextAptStartMs !== null ? nextAptStartMs - nowMs : null
  const nextAptCountdown =
    nextApt &&
    !nextApt.callClosed &&
    nextApt.status !== 'IN_PROGRESS' &&
    msUntilNextApt !== null
      ? getNextVisitCountdown(msUntilNextApt, language === 'bn')
      : null
  const highlightConsultNow = Boolean(nextAptCountdown?.isWithinFiveMin)
  const completedApts = docApts.filter((a) => a.status === 'COMPLETED')
  const cancelledApts = docApts.filter((a) => a.status === 'CANCELLED')
  const noShowApts = docApts.filter((a) => a.status === 'NO_SHOW')
  const docBlackouts = blackoutDates.filter((b) => b.doctorId === currentDoctor.id)
  const activeDaysCount = schedule.filter((s) => s.isAvailable && s.intervals.length > 0).length

  // Settled earnings from Supabase payments_and_refunds
  const docEarnings = transactions
    .filter((t) => t.doctorId === currentDoctor.id && t.status === 'PAID')
    .reduce((sum, t) => sum + t.doctorShare, 0)

  const doctorName = language === 'bn' ? currentDoctor.nameBn : currentDoctor.name
  const doctorSpecialty = language === 'bn' ? currentDoctor.specialtyBn : currentDoctor.specialty

  const handleConsultNow = async (apt: Appointment, immediate = true) => {
    setConsultError(null)
    setStartingAptId(apt.id)
    try {
      const res = await startDoctorConsultationSession({
        apt,
        nowMs,
        immediate,
        enterConsultationCall,
        updateAppointmentStatus,
      })
      if (!res.success) {
        setConsultError(res.error || 'Unable to start consultation.')
        return
      }
      const query = immediate ? '&autostart=1&immediate=1' : '&autostart=1'
      navigate(`/doctor/consultations?appointmentId=${apt.id}${query}`)
    } finally {
      setStartingAptId(null)
    }
  }

  return (
    <div>
      {consultError && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            marginBottom: '1rem',
            borderRadius: '10px',
            backgroundColor: '#fee2e2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            fontSize: '0.85rem',
          }}
        >
          {consultError}
        </div>
      )}
      {/* Welcome Banner */}
      <div
        className="dashboard-card"
        style={{
          background: 'var(--gradient-card)',
          borderColor: 'var(--color-teal)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <span className="role-badge-pill role-badge-doctor">
              {language === 'bn' ? 'চিকিৎসক পোর্টাল' : 'Physician Clinical Portal'}
            </span>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              BMDC Reg: {currentDoctor.bmdcRegNumber || 'A-45892'}
            </span>
          </div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-text-title)', margin: '4px 0' }}>
            {language === 'bn' ? `স্বাগতম, ${doctorName}` : `Welcome back, ${doctorName}`}
          </h2>
          <p style={{ color: 'var(--color-text-body)', margin: '4px 0 0', fontSize: '0.92rem' }}>
            {doctorSpecialty} • {currentDoctor.affiliation}
          </p>
        </div>

        {/* Quick Schedule Status */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <DoctorAvailabilityToggle
            doctorId={currentDoctor.id}
            initialAvailable={currentDoctor.isOnline !== false}
            language={language}
          />
          <Link to="/doctor/schedule" className="btn btn-secondary btn-sm">
            <CalendarIcon size={15} />
            <span>{language === 'bn' ? 'শিডিউল' : 'Availability'}</span>
          </Link>
          {nextApt ? (() => {
            const canConsult = canDoctorConsultNow(nextApt)
            return (
              <button
                type="button"
                className={`btn ${canConsult ? 'btn-primary' : 'btn-secondary'} btn-sm${highlightConsultNow && canConsult ? ' consult-now-pulse' : ''}`}
                disabled={!canConsult || startingAptId === nextApt.id}
                onClick={() => void handleConsultNow(nextApt, true)}
                title={
                  nextApt.callClosed
                    ? 'Call ended after both participants exited'
                    : 'Start consultation immediately regardless of scheduled slot time'
                }
              >
                <VideoIcon size={15} />
                <span>
                  {startingAptId === nextApt.id
                    ? 'Starting...'
                    : nextApt.callClosed
                      ? 'Call Ended'
                      : nextApt.status === 'IN_PROGRESS'
                        ? language === 'bn'
                          ? 'সরাসরি কলে ফিরুন'
                          : 'Resume Call'
                        : language === 'bn'
                          ? 'এখনই কনসাল্ট'
                          : 'Consult Now'}
                </span>
              </button>
            )
          })() : (
            <Link to="/doctor/consultations" className="btn btn-primary btn-sm">
              <VideoIcon size={15} />
              <span>{language === 'bn' ? 'কনসালটেশন রুম' : 'Consultation Room'}</span>
            </Link>
          )}
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="stat-cards-grid">
        <div className="stat-card">
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'আসন্ন সাক্ষাতকার' : 'Upcoming Visits'}</div>
            <div className="stat-card-value">{upcomingApts.length}</div>
            <div className="stat-card-sub">{language === 'bn' ? 'পরবর্তী ৭ দিনে নির্ধারিত' : 'Scheduled this week'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-blue">
            <CalendarIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'সম্পন্ন কনসালটেশন' : 'Completed'}</div>
            <div className="stat-card-value">{completedApts.length}</div>
            <div className="stat-card-sub">{language === 'bn' ? 'ডিজিটাল প্রেসক্রিপশন সহ' : 'With clinical notes'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-teal">
            <CheckCircleIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'মোট উপার্জন (অংশ)' : 'Gross Earnings'}</div>
            <div className="stat-card-value" style={{ color: 'var(--color-secondary)' }}>
              ৳{docEarnings.toLocaleString()}
            </div>
            <div className="stat-card-sub">{language === 'bn' ? '৭৫% চিকিৎসকের অংশ' : '75% provider share'}</div>
          </div>
          <div className="stat-card-icon-wrap icon-green">
            <DollarSignIcon size={22} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-card-label">{language === 'bn' ? 'বাতিল ও নো-শো' : 'Cancellations'}</div>
            <div className="stat-card-value">{cancelledApts.length + noShowApts.length}</div>
            <div className="stat-card-sub">
              {cancelledApts.length} cancelled • {noShowApts.length} no-show
            </div>
          </div>
          <div className="stat-card-icon-wrap icon-rose">
            <AlertCircleIcon size={22} />
          </div>
        </div>
      </div>

      {/* Two Column Layout: Next Appointment Card & Today's Schedule Overview */}
      <div className="dash-two-col-grid">
        {/* Next Patient Card */}
        <div className="dashboard-card">
          <div className="dashboard-card-header">
            <h3 className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ClockIcon size={20} className="text-teal" />
              <span>{language === 'bn' ? 'পরবর্তী রোগী' : 'Next Scheduled Patient'}</span>
            </h3>
            {nextApt && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <StatusBadge status={nextApt.status} />
                {nextAptCountdown && (
                  <span
                    data-testid="next-visit-countdown"
                    className={`doctor-countdown-pill${nextAptCountdown.isSoon ? ' is-soon' : ''}`}
                  >
                    <ClockIcon size={12} />
                    <span>{nextAptCountdown.label}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {nextApt ? (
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
                  <h4 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
                    {language === 'bn' ? nextApt.patientNameBn : nextApt.patientName}
                  </h4>
                  <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                    Patient Phone: {nextApt.patientPhone}
                  </span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong style={{ fontSize: '1.15rem', color: 'var(--color-primary)' }}>
                    ৳{nextApt.doctorShare}
                  </strong>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                    Net Provider Share
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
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
                  <strong>{nextApt.date}</strong> at <strong>{nextApt.time}</strong> ({nextApt.durationMinutes} min HD Video)
                </span>
              </div>

              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-body)', margin: '6px 0 14px' }}>
                <strong>Chief Complaint:</strong> {nextApt.reasonForVisit}
              </p>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-primary btn-sm${highlightConsultNow ? ' consult-now-pulse' : ''}`}
                  disabled={Boolean(nextApt.callClosed) || startingAptId === nextApt.id}
                  onClick={() => void handleConsultNow(nextApt, true)}
                  style={{ flex: 1, justifyContent: 'center' }}
                  title={
                    nextApt.callClosed
                      ? 'Video consultation ended after both participants exited'
                      : 'Start video consultation immediately without waiting for scheduled time'
                  }
                >
                  <VideoIcon size={15} />
                  <span>
                    {startingAptId === nextApt.id
                      ? 'Starting...'
                      : nextApt.callClosed
                        ? 'Call Ended'
                        : nextApt.status === 'IN_PROGRESS'
                          ? language === 'bn'
                            ? 'সরাসরি কলে ফিরুন'
                            : 'Resume Live Call'
                          : language === 'bn'
                            ? 'এখনই কনসাল্ট করুন'
                            : 'Consult Now'}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setRecordsModalTarget({
                      patientId: nextApt.patientId,
                      patientName: language === 'bn' ? nextApt.patientNameBn : nextApt.patientName,
                    })
                  }
                >
                  <FileTextIcon size={14} />
                  <span>
                    {language === 'bn' ? 'পূর্বের রেকর্ড' : 'Past Records'} (
                    {medicalRecords.filter((r) => r.patientId === nextApt.patientId).length})
                  </span>
                </button>
                <Link to="/doctor/appointments" className="btn btn-secondary btn-sm">
                  {language === 'bn' ? 'বিলম্ব করুন' : 'Push Schedule'}
                </Link>
              </div>
            </div>
          ) : (
            <div className="empty-state-box" style={{ padding: '2rem' }}>
              <p>{language === 'bn' ? 'কোনো আসন্ন রোগী শিডিউল করা নেই।' : 'No pending consultations for today.'}</p>
            </div>
          )}
        </div>

        {/* Schedule & Availability Summary */}
        <div className="dashboard-card">
          <div className="dashboard-card-header">
            <h3 className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CalendarIcon size={20} className="text-teal" />
              <span>{language === 'bn' ? 'সাপ্তাহিক রুটিন প্রাপ্যতা' : 'Weekly Availability Overview'}</span>
            </h3>
            <Link
              to="/doctor/schedule"
              style={{ fontSize: '0.82rem', color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 600 }}
            >
              {language === 'bn' ? 'সম্পূর্ণ শিডিউল এডিটর →' : 'Edit Schedule →'}
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                backgroundColor: 'var(--color-bg-card-alt)',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}
            >
              <span>Active Practice Days</span>
              <strong>{activeDaysCount} day(s) / week (20m slots)</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                backgroundColor: '#fff7ed',
                borderRadius: '8px',
                fontSize: '0.85rem',
                color: '#c2410c',
                border: '1px solid #ffedd5',
              }}
            >
              <span>Emergency Safety Buffer</span>
              <strong>10:00 PM – 11:00 PM</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                backgroundColor: 'var(--color-bg-card-alt)',
                borderRadius: '8px',
                fontSize: '0.85rem',
              }}
            >
              <span>Scheduled Blackout Leave</span>
              <strong>{docBlackouts.length} Approved Date(s)</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming Consultations Table */}
      <div className="dashboard-card">
        <div className="dashboard-card-header">
          <h3 className="dashboard-card-title">
            {language === 'bn' ? 'আসন্ন অ্যাপয়েন্টমেন্ট তালিকা' : 'Upcoming Consultations'}
          </h3>
          <Link
            to="/doctor/appointments"
            style={{ fontSize: '0.82rem', color: 'var(--color-primary)', textDecoration: 'none', fontWeight: 600 }}
          >
            {language === 'bn' ? 'সকল অ্যাপয়েন্টমেন্ট দেখুন →' : 'View all appointments →'}
          </Link>
        </div>

        {upcomingApts.length > 0 ? (
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Patient Name</th>
                  <th>Date & Time</th>
                  <th>Fee</th>
                  <th>Doctor Share</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {upcomingApts.map((apt) => (
                  <tr key={apt.id}>
                    <td><strong>{formatDisplayId(apt.customId, apt.id, 'Appointment')}</strong></td>
                    <td>{language === 'bn' ? apt.patientNameBn : apt.patientName}</td>
                    <td>{apt.date} at {apt.time}</td>
                    <td>৳{apt.consultationFee}</td>
                    <td><strong style={{ color: 'var(--color-secondary)' }}>৳{apt.doctorShare}</strong></td>
                    <td><StatusBadge status={apt.status} /></td>
                    <td>
                      <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setRecordsModalTarget({
                              patientId: apt.patientId,
                              patientName: language === 'bn' ? apt.patientNameBn : apt.patientName,
                            })
                          }
                        >
                          <FileTextIcon size={13} />
                          <span>
                            Records ({medicalRecords.filter((r) => r.patientId === apt.patientId).length})
                          </span>
                        </button>
                        {(() => {
                          const canConsult = canDoctorConsultNow(apt)
                          return (
                            <button
                              type="button"
                              className={`btn ${canConsult ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                              disabled={!canConsult || startingAptId === apt.id}
                              onClick={() => void handleConsultNow(apt, true)}
                              title={
                                apt.callClosed
                                  ? 'Call ended after both participants exited'
                                  : 'Start consultation immediately regardless of scheduled slot time'
                              }
                            >
                              {startingAptId === apt.id
                                ? 'Starting...'
                                : apt.callClosed
                                  ? 'Call Ended'
                                  : apt.status === 'IN_PROGRESS'
                                    ? language === 'bn'
                                      ? 'রুম চালু'
                                      : 'Resume'
                                    : language === 'bn'
                                      ? 'এখনই কনসাল্ট'
                                      : 'Consult Now'}
                            </button>
                          )
                        })()}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state-box" style={{ padding: '2rem' }}>
            <p>No upcoming consultations scheduled.</p>
          </div>
        )}
      </div>

      {recordsModalTarget && (
        <PatientPastRecordsModal
          patientId={recordsModalTarget.patientId}
          patientName={recordsModalTarget.patientName}
          patientProfile={patients.find((p) => p.id === recordsModalTarget.patientId)}
          records={medicalRecords}
          pastConsultations={docApts}
          getMedicalRecordDownloadUrl={getMedicalRecordDownloadUrl}
          onClose={() => setRecordsModalTarget(null)}
        />
      )}
    </div>
  )
}
