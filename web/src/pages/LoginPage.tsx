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
import { useApp, type AccountPortal } from '../context/AppContext'
import { normalizeEmail, validateEmailAddress } from '../utils/emailValidation'
import type { Role } from '../types/models'

function dashboardPathForRole(role: Role): string {
  if (role === 'doctor') return '/doctor/dashboard'
  if (role === 'admin') return '/admin/dashboard'
  return '/patient/dashboard'
}

export const LoginPage = () => {
  const { t, language } = useLanguage()
  const {
    authLoading,
    session,
    isAuthenticated,
    authUser,
    accountPortal,
    myDoctorApplication,
    dataError,
    signIn,
    signInWithGoogle,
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

  // Automatically route authenticated users strictly to their bound workspace
  useEffect(() => {
    if (authLoading) return

    if (resolvedPortal === 'admin') {
      navigate('/admin/dashboard', { replace: true })
      return
    }

    if (resolvedPortal === 'doctor') {
      const safeRedirect =
        redirectParam && redirectParam.startsWith('/doctor')
          ? redirectParam
          : '/doctor/dashboard'
      navigate(safeRedirect, { replace: true })
      return
    }

    if (resolvedPortal === 'doctor_pending') {
      navigate('/doctor-onboarding', { replace: true })
      return
    }

    if (resolvedPortal === 'patient' && isAuthenticated && authUser) {
      const safeRedirect =
        redirectParam && redirectParam.startsWith('/patient')
          ? redirectParam
          : '/patient/dashboard'
      navigate(safeRedirect, { replace: true })
    }
  }, [authLoading, resolvedPortal, isAuthenticated, authUser, navigate, redirectParam])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    const cleanEmail = normalizeEmail(email)
    const emailIssue = validateEmailAddress(cleanEmail, language)
    if (emailIssue || !password) {
      setErrorMessage(emailIssue || 'Please enter both your email address and password.')
      return
    }

    setIsLoading(true)
    let result: Awaited<ReturnType<typeof signIn>>
    try {
      result = await signIn(cleanEmail, password)
    } catch (err) {
      setIsLoading(false)
      setErrorMessage(err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.')
      return
    }
    setIsLoading(false)

    if (result.needsDoctorOnboarding || result.infoRequestedApplication) {
      navigate('/doctor-onboarding', { replace: true })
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

  const handleGoogleContinue = async () => {
    setErrorMessage(null)
    setIsGoogleLoading(true)
    try {
      const result = await signInWithGoogle(redirectParam)
      if (!result.success) {
        setIsGoogleLoading(false)
        setErrorMessage(result.error || 'Google sign-in failed. Please try again.')
      }
    } catch (err) {
      setIsGoogleLoading(false)
      setErrorMessage(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.')
    }
  }

  const displayedError = errorMessage || (session && !authUser ? dataError : null)

  return (
    <div className="auth-page-wrapper">
      <div className="container auth-container">
        <div className="auth-card">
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
            <div className="auth-sheet-header" style={{ marginBottom: '22px' }}>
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
              <p className="auth-subheading">
                {language === 'bn'
                  ? 'আপনার রোগী বা ডাক্তার প্যানেলে প্রবেশ করতে সাইন ইন করুন'
                  : 'Sign in to continue to your workspace'}
              </p>
            </div>

            {displayedError && (
              <div className="auth-error-banner animate-fadeIn" role="alert">
                {displayedError}
              </div>
            )}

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

            <div className="auth-divider" aria-hidden="true">
              <span>{language === 'bn' ? 'অথবা ইমেইল' : 'or with email'}</span>
            </div>

            <form onSubmit={(e) => void handleLogin(e)} className="auth-form">
              <div className="form-group">
                <label htmlFor="login-email" className="sr-only">
                  {language === 'bn' ? 'ইমেইল ঠিকানা' : 'Email address'}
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
                    className="form-input has-left-icon"
                    placeholder={language === 'bn' ? 'ইমেইল ঠিকানা' : 'Email address'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="login-password" className="sr-only">
                  {language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                </label>
                <div className="auth-input-wrap password-input-wrapper">
                  <span className="auth-input-icon" aria-hidden="true">
                    <LockIcon size={17} />
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    className="form-input has-left-icon has-right-action"
                    placeholder={language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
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

              <button
                type="submit"
                disabled={isLoading || isGoogleLoading}
                className="btn-auth-primary"
                style={{ marginTop: '4px' }}
              >
                <span>
                  {isLoading
                    ? language === 'bn'
                      ? 'লগইন হচ্ছে...'
                      : 'Signing in...'
                    : language === 'bn'
                      ? 'সাইন ইন'
                      : 'Sign In'}
                </span>
                <ArrowRightIcon size={17} />
              </button>
            </form>

            <p className="auth-auto-route-note">
              {language === 'bn'
                ? 'আপনার অ্যাকাউন্টের ধরন অনুযায়ী স্বয়ংক্রিয়ভাবে রোগী বা ডাক্তার প্যানেল খুলবে।'
                : 'Automatically opens your Patient or Doctor panel based on your registered role.'}
            </p>

            <div className="auth-footer-prompt text-center">
              <span>{language === 'bn' ? 'নতুন ব্যবহারকারী?' : 'New here?'}</span>{' '}
              <Link to="/register" className="auth-accent-link">
                {language === 'bn' ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create account'}
              </Link>
            </div>

            <div className="auth-footer-prompt text-center" style={{ marginTop: '0.45rem' }}>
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
