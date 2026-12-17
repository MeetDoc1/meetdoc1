import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AdminSecurityMonitor } from '../pages/admin/AdminSecurityMonitor'
import { ThemeProvider } from '../context/ThemeContext'
import { LanguageProvider } from '../context/LanguageContext'
import * as AppContextModule from '../context/AppContext'
import * as securityClient from '../lib/securityClient'

const mockOverview: securityClient.SecurityOverviewResponse = {
  summary: {
    total_tracked_ips: 2,
    active_ips_5m: 2,
    web_ips: 1,
    mobile_ips: 1,
    api_ips: 0,
    suspicious_count: 1,
    blocked_count: 0,
    total_blocked_hits: 0,
    caller_ip: '127.0.0.1',
    retention_days: 7,
  },
  alerts: [
    {
      ip: '185.220.101.42',
      platform: 'web',
      user_label: 'Suspicious Bot',
      user_role: 'public',
      user_agent: 'Scanner/1.0',
      first_seen: new Date().toISOString(),
      last_seen: new Date().toISOString(),
      total_requests: 28,
      requests_last_min: 28,
      unauthorized_count: 5,
      rate_limit_hits: 2,
      blocked_hits: 0,
      risk_score: 92,
      risk_level: 'SUSPICIOUS',
      flags: ['High burst traffic (28 req/min)', 'Rate limit triggered (2x HTTP 429)'],
      is_blocked: false,
      is_self: false,
      block_info: null,
      recent_events: [
        { method: 'POST', path: '/api/ask', status: 429, time: new Date().toISOString(), blocked: false },
      ],
    },
  ],
  ips: [
    {
      ip: '185.220.101.42',
      platform: 'web',
      user_label: 'Suspicious Bot',
      user_role: 'public',
      user_agent: 'Scanner/1.0',
      first_seen: new Date().toISOString(),
      last_seen: new Date().toISOString(),
      total_requests: 28,
      requests_last_min: 28,
      unauthorized_count: 5,
      rate_limit_hits: 2,
      blocked_hits: 0,
      risk_score: 92,
      risk_level: 'SUSPICIOUS',
      flags: ['High burst traffic (28 req/min)', 'Rate limit triggered (2x HTTP 429)'],
      is_blocked: false,
      is_self: false,
      block_info: null,
      recent_events: [
        { method: 'POST', path: '/api/ask', status: 429, time: new Date().toISOString(), blocked: false },
      ],
    },
    {
      ip: '45.248.151.12',
      platform: 'mobile',
      user_label: 'Dr. Karim',
      user_role: 'doctor',
      user_agent: 'Dart/3.13',
      first_seen: new Date().toISOString(),
      last_seen: new Date().toISOString(),
      total_requests: 4,
      requests_last_min: 2,
      unauthorized_count: 0,
      rate_limit_hits: 0,
      blocked_hits: 0,
      risk_score: 0,
      risk_level: 'SAFE',
      flags: [],
      is_blocked: false,
      is_self: false,
      block_info: null,
      recent_events: [],
    },
  ],
  blocked_ips: [],
}

describe('AdminSecurityMonitor Top-Down IP & Threat Page', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      authUser: { role: 'admin', fullName: 'Chief Admin' },
      currentRole: 'admin',
    } as unknown as ReturnType<typeof AppContextModule.useApp>)
  })

  it('displays top-down KPIs, active suspicious IP alert, Web & Mobile rows, and allows 1-click blocking', async () => {
    vi.spyOn(securityClient, 'fetchSecurityOverview').mockResolvedValue(mockOverview)
    const blockSpy = vi.spyOn(securityClient, 'blockIpAddress').mockResolvedValue({
      status: 'blocked',
      entry: {
        ip: '185.220.101.42',
        reason: 'High burst traffic (28 req/min)',
        blocked_by: 'Chief Admin',
        blocked_at: new Date().toISOString(),
        expires_at: null,
        remaining_minutes: 60,
        permanent: false,
        blocked_hits: 0,
      },
    })

    render(
      <ThemeProvider>
        <LanguageProvider>
          <MemoryRouter>
            <AdminSecurityMonitor />
          </MemoryRouter>
        </LanguageProvider>
      </ThemeProvider>
    )

    await waitFor(() => {
      expect(screen.getByText(/Live IP & Threat Security Monitor/i)).toBeInTheDocument()
      expect(screen.getByText(/SUSPICIOUS ACTIVITY DETECTED/i)).toBeInTheDocument()
      expect(screen.getByText('Dr. Karim')).toBeInTheDocument()
    })

    // Click "Block 1 Hour" directly from the top alert banner
    fireEvent.click(screen.getByRole('button', { name: /Block 1 Hour/i }))

    await waitFor(() => {
      expect(blockSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          ip: '185.220.101.42',
          duration_minutes: 60,
        })
      )
    })
  })
})
