import { useState, useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  LogoIcon,
  MenuIcon,
  CloseIcon,
  ArrowRightIcon,
  SunIcon,
  MoonIcon,
  GlobeIcon,
} from './Icons'
import { useLanguage } from '../context/useLanguage'
import { useTheme } from '../context/useTheme'
import { useOptionalApp } from '../context/AppContext'

interface NavbarProps {
  onOpenAuthNotice?: (type: 'login' | 'register') => void
}

export const Navbar = (_props: NavbarProps) => {
  const [isScrolled, setIsScrolled] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { t, language, toggleLanguage } = useLanguage()
  const { theme, toggleTheme } = useTheme()
  const { pathname } = useLocation()
  const app = useOptionalApp()
  const portal = app?.accountPortal ?? null

  const handleHomeOrLogoClick = (closeMenu = false) => {
    if (closeMenu) {
      setMobileMenuOpen(false)
    }
    if (pathname === '/') {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
    }
  }

  const authAction =
    portal === 'doctor'
      ? {
          to: '/doctor/dashboard',
          label: language === 'bn' ? 'ডাক্তার প্যানেল' : 'Doctor Panel',
        }
      : portal === 'doctor_pending'
        ? {
            to: '/doctor-onboarding',
            label: language === 'bn' ? 'ডাক্তার যাচাইকরণ' : 'Doctor Verification',
          }
        : portal === 'admin'
          ? {
              to: '/admin/dashboard',
              label: language === 'bn' ? 'অ্যাডমিন প্যানেল' : 'Admin Panel',
            }
          : portal === 'patient'
            ? {
                to: '/patient/dashboard',
                label: language === 'bn' ? 'রোগী প্যানেল' : 'Patient Panel',
              }
            : pathname === '/login'
              ? {
                  to: '/register',
                  label: language === 'bn' ? 'নিবন্ধন' : 'Register',
                }
              : pathname === '/register'
                ? {
                    to: '/login',
                    label: language === 'bn' ? 'লগইন' : 'Login',
                  }
                : {
                    to: '/login',
                    label: language === 'bn' ? 'লগইন / নিবন্ধন' : 'Login / Register',
                  }

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <header className={`navbar-wrapper ${isScrolled ? 'scrolled' : ''}`}>
      <div className="container nav-container">
        {/* Brand */}
        <Link
          to="/"
          className="nav-brand"
          aria-label="MeetDoc Home"
          onClick={() => handleHomeOrLogoClick(true)}
        >
          <LogoIcon size={34} />
          <div className="brand-text">
            <span className="brand-title">
              Meet<span className="brand-accent">Doc</span>
            </span>
            <span className="brand-tag">{t.nav.brandTag}</span>
          </div>
        </Link>

        {/* Desktop Nav Links */}
        <nav className="nav-links" aria-label="Primary navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            onClick={() => handleHomeOrLogoClick()}
          >
            {t.nav.home}
          </NavLink>
          <NavLink
            to="/doctors"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            {t.nav.findDoctors}
          </NavLink>
          <a href="/#how-it-works" className="nav-link">
            {t.nav.howItWorks}
          </a>
          <NavLink
            to="/about"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            {t.nav.aboutUs}
          </NavLink>
          <NavLink
            to="/faq"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            {t.nav.faq}
          </NavLink>
        </nav>

        {/* Action Controls & Utilities */}
        <div className="nav-actions">
          {/* Language Switcher */}
          <button
            type="button"
            className="btn-util-pill lang-pill"
            onClick={toggleLanguage}
            aria-label={t.nav.langSwitch}
            title={t.nav.langSwitch}
          >
            <GlobeIcon size={16} />
            <span className="lang-text">{language === 'en' ? 'বাংলা' : 'EN'}</span>
          </button>

          {/* Theme Toggle (Light / Dark) */}
          <button
            type="button"
            className="btn-util-pill theme-pill"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.nav.themeToggleLight : t.nav.themeToggleDark}
            title={theme === 'dark' ? t.nav.themeToggleLight : t.nav.themeToggleDark}
          >
            {theme === 'dark' ? <SunIcon size={17} /> : <MoonIcon size={17} />}
          </button>

          {/* Single Dynamic Auth Pill */}
          <Link
            to={authAction.to}
            className="btn btn-primary nav-auth-pill"
          >
            <span>{authAction.label}</span>
            <ArrowRightIcon size={15} />
          </Link>
        </div>

        {/* Mobile Header Controls */}
        <div className="mobile-header-controls">
          <button
            type="button"
            className="btn-util-pill lang-pill mobile-util"
            onClick={toggleLanguage}
            aria-label={t.nav.langSwitch}
          >
            <span className="lang-text">{language === 'en' ? 'বাংলা' : 'EN'}</span>
          </button>

          <button
            type="button"
            className="btn-util-pill theme-pill mobile-util"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.nav.themeToggleLight : t.nav.themeToggleDark}
          >
            {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          </button>

          <button
            type="button"
            className="mobile-toggle"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? t.nav.mobileMenuClose : t.nav.mobileMenuOpen}
          >
            {mobileMenuOpen ? <CloseIcon size={24} /> : <MenuIcon size={24} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="mobile-menu" role="dialog" aria-modal="true">
          <nav className="mobile-nav-links">
            <Link
              to="/"
              className="mobile-nav-link"
              onClick={() => handleHomeOrLogoClick(true)}
            >
              {t.nav.home}
            </Link>
            <Link
              to="/doctors"
              className="mobile-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {t.nav.findDoctors}
            </Link>
            <a
              href="/#how-it-works"
              className="mobile-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {t.nav.howItWorks}
            </a>
            <Link
              to="/about"
              className="mobile-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {t.nav.aboutUs}
            </Link>
            <Link
              to="/faq"
              className="mobile-nav-link"
              onClick={() => setMobileMenuOpen(false)}
            >
              {t.nav.faq}
            </Link>
          </nav>

          <div className="mobile-actions">
            <Link
              to={authAction.to}
              className="btn btn-primary w-full"
              onClick={() => setMobileMenuOpen(false)}
            >
              <span>{authAction.label}</span>
              <ArrowRightIcon size={16} />
            </Link>
          </div>
        </div>
      )}
    </header>
  )
}
