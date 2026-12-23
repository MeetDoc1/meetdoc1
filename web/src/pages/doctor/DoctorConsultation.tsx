import { useState, useMemo, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  VideoIcon,
  SendIcon,
  CheckCircleIcon,
  PlusIcon,
  TrashIcon,
  SparklesIcon,
} from '../../components/Icons'
import { ConsultationVideoRoom } from '../../components/common/ConsultationVideoRoom'
import { getDefaultVideoEngine } from '../../lib/videoEngineConfig'
import { useConsultationCall } from '../../hooks/useConsultationCall'
import { draftSoapNotesWithAi } from '../../lib/aiClient'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import {
  canDoctorConsultNow,
  canDoctorEnterCall,
  startDoctorConsultationSession,
} from '../../utils/callEligibility'
import type { Appointment, MedicalRecordItem, PatientProfile } from '../../types/models'

const DEFAULT_NOTES =
  'Patient reports symptoms reviewed during teleconsultation. Vital observations and clinical guidance recorded.'

const DEFAULT_MEDICINES: NonNullable<Appointment['prescription']>['medicines'] = [
  {
    name: 'Paracetamol 500mg (Napa Extend)',
    dosage: '1 tablet',
    frequency: '3 times daily (if fever > 100°F)',
    duration: '3 days',
    instructions: 'Take after meals',
    instructionsBn: 'খাবারের পর ১টি ট্যাবলেট',
  },
  {
    name: 'Cetirizine 10mg (Alatrol)',
    dosage: '1 tablet',
    frequency: 'Once daily at bedtime',
    duration: '5 days',
    instructions: 'Take with warm water',
    instructionsBn: 'রাতে খাবারের পর সেব্য',
  },
]

interface WorkspaceProps {
  activeApt: Appointment
  docAppointments: Appointment[]
  doctorId: string
  doctorName: string
  patientProfile?: PatientProfile | null
  medicalRecords: MedicalRecordItem[]
  autoStart?: boolean
  onSelectAppointment: (aptId: string) => void
  saveClinicalNotes: ReturnType<typeof useApp>['saveClinicalNotes']
  completeConsultation: ReturnType<typeof useApp>['completeConsultation']
  updateAppointmentStatus: ReturnType<typeof useApp>['updateAppointmentStatus']
  enterConsultationCall?: ReturnType<typeof useApp>['enterConsultationCall']
  heartbeatConsultationCall?: ReturnType<typeof useApp>['heartbeatConsultationCall']
  leaveConsultationCall?: ReturnType<typeof useApp>['leaveConsultationCall']
  uploadCallScreenshot?: ReturnType<typeof useApp>['uploadCallScreenshot']
  getMedicalRecordDownloadUrl: ReturnType<typeof useApp>['getMedicalRecordDownloadUrl']
}

const DoctorConsultationWorkspace = ({
  activeApt,
  docAppointments,
  doctorId,
  doctorName,
  patientProfile,
  medicalRecords,
  autoStart = false,
  onSelectAppointment,
  saveClinicalNotes,
  completeConsultation,
  updateAppointmentStatus,
  enterConsultationCall,
  heartbeatConsultationCall,
  leaveConsultationCall,
  uploadCallScreenshot,
  getMedicalRecordDownloadUrl,
}: WorkspaceProps) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const canEnterScheduledVideo = canDoctorEnterCall(activeApt, nowMs)
  const canImmediateOverride =
    canDoctorConsultNow(activeApt) && (activeApt.status === 'IN_PROGRESS' || autoStart)
  const canEnterVideo = canEnterScheduledVideo || canImmediateOverride
  const [isCallOpen, setIsCallOpen] = useState<boolean>(
    canEnterVideo && (activeApt.status === 'IN_PROGRESS' || autoStart)
  )
  const [startingCall, setStartingCall] = useState(false)
  const autoStartedRef = useRef(false)
  const enteredCallRef = useRef(false)

  const [clinicalNotes, setClinicalNotes] = useState(activeApt.notes || DEFAULT_NOTES)
  const [diagnosis, setDiagnosis] = useState(
    activeApt.prescription?.diagnosis || 'Acute Viral Pharyngitis'
  )
  const [medicines, setMedicines] = useState<NonNullable<Appointment['prescription']>['medicines']>(
    activeApt.prescription?.medicines || DEFAULT_MEDICINES
  )

  const [newMedName, setNewMedName] = useState('')
  const [newMedDose, setNewMedDose] = useState('1 tab')
  const [newMedFreq, setNewMedFreq] = useState('Twice daily')
  const [newMedDuration, setNewMedDuration] = useState('5 days')
  const [newMedInstruct, setNewMedInstruct] = useState('Take after meals')

  const [chatInput, setChatInput] = useState('')
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null)
  const [openingRecordId, setOpeningRecordId] = useState<string | null>(null)
  const [isDraftingSoap, setIsDraftingSoap] = useState(false)
  const [isCompleted, setIsCompleted] = useState(activeApt.status === 'COMPLETED')

  const isDefaultJitsi = getDefaultVideoEngine() === 'jitsi'
  const call = useConsultationCall({
    meetingRoomId: activeApt.meetingRoomId || `meetdoc-${activeApt.id}`,
    localUserId: doctorId,
    localName: doctorName,
    localRole: 'doctor',
    autoJoin: isCallOpen && canEnterVideo && !isDefaultJitsi,
  })

  const patientRecords = useMemo(
    () => medicalRecords.filter((r) => r.patientId === activeApt.patientId),
    [medicalRecords, activeApt.patientId]
  )

  const handleStartVideoCall = async (immediate = false) => {
    if (!immediate && !canEnterVideo) {
      setSaveFeedback(
        activeApt.callClosed
          ? 'Video consultation ended after both participants exited and cannot be re-entered.'
          : `Consultation call can only be started once the appointment time (${activeApt.time}) arrives.`
      )
      return
    }
    setStartingCall(true)
    setIsCallOpen(true)
    enteredCallRef.current = true
    if (!isDefaultJitsi) {
      await call.startOrRejoinCall()
    }

    const res = await startDoctorConsultationSession({
      apt: activeApt,
      immediate: immediate || canImmediateOverride,
      enterConsultationCall,
      updateAppointmentStatus,
    })
    if (!res.success && res.error) {
      setSaveFeedback(`Video room notice: ${res.error}`)
    } else {
      setSaveFeedback('Consultation room live — patient can now join the video call.')
    }
    setStartingCall(false)
  }

  // If opened directly with ?autostart=1 or already IN_PROGRESS, sync attendance/status cleanly
  useEffect(() => {
    if (!canEnterVideo || !isCallOpen || autoStartedRef.current) return
    autoStartedRef.current = true
    enteredCallRef.current = true
    void startDoctorConsultationSession({
      apt: activeApt,
      immediate: canImmediateOverride,
      enterConsultationCall,
      updateAppointmentStatus,
    }).then((res) => {
      if (!res.success && res.error) {
        setSaveFeedback(`Video room status notice: ${res.error}`)
      }
    })
  }, [
    canEnterVideo,
    canImmediateOverride,
    isCallOpen,
    activeApt,
    enterConsultationCall,
    updateAppointmentStatus,
  ])

  const handleLeaveCall = () => {
    call.endCall()
    setIsCallOpen(false)
    if (enteredCallRef.current) {
      enteredCallRef.current = false
      void leaveConsultationCall?.(activeApt.id, 'doctor')
    }
  }

  const handlePreviewRecord = async (recordId: string, fileUrl?: string) => {
    if (!fileUrl) {
      setSaveFeedback('No cloud file attached to this patient record.')
      return
    }
    setOpeningRecordId(recordId)
    try {
      const signedUrl = await getMedicalRecordDownloadUrl(fileUrl)
      if (signedUrl) {
        window.open(signedUrl, '_blank', 'noopener,noreferrer')
      } else {
        setSaveFeedback('Could not generate secure preview URL for this record.')
      }
    } finally {
      setOpeningRecordId(null)
    }
  }

  const handleAddMedicine = () => {
    if (!newMedName.trim()) return
    setMedicines((prev) => [
      ...prev,
      {
        name: newMedName.trim(),
        dosage: newMedDose,
        frequency: newMedFreq,
        duration: newMedDuration,
        instructions: newMedInstruct,
        instructionsBn: newMedInstruct,
      },
    ])
    setNewMedName('')
  }

  const handleRemoveMedicine = (idx: number) => {
    setMedicines((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    await call.sendChatMessage(chatInput)
    setChatInput('')
  }

  const handleSaveNotes = async () => {
    const res = await saveClinicalNotes(activeApt.id, clinicalNotes, {
      diagnosis,
      medicines,
      advice: 'Stay well-hydrated, monitor symptoms, and follow up if condition persists.',
      followUpDate: undefined,
    })
    if (res.success) {
      setSaveFeedback('Clinical notes and draft prescription saved to Supabase.')
      setTimeout(() => setSaveFeedback(null), 2500)
    } else {
      setSaveFeedback(`Error saving notes: ${res.error || 'Unknown error'}`)
    }
  }

  const handleDraftSoapWithAi = async () => {
    setIsDraftingSoap(true)
    setSaveFeedback(null)
    try {
      const draft = await draftSoapNotesWithAi({
        patient_name: activeApt.patientName,
        chief_complaint: activeApt.reasonForVisit || '',
        chat_transcript: call.chatMessages.map((m) => ({
          senderRole: m.senderRole,
          senderName: m.senderName,
          text: m.text,
          time: m.time,
        })),
        current_notes: clinicalNotes,
        shared_records: patientRecords.map((r) => `${r.fileName} (${r.type})`),
      })
      if (draft.soap_notes) {
        setClinicalNotes(draft.soap_notes)
      }
      if (draft.suggested_diagnosis) {
        setDiagnosis(draft.suggested_diagnosis)
      }
      setSaveFeedback(
        `AI SOAP draft ready (${draft.provider}). Review clinical accuracy before saving or finalizing.`
      )
    } catch (err) {
      setSaveFeedback(
        err instanceof Error
          ? err.message
          : 'Unable to draft SOAP notes. Ensure the backend service and ANTHROPIC_API_KEY are configured.'
      )
    } finally {
      setIsDraftingSoap(false)
    }
  }

  const handleCompleteConsultation = async () => {
    const res = await completeConsultation(activeApt.id, clinicalNotes, {
      diagnosis,
      medicines,
      advice: 'Stay well-hydrated, monitor symptoms, and follow up if condition persists.',
    })
    if (!res.success) {
      setSaveFeedback(`Failed to complete consultation: ${res.error || 'Unknown error'}`)
      return
    }
    call.endCall()
    setIsCallOpen(false)
    if (enteredCallRef.current) {
      enteredCallRef.current = false
      void leaveConsultationCall?.(activeApt.id, 'doctor')
    }
    setIsCompleted(true)
    setSaveFeedback('Consultation marked COMPLETED and e-prescription archived in Supabase.')
  }

  return (
    <div>
      {/* Top Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="role-badge-pill role-badge-doctor">Consultation Workspace</span>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              Room: {activeApt.meetingRoomId} • {call.callState === 'connected' ? 'HD Live Connected' : call.callState}
            </span>
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '4px 0', color: 'var(--color-text-title)' }}>
            Patient: {activeApt.patientName} — {formatDisplayId(activeApt.customId, activeApt.id, 'Appointment')}
          </h2>
          <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            Scheduled: {activeApt.date} at {activeApt.time} ({activeApt.durationMinutes} mins) • Chief Complaint: {activeApt.reasonForVisit}
          </span>
        </div>

        {/* Action Buttons + Appointment Switcher */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {docAppointments.length > 1 && (
            <select
              aria-label="Select appointment"
              className="form-select"
              value={activeApt.id}
              onChange={(e) => {
                call.endCall()
                onSelectAppointment(e.target.value)
              }}
              style={{ fontSize: '0.82rem', maxWidth: '240px' }}
            >
              {docAppointments.map((apt) => (
                <option key={apt.id} value={apt.id}>
                  {apt.patientName} ({apt.date} {apt.time}) [{apt.status}]
                </option>
              ))}
            </select>
          )}

          {!isCompleted && !isCallOpen && (
            <>
              <button
                type="button"
                className={`btn ${canEnterVideo ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => void handleStartVideoCall(false)}
                disabled={!canEnterVideo || startingCall}
                title={
                  canEnterVideo
                    ? 'Start video consultation'
                    : activeApt.callClosed
                      ? 'Video call ended after both participants exited'
                      : `Available once appointment time (${activeApt.time}) arrives`
                }
              >
                <VideoIcon size={15} />
                <span>
                  {startingCall
                    ? 'Starting...'
                    : activeApt.callClosed
                      ? 'Call Ended'
                      : !canEnterVideo
                        ? `Starts at ${activeApt.time}`
                        : 'Start Video Call'}
                </span>
              </button>
              {!canEnterVideo && canDoctorConsultNow(activeApt) && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleStartVideoCall(true)}
                  disabled={startingCall}
                  title="Start consultation immediately regardless of scheduled slot time"
                >
                  <VideoIcon size={15} />
                  <span>{startingCall ? 'Starting...' : 'Consult Now'}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSaveNotes}
            style={{ fontSize: '0.85rem' }}
          >
            Save Draft Notes
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCompleteConsultation}
            disabled={isCompleted}
            style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', fontSize: '0.85rem' }}
          >
            <CheckCircleIcon size={16} />
            <span>{isCompleted ? 'Consultation Completed' : 'Finalize & Complete'}</span>
          </button>
        </div>
      </div>

      {saveFeedback && (
        <div
          style={{
            padding: '10px 14px',
            backgroundColor: '#dcfce7',
            border: '1px solid #86efac',
            borderRadius: '8px',
            marginBottom: '1.25rem',
            color: '#166534',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.88rem',
          }}
        >
          <CheckCircleIcon size={18} />
          <strong>{saveFeedback}</strong>
        </div>
      )}

      {/* Main Grid: Video + Chat on Left, Clinical Notes & Rx on Right */}
      <div className="dash-split-consult-grid">
        {/* Left Column: Live Video Consultation Room, Chat & Patient Documents */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {canEnterVideo && isCallOpen ? (
            <ConsultationVideoRoom
              variant="embedded"
              meetingRoomId={activeApt.meetingRoomId}
              appointmentRef={formatDisplayId(activeApt.customId, activeApt.id, 'Appointment')}
              localUserId={doctorId}
              localName={doctorName}
              localRole="doctor"
              remoteDisplayName={activeApt.patientName}
              remoteSubtitle={activeApt.reasonForVisit || 'Patient Stream'}
              callController={call}
              doctorPresent={Boolean(activeApt.doctorInCall)}
              patientPresent={Boolean(activeApt.patientInCall)}
              callStartedAt={activeApt.callStartedAt}
              onStartOrResume={() => void handleStartVideoCall()}
              onCaptureScreenshot={
                uploadCallScreenshot
                  ? async (payload) => {
                      await uploadCallScreenshot({
                        appointmentId: activeApt.id,
                        meetingRoomId: activeApt.meetingRoomId,
                        appointmentCustomId: activeApt.customId,
                        doctorName,
                        patientName: activeApt.patientName,
                        capturedByRole: 'doctor',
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
                  ? () => void heartbeatConsultationCall(activeApt.id, 'doctor')
                  : undefined
              }
              onUnexpectedLeave={() => {
                if (enteredCallRef.current) {
                  enteredCallRef.current = false
                  void leaveConsultationCall?.(activeApt.id, 'doctor')
                }
              }}
              onLeaveCall={handleLeaveCall}
            />
          ) : (
            <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>
              <VideoIcon size={32} className="text-teal" />
              <h3 style={{ margin: '10px 0 6px', fontSize: '1.05rem' }}>
                {activeApt.callClosed
                  ? 'Video Call Ended'
                  : !canEnterVideo
                    ? `Consultation Unlocks at ${activeApt.time}`
                    : 'Video Room Ready'}
              </h3>
              <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
                {activeApt.callClosed
                  ? 'Both doctor and patient have exited this consultation. Re-entry is disabled.'
                  : !canEnterVideo
                    ? `The Jitsi video call can only be opened when the prescribed appointment time (${activeApt.date} at ${activeApt.time}) arrives.`
                    : 'Click "Start Video Call" above to launch the live Jitsi room.'}
              </p>
            </div>
          )}

          {/* Synchronized Live Teleconsultation Chat */}
          <div className="dashboard-card" style={{ padding: 0, overflow: 'hidden', height: '300px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '10px 14px', backgroundColor: 'var(--color-bg-card-alt)', borderBottom: '1px solid var(--color-border)', fontSize: '0.85rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Live Teleconsultation Chat</span>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                {call.remotePeer ? `${call.remotePeer.name} connected` : 'Synced via Supabase Realtime'}
              </span>
            </div>
            <div style={{ flex: 1, padding: '10px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {call.chatMessages.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', textAlign: 'center', margin: 'auto' }}>
                  Start the call or send a message — messages sync in real time with {activeApt.patientName}.
                </div>
              ) : (
                call.chatMessages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.senderRole === 'doctor' ? 'flex-end' : 'flex-start',
                      backgroundColor: m.senderRole === 'doctor' ? 'var(--color-primary)' : 'var(--color-bg-card-alt)',
                      color: m.senderRole === 'doctor' ? '#ffffff' : 'var(--color-text-body)',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      maxWidth: '85%',
                      fontSize: '0.82rem',
                    }}
                  >
                    <div style={{ fontSize: '0.68rem', opacity: 0.78, marginBottom: '2px' }}>
                      {m.senderName}
                    </div>
                    <div>{m.text}</div>
                    <div style={{ fontSize: '0.68rem', opacity: 0.7, textAlign: 'right', marginTop: '2px' }}>
                      {m.time}
                    </div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: '6px', padding: '8px', borderTop: '1px solid var(--color-border)' }}>
              <input
                type="text"
                className="form-input"
                placeholder="Type message or clinical instruction..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                style={{ fontSize: '0.82rem', padding: '6px 10px' }}
              />
              <button type="submit" className="btn btn-primary" style={{ padding: '6px 12px' }} aria-label="Send message">
                <SendIcon size={14} />
              </button>
            </form>
          </div>

          {/* Patient-filtered Shared Lab Documents & Clinical Flags */}
          <div className="dashboard-card" style={{ padding: '1rem' }}>
            {patientProfile && (
              <div
                style={{
                  marginBottom: '10px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  border: '1px solid var(--color-border)',
                  fontSize: '0.78rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div>
                  <strong>Allergies:</strong>{' '}
                  <span style={{ color: (patientProfile.allergies ?? []).length > 0 ? '#b91c1c' : 'var(--color-text-muted)' }}>
                    {(patientProfile.allergies ?? []).length > 0 ? (patientProfile.allergies ?? []).join(', ') : 'None'}
                  </span>
                </div>
                <div>
                  <strong>Chronic Conditions:</strong>{' '}
                  <span style={{ color: (patientProfile.chronicConditions ?? []).length > 0 ? '#92400e' : 'var(--color-text-muted)' }}>
                    {(patientProfile.chronicConditions ?? []).length > 0 ? (patientProfile.chronicConditions ?? []).join(', ') : 'None'}
                  </span>
                </div>
              </div>
            )}

            <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 8px' }}>
              Patient&apos;s Past Medical Records ({patientRecords.length})
            </h4>
            {patientRecords.length === 0 ? (
              <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: 0 }}>
                No medical records shared by {activeApt.patientName} yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {patientRecords.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '8px 10px',
                      backgroundColor: 'var(--color-bg-card-alt)',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <div>
                        <strong>📄 {r.title || r.fileName}</strong>
                        <div style={{ color: 'var(--color-text-muted)', fontSize: '0.72rem' }}>
                          {r.type}
                          {r.fileName && r.fileName !== r.title ? ` • ${r.fileName}` : ''}
                          {' • '}
                          {r.doctorName} • {r.date}
                        </div>
                      </div>
                      {r.fileUrl && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={openingRecordId === r.id}
                          onClick={() => void handlePreviewRecord(r.id, r.fileUrl)}
                          style={{ color: 'var(--color-primary)', fontWeight: 600, padding: '2px 8px', fontSize: '0.76rem' }}
                        >
                          {openingRecordId === r.id ? 'Opening...' : 'Preview'}
                        </button>
                      )}
                    </div>
                    {r.interpretation?.summary && (
                      <div style={{ marginTop: '4px', color: 'var(--color-text-body)', fontSize: '0.76rem' }}>
                        {r.interpretation.summary}
                      </div>
                    )}
                    {r.interpretation && r.interpretation.findings.length > 0 && (
                      <div style={{ marginTop: '2px', color: 'var(--color-text-muted)', fontSize: '0.74rem' }}>
                        Findings: {r.interpretation.findings.join(' • ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Clinical Notes & Prescription Editor */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Clinical Notes (SOAP Format) */}
          <div className="dashboard-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', margin: 0 }}>
                Clinical Consultation Notes (SOAP Protocol)
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isDraftingSoap}
                onClick={() => void handleDraftSoapWithAi()}
                style={{ fontSize: '0.78rem', padding: '5px 10px', gap: '5px' }}
                title="Generate SOAP clinical note draft using Claude AI"
              >
                <SparklesIcon size={14} />
                <span>{isDraftingSoap ? 'Drafting SOAP...' : 'AI Draft SOAP'}</span>
              </button>
            </div>
            <textarea
              className="form-input"
              rows={5}
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              style={{ fontSize: '0.88rem', lineHeight: 1.5, fontFamily: 'inherit' }}
            />
          </div>

          {/* E-Prescription Builder */}
          <div className="dashboard-card">
            <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', marginBottom: '10px' }}>
              Electronic Prescription Builder
            </h3>

            {/* Diagnosis */}
            <div style={{ marginBottom: '1rem' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Clinical Diagnosis:</label>
              <input
                type="text"
                className="form-input"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
              />
            </div>

            {/* Existing Prescribed Medicines Table */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Medications List:</label>
              <div className="responsive-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Medicine Name</th>
                      <th>Dose</th>
                      <th>Frequency</th>
                      <th>Duration</th>
                      <th>Instructions</th>
                      <th style={{ textAlign: 'right' }}>Remove</th>
                    </tr>
                  </thead>
                  <tbody>
                    {medicines.map((med, idx) => (
                      <tr key={idx}>
                        <td><strong>{med.name}</strong></td>
                        <td>{med.dosage}</td>
                        <td>{med.frequency}</td>
                        <td>{med.duration}</td>
                        <td>{med.instructions}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => handleRemoveMedicine(idx)}
                            style={{ color: 'var(--color-rose)', padding: '2px 6px' }}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Add Medicine Inline Form */}
            <div
              style={{
                backgroundColor: 'var(--color-bg-card-alt)',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid var(--color-border)',
              }}
            >
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                Add New Drug to Prescription:
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', marginTop: '6px' }}>
                <input
                  type="text"
                  placeholder="Medicine name (e.g. Azithromycin 500mg)..."
                  className="form-input"
                  value={newMedName}
                  onChange={(e) => setNewMedName(e.target.value)}
                  style={{ gridColumn: 'span 2' }}
                />
                <input
                  type="text"
                  placeholder="Dose (1 tab)"
                  className="form-input"
                  value={newMedDose}
                  onChange={(e) => setNewMedDose(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Freq (Once daily)"
                  className="form-input"
                  value={newMedFreq}
                  onChange={(e) => setNewMedFreq(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Duration (5 days)"
                  className="form-input"
                  value={newMedDuration}
                  onChange={(e) => setNewMedDuration(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Instructions"
                  className="form-input"
                  value={newMedInstruct}
                  onChange={(e) => setNewMedInstruct(e.target.value)}
                />
              </div>

              <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>Quick Freq:</span>
                  {['1+0+1', '1+1+1', '1+0+0', '0+0+1', 'Twice daily'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`filter-btn-pill ${newMedFreq === preset ? 'active' : ''}`}
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      onClick={() => setNewMedFreq(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleAddMedicine}
                  disabled={!newMedName.trim()}
                  style={{ fontSize: '0.8rem', gap: '4px' }}
                >
                  <PlusIcon size={14} />
                  <span>Add to Rx</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export const DoctorConsultation = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const {
    currentDoctor,
    appointments,
    saveClinicalNotes,
    completeConsultation,
    updateAppointmentStatus,
    enterConsultationCall,
    heartbeatConsultationCall,
    leaveConsultationCall,
    uploadCallScreenshot,
    getMedicalRecordDownloadUrl,
    medicalRecords,
    patients = [],
    syncPatientsFromSupabase,
  } = useApp()

  useEffect(() => {
    void syncPatientsFromSupabase?.()
  }, [syncPatientsFromSupabase])

  const docAppointments = useMemo(() => {
    if (!currentDoctor) return []
    const list = appointments.filter((a) => a.doctorId === currentDoctor.id)
    const priority: Record<string, number> = {
      IN_PROGRESS: 0,
      UPCOMING: 1,
      RESCHEDULED: 2,
      COMPLETED: 3,
      CANCELLED: 4,
      NO_SHOW: 5,
    }
    return [...list].sort((a, b) => {
      const diff = (priority[a.status] ?? 9) - (priority[b.status] ?? 9)
      if (diff !== 0) return diff
      return `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
    })
  }, [appointments, currentDoctor])

  const paramAptId = searchParams.get('appointmentId')
  const autoStartParam = searchParams.get('autostart') === '1'
  const [selectedAptId, setSelectedAptId] = useState<string | null>(paramAptId)

  const activeApt = useMemo(() => {
    if (!docAppointments.length) return undefined
    if (paramAptId) {
      const matched = docAppointments.find((a) => a.id === paramAptId || a.customId === paramAptId)
      if (matched) return matched
    }
    if (selectedAptId) {
      const matched = docAppointments.find((a) => a.id === selectedAptId)
      if (matched) return matched
    }
    return (
      docAppointments.find(
        (a) => a.status === 'IN_PROGRESS' || a.status === 'UPCOMING' || a.status === 'RESCHEDULED'
      ) || docAppointments[0]
    )
  }, [docAppointments, paramAptId, selectedAptId])

  if (!activeApt) {
    return (
      <div className="dashboard-card">
        <p>No active consultations scheduled.</p>
      </div>
    )
  }

  return (
    <DoctorConsultationWorkspace
      key={`${activeApt.id}-${autoStartParam ? 'auto' : 'manual'}`}
      activeApt={activeApt}
      docAppointments={docAppointments}
      doctorId={currentDoctor?.id || 'doctor-host'}
      doctorName={currentDoctor?.name || 'Physician'}
      patientProfile={patients.find((p) => p.id === activeApt.patientId) || null}
      medicalRecords={medicalRecords}
      autoStart={autoStartParam}
      onSelectAppointment={(aptId) => {
        setSelectedAptId(aptId)
        setSearchParams({ appointmentId: aptId })
      }}
      saveClinicalNotes={saveClinicalNotes}
      completeConsultation={completeConsultation}
      updateAppointmentStatus={updateAppointmentStatus}
      enterConsultationCall={enterConsultationCall}
      heartbeatConsultationCall={heartbeatConsultationCall}
      leaveConsultationCall={leaveConsultationCall}
      uploadCallScreenshot={uploadCallScreenshot}
      getMedicalRecordDownloadUrl={getMedicalRecordDownloadUrl}
    />
  )
}
