import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ClockIcon,
  SearchIcon,
  CloseIcon,
  VideoIcon,
  FileTextIcon,
} from '../../components/Icons'
import { PatientPastRecordsModal } from '../../components/doctor/PatientPastRecordsModal'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import {
  canDoctorConsultNow,
  startDoctorConsultationSession,
  withEffectiveAppointmentStatus,
} from '../../utils/callEligibility'
import type { Appointment } from '../../types/models'

export const DoctorAppointments = () => {
  const { language } = useLanguage()
  const navigate = useNavigate()
  const {
    currentDoctor,
    appointments,
    patients = [],
    medicalRecords = [],
    doctorDelayAppointments,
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

  const [activeTab, setActiveTab] = useState<'upcoming' | 'completed' | 'cancelled' | 'all'>('upcoming')
  const [searchTerm, setSearchTerm] = useState('')

  // Checkbox selection for single & bulk schedule delay push
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [showDelayModal, setShowDelayModal] = useState(false)
  const [delayMinutes, setDelayMinutes] = useState<number>(30)
  const [delayReason, setDelayReason] = useState('Emergency clinical rounds at medical college')
  const [delayResultMsg, setDelayResultMsg] = useState<string | null>(null)

  // Doctor appointments (with client-side past-due status consistency)
  const docAppointments = useMemo(() => {
    if (!currentDoctor) return []
    return appointments
      .filter((a) => a.doctorId === currentDoctor.id)
      .map((a) => withEffectiveAppointmentStatus(a, nowMs))
  }, [appointments, currentDoctor, nowMs])

  // Filtered by tab and search
  const filtered = useMemo(() => {
    return docAppointments.filter((a) => {
      if (activeTab === 'upcoming' && a.status !== 'UPCOMING' && a.status !== 'RESCHEDULED' && a.status !== 'IN_PROGRESS') return false
      if (activeTab === 'completed' && a.status !== 'COMPLETED') return false
      if (activeTab === 'cancelled' && a.status !== 'CANCELLED' && a.status !== 'NO_SHOW') return false

      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const matchesPat = a.patientName.toLowerCase().includes(query) || a.patientNameBn.includes(query)
        const matchesId =
          a.id.toLowerCase().includes(query) ||
          (a.customId || '').toLowerCase().includes(query)
        const matchesReason = a.reasonForVisit.toLowerCase().includes(query)
        const matchesSpec = a.doctorSpecialty.toLowerCase().includes(query) || a.doctorSpecialtyBn.includes(query)
        if (!matchesPat && !matchesId && !matchesReason && !matchesSpec) return false
      }
      return true
    })
  }, [docAppointments, activeTab, searchTerm])

  const upcomingCount = docAppointments.filter((a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED' || a.status === 'IN_PROGRESS').length
  const completedCount = docAppointments.filter((a) => a.status === 'COMPLETED').length
  const cancelledCount = docAppointments.filter((a) => a.status === 'CANCELLED' || a.status === 'NO_SHOW').length

  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filtered.filter((a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED').map((a) => a.id))
    } else {
      setSelectedIds([])
    }
  }

  const handleToggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  const graceStart = currentDoctor?.graceStartTime || '22:00'
  const graceEnd = currentDoctor?.graceEndTime || '23:00'
  const [gStartH, gStartM] = graceStart.split(':').map(Number)
  const [gEndH, gEndM] = graceEnd.split(':').map(Number)
  const graceStartMins = (gStartH || 22) * 60 + (gStartM || 0)
  const graceEndMins = (gEndH || 23) * 60 + (gEndM || 0)

  // Pre-calculate Proposed Before/After Schedule Preview
  const delayPreviewList = useMemo(() => {
    return selectedIds.map((id) => {
      const apt = docAppointments.find((a) => a.id === id)
      if (!apt) return null

      const [hStr, mStr] = apt.time.split(':')
      const totalM = parseInt(hStr, 10) * 60 + parseInt(mStr, 10) + delayMinutes
      const newH = Math.floor(totalM / 60) % 24
      const newM = totalM % 60
      const newTimeFormatted = `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`

      const inSafetyBuffer = totalM >= graceStartMins && totalM < graceEndMins
      const pastBufferConflict = totalM >= graceEndMins

      return {
        apt,
        originalTime: apt.time,
        proposedTime: newTimeFormatted,
        inSafetyBuffer,
        pastBufferConflict,
      }
    }).filter(Boolean) as Array<{
      apt: Appointment
      originalTime: string
      proposedTime: string
      inSafetyBuffer: boolean
      pastBufferConflict: boolean
    }>
  }, [selectedIds, docAppointments, delayMinutes, graceStartMins, graceEndMins])

  const handleApplySchedulePush = async () => {
    const res = await doctorDelayAppointments(selectedIds, delayMinutes, delayReason)
    setDelayResultMsg(res.message)
    if (res.success) {
      setTimeout(() => {
        setShowDelayModal(false)
        setSelectedIds([])
        setDelayResultMsg(null)
      }, 2000)
    }
  }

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
      {/* Title & Bulk Action Button */}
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
            {language === 'bn' ? 'চিকিৎসক অ্যাপয়েন্টমেন্ট ও বিলম্ব নিয়ন্ত্রণ' : 'Appointment Operations & Schedule Push'}
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? 'রোগী সাক্ষাতকার পর্যালোচনা, ক্লিনিক্যাল বিলম্ব পুশ এবং সমন্বিত শিডিউল স্থানান্তর।'
              : 'Manage patient consultation list, initiate single/bulk schedule delays, and review safe slot shifts.'}
          </span>
        </div>

        {selectedIds.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowDelayModal(true)
            }}
            style={{ backgroundColor: '#c2410c', borderColor: '#c2410c', gap: '6px' }}
          >
            <ClockIcon size={16} />
            <span>
              {language === 'bn'
                ? `${selectedIds.length}টি অ্যাপয়েন্টমেন্ট বিলম্বিত করুন`
                : `Delay Selected (${selectedIds.length})`}
            </span>
          </button>
        )}
      </div>

      {/* Tabs & Search Toolbar */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div className="tabs-nav-bar" style={{ margin: 0, border: 'none' }}>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'upcoming' ? 'active' : ''}`}
              onClick={() => setActiveTab('upcoming')}
            >
              <span>Upcoming</span>
              <span className="tab-count-pill">{upcomingCount}</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'completed' ? 'active' : ''}`}
              onClick={() => setActiveTab('completed')}
            >
              <span>Completed</span>
              <span className="tab-count-pill">{completedCount}</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'cancelled' ? 'active' : ''}`}
              onClick={() => setActiveTab('cancelled')}
            >
              <span>Cancelled / No-Show</span>
              <span className="tab-count-pill">{cancelledCount}</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
              onClick={() => setActiveTab('all')}
            >
              <span>All ({docAppointments.length})</span>
            </button>
          </div>

          <div className="input-with-icon" style={{ minWidth: '240px' }}>
            <SearchIcon size={16} className="input-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search patient, ID, or condition..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ fontSize: '0.85rem', padding: '8px 10px 8px 36px' }}
            />
          </div>
        </div>
      </div>

      {/* Appointment Table */}
      <div className="dashboard-card">
        {filtered.length > 0 ? (
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>
                    <input
                      type="checkbox"
                      onChange={(e) => handleToggleSelectAll(e.target.checked)}
                      checked={
                        selectedIds.length > 0 &&
                        selectedIds.length ===
                          filtered.filter((a) => a.status === 'UPCOMING' || a.status === 'RESCHEDULED').length
                      }
                      title="Select all upcoming for delay push"
                    />
                  </th>
                  <th>ID</th>
                  <th>Patient Name</th>
                  <th>Reason / Complaint</th>
                  <th>Date & Time</th>
                  <th>Duration</th>
                  <th>Fee / Share</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((apt) => {
                  const isSelectable = apt.status === 'UPCOMING' || apt.status === 'RESCHEDULED'
                  const isChecked = selectedIds.includes(apt.id)

                  return (
                    <tr key={apt.id} style={{ backgroundColor: isChecked ? 'var(--color-sky-light)' : undefined }}>
                      <td>
                        <input
                          type="checkbox"
                          disabled={!isSelectable}
                          checked={isChecked}
                          onChange={() => handleToggleSelectOne(apt.id)}
                        />
                      </td>
                      <td><strong>{formatDisplayId(apt.customId, apt.id, 'Appointment')}</strong></td>
                      <td>
                        <div>
                          <strong>{language === 'bn' ? apt.patientNameBn : apt.patientName}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {apt.patientPhone}
                          </div>
                        </div>
                      </td>
                      <td style={{ maxWidth: '200px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {apt.reasonForVisit}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <ClockIcon size={14} className="text-teal" />
                          <span>{apt.date} at <strong>{apt.time}</strong></span>
                        </div>
                        {apt.isDelayed && (
                          <span style={{ fontSize: '0.72rem', color: '#c2410c', fontWeight: 600 }}>
                            ⚠️ Delayed by {apt.delayMinutes}m
                          </span>
                        )}
                      </td>
                      <td>{apt.durationMinutes} min</td>
                      <td>
                        <div>৳{apt.consultationFee}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--color-secondary)', fontWeight: 600 }}>
                          Share: ৳{apt.doctorShare}
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={apt.status} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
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
                          {isSelectable && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setSelectedIds([apt.id])
                                setShowDelayModal(true)
                              }}
                            >
                              Push Delay
                            </button>
                          )}
                          {(apt.status === 'UPCOMING' ||
                            apt.status === 'RESCHEDULED' ||
                            apt.status === 'IN_PROGRESS') && (() => {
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
                                <VideoIcon size={13} />
                                <span>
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
                                </span>
                              </button>
                            )
                          })()}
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
            <p>No appointments match current filters.</p>
          </div>
        )}
      </div>

      {/* SCHEDULE DELAY REVIEW & SIMULATION MODAL */}
      {showDelayModal && (
        <div className="modal-overlay" onClick={() => setShowDelayModal(false)}>
          <div className="modal-dialog modal-dialog-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ClockIcon size={20} style={{ color: '#c2410c' }} />
                <h3 className="modal-title">
                  {language === 'bn' ? 'শিডিউল বিলম্ব পর্যালোচনা ও পুশ' : 'Doctor Schedule Push & Shift Simulation'}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowDelayModal(false)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Configuration Row */}
              <div
                className="responsive-modal-grid"
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    {language === 'bn' ? 'বিলম্বের সময়কাল:' : 'Delay Duration:'}
                  </label>
                  <select
                    className="form-input"
                    value={delayMinutes}
                    onChange={(e) => setDelayMinutes(parseInt(e.target.value, 10))}
                  >
                    <option value={15}>{language === 'bn' ? '+১৫ মিনিট' : '+15 Minutes'}</option>
                    <option value={30}>{language === 'bn' ? '+৩০ মিনিট (১ স্লট)' : '+30 Minutes (1 Slot)'}</option>
                    <option value={45}>{language === 'bn' ? '+৪৫ মিনিট' : '+45 Minutes'}</option>
                    <option value={60}>{language === 'bn' ? '+৬০ মিনিট (২ স্লট)' : '+60 Minutes (2 Slots)'}</option>
                    <option value={90}>{language === 'bn' ? '+৯০ মিনিট' : '+90 Minutes'}</option>
                  </select>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    {language === 'bn' ? 'বিলম্বের ক্লিনিক্যাল কারণ (রোগীদের পাঠানো হবে):' : 'Clinical Delay Reason (Sent to Patients):'}
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    value={delayReason}
                    onChange={(e) => setDelayReason(e.target.value)}
                  />
                </div>
              </div>

              {/* Buffer & Policy Notice */}
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: '#fff7ed',
                  border: '1px solid #fed7aa',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  color: '#9a3412',
                }}
              >
                <strong>Assigned Grace Window ({graceStart} – {graceEnd}):</strong> Subsequent appointments automatically cascade to your next open slots and into your assigned grace period. Any slot pushed past {graceEnd} spills to your next open practice day, and affected patients are notified with options to keep the slot, reschedule free (৳0), or claim a 100% refund.
              </div>

              {/* Before / After Proposed Schedule Table */}
              <div>
                <strong style={{ fontSize: '0.9rem', color: 'var(--color-text-title)', display: 'block', marginBottom: '8px' }}>
                  Proposed Before / After Schedule Breakdown ({delayPreviewList.length} Affected Appointments):
                </strong>

                <div className="responsive-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Appointment ID</th>
                        <th>Patient Name</th>
                        <th>Current Scheduled Time</th>
                        <th>Proposed New Time</th>
                        <th>Buffer / Conflict Status</th>
                        <th>Patient Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {delayPreviewList.map((item) => (
                        <tr key={item.apt.id}>
                          <td><strong>{formatDisplayId(item.apt.customId, item.apt.id, 'Appointment')}</strong></td>
                          <td>{item.apt.patientName}</td>
                          <td><span style={{ textDecoration: 'line-through', color: 'var(--color-text-muted)' }}>{item.originalTime}</span></td>
                          <td><strong style={{ color: item.pastBufferConflict ? '#ef4444' : 'var(--color-primary)' }}>{item.proposedTime}</strong></td>
                          <td>
                            {item.pastBufferConflict ? (
                              <span style={{ color: '#b91c1c', fontWeight: 700, fontSize: '0.78rem' }}>
                                ❌ Exceeds {graceEnd} Grace Cutoff (Next-Day Overflow)
                              </span>
                            ) : item.inSafetyBuffer ? (
                              <span style={{ color: '#c2410c', fontWeight: 600, fontSize: '0.78rem' }}>
                                ⚠️ Within {graceStart}–{graceEnd} Grace Period
                              </span>
                            ) : (
                              <span style={{ color: '#15803d', fontWeight: 600, fontSize: '0.78rem' }}>
                                ✓ Next Open Slot
                              </span>
                            )}
                          </td>
                          <td>
                            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                              {item.pastBufferConflict
                                ? 'Patient notified: Free Reschedule or 100% Refund'
                                : 'Auto-notified (Join, Free Reschedule, or 100% Refund)'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {delayResultMsg && (
                <div style={{ padding: '12px', backgroundColor: '#dcfce7', borderRadius: '8px', color: '#166534', fontSize: '0.85rem' }}>
                  ✓ {delayResultMsg}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowDelayModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleApplySchedulePush}
                style={{ backgroundColor: '#c2410c', borderColor: '#c2410c' }}
              >
                Apply Schedule Shift & Notify Patients
              </button>
            </div>
          </div>
        </div>
      )}

      {recordsModalTarget && (
        <PatientPastRecordsModal
          patientId={recordsModalTarget.patientId}
          patientName={recordsModalTarget.patientName}
          patientProfile={patients.find((p) => p.id === recordsModalTarget.patientId)}
          records={medicalRecords}
          pastConsultations={docAppointments}
          getMedicalRecordDownloadUrl={getMedicalRecordDownloadUrl}
          onClose={() => setRecordsModalTarget(null)}
        />
      )}
    </div>
  )
}
