import { useState, useMemo } from 'react'
import {
  SearchIcon,
  CloseIcon,
  VideoIcon,
} from '../../components/Icons'
import { StatusBadge } from '../../components/common/StatusBadge'
import { ConsultationVideoRoom } from '../../components/common/ConsultationVideoRoom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/useLanguage'
import { formatDisplayId } from '../../utils/displayId'
import { withEffectiveAppointmentStatus } from '../../utils/callEligibility'
import { matchDoctorSpecialty, resolveSpecialtyOptions } from '../../constants/specialties'
import type { Appointment } from '../../types/models'

export const AdminAppointments = () => {
  const {
    appointments,
    doctors,
    specialties,
    authUser,
    enterConsultationCall,
    heartbeatConsultationCall,
    leaveConsultationCall,
    uploadCallScreenshot,
  } = useApp()
  const { language } = useLanguage()
  const isBn = language === 'bn'
  const specialtyOptions = useMemo(() => resolveSpecialtyOptions(specialties), [specialties])

  const [searchTerm, setSearchTerm] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('all')
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('all')
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
  const [activeAuditCallApt, setActiveAuditCallApt] = useState<Appointment | null>(null)
  const [callEnterError, setCallEnterError] = useState<string | null>(null)
  const [enteringCallId, setEnteringCallId] = useState<string | null>(null)

  const handleEnterCallAsAdmin = async (apt: Appointment) => {
    if (enteringCallId) return
    setEnteringCallId(apt.id)
    setCallEnterError(null)
    try {
      const res = await enterConsultationCall(apt.id, 'admin')
      if (!res.success) {
        setCallEnterError(res.error || 'Unable to enter consultation call.')
        return
      }
      setActiveAuditCallApt(apt)
    } finally {
      setEnteringCallId(null)
    }
  }

  const effectiveAppointments = useMemo(
    () => appointments.map((apt) => withEffectiveAppointmentStatus(apt)),
    [appointments]
  )

  const filtered = useMemo(() => {
    return effectiveAppointments.filter((apt) => {
      if (selectedStatus !== 'all' && apt.status !== selectedStatus) return false
      if (selectedDoctorId !== 'all' && apt.doctorId !== selectedDoctorId) return false
      if (selectedSpecialty !== 'all' && !matchDoctorSpecialty(apt.doctorSpecialty, selectedSpecialty)) return false

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesPat = apt.patientName.toLowerCase().includes(q)
        const matchesDoc = apt.doctorName.toLowerCase().includes(q)
        const matchesSpec =
          apt.doctorSpecialty.toLowerCase().includes(q) ||
          apt.doctorSpecialtyBn.toLowerCase().includes(q)
        const matchesId =
          apt.id.toLowerCase().includes(q) ||
          (apt.customId || '').toLowerCase().includes(q)
        if (!matchesPat && !matchesDoc && !matchesSpec && !matchesId) return false
      }
      return true
    })
  }, [effectiveAppointments, selectedStatus, selectedDoctorId, selectedSpecialty, searchTerm])

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          {isBn ? 'মাস্টার অ্যাপয়েন্টমেন্ট লেজার' : 'Master Appointment Ledger'}
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          {isBn
            ? 'সকল প্ল্যাটফর্ম পরামর্শ, অবস্থা এবং আর্থিক বিভাজনের পূর্ণ পর্যবেক্ষণ।'
            : 'Comprehensive oversight of all platform consultations, operational statuses, and financial splits.'}
        </span>
      </div>

      {/* Filters Toolbar */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="input-with-icon" style={{ flex: 1, minWidth: '240px' }}>
            <SearchIcon size={18} className="input-icon" />
            <input
              type="text"
              className="search-input"
              placeholder={isBn ? 'আইডি, রোগী, ডাক্তার বা বিভাগ দিয়ে খুঁজুন...' : 'Search by ID, patient, doctor, or specialty...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Status Filter */}
          <select
            className="form-input"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{ width: '180px' }}
          >
            <option value="all">{isBn ? 'সব অবস্থা' : 'All Statuses'}</option>
            <option value="UPCOMING">{isBn ? 'আসন্ন' : 'Upcoming'}</option>
            <option value="IN_PROGRESS">{isBn ? 'চলমান' : 'In Progress'}</option>
            <option value="COMPLETED">{isBn ? 'সম্পন্ন' : 'Completed'}</option>
            <option value="CANCELLED">{isBn ? 'বাতিলকৃত' : 'Cancelled'}</option>
            <option value="RESCHEDULED">{isBn ? 'পুনর্নির্ধারিত' : 'Rescheduled'}</option>
            <option value="NO_SHOW">{isBn ? 'অনুপস্থিত' : 'No-Show'}</option>
          </select>

          {/* Doctor Filter */}
          <select
            className="form-input"
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
            style={{ width: '220px' }}
          >
            <option value="all">{isBn ? 'সব ডাক্তার' : 'All Doctors'}</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {isBn ? d.nameBn || d.name : d.name}
              </option>
            ))}
          </select>

          {/* Specialty Filter (from Supabase) */}
          <select
            className="form-input"
            value={selectedSpecialty}
            onChange={(e) => setSelectedSpecialty(e.target.value)}
            style={{ width: '220px' }}
            aria-label={isBn ? 'বিভাগ অনুযায়ী অ্যাপয়েন্টমেন্ট ফিল্টার করুন' : 'Filter appointments by specialty'}
          >
            <option value="all">{isBn ? 'সব বিভাগ' : 'All Specialties'}</option>
            {specialtyOptions.map((s) => (
              <option key={s.id} value={s.name}>
                {isBn ? s.nameBn || s.name : s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Master Table */}
      <div className="dashboard-card">
        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Appointment ID</th>
                <th>Patient</th>
                <th>Attending Doctor</th>
                <th>Scheduled Date & Time</th>
                <th>Total Fee</th>
                <th>Platform Split</th>
                <th>Payment</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((apt) => (
                <tr key={apt.id}>
                  <td><strong>{formatDisplayId(apt.customId, apt.id, 'Appointment')}</strong></td>
                  <td>
                    <div>
                      <strong>{apt.patientName}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {apt.patientPhone}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div>
                      <strong>{apt.doctorName}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {apt.doctorSpecialty}
                      </div>
                    </div>
                  </td>
                  <td>
                    {apt.date} at <strong>{apt.time}</strong>
                    {apt.isDelayed && (
                      <div style={{ fontSize: '0.7rem', color: '#c2410c' }}>Delayed by {apt.delayMinutes}m</div>
                    )}
                  </td>
                  <td><strong>৳{apt.consultationFee}</strong></td>
                  <td>
                    <span style={{ fontSize: '0.78rem' }}>
                      Doc: <strong>৳{apt.doctorShare}</strong> • Platform: <strong>৳{apt.platformFee}</strong>
                    </span>
                  </td>
                  <td><StatusBadge status={apt.paymentStatus} /></td>
                  <td><StatusBadge status={apt.status} /></td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '6px', justifyContent: 'flex-end' }}>
                      {(apt.status === 'IN_PROGRESS' ||
                        apt.status === 'UPCOMING' ||
                        apt.status === 'RESCHEDULED') &&
                        !apt.callClosed && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={enteringCallId === apt.id}
                            onClick={() => void handleEnterCallAsAdmin(apt)}
                            style={{ padding: '4px 9px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <VideoIcon size={13} />
                            <span>
                              {enteringCallId === apt.id
                                ? 'Entering...'
                                : apt.status === 'IN_PROGRESS'
                                ? 'Enter Call'
                                : 'Inspect Room'}
                            </span>
                          </button>
                        )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setSelectedAppointment(apt)}
                        style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                      >
                        Audit View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Appointment Detail Modal */}
      {selectedAppointment && (
        <div className="modal-overlay" onClick={() => setSelectedAppointment(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Admin Audit — {formatDisplayId(selectedAppointment.customId, selectedAppointment.id, 'Appointment')}
              </h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSelectedAppointment(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h4 style={{ margin: 0 }}>{selectedAppointment.patientName} ↔ {selectedAppointment.doctorName}</h4>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                    Session ID: {selectedAppointment.meetingRoomId}
                  </span>
                </div>
                <StatusBadge status={selectedAppointment.status} />
              </div>

              <div
                className="responsive-modal-grid"
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                }}
              >
                <div>Date & Time: <strong>{selectedAppointment.date} {selectedAppointment.time}</strong></div>
                <div>Created At: <strong>{selectedAppointment.createdAt}</strong></div>
                <div>Consultation Fee: <strong>৳{selectedAppointment.consultationFee}</strong></div>
                <div>Doctor Share (75%): <strong>৳{selectedAppointment.doctorShare}</strong></div>
                <div>Platform Cut (25%): <strong>৳{selectedAppointment.platformFee}</strong></div>
                <div>Payment Status: <strong>{selectedAppointment.paymentStatus}</strong></div>
              </div>

              {selectedAppointment.cancellationReason && (
                <div style={{ padding: '10px', backgroundColor: '#fee2e2', borderRadius: '8px', color: '#991b1b', fontSize: '0.82rem' }}>
                  <strong>Cancellation Context:</strong> {selectedAppointment.cancellationReason}
                </div>
              )}
            </div>

            <div className="modal-footer">
              {(selectedAppointment.status === 'IN_PROGRESS' ||
                selectedAppointment.status === 'UPCOMING' ||
                selectedAppointment.status === 'RESCHEDULED') &&
                !selectedAppointment.callClosed && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const target = selectedAppointment
                      setSelectedAppointment(null)
                      void handleEnterCallAsAdmin(target)
                    }}
                  >
                    <VideoIcon size={14} />
                    <span>Enter Consultation Call</span>
                  </button>
                )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedAppointment(null)}
              >
                Close Audit View
              </button>
            </div>
          </div>
        </div>
      )}

      {callEnterError && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            zIndex: 130,
            padding: '10px 14px',
            backgroundColor: '#fee2e2',
            border: '1px solid #fecaca',
            borderRadius: '10px',
            color: '#991b1b',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <span>{callEnterError}</span>
          <button
            type="button"
            onClick={() => setCallEnterError(null)}
            aria-label="Dismiss error"
            style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}

      {activeAuditCallApt && (
        <ConsultationVideoRoom
          variant="modal"
          meetingRoomId={activeAuditCallApt.meetingRoomId || `meetdoc-${activeAuditCallApt.id}`}
          appointmentRef={formatDisplayId(activeAuditCallApt.customId, activeAuditCallApt.id, 'Appointment')}
          localUserId={authUser?.id || 'admin'}
          localName={authUser?.fullName || 'Platform Administrator'}
          localRole="admin"
          remoteDisplayName={`${activeAuditCallApt.doctorName} ↔ ${activeAuditCallApt.patientName}`}
          remoteSubtitle="Live Admin Quality Audit"
          doctorName={activeAuditCallApt.doctorName}
          patientName={activeAuditCallApt.patientName}
          doctorPresent={activeAuditCallApt.doctorInCall}
          patientPresent={activeAuditCallApt.patientInCall}
          callStartedAt={activeAuditCallApt.callStartedAt}
          showChatDrawer={true}
          onHeartbeatCall={() => {
            void heartbeatConsultationCall(activeAuditCallApt.id, 'admin')
          }}
          onCaptureScreenshot={({ blob, elapsedSeconds, doctorPresent, patientPresent, captureSource }) =>
            uploadCallScreenshot({
              appointmentId: activeAuditCallApt.id,
              meetingRoomId: activeAuditCallApt.meetingRoomId || `meetdoc-${activeAuditCallApt.id}`,
              appointmentCustomId: activeAuditCallApt.customId,
              doctorName: activeAuditCallApt.doctorName,
              patientName: activeAuditCallApt.patientName,
              capturedByRole: 'admin',
              doctorPresent,
              patientPresent,
              elapsedSeconds,
              captureSource,
              blob,
            })
          }
          onLeaveCall={() => {
            const leftId = activeAuditCallApt.id
            setActiveAuditCallApt(null)
            void leaveConsultationCall(leftId, 'admin')
          }}
        />
      )}
    </div>
  )
}
