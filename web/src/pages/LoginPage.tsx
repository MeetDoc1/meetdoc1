import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogoIcon,
  ArrowRightIcon,
  AlertCircleIcon,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useApp } from '../context/AppContext'
import type { Role } from '../types/models'

function dashboardPathForRole(role: Role): string {
  if (role === 'doctor') return '/doctor/dashboard'
  if (role === 'admin') return '/admin/dashboard'
  return '/patient/dashboard'
}

export const LoginPage = () => {
  const { t, language } = useLanguage()
  const { isSupabaseReady, isAuthenticated, authUser, signIn } = useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const redirectParam = searchParams.get('redirect')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Redirect already-authenticated users straight to their dashboard
  useEffect(() => {
    if (isAuthenticated && authUser) {
      navigate(dashboardPathForRole(authUser.role), { replace: true })
    }
  }, [isAuthenticated, authUser, navigate])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email address and password.')
      return
    }

    setIsLoading(true)
    const result = await signIn(email.trim(), password)
    setIsLoading(false)

    if (!result.success || !result.role) {
      setErrorMessage(result.error || 'Authentication failed. Please verify your credentials.')
      return
    }

    const defaultTarget = dashboardPathForRole(result.role)
    const safeRedirect =
      redirectParam &&
      redirectParam.startsWith(`/${result.role}`)
        ? redirectParam
        : defaultTarget

    navigate(safeRedirect, { replace: true })
  }

  return (
    <div className="auth-page-wrapper">
      <div className="container auth-container">
        <div className="auth-card">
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

            <h1 className="auth-heading">{t.auth.loginTitle}</h1>
            <p className="auth-subheading">
              {language === 'bn'
                ? 'আপনার মিটডক অ্যাকাউন্টে প্রবেশ করতে ইমেইল ও পাসওয়ার্ড দিন।'
                : 'Sign in with your MeetDoc account. You will be routed automatically to your Patient, Doctor, or Admin dashboard.'}
            </p>
          </div>

          {!isSupabaseReady && (
            <div
              role="alert"
              style={{
                padding: '12px 14px',
                backgroundColor: '#fef3c7',
                border: '1px solid #f59e0b',
                borderRadius: '8px',
                color: '#92400e',
                fontSize: '0.84rem',
                marginBottom: '1rem',
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start',
              }}
            >
              <AlertCircleIcon size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                Supabase credentials are not configured in <code>web/.env</code>. Add{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to enable authentication.
              </span>
            </div>
          )}

          {errorMessage && (
            <div
              style={{
                padding: '10px 14px',
                backgroundColor: '#fee2e2',
                border: '1px solid #fca5a5',
                borderRadius: '8px',
                color: '#991b1b',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}
              role="alert"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={(e) => void handleLogin(e)} className="auth-form">
            <div className="form-group">
              <label htmlFor="login-email" className="form-label">
                {t.auth.emailLabel}
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-group">
              <div className="label-with-link">
                <label htmlFor="login-password" className="form-label">
                  {t.auth.passwordLabel}
                </label>
              </div>
              <div className="password-input-wrap">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="form-input"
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

            <div className="form-options-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>{t.auth.rememberMe}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isLoading || !isSupabaseReady}
              className="btn btn-primary btn-block btn-lg"
              style={{ gap: '8px' }}
            >
              <span>
                {isLoading
                  ? language === 'bn'
                    ? 'যাচাই করা হচ্ছে...'
                    : 'Signing in...'
                  : language === 'bn'
                  ? 'লগইন করুন'
                  : 'Sign In'}
              </span>
              <ArrowRightIcon size={18} />
            </button>
          </form>

          <div className="auth-footer-prompt text-center" style={{ marginTop: '1.25rem' }}>
            <span>{t.auth.noAccount}</span>{' '}
            <Link to="/register" className="auth-accent-link">
              {t.auth.registerLink}
            </Link>
          </div>

          <div className="auth-footer-prompt text-center" style={{ marginTop: '0.75rem' }}>
            <Link to="/" className="auth-accent-link">
              ← {t.dashboard.backToHome}
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
