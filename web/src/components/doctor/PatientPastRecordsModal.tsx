import { useEffect, useState } from 'react'
import { CloseIcon, DownloadIcon, FileTextIcon } from '../Icons'
import type { Appointment, MedicalRecordItem, PatientProfile } from '../../types/models'

interface PatientPastRecordsModalProps {
  patientId: string
  patientName: string
  patientProfile?: PatientProfile | null
  records: MedicalRecordItem[]
  pastConsultations: Appointment[]
  getMedicalRecordDownloadUrl: (fileUrl: string) => Promise<string>
  onClose: () => void
}

/**
 * Modal allowing an attending doctor to review a patient's allergies,
 * chronic conditions, uploaded lab/imaging/prescription records, and past
 * completed consultation notes before or during an upcoming appointment.
 */
export function PatientPastRecordsModal({
  patientId,
  patientName,
  patientProfile,
  records,
  pastConsultations,
  getMedicalRecordDownloadUrl,
  onClose,
}: PatientPastRecordsModalProps) {
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const patientRecords = records.filter((r) => r.patientId === patientId)
  const completedVisits = pastConsultations.filter(
    (a) => a.patientId === patientId && a.status === 'COMPLETED'
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleOpenFile = async (rec: MedicalRecordItem) => {
    if (!rec.fileUrl) return
    setErrorMsg(null)
    setOpeningId(rec.id)
    try {
      const url = await getMedicalRecordDownloadUrl(rec.fileUrl)
      if (!url) {
        setErrorMsg('Unable to generate secure file link.')
        return
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open record file.')
    } finally {
      setOpeningId(null)
    }
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Past Medical Records — ${patientName}`}
      onClick={onClose}
    >
      <div
        className="modal-dialog modal-dialog-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h3 className="modal-title">Past Medical Records — {patientName}</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              {patientRecords.length} document(s) • {completedVisits.length} completed consultation(s)
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close patient medical records"
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            maxHeight: '72vh',
            overflowY: 'auto',
          }}
        >
          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                backgroundColor: '#fee2e2',
                color: '#991b1b',
                fontSize: '0.82rem',
              }}
            >
              {errorMsg}
            </div>
          )}

          {patientProfile && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: '10px',
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: 'var(--color-bg-card-alt)',
                border: '1px solid var(--color-border)',
                fontSize: '0.83rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                  Age & Gender
                </div>
                <strong>
                  {patientProfile.age > 0 ? `${patientProfile.age} yrs` : '—'} •{' '}
                  {patientProfile.gender}
                </strong>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                  Blood Group
                </div>
                <strong style={{ color: 'var(--color-rose)' }}>
                  {patientProfile.bloodGroup || '—'}
                </strong>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                  Known Allergies
                </div>
                <strong style={{ color: (patientProfile.allergies ?? []).length > 0 ? '#b91c1c' : undefined }}>
                  {(patientProfile.allergies ?? []).length > 0
                    ? (patientProfile.allergies ?? []).join(', ')
                    : 'None'}
                </strong>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                  Chronic Conditions
                </div>
                <strong>
                  {(patientProfile.chronicConditions ?? []).length > 0
                    ? (patientProfile.chronicConditions ?? []).join(', ')
                    : 'None'}
                </strong>
              </div>
            </div>
          )}

          <div>
            <strong
              style={{
                display: 'block',
                fontSize: '0.92rem',
                color: 'var(--color-text-title)',
                marginBottom: '8px',
              }}
            >
              Uploaded Reports & Past Prescriptions ({patientRecords.length})
            </strong>

            {patientRecords.length === 0 ? (
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  color: 'var(--color-text-muted)',
                  fontSize: '0.83rem',
                }}
              >
                No medical records uploaded or issued for {patientName} yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {patientRecords.map((rec) => (
                  <div
                    key={rec.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--color-border)',
                      backgroundColor: 'var(--color-bg-card)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FileTextIcon size={17} className="text-teal" />
                        <div>
                          <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                            {rec.title}
                          </strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {rec.type} • {rec.doctorName} • {rec.date} ({rec.fileSize})
                          </div>
                        </div>
                      </div>
                      {rec.fileUrl && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={openingId === rec.id}
                          onClick={() => void handleOpenFile(rec)}
                          style={{ gap: '5px' }}
                        >
                          <DownloadIcon size={13} />
                          <span>{openingId === rec.id ? 'Opening...' : 'Open File'}</span>
                        </button>
                      )}
                    </div>

                    {rec.interpretation && (
                      <div
                        style={{
                          marginTop: '8px',
                          paddingTop: '8px',
                          borderTop: '1px dashed var(--color-border)',
                          fontSize: '0.81rem',
                          color: 'var(--color-text-body)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px',
                        }}
                      >
                        {rec.interpretation.summary && (
                          <div>
                            <strong>Summary:</strong> {rec.interpretation.summary}
                          </div>
                        )}
                        {rec.interpretation.findings.length > 0 && (
                          <div>
                            <strong>Findings:</strong> {rec.interpretation.findings.join(' • ')}
                          </div>
                        )}
                        {rec.interpretation.medicines.length > 0 && (
                          <div>
                            <strong>Medicines:</strong>{' '}
                            {rec.interpretation.medicines
                              .map((m) => `${m.name} (${m.dosage}, ${m.frequency})`)
                              .join('; ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {completedVisits.length > 0 && (
            <div>
              <strong
                style={{
                  display: 'block',
                  fontSize: '0.92rem',
                  color: 'var(--color-text-title)',
                  marginBottom: '8px',
                }}
              >
                Past Completed Consultations ({completedVisits.length})
              </strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {completedVisits.map((apt) => (
                  <div
                    key={apt.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--color-bg-card-alt)',
                      border: '1px solid var(--color-border)',
                      fontSize: '0.81rem',
                    }}
                  >
                    <div style={{ fontWeight: 700, color: 'var(--color-text-title)' }}>
                      {apt.date} at {apt.time} • {apt.doctorName}
                    </div>
                    <div style={{ color: 'var(--color-text-muted)', marginTop: '2px' }}>
                      Reason: {apt.reasonForVisit}
                    </div>
                    {apt.notes && (
                      <div style={{ marginTop: '4px' }}>
                        <strong>Notes:</strong> {apt.notes}
                      </div>
                    )}
                    {apt.prescription && (
                      <div style={{ marginTop: '4px', color: 'var(--color-secondary)', fontWeight: 600 }}>
                        Rx Diagnosis: {apt.prescription.diagnosis}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
