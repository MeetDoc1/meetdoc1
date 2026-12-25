import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  UsersIcon,
  StethoscopeIcon,
  CalendarIcon,
  CheckCircleIcon,
  AlertCircleIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'
import { withEffectiveAppointmentStatus } from '../../utils/callEligibility'

export const AdminDashboard = () => {
  const { doctors, patients, appointments, transactions } = useApp()

  const [dateRange, setDateRange] = useState<'30days' | '90days' | 'year'>('30days')

  const effectiveAppointments = useMemo(
    () => appointments.map((a) => withEffectiveAppointmentStatus(a)),
    [appointments]
  )

  // Core metrics
  const totalPatients = patients.length
  const verifiedDoctors = doctors.filter((d) => d.isVerified !== false).length
  const totalAppointments = effectiveAppointments.length
  const completedConsultations = effectiveAppointments.filter((a) => a.status === 'COMPLETED').length
  const cancelledAppointments = effectiveAppointments.filter((a) => a.status === 'CANCELLED').length
  const noShows = effectiveAppointments.filter((a) => a.status === 'NO_SHOW').length
  const pendingOrUpcoming = Math.max(
    0,
    totalAppointments - completedConsultations - cancelledAppointments - noShows
  )

  const cancellationPct =
    totalAppointments > 0 ? Math.round((cancelledAppointments / totalAppointments) * 100) : 0
  const noShowPct = totalAppointments > 0 ? Math.round((noShows / totalAppointments) * 100) : 0

  // Financial totals (PAID transactions represent gross settled volume before separate REFUNDED rows)
  const totalGrossVolume = transactions
    .filter((t) => t.status === 'PAID')
    .reduce((sum, t) => sum + t.totalAmount, 0)
  const platformRevenue = transactions
    .filter((t) => t.status === 'PAID')
    .reduce((sum, t) => sum + t.platformFee, 0)
  const totalRefunded = transactions
    .filter((t) => t.status === 'REFUNDED')
    .reduce((sum, t) => sum + t.totalAmount, 0)

  // Specialty breakdown
  const specialtyCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    doctors.forEach((d) => {
      const spec = d.specialty.split('&')[0].trim()
      counts[spec] = (counts[spec] || 0) + 1
    })
    return Object.entries(counts)
  }, [doctors])

  // Monthly trend demo data
  const monthlyTrends = [
    { month: 'Jun', visits: 18, revenue: 14400 },
    { month: 'Jul', visits: 24, revenue: 19200 },
    { month: 'Aug', visits: 32, revenue: 25600 },
    { month: 'Sep', visits: 45, revenue: 36000 },
    { month: 'Oct', visits: 58, revenue: 46400 },
  ]

  return (
    <div>
      {/* Platform Console Header */}
      <div
        className="dashboard-card"
        style={{
          background: 'var(--gradient-card)',
          borderColor: '#fde68a',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <span className="role-badge-pill role-badge-admin">Super Admin</span>
          <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--color-text-title)', margin: '4px 0 0' }}>
            Platform Analytics
          </h2>
        </div>

        {/* Date Filter selector */}
        <div className="admin-timeframe-group" role="group" aria-label="Analytics timeframe">
          <button
            type="button"
            className={`admin-timeframe-btn ${dateRange === '30days' ? 'is-active' : ''}`}
            aria-pressed={dateRange === '30days'}
            onClick={() => setDateRange('30days')}
          >
            Last 30 Days
          </button>
          <button
            type="button"
            className={`admin-timeframe-btn ${dateRange === '90days' ? 'is-active' : ''}`}
            aria-pressed={dateRange === '90days'}
            onClick={() => setDateRange('90days')}
          >
            Last Quarter
          </button>
          <button
            type="button"
            className={`admin-timeframe-btn ${dateRange === 'year' ? 'is-active' : ''}`}
            aria-pressed={dateRange === 'year'}
            onClick={() => setDateRange('year')}
          >
            YTD 2026
          </button>
        </div>
      </div>

      {/* Balanced 4x2 KPI Card Grid — Row 1: Operations | Row 2: Issues & Revenue */}
      <div className="admin-kpi-grid">
        {/* Row 1: Operations */}
        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Registered Patients</div>
            <div className="stat-card-icon-wrap icon-blue">
              <UsersIcon size={20} />
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="stat-card-value">{totalPatients.toLocaleString()}</div>
            <div className="admin-kpi-sub">Active platform users</div>
          </div>
        </div>

        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Verified Doctors</div>
            <div className="stat-card-icon-wrap icon-teal">
              <StethoscopeIcon size={20} />
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="stat-card-value">{verifiedDoctors.toLocaleString()}</div>
            <div className="admin-kpi-sub">BMDC council validated</div>
          </div>
        </div>

        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Total Appointments</div>
            <div className="stat-card-icon-wrap icon-green">
              <CalendarIcon size={20} />
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="stat-card-value">{totalAppointments.toLocaleString()}</div>
            <div className="admin-kpi-sub">
              {pendingOrUpcoming > 0
                ? `${pendingOrUpcoming.toLocaleString()} upcoming / pending`
                : 'Recorded across all doctors'}
            </div>
          </div>
        </div>

        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Completed Consults</div>
            <div className="stat-card-icon-wrap icon-teal">
              <CheckCircleIcon size={20} />
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="stat-card-value">{completedConsultations.toLocaleString()}</div>
            <div className="admin-kpi-sub">Rx &amp; Notes issued</div>
          </div>
        </div>

        {/* Row 2: Issues & Revenue */}
        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Cancellations</div>
            <div className="stat-card-icon-wrap icon-amber">
              <AlertCircleIcon size={20} />
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="admin-kpi-value-row">
              <div className="stat-card-value">{cancelledAppointments.toLocaleString()}</div>
              <span className="admin-kpi-pct-pill is-amber">{cancellationPct}%</span>
            </div>
            <div className="admin-kpi-sub">Advance refunds processed</div>
          </div>
        </div>

        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Patient No-Shows</div>
            <div className="stat-card-icon-wrap icon-rose">
              <AlertCircleIcon size={20} />
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="admin-kpi-value-row">
              <div className="stat-card-value">{noShows.toLocaleString()}</div>
              <span className="admin-kpi-pct-pill is-rose">{noShowPct}%</span>
            </div>
            <div className="admin-kpi-sub">Forfeited consultation fees</div>
          </div>
        </div>

        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Gross Transacted</div>
            <div className="stat-card-icon-wrap icon-blue" aria-hidden="true">
              <span className="admin-bdt-icon">৳</span>
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="stat-card-value" style={{ color: 'var(--color-primary)' }}>
              ৳{totalGrossVolume.toLocaleString()}
            </div>
            <div className="admin-kpi-sub">bKash, Nagad, Cards</div>
          </div>
        </div>

        <div className="stat-card admin-kpi-card">
          <div className="admin-kpi-header">
            <div className="stat-card-label">Platform 25% Revenue</div>
            <div className="stat-card-icon-wrap icon-green" aria-hidden="true">
              <span className="admin-bdt-icon">৳</span>
            </div>
          </div>
          <div className="admin-kpi-body">
            <div className="stat-card-value" style={{ color: 'var(--color-secondary)' }}>
              ৳{platformRevenue.toLocaleString()}
            </div>
            <div className="admin-kpi-sub">
              Gross (before ৳{totalRefunded.toLocaleString()} refunded)
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Charts Section */}
      <div className="dash-two-col-grid-wide">
        {/* Chart 1: Appointments & Revenue Growth (CSS Bar Chart) */}
        <div className="dashboard-card">
          <div className="dashboard-card-header">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 className="dashboard-card-title" style={{ margin: 0 }}>
                  Consultation Volume &amp; Revenue Growth
                </h3>
                <span className="admin-demo-badge">Demo Data</span>
              </div>
              <span className="admin-chart-sub">
                Monthly growth trajectory (BDT ৳)
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', height: '200px', padding: '1rem 0', gap: '12px' }}>
            {monthlyTrends.map((trend) => {
              const heightPercent = Math.round((trend.visits / 60) * 100)
              return (
                <div key={trend.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-primary)', marginBottom: '4px' }}>
                    ৳{(trend.revenue / 1000).toFixed(0)}k
                  </span>
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '42px',
                      height: `${heightPercent}%`,
                      backgroundColor: 'var(--color-primary)',
                      borderRadius: '6px 6px 0 0',
                      transition: 'height 0.3s ease',
                    }}
                    title={`${trend.visits} visits, ৳${trend.revenue.toLocaleString()}`}
                  />
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '8px', fontWeight: 600 }}>
                    {trend.month}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Chart 2: Specialty Popularity & Distribution */}
        <div className="dashboard-card">
          <div className="dashboard-card-header">
            <div>
              <h3 className="dashboard-card-title">Specialist Breakdown</h3>
              <span className="admin-chart-sub">
                Provider distribution across medical departments
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '0.5rem 0' }}>
            {specialtyCounts.map(([spec, count]) => {
              const percent = doctors.length > 0 ? Math.round((count / doctors.length) * 100) : 0
              const doctorLabel = count === 1 ? 'doctor' : 'doctors'
              return (
                <div key={spec}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '4px' }}>
                    <strong>{spec}</strong>
                    <span className="admin-chart-sub" style={{ margin: 0 }}>
                      {count} {doctorLabel} ({percent}%)
                    </span>
                  </div>
                  <div style={{ height: '8px', backgroundColor: 'var(--color-bg-card-alt)', borderRadius: '9999px', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${percent}%`,
                        height: '100%',
                        backgroundColor: 'var(--color-secondary)',
                        borderRadius: '9999px',
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Quick Access Admin Tools Bar */}
      <div className="dashboard-card">
        <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>
          Platform Management Console Quick Links
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
          <Link to="/admin/doctors" className="stat-card" style={{ textDecoration: 'none' }}>
            <div>
              <div className="stat-card-label">Directory</div>
              <strong style={{ color: 'var(--color-text-title)' }}>Manage Doctors →</strong>
            </div>
          </Link>
          <Link to="/admin/patients" className="stat-card" style={{ textDecoration: 'none' }}>
            <div>
              <div className="stat-card-label">Patients</div>
              <strong style={{ color: 'var(--color-text-title)' }}>Patient Directory →</strong>
            </div>
          </Link>
          <Link to="/admin/transactions" className="stat-card" style={{ textDecoration: 'none' }}>
            <div>
              <div className="stat-card-label">Finances</div>
              <strong style={{ color: 'var(--color-text-title)' }}>Financial Ledger →</strong>
            </div>
          </Link>
          <Link to="/admin/audit" className="stat-card" style={{ textDecoration: 'none' }}>
            <div>
              <div className="stat-card-label">Compliance</div>
              <strong style={{ color: 'var(--color-text-title)' }}>Active Sessions Audit →</strong>
            </div>
          </Link>
          <Link to="/admin/records" className="stat-card" style={{ textDecoration: 'none' }}>
            <div>
              <div className="stat-card-label">Call Proof</div>
              <strong style={{ color: 'var(--color-text-title)' }}>Call Records &amp; JPGs →</strong>
            </div>
          </Link>
        </div>
      </div>
    </div>
  )
}
