import { useState, useMemo, useEffect } from 'react'
import {
  UsersIcon,
  SearchIcon,
  CloseIcon,
  FileTextIcon,
  DownloadIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import type { PatientProfile } from '../../types/models'

export const DoctorPatients = () => {
  const { language } = useLanguage()
  const {
    currentDoctor,
    appointments,
    patients,
    medicalRecords = [],
    getMedicalRecordDownloadUrl,
    syncPatientsFromSupabase,
  } = useApp()

  useEffect(() => {
    void syncPatientsFromSupabase?.()
  }, [syncPatientsFromSupabase])

  const [searchTerm, setSearchTerm] = useState('')
  const [selectedPatient, setSelectedPatient] = useState<PatientProfile | null>(null)
  const [openingRecordId, setOpeningRecordId] = useState<string | null>(null)

  // Find all patient IDs that have appointments with currentDoctor
  const assignedPatientIds = useMemo(() => {
    if (!currentDoctor) return []
    const ids = new Set<string>()
    appointments.forEach((a) => {
      if (a.doctorId === currentDoctor.id) {
        ids.add(a.patientId)
      }
    })
    return Array.from(ids)
  }, [appointments, currentDoctor])

  // Filter patients list to only assigned patients
  const assignedPatients = useMemo(() => {
    return patients.filter((p) => assignedPatientIds.includes(p.id))
  }, [patients, assignedPatientIds])

  // Search filter
  const filteredPatients = useMemo(() => {
    return assignedPatients.filter((p) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesName = p.name.toLowerCase().includes(q) || p.nameBn.includes(q)
        const matchesId = p.id.toLowerCase().includes(q) || (p.customId || '').toLowerCase().includes(q)
        const matchesPhone = p.phone.includes(q)
        const matchesEmail = p.email.toLowerCase().includes(q)
        if (!matchesName && !matchesId && !matchesPhone && !matchesEmail) return false
      }
      return true
    })
  }, [assignedPatients, searchTerm])

  // Patient's appointments with this doctor
  const patientHistory = useMemo(() => {
    if (!selectedPatient || !currentDoctor) return []
    return appointments.filter(
      (a) => a.doctorId === currentDoctor.id && a.patientId === selectedPatient.id
    )
  }, [appointments, currentDoctor, selectedPatient])

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          {language === 'bn' ? 'নিযুক্ত রোগীদের তালিকা' : 'My Assigned Patients'}
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          {language === 'bn'
            ? 'আপনার সাথে টেলিমেডিসিন পরামর্শে অংশ নেওয়া রোগীদের রেকর্ড ও ক্লিনিক্যাল প্রোফাইল।'
            : 'Patients who have scheduled or completed telehealth visits with you.'}
        </span>
      </div>

      {/* Search Bar */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div className="input-with-icon" style={{ maxWidth: '400px' }}>
          <SearchIcon size={18} className="input-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Search assigned patient by name, phone, or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Patients Table */}
      <div className="dashboard-card">
        {filteredPatients.length > 0 ? (
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Patient ID</th>
                  <th>Patient Name</th>
                  <th>Contact Information</th>
                  <th>Age / Blood</th>
                  <th>Total Visits with You</th>
                  <th>Allergies & Alerts</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((pat) => {
                  const visitCount = currentDoctor
                    ? appointments.filter(
                        (a) => a.doctorId === currentDoctor.id && a.patientId === pat.id
                      ).length
                    : 0

                  return (
                    <tr key={pat.id}>
                      <td><strong>{formatDisplayId(pat.customId, pat.id, 'Patient')}</strong></td>
                      <td>
                        <strong>{language === 'bn' ? pat.nameBn : pat.name}</strong>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.82rem' }}>{pat.phone}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{pat.email}</div>
                      </td>
                      <td>
                        {pat.age > 0 ? `${pat.age} yrs` : '—'} • <strong style={{ color: 'var(--color-rose)' }}>{pat.bloodGroup || '—'}</strong>
                      </td>
                      <td>
                        <strong>{visitCount}</strong> consultation(s)
                      </td>
                      <td>
                        {(pat.allergies ?? []).length > 0 ? (
                          <span style={{ color: '#b91c1c', fontSize: '0.8rem', fontWeight: 600 }}>
                            ⚠️ {(pat.allergies ?? []).join(', ')}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem' }}>None</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setSelectedPatient(pat)}
                          style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        >
                          View History
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state-box">
            <UsersIcon size={40} className="empty-state-icon" />
            <p>No assigned patients found matching criteria.</p>
          </div>
        )}
      </div>

      {/* Patient History Modal */}
      {selectedPatient && (
        <div className="modal-overlay" onClick={() => setSelectedPatient(null)}>
          <div className="modal-dialog modal-dialog-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">
                  Patient Clinical Profile — {selectedPatient.name}
                </h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  ID: {formatDisplayId(selectedPatient.customId, selectedPatient.id, 'Patient')} • Registered: {selectedPatient.joinedDate}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSelectedPatient(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Demographics & Clinical Alerts */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '12px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '14px',
                  borderRadius: '10px',
                  fontSize: '0.85rem',
                }}
              >
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Age & Gender:</span>
                  <div><strong>{selectedPatient.age > 0 ? `${selectedPatient.age} yrs` : '—'} • {selectedPatient.gender}</strong></div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Blood Group:</span>
                  <div><strong style={{ color: 'var(--color-rose)' }}>{selectedPatient.bloodGroup}</strong></div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Emergency Contact:</span>
                  <div><strong>{selectedPatient.emergencyContact.name} ({selectedPatient.emergencyContact.relationship})</strong></div>
                  <div style={{ fontSize: '0.75rem' }}>{selectedPatient.emergencyContact.phone}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Known Allergies:</span>
                  <div style={{ color: (selectedPatient.allergies ?? []).length > 0 ? '#b91c1c' : undefined, fontWeight: (selectedPatient.allergies ?? []).length > 0 ? 600 : undefined }}>
                    {(selectedPatient.allergies ?? []).length > 0 ? (selectedPatient.allergies ?? []).join(', ') : 'None'}
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Chronic Conditions:</span>
                  <div>{(selectedPatient.chronicConditions ?? []).join(', ') || 'None'}</div>
                </div>
              </div>

              {/* Consultation History with this Doctor */}
              <div>
                <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-title)', display: 'block', marginBottom: '8px' }}>
                  Consultation History with {currentDoctor?.name || 'Doctor'}:
                </strong>

                <div className="responsive-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Complaint</th>
                        <th>Clinical Notes</th>
                        <th>Prescription</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {patientHistory.map((apt) => (
                        <tr key={apt.id}>
                          <td><strong>{apt.date}</strong> at {apt.time}</td>
                          <td>{apt.reasonForVisit}</td>
                          <td style={{ maxWidth: '240px', fontSize: '0.82rem' }}>
                            {apt.notes || '—'}
                          </td>
                          <td>
                            {apt.prescription ? (
                              <span style={{ color: 'var(--color-secondary)', fontWeight: 600, fontSize: '0.8rem' }}>
                                ✓ {apt.prescription.diagnosis}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td><span className="badge-status badge-completed">{apt.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Uploaded Lab Reports & Past Prescriptions */}
              <div>
                <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-title)', display: 'block', marginBottom: '8px' }}>
                  Past Medical Records & Lab Reports ({medicalRecords.filter((r) => r.patientId === selectedPatient.id).length}):
                </strong>
                {medicalRecords.filter((r) => r.patientId === selectedPatient.id).length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                    No uploaded lab reports or prior medical records for {selectedPatient.name}.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {medicalRecords
                      .filter((r) => r.patientId === selectedPatient.id)
                      .map((rec) => (
                        <div
                          key={rec.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            border: '1px solid var(--color-border)',
                            backgroundColor: 'var(--color-bg-card)',
                            fontSize: '0.82rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <FileTextIcon size={14} className="text-teal" />
                              <strong>{rec.title}</strong>
                              <span style={{ color: 'var(--color-text-muted)' }}>({rec.type} • {rec.date})</span>
                            </div>
                            {rec.fileUrl && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={openingRecordId === rec.id}
                                onClick={async () => {
                                  setOpeningRecordId(rec.id)
                                  try {
                                    const url = await getMedicalRecordDownloadUrl(rec.fileUrl!)
                                    if (url) window.open(url, '_blank', 'noopener,noreferrer')
                                  } finally {
                                    setOpeningRecordId(null)
                                  }
                                }}
                                style={{ gap: '4px' }}
                              >
                                <DownloadIcon size={12} />
                                <span>{openingRecordId === rec.id ? 'Opening...' : 'Open'}</span>
                              </button>
                            )}
                          </div>
                          {rec.interpretation?.summary && (
                            <div style={{ marginTop: '4px', color: 'var(--color-text-body)' }}>
                              {rec.interpretation.summary}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedPatient(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
