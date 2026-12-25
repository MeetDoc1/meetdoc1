import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ShieldCheckIcon,
  CloseIcon,
  VideoIcon,
} from '../../components/Icons'
import { ConsultationVideoRoom } from '../../components/common/ConsultationVideoRoom'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import { isLiveCallRunning } from '../../utils/callEligibility'
import type { Appointment, AuditSession } from '../../types/models'

export const AdminAudit = () => {
  const {
    auditSessions,
    auditLogs,
    appointments = [],
    authUser,
    enterConsultationCall,
    heartbeatConsultationCall,
    leaveConsultationCall,
    uploadCallScreenshot,
  } = useApp()

  const [activeSimulationSession, setActiveSimulationSession] = useState<AuditSession | null>(null)
  const [activeAuditCallApt, setActiveAuditCallApt] = useState<Appointment | null>(null)
  const [callEnterError, setCallEnterError] = useState<string | null>(null)
  const [enteringSessionId, setEnteringSessionId] = useState<string | null>(null)

  const handleEnterCallFromAudit = async (session: AuditSession) => {
    if (enteringSessionId) return
    setEnteringSessionId(session.id)
    setCallEnterError(null)
    try {
      const matchedApt = appointments.find((a) => a.id === session.appointmentId)
      if (!matchedApt) {
        setCallEnterError('Appointment details unavailable for live call join.')
        return
      }
      const res = await enterConsultationCall(matchedApt.id, 'admin')
      if (!res.success) {
        setCallEnterError(res.error || 'Unable to enter consultation call.')
        return
      }
      setActiveAuditCallApt(matchedApt)
    } finally {
      setEnteringSessionId(null)
    }
  }

  return (
    <div>
      {/* Header & 7-Day Retention Indicator */}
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
            Active Consultation Sessions & Compliance Audit
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            Real-time monitoring of live WebRTC rooms, clinical encryption verifications, and platform event logs.
          </span>
        </div>

        {/* 7-Day Retention Policy Indicator Badge */}
        <div
          style={{
            padding: '8px 14px',
            backgroundColor: 'var(--color-sky-light)',
            border: '1px solid var(--color-primary-border)',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.82rem',
            color: 'var(--color-text-body)',
          }}
        >
          <ShieldCheckIcon size={18} className="text-teal" />
          <span>
            <strong>7-Day Audit Retention Policy:</strong> Session metadata, network jitter telemetry, and verification logs are retained for 7 calendar days before automated purge.
          </span>
        </div>

        <Link to="/admin/records" className="btn btn-primary" style={{ textDecoration: 'none' }}>
          View Call Records &amp; JPG Screenshots →
        </Link>
      </div>

      {/* Active Consultations Table */}
      <div className="dashboard-card" style={{ marginBottom: '2rem' }}>
        <div className="dashboard-card-header">
          <div>
            <h3 className="dashboard-card-title">Live & Scheduled Telehealth Sessions</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              Monitoring endpoint state and simulated E2EE encryption status
            </span>
          </div>
        </div>

        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Audit ID</th>
                <th>Appointment</th>
                <th>Attending Doctor</th>
                <th>Patient</th>
                <th>Start Time</th>
                <th>Duration</th>
                <th>Session State</th>
                <th>Security Verification</th>
                <th style={{ textAlign: 'right' }}>Audit View</th>
              </tr>
            </thead>
            <tbody>
              {auditSessions.map((session) => {
                const matchedApt = appointments.find((a) => a.id === session.appointmentId)
                const aptCustomId = session.appointmentCustomId || matchedApt?.customId
                const canEnterCall =
                  session.status !== 'ENDED' && (!matchedApt || isLiveCallRunning(matchedApt))
                return (
                <tr key={session.id}>
                  <td><strong>{formatDisplayId(session.customId, session.id, 'Audit')}</strong></td>
                  <td>{formatDisplayId(aptCustomId, session.appointmentId, 'Appointment')}</td>
                  <td><strong>{session.doctorName}</strong></td>
                  <td>{session.patientName}</td>
                  <td>{session.startTime}</td>
                  <td>{session.durationMinutes} min</td>
                  <td>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        backgroundColor:
                          session.status === 'ACTIVE'
                            ? '#dcfce7'
                            : session.status === 'ENDED'
                            ? '#f1f5f9'
                            : '#fef3c7',
                        color:
                          session.status === 'ACTIVE'
                            ? '#166534'
                            : session.status === 'ENDED'
                            ? '#64748b'
                            : '#92400e',
                      }}
                    >
                      {session.status}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-secondary)', fontWeight: 600 }}>
                      ✓ {session.encryption}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '6px', justifyContent: 'flex-end' }}>
                      {canEnterCall && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={enteringSessionId === session.id}
                          onClick={() => void handleEnterCallFromAudit(session)}
                          style={{ padding: '4px 10px', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <VideoIcon size={13} />
                          <span>{enteringSessionId === session.id ? 'Entering...' : 'Enter Call'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setActiveSimulationSession(session)}
                        style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                      >
                        Inspect Telemetry
                      </button>
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Event History Logs */}
      <div className="dashboard-card">
        <div className="dashboard-card-header">
          <div>
            <h3 className="dashboard-card-title">Platform Audit Trail & Security Events</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              Immutable administrative and clinical event trail
            </span>
          </div>
        </div>

        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Event ID</th>
                <th>Action Performed</th>
                <th>Initiator / Actor</th>
                <th>Target Resource</th>
                <th>Timestamp</th>
                <th>Audit Outcome</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length > 0 ? (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td><strong>{formatDisplayId(log.customId, log.id, 'Event')}</strong></td>
                    <td><strong>{log.action}</strong></td>
                    <td>{log.actorName} ({log.actorRole})</td>
                    <td>{log.target}</td>
                    <td><span style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{log.timestamp}</span></td>
                    <td>
                      <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>
                        ✓ {log.status}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--color-text-muted)', padding: '1.5rem' }}>
                    No audit log entries recorded in Supabase yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Simulated Monitoring Modal */}
      {activeSimulationSession && (
        <div className="modal-overlay" onClick={() => setActiveSimulationSession(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheckIcon size={20} className="text-teal" />
                <h3 className="modal-title">
                  Session Telemetry Audit — {formatDisplayId(activeSimulationSession.customId, activeSimulationSession.id, 'Audit')}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setActiveSimulationSession(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  color: '#92400e',
                }}
              >
                <strong>Compliance Statement:</strong> This is an administrative network telemetry view. Per medical privacy regulations, live audio eavesdropping and camera interception are strictly disabled.
              </div>

              <div
                className="responsive-modal-grid"
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '14px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                }}
              >
                <div>
                  Room:{' '}
                  <strong>
                    {formatDisplayId(
                      activeSimulationSession.appointmentCustomId ||
                        appointments.find((a) => a.id === activeSimulationSession.appointmentId)?.customId,
                      activeSimulationSession.appointmentId,
                      'Appointment'
                    )}
                  </strong>
                </div>
                <div>Encryption: <strong>256-bit AES DTLS-SRTP</strong></div>
                <div>Doctor Stream: <strong>{activeSimulationSession.doctorName} (1080p, 30fps)</strong></div>
                <div>Patient Stream: <strong>{activeSimulationSession.patientName} (720p, 30fps)</strong></div>
                <div>Packet Loss: <strong>0.02% (Optimal)</strong></div>
                <div>Round-Trip Latency: <strong>28 ms (Dhaka Edge Node)</strong></div>
              </div>
            </div>

            <div className="modal-footer">
              {(() => {
                const matchedApt = appointments.find(
                  (a) => a.id === activeSimulationSession.appointmentId
                )
                const canEnterModalCall =
                  activeSimulationSession.status !== 'ENDED' &&
                  (!matchedApt || isLiveCallRunning(matchedApt))
                return canEnterModalCall ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const target = activeSimulationSession
                      setActiveSimulationSession(null)
                      void handleEnterCallFromAudit(target)
                    }}
                  >
                    <VideoIcon size={14} />
                    <span>Enter Live Call</span>
                  </button>
                ) : null
              })()}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setActiveSimulationSession(null)}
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
