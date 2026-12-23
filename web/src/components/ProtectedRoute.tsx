import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import type { Role } from '../types/models'

interface ProtectedRouteProps {
  allowedRoles: Role[]
  children: React.ReactNode
}

function getDashboardForRole(role: Role): string {
  if (role === 'doctor') return '/doctor/dashboard'
  if (role === 'admin') return '/admin/dashboard'
  return '/patient/dashboard'
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, children }) => {
  const { authLoading, isAuthenticated, authUser, accountPortal } = useApp()
  const location = useLocation()

  if (authLoading) {
    return (
      <div
        style={{
          minHeight: '60vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--color-text-muted)',
          fontSize: '0.95rem',
        }}
      >
        Verifying authenticated session...
      </div>
    )
  }

  // Doctors registered via Google or Email awaiting verification only see their Doctor Verification workspace
  if (accountPortal === 'doctor_pending') {
    return <Navigate to="/doctor-onboarding" replace />
  }

  if (!isAuthenticated || !authUser) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?redirect=${redirect}`} replace />
  }

  if (authUser.accountStatus === 'suspended') {
    return (
      <div
        style={{
          maxWidth: '520px',
          margin: '4rem auto',
          padding: '2rem',
          borderRadius: '12px',
          backgroundColor: '#fee2e2',
          border: '1px solid #fca5a5',
          color: '#991b1b',
        }}
      >
        <h2 style={{ marginTop: 0 }}>Account Suspended</h2>
        <p style={{ marginBottom: 0 }}>
          Your MeetDoc account is currently suspended. Please contact hospital administration for assistance.
        </p>
      </div>
    )
  }

  if (!allowedRoles.includes(authUser.role)) {
    return <Navigate to={getDashboardForRole(authUser.role)} replace />
  }

  return <>{children}</>
}
