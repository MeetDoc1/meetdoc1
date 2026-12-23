import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogoIcon,
  ShieldCheckIcon,
  InfoIcon,
  UserIcon,
  StethoscopeIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp } from '../context/AppContext'

export const RegisterPage = () => {
  const { t, language } = useLanguage()
  const { isSupabaseReady, signUpPatient, specialties } = useApp()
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
  const [specialty, setSpecialty] = useState('Family Medicine & Primary Care')
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submittedStatus, setSubmittedStatus] = useState<string | null>(null)
  const [errorStatus, setErrorStatus] = useState<string | null>(null)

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

    // POLICY ENFORCEMENT: Doctors cannot self-register via public signup;
    // database trigger `handle_new_user()` forces all public signups to role = 'patient'.
    if (role === 'doctor') {
      setSubmittedStatus(
        'Doctor accounts require BMDC credential verification and are provisioned exclusively by a Platform Administrator via Admin → Doctor Management.'
      )
      return
    }

    if (!isSupabaseReady) {
      setErrorStatus(
        'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to web/.env before registering.'
      )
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
          <div className="auth-card-header text-center">
            <Link to="/" className="auth-brand" aria-label="MeetDoc Home">
              <LogoIcon size={40} />
              <div className="brand-text">
                <span className="brand-title">
                  Meet<span className="brand-accent">Doc</span>
                </span>
                <span className="brand-tag">{t.nav.brandTag}</span>
              </div>
            </Link>

            <h1 className="auth-heading">{t.auth.registerTitle}</h1>
            <p className="auth-subheading">{t.auth.registerSubtitle}</p>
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
              <UserIcon size={18} />
              <span>{t.auth.tabPatient}</span>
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
              <StethoscopeIcon size={18} />
              <span>{t.auth.tabDoctor}</span>
            </button>
          </div>

          {role === 'doctor' && (
            <div className="supabase-readiness-pill">
              <InfoIcon size={16} />
              <div className="readiness-text">
                <strong>Admin-Verified Doctor Onboarding</strong>
                <p>
                  For clinical safety, public self-registration creates Patient accounts only. Verified Doctor accounts are provisioned by Platform Administrators after BMDC license review.
                </p>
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
              <ShieldCheckIcon size={18} className="text-teal" />
              <span>{submittedStatus}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
            <div className="form-group">
              <label htmlFor="reg-name" className="form-label">
                {t.auth.nameLabel}
              </label>
              <input
                id="reg-name"
                type="text"
                required
                autoComplete="name"
                className="form-input"
                placeholder={role === 'doctor' ? 'Dr. Jane Doe' : 'Jane Doe'}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            {role === 'patient' && (
              <div className="form-group">
                <label htmlFor="reg-phone" className="form-label">
                  Phone Number (Optional)
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  className="form-input"
                  placeholder="+880 17XX-XXXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            )}

            {role === 'doctor' && (
              <>
                <div className="form-group">
                  <label htmlFor="reg-license" className="form-label">
                    {t.auth.licenseLabel}
                  </label>
                  <input
                    id="reg-license"
                    type="text"
                    required
                    className="form-input"
                    placeholder="e.g. A-45892"
                    value={licenseId}
                    onChange={(e) => setLicenseId(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="reg-specialty" className="form-label">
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
              </>
            )}

            <div className="form-group">
              <label htmlFor="reg-email" className="form-label">
                {t.auth.emailLabel}
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                className="form-input"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-grid-two">
              <div className="form-group">
                <label htmlFor="reg-password" className="form-label">
                  {t.auth.passwordLabel}
                </label>
                <div className="password-input-wrap">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="form-input"
                    placeholder="Min 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reg-confirm-password" className="form-label">
                  {t.auth.confirmPasswordLabel}
                </label>
                <input
                  id="reg-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="form-input"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            <div className="form-options-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                />
                <span>Show passwords</span>
              </label>
            </div>

            <div className="form-options-row terms-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  required
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                />
                <span className="terms-text">{t.auth.termsAgreement}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || (role === 'patient' && !isSupabaseReady)}
              className="btn btn-primary btn-block btn-lg"
            >
              <span>{isSubmitting ? 'Creating account...' : t.auth.createAccountBtn}</span>
            </button>
          </form>

          <div className="auth-footer-prompt text-center">
            <span>{t.auth.haveAccount}</span>{' '}
            <Link
              to={bookingId ? `/login?redirect=${redirectTarget}&book=${bookingId}` : '/login'}
              className="auth-accent-link"
            >
              {t.auth.loginLink}
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
