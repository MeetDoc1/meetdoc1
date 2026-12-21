import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import {
  parseVoiceCommandLocally,
  resolveWebRouteForVoiceResult,
} from '../lib/voiceCommandParser'
import { VoiceCommandWidget } from '../components/VoiceCommandWidget'
import { ThemeProvider } from '../context/ThemeContext'
import { LanguageProvider } from '../context/LanguageContext'
import * as AppContextModule from '../context/AppContext'
import * as aiClientModule from '../lib/aiClient'
import { resetClientHeartbeatState, sendClientHeartbeat } from '../lib/securityClient'

const LocationEcho = () => {
  const loc = useLocation()
  return <div data-testid="current-url">{loc.pathname + loc.search}</div>
}

describe('Bilingual Local Voice Command Parser', () => {
  it('routes English & Bangla patient doctor specialty searches immediately', () => {
    const en = parseVoiceCommandLocally('Find a cardiologist', 'patient')
    expect(en).not.toBeNull()
    expect(en?.action).toBe('find_doctors')
    expect(en?.params.specialty).toBe('Cardiology')
    expect(resolveWebRouteForVoiceResult(en!, 'patient')).toBe('/patient/find-doctors?specialty=Cardiology')

    const bn = parseVoiceCommandLocally('শিশু ডাক্তার দেখাও', 'patient')
    expect(bn?.action).toBe('find_doctors')
    expect(bn?.params.specialty).toBe('Pediatrics')
  })

  it('extracts doctor name search queries cleanly', () => {
    const res = parseVoiceCommandLocally('Search Doctor Rahman', 'patient')
    expect(res?.action).toBe('find_doctors')
    expect(res?.params.query).toBe('Rahman')
    expect(resolveWebRouteForVoiceResult(res!, 'patient')).toBe('/patient/find-doctors?q=Rahman')
  })

  it('hands off symptoms directly to Cura AI for patients', () => {
    const res = parseVoiceCommandLocally('Ask Cura AI about severe headache and nausea', 'patient')
    expect(res?.action).toBe('ask_ai')
    expect(res?.target).toBe('ai_assistant')
    expect(res?.params.prompt).toContain('severe headache')
    expect(resolveWebRouteForVoiceResult(res!, 'patient')).toContain('/patient/ai-assistant?prompt=')
  })

  it('enforces strict role isolation across patient, doctor, admin, and public', () => {
    // Patient asking for admin financial ledger must NOT resolve to an admin route
    const patientRes = parseVoiceCommandLocally('Open financial ledger', 'patient')
    expect(patientRes).toBeNull()

    // Admin asking for financial ledger succeeds
    const adminRes = parseVoiceCommandLocally('Open financial ledger', 'admin')
    expect(adminRes?.action).toBe('navigate')
    expect(adminRes?.target).toBe('admin_transactions')
    expect(resolveWebRouteForVoiceResult(adminRes!, 'admin')).toBe('/admin/transactions')

    // Doctor asking for schedule succeeds
    const doctorRes = parseVoiceCommandLocally('Open my weekly schedule', 'doctor')
    expect(doctorRes?.action).toBe('navigate')
    expect(doctorRes?.target).toBe('schedule')
    expect(resolveWebRouteForVoiceResult(doctorRes!, 'doctor')).toBe('/doctor/schedule')
  })

  it('triggers immediate 999 emergency alert for English and Bangla red flags', () => {
    const en = parseVoiceCommandLocally('I have crushing chest pain', 'patient')
    expect(en?.action).toBe('emergency_alert')
    expect(en?.requires_confirmation).toBe(true)

    const bn = parseVoiceCommandLocally('আমার বুকে তীব্র ব্যথা', 'public')
    expect(bn?.action).toBe('emergency_alert')
  })

  it('supports UI language and theme toggles', () => {
    expect(parseVoiceCommandLocally('Switch to Bangla', 'patient')?.params.language).toBe('bn')
    expect(parseVoiceCommandLocally('ডার্ক মোড চালু করো', 'patient')?.params.theme).toBe('dark')
  })

  it('responds warmly to greetings (including Bangla with dari) and routes descriptive personal info requests instantly', () => {
    const helloBn = parseVoiceCommandLocally('হ্যালো।', 'patient')
    expect(helloBn?.action).toBe('reply')
    expect(helloBn?.reply_bn).toContain('মিটডক')

    const helloEn = parseVoiceCommandLocally('Hello!', 'patient')
    expect(helloEn?.action).toBe('reply')

    const personalInfo = parseVoiceCommandLocally(
      'bring me to the page where i need to update my personal information',
      'patient'
    )
    expect(personalInfo?.action).toBe('navigate')
    expect(personalInfo?.target).toBe('profile')
    expect(resolveWebRouteForVoiceResult(personalInfo!, 'patient')).toBe('/patient/profile')

    const bnPersonalInfo = parseVoiceCommandLocally('আমার ব্যক্তিগত তথ্য আপডেট করতে চাই', 'patient')
    expect(bnPersonalInfo?.target).toBe('profile')

    const banglishProfile = parseVoiceCommandLocally('পার্সোনাল ইনফরমেশন।', 'patient')
    expect(banglishProfile?.target).toBe('profile')

    const uploadLab = parseVoiceCommandLocally('where can I upload my blood test report', 'patient')
    expect(uploadLab?.target).toBe('medical_records')

    const doctorSlots = parseVoiceCommandLocally('where do I change my weekly available slots', 'doctor')
    expect(doctorSlots?.target).toBe('schedule')
  })
})

describe('VoiceCommandWidget Global Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(AppContextModule, 'useApp').mockReturnValue({
      isAuthenticated: true,
      authUser: { role: 'patient', fullName: 'Test Patient' },
      currentRole: 'patient',
      refreshAllData: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof AppContextModule.useApp>)
  })

  it('renders persistent floating mic icon and navigates via typed fallback command', async () => {
    render(
      <ThemeProvider>
        <LanguageProvider>
          <MemoryRouter initialEntries={['/patient/dashboard']}>
            <LocationEcho />
            <VoiceCommandWidget />
          </MemoryRouter>
        </LanguageProvider>
      </ThemeProvider>
    )

    const fab = screen.getByRole('button', { name: /Open MeetDoc Voice Command/i })
    expect(fab).toBeInTheDocument()
    fireEvent.click(fab)

    const input = screen.getByLabelText('Type voice command')
    fireEvent.change(input, { target: { value: 'Find a dermatologist' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => {
      expect(screen.getByTestId('current-url').textContent).toBe(
        '/patient/find-doctors?specialty=Dermatology'
      )
    })
  })

  it('falls back to FastAPI /voice-command when local parser returns null', async () => {
    const aiSpy = vi.spyOn(aiClientModule, 'parseVoiceCommandWithAi').mockResolvedValue({
      action: 'find_doctors',
      target: 'find_doctors',
      params: { specialty: 'Ophthalmology' },
      confidence: 'high',
      reply_en: 'Showing Ophthalmology doctors.',
      reply_bn: 'চক্ষু বিশেষজ্ঞ ডাক্তারদের তালিকা দেখানো হচ্ছে।',
      requires_confirmation: false,
      source: 'ai',
    })

    render(
      <ThemeProvider>
        <LanguageProvider>
          <MemoryRouter initialEntries={['/patient/dashboard']}>
            <LocationEcho />
            <VoiceCommandWidget />
          </MemoryRouter>
        </LanguageProvider>
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: /Open MeetDoc Voice Command/i }))
    const input = screen.getByLabelText('Type voice command')
    fireEvent.change(input, { target: { value: 'My vision is getting blurry lately please help' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => {
      expect(aiSpy).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('current-url').textContent).toBe(
        '/patient/find-doctors?specialty=Ophthalmology'
      )
    })
  })

  it('backs off security heartbeat calls when local backend is offline (503 / network error)', async () => {
    resetClientHeartbeatState()
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'offline' }), { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))

    try {
      await sendClientHeartbeat({ role: 'public', route: '/' })
      await sendClientHeartbeat({ role: 'public', route: '/doctors' })
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    } finally {
      fetchSpy.mockRestore()
      resetClientHeartbeatState()
    }
  })
})
