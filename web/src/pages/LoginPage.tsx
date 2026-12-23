import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogoIcon,
  ArrowRightIcon,
  GoogleIcon,
  MailIcon,
  LockIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp, type DoctorCredentialFileInput } from '../context/AppContext'
import type { Role, DoctorApplicationItem } from '../types/models'

function dashboardPathForRole(role: Role): string {
  if (role === 'doctor') return '/doctor/dashboard'
  if (role === 'admin') return '/admin/dashboard'
  return '/patient/dashboard'
}

export const LoginPage = () => {
  const { t, language } = useLanguage()
  const {
    isAuthenticated,
    authUser,
    signIn,
    signInWithGoogle,
    resubmitDoctorApplication,
    signOut,
  } = useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectParam = searchParams.get('redirect')
  const oauthError = searchParams.get('error_description') || searchParams.get('error')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(oauthError)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  // Inline Doctor Info-Requested Resubmission State
  const [infoReqApp, setInfoReqApp] = useState<DoctorApplicationItem | null>(null)
  const [resubmitPhone, setResubmitPhone] = useState('')
  const [resubmitBmdc, setResubmitBmdc] = useState('')
  const [resubmitNid, setResubmitNid] = useState('')
  const [resubmitDegrees, setResubmitDegrees] = useState('')
  const [resubmitAffiliation, setResubmitAffiliation] = useState('')
  const [resubmitResponse, setResubmitResponse] = useState('')
  const [resubmitCertFile, setResubmitCertFile] = useState<File | null>(null)
  const [resubmitNidFile, setResubmitNidFile] = useState<File | null>(null)
  const [resubmitOtherFile, setResubmitOtherFile] = useState<File | null>(null)
  const [isResubmitting, setIsResubmitting] = useState(false)

  // Redirect authenticated users (manual login or returning Google OAuth session)
  useEffect(() => {
    if (isAuthenticated && authUser) {
      const defaultTarget = dashboardPathForRole(authUser.role)
      const safeRedirect =
        redirectParam && redirectParam.startsWith(`/${authUser.role}`)
          ? redirectParam
          : defaultTarget
      navigate(safeRedirect, { replace: true })
    }
  }, [isAuthenticated, authUser, navigate, redirectParam])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email address and password.')
      return
    }

    setIsLoading(true)
    const result = await signIn(email.trim(), password)
    setIsLoading(false)

    if (result.infoRequestedApplication) {
      const app = result.infoRequestedApplication
      setInfoReqApp(app)
      setResubmitPhone(app.phone || '')
      setResubmitBmdc(app.bmdcRegNumber || '')
      setResubmitNid(app.nidNumber || '')
      setResubmitDegrees(app.degrees || '')
      setResubmitAffiliation(app.affiliation || '')
      setResubmitResponse('')
      setResubmitCertFile(null)
      setResubmitNidFile(null)
      setResubmitOtherFile(null)
      return
    }

    if (!result.success || !result.role) {
      setErrorMessage(result.error || 'Authentication failed. Please verify your credentials.')
      return
    }

    const defaultTarget = dashboardPathForRole(result.role)
    const safeRedirect =
      redirectParam && redirectParam.startsWith(`/${result.role}`)
        ? redirectParam
        : defaultTarget

    navigate(safeRedirect, { replace: true })
  }

  const handleResubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!infoReqApp) return
    setErrorMessage(null)

    const newFiles: DoctorCredentialFileInput[] = []
    if (resubmitCertFile) {
      newFiles.push({
        type: 'bmdc_certificate',
        label: 'Updated BMDC Certificate',
        file: resubmitCertFile,
      })
    }
    if (resubmitNidFile) {
      newFiles.push({
        type: 'nid',
        label: 'Updated National ID (NID)',
        file: resubmitNidFile,
      })
    }
    if (resubmitOtherFile) {
      newFiles.push({
        type: 'other',
        label: 'Additional Supporting Document',
        file: resubmitOtherFile,
      })
    }

    setIsResubmitting(true)
    const res = await resubmitDoctorApplication({
      applicationId: infoReqApp.id,
      userId: infoReqApp.userId,
      applicantResponse: resubmitResponse,
      phone: resubmitPhone,
      bmdcRegNumber: resubmitBmdc,
      nidNumber: resubmitNid,
      degrees: resubmitDegrees,
      affiliation: resubmitAffiliation,
      existingDocuments: infoReqApp.documents,
      newCredentialFiles: newFiles,
    })
    setIsResubmitting(false)

    if (!res.success) {
      setErrorMessage(res.error || 'Failed to resubmit application. Please try again.')
      return
    }

    setInfoReqApp(null)
    setStatusMessage(
      res.message ||
        'Your updated details and documents have been sent back to Admin for approval.'
    )
  }

  const handleCancelResubmit = async () => {
    await signOut()
    setInfoReqApp(null)
    setErrorMessage(null)
  }

  const handleGoogleContinue = async () => {
    setErrorMessage(null)
    setIsGoogleLoading(true)
    const result = await signInWithGoogle(redirectParam)
    if (!result.success) {
      setIsGoogleLoading(false)
      setErrorMessage(result.error || 'Google sign-in failed. Please try again.')
    }
  }

  return (
    <div className="auth-page-wrapper">
      <div className="container auth-container">
        <div className="auth-card">
          <div className="auth-stage-header">
            <Link to="/" className="auth-brand" aria-label="MeetDoc Home">
              <LogoIcon size={38} />
              <div className="brand-text">
                <span className="brand-title">
                  Meet<span className="brand-accent">Doc</span>
                </span>
                <span className="brand-tag">{t.nav.brandTag}</span>
              </div>
            </Link>
          </div>

          <div className="auth-sheet">
            <div className="auth-sheet-header">
              <h1 className="auth-heading">
                {language === 'bn' ? (
                  'মিটডক-এ স্বাগতম'
                ) : (
                  <>
                    <span className="auth-heading-muted">Welcome </span>
                    back
                  </>
                )}
              </h1>
            </div>

            {errorMessage && (
              <div className="auth-error-banner animate-fadeIn" role="alert">
                {errorMessage}
              </div>
            )}

            {statusMessage && (
              <div className="auth-feedback-banner animate-fadeIn" role="status">
                {statusMessage}
              </div>
            )}

            {infoReqApp ? (
              <form
                onSubmit={(e) => void handleResubmitApplication(e)}
                className="auth-form"
                style={{ gap: '0.75rem' }}
              >
                <div
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    backgroundColor: '#fef3c7',
                    border: '1px solid #f59e0b',
                    color: '#92400e',
                    fontSize: '0.84rem',
                  }}
                >
                  <strong>Additional Information Requested by Admin</strong>
                  <p style={{ margin: '6px 0 0' }}>
                    {infoReqApp.infoRequestMessage ||
                      'Please review and provide the missing verification details/documents below.'}
                  </p>
                </div>

                <div className="form-group">
                  <label htmlFor="resub-bmdc" className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    BMDC Registration Number
                  </label>
                  <input
                    id="resub-bmdc"
                    type="text"
                    required
                    className="form-input"
                    value={resubmitBmdc}
                    onChange={(e) => setResubmitBmdc(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="resub-nid" className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    NID Number
                  </label>
                  <input
                    id="resub-nid"
                    type="text"
                    className="form-input"
                    placeholder="National ID Number"
                    value={resubmitNid}
                    onChange={(e) => setResubmitNid(e.target.value)}
                  />
                </div>

                <div className="form-grid-two">
                  <div className="form-group">
                    <label htmlFor="resub-phone" className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                      Phone
                    </label>
                    <input
                      id="resub-phone"
                      type="tel"
                      className="form-input"
                      value={resubmitPhone}
                      onChange={(e) => setResubmitPhone(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="resub-degrees" className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                      Degrees
                    </label>
                    <input
                      id="resub-degrees"
                      type="text"
                      className="form-input"
                      value={resubmitDegrees}
                      onChange={(e) => setResubmitDegrees(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="resub-affiliation" className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    Hospital / Clinic Affiliation
                  </label>
                  <input
                    id="resub-affiliation"
                    type="text"
                    className="form-input"
                    value={resubmitAffiliation}
                    onChange={(e) => setResubmitAffiliation(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="resub-response" className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                    Your Response to Admin
                  </label>
                  <textarea
                    id="resub-response"
                    rows={2}
                    className="form-input"
                    placeholder="Explain the updated details or uploaded documents..."
                    value={resubmitResponse}
                    onChange={(e) => setResubmitResponse(e.target.value)}
                  />
                </div>

                <div
                  style={{
                    padding: '10px',
                    borderRadius: '10px',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    fontSize: '0.78rem',
                  }}
                >
                  <strong>Upload Additional / Updated Documents</strong>
                  {infoReqApp.documents.length > 0 && (
                    <div style={{ color: 'var(--color-text-muted)' }}>
                      Previously uploaded: {infoReqApp.documents.map((d) => d.label).join(', ')}
                    </div>
                  )}
                  <label>
                    BMDC Certificate:
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="form-input"
                      style={{ padding: '5px 8px', marginTop: '3px' }}
                      onChange={(e) => setResubmitCertFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <label>
                    National ID (NID):
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="form-input"
                      style={{ padding: '5px 8px', marginTop: '3px' }}
                      onChange={(e) => setResubmitNidFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <label>
                    Additional Document (Degree / Renewal):
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="form-input"
                      style={{ padding: '5px 8px', marginTop: '3px' }}
                      onChange={(e) => setResubmitOtherFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <button type="submit" disabled={isResubmitting} className="btn-auth-primary">
                  <span>{isResubmitting ? 'Submitting Updates...' : 'Resubmit for Admin Review'}</span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isResubmitting}
                  onClick={() => void handleCancelResubmit()}
                  style={{ width: '100%' }}
                >
                  Cancel & Sign Out
                </button>
              </form>
            ) : (
            <>
            <form onSubmit={(e) => void handleLogin(e)} className="auth-form">
              <div className="form-group">
                <label htmlFor="login-email" className="sr-only">
                  {t.auth.emailLabel}
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <MailIcon size={17} />
                  </span>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder={language === 'bn' ? 'ইমেইল' : 'Email address'}
                    className="form-input has-left-icon"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="login-password" className="sr-only">
                  {t.auth.passwordLabel}
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <LockIcon size={17} />
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder={language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                    className="form-input has-left-icon has-right-action"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || isGoogleLoading}
                className="btn-auth-primary"
              >
                <span>
                  {isLoading
                    ? language === 'bn'
                      ? 'লগইন হচ্ছে...'
                      : 'Signing in...'
                    : language === 'bn'
                      ? 'লগইন'
                      : 'Sign In'}
                </span>
                <ArrowRightIcon size={17} />
              </button>
            </form>

            <div className="auth-divider" aria-hidden="true">
              <span>{language === 'bn' ? 'অথবা' : 'or'}</span>
            </div>

            <button
              type="button"
              disabled={isLoading || isGoogleLoading}
              onClick={() => void handleGoogleContinue()}
              className="btn-google"
            >
              <GoogleIcon size={18} />
              <span>
                {isGoogleLoading
                  ? language === 'bn'
                    ? 'সংযোগ হচ্ছে...'
                    : 'Connecting...'
                  : language === 'bn'
                    ? 'গুগল দিয়ে চালিয়ে যান'
                    : 'Continue with Google'}
              </span>
            </button>

            <div className="auth-footer-prompt text-center">
              <span>{language === 'bn' ? 'নতুন ব্যবহারকারী?' : 'New here?'}</span>{' '}
              <Link to="/register" className="auth-accent-link">
                {language === 'bn' ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create account'}
              </Link>
            </div>
            </>
            )}

            <div className="auth-footer-prompt text-center" style={{ marginTop: '0.5rem' }}>
              <Link to="/" className="auth-back-link">
                ← {t.dashboard.backToHome}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
