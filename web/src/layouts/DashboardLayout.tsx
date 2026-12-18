import { useState } from 'react'
import { Outlet, NavLink, useNavigate, Link } from 'react-router-dom'
import {
  LogoIcon,
  LayoutDashboardIcon,
  SearchIcon,
  CalendarIcon,
  BotIcon,
  FileTextIcon,
  BellIcon,
  UserIcon,
  StethoscopeIcon,
  ClockIcon,
  UsersIcon,
  VideoIcon,
  DollarSignIcon,
  StarIcon,
  ShieldCheckIcon,
  LockIcon,
  ActivityIcon,
  SunIcon,
  MoonIcon,
  GlobeIcon,
  LogOutIcon,
  MenuIcon,
  CloseIcon,
  ArrowRightIcon,
  AlertCircleIcon,
  type IconProps,
} from '../components/Icons'
import { useLanguage } from '../context/useLanguage'
import { useTheme } from '../context/useTheme'
import { useApp } from '../context/AppContext'
import type { Role } from '../types/models'

export const DashboardLayout = () => {
  const { t, language, setLanguage } = useLanguage()
  const { theme, toggleTheme } = useTheme()
  const {
    authUser,
    currentRole,
    currentPatient,
    currentDoctor,
    unreadNotificationCount,
    signOut,
    dataLoading,
    dataError,
    refreshAllData,
    activeMedicineAlerts = [],
    dismissMedicineAlert,
    markNotificationAsRead,
  } = useApp()
  const navigate = useNavigate()
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const activeRole: Role = authUser?.role ?? currentRole

  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } finally {
      setSigningOut(false)
    }
  }

  interface NavItem {
    to: string
    label: string
    icon: React.ComponentType<IconProps>
    badge?: number
  }

  const patientNav: NavItem[] = [
    { to: '/patient/dashboard', label: t.dashboard.overview, icon: LayoutDashboardIcon },
    { to: '/patient/find-doctors', label: t.dashboard.findDoctors, icon: SearchIcon },
    { to: '/patient/appointments', label: t.dashboard.appointments, icon: CalendarIcon },
    { to: '/patient/ai-assistant', label: t.dashboard.aiAssistant, icon: BotIcon },
    { to: '/patient/medical-records', label: t.dashboard.medicalRecords, icon: FileTextIcon },
    {
      to: '/patient/notifications',
      label: t.dashboard.notifications,
      icon: BellIcon,
      badge: unreadNotificationCount > 0 ? unreadNotificationCount : undefined,
    },
    { to: '/patient/profile', label: t.dashboard.profile, icon: UserIcon },
  ]

  const doctorNav: NavItem[] = [
    { to: '/doctor/dashboard', label: t.dashboard.overview, icon: LayoutDashboardIcon },
    { to: '/doctor/schedule', label: t.dashboard.schedule, icon: CalendarIcon },
    { to: '/doctor/appointments', label: t.dashboard.appointments, icon: ClockIcon },
    { to: '/doctor/patients', label: t.dashboard.patients, icon: UsersIcon },
    { to: '/doctor/consultations', label: t.dashboard.consultations, icon: VideoIcon },
    {
      to: '/doctor/notifications',
      label: t.dashboard.notifications,
      icon: BellIcon,
      badge: unreadNotificationCount > 0 ? unreadNotificationCount : undefined,
    },
    { to: '/doctor/profile', label: t.dashboard.profile, icon: StethoscopeIcon },
  ]

  const adminNav: NavItem[] = [
    { to: '/admin/dashboard', label: t.dashboard.overview, icon: LayoutDashboardIcon },
    { to: '/admin/doctors', label: t.dashboard.doctorManagement, icon: StethoscopeIcon },
    { to: '/admin/patients', label: t.dashboard.patientManagement, icon: UsersIcon },
    { to: '/admin/appointments', label: t.dashboard.appointments, icon: CalendarIcon },
    { to: '/admin/transactions', label: t.dashboard.financialLedger, icon: DollarSignIcon },
    { to: '/admin/reviews', label: t.dashboard.reviewsDisputes, icon: StarIcon },
    { to: '/admin/audit', label: t.dashboard.auditSessions, icon: ShieldCheckIcon },
    { to: '/admin/security', label: t.dashboard.securityMonitor, icon: LockIcon },
    { to: '/admin/records', label: t.dashboard.callRecords, icon: VideoIcon },
    { to: '/admin/reports', label: t.dashboard.analyticsReports, icon: ActivityIcon },
  ]

  const activeNav =
    activeRole === 'doctor' ? doctorNav : activeRole === 'admin' ? adminNav : patientNav

  const userName =
    activeRole === 'doctor'
      ? language === 'bn'
        ? currentDoctor?.nameBn || authUser?.fullNameBn || 'Doctor'
        : currentDoctor?.name || authUser?.fullName || 'Doctor'
      : activeRole === 'admin'
      ? language === 'bn'
        ? authUser?.fullNameBn || 'সিস্টেম অ্যাডমিনিস্ট্রেটর'
        : authUser?.fullName || 'System Administrator'
      : language === 'bn'
      ? currentPatient?.nameBn || authUser?.fullNameBn || 'রোগী'
      : currentPatient?.name || authUser?.fullName || 'Patient'

  const userRoleTitle =
    activeRole === 'doctor'
      ? t.dashboard.roleDoctor
      : activeRole === 'admin'
      ? t.dashboard.roleAdmin
      : t.dashboard.rolePatient

  return (
    <div className="dashboard-root">
      {mobileSidebarOpen && (
        <div
          className="modal-overlay"
          style={{ zIndex: 35 }}
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <aside className={`dashboard-sidebar ${mobileSidebarOpen ? 'open' : ''}`}>
        <div className="dashboard-sidebar-header">
          <Link to="/" className="sidebar-brand">
            <LogoIcon size={32} />
            <div className="brand-text">
              <span className="brand-title">
                Meet<span className="brand-accent">Doc</span>
              </span>
            </div>
          </Link>
          <span
            className={`role-badge-pill ${
              activeRole === 'doctor'
                ? 'role-badge-doctor'
                : activeRole === 'admin'
                ? 'role-badge-admin'
                : 'role-badge-patient'
            }`}
          >
            {userRoleTitle}
          </span>
          {mobileSidebarOpen && (
            <button
              type="button"
              className="mobile-menu-toggle"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <CloseIcon size={20} />
            </button>
          )}
        </div>

        <nav className="dashboard-nav">
          {activeNav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to.endsWith('/dashboard')}
                className={({ isActive }) =>
                  `dashboard-nav-item ${isActive ? 'active' : ''}`
                }
                onClick={() => setMobileSidebarOpen(false)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-snippet-card">
            {authUser?.avatarUrl ? (
              <img
                src={authUser.avatarUrl}
                alt={userName}
                className="user-avatar-circle"
                style={{ objectFit: 'cover' }}
              />
            ) : (
              <div className="user-avatar-circle">
                {userName.substring(0, 1).toUpperCase()}
              </div>
            )}
            <div className="user-snippet-details">
              <div className="user-snippet-name">{userName}</div>
              <div className="user-snippet-role">{authUser?.email || userRoleTitle}</div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <Link
              to="/"
              className="btn btn-ghost"
              style={{ flex: 1, fontSize: '0.8rem', padding: '6px 8px', justifyContent: 'center' }}
              title="Return to Public Home"
            >
              {t.dashboard.backToHome}
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              style={{ fontSize: '0.8rem', padding: '6px 10px', color: 'var(--color-rose)' }}
              title={t.dashboard.signOut}
            >
              <LogOutIcon size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="dashboard-main-wrapper">
        <header className="dashboard-header">
          <div className="header-left">
            <button
              type="button"
              className="mobile-menu-toggle"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <MenuIcon size={22} />
            </button>
            <h1 className="header-page-title">
              {activeRole === 'doctor'
                ? language === 'bn'
                  ? 'চিকিৎসক কন্ট্রোল প্যানেল'
                  : 'Doctor Clinical Workspace'
                : activeRole === 'admin'
                ? language === 'bn'
                  ? 'অ্যাডমিন প্ল্যাটফর্ম কনসোল'
                  : 'MeetDoc Admin Console'
                : language === 'bn'
                ? 'রোগী স্বাস্থ্য পোর্টাল'
                : 'Patient Health Portal'}
            </h1>
          </div>

          <div className="header-right">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={dataLoading}
              onClick={() => void refreshAllData()}
              aria-label={dataLoading ? 'Syncing data' : 'Refresh data'}
              title="Sync latest data from Supabase"
            >
              <span aria-hidden="true">{dataLoading ? '⟳' : '↻'}</span>
              <span className="header-refresh-label">{dataLoading ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              className="icon-btn-header"
              onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
              title={language === 'en' ? 'বাংলায় পরিবর্তন করুন' : 'Switch to English'}
              aria-label="Toggle language"
            >
              <GlobeIcon size={17} />
              <span style={{ fontSize: '0.7rem', fontWeight: 700, marginLeft: '2px' }}>
                {language === 'en' ? 'BN' : 'EN'}
              </span>
            </button>

            <button
              type="button"
              className="icon-btn-header"
              onClick={toggleTheme}
              title={theme === 'dark' ? t.nav.themeToggleLight : t.nav.themeToggleDark}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <SunIcon size={17} /> : <MoonIcon size={17} />}
            </button>

            <Link
              to={
                activeRole === 'doctor'
                  ? '/doctor/notifications'
                  : activeRole === 'admin'
                  ? '/admin/audit'
                  : '/patient/notifications'
              }
              className="icon-btn-header"
              title={t.dashboard.notifications}
              aria-label="View notifications"
            >
              <BellIcon size={17} />
              {unreadNotificationCount > 0 && <span className="badge-dot"></span>}
            </Link>

            <Link
              to="/"
              className="btn btn-secondary btn-sm"
              aria-label={t.dashboard.backToHome}
              title={t.dashboard.backToHome}
            >
              <span className="header-home-label">{t.dashboard.backToHome}</span>
              <ArrowRightIcon size={14} />
            </Link>
          </div>
        </header>

        <main className="dashboard-content">
          {dataError && (
            <div
              role="alert"
              style={{
                padding: '12px 16px',
                marginBottom: '1rem',
                borderRadius: '10px',
                backgroundColor: '#fee2e2',
                border: '1px solid #fca5a5',
                color: '#991b1b',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                fontSize: '0.88rem',
              }}
            >
              <AlertCircleIcon size={18} />
              <span>{dataError}</span>
            </div>
          )}
          {activeMedicineAlerts.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '1rem' }}>
              {activeMedicineAlerts.map((alert) => (
                <div
                  key={alert.id}
                  role="status"
                  style={{
                    padding: '12px 16px',
                    borderRadius: '10px',
                    backgroundColor: '#ecfeff',
                    border: '1px solid #67e8f9',
                    color: '#155e75',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '10px',
                    fontSize: '0.88rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                    <BellIcon size={18} />
                    <div>
                      <strong>{language === 'bn' ? alert.titleBn : alert.title}</strong>
                      <div style={{ fontSize: '0.82rem', marginTop: '2px' }}>
                        {language === 'bn' ? alert.messageBn : alert.message}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        void markNotificationAsRead?.(alert.id)
                        dismissMedicineAlert?.(alert.id)
                      }}
                    >
                      {language === 'bn' ? 'খেয়েছি' : 'Mark Taken'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
