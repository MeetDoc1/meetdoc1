import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  SearchIcon,
  PlusIcon,
  CloseIcon,
  EditIcon,
  StarIcon,
  ExternalLinkIcon,
  FileTextIcon,
} from '../../components/Icons'
import { CredentialViewerModal } from '../../components/common/CredentialViewerModal'
import { useApp, type DoctorCredentialFileInput } from '../../context/AppContext'
import { useLanguage } from '../../context/useLanguage'
import { formatDisplayId } from '../../utils/displayId'
import { matchDoctorSpecialty, normalizeSpecialtyName, resolveSpecialtyOptions } from '../../constants/specialties'
import type { Doctor } from '../../types/doctor'
import type { DoctorApplicationItem, DoctorCredentialDocument } from '../../types/models'

const INFO_REQUEST_PRESETS = [
  'Please upload a clearer scan/photo of your BMDC Registration Certificate.',
  'Please upload your National ID (NID) front and back copy.',
  'Please attach your MBBS / postgraduate medical degree certificate.',
  'Please clarify your current hospital/clinic affiliation and contact phone number.',
]

export const AdminDoctors = () => {
  const {
    doctors,
    specialties,
    doctorApplications,
    addDoctor,
    approveDoctorApplication,
    rejectDoctorApplication,
    requestMoreInfoDoctorApplication,
    updateDoctorApplication,
    getDoctorCredentialUrl,
    updateDoctor,
    toggleDoctorStatus,
    toggleDoctorVerification,
  } = useApp()

  const specialtyOptions = useMemo(() => resolveSpecialtyOptions(specialties), [specialties])
  const { language } = useLanguage()
  const isBn = language === 'bn'

  const [activeTab, setActiveTab] = useState<'doctors' | 'requests'>('doctors')
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    'NEEDS_ACTION' | 'PENDING' | 'INFO_REQUESTED' | 'ALL' | 'APPROVED' | 'REJECTED'
  >('NEEDS_ACTION')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedSpecialty, setSelectedSpecialty] = useState('all')

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null)
  const [approvingApp, setApprovingApp] = useState<DoctorApplicationItem | null>(null)
  const [approveFee, setApproveFee] = useState<number>(800)
  const [rejectingApp, setRejectingApp] = useState<DoctorApplicationItem | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [requestingInfoApp, setRequestingInfoApp] = useState<DoctorApplicationItem | null>(null)
  const [infoRequestText, setInfoRequestText] = useState('')
  const [editingApp, setEditingApp] = useState<DoctorApplicationItem | null>(null)
  const [editAppDocs, setEditAppDocs] = useState<DoctorCredentialDocument[]>([])
  const [editAppNewCertFile, setEditAppNewCertFile] = useState<File | null>(null)
  const [editAppNewNidFile, setEditAppNewNidFile] = useState<File | null>(null)
  const [viewingCredentials, setViewingCredentials] = useState<{
    applicantName: string
    applicantSubline: string
    documents: DoctorCredentialDocument[]
    activeIndex: number
  } | null>(null)
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // New Doctor Form State
  const [newName, setNewName] = useState('')
  const [newNameBn, setNewNameBn] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newGender, setNewGender] = useState<'male' | 'female'>('male')
  const [newDegrees, setNewDegrees] = useState('MBBS, FCPS')
  const [newSpecialty, setNewSpecialty] = useState('General Medicine')
  const [newFee, setNewFee] = useState(800)
  const [newAffiliation, setNewAffiliation] = useState('Dhaka Medical College & Hospital')
  const [newBmdc, setNewBmdc] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const pendingApplicationsCount = useMemo(
    () =>
      doctorApplications.filter((a) => a.status === 'PENDING' || a.status === 'INFO_REQUESTED')
        .length,
    [doctorApplications]
  )

  const filteredApplications = useMemo(() => {
    return doctorApplications.filter((app) => {
      if (requestStatusFilter === 'NEEDS_ACTION') {
        if (app.status !== 'PENDING' && app.status !== 'INFO_REQUESTED') return false
      } else if (requestStatusFilter !== 'ALL' && app.status !== requestStatusFilter) {
        return false
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase()
        const matchesName = app.fullName.toLowerCase().includes(q)
        const matchesEmail = app.email.toLowerCase().includes(q)
        const matchesBmdc = app.bmdcRegNumber.toLowerCase().includes(q)
        const matchesNid = (app.nidNumber || '').toLowerCase().includes(q)
        const matchesSpec = app.specialty.toLowerCase().includes(q)
        if (!matchesName && !matchesEmail && !matchesBmdc && !matchesNid && !matchesSpec) return false
      }
      return true
    })
  }, [doctorApplications, requestStatusFilter, searchTerm])

  const handleOpenCredentialViewer = (
    app: Pick<DoctorApplicationItem, 'fullName' | 'bmdcRegNumber' | 'nidNumber'>,
    docs: DoctorCredentialDocument[],
    index: number
  ) => {
    if (docs.length === 0) return
    setViewingCredentials({
      applicantName: app.fullName,
      applicantSubline: `BMDC: ${app.bmdcRegNumber}${app.nidNumber ? ` • NID: ${app.nidNumber}` : ''}`,
      documents: docs,
      activeIndex: index,
    })
  }

  const handleRequestMoreInfo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!requestingInfoApp) return
    setActionBanner(null)
    if (!infoRequestText.trim()) {
      setActionBanner({
        type: 'error',
        text: 'Please specify what additional information or documents you need from the doctor.',
      })
      return
    }
    setIsSubmitting(true)
    const res = await requestMoreInfoDoctorApplication(requestingInfoApp.id, infoRequestText)
    setIsSubmitting(false)
    if (!res.success) {
      setActionBanner({ type: 'error', text: res.error || 'Failed to send info request.' })
      return
    }
    setActionBanner({
      type: 'success',
      text: `Additional information request sent to ${requestingInfoApp.fullName}. ${res.message || 'In-app notification delivered.'}`,
    })
    setRequestingInfoApp(null)
    setInfoRequestText('')
  }

  const handleUpdateApplication = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingApp) return
    setActionBanner(null)

    const newFiles: DoctorCredentialFileInput[] = []
    if (editAppNewCertFile) {
      newFiles.push({
        type: 'bmdc_certificate',
        label: 'BMDC Certificate (Admin Uploaded)',
        file: editAppNewCertFile,
      })
    }
    if (editAppNewNidFile) {
      newFiles.push({
        type: 'nid',
        label: 'NID Copy (Admin Uploaded)',
        file: editAppNewNidFile,
      })
    }

    setIsSubmitting(true)
    const res = await updateDoctorApplication(editingApp.id, {
      fullName: editingApp.fullName,
      phone: editingApp.phone,
      bmdcRegNumber: editingApp.bmdcRegNumber,
      nidNumber: editingApp.nidNumber || '',
      degrees: editingApp.degrees,
      specialty: editingApp.specialty,
      affiliation: editingApp.affiliation,
      gender: editingApp.gender,
      consultationFee: Number(editingApp.consultationFee),
      adminNotes: editingApp.adminNotes || '',
      existingDocuments: editAppDocs,
      newCredentialFiles: newFiles,
    })
    setIsSubmitting(false)

    if (!res.success) {
      setActionBanner({ type: 'error', text: res.error || 'Failed to update doctor application.' })
      return
    }
    setActionBanner({
      type: 'success',
      text: `Updated registration details for ${editingApp.fullName}.`,
    })
    setEditingApp(null)
    setEditAppNewCertFile(null)
    setEditAppNewNidFile(null)
  }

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
      text: `${approvingApp.fullName} has been approved and added to Active Doctors. ${res.message || 'In-app notification delivered.'}`,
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
      text: `${rejectingApp.fullName}'s registration request has been marked as rejected. ${res.message || 'In-app notification delivered.'}`,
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
      if (selectedSpecialty !== 'all' && !matchDoctorSpecialty(doc.specialty, selectedSpecialty)) {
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
          <div className="input-with-icon" style={{ flex: '1 1 220px', minWidth: 0 }}>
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
              style={{ width: 'min(100%, 220px)' }}
            >
              <option value="all">{isBn ? 'সব বিভাগ' : 'All Specialties'}</option>
              {specialtyOptions.map((s) => (
                <option key={s.id} value={s.name}>
                  {isBn ? s.nameBn || s.name : s.name}
                </option>
              ))}
            </select>
          ) : (
            <select
              className="form-input"
              value={requestStatusFilter}
              onChange={(e) =>
                setRequestStatusFilter(
                  e.target.value as
                    | 'NEEDS_ACTION'
                    | 'PENDING'
                    | 'INFO_REQUESTED'
                    | 'ALL'
                    | 'APPROVED'
                    | 'REJECTED'
                )
              }
              style={{ width: 'min(100%, 240px)' }}
            >
              <option value="NEEDS_ACTION">{isBn ? 'অপেক্ষমাণ ও তথ্য চেয়েছি' : 'Pending & Info Requested'}</option>
              <option value="PENDING">{isBn ? 'শুধু অপেক্ষমাণ' : 'Pending Only'}</option>
              <option value="INFO_REQUESTED">{isBn ? 'তথ্য চাওয়া হয়েছে' : 'Info Requested'}</option>
              <option value="ALL">{isBn ? 'সব আবেদন' : 'All Requests'}</option>
              <option value="APPROVED">{isBn ? 'অনুমোদিত' : 'Approved'}</option>
              <option value="REJECTED">{isBn ? 'প্রত্যাখ্যাত' : 'Rejected'}</option>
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
                    <th>BMDC &amp; NID</th>
                    <th>Specialty &amp; Documents</th>
                    <th>Status &amp; Notes</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApplications.map((app) => {
                    const badgeStyle =
                      app.status === 'PENDING'
                        ? { backgroundColor: '#fef3c7', color: '#92400e' }
                        : app.status === 'INFO_REQUESTED'
                          ? { backgroundColor: '#e0f2fe', color: '#075985' }
                          : app.status === 'APPROVED'
                            ? { backgroundColor: '#dcfce7', color: '#166534' }
                            : { backgroundColor: '#fee2e2', color: '#991b1b' }

                    const statusLabel =
                      app.status === 'INFO_REQUESTED' ? 'INFO REQUESTED' : app.status

                    return (
                      <tr key={app.id}>
                        <td>
                          <strong>{app.fullName}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {app.affiliation}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                            Submitted: {app.createdAt}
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
                          <div style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                            BMDC: {app.bmdcRegNumber}
                          </div>
                          <div
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '0.75rem',
                              color: app.nidNumber ? 'var(--color-text-muted)' : '#b45309',
                            }}
                          >
                            NID: {app.nidNumber || 'Not provided'}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{app.specialty}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                            {app.degrees} • ৳{app.consultationFee}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                            {app.documents.length > 0 ? (
                              app.documents.map((doc, docIndex) => (
                                <button
                                  key={`${doc.storagePath}-${docIndex}`}
                                  type="button"
                                  className="btn btn-ghost"
                                  onClick={() => handleOpenCredentialViewer(app, app.documents, docIndex)}
                                  style={{
                                    padding: '3px 8px',
                                    fontSize: '0.72rem',
                                    border: '1px solid var(--color-border)',
                                    borderRadius: '7px',
                                    gap: '5px',
                                  }}
                                  title={`Preview ${doc.fileName} (${doc.fileSize})`}
                                >
                                  <FileTextIcon size={12} />
                                  <span>{doc.label}</span>
                                </button>
                              ))
                            ) : (
                              <span style={{ fontSize: '0.72rem', color: '#b45309' }}>
                                No documents uploaded
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              ...badgeStyle,
                              padding: '3px 9px',
                              borderRadius: '9999px',
                              fontSize: '0.74rem',
                              fontWeight: 600,
                              display: 'inline-block',
                            }}
                          >
                            {statusLabel}
                          </span>
                          {app.resubmittedAt && app.status === 'PENDING' && (
                            <div style={{ fontSize: '0.72rem', color: '#0369a1', marginTop: '4px', fontWeight: 600 }}>
                              Resubmitted {app.resubmittedAt}
                            </div>
                          )}
                          {app.infoRequestMessage && (
                            <div
                              style={{
                                fontSize: '0.74rem',
                                color: '#075985',
                                marginTop: '4px',
                                maxWidth: '220px',
                              }}
                            >
                              <strong>Info asked:</strong> {app.infoRequestMessage}
                            </div>
                          )}
                          {app.applicantResponse && (
                            <div
                              style={{
                                fontSize: '0.74rem',
                                color: '#166534',
                                marginTop: '4px',
                                maxWidth: '220px',
                              }}
                            >
                              <strong>Doctor reply:</strong> {app.applicantResponse}
                            </div>
                          )}
                          {app.rejectionReason && (
                            <div
                              style={{
                                fontSize: '0.74rem',
                                color: '#991b1b',
                                marginTop: '4px',
                                maxWidth: '220px',
                              }}
                            >
                              {app.rejectionReason}
                            </div>
                          )}
                          {app.adminNotes && (
                            <div
                              style={{
                                fontSize: '0.72rem',
                                color: 'var(--color-text-muted)',
                                marginTop: '4px',
                                maxWidth: '220px',
                              }}
                            >
                              <strong>Note:</strong> {app.adminNotes}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {app.status !== 'APPROVED' ? (
                            <div
                              style={{
                                display: 'inline-flex',
                                flexWrap: 'wrap',
                                justifyContent: 'flex-end',
                                gap: '6px',
                              }}
                            >
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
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
                                  fontSize: '0.76rem',
                                  color: '#075985',
                                  borderColor: '#7dd3fc',
                                }}
                                onClick={() => {
                                  setRequestingInfoApp(app)
                                  setInfoRequestText(app.infoRequestMessage || '')
                                  setActionBanner(null)
                                }}
                              >
                                Request Info
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 9px', fontSize: '0.76rem' }}
                                onClick={() => {
                                  setEditingApp({ ...app })
                                  setEditAppDocs([...app.documents])
                                  setEditAppNewCertFile(null)
                                  setEditAppNewNidFile(null)
                                  setActionBanner(null)
                                }}
                              >
                                <EditIcon size={13} />
                                <span>Update</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '0.76rem',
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
                              {app.reviewedAt || 'Approved'}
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
                    <td><strong>{formatDisplayId(doc.customId, doc.id, 'Doctor')}</strong></td>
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
              <div className="modal-body responsive-modal-grid">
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
                    {specialtyOptions.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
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
                  <select
                    className="form-input"
                    value={normalizeSpecialtyName(editingDoctor.specialty)}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, specialty: e.target.value })}
                  >
                    {!specialtyOptions.some((s) => s.name === normalizeSpecialtyName(editingDoctor.specialty)) && (
                      <option value={editingDoctor.specialty}>{editingDoctor.specialty}</option>
                    )}
                    {specialtyOptions.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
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

      {/* MODAL 5: Request More Information from Doctor */}
      {requestingInfoApp && (
        <div className="modal-overlay" onClick={() => setRequestingInfoApp(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Request Additional Information</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setRequestingInfoApp(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={(e) => void handleRequestMoreInfo(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ fontSize: '0.9rem' }}>
                  Requesting more details from <strong>{requestingInfoApp.fullName}</strong> (BMDC:{' '}
                  {requestingInfoApp.bmdcRegNumber})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {INFO_REQUEST_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="btn btn-ghost"
                      style={{
                        fontSize: '0.73rem',
                        padding: '4px 8px',
                        border: '1px solid var(--color-border)',
                        borderRadius: '8px',
                        textAlign: 'left',
                      }}
                      onClick={() =>
                        setInfoRequestText((prev) => (prev.trim() ? `${prev.trim()}\n${preset}` : preset))
                      }
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Message to Doctor (required):
                  </label>
                  <textarea
                    rows={4}
                    required
                    className="form-input"
                    placeholder="Specify which certification, NID copy, or details are missing..."
                    value={infoRequestText}
                    onChange={(e) => setInfoRequestText(e.target.value)}
                  />
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: 0 }}>
                  The application status will change to <strong>INFO REQUESTED</strong>. When the doctor signs in, they will see your message and can upload the requested documents and resubmit.
                </p>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRequestingInfoApp(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Sending...' : 'Send Info Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: Update Doctor Application Details & Documents */}
      {editingApp && (
        <div className="modal-overlay" onClick={() => setEditingApp(null)}>
          <div className="modal-dialog modal-dialog-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Update Application — {editingApp.fullName}</h3>
              <button type="button" className="btn btn-ghost" onClick={() => setEditingApp(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={(e) => void handleUpdateApplication(e)}>
              <div className="modal-body responsive-modal-grid">
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Full Name:</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    value={editingApp.fullName}
                    onChange={(e) => setEditingApp({ ...editingApp, fullName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Phone:</label>
                  <input
                    type="tel"
                    className="form-input"
                    value={editingApp.phone}
                    onChange={(e) => setEditingApp({ ...editingApp, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>BMDC Registration Number:</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    value={editingApp.bmdcRegNumber}
                    onChange={(e) => setEditingApp({ ...editingApp, bmdcRegNumber: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>NID Number:</label>
                  <input
                    type="text"
                    className="form-input"
                    value={editingApp.nidNumber || ''}
                    onChange={(e) => setEditingApp({ ...editingApp, nidNumber: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Specialty:</label>
                  <select
                    required
                    className="form-input"
                    value={normalizeSpecialtyName(editingApp.specialty)}
                    onChange={(e) => setEditingApp({ ...editingApp, specialty: e.target.value })}
                  >
                    {!specialtyOptions.some((s) => s.name === normalizeSpecialtyName(editingApp.specialty)) && (
                      <option value={editingApp.specialty}>{editingApp.specialty}</option>
                    )}
                    {specialtyOptions.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Degrees:</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    value={editingApp.degrees}
                    onChange={(e) => setEditingApp({ ...editingApp, degrees: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Affiliation:</label>
                  <input
                    type="text"
                    className="form-input"
                    value={editingApp.affiliation}
                    onChange={(e) => setEditingApp({ ...editingApp, affiliation: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>Consultation Fee (BDT ৳):</label>
                  <input
                    type="number"
                    min="200"
                    max="10000"
                    step="50"
                    required
                    className="form-input"
                    value={editingApp.consultationFee}
                    onChange={(e) =>
                      setEditingApp({ ...editingApp, consultationFee: Number(e.target.value) })
                    }
                  />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label" style={{ fontWeight: 600 }}>Admin Review Notes:</label>
                  <textarea
                    rows={2}
                    className="form-input"
                    placeholder="Internal verification notes..."
                    value={editingApp.adminNotes || ''}
                    onChange={(e) => setEditingApp({ ...editingApp, adminNotes: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Attach Verified BMDC Certificate (optional):
                  </label>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    className="form-input"
                    style={{ padding: '6px 8px' }}
                    onChange={(e) => setEditAppNewCertFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Attach Verified NID Copy (optional):
                  </label>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/webp"
                    className="form-input"
                    style={{ padding: '6px 8px' }}
                    onChange={(e) => setEditAppNewNidFile(e.target.files?.[0] || null)}
                  />
                </div>
                {editAppDocs.length > 0 && (
                  <div style={{ gridColumn: '1 / -1', fontSize: '0.8rem' }}>
                    <strong>Attached Documents ({editAppDocs.length}):</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                      {editAppDocs.map((doc, docIdx) => (
                        <span
                          key={`${doc.storagePath}-${docIdx}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: '0 2px', fontSize: '0.78rem', gap: '4px' }}
                            onClick={() => handleOpenCredentialViewer(editingApp, editAppDocs, docIdx)}
                            title="Preview certification"
                          >
                            <FileTextIcon size={12} />
                            <span>{doc.label}: {doc.fileName}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: '0 4px', fontSize: '0.75rem', color: '#dc2626' }}
                            onClick={() =>
                              setEditAppDocs((prev) =>
                                prev.filter((d) => d.storagePath !== doc.storagePath)
                              )
                            }
                            title="Remove attachment reference"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingApp(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving...' : 'Save Application Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 7: In-Tab Certification Viewer with Left/Right Navigation */}
      {viewingCredentials && (
        <CredentialViewerModal
          applicantName={viewingCredentials.applicantName}
          applicantSubline={viewingCredentials.applicantSubline}
          documents={viewingCredentials.documents}
          activeIndex={viewingCredentials.activeIndex}
          onChangeIndex={(nextIdx) =>
            setViewingCredentials((prev) => (prev ? { ...prev, activeIndex: nextIdx } : null))
          }
          onClose={() => setViewingCredentials(null)}
          resolveUrl={getDoctorCredentialUrl}
        />
      )}
    </div>
  )
}
