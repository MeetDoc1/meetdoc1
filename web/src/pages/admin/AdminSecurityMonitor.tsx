import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircleIcon,
  CheckCircleIcon,
  LockIcon,
  SearchIcon,
  ShieldCheckIcon,
} from '../../components/Icons'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/useLanguage'
import {
  blockIpAddress,
  fetchSecurityOverview,
  simulateSuspiciousIp,
  unblockIpAddress,
  type SecurityOverviewResponse,
  type TrackedIpRecord,
} from '../../lib/securityClient'

type FilterTab = 'all' | 'suspicious' | 'web' | 'mobile' | 'blocked'

const DURATION_OPTIONS: Array<{ labelEn: string; labelBn: string; minutes: number | null }> = [
  { labelEn: '15 Min', labelBn: '১৫ মি.', minutes: 15 },
  { labelEn: '1 Hour', labelBn: '১ ঘণ্টা', minutes: 60 },
  { labelEn: '24 Hours', labelBn: '২৪ ঘণ্টা', minutes: 1440 },
  { labelEn: 'Permanent', labelBn: 'স্থায়ী', minutes: null },
]

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return iso
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  return `${diffHr}h ago`
}

export const AdminSecurityMonitor = () => {
  const { authUser } = useApp()
  const { language } = useLanguage()
  const adminName = authUser?.fullName || 'MeetDoc Admin'

  const [overview, setOverview] = useState<SecurityOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedIp, setExpandedIp] = useState<string | null>(null)
  const [busyIp, setBusyIp] = useState<string | null>(null)
  const [selectedDuration, setSelectedDuration] = useState<number | null>(60)
  const [manualIp, setManualIp] = useState('')
  const [manualReason, setManualReason] = useState('')

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchSecurityOverview(adminName)
      setOverview(data)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach MeetDoc Security Monitor API on port 8000.'
      )
    } finally {
      setLoading(false)
    }
  }, [adminName])

  useEffect(() => {
    let cancelled = false
    fetchSecurityOverview(adminName)
      .then((data) => {
        if (cancelled) return
        setOverview(data)
        setError(null)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach MeetDoc Security Monitor API on port 8000.'
        )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [adminName])

  useEffect(() => {
    if (!autoRefresh) return
    const timer = window.setInterval(() => {
      void loadOverview()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [autoRefresh, loadOverview])

  const handleBlock = async (ip: string, reason: string, durationMinutes: number | null) => {
    setBusyIp(ip)
    setNotice(null)
    setError(null)
    try {
      await blockIpAddress({
        ip,
        reason,
        duration_minutes: durationMinutes,
        adminName,
      })
      setNotice(
        language === 'bn'
          ? `IP ${ip} তাৎক্ষণিকভাবে ব্লক করা হয়েছে।`
          : `IP ${ip} has been blocked immediately.`
      )
      await loadOverview()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to block IP.')
    } finally {
      setBusyIp(null)
    }
  }

  const handleUnblock = async (ip: string) => {
    setBusyIp(ip)
    setNotice(null)
    setError(null)
    try {
      await unblockIpAddress(ip, adminName)
      setNotice(
        language === 'bn'
          ? `IP ${ip} আনব্লক করা হয়েছে।`
          : `IP ${ip} has been unblocked and restored.`
      )
      await loadOverview()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unblock IP.')
    } finally {
      setBusyIp(null)
    }
  }

  const handleManualBlockSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const cleanIp = manualIp.trim()
    if (!cleanIp) return
    await handleBlock(
      cleanIp,
      manualReason.trim() || 'Manually blocked by Security Admin',
      selectedDuration
    )
    setManualIp('')
    setManualReason('')
  }

  const handleSimulateThreat = async () => {
    setBusyIp('simulate')
    setNotice(null)
    setError(null)
    try {
      const res = await simulateSuspiciousIp({ ip: '185.220.101.42', platform: 'web' }, adminName)
      setNotice(
        language === 'bn'
          ? `ডেমো সন্দেহজনক IP (${res.record.ip}) শনাক্ত হয়েছে — এখনই ব্লক করে পরীক্ষা করুন।`
          : `Simulated suspicious activity from ${res.record.ip} (Risk ${res.record.risk_score}%) — ready to block live.`
      )
      await loadOverview()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to simulate threat.')
    } finally {
      setBusyIp(null)
    }
  }

  const filteredIps = useMemo(() => {
    const list = overview?.ips || []
    return list.filter((item) => {
      if (activeFilter === 'suspicious' && item.risk_level !== 'SUSPICIOUS' && item.risk_level !== 'WATCH') {
        return false
      }
      if (activeFilter === 'web' && item.platform !== 'web') return false
      if (activeFilter === 'mobile' && item.platform !== 'mobile') return false
      if (activeFilter === 'blocked' && !item.is_blocked) return false

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase()
        const matchIp = item.ip.toLowerCase().includes(q)
        const matchUser = item.user_label.toLowerCase().includes(q)
        const matchRole = item.user_role.toLowerCase().includes(q)
        const matchFlags = item.flags.some((f) => f.toLowerCase().includes(q))
        if (!matchIp && !matchUser && !matchRole && !matchFlags) return false
      }
      return true
    })
  }, [activeFilter, overview?.ips, searchQuery])

  const summary = overview?.summary
  const alerts = overview?.alerts || []
  const blockedIps = overview?.blocked_ips || []

  const renderRiskBadge = (item: TrackedIpRecord) => {
    const palette =
      item.risk_level === 'BLOCKED'
        ? { bg: '#1e293b', color: '#f8fafc', label: 'BLOCKED' }
        : item.risk_level === 'SUSPICIOUS'
        ? { bg: '#fee2e2', color: '#991b1b', label: `SUSPICIOUS (${item.risk_score}%)` }
        : item.risk_level === 'WATCH'
        ? { bg: '#fef3c7', color: '#92400e', label: `WATCH (${item.risk_score}%)` }
        : { bg: '#dcfce7', color: '#166534', label: `SAFE (${item.risk_score}%)` }

    return (
      <span
        style={{
          display: 'inline-block',
          padding: '3px 9px',
          borderRadius: '9999px',
          fontSize: '0.72rem',
          fontWeight: 700,
          backgroundColor: palette.bg,
          color: palette.color,
          whiteSpace: 'nowrap',
        }}
      >
        {palette.label}
      </span>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top-Down Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
            {language === 'bn'
              ? 'লাইভ IP ও নিরাপত্তা হুমকি মনিটর'
              : 'Live IP & Threat Security Monitor'}
          </h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', margin: '4px 0 0' }}>
            {language === 'bn'
              ? 'ওয়েব ও মোবাইল অ্যাপ থেকে সংযুক্ত প্রতিটি IP রিয়েল-টাইমে পর্যবেক্ষণ করুন এবং সন্দেহজনক কার্যকলাপ তাৎক্ষণিকভাবে ব্লক করুন।'
              : 'Top-down visibility of every IP connected to MeetDoc Web & Mobile App, automated suspicious-activity scoring, and 1-click IP blocking.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setAutoRefresh((prev) => !prev)}
          >
            {autoRefresh ? '● Auto-Refresh: 5s' : '○ Auto-Refresh: OFF'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            ↻ {language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleSimulateThreat()}
            disabled={busyIp === 'simulate'}
          >
            ⚡ {language === 'bn' ? 'সন্দেহজনক IP ডেমো' : 'Simulate Suspicious IP'}
          </button>
        </div>
      </div>

      {/* Status / Error Banners */}
      {error && (
        <div
          role="alert"
          style={{
            padding: '12px 14px',
            borderRadius: '12px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.84rem',
          }}
        >
          <AlertCircleIcon size={18} />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: '12px',
            backgroundColor: '#ecfdf5',
            border: '1px solid #6ee7b7',
            color: '#065f46',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          <CheckCircleIcon size={17} />
          <span>{notice}</span>
        </div>
      )}

      {/* 1. TOP KPI SUMMARY STRIP */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '12px',
        }}
      >
        <div className="dashboard-card" style={{ marginBottom: 0, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
            Active IPs (5m)
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-primary)', marginTop: '4px' }}>
            {summary?.active_ips_5m ?? 0}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            Web: {summary?.web_ips ?? 0} • Mobile: {summary?.mobile_ips ?? 0} • API: {summary?.api_ips ?? 0}
          </div>
        </div>

        <div className="dashboard-card" style={{ marginBottom: 0, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
            Suspicious IPs
          </div>
          <div
            style={{
              fontSize: '1.6rem',
              fontWeight: 800,
              color: (summary?.suspicious_count ?? 0) > 0 ? '#dc2626' : '#16a34a',
              marginTop: '4px',
            }}
          >
            {summary?.suspicious_count ?? 0}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            Auto-flagged by risk engine
          </div>
        </div>

        <div className="dashboard-card" style={{ marginBottom: 0, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
            Active Blocked IPs
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-text-title)', marginTop: '4px' }}>
            {summary?.blocked_count ?? 0}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            Instant HTTP 403 enforcement
          </div>
        </div>

        <div className="dashboard-card" style={{ marginBottom: 0, padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
            Requests Blocked
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0d9488', marginTop: '4px' }}>
            {summary?.total_blocked_hits ?? 0}
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            Your IP: {summary?.caller_ip || '—'} (Protected)
          </div>
        </div>
      </div>

      {/* 2. ACTIVE THREAT ALERT BANNER (Highest-Risk IPs Surfaced Immediately) */}
      {alerts.length > 0 && (
        <div
          className="dashboard-card"
          style={{
            marginBottom: 0,
            backgroundColor: '#fef2f2',
            borderColor: '#f87171',
            padding: '1rem 1.15rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: '#991b1b',
              fontWeight: 800,
              fontSize: '0.9rem',
              marginBottom: '8px',
            }}
          >
            <AlertCircleIcon size={18} />
            <span>
              SUSPICIOUS ACTIVITY DETECTED ({alerts.length} Active High-Risk IP
              {alerts.length > 1 ? 's' : ''})
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {alerts.map((alert) => (
              <div
                key={alert.ip}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #fecaca',
                }}
              >
                <div style={{ fontSize: '0.82rem', color: '#7f1d1d' }}>
                  <strong>{alert.ip}</strong> ({alert.platform.toUpperCase()} • {alert.user_label}) —{' '}
                  {alert.flags.join(' • ') || `${alert.requests_last_min} req/min`}
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyIp === alert.ip || alert.is_self}
                    onClick={() =>
                      void handleBlock(
                        alert.ip,
                        alert.flags.join('; ') || 'High-risk suspicious activity',
                        60
                      )
                    }
                    style={{
                      backgroundColor: '#dc2626',
                      color: '#ffffff',
                      border: 'none',
                      padding: '5px 10px',
                      fontSize: '0.75rem',
                    }}
                  >
                    Block 1 Hour
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyIp === alert.ip || alert.is_self}
                    onClick={() =>
                      void handleBlock(
                        alert.ip,
                        alert.flags.join('; ') || 'Permanent threat block',
                        null
                      )
                    }
                    style={{
                      backgroundColor: '#7f1d1d',
                      color: '#ffffff',
                      border: 'none',
                      padding: '5px 10px',
                      fontSize: '0.75rem',
                    }}
                  >
                    Block Permanently
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. LIVE IP TRAFFIC MONITOR TABLE (Top-Down, Highest Risk First) */}
      <div className="dashboard-card" style={{ marginBottom: 0 }}>
        <div
          className="dashboard-card-header"
          style={{ flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}
        >
          <div>
            <h3 className="dashboard-card-title" style={{ marginBottom: '2px' }}>
              Live Client IPs — Web &amp; Mobile Traffic
            </h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              Sorted highest risk first • Click any IP row to inspect recent endpoints
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <SearchIcon
                size={14}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--color-text-muted)',
                }}
              />
              <input
                type="text"
                className="form-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search IP, user, or flag..."
                style={{ paddingLeft: '30px', fontSize: '0.8rem', minWidth: '190px' }}
              />
            </div>

            <select
              aria-label={language === 'bn' ? 'ডিফল্ট ব্লকের সময়কাল' : 'Default block duration'}
              className="form-select"
              value={selectedDuration === null ? 'permanent' : String(selectedDuration)}
              onChange={(e) =>
                setSelectedDuration(e.target.value === 'permanent' ? null : Number(e.target.value))
              }
              style={{ fontSize: '0.78rem', padding: '6px 10px' }}
            >
              {DURATION_OPTIONS.map((opt) => (
                <option
                  key={opt.labelEn}
                  value={opt.minutes === null ? 'permanent' : String(opt.minutes)}
                >
                  {language === 'bn' ? `ব্লকের সময়কাল: ${opt.labelBn}` : `Block Duration: ${opt.labelEn}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filter Pills */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
          {(
            [
              ['all', `All (${overview?.ips.length ?? 0})`],
              ['suspicious', `Suspicious / Watch (${(overview?.ips || []).filter((i) => i.risk_level === 'SUSPICIOUS' || i.risk_level === 'WATCH').length})`],
              ['web', `Web (${summary?.web_ips ?? 0})`],
              ['mobile', `Mobile App (${summary?.mobile_ips ?? 0})`],
              ['blocked', `Blocked (${summary?.blocked_count ?? 0})`],
            ] as Array<[FilterTab, string]>
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveFilter(tab)}
              className={`btn btn-sm ${activeFilter === tab ? 'btn-primary' : 'btn-ghost'}`}
              style={{ fontSize: '0.76rem', padding: '4px 11px' }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>IP Address</th>
                <th>Platform</th>
                <th>User / Role</th>
                <th>Activity (1m / Total)</th>
                <th>Risk Level</th>
                <th>Last Seen</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && !overview ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem' }}>
                    Loading live IP telemetry...
                  </td>
                </tr>
              ) : filteredIps.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--color-text-muted)' }}>
                    No matching IP sessions found for this filter.
                  </td>
                </tr>
              ) : (
                filteredIps.map((item) => {
                  const isExpanded = expandedIp === item.ip
                  return (
                    <Fragment key={item.ip}>
                      <tr
                        onClick={() => setExpandedIp(isExpanded ? null : item.ip)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>
                          <strong>{item.ip}</strong>
                          {item.is_self && (
                            <span
                              style={{
                                marginLeft: '6px',
                                fontSize: '0.68rem',
                                padding: '1px 6px',
                                borderRadius: '6px',
                                backgroundColor: '#e0f2fe',
                                color: '#0369a1',
                                fontWeight: 700,
                              }}
                            >
                              YOU
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '8px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              backgroundColor:
                                item.platform === 'mobile'
                                  ? '#ede9fe'
                                  : item.platform === 'web'
                                  ? '#e0f2fe'
                                  : '#f1f5f9',
                              color:
                                item.platform === 'mobile'
                                  ? '#5b21b6'
                                  : item.platform === 'web'
                                  ? '#075985'
                                  : '#334155',
                            }}
                          >
                            {item.platform === 'mobile'
                              ? 'Mobile App'
                              : item.platform === 'web'
                              ? 'Web'
                              : 'API / CLI'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{item.user_label}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'capitalize' }}>
                            {item.user_role}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                            {item.requests_last_min} req/m • {item.total_requests} total
                          </div>
                          {(item.unauthorized_count > 0 || item.rate_limit_hits > 0) && (
                            <div style={{ fontSize: '0.71rem', color: '#dc2626' }}>
                              {item.unauthorized_count > 0 ? `${item.unauthorized_count}x 401/403 ` : ''}
                              {item.rate_limit_hits > 0 ? `• ${item.rate_limit_hits}x 429` : ''}
                            </div>
                          )}
                        </td>
                        <td>{renderRiskBadge(item)}</td>
                        <td style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                          {formatRelativeTime(item.last_seen)}
                        </td>
                        <td
                          style={{ textAlign: 'right' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.is_blocked ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busyIp === item.ip}
                              onClick={() => void handleUnblock(item.ip)}
                            >
                              Unblock
                            </button>
                          ) : item.is_self ? (
                            <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                              Protected
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busyIp === item.ip}
                              onClick={() =>
                                void handleBlock(
                                  item.ip,
                                  item.flags.join('; ') || 'Blocked from Admin Live IP Monitor',
                                  selectedDuration
                                )
                              }
                              style={{
                                backgroundColor: '#dc2626',
                                color: '#ffffff',
                                border: 'none',
                                padding: '4px 10px',
                                fontSize: '0.75rem',
                              }}
                            >
                              <LockIcon size={13} /> Block IP
                            </button>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${item.ip}-details`}>
                          <td colSpan={7} style={{ backgroundColor: 'var(--color-bg-card-alt)', padding: '12px 16px' }}>
                            <div style={{ fontSize: '0.78rem', marginBottom: '6px' }}>
                              <strong>User-Agent:</strong> {item.user_agent || 'Unknown'}
                              {item.flags.length > 0 && (
                                <span style={{ marginLeft: '12px', color: '#b91c1c' }}>
                                  <strong>Flags:</strong> {item.flags.join(' • ')}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {item.recent_events.slice(0, 8).map((ev, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    fontSize: '0.72rem',
                                    fontFamily: 'monospace',
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--color-border)',
                                    backgroundColor: ev.status >= 400 ? '#fee2e2' : 'var(--color-bg-card)',
                                    color: ev.status >= 400 ? '#991b1b' : 'var(--color-text-body)',
                                  }}
                                >
                                  {ev.method} {ev.path} → {ev.status}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. MANUAL BLOCK BAR & ACTIVE BLOCKED IP DENYLIST */}
      <div className="dashboard-card" style={{ marginBottom: 0 }}>
        <div className="dashboard-card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h3 className="dashboard-card-title" style={{ marginBottom: '2px' }}>
              <ShieldCheckIcon size={16} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
              Blocked IP Denylist ({blockedIps.length})
            </h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              Blocked IPs receive immediate HTTP 403 Forbidden across MeetDoc APIs • 7-day telemetry retention
            </span>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleManualBlockSubmit(e)}
          style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}
        >
          <input
            type="text"
            className="form-input"
            value={manualIp}
            onChange={(e) => setManualIp(e.target.value)}
            placeholder="Manual IP (e.g. 203.0.113.19)"
            aria-label="Manual IP address to block"
            style={{ flex: '1 1 180px', fontSize: '0.82rem' }}
          />
          <input
            type="text"
            className="form-input"
            value={manualReason}
            onChange={(e) => setManualReason(e.target.value)}
            placeholder="Reason (e.g. Bot flood / Suspicious probe)"
            aria-label="Block reason"
            style={{ flex: '2 1 240px', fontSize: '0.82rem' }}
          />
          <button
            type="submit"
            className="btn btn-sm"
            disabled={!manualIp.trim() || busyIp !== null}
            style={{ backgroundColor: '#dc2626', color: '#ffffff', border: 'none', padding: '0 14px' }}
          >
            Block IP Now
          </button>
        </form>

        {blockedIps.length === 0 ? (
          <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: 0 }}>
            No IPs are currently blocked. All verified traffic is flowing normally.
          </p>
        ) : (
          <div className="responsive-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Blocked IP</th>
                  <th>Reason</th>
                  <th>Blocked By</th>
                  <th>Expiry</th>
                  <th>Blocked Hits</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {blockedIps.map((b) => (
                  <tr key={b.ip}>
                    <td><strong>{b.ip}</strong></td>
                    <td style={{ fontSize: '0.8rem' }}>{b.reason}</td>
                    <td style={{ fontSize: '0.8rem' }}>{b.blocked_by}</td>
                    <td style={{ fontSize: '0.78rem' }}>
                      {b.permanent
                        ? 'Permanent'
                        : `${b.remaining_minutes ?? 0} min remaining`}
                    </td>
                    <td><strong>{b.blocked_hits}</strong></td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyIp === b.ip}
                        onClick={() => void handleUnblock(b.ip)}
                      >
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
