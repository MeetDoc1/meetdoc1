import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogoIcon,
  ShieldCheckIcon,
  InfoIcon,
  UserIcon,
  StethoscopeIcon,
  GoogleIcon,
  MailIcon,
  LockIcon,
  PhoneIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp, type DoctorCredentialFileInput } from '../context/AppContext'

export const RegisterPage = () => {
  const { t, language } = useLanguage()
  const {
    isAuthenticated,
    authUser,
    signUpPatient,
    signUpDoctor,
    signInWithGoogle,
    specialties,
  } = useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectTarget = searchParams.get('redirect') || '/'
  const bookingId = searchParams.get('book')

  const [role, setRole] = useState<'patient' | 'doctor'>('patient')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [licenseId, setLicenseId] = useState('')
  const [nidNumber, setNidNumber] = useState('')
  const [specialty, setSpecialty] = useState('Family Medicine & Primary Care')
  const [degrees, setDegrees] = useState('')
  const [affiliation, setAffiliation] = useState('')
  const [gender, setGender] = useState<'male' | 'female'>('male')
  const [bmdcCertFile, setBmdcCertFile] = useState<File | null>(null)
  const [nidFile, setNidFile] = useState<File | null>(null)
  const [degreeCertFile, setDegreeCertFile] = useState<File | null>(null)
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null)
  const [errorStatus, setErrorStatus] = useState<string | null>(null)

  useEffect(() => {
    if (isAuthenticated && authUser) {
      const target =
        authUser.role === 'doctor'
          ? '/doctor/dashboard'
          : authUser.role === 'admin'
            ? '/admin/dashboard'
            : '/patient/dashboard'
      navigate(target, { replace: true })
    }
  }, [isAuthenticated, authUser, navigate])

  const handleGoogleContinue = async () => {
    setErrorStatus(null)
    setSubmittedStatus(null)
    setIsGoogleLoading(true)
    const target = redirectTarget !== '/' ? redirectTarget : null
    const result = await signInWithGoogle(target)
    if (!result.success) {
      setIsGoogleLoading(false)
      setErrorStatus(result.error || 'Google registration failed. Please try again.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorStatus(null)
    setSubmittedStatus(null)

    if (password.length < 8) {
      setErrorStatus('Password must be at least 8 characters long.')
      return
    }

    if (password !== confirmPassword) {
      setErrorStatus('Passwords do not match. Please re-enter matching passwords.')
      return
    }

    if (!agreedToTerms) {
      setErrorStatus('Please accept the Terms of Service to continue.')
      return
    }

    if (role === 'doctor') {
      if (!licenseId.trim()) {
        setErrorStatus('Please enter your BMDC registration / license number.')
        return
      }
      const credentialFiles: DoctorCredentialFileInput[] = []
      if (bmdcCertFile) {
        credentialFiles.push({
          type: 'bmdc_certificate',
          label: 'BMDC Certificate',
          file: bmdcCertFile,
        })
      }
      if (nidFile) {
        credentialFiles.push({
          type: 'nid',
          label: 'National ID (NID)',
          file: nidFile,
        })
      }
      if (degreeCertFile) {
        credentialFiles.push({
          type: 'medical_degree',
          label: 'Medical Degree Certificate',
          file: degreeCertFile,
        })
      }

      setIsSubmitting(true)
      const result = await signUpDoctor({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        bmdcRegNumber: licenseId.trim(),
        nidNumber: nidNumber.trim() || undefined,
        specialty,
        degrees: degrees.trim() || 'MBBS',
        affiliation: affiliation.trim() || 'Independent Practice',
        gender,
        preferredLanguage: language,
        credentialFiles,
      })
      setIsSubmitting(false)

      if (!result.success) {
        setErrorStatus(result.error || 'Could not submit doctor registration request. Please try again.')
        return
      }

      setSubmittedStatus(
        result.message ||
          'Doctor registration request submitted! Your credentials have been sent to Admin for verification. You can sign in once approved.'
      )
      setFullName('')
      setPhone('')
      setEmail('')
      setPassword('')
      setConfirmPassword('')
      setLicenseId('')
      setNidNumber('')
      setDegrees('')
      setAffiliation('')
      setBmdcCertFile(null)
      setNidFile(null)
      setDegreeCertFile(null)
      setAgreedToTerms(false)
      return
    }

    setIsSubmitting(true)
    const result = await signUpPatient({
      email: email.trim(),
      password,
      fullName: fullName.trim(),
      phone: phone.trim() || undefined,
      preferredLanguage: language,
    })
    setIsSubmitting(false)

    if (!result.success) {
      setErrorStatus(result.error || 'Registration failed. Please try again.')
      return
    }

    if (result.requiresEmailVerification) {
      setSubmittedStatus(
        'Patient account created! Please check your email inbox to verify your address, then sign in.'
      )
    } else {
      navigate('/patient/dashboard', { replace: true })
    }
  }

  return (
    <div className="auth-page-wrapper">
      <div className="container auth-container">
        <div className="auth-card register-auth-card">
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
                  'নতুন অ্যাকাউন্ট'
                ) : (
                  <>
                    <span className="auth-heading-muted">Create your </span>
                    account
                  </>
                )}
              </h1>
            </div>

            <div className="auth-role-tabs">
              <button
                type="button"
                className={`role-tab ${role === 'patient' ? 'active' : ''}`}
                onClick={() => {
                  setRole('patient')
                  setErrorStatus(null)
                  setSubmittedStatus(null)
                }}
              >
                <UserIcon size={16} />
                <span>{language === 'bn' ? 'রোগী' : 'Patient'}</span>
              </button>
              <button
                type="button"
                className={`role-tab ${role === 'doctor' ? 'active' : ''}`}
                onClick={() => {
                  setRole('doctor')
                  setErrorStatus(null)
                  setSubmittedStatus(null)
                }}
              >
                <StethoscopeIcon size={16} />
                <span>{language === 'bn' ? 'ডাক্তার' : 'Doctor'}</span>
              </button>
            </div>

            {role === 'doctor' && (
              <div className="supabase-readiness-pill">
                <InfoIcon size={16} style={{ flexShrink: 0 }} />
                <div className="readiness-text">
                  <span>
                    {language === 'bn'
                      ? 'ডাক্তার নিবন্ধন আবেদন অ্যাডমিন যাচাই ও অনুমোদনের পর সক্রিয় হবে।'
                      : 'Your doctor request will be sent to Admin for BMDC approval before login.'}
                  </span>
                </div>
              </div>
            )}

            {errorStatus && (
              <div className="auth-error-banner animate-fadeIn" role="alert">
                <span>{errorStatus}</span>
              </div>
            )}

            {submittedStatus && (
              <div className="auth-feedback-banner animate-fadeIn" role="status">
                <ShieldCheckIcon size={18} style={{ flexShrink: 0 }} />
                <span>{submittedStatus}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
              <div className="form-group">
                <label htmlFor="reg-name" className="sr-only">
                  {t.auth.nameLabel}
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <UserIcon size={17} />
                  </span>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    autoComplete="name"
                    className="form-input has-left-icon"
                    placeholder={role === 'doctor' ? 'Dr. Full name' : 'Full name'}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reg-phone" className="sr-only">
                  Phone Number
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <PhoneIcon size={17} />
                  </span>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    className="form-input has-left-icon"
                    placeholder="Phone (optional)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              {role === 'doctor' && (
                <>
                  <div className="form-grid-two">
                    <div className="form-group">
                      <label htmlFor="reg-license" className="sr-only">
                        {t.auth.licenseLabel}
                      </label>
                      <div className="auth-input-wrap">
                        <span className="auth-input-icon" aria-hidden="true">
                          <ShieldCheckIcon size={17} />
                        </span>
                        <input
                          id="reg-license"
                          type="text"
                          required
                          className="form-input has-left-icon"
                          placeholder="BMDC License ID (e.g. A-58210)"
                          value={licenseId}
                          onChange={(e) => setLicenseId(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label htmlFor="reg-nid" className="sr-only">
                        NID / Passport Number
                      </label>
                      <input
                        id="reg-nid"
                        type="text"
                        className="form-input"
                        placeholder="NID Number (e.g. 1990123456789)"
                        value={nidNumber}
                        onChange={(e) => setNidNumber(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-grid-two">
                    <div className="form-group">
                      <label htmlFor="reg-degrees" className="sr-only">
                        Degrees
                      </label>
                      <input
                        id="reg-degrees"
                        type="text"
                        className="form-input"
                        placeholder="Degrees (e.g. MBBS, FCPS)"
                        value={degrees}
                        onChange={(e) => setDegrees(e.target.value)}
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="reg-gender" className="sr-only">
                        Gender
                      </label>
                      <select
                        id="reg-gender"
                        className="form-select"
                        value={gender}
                        onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                      >
                        <option value="male">{language === 'bn' ? 'পুরুষ' : 'Male'}</option>
                        <option value="female">{language === 'bn' ? 'মহিলা' : 'Female'}</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="reg-affiliation" className="sr-only">
                      Hospital or Clinic Affiliation
                    </label>
                    <input
                      id="reg-affiliation"
                      type="text"
                      className="form-input"
                      placeholder="Hospital / Clinic Affiliation (optional)"
                      value={affiliation}
                      onChange={(e) => setAffiliation(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="reg-specialty" className="sr-only">
                      {t.auth.specialtyLabel}
                    </label>
                    <select
                      id="reg-specialty"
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

                  {/* Verification Document Uploads (BMDC Certificate, NID, Degree) */}
                  <div
                    style={{
                      padding: '12px',
                      borderRadius: '12px',
                      border: '1px solid var(--color-border)',
                      backgroundColor: 'var(--color-bg-subtle, rgba(148,163,184,0.08))',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      marginBottom: '4px',
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-text-title)' }}>
                      {language === 'bn'
                        ? 'যাচাইকরণ নথি আপলোড করুন (PDF, JPG, PNG — সর্বোচ্চ ১০ এমবি)'
                        : 'Verification Documents (PDF, JPG, PNG — max 10 MB)'}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label htmlFor="doc-bmdc-cert" style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                        BMDC Registration Certificate
                      </label>
                      <input
                        id="doc-bmdc-cert"
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        className="form-input"
                        style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                        onChange={(e) => setBmdcCertFile(e.target.files?.[0] || null)}
                      />
                      {bmdcCertFile && (
                        <span style={{ fontSize: '0.74rem', color: 'var(--color-primary)' }}>
                          Selected: {bmdcCertFile.name}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label htmlFor="doc-nid" style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                        National ID (NID / Passport)
                      </label>
                      <input
                        id="doc-nid"
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        className="form-input"
                        style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                        onChange={(e) => setNidFile(e.target.files?.[0] || null)}
                      />
                      {nidFile && (
                        <span style={{ fontSize: '0.74rem', color: 'var(--color-primary)' }}>
                          Selected: {nidFile.name}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label htmlFor="doc-degree" style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                        Medical Degree Certificate (MBBS / FCPS / MD)
                      </label>
                      <input
                        id="doc-degree"
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        className="form-input"
                        style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                        onChange={(e) => setDegreeCertFile(e.target.files?.[0] || null)}
                      />
                      {degreeCertFile && (
                        <span style={{ fontSize: '0.74rem', color: 'var(--color-primary)' }}>
                          Selected: {degreeCertFile.name}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}

              <div className="form-group">
                <label htmlFor="reg-email" className="sr-only">
                  {t.auth.emailLabel}
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <MailIcon size={17} />
                  </span>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    className="form-input has-left-icon"
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-two">
                <div className="form-group">
                  <label htmlFor="reg-password" className="sr-only">
                    {t.auth.passwordLabel}
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon" aria-hidden="true">
                      <LockIcon size={17} />
                    </span>
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="form-input has-left-icon has-right-action"
                      placeholder="Password (8+)"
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

                <div className="form-group">
                  <label htmlFor="reg-confirm-password" className="sr-only">
                    {t.auth.confirmPasswordLabel}
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon" aria-hidden="true">
                      <LockIcon size={17} />
                    </span>
                    <input
                      id="reg-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="form-input has-left-icon"
                      placeholder="Confirm password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="form-options-row terms-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    required
                    checked={agreedToTerms}
                    onChange={(e) => setAgreedToTerms(e.target.checked)}
                  />
                  <span className="terms-text">
                    {language === 'bn'
                      ? 'শর্তাবলী ও গোপনীয়তা নীতিতে সম্মত'
                      : 'I agree to Terms & Privacy Policy'}
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-auth-primary"
              >
                <span>
                  {isSubmitting
                    ? role === 'doctor'
                      ? 'Submitting Request...'
                      : 'Creating...'
                    : role === 'doctor'
                      ? 'Submit Doctor Request'
                      : 'Create Account'}
                </span>
              </button>
            </form>

            {role === 'patient' && (
              <>
                <div className="auth-divider" aria-hidden="true">
                  <span>{language === 'bn' ? 'অথবা' : 'or'}</span>
                </div>

                <button
                  type="button"
                  disabled={isSubmitting || isGoogleLoading}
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
              </>
            )}

            <div className="auth-footer-prompt text-center">
              <span>{language === 'bn' ? 'ইতিমধ্যে অ্যাকাউন্ট আছে?' : 'Have an account?'}</span>{' '}
              <Link
                to={bookingId ? `/login?redirect=${redirectTarget}&book=${bookingId}` : '/login'}
                className="auth-accent-link"
              >
                {language === 'bn' ? 'লগইন' : 'Sign in'}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
