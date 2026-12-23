import { useState, useMemo } from 'react'
import {
  UsersIcon,
  SearchIcon,
  CloseIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import type { PatientProfile } from '../../types/models'

export const DoctorPatients = () => {
  const { language } = useLanguage()
  const { currentDoctor, appointments, patients } = useApp()

  const [searchTerm, setSearchTerm] = useState('')
  const [selectedPatient, setSelectedPatient] = useState<PatientProfile | null>(null)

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
        const matchesPhone = p.phone.includes(q)
        const matchesEmail = p.email.toLowerCase().includes(q)
        if (!matchesName && !matchesPhone && !matchesEmail) return false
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
                      <td><strong>{pat.id}</strong></td>
                      <td>
                        <strong>{language === 'bn' ? pat.nameBn : pat.name}</strong>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.82rem' }}>{pat.phone}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{pat.email}</div>
                      </td>
                      <td>
                        {pat.age} yrs • <strong style={{ color: 'var(--color-rose)' }}>{pat.bloodGroup}</strong>
                      </td>
                      <td>
                        <strong>{visitCount}</strong> consultation(s)
                      </td>
                      <td>
                        {pat.allergies.length > 0 ? (
                          <span style={{ color: '#b91c1c', fontSize: '0.8rem', fontWeight: 600 }}>
                            ⚠️ {pat.allergies.join(', ')}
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
                  ID: {selectedPatient.id} • Registered: {selectedPatient.joinedDate}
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
                  <div><strong>{selectedPatient.age} yrs • {selectedPatient.gender}</strong></div>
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
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Chronic Conditions:</span>
                  <div>{selectedPatient.chronicConditions.join(', ') || 'None'}</div>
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
