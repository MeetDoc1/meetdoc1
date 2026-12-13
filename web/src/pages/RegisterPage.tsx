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
  ArrowRightIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp, type AccountPortal } from '../context/AppContext'
import { validatePasswordStrength } from '../utils/passwordPolicy'
import { normalizeEmail, validateEmailAddress } from '../utils/emailValidation'

export const RegisterPage = () => {
  const { t, language } = useLanguage()
  const {
    authLoading,
    session,
    isAuthenticated,
    authUser,
    accountPortal,
    myDoctorApplication,
    signUpPatient,
    signUpDoctorAccount,
    signInWithGoogle,
  } = useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectTarget = searchParams.get('redirect') || '/'
  const bookingId = searchParams.get('book')
  const roleParam = searchParams.get('role')

  const [role, setRole] = useState<'patient' | 'doctor'>(
    roleParam === 'doctor' ? 'doctor' : 'patient'
  )
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null)
  const [errorStatus, setErrorStatus] = useState<string | null>(null)

  const resolvedPortal: AccountPortal =
    accountPortal ??
    (authUser
      ? authUser.role === 'admin'
        ? 'admin'
        : authUser.role === 'doctor'
          ? 'doctor'
          : 'patient'
      : session?.user &&
          (Boolean(myDoctorApplication) ||
            session.user.user_metadata?.signup_intent === 'doctor')
        ? myDoctorApplication?.status === 'APPROVED'
          ? 'doctor'
          : 'doctor_pending'
        : null)

  useEffect(() => {
    if (authLoading) return

    if (resolvedPortal === 'admin') {
      navigate('/admin/dashboard', { replace: true })
      return
    }
    if (resolvedPortal === 'doctor') {
      navigate('/doctor/dashboard', { replace: true })
      return
    }
    if (resolvedPortal === 'doctor_pending') {
      navigate('/doctor-onboarding', { replace: true })
      return
    }
    if (resolvedPortal === 'patient' && isAuthenticated && authUser) {
      navigate('/patient/dashboard', { replace: true })
    }
  }, [authLoading, resolvedPortal, isAuthenticated, authUser, navigate])

  const handleGoogleContinue = async () => {
    setErrorStatus(null)
    setSubmittedStatus(null)
    setIsGoogleLoading(true)
    const target = redirectTarget !== '/' ? redirectTarget : null
    const result = await signInWithGoogle(target, role)
    if (!result.success) {
      setIsGoogleLoading(false)
      setErrorStatus(result.error || 'Google registration failed. Please try again.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorStatus(null)
    setSubmittedStatus(null)

    const cleanEmail = normalizeEmail(email)
    const emailIssue = validateEmailAddress(cleanEmail, language)
    if (emailIssue) {
      setErrorStatus(emailIssue)
      return
    }

    const passwordIssue = validatePasswordStrength(password, language)
    if (passwordIssue) {
      setErrorStatus(passwordIssue)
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
      setIsSubmitting(true)
      const result = await signUpDoctorAccount({
        email: cleanEmail,
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        preferredLanguage: language,
      })
      setIsSubmitting(false)

      if (!result.success) {
        setErrorStatus(result.error || 'Could not create doctor account. Please try again.')
        return
      }

      if (result.requiresEmailVerification) {
        setSubmittedStatus(
          'Doctor account created! Verify your email inbox, then sign in to upload your mandatory BMDC, MBBS/degree, and NID/Passport certifications.'
        )
        return
      }

      navigate('/doctor-onboarding', { replace: true })
      return
    }

    setIsSubmitting(true)
    const result = await signUpPatient({
      email: cleanEmail,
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
              <LogoIcon size={36} />
              <div className="brand-text">
                <span className="brand-title">
                  Meet<span className="brand-accent">Doc</span>
                </span>
                <span className="brand-tag">{t.nav.brandTag}</span>
              </div>
            </Link>
          </div>

          <div className="auth-sheet">
            <div className="auth-sheet-header" style={{ marginBottom: '18px' }}>
              <h1 className="auth-heading">
                {language === 'bn' ? (
                  'নতুন অ্যাকাউন্ট'
                ) : (
                  <>
                    <span className="auth-heading-muted">Create </span>
                    account
                  </>
                )}
              </h1>
              <p className="auth-subheading">
                {language === 'bn'
                  ? 'আপনার ভূমিকা নির্বাচন করুন — পরবর্তীতে সেই প্যানেলই খুলবে'
                  : 'Choose your account type to get started'}
              </p>
            </div>

            <div className="auth-role-tabs" role="tablist" aria-label="Account role">
              <button
                type="button"
                role="tab"
                aria-selected={role === 'patient'}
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
                role="tab"
                aria-selected={role === 'doctor'}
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
              <div className="auth-role-hint">
                <InfoIcon size={15} style={{ flexShrink: 0, color: 'var(--color-primary)' }} />
                <span>
                  {language === 'bn'
                    ? 'ধাপ ১/২: গুগল বা ইমেইল দিয়ে ডাক্তার অ্যাকাউন্ট খুলুন। পরের ধাপে বিএমডিসি, এমবিবিএস ও এনআইডি সনদ আপলোড করবেন।'
                    : 'Step 1 of 2 · Register with Google or Email, then upload your BMDC, Degree & NID on the next screen.'}
                </span>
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
                  : role === 'doctor'
                    ? language === 'bn'
                      ? 'ডাক্তার হিসেবে গুগলে নিবন্ধন করুন'
                      : 'Continue with Google as Doctor'
                    : language === 'bn'
                      ? 'গুগল দিয়ে চালিয়ে যান'
                      : 'Continue with Google'}
              </span>
            </button>

            <div className="auth-divider" aria-hidden="true">
              <span>{language === 'bn' ? 'অথবা ইমেইল' : 'or with email'}</span>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
              <div className="form-group">
                <label htmlFor="reg-name" className="sr-only">
                  {role === 'doctor' ? 'Doctor full name' : 'Full name'}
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
                    placeholder={
                      role === 'doctor'
                        ? language === 'bn'
                          ? 'ডা. পূর্ণ নাম'
                          : 'Dr. Full name'
                        : language === 'bn'
                          ? 'পূর্ণ নাম'
                          : 'Full name'
                    }
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-two">
                <div className="form-group">
                  <label htmlFor="reg-email" className="sr-only">
                    Email address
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
                      placeholder={language === 'bn' ? 'ইমেইল ঠিকানা' : 'Email address'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="reg-phone" className="sr-only">
                    Phone (optional)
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
                      placeholder={language === 'bn' ? 'ফোন (ঐচ্ছিক)' : 'Phone (optional)'}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="form-grid-two">
                <div className="form-group">
                  <label htmlFor="reg-password" className="sr-only">
                    Password
                  </label>
                  <div className="auth-input-wrap password-input-wrapper">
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
                      placeholder={language === 'bn' ? 'পাসওয়ার্ড (৮+)' : 'Password (8+)'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword
                        ? language === 'bn'
                          ? 'লুকান'
                          : 'Hide'
                        : language === 'bn'
                          ? 'দেখুন'
                          : 'Show'}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="reg-confirm" className="sr-only">
                    Confirm password
                  </label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon" aria-hidden="true">
                      <LockIcon size={17} />
                    </span>
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      className="form-input has-left-icon"
                      placeholder={language === 'bn' ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <p style={{ margin: '-4px 0 8px', fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn'
                  ? 'কমপক্ষে ৮ অক্ষর: বড় হাতের অক্ষর, ছোট হাতের অক্ষর, সংখ্যা ও একটি বিশেষ চিহ্ন (@, #, !) দিন।'
                  : 'Minimum 8 characters with uppercase, lowercase, a number, and a special character (e.g. @, #, !).'}
              </p>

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
                disabled={isSubmitting || isGoogleLoading}
                className="btn-auth-primary"
              >
                <span>
                  {isSubmitting
                    ? 'Creating Account...'
                    : role === 'doctor'
                      ? 'Continue to Doctor Certifications'
                      : 'Create Account'}
                </span>
                <ArrowRightIcon size={17} />
              </button>
            </form>

            <div className="auth-footer-prompt text-center">
              <span>{language === 'bn' ? 'ইতিমধ্যে অ্যাকাউন্ট আছে?' : 'Have an account?'}</span>{' '}
              <Link
                to={bookingId ? `/login?redirect=${redirectTarget}&book=${bookingId}` : '/login'}
                className="auth-accent-link"
              >
                {language === 'bn' ? 'সাইন ইন' : 'Sign in'}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
