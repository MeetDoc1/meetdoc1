import { useState, useMemo } from 'react'
import {
  SearchIcon,
  LockIcon,
  CloseIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import type { PatientProfile } from '../../types/models'

export const AdminPatients = () => {
  const { patients, appointments, updatePatientStatus } = useApp()

  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all')
  const [viewingPatient, setViewingPatient] = useState<PatientProfile | null>(null)

  const filteredPatients = useMemo(() => {
    return patients.filter((pat) => {
      if (statusFilter !== 'all' && pat.status !== statusFilter) return false
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesName = pat.name.toLowerCase().includes(q) || pat.nameBn.includes(q)
        const matchesId =
          pat.id.toLowerCase().includes(q) ||
          (pat.customId || '').toLowerCase().includes(q)
        const matchesPhone = pat.phone.includes(q)
        const matchesEmail = pat.email.toLowerCase().includes(q)
        if (!matchesName && !matchesId && !matchesPhone && !matchesEmail) return false
      }
      return true
    })
  }, [patients, statusFilter, searchTerm])

  return (
    <div>
      {/* Header & Privacy Notice */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          Patient Identity & Account Directory
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          Administrative user account management, contact verification, and active/suspension controls.
        </span>

        {/* Strict Medical Privacy Warning */}
        <div
          style={{
            marginTop: '10px',
            padding: '10px 14px',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.82rem',
            color: '#166534',
          }}
        >
          <LockIcon size={18} />
          <span>
            <strong>HIPAA Privacy Protocol:</strong> Administrative console enforces strict clinical boundary isolation. Confidential consultation notes, psychiatric reflections, and private patient lab documents are hidden from administrative staff.
          </span>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="input-with-icon" style={{ flex: 1, minWidth: '240px' }}>
            <SearchIcon size={18} className="input-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search patient by name, ID, phone number, or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className={`filter-btn-pill ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              All Accounts ({patients.length})
            </button>
            <button
              type="button"
              className={`filter-btn-pill ${statusFilter === 'active' ? 'active' : ''}`}
              onClick={() => setStatusFilter('active')}
            >
              Active
            </button>
            <button
              type="button"
              className={`filter-btn-pill ${statusFilter === 'suspended' ? 'active' : ''}`}
              onClick={() => setStatusFilter('suspended')}
            >
              Suspended
            </button>
          </div>
        </div>
      </div>

      {/* Patients Table */}
      <div className="dashboard-card">
        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Patient ID</th>
                <th>Name</th>
                <th>Contact Phone & Email</th>
                <th>Registered On</th>
                <th>Appointments</th>
                <th>Account Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPatients.map((pat) => {
                const aptCount = appointments.filter((a) => a.patientId === pat.id).length
                const isActive = pat.status === 'active'

                return (
                  <tr key={pat.id}>
                    <td><strong>{formatDisplayId(pat.customId, pat.id, 'Patient')}</strong></td>
                    <td>
                      <div>
                        <strong>{pat.name}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                          {pat.nameBn} • Age: {pat.age > 0 ? `${pat.age} yrs` : '—'}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem' }}>{pat.phone}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{pat.email}</div>
                    </td>
                    <td>{pat.joinedDate}</td>
                    <td>
                      <strong>{aptCount}</strong> visit(s)
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => updatePatientStatus(pat.id, isActive ? 'suspended' : 'active')}
                        style={{
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          backgroundColor: isActive ? '#dcfce7' : '#fee2e2',
                          color: isActive ? '#166534' : '#991b1b',
                        }}
                        title="Click to toggle account access"
                      >
                        {isActive ? 'Active' : 'Suspended'}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setViewingPatient(pat)}
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                      >
                        Administrative View
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient Administrative View Modal */}
      {viewingPatient && (
        <div className="modal-overlay" onClick={() => setViewingPatient(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Patient Account Details — {viewingPatient.name}
              </h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setViewingPatient(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                className="responsive-modal-grid"
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                }}
              >
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Patient ID:</span>
                  <div><strong>{formatDisplayId(viewingPatient.customId, viewingPatient.id, 'Patient')}</strong></div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Registration Date:</span>
                  <div>{viewingPatient.joinedDate}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Phone:</span>
                  <div>{viewingPatient.phone}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Email:</span>
                  <div>{viewingPatient.email}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Age:</span>
                  <div><strong>{viewingPatient.age > 0 ? `${viewingPatient.age} yrs` : '—'}</strong></div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Gender:</span>
                  <div style={{ textTransform: 'capitalize' }}>{viewingPatient.gender || '—'}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Blood Group:</span>
                  <div>{viewingPatient.bloodGroup || '—'}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Address:</span>
                  <div>{viewingPatient.address || '—'}</div>
                </div>
              </div>

              {/* Privacy redaction placeholder */}
              <div
                style={{
                  backgroundColor: 'var(--color-bg-card-alt)',
                  padding: '14px',
                  borderRadius: '8px',
                  border: '1px dashed var(--color-border)',
                  textAlign: 'center',
                  color: 'var(--color-text-muted)',
                  fontSize: '0.82rem',
                }}
              >
                <LockIcon size={22} style={{ margin: '0 auto 6px', color: 'var(--color-text-muted)' }} />
                <strong>Clinical Notes Redacted per Privacy Law</strong>
                <p style={{ margin: '4px 0 0' }}>
                  Administrators have access to billing and account statuses only. Detailed physician consultation notes and prescription records remain strictly between patient and attending doctor.
                </p>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewingPatient(null)}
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
