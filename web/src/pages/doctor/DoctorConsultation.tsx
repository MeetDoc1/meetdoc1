import { useState } from 'react'
import {
  VideoIcon,
  MicIcon,
  MicOffIcon,
  CameraOffIcon,
  PhoneOffIcon,
  SendIcon,
  CheckCircleIcon,
  PlusIcon,
  TrashIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'

export const DoctorConsultation = () => {
  const {
    currentDoctor,
    appointments,
    saveClinicalNotes,
    completeConsultation,
    medicalRecords,
  } = useApp()

  // Find active appointment or upcoming appointment for this doctor
  const docAppointments = currentDoctor
    ? appointments.filter((a) => a.doctorId === currentDoctor.id)
    : []
  const activeApt =
    docAppointments.find((a) => a.status === 'IN_PROGRESS' || a.status === 'UPCOMING' || a.status === 'RESCHEDULED') ||
    docAppointments[0]

  // Consultation in-call state
  const [isInCall, setIsInCall] = useState(true)
  const [micMuted, setMicMuted] = useState(false)
  const [camOff, setCamOff] = useState(false)

  // Clinical Notes Editor state (SOAP)
  const [clinicalNotes, setClinicalNotes] = useState(
    activeApt?.notes ||
      'Patient reports 3-day history of low-grade fever and dry cough. No shortness of breath. Chest clear upon observation. Normal vocal resonance. Advised rest, hydration, and antipyretic.'
  )

  // Prescription Builder state
  const [diagnosis, setDiagnosis] = useState(activeApt?.prescription?.diagnosis || 'Acute Viral Pharyngitis')
  const [medicines, setMedicines] = useState<
    Array<{
      name: string
      dosage: string
      frequency: string
      duration: string
      instructions: string
      instructionsBn?: string
    }>
  >(
    activeApt?.prescription?.medicines || [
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
  )

  const [newMedName, setNewMedName] = useState('')
  const [newMedDose, setNewMedDose] = useState('1 tab')
  const [newMedFreq, setNewMedFreq] = useState('Twice daily')
  const [newMedDuration, setNewMedDuration] = useState('5 days')
  const [newMedInstruct, setNewMedInstruct] = useState('Take after meals')

  // In-session Chat messages
  const [chatMessages, setChatMessages] = useState<
    Array<{ sender: 'doc' | 'patient'; text: string; time: string }>
  >([
    {
      sender: 'patient',
      text: 'Good morning Doctor, can you hear me clearly?',
      time: '10:01 AM',
    },
    {
      sender: 'doc',
      text: 'Good morning Anisur! Yes, audio and video are crystal clear. Tell me about your fever.',
      time: '10:02 AM',
    },
  ])
  const [chatInput, setChatInput] = useState('')

  // Feedback notifications
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null)
  const [isCompleted, setIsCompleted] = useState(activeApt?.status === 'COMPLETED')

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

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    const msg = {
      sender: 'doc' as const,
      text: chatInput.trim(),
      time: 'Just now',
    }
    setChatMessages((prev) => [...prev, msg])
    setChatInput('')
  }

  const handleSaveNotes = async () => {
    if (!activeApt) return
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

  const handleCompleteConsultation = async () => {
    if (!activeApt) return
    const res = await completeConsultation(activeApt.id, clinicalNotes, {
      diagnosis,
      medicines,
      advice: 'Stay well-hydrated, monitor symptoms, and follow up if condition persists.',
    })
    if (!res.success) {
      setSaveFeedback(`Failed to complete consultation: ${res.error || 'Unknown error'}`)
      return
    }
    setIsCompleted(true)
    setIsInCall(false)
    setSaveFeedback('Consultation marked COMPLETED and e-prescription archived in Supabase.')
  }

  if (!activeApt) {
    return (
      <div className="dashboard-card">
        <p>No active consultations scheduled.</p>
      </div>
    )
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="role-badge-pill role-badge-doctor">Consultation Workspace</span>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              Room: {activeApt.meetingRoomId} (Simulated WebRTC)
            </span>
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '4px 0', color: 'var(--color-text-title)' }}>
            Patient: {activeApt.patientName} — {activeApt.id}
          </h2>
          <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            Scheduled: {activeApt.date} at {activeApt.time} ({activeApt.durationMinutes} mins) • Chief Complaint: {activeApt.reasonForVisit}
          </span>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '8px' }}>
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
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(360px, 460px) 1fr',
          gap: '1.5rem',
          alignItems: 'start',
        }}
      >
        {/* Left Column: Video Screen & Patient Chat */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Simulated Video Call Box */}
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '12px',
              border: '1px solid #1e293b',
              overflow: 'hidden',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            {/* Video Canvas Tiles */}
            <div
              style={{
                height: '240px',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                padding: '8px',
              }}
            >
              {/* Patient video tile */}
              <div
                style={{
                  backgroundColor: '#1e293b',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '50%',
                    backgroundColor: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.3rem',
                    fontWeight: 700,
                    marginBottom: '6px',
                  }}
                >
                  {activeApt.patientName.substring(0, 2).toUpperCase()}
                </div>
                <strong style={{ fontSize: '0.85rem' }}>{activeApt.patientName}</strong>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Patient Stream (HD)</span>
                <span
                  style={{
                    position: 'absolute',
                    bottom: '6px',
                    left: '6px',
                    backgroundColor: 'rgba(0,0,0,0.6)',
                    fontSize: '0.68rem',
                    padding: '2px 6px',
                    borderRadius: '4px',
                  }}
                >
                  Audio: Active
                </span>
              </div>

              {/* Doctor video tile */}
              <div
                style={{
                  backgroundColor: camOff ? '#090d16' : '#1e293b',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '50%',
                    background: 'var(--gradient-brand)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.3rem',
                    fontWeight: 700,
                    marginBottom: '6px',
                  }}
                >
                  {(currentDoctor?.name || 'DR').replace('Dr. ', '').substring(0, 2)}
                </div>
                <strong style={{ fontSize: '0.85rem' }}>You (Physician)</strong>
                <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>BMDC Verified Stream</span>
                <span
                  style={{
                    position: 'absolute',
                    bottom: '6px',
                    left: '6px',
                    backgroundColor: 'rgba(0,0,0,0.6)',
                    fontSize: '0.68rem',
                    padding: '2px 6px',
                    borderRadius: '4px',
                  }}
                >
                  {micMuted ? 'Mic: Muted' : 'Mic: Live'} • {camOff ? 'Cam: Off' : 'Cam: 1080p'}
                </span>
              </div>
            </div>

            {/* In-Call Controls */}
            <div
              style={{
                backgroundColor: '#090d16',
                padding: '10px',
                display: 'flex',
                justifyContent: 'center',
                gap: '12px',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                onClick={() => setMicMuted(!micMuted)}
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: micMuted ? '#e11d48' : '#334155',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title={micMuted ? 'Unmute' : 'Mute'}
              >
                {micMuted ? <MicOffIcon size={18} /> : <MicIcon size={18} />}
              </button>

              <button
                type="button"
                onClick={() => setCamOff(!camOff)}
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: camOff ? '#e11d48' : '#334155',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title={camOff ? 'Turn Cam On' : 'Turn Cam Off'}
              >
                {camOff ? <CameraOffIcon size={18} /> : <VideoIcon size={18} />}
              </button>

              <button
                type="button"
                onClick={() => setIsInCall(!isInCall)}
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: '#e11d48',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="End Consultation"
              >
                <PhoneOffIcon size={18} />
              </button>
            </div>
          </div>

          {/* Chat Panel */}
          <div className="dashboard-card" style={{ padding: 0, overflow: 'hidden', height: '320px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '10px 14px', backgroundColor: 'var(--color-bg-card-alt)', borderBottom: '1px solid var(--color-border)', fontSize: '0.85rem', fontWeight: 600 }}>
              Live Teleconsultation Chat
            </div>
            <div style={{ flex: 1, padding: '10px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    alignSelf: m.sender === 'doc' ? 'flex-end' : 'flex-start',
                    backgroundColor: m.sender === 'doc' ? 'var(--color-primary)' : 'var(--color-bg-card-alt)',
                    color: m.sender === 'doc' ? '#ffffff' : 'var(--color-text-body)',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    maxWidth: '85%',
                    fontSize: '0.82rem',
                  }}
                >
                  <div>{m.text}</div>
                  <div style={{ fontSize: '0.68rem', opacity: 0.7, textAlign: 'right', marginTop: '2px' }}>
                    {m.time}
                  </div>
                </div>
              ))}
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
              <button type="submit" className="btn btn-primary" style={{ padding: '6px 12px' }}>
                <SendIcon size={14} />
              </button>
            </form>
          </div>

          {/* Shared Records for Patient */}
          <div className="dashboard-card" style={{ padding: '1rem' }}>
            <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 8px' }}>
              Patient's Shared Lab Documents ({medicalRecords.length})
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {medicalRecords.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: '6px 10px',
                    backgroundColor: 'var(--color-bg-card-alt)',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>📄 {r.fileName}</span>
                  <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>Preview</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Clinical Notes & Prescription Editor */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Clinical Notes (SOAP Format) */}
          <div className="dashboard-card">
            <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', marginBottom: '8px' }}>
              Clinical Consultation Notes (SOAP Protocol)
            </h3>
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

              <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'flex-end' }}>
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
