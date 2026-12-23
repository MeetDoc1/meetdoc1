import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  SearchIcon,
  PlusIcon,
  CloseIcon,
  EditIcon,
  StarIcon,
  ExternalLinkIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'
import type { Doctor } from '../../types/doctor'
import type { DoctorApplicationItem } from '../../types/models'

export const AdminDoctors = () => {
  const {
    doctors,
    doctorApplications,
    addDoctor,
    approveDoctorApplication,
    rejectDoctorApplication,
    updateDoctor,
    toggleDoctorStatus,
    toggleDoctorVerification,
  } = useApp()

  const [activeTab, setActiveTab] = useState<'doctors' | 'requests'>('doctors')
  const [requestStatusFilter, setRequestStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedSpecialty, setSelectedSpecialty] = useState('all')

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null)
  const [approvingApp, setApprovingApp] = useState<DoctorApplicationItem | null>(null)
  const [approveFee, setApproveFee] = useState<number>(800)
  const [rejectingApp, setRejectingApp] = useState<DoctorApplicationItem | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // New Doctor Form State
  const [newName, setNewName] = useState('')
  const [newNameBn, setNewNameBn] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newGender, setNewGender] = useState<'male' | 'female'>('male')
  const [newDegrees, setNewDegrees] = useState('MBBS, FCPS')
  const [newSpecialty, setNewSpecialty] = useState('Family Medicine & Primary Care')
  const [newFee, setNewFee] = useState(800)
  const [newAffiliation, setNewAffiliation] = useState('Dhaka Medical College & Hospital')
  const [newBmdc, setNewBmdc] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const pendingApplicationsCount = useMemo(
    () => doctorApplications.filter((a) => a.status === 'PENDING').length,
    [doctorApplications]
  )

  const filteredApplications = useMemo(() => {
    return doctorApplications.filter((app) => {
      if (requestStatusFilter !== 'ALL' && app.status !== requestStatusFilter) {
        return false
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesName = app.fullName.toLowerCase().includes(q)
        const matchesEmail = app.email.toLowerCase().includes(q)
        const matchesBmdc = app.bmdcRegNumber.toLowerCase().includes(q)
        const matchesSpec = app.specialty.toLowerCase().includes(q)
        if (!matchesName && !matchesEmail && !matchesBmdc && !matchesSpec) return false
      }
      return true
    })
  }, [doctorApplications, requestStatusFilter, searchTerm])

  const handleApproveApplication = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!approvingApp) return
    setActionBanner(null)
    setIsSubmitting(true)
    const res = await approveDoctorApplication(approvingApp.id, Number(approveFee))
    setIsSubmitting(false)
    if (!res.success) {
      setActionBanner({ type: 'error', text: res.error || 'Failed to approve doctor application.' })
      return
    }
    setActionBanner({
      type: 'success',
      text: `${approvingApp.fullName} has been approved and added to Active Doctors.`,
    })
    setApprovingApp(null)
  }

  const handleRejectApplication = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectingApp) return
    setActionBanner(null)
    setIsSubmitting(true)
    const res = await rejectDoctorApplication(rejectingApp.id, rejectReason)
    setIsSubmitting(false)
    if (!res.success) {
      setActionBanner({ type: 'error', text: res.error || 'Failed to reject doctor application.' })
      return
    }
    setActionBanner({
      type: 'success',
      text: `${rejectingApp.fullName}'s registration request has been marked as rejected.`,
    })
    setRejectingApp(null)
    setRejectReason('')
  }

  // Filtered doctors
  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesName = doc.name.toLowerCase().includes(q) || doc.nameBn.includes(q)
        const matchesId = doc.id.toLowerCase().includes(q) || (doc.customId || '').toLowerCase().includes(q)
        const matchesBmdc = doc.bmdcRegNumber?.toLowerCase().includes(q)
        if (!matchesName && !matchesId && !matchesBmdc) return false
      }
      if (selectedSpecialty !== 'all' && !doc.specialty.toLowerCase().includes(selectedSpecialty.toLowerCase())) {
        return false
      }
      return true
    })
  }, [doctors, searchTerm, selectedSpecialty])

  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 8 || !newBmdc.trim()) {
      setFormError('Please provide name, email, BMDC number, and an initial password (min 8 characters).')
      return
    }

    setIsSubmitting(true)
    const res = await addDoctor({
      email: newEmail.trim(),
      password: newPassword,
      fullName: newName.trim(),
      fullNameBn: (newNameBn || newName).trim(),
      bmdcRegNumber: newBmdc.trim(),
      degrees: newDegrees.trim(),
      specialty: newSpecialty,
      consultationFee: Number(newFee),
      affiliation: newAffiliation.trim(),
      gender: newGender,
    })
    setIsSubmitting(false)

    if (!res.success) {
      setFormError(res.error || 'Failed to provision doctor account in Supabase.')
      return
    }

    setShowAddModal(false)
    setNewName('')
    setNewNameBn('')
    setNewEmail('')
    setNewPassword('')
    setNewBmdc('')
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingDoctor) return
    setFormError(null)
    setIsSubmitting(true)
    const res = await updateDoctor(editingDoctor.id, editingDoctor)
    setIsSubmitting(false)
    if (!res.success) {
      setFormError(res.error || 'Failed to update doctor in Supabase.')
      return
    }
    setEditingDoctor(null)
  }

  return (
    <div>
      {/* Title & Add Doctor */}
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
            Doctor Provider Management
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            Admin provisioning, BMDC credential verification, consultation fee configuration, and status controls.
          </span>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowAddModal(true)}
          style={{ gap: '6px' }}
        >
          <PlusIcon size={16} />
          <span>Provision New Doctor</span>
        </button>
      </div>

      {/* Tabs: Active Doctors vs Pending Requests */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <button
          type="button"
          className={`btn ${activeTab === 'doctors' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => {
            setActiveTab('doctors')
            setActionBanner(null)
          }}
        >
          Active Doctors ({doctors.length})
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'requests' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => {
            setActiveTab('requests')
            setActionBanner(null)
          }}
          style={{ gap: '8px' }}
        >
          <span>Pending Requests</span>
          <span
            style={{
              padding: '1px 8px',
              borderRadius: '9999px',
              fontSize: '0.75rem',
              fontWeight: 700,
              backgroundColor: pendingApplicationsCount > 0 ? '#ef4444' : 'rgba(100,116,139,0.2)',
              color: pendingApplicationsCount > 0 ? '#ffffff' : 'inherit',
            }}
          >
            {pendingApplicationsCount}
          </span>
        </button>
      </div>

      {actionBanner && (
        <div
          role={actionBanner.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '12px 14px',
            borderRadius: '10px',
            marginBottom: '1rem',
            fontSize: '0.88rem',
            fontWeight: 500,
            backgroundColor: actionBanner.type === 'error' ? '#fee2e2' : '#dcfce7',
            color: actionBanner.type === 'error' ? '#991b1b' : '#166534',
          }}
        >
          {actionBanner.text}
        </div>
      )}

      {/* Filter and Search */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="input-with-icon" style={{ flex: 1, minWidth: '240px' }}>
            <SearchIcon size={18} className="input-icon" />
            <input
              type="text"
              className="search-input"
              placeholder={
                activeTab === 'doctors'
                  ? 'Search doctor by name, BMDC number, or ID...'
                  : 'Search applicant by name, email, BMDC number, or specialty...'
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {activeTab === 'doctors' ? (
            <select
              className="form-input"
              value={selectedSpecialty}
              onChange={(e) => setSelectedSpecialty(e.target.value)}
              style={{ width: '220px' }}
            >
              <option value="all">All Specialties</option>
              <option value="family">Family Medicine</option>
              <option value="pediatrics">Pediatrics</option>
              <option value="dermatology">Dermatology</option>
              <option value="mental health">Mental Health</option>
              <option value="cardiology">Cardiology</option>
              <option value="neurology">Neurology</option>
            </select>
          ) : (
            <select
              className="form-input"
              value={requestStatusFilter}
              onChange={(e) =>
                setRequestStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED')
              }
              style={{ width: '200px' }}
            >
              <option value="PENDING">Pending Only</option>
              <option value="ALL">All Requests</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          )}
        </div>
      </div>

      {activeTab === 'requests' ? (
        <div className="dashboard-card">
          {filteredApplications.length === 0 ? (
            <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <strong>No doctor registration requests found.</strong>
              <p style={{ marginTop: '6px', fontSize: '0.85rem' }}>
                New doctor signups from Web or Mobile will appear here automatically for BMDC verification.
              </p>
            </div>
          ) : (
            <div className="responsive-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Applicant</th>
                    <th>Contact</th>
                    <th>BMDC Reg</th>
                    <th>Specialty & Credentials</th>
                    <th>Submitted</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApplications.map((app) => {
                    const badgeStyle =
                      app.status === 'PENDING'
                        ? { backgroundColor: '#fef3c7', color: '#92400e' }
                        : app.status === 'APPROVED'
                          ? { backgroundColor: '#dcfce7', color: '#166534' }
                          : { backgroundColor: '#fee2e2', color: '#991b1b' }

                    return (
                      <tr key={app.id}>
                        <td>
                          <strong>{app.fullName}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {app.affiliation}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.84rem' }}>{app.email}</div>
                          {app.phone && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                              {app.phone}
                            </div>
                          )}
                        </td>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                            {app.bmdcRegNumber}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{app.specialty}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {app.degrees} • ৳{app.consultationFee}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                          {app.createdAt}
                        </td>
                        <td>
                          <span
                            style={{
                              ...badgeStyle,
                              padding: '3px 9px',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                            }}
                          >
                            {app.status}
                          </span>
                          {app.rejectionReason && (
                            <div
                              style={{
                                fontSize: '0.74rem',
                                color: '#991b1b',
                                marginTop: '4px',
                                maxWidth: '200px',
                              }}
                            >
                              {app.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {app.status === 'PENDING' ? (
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                                onClick={() => {
                                  setApprovingApp(app)
                                  setApproveFee(app.consultationFee || 800)
                                  setActionBanner(null)
                                }}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '0.78rem',
                                  color: '#991b1b',
                                }}
                                onClick={() => {
                                  setRejectingApp(app)
                                  setRejectReason('')
                                  setActionBanner(null)
                                }}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                              {app.reviewedAt || 'Reviewed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
      /* Doctor Table */
      <div className="dashboard-card">
        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Doctor</th>
                <th>BMDC Reg</th>
                <th>Specialty & Degrees</th>
                <th>Fee</th>
                <th>Rating</th>
                <th>Verification</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredDoctors.map((doc) => {
                const isVerified = doc.isVerified !== false
                const isActive = doc.status !== 'inactive'

                return (
                  <tr key={doc.id}>
                    <td><strong>{doc.id}</strong></td>
                    <td>
                      <div>
                        <strong>{doc.name}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                          {doc.nameBn}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                        {doc.bmdcRegNumber || 'A-45892'}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{doc.specialty}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {doc.degrees}
                      </div>
                    </td>
                    <td>
                      <strong>৳{doc.consultationFee}</strong>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <StarIcon size={14} className="star-gold" />
                        <span>{doc.rating}</span>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => toggleDoctorVerification(doc.id)}
                        style={{
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          backgroundColor: isVerified ? '#dcfce7' : '#fee2e2',
                          color: isVerified ? '#166534' : '#991b1b',
                        }}
                        title="Click to toggle verification status"
                      >
                        {isVerified ? '✓ Verified' : '✗ Unverified'}
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => toggleDoctorStatus(doc.id)}
                        style={{
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          backgroundColor: isActive ? '#e0f2fe' : '#f1f5f9',
                          color: isActive ? '#0369a1' : '#64748b',
                        }}
                        title="Click to toggle active status"
                      >
                        {isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setEditingDoctor(doc)}
                          style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                        >
                          <EditIcon size={14} />
                          <span>Edit</span>
                        </button>
                        <Link
                          to={`/doctors/${doc.id}`}
                          className="btn btn-ghost"
                          target="_blank"
                          rel="noreferrer"
                          style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                          title="Preview public profile"
                        >
                          <ExternalLinkIcon size={14} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* MODAL 1: Add New Doctor */}
      {showAddModal && (
        <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
          <div className="modal-dialog modal-dialog-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Provision New Medical Provider</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setShowAddModal(false)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={handleCreateDoctor}>
              <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Doctor Full Name (English):</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="e.g. Dr. Mahinur Rahman"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>নাম (বাংলা):</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="ডা. মাহিনুর রহমান"
                    value={newNameBn}
                    onChange={(e) => setNewNameBn(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>BMDC Registration Number:</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="A-55902"
                    value={newBmdc}
                    onChange={(e) => setNewBmdc(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Medical Qualifications & Degrees:</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="MBBS, FCPS (Medicine)"
                    value={newDegrees}
                    onChange={(e) => setNewDegrees(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Clinical Specialty:</label>
                  <select
                    className="form-input"
                    value={newSpecialty}
                    onChange={(e) => setNewSpecialty(e.target.value)}
                  >
                    <option value="Family Medicine & Primary Care">Family Medicine & Primary Care</option>
                    <option value="Pediatrics (Child Health)">Pediatrics (Child Health)</option>
                    <option value="Dermatology & Skin Care">Dermatology & Skin Care</option>
                    <option value="Cardiology & Heart Health">Cardiology & Heart Health</option>
                    <option value="Mental Health & Therapy">Mental Health & Therapy</option>
                    <option value="Women’s Health & OB-GYN">Women’s Health & OB-GYN</option>
                    <option value="Neurology">Neurology</option>
                  </select>
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Consultation Fee (BDT ৳):</label>
                  <input
                    type="number"
                    min="300"
                    max="5000"
                    step="50"
                    required
                    className="form-input"
                    value={newFee}
                    onChange={(e) => setNewFee(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Doctor Login Email:</label>
                  <input
                    type="email"
                    required
                    className="form-input"
                    placeholder="dr.name@meetdoc.com.bd"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Initial Password (min 8 chars):</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    className="form-input"
                    placeholder="Temporary secure password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Gender:</label>
                  <select
                    className="form-input"
                    value={newGender}
                    onChange={(e) => setNewGender(e.target.value as 'male' | 'female')}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Hospital Affiliation:</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    value={newAffiliation}
                    onChange={(e) => setNewAffiliation(e.target.value)}
                  />
                </div>
                {formError && (
                  <div style={{ gridColumn: '1 / -1', padding: '10px', backgroundColor: '#fee2e2', borderRadius: '8px', color: '#991b1b', fontSize: '0.84rem' }}>
                    {formError}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)} disabled={isSubmitting}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Provisioning...' : 'Provision Doctor Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Doctor Profile */}
      {editingDoctor && (
        <div className="modal-overlay" onClick={() => setEditingDoctor(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Edit Doctor — {editingDoctor.name}</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setEditingDoctor(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Name:</label>
                  <input
                    type="text"
                    className="form-input"
                    value={editingDoctor.name}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Specialty:</label>
                  <input
                    type="text"
                    className="form-input"
                    value={editingDoctor.specialty}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, specialty: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Degrees:</label>
                  <input
                    type="text"
                    className="form-input"
                    value={editingDoctor.degrees}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, degrees: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Consultation Fee (BDT ৳):</label>
                  <input
                    type="number"
                    className="form-input"
                    value={editingDoctor.consultationFee}
                    onChange={(e) =>
                      setEditingDoctor({ ...editingDoctor, consultationFee: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditingDoctor(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Doctor Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Approve Doctor Application */}
      {approvingApp && (
        <div className="modal-overlay" onClick={() => setApprovingApp(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Approve Doctor Request</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setApprovingApp(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={(e) => void handleApproveApplication(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ fontSize: '0.9rem' }}>
                  <strong>{approvingApp.fullName}</strong> ({approvingApp.email})
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                    BMDC: <strong>{approvingApp.bmdcRegNumber}</strong> • {approvingApp.specialty} • {approvingApp.degrees}
                  </div>
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Consultation Fee (BDT ৳):
                  </label>
                  <input
                    type="number"
                    min="200"
                    max="10000"
                    step="50"
                    required
                    className="form-input"
                    value={approveFee}
                    onChange={(e) => setApproveFee(Number(e.target.value))}
                  />
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0 }}>
                  Approving will activate the doctor account, verify their BMDC profile, create default consultation schedules, and allow them to sign in immediately.
                </p>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setApprovingApp(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Approving...' : 'Approve & Activate Doctor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Reject Doctor Application */}
      {rejectingApp && (
        <div className="modal-overlay" onClick={() => setRejectingApp(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Reject Doctor Request</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setRejectingApp(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={(e) => void handleRejectApplication(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ fontSize: '0.9rem' }}>
                  Rejecting application for <strong>{rejectingApp.fullName}</strong> (BMDC: {rejectingApp.bmdcRegNumber})
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Reason for rejection (optional):
                  </label>
                  <textarea
                    rows={3}
                    className="form-input"
                    placeholder="e.g. BMDC registration number could not be verified."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRejectingApp(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
