import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  LogoIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
  UserIcon,
  PhoneIcon,
  UploadIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ClockIcon,
  BellIcon,
  ArrowRightIcon,
  RefreshCwIcon,
  LogOutIcon,
  FileTextIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp, type DoctorCredentialFileInput } from '../context/AppContext'
import { CredentialViewerModal } from '../components/common/CredentialViewerModal'

export const DoctorOnboardingPage = () => {
  const { language } = useLanguage()
  const {
    session,
    authUser,
    authLoading,
    accountPortal,
    specialties,
    myDoctorApplication,
    applicantNotifications,
    submitDoctorOnboarding,
    resubmitDoctorApplication,
    refreshMyDoctorApplication,
    getDoctorCredentialUrl,
    signOut,
  } = useApp()
  const navigate = useNavigate()

  const userEmail = session?.user?.email || authUser?.email || ''
  const defaultName =
    authUser?.fullName ||
    (session?.user?.user_metadata?.full_name as string | undefined) ||
    (session?.user?.user_metadata?.name as string | undefined) ||
    ''
  const defaultPhone =
    authUser?.phone ||
    (session?.user?.user_metadata?.phone as string | undefined) ||
    ''

  const [fullNameInput, setFullName] = useState<string | null>(null)
  const [phoneInput, setPhone] = useState<string | null>(null)
  const [bmdcRegInput, setBmdcRegNumber] = useState<string | null>(null)
  const [nidInput, setNidNumber] = useState<string | null>(null)
  const [degreesInput, setDegrees] = useState<string | null>(null)
  const [specialtyInput, setSpecialty] = useState<string | null>(null)
  const [affiliationInput, setAffiliation] = useState<string | null>(null)
  const [genderInput, setGender] = useState<'male' | 'female' | null>(null)

  const editableApp =
    myDoctorApplication &&
    (myDoctorApplication.status === 'INFO_REQUESTED' ||
      myDoctorApplication.status === 'REJECTED')
      ? myDoctorApplication
      : null

  const fullName = fullNameInput ?? editableApp?.fullName ?? defaultName
  const phone = phoneInput ?? editableApp?.phone ?? defaultPhone
  const bmdcRegNumber = bmdcRegInput ?? editableApp?.bmdcRegNumber ?? ''
  const nidNumber = nidInput ?? editableApp?.nidNumber ?? ''
  const degrees = degreesInput ?? editableApp?.degrees ?? ''
  const specialty = specialtyInput ?? editableApp?.specialty ?? 'Family Medicine & Primary Care'
  const affiliation = affiliationInput ?? editableApp?.affiliation ?? ''
  const gender = genderInput ?? editableApp?.gender ?? 'male'

  const [bmdcCertFile, setBmdcCertFile] = useState<File | null>(null)
  const [nidFile, setNidFile] = useState<File | null>(null)
  const [degreeCertFile, setDegreeCertFile] = useState<File | null>(null)
  const [extraCertFile, setExtraCertFile] = useState<File | null>(null)
  const [applicantResponse, setApplicantResponse] = useState('')

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [viewerDocIndex, setViewerDocIndex] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  // Strict role-only access: Patients go exclusively to Patient Panel; Admins to Admin Panel
  useEffect(() => {
    if (authLoading) return
    if (!session?.user) {
      navigate('/login', { replace: true })
      return
    }
    if (accountPortal === 'admin' || authUser?.role === 'admin') {
      navigate('/admin/dashboard', { replace: true })
      return
    }
    if (accountPortal === 'patient') {
      navigate('/patient/dashboard', { replace: true })
    }
  }, [authLoading, session, accountPortal, authUser, navigate])

  const handleOpenDocument = (docIndex: number) => {
    setViewerDocIndex(docIndex)
  }

  const handleRefresh = async () => {
    setIsRefreshing(true)
    await refreshMyDoctorApplication()
    setIsRefreshing(false)
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  const handleSubmitInitial = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)

    if (!fullName.trim()) {
      setErrorMessage('Please enter your full name.')
      return
    }
    if (!bmdcRegNumber.trim()) {
      setErrorMessage('BMDC License / Registration ID is required.')
      return
    }
    if (!nidNumber.trim()) {
      setErrorMessage('National ID (NID) or Passport number is required.')
      return
    }
    if (!degrees.trim()) {
      setErrorMessage('Please enter your medical degree(s), e.g. MBBS, FCPS, MD.')
      return
    }
    if (!bmdcCertFile || !nidFile || !degreeCertFile) {
      setErrorMessage(
        'All 3 certifications are mandatory to create a Doctor profile: BMDC Registration Certificate, Medical Degree (MBBS / relevant certification), and NID / Passport.'
      )
      return
    }

    const credentialFiles: DoctorCredentialFileInput[] = [
      {
        type: 'bmdc_certificate',
        label: 'BMDC Registration Certificate',
        file: bmdcCertFile,
      },
      {
        type: 'nid',
        label: 'National ID (NID / Passport)',
        file: nidFile,
      },
      {
        type: 'medical_degree',
        label: 'Medical Degree Certificate (MBBS / Relevant)',
        file: degreeCertFile,
      },
    ]

    if (extraCertFile) {
      credentialFiles.push({
        type: 'other',
        label: 'Additional Supporting Certification',
        file: extraCertFile,
      })
    }

    setIsSubmitting(true)
    const res = await submitDoctorOnboarding({
      fullName: fullName.trim(),
      phone: phone.trim() || undefined,
      bmdcRegNumber: bmdcRegNumber.trim(),
      nidNumber: nidNumber.trim(),
      degrees: degrees.trim(),
      specialty,
      affiliation: affiliation.trim() || 'Independent Practice',
      gender,
      credentialFiles,
    })
    setIsSubmitting(false)

    if (!res.success) {
      setErrorMessage(res.error || 'Could not submit your doctor certifications. Please try again.')
      return
    }

    setBmdcCertFile(null)
    setNidFile(null)
    setDegreeCertFile(null)
    setExtraCertFile(null)
    setStatusMessage(
      res.message ||
        'Your doctor profile and certifications have been submitted to Admin for approval.'
    )
  }

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!myDoctorApplication || !session?.user?.id) return
    setErrorMessage(null)
    setStatusMessage(null)

    const newFiles: DoctorCredentialFileInput[] = []
    if (bmdcCertFile) {
      newFiles.push({
        type: 'bmdc_certificate',
        label: 'Updated BMDC Registration Certificate',
        file: bmdcCertFile,
      })
    }
    if (nidFile) {
      newFiles.push({
        type: 'nid',
        label: 'Updated National ID (NID / Passport)',
        file: nidFile,
      })
    }
    if (degreeCertFile) {
      newFiles.push({
        type: 'medical_degree',
        label: 'Updated Medical Degree Certificate',
        file: degreeCertFile,
      })
    }
    if (extraCertFile) {
      newFiles.push({
        type: 'other',
        label: 'Additional Certification / Supporting Document',
        file: extraCertFile,
      })
    }

    setIsSubmitting(true)
    const res = await resubmitDoctorApplication({
      applicationId: myDoctorApplication.id,
      userId: session.user.id,
      applicantResponse: applicantResponse.trim(),
      phone: phone.trim() || undefined,
      bmdcRegNumber: bmdcRegNumber.trim(),
      nidNumber: nidNumber.trim(),
      degrees: degrees.trim(),
      specialty,
      affiliation: affiliation.trim() || undefined,
      existingDocuments: myDoctorApplication.documents,
      newCredentialFiles: newFiles,
    })
    setIsSubmitting(false)

    if (!res.success) {
      setErrorMessage(res.error || 'Could not resubmit your updated certifications.')
      return
    }

    setBmdcCertFile(null)
    setNidFile(null)
    setDegreeCertFile(null)
    setExtraCertFile(null)
    setApplicantResponse('')
    setStatusMessage(
      res.message ||
        'Updated certifications and response sent back to Admin for verification.'
    )
  }

  if (authLoading) {
    return (
      <div className="auth-page-wrapper">
        <div className="container auth-container">
          <div className="auth-card" style={{ maxWidth: '460px', padding: '40px 28px', textAlign: 'center' }}>
            <ClockIcon size={26} style={{ color: 'var(--color-primary)', marginBottom: '10px' }} />
            <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
              Loading your doctor workspace...
            </p>
          </div>
        </div>
      </div>
    )
  }

  const uploadedMandatoryCount =
    (bmdcCertFile ? 1 : 0) + (nidFile ? 1 : 0) + (degreeCertFile ? 1 : 0)

  const isApproved =
    authUser?.role === 'doctor' ||
    accountPortal === 'doctor' ||
    myDoctorApplication?.status === 'APPROVED'
  const isPending = !isApproved && myDoctorApplication?.status === 'PENDING'
  const isNeedsAction =
    !isApproved &&
    (myDoctorApplication?.status === 'INFO_REQUESTED' ||
      myDoctorApplication?.status === 'REJECTED')

  return (
    <div className="onb-shell">
      <div className="container" style={{ maxWidth: '940px' }}>
        {/* Minimal Doctor-Only Top Bar */}
        <header className="onb-topbar">
          <Link to="/" className="auth-brand" aria-label="MeetDoc Home">
            <LogoIcon size={34} />
            <div className="brand-text">
              <span className="brand-title">
                Meet<span className="brand-accent">Doc</span>
              </span>
              <span className="brand-tag">
                {language === 'bn' ? 'ডাক্তার প্যানেল' : 'DOCTOR PORTAL'}
              </span>
            </div>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {userEmail && <span className="onb-email-pill">{userEmail}</span>}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void handleSignOut()}
              style={{ minHeight: '36px', padding: '6px 12px', fontSize: '0.8rem', gap: '6px' }}
            >
              <LogOutIcon size={15} />
              <span>{language === 'bn' ? 'সাইন আউট' : 'Sign Out'}</span>
            </button>
          </div>
        </header>

        {/* Clean 3-Step Rail */}
        <div className="checkout-step-rail" style={{ marginBottom: '1.25rem' }}>
          <div className="checkout-step-item is-active">
            <span className="checkout-step-num" style={{ background: 'var(--color-primary)', boxShadow: 'none' }}>
              ✓
            </span>
            <span>1. Doctor Account</span>
          </div>
          <div className={`checkout-step-item ${!isPending && !isApproved ? 'is-active' : ''}`}>
            <span
              className="checkout-step-num"
              style={
                isPending || isApproved
                  ? { background: 'var(--color-primary)', color: '#fff', boxShadow: 'none' }
                  : undefined
              }
            >
              {isPending || isApproved ? '✓' : '2'}
            </span>
            <span>2. Profile & Certifications</span>
          </div>
          <div className={`checkout-step-item ${isPending || isApproved ? 'is-active' : ''}`}>
            <span
              className="checkout-step-num"
              style={
                isApproved
                  ? { background: 'var(--color-primary)', color: '#fff', boxShadow: 'none' }
                  : undefined
              }
            >
              {isApproved ? '✓' : '3'}
            </span>
            <span>3. Admin Approval</span>
          </div>
        </div>

        {errorMessage && (
          <div className="auth-error-banner animate-fadeIn" role="alert" style={{ marginBottom: '1rem' }}>
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div className="auth-feedback-banner animate-fadeIn" role="status" style={{ marginBottom: '1rem' }}>
            <ShieldCheckIcon size={18} style={{ flexShrink: 0 }} />
            <span>{statusMessage}</span>
          </div>
        )}

        <div
          className="onboarding-grid-responsive"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.55fr) minmax(270px, 0.9fr)',
            gap: '1.25rem',
            alignItems: 'start',
          }}
        >
          {/* MAIN WORKSPACE CARD */}
          <div className="dashboard-card" style={{ padding: '1.6rem', borderRadius: '20px' }}>
            {/* STATE A: APPROVED */}
            {isApproved && (
              <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem' }}>
                <div
                  style={{
                    width: '56px',
                    height: '56px',
                    borderRadius: '16px',
                    background: 'var(--color-teal-light)',
                    color: 'var(--color-primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '1rem',
                  }}
                >
                  <CheckCircleIcon size={28} />
                </div>
                <h1 style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0 0 8px', color: 'var(--color-text-title)' }}>
                  Your Doctor Profile is Verified
                </h1>
                <p style={{ fontSize: '0.9rem', color: 'var(--color-text-body)', maxWidth: '420px', margin: '0 auto 1.4rem', lineHeight: 1.6 }}>
                  Admin has verified your BMDC, Medical Degree, and NID credentials. Your Doctor Panel is ready.
                </p>
                <Link
                  to="/doctor/dashboard"
                  className="btn btn-primary"
                  style={{ minHeight: '46px', padding: '0 24px', borderRadius: '9999px', fontWeight: 700 }}
                >
                  <span>Open Doctor Panel</span>
                  <ArrowRightIcon size={17} />
                </Link>
              </div>
            )}

            {/* STATE B: PENDING ADMIN REVIEW */}
            {isPending && myDoctorApplication && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: '13px',
                        background: '#fef3c7',
                        color: '#b45309',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <ClockIcon size={22} />
                    </div>
                    <div>
                      <h1 style={{ fontSize: '1.18rem', fontWeight: 800, margin: 0, color: 'var(--color-text-title)' }}>
                        Certifications Under Admin Review
                      </h1>
                      <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        Submitted {myDoctorApplication.createdAt} · Pending Verification
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isRefreshing}
                    onClick={() => void handleRefresh()}
                    style={{ minHeight: '36px', padding: '6px 12px', fontSize: '0.8rem', gap: '6px' }}
                  >
                    <RefreshCwIcon size={14} />
                    <span>{isRefreshing ? 'Checking...' : 'Check Status'}</span>
                  </button>
                </div>

                <p style={{ margin: 0, fontSize: '0.87rem', lineHeight: 1.6, color: 'var(--color-text-body)' }}>
                  Our clinical verification team is reviewing your uploaded credentials. You will receive an{' '}
                  <strong>in-app notification and email</strong> as soon as your Doctor Panel is activated or if more details are needed.
                </p>

                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '14px',
                    background: 'var(--color-bg-page)',
                    border: '1px solid var(--color-border)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: '10px',
                    fontSize: '0.82rem',
                  }}
                >
                  <div>
                    <div style={{ color: 'var(--color-text-muted)', fontSize: '0.73rem' }}>Doctor</div>
                    <strong>{myDoctorApplication.fullName}</strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--color-text-muted)', fontSize: '0.73rem' }}>BMDC ID</div>
                    <strong>{myDoctorApplication.bmdcRegNumber}</strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--color-text-muted)', fontSize: '0.73rem' }}>NID / Passport</div>
                    <strong>{myDoctorApplication.nidNumber || '—'}</strong>
                  </div>
                  <div>
                    <div style={{ color: 'var(--color-text-muted)', fontSize: '0.73rem' }}>Specialty & Degrees</div>
                    <strong>
                      {myDoctorApplication.specialty} ({myDoctorApplication.degrees})
                    </strong>
                  </div>
                </div>

                {myDoctorApplication.documents.length > 0 && (
                  <div>
                    <div style={{ fontSize: '0.79rem', fontWeight: 700, marginBottom: '8px', color: 'var(--color-text-title)' }}>
                      Submitted Documents ({myDoctorApplication.documents.length})
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {myDoctorApplication.documents.map((doc, idx) => (
                        <button
                          key={`${doc.storagePath}-${idx}`}
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleOpenDocument(idx)}
                          style={{ minHeight: '34px', padding: '5px 11px', fontSize: '0.77rem', gap: '6px' }}
                        >
                          <FileTextIcon size={13} />
                          <span>{doc.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STATE C & D: INITIAL SUBMISSION OR RESUBMIT (INFO_REQUESTED / REJECTED) */}
            {!isApproved && !isPending && (
              <form
                onSubmit={(e) => void (isNeedsAction ? handleResubmit(e) : handleSubmitInitial(e))}
                style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '12px',
                      background: isNeedsAction ? '#fef3c7' : 'var(--color-primary-light)',
                      color: isNeedsAction ? '#b45309' : 'var(--color-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {isNeedsAction ? <AlertCircleIcon size={20} /> : <StethoscopeIcon size={20} />}
                  </div>
                  <div>
                    <h1 style={{ fontSize: '1.18rem', fontWeight: 800, margin: 0, color: 'var(--color-text-title)' }}>
                      {isNeedsAction
                        ? myDoctorApplication?.status === 'REJECTED'
                          ? 'Update & Resubmit Doctor Application'
                          : 'Admin Requested More Certifications / Details'
                        : 'Complete Doctor Profile & Certifications'}
                    </h1>
                    <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                      {isNeedsAction
                        ? 'Upload the requested certification or update your credentials below.'
                        : 'BMDC Certificate, MBBS / Relevant Degree, and NID / Passport are required.'}
                    </span>
                  </div>
                </div>

                {isNeedsAction && myDoctorApplication && (
                  <div
                    role="alert"
                    style={{
                      padding: '12px 14px',
                      borderRadius: '12px',
                      backgroundColor: myDoctorApplication.status === 'REJECTED' ? '#fee2e2' : '#fef3c7',
                      border: `1px solid ${myDoctorApplication.status === 'REJECTED' ? '#fca5a5' : '#f59e0b'}`,
                      color: myDoctorApplication.status === 'REJECTED' ? '#991b1b' : '#92400e',
                      fontSize: '0.83rem',
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>
                      {myDoctorApplication.status === 'REJECTED'
                        ? 'Admin Feedback:'
                        : 'Message from MeetDoc Admin:'}
                    </strong>
                    <div style={{ marginTop: '3px' }}>
                      {myDoctorApplication.status === 'REJECTED'
                        ? myDoctorApplication.rejectionReason ||
                          'Please verify and re-upload your BMDC, medical degree, and NID/Passport documents.'
                        : myDoctorApplication.infoRequestMessage ||
                          'Please provide the requested supporting certifications or details.'}
                    </div>
                  </div>
                )}

                <div className="form-grid-two">
                  <div className="form-group">
                    <label htmlFor="onb-name" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Doctor Full Name *
                    </label>
                    <div className="auth-input-wrap">
                      <span className="auth-input-icon" aria-hidden="true">
                        <UserIcon size={16} />
                      </span>
                      <input
                        id="onb-name"
                        type="text"
                        required
                        className="form-input has-left-icon"
                        placeholder="Dr. Full Name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="onb-phone" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Phone Number (optional)
                    </label>
                    <div className="auth-input-wrap">
                      <span className="auth-input-icon" aria-hidden="true">
                        <PhoneIcon size={16} />
                      </span>
                      <input
                        id="onb-phone"
                        type="tel"
                        className="form-input has-left-icon"
                        placeholder="+880 17XX-XXXXXX"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="form-grid-two">
                  <div className="form-group">
                    <label htmlFor="onb-bmdc" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      BMDC License ID *
                    </label>
                    <div className="auth-input-wrap">
                      <span className="auth-input-icon" aria-hidden="true">
                        <ShieldCheckIcon size={16} />
                      </span>
                      <input
                        id="onb-bmdc"
                        type="text"
                        required
                        className="form-input has-left-icon"
                        placeholder="e.g. A-58210"
                        value={bmdcRegNumber}
                        onChange={(e) => setBmdcRegNumber(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="onb-nid" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      NID / Passport Number *
                    </label>
                    <input
                      id="onb-nid"
                      type="text"
                      required
                      className="form-input"
                      placeholder="e.g. 1990123456789"
                      value={nidNumber}
                      onChange={(e) => setNidNumber(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-grid-two">
                  <div className="form-group">
                    <label htmlFor="onb-degrees" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Degrees / Qualifications *
                    </label>
                    <input
                      id="onb-degrees"
                      type="text"
                      required
                      className="form-input"
                      placeholder="e.g. MBBS, FCPS, MD"
                      value={degrees}
                      onChange={(e) => setDegrees(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="onb-gender" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Gender
                    </label>
                    <select
                      id="onb-gender"
                      className="form-select"
                      value={gender}
                      onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                    >
                      <option value="male">{language === 'bn' ? 'পুরুষ' : 'Male'}</option>
                      <option value="female">{language === 'bn' ? 'মহিলা' : 'Female'}</option>
                    </select>
                  </div>
                </div>

                <div className="form-grid-two">
                  <div className="form-group">
                    <label htmlFor="onb-specialty" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Medical Specialty *
                    </label>
                    <select
                      id="onb-specialty"
                      className="form-select"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                    >
                      {specialties.length > 0 ? (
                        specialties.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="Family Medicine & Primary Care">Family Medicine & Primary Care</option>
                          <option value="Pediatrics (Child Health)">Pediatrics (Child Health)</option>
                          <option value="Dermatology & Skin Care">Dermatology & Skin Care</option>
                          <option value="Mental Health & Therapy">Mental Health & Therapy</option>
                          <option value="Cardiology & Heart Health">Cardiology & Heart Health</option>
                          <option value="Women’s Health & OB-GYN">Women’s Health & OB-GYN</option>
                          <option value="Urgent Care & Infections">Urgent Care & Infections</option>
                          <option value="Neurology">Neurology</option>
                        </>
                      )}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="onb-affiliation" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Hospital / Clinic Affiliation
                    </label>
                    <input
                      id="onb-affiliation"
                      type="text"
                      className="form-input"
                      placeholder="e.g. Dhaka Medical College Hospital"
                      value={affiliation}
                      onChange={(e) => setAffiliation(e.target.value)}
                    />
                  </div>
                </div>

                {/* Clean Minimal Certification Upload Slots */}
                <div className="onb-upload-group">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 800, fontSize: '0.84rem', color: 'var(--color-text-title)' }}>
                      <UploadIcon size={15} />
                      <span>
                        {isNeedsAction
                          ? 'Upload Requested / Updated Certifications'
                          : 'Verification Documents (PDF, JPG, PNG · max 10 MB)'}
                      </span>
                    </div>
                    {!isNeedsAction && (
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          background: uploadedMandatoryCount === 3 ? 'var(--color-teal-light)' : '#fef3c7',
                          color: uploadedMandatoryCount === 3 ? 'var(--color-primary)' : '#92400e',
                        }}
                      >
                        {uploadedMandatoryCount}/3 Required Uploaded
                      </span>
                    )}
                  </div>

                  {isNeedsAction && myDoctorApplication && myDoctorApplication.documents.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', fontSize: '0.77rem', color: 'var(--color-text-muted)' }}>
                      <span>On file:</span>
                      {myDoctorApplication.documents.map((d, idx) => (
                        <button
                          key={`${d.storagePath}-${idx}`}
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => handleOpenDocument(idx)}
                          style={{ padding: '2px 8px', minHeight: '26px', fontSize: '0.73rem', border: '1px solid var(--color-border)', borderRadius: '9999px', gap: '4px' }}
                        >
                          <FileTextIcon size={11} />
                          <span>{d.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Slot 1: BMDC */}
                  <div className={`onb-upload-slot ${bmdcCertFile ? 'is-attached' : ''}`}>
                    <div className="onb-upload-meta">
                      <label htmlFor="doc-bmdc-cert" className="onb-upload-label">
                        1. BMDC Registration Certificate {!isNeedsAction && <span style={{ color: '#dc2626' }}>*</span>}
                      </label>
                      <span className="onb-upload-sub">
                        {bmdcCertFile ? `Attached: ${bmdcCertFile.name}` : isNeedsAction ? 'Optional unless updating' : 'Required · Official BMDC license copy'}
                      </span>
                    </div>
                    <label htmlFor="doc-bmdc-cert" className="onb-file-trigger" aria-hidden="true">
                      {bmdcCertFile ? <CheckCircleIcon size={14} /> : <UploadIcon size={14} />}
                      <span>{bmdcCertFile ? 'Replace' : 'Choose File'}</span>
                    </label>
                    <input
                      id="doc-bmdc-cert"
                      type="file"
                      required={!isNeedsAction}
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="onb-file-input-sr"
                      onChange={(e) => setBmdcCertFile(e.target.files?.[0] || null)}
                    />
                  </div>

                  {/* Slot 2: Medical Degree */}
                  <div className={`onb-upload-slot ${degreeCertFile ? 'is-attached' : ''}`}>
                    <div className="onb-upload-meta">
                      <label htmlFor="doc-degree" className="onb-upload-label">
                        2. Medical Degree / Relevant Certification (MBBS / FCPS / MD) {!isNeedsAction && <span style={{ color: '#dc2626' }}>*</span>}
                      </label>
                      <span className="onb-upload-sub">
                        {degreeCertFile ? `Attached: ${degreeCertFile.name}` : isNeedsAction ? 'Optional unless updating' : 'Required · MBBS or specialist degree certificate'}
                      </span>
                    </div>
                    <label htmlFor="doc-degree" className="onb-file-trigger" aria-hidden="true">
                      {degreeCertFile ? <CheckCircleIcon size={14} /> : <UploadIcon size={14} />}
                      <span>{degreeCertFile ? 'Replace' : 'Choose File'}</span>
                    </label>
                    <input
                      id="doc-degree"
                      type="file"
                      required={!isNeedsAction}
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="onb-file-input-sr"
                      onChange={(e) => setDegreeCertFile(e.target.files?.[0] || null)}
                    />
                  </div>

                  {/* Slot 3: NID / Passport */}
                  <div className={`onb-upload-slot ${nidFile ? 'is-attached' : ''}`}>
                    <div className="onb-upload-meta">
                      <label htmlFor="doc-nid" className="onb-upload-label">
                        3. National ID (NID / Passport) {!isNeedsAction && <span style={{ color: '#dc2626' }}>*</span>}
                      </label>
                      <span className="onb-upload-sub">
                        {nidFile ? `Attached: ${nidFile.name}` : isNeedsAction ? 'Optional unless updating' : 'Required · Government photo identification'}
                      </span>
                    </div>
                    <label htmlFor="doc-nid" className="onb-file-trigger" aria-hidden="true">
                      {nidFile ? <CheckCircleIcon size={14} /> : <UploadIcon size={14} />}
                      <span>{nidFile ? 'Replace' : 'Choose File'}</span>
                    </label>
                    <input
                      id="doc-nid"
                      type="file"
                      required={!isNeedsAction}
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="onb-file-input-sr"
                      onChange={(e) => setNidFile(e.target.files?.[0] || null)}
                    />
                  </div>

                  {/* Slot 4: Optional Extra */}
                  <div className={`onb-upload-slot ${extraCertFile ? 'is-attached' : ''}`}>
                    <div className="onb-upload-meta">
                      <label htmlFor="doc-extra" className="onb-upload-label">
                        4. Additional Certification (Optional)
                      </label>
                      <span className="onb-upload-sub">
                        {extraCertFile ? `Attached: ${extraCertFile.name}` : 'Fellowship, hospital ID, or supporting document'}
                      </span>
                    </div>
                    <label htmlFor="doc-extra" className="onb-file-trigger" aria-hidden="true">
                      {extraCertFile ? <CheckCircleIcon size={14} /> : <UploadIcon size={14} />}
                      <span>{extraCertFile ? 'Replace' : 'Choose File'}</span>
                    </label>
                    <input
                      id="doc-extra"
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="onb-file-input-sr"
                      onChange={(e) => setExtraCertFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>

                {isNeedsAction && (
                  <div className="form-group">
                    <label htmlFor="onb-response" className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Message / Response to Admin
                    </label>
                    <textarea
                      id="onb-response"
                      rows={2}
                      className="form-input"
                      placeholder="Explain the updated certification or details you added..."
                      value={applicantResponse}
                      onChange={(e) => setApplicantResponse(e.target.value)}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-auth-primary"
                  style={{ minHeight: '46px' }}
                >
                  <span>
                    {isSubmitting
                      ? 'Uploading & Sending to Admin...'
                      : isNeedsAction
                        ? 'Resubmit Updated Certifications to Admin'
                        : 'Submit Doctor Profile & Certifications'}
                  </span>
                  <ArrowRightIcon size={17} />
                </button>
              </form>
            )}
          </div>

          {/* RIGHT SIDEBAR: Live Notifications & Minimal Checklist */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="dashboard-card" style={{ padding: '1.2rem', borderRadius: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <BellIcon size={16} className="text-teal" />
                <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                  Verification Notifications ({applicantNotifications.length})
                </strong>
              </div>

              {applicantNotifications.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {applicantNotifications.slice(0, 5).map((n) => (
                    <div
                      key={n.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '11px',
                        background: 'var(--color-bg-page)',
                        border: '1px solid var(--color-border)',
                        fontSize: '0.78rem',
                        lineHeight: 1.45,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: 'var(--color-text-title)', marginBottom: '2px' }}>
                        {n.title}
                      </div>
                      <div style={{ color: 'var(--color-text-body)' }}>{n.message}</div>
                      {n.timestamp && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                          {n.timestamp}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
                  Updates from Admin (approval, more details requested, or status notes) appear here and arrive via email.
                </p>
              )}
            </div>

            <div className="dashboard-card" style={{ padding: '1.2rem', borderRadius: '18px' }}>
              <strong style={{ display: 'block', fontSize: '0.86rem', color: 'var(--color-text-title)', marginBottom: '8px' }}>
                Required Credentials
              </strong>
              <ul style={{ margin: 0, paddingLeft: '17px', fontSize: '0.78rem', color: 'var(--color-text-body)', lineHeight: 1.7 }}>
                <li><strong>BMDC Certificate</strong> — Active registration</li>
                <li><strong>Medical Degree</strong> — MBBS / FCPS / MD</li>
                <li><strong>NID or Passport</strong> — Photo identification</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

      {viewerDocIndex !== null && myDoctorApplication && myDoctorApplication.documents.length > 0 && (
        <CredentialViewerModal
          applicantName={myDoctorApplication.fullName}
          applicantSubline={`BMDC: ${myDoctorApplication.bmdcRegNumber}`}
          documents={myDoctorApplication.documents}
          activeIndex={viewerDocIndex}
          onChangeIndex={(nextIdx) => setViewerDocIndex(nextIdx)}
          onClose={() => setViewerDocIndex(null)}
          resolveUrl={getDoctorCredentialUrl}
        />
      )}
    </div>
  )
}
