import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '../context/LanguageContext'
import { useApp } from '../context/AppContext'
import { ConsultationVideoRoom } from '../components/common/ConsultationVideoRoom'
import { clearIceConfigCache, fetchIceConfiguration, getFallbackIceResolution } from '../lib/iceConfig'
import { DoctorAppointments } from '../pages/doctor/DoctorAppointments'
import { DoctorConsultation } from '../pages/doctor/DoctorConsultation'
import { DoctorDashboard } from '../pages/doctor/DoctorDashboard'
import { DoctorSchedule } from '../pages/doctor/DoctorSchedule'
import { PatientAppointments } from '../pages/patient/PatientAppointments'
import { PatientDashboard } from '../pages/patient/PatientDashboard'
import { AdminAppointments } from '../pages/admin/AdminAppointments'
import { AdminCallRecords } from '../pages/admin/AdminCallRecords'
import {
  canDoctorConsultNow,
  canDoctorEnterCall,
  canPatientEnterCall,
  resolveEffectiveAppointmentStatus,
} from '../utils/callEligibility'
import { isTransientFetchError, runQueryWithRetry } from '../utils/supabaseQueryRetry'
import {
  captureCallScreenshotJpegBlob,
  describePresentParticipants,
  formatElapsedSeconds,
  getNextScreenshotDelayMs,
} from '../utils/callScreenshot'
import type { Appointment, MedicalRecordItem } from '../types/models'

const { channelBroadcastMock, channelTrackMock, removeChannelMock } = vi.hoisted(() => ({
  channelBroadcastMock: vi.fn().mockResolvedValue('ok'),
  channelTrackMock: vi.fn().mockResolvedValue('ok'),
  removeChannelMock: vi.fn().mockResolvedValue('ok'),
}))

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    channel: vi.fn(() => {
      const ch = {
        on: vi.fn().mockReturnThis(),
        subscribe: vi.fn((cb?: (status: string) => void) => {
          cb?.('SUBSCRIBED')
          return ch
        }),
        send: channelBroadcastMock,
        track: channelTrackMock,
        presenceState: vi.fn(() => ({})),
      }
      return ch
    }),
    removeChannel: removeChannelMock,
  },
}))

vi.mock('../context/AppContext', () => ({
  useApp: vi.fn(),
}))

const mockedUseApp = vi.mocked(useApp)

function makeMockTrack(kind: 'video' | 'audio') {
  return {
    kind,
    enabled: true,
    readyState: 'live' as MediaStreamTrackState,
    stop: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
}

function makeMockStream() {
  const videoTrack = makeMockTrack('video')
  const audioTrack = makeMockTrack('audio')
  return {
    videoTrack,
    audioTrack,
    stream: {
      getTracks: () => [videoTrack, audioTrack],
      getVideoTracks: () => [videoTrack],
      getAudioTracks: () => [audioTrack],
    } as unknown as MediaStream,
  }
}

function makeApt(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'apt-1',
    customId: 'APT-9101',
    patientId: 'pat-1',
    patientName: 'Anisur Rahman',
    patientNameBn: 'আনিসুর রহমান',
    patientPhone: '01711111111',
    doctorId: 'doc-1',
    doctorName: 'Dr. Nadia Islam',
    doctorNameBn: 'ডা. নাদিয়া ইসলাম',
    doctorSpecialty: 'Cardiology',
    doctorSpecialtyBn: 'হৃদরোগ',
    date: '2026-05-10',
    time: '10:00',
    durationMinutes: 20,
    consultationFee: 1000,
    doctorShare: 750,
    platformFee: 250,
    reschedulingFee: 0,
    status: 'UPCOMING',
    paymentStatus: 'PAID',
    reasonForVisit: 'Persistent fever & cough',
    createdAt: '2026-12-07 10:00',
    meetingRoomId: 'meetdoc-apt-9101',
    ...overrides,
  }
}

describe('Video Consultation Room (WebRTC + Jitsi Fallback & Portal Integration)', () => {
  let trackStops: ReturnType<typeof makeMockStream>

  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView = vi.fn()
    trackStops = makeMockStream()

    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(trackStops.stream),
        getDisplayMedia: vi.fn().mockResolvedValue(trackStops.stream),
      },
    })

    // Lightweight RTCPeerConnection mock
    class MockRTCPeerConnection {
      ontrack: ((ev: unknown) => void) | null = null
      onicecandidate: ((ev: unknown) => void) | null = null
      onconnectionstatechange: (() => void) | null = null
      connectionState = 'new'
      addTrack = vi.fn()
      getSenders = vi.fn(() => [])
      createOffer = vi.fn().mockResolvedValue({ type: 'offer', sdp: 'v=0' })
      createAnswer = vi.fn().mockResolvedValue({ type: 'answer', sdp: 'v=0' })
      setLocalDescription = vi.fn().mockResolvedValue(undefined)
      setRemoteDescription = vi.fn().mockResolvedValue(undefined)
      addIceCandidate = vi.fn().mockResolvedValue(undefined)
      close = vi.fn()
    }
    vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('supports mic/cam toggles, live chat sync, WebRTC/Jitsi engine switch, and stops tracks on hangup', async () => {
    const onLeaveCall = vi.fn()

    render(
      <ConsultationVideoRoom
        variant="modal"
        meetingRoomId="room-hd-99"
        appointmentRef="APT-9101"
        localUserId="pat-1"
        localName="Mahin Ahmad"
        localRole="patient"
        remoteDisplayName="Dr. Nadia Islam"
        remoteSubtitle="Cardiology"
        showChatDrawer={true}
        onLeaveCall={onLeaveCall}
      />
    )

    // Starts in built-in WebRTC mode by default so real video frames + names render
    await waitFor(() => {
      expect(globalThis.navigator.mediaDevices.getUserMedia).toHaveBeenCalled()
    })

    // Toggles Mic mute -> track disabled
    const muteBtn = screen.getByRole('button', { name: 'Mute microphone' })
    fireEvent.click(muteBtn)
    expect(screen.getByRole('button', { name: 'Unmute microphone' })).toBeInTheDocument()
    expect(trackStops.audioTrack.enabled).toBe(false)

    // Toggles Camera off -> video track disabled
    const camBtn = screen.getByRole('button', { name: 'Turn camera off' })
    fireEvent.click(camBtn)
    expect(screen.getByRole('button', { name: 'Turn camera on' })).toBeInTheDocument()
    expect(trackStops.videoTrack.enabled).toBe(false)

    // Sends a real-time chat message over Supabase Broadcast
    const chatInput = screen.getByPlaceholderText('Type message...')
    fireEvent.change(chatInput, { target: { value: 'Hello Doctor, ready now.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))

    expect(await screen.findByText('Hello Doctor, ready now.')).toBeInTheDocument()
    expect(channelBroadcastMock).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'chat-message',
        payload: expect.objectContaining({ text: 'Hello Doctor, ready now.' }),
      })
    )

    // Switch back to Jitsi Meet room and then back to WebRTC
    fireEvent.click(screen.getByRole('button', { name: /Jitsi Room/i }))
    const openTabLink = await screen.findByRole('link', { name: /Open Tab/i })
    expect(openTabLink).toHaveAttribute('href', expect.stringContaining('meetdoc-room-hd-99'))
    expect(openTabLink).toHaveAttribute('href', expect.stringContaining('config.p2p.enabled=false'))
    expect(openTabLink).toHaveAttribute('href', expect.stringContaining('config.useStunTurn=true'))

    fireEvent.click(screen.getByRole('button', { name: /Use WebRTC/i }))
    expect(screen.queryByRole('link', { name: /Open Tab/i })).not.toBeInTheDocument()

    // Hang up stops local hardware tracks & triggers callback
    fireEvent.click(screen.getByRole('button', { name: 'End Consultation Call' }))
    await waitFor(() => {
      expect(trackStops.videoTrack.stop).toHaveBeenCalled()
      expect(trackStops.audioTrack.stop).toHaveBeenCalled()
      expect(onLeaveCall).toHaveBeenCalled()
    })
  })

  it('degrades gracefully without crashing when camera/microphone permissions are denied', async () => {
    const permErr = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })
    ;(globalThis.navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValue(
      permErr
    )

    render(
      <ConsultationVideoRoom
        variant="embedded"
        meetingRoomId="room-denied-1"
        localUserId="doc-1"
        localName="Dr. Nadia Islam"
        localRole="doctor"
        remoteDisplayName="Mahin Ahmad"
      />
    )

    await waitFor(() => {
      expect(screen.getByText(/permission was denied|No camera or microphone found/i)).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Jitsi Room/i })).toBeInTheDocument()
  })

  it('DoctorConsultation selects ?appointmentId=, filters patient records, starts IN_PROGRESS call, and completes cleanly', async () => {
    const updateAppointmentStatusMock = vi.fn().mockResolvedValue({ success: true })
    const completeConsultationMock = vi.fn().mockResolvedValue({ success: true })
    const saveClinicalNotesMock = vi.fn().mockResolvedValue({ success: true })
    const getMedicalRecordDownloadUrlMock = vi.fn().mockResolvedValue('https://example.com/signed.pdf')

    const apt1 = makeApt({ id: 'apt-1', patientId: 'pat-1', patientName: 'Patient One', meetingRoomId: 'room-1' })
    const apt2 = makeApt({
      id: 'apt-2',
      customId: 'APT-9102',
      patientId: 'pat-2',
      patientName: 'Sadia Afrin',
      meetingRoomId: 'room-2',
    })

    const records: MedicalRecordItem[] = [
      {
        id: 'rec-1',
        patientId: 'pat-1',
        title: 'Old CBC',
        titleBn: 'রিপোর্ট',
        type: 'Lab Report',
        doctorName: 'Dr. Nadia Islam',
        date: '2026-12-01',
        fileName: 'pat1-cbc.pdf',
        fileSize: '120 KB',
        fileUrl: 'records/pat1-cbc.pdf',
      },
      {
        id: 'rec-2',
        patientId: 'pat-2',
        title: 'Thyroid Panel',
        titleBn: 'রিপোর্ট',
        type: 'Lab Report',
        doctorName: 'Dr. Nadia Islam',
        date: '2026-12-05',
        fileName: 'sadia-thyroid.pdf',
        fileSize: '240 KB',
        fileUrl: 'records/sadia-thyroid.pdf',
      },
    ]

    mockedUseApp.mockReturnValue({
      currentDoctor: { id: 'doc-1', name: 'Dr. Nadia Islam' },
      appointments: [apt1, apt2],
      medicalRecords: records,
      saveClinicalNotes: saveClinicalNotesMock,
      completeConsultation: completeConsultationMock,
      updateAppointmentStatus: updateAppointmentStatusMock,
      getMedicalRecordDownloadUrl: getMedicalRecordDownloadUrlMock,
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter initialEntries={['/doctor/consultations?appointmentId=apt-2']}>
        <DoctorConsultation />
      </MemoryRouter>
    )

    // Selected appointment from URL query param & patient-specific lab record filter
    expect(screen.getByText(/Patient: Sadia Afrin/i)).toBeInTheDocument()
    expect(screen.getByText(/sadia-thyroid\.pdf/i)).toBeInTheDocument()
    expect(screen.queryByText(/pat1-cbc\.pdf/i)).not.toBeInTheDocument()

    // Ensure fake simulated stubs are gone
    expect(screen.queryByText(/Simulated WebRTC/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Good morning Anisur/i)).not.toBeInTheDocument()

    // Clicking Start Video Call activates call & marks appointment IN_PROGRESS
    fireEvent.click(screen.getByRole('button', { name: /Start Video Call/i }))
    await waitFor(() => {
      expect(updateAppointmentStatusMock).toHaveBeenCalledWith('apt-2', 'IN_PROGRESS')
    })

    // Live chat sends real message
    const chatInput = screen.getByPlaceholderText('Type message or clinical instruction...')
    fireEvent.change(chatInput, { target: { value: 'Please take Paracetamol after meal.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Please take Paracetamol after meal.')).toBeInTheDocument()

    // Finalize & Complete persists e-Rx and closes active call
    fireEvent.click(screen.getByRole('button', { name: /Finalize & Complete/i }))
    await waitFor(() => {
      expect(completeConsultationMock).toHaveBeenCalledWith(
        'apt-2',
        expect.any(String),
        expect.objectContaining({ diagnosis: expect.any(String) })
      )
    })
  })

  it('PatientAppointments & PatientDashboard gate unpaid calls, enable Join Call when IN_PROGRESS, and open live ConsultationVideoRoom', async () => {
    const paidLiveApt = makeApt({
      id: 'apt-live',
      customId: 'APT-LIVE',
      date: '2026-05-10',
      time: '10:00',
      status: 'IN_PROGRESS',
      doctorInCall: true,
      paymentStatus: 'PAID',
      meetingRoomId: 'room-live-99',
    })
    const unpaidApt = makeApt({
      id: 'apt-unpaid',
      customId: 'APT-UNPAID',
      date: '2099-05-10',
      time: '10:00',
      status: 'UPCOMING',
      paymentStatus: 'PENDING',
      paymentExpiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
      meetingRoomId: 'room-unpaid-1',
    })

    mockedUseApp.mockReturnValue({
      currentPatient: {
        id: 'pat-1',
        name: 'Mahin Ahmad',
        nameBn: 'মাহিন আহমদ',
        phone: '01929918378',
        age: 26,
        gender: 'male',
        bloodGroup: 'B+',
        allergies: ['None'],
        chronicConditions: [],
        status: 'active',
        joinedDate: '2026-01-01',
      },
      appointments: [paidLiveApt, unpaidApt],
      transactions: [],
      notifications: [],
      medicalRecords: [],
      dataLoading: false,
      rescheduleAppointment: vi.fn(),
      cancelAppointment: vi.fn(),
      refreshAllData: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientAppointments />
        </LanguageProvider>
      </MemoryRouter>
    )

    // Unpaid button disabled; live IN_PROGRESS paid button active
    const joinLiveBtn = screen.getByRole('button', { name: /Doctor Live • Join Call/i })
    expect(joinLiveBtn).toBeEnabled()
    expect(screen.getByRole('button', { name: /Payment Due/i })).toBeDisabled()

    // Clicking opens ConsultationVideoRoom modal without simulated placeholders
    fireEvent.click(joinLiveBtn)
    expect(await screen.findByRole('dialog', { name: /Video Consultation with Dr\. Nadia Islam/i })).toBeInTheDocument()
    expect(screen.queryByText(/Simulated WebRTC/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Elapsed: 03:42/i)).not.toBeInTheDocument()

    // PatientDashboard Overview also launches live video call directly for IN_PROGRESS
    mockedUseApp.mockReturnValue({
      currentPatient: {
        id: 'pat-1',
        name: 'Mahin Ahmad',
        nameBn: 'মাহিন আহমদ',
        phone: '01929918378',
        age: 26,
        gender: 'male',
        bloodGroup: 'B+',
        allergies: ['None'],
        chronicConditions: [],
        status: 'active',
        joinedDate: '2026-01-01',
      },
      appointments: [paidLiveApt],
      transactions: [],
      notifications: [],
      medicalRecords: [],
      dataLoading: false,
      refreshAllData: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientDashboard />
        </LanguageProvider>
      </MemoryRouter>
    )

    const overviewJoinBtn = screen.getByRole('button', { name: /Doctor Live • Join Video Call/i })
    expect(overviewJoinBtn).toBeEnabled()
    fireEvent.click(overviewJoinBtn)
    expect(await screen.findAllByRole('dialog', { name: /Video Consultation with Dr\. Nadia Islam/i })).toHaveLength(2)
  })

  it('allows doctor & patient calls at any time while active and paid, and blocks re-entry when callClosed', async () => {
    const enterConsultationCallMock = vi.fn().mockResolvedValue({ success: true })
    const farFutureApt = makeApt({
      id: 'apt-future-1',
      customId: 'APT-9999',
      date: '2099-12-31',
      time: '23:30',
      status: 'UPCOMING',
      meetingRoomId: 'room-future-1',
    })

    // 1. Canonical helper checks (open at any time while active, paid for patient, and not callClosed)
    const arrivedApt = makeApt({ id: 'apt-arr', date: '2026-12-14', time: '16:40', status: 'UPCOMING' })
    const beforeMs = new Date('2026-12-14T16:35:00+06:00').getTime()
    const exactStartMs = new Date('2026-12-14T16:40:00+06:00').getTime()
    const afterEndMs = new Date('2026-12-14T17:05:00+06:00').getTime()

    expect(canPatientEnterCall(arrivedApt, beforeMs)).toBe(true)
    expect(canDoctorEnterCall(arrivedApt, beforeMs)).toBe(true)
    expect(canPatientEnterCall(arrivedApt, exactStartMs)).toBe(true)
    expect(canDoctorEnterCall(arrivedApt, exactStartMs)).toBe(true)
    expect(canPatientEnterCall(arrivedApt, afterEndMs)).toBe(true)
    expect(canDoctorEnterCall(arrivedApt, afterEndMs)).toBe(true)
    expect(canPatientEnterCall({ ...arrivedApt, paymentStatus: 'PENDING' }, exactStartMs)).toBe(false)

    const inProgressApt = { ...arrivedApt, status: 'IN_PROGRESS' as const }
    expect(canPatientEnterCall(inProgressApt, afterEndMs)).toBe(true)
    expect(canDoctorEnterCall(inProgressApt, afterEndMs)).toBe(true)

    const closedApt = { ...inProgressApt, callClosed: true }
    expect(canPatientEnterCall(closedApt, afterEndMs)).toBe(false)
    expect(canDoctorEnterCall(closedApt, afterEndMs)).toBe(false)

    // 2. DoctorDashboard keeps Consult Now enabled even for far-future appointments
    mockedUseApp.mockReturnValue({
      currentDoctor: {
        id: 'doc-1',
        name: 'Dr. Nadia Islam',
        nameBn: 'ডা. নাদিয়া ইসলাম',
        specialty: 'Cardiology',
        specialtyBn: 'কার্ডিওলজি',
        availableSlots: ['10:00 AM', '11:30 PM'],
      },
      appointments: [farFutureApt],
      blackoutDates: [],
      schedule: [],
      transactions: [],
      patients: [],
      medicalRecords: [],
      updateAppointmentStatus: vi.fn(),
      enterConsultationCall: enterConsultationCallMock,
    } as unknown as ReturnType<typeof useApp>)

    const { unmount } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorDashboard />
        </LanguageProvider>
      </MemoryRouter>
    )

    expect(screen.queryByRole('button', { name: /Starts at/i })).not.toBeInTheDocument()
    const futureDashBtns = screen.getAllByRole('button', { name: /Consult Now/i })
    expect(futureDashBtns.length).toBeGreaterThanOrEqual(3)
    futureDashBtns.forEach((btn) => expect(btn).toBeEnabled())
    unmount()

    // 3. DoctorAppointments starts call via enterConsultationCall
    const dhakaNow = new Date(Date.now() + 6 * 60 * 60 * 1000 - 5 * 60 * 1000)
    const dhakaDate = dhakaNow.toISOString().slice(0, 10)
    const dhakaTime = dhakaNow.toISOString().slice(11, 16)
    const arrivedDocApt = makeApt({
      id: 'apt-ready-1',
      customId: 'APT-7777',
      date: dhakaDate,
      time: dhakaTime,
      status: 'UPCOMING',
      meetingRoomId: 'room-ready-1',
    })

    mockedUseApp.mockReturnValue({
      currentDoctor: {
        id: 'doc-1',
        name: 'Dr. Nadia Islam',
        nameBn: 'ডা. নাদিয়া ইসলাম',
        specialty: 'Cardiology',
        specialtyBn: 'কার্ডিওলজি',
      },
      appointments: [arrivedDocApt],
      blackoutDates: [],
      schedule: [],
      transactions: [],
      patients: [],
      medicalRecords: [],
      updateAppointmentStatus: vi.fn().mockResolvedValue({ success: true }),
      enterConsultationCall: enterConsultationCallMock,
    } as unknown as ReturnType<typeof useApp>)

    const { unmount: unmountApts } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorAppointments />
        </LanguageProvider>
      </MemoryRouter>
    )

    const startCallBtn = screen.getByRole('button', { name: /Consult Now/i })
    expect(startCallBtn).toBeEnabled()
    fireEvent.click(startCallBtn)

    await waitFor(() => {
      expect(enterConsultationCallMock).toHaveBeenCalledWith('apt-ready-1', 'doctor')
    })
    unmountApts()

    // 4. DoctorSchedule renders Matrix first, then Consultation Calendar, then Blackout Dates
    mockedUseApp.mockReturnValue({
      currentDoctor: { id: 'doc-1', name: 'Dr. Nadia Islam' },
      appointments: [arrivedDocApt],
      schedule: [],
      blackoutDates: [],
      updateSchedule: vi.fn(),
      addBlackoutDate: vi.fn(),
      removeBlackoutDate: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorSchedule />
        </LanguageProvider>
      </MemoryRouter>
    )

    const matrixHeading = screen.getByText('Weekly Recurring Availability Matrix')
    const calendarHeading = screen.getByText('Consultation Calendar')
    const blackoutHeading = screen.getByText('Blackout Dates & Leave Manager')
    expect(matrixHeading.compareDocumentPosition(calendarHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(calendarHeading.compareDocumentPosition(blackoutHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // 5. Past unstarted UPCOMING -> NO_SHOW and past ended IN_PROGRESS -> COMPLETED
    const pastUnstarted = makeApt({
      id: 'apt-nov',
      date: '2026-11-26',
      time: '10:00',
      status: 'UPCOMING',
    })
    const pastOccurred = makeApt({
      id: 'apt-past-live',
      date: '2026-12-14',
      time: '10:00',
      status: 'IN_PROGRESS',
    })
    const activeOngoing = makeApt({
      id: 'apt-active-live',
      date: '2026-12-14',
      time: '16:40',
      status: 'IN_PROGRESS',
      doctorInCall: true,
      callLastHeartbeatAt: '2026-12-14T17:14:00+06:00',
    })
    const staleHeartbeat = makeApt({
      id: 'apt-stale-live',
      date: '2026-12-14',
      time: '16:40',
      status: 'IN_PROGRESS',
      doctorInCall: true,
      doctorEverJoined: true,
      callLastHeartbeatAt: '2026-12-14T17:10:00+06:00',
    })
    const checkNowMs = new Date('2026-12-14T17:15:00+06:00').getTime()
    expect(resolveEffectiveAppointmentStatus(pastUnstarted, checkNowMs)).toBe('NO_SHOW')
    expect(resolveEffectiveAppointmentStatus(pastOccurred, checkNowMs)).toBe('COMPLETED')
    expect(resolveEffectiveAppointmentStatus(activeOngoing, checkNowMs)).toBe('IN_PROGRESS')
    expect(resolveEffectiveAppointmentStatus(staleHeartbeat, checkNowMs)).toBe('COMPLETED')
  })

  it('resolves free cross-network TURN/STUN servers from backend or falls back to OpenRelay TURN cleanly', async () => {
    clearIceConfigCache()
    const fallback = getFallbackIceResolution()
    expect(fallback.hasTurn).toBe(true)
    expect(fallback.rtcConfig.iceServers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ urls: 'stun:stun.l.google.com:19302' }),
        expect.objectContaining({ urls: 'turn:openrelay.metered.ca:443?transport=tcp' }),
      ])
    )

    const prevLocation = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...prevLocation, protocol: 'https:' },
    })

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        provider: 'cloudflare',
        hasTurn: true,
        ttlSeconds: 3600,
        iceServers: [
          { urls: 'stun:stun.cloudflare.com:3478' },
          {
            urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:5349?transport=tcp'],
            username: 'cf-temp-user',
            credential: 'cf-temp-pass',
          },
        ],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    try {
      const resolved = await fetchIceConfiguration()
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/webrtc/ice-servers',
        expect.objectContaining({ method: 'GET' })
      )
      expect(resolved.provider).toBe('cloudflare')
      expect(resolved.hasTurn).toBe(true)
      expect(resolved.rtcConfig.iceServers).toHaveLength(2)
    } finally {
      clearIceConfigCache()
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: prevLocation,
      })
    }
  })

  it('formats randomized screenshot intervals, participants, and filters AdminCallRecords by Meeting ID & Date', async () => {
    expect(formatElapsedSeconds(80)).toBe('01:20')
    expect(formatElapsedSeconds(166)).toBe('02:46')
    expect(formatElapsedSeconds(181)).toBe('03:01')
    expect(getNextScreenshotDelayMs(true, () => 0)).toBe(10_000)
    expect(getNextScreenshotDelayMs(false, () => 0)).toBe(45_000)
    expect(getNextScreenshotDelayMs(false, () => 0.5)).toBeGreaterThanOrEqual(45_000)
    expect(getNextScreenshotDelayMs(false, () => 0.99)).toBeLessThanOrEqual(120_000)
    expect(describePresentParticipants(true, true, 'Dr. Rahim', 'Najmus')).toContain('Dr. Rahim')

    const purgeMock = vi.fn().mockResolvedValue(0)
    const getUrlMock = vi.fn().mockResolvedValue('https://example.com/mock-shot.jpg')

    vi.mocked(useApp).mockReturnValue({
      purgeExpiredCallScreenshots: purgeMock,
      getCallScreenshotUrl: getUrlMock,
      refreshAllData: vi.fn().mockResolvedValue(undefined),
      callScreenshots: [
        {
          id: 'shot-1',
          appointmentId: 'apt-rahim-1',
          meetingRoomId: 'meetdoc-rahim-9231',
          appointmentCustomId: 'APT-9231',
          doctorName: 'Dr. Rahim Ahmed',
          patientName: 'Najmus Sakib',
          capturedByRole: 'doctor',
          presentParticipants: 'Doctor (Dr. Rahim Ahmed) & Patient (Najmus Sakib)',
          doctorPresent: true,
          patientPresent: true,
          elapsedSeconds: 80,
          storagePath: 'meetdoc-rahim-9231/2026-12-14/1_doc.jpg',
          captureSource: 'JITSI_CALL_SNAPSHOT',
          capturedDate: '2026-12-14',
          capturedAt: '2026-12-14T10:41:20Z',
          expiresAt: '2026-12-21T10:41:20Z',
        },
        {
          id: 'shot-2',
          appointmentId: 'apt-other-2',
          meetingRoomId: 'meetdoc-other-5500',
          appointmentCustomId: 'APT-5500',
          doctorName: 'Dr. Ayesha',
          patientName: 'Tariq Hasan',
          capturedByRole: 'patient',
          presentParticipants: 'Patient only (Tariq Hasan)',
          doctorPresent: false,
          patientPresent: true,
          elapsedSeconds: 166,
          storagePath: 'meetdoc-other-5500/2026-12-13/2_pat.jpg',
          captureSource: 'WEBRTC_VIDEO_FRAME',
          capturedDate: '2026-12-13',
          capturedAt: '2026-12-13T09:02:46Z',
          expiresAt: '2026-12-20T09:02:46Z',
        },
      ],
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <AdminCallRecords />
      </MemoryRouter>
    )

    expect(screen.getByText(/7-Day Storage Retention/i)).toBeInTheDocument()
    expect(screen.getByText(/Meeting ID: meetdoc-rahim-9231/i)).toBeInTheDocument()
    expect(screen.getByText(/Meeting ID: meetdoc-other-5500/i)).toBeInTheDocument()
    expect(screen.getByText(/Elapsed: 01:20/i)).toBeInTheDocument()
    expect(screen.getByText(/Elapsed: 02:46/i)).toBeInTheDocument()
    await waitFor(() => expect(purgeMock).toHaveBeenCalled())

    // Search by Meeting ID filters down cleanly
    fireEvent.change(
      screen.getByPlaceholderText(/Search Meeting ID/i),
      { target: { value: 'meetdoc-rahim-9231' } }
    )
    expect(screen.getByText(/Meeting ID: meetdoc-rahim-9231/i)).toBeInTheDocument()
    expect(screen.queryByText(/Meeting ID: meetdoc-other-5500/i)).toBeNull()

    // Clear search, then filter by date
    fireEvent.change(screen.getByPlaceholderText(/Search Meeting ID/i), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText(/Filter by date/i), { target: { value: '2026-12-13' } })
    expect(screen.getByText(/Meeting ID: meetdoc-other-5500/i)).toBeInTheDocument()
    expect(screen.queryByText(/Meeting ID: meetdoc-rahim-9231/i)).toBeNull()
  })

  it('restores Consult Now override before scheduled slot time and lets paid patients join anytime', async () => {
    const updateStatusMock = vi.fn().mockResolvedValue({ success: true })
    const enterConsultationCallMock = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'Appointment time has not arrived yet.' })
    const futureApt = makeApt({
      id: 'apt-consult-now-1',
      customId: 'APT-9240',
      date: '2099-12-31',
      time: '23:30',
      status: 'UPCOMING',
      meetingRoomId: 'meetdoc-apt-9240',
    })

    expect(canDoctorConsultNow(futureApt)).toBe(true)
    expect(canDoctorConsultNow({ status: 'IN_PROGRESS', callClosed: true })).toBe(false)

    const beforeMs = new Date('2099-12-31T17:00:00+06:00').getTime()
    expect(canPatientEnterCall(futureApt, beforeMs)).toBe(true)
    expect(canPatientEnterCall({ ...futureApt, status: 'IN_PROGRESS' }, beforeMs)).toBe(true)
    expect(canPatientEnterCall({ ...futureApt, paymentStatus: 'PENDING' }, beforeMs)).toBe(false)

    mockedUseApp.mockReturnValue({
      currentDoctor: {
        id: 'doc-1',
        name: 'Dr. Nadia Islam',
        nameBn: 'ডা. নাদিয়া ইসলাম',
        specialty: 'Cardiology',
        specialtyBn: 'কার্ডিওলজি',
        availableSlots: ['10:00 AM', '11:30 PM'],
      },
      appointments: [futureApt],
      blackoutDates: [],
      schedule: [],
      transactions: [],
      patients: [],
      medicalRecords: [],
      updateAppointmentStatus: updateStatusMock,
      enterConsultationCall: enterConsultationCallMock,
    } as unknown as ReturnType<typeof useApp>)

    const { unmount } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorDashboard />
        </LanguageProvider>
      </MemoryRouter>
    )

    const consultNowBtns = screen.getAllByRole('button', { name: /Consult Now/i })
    expect(consultNowBtns.length).toBeGreaterThanOrEqual(3)
    expect(consultNowBtns[0]).toBeEnabled()
    fireEvent.click(consultNowBtns[0])

    await waitFor(() => {
      expect(updateStatusMock).toHaveBeenCalledWith('apt-consult-now-1', 'IN_PROGRESS')
    })
    unmount()

    render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorAppointments />
        </LanguageProvider>
      </MemoryRouter>
    )

    const aptConsultBtn = screen.getByRole('button', { name: /Consult Now/i })
    expect(aptConsultBtn).toBeEnabled()
    fireEvent.click(aptConsultBtn)

    await waitFor(() => {
      expect(updateStatusMock).toHaveBeenCalledTimes(2)
    })
  })

  it('retries transient TypeError Failed to fetch errors while failing fast on auth errors', async () => {
    expect(isTransientFetchError('TypeError: Failed to fetch')).toBe(true)
    expect(isTransientFetchError('permission denied for table doctors')).toBe(false)

    let attempts = 0
    const recovered = await runQueryWithRetry(
      async () => {
        attempts += 1
        if (attempts < 3) {
          return { data: null, error: { message: 'TypeError: Failed to fetch' } }
        }
        return { data: [{ id: 'doc-1' }], error: null }
      },
      2,
      1
    )
    expect(attempts).toBe(3)
    expect(recovered.error).toBeNull()
    expect(recovered.data).toEqual([{ id: 'doc-1' }])

    let authAttempts = 0
    const denied = await runQueryWithRetry(
      async () => {
        authAttempts += 1
        return { data: null, error: { message: 'JWT expired' } }
      },
      2,
      1
    )
    expect(authAttempts).toBe(1)
    expect(denied.error?.message).toBe('JWT expired')
  })

  it('captures genuine WEBRTC_VIDEO_FRAME PiP screenshots with time-only overlay and skips when no video plays', async () => {
    const fillTextSpy = vi.fn()
    const drawImageSpy = vi.fn()
    const fakeBlob = new Blob(['jpeg-bytes'], { type: 'image/jpeg' })
    const origCreateElement = document.createElement.bind(document)

    const createElSpy = vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return {
          width: 960,
          height: 540,
          getContext: () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            font: '',
            fillRect: vi.fn(),
            fillText: fillTextSpy,
            drawImage: drawImageSpy,
            measureText: (t: string) => ({ width: t.length * 8 }),
            beginPath: vi.fn(),
            roundRect: vi.fn(),
            arc: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(),
            clip: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            createLinearGradient: () => ({ addColorStop: vi.fn() }),
          }),
          toBlob: (cb: (b: Blob | null) => void) => cb(fakeBlob),
        } as unknown as HTMLCanvasElement
      }
      return origCreateElement(tagName)
    })

    const fakeRemoteVideo = { readyState: 4, videoWidth: 1280, videoHeight: 720 } as unknown as HTMLVideoElement
    const fakeLocalVideo = { readyState: 4, videoWidth: 640, videoHeight: 480 } as unknown as HTMLVideoElement

    // When both streams play, draws enlarged main + smaller PiP with time-only pill
    const shot = await captureCallScreenshotJpegBlob({
      remoteVideo: fakeRemoteVideo,
      localVideo: fakeLocalVideo,
      engine: 'webrtc',
      meetingRoomId: 'meetdoc-apt-9250',
      appointmentRef: 'APT-9250',
      doctorName: 'Dr. Rahim Ahmed',
      patientName: 'Najmus Patient',
      doctorPresent: true,
      patientPresent: true,
      capturedByRole: 'patient',
      elapsedSeconds: 85,
    })

    expect(shot).not.toBeNull()
    expect(shot?.captureSource).toBe('WEBRTC_VIDEO_FRAME')
    expect(drawImageSpy).toHaveBeenCalledTimes(2)
    expect(fillTextSpy).toHaveBeenCalledTimes(1)
    expect(fillTextSpy.mock.calls[0][0]).toMatch(/^01:25 · \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} BST · Dr\. Rahim Ahmed$/)

    // When no live video element is playable, skips instead of uploading a fake text card
    const skipped = await captureCallScreenshotJpegBlob({
      remoteVideo: null,
      localVideo: null,
      engine: 'jitsi',
      meetingRoomId: 'meetdoc-apt-9250',
      appointmentRef: 'APT-9250',
      doctorName: 'Dr. Rahim Ahmed',
      patientName: 'Najmus Patient',
      doctorPresent: true,
      patientPresent: true,
      capturedByRole: 'admin',
      elapsedSeconds: 90,
    })

    createElSpy.mockRestore()
    expect(skipped).toBeNull()
  })

  it('shows Enter Call for Admin on active calls and Free Reschedule / 100% Refund for Patient on delayed visits', async () => {
    const enterMock = vi.fn().mockResolvedValue({ success: true })
    const delayedApt = makeApt({
      id: 'apt-delay-1',
      customId: 'APT-9911',
      date: '2099-12-22',
      status: 'IN_PROGRESS',
      doctorInCall: true,
      isDelayed: true,
      delayMinutes: 25,
      originalTime: '18:00',
      time: '18:25',
      delayInGracePeriod: true,
    })

    mockedUseApp.mockReturnValue({
      appointments: [delayedApt],
      doctors: [{ id: 'doc-1', name: 'Dr. Nadia Islam', graceStartTime: '22:00', graceEndTime: '23:00' }],
      specialties: [],
      transactions: [],
      authUser: { id: 'adm-1', fullName: 'Admin User', role: 'admin' },
      currentPatient: { id: 'pat-1', name: 'Anisur Rahman', phone: '01711111111' },
      enterConsultationCall: enterMock,
      heartbeatConsultationCall: vi.fn(),
      leaveConsultationCall: vi.fn(),
      uploadCallScreenshot: vi.fn(),
      rescheduleAppointment: vi.fn(),
      patientRescheduleDelayedAppointment: vi.fn().mockResolvedValue({ success: true }),
      patientRefundDelayedAppointment: vi.fn().mockResolvedValue({ success: true, refundAmount: 1000 }),
      cancelAppointment: vi.fn(),
      refreshAllData: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    const { unmount } = render(
      <MemoryRouter>
        <LanguageProvider>
          <AdminAppointments />
        </LanguageProvider>
      </MemoryRouter>
    )

    const enterCallBtn = screen.getByRole('button', { name: /Enter Call/i })
    expect(enterCallBtn).toBeEnabled()
    fireEvent.click(enterCallBtn)
    await waitFor(() => {
      expect(enterMock).toHaveBeenCalledWith('apt-delay-1', 'admin')
    })
    unmount()

    const upcomingDelayed = makeApt({
      id: 'apt-delay-2',
      customId: 'APT-9912',
      date: '2099-12-22',
      status: 'UPCOMING',
      isDelayed: true,
      delayMinutes: 25,
      originalTime: '18:00',
      time: '18:25',
      delayInGracePeriod: true,
    })
    mockedUseApp.mockReturnValue({
      appointments: [upcomingDelayed],
      doctors: [{ id: 'doc-1', name: 'Dr. Nadia Islam', graceStartTime: '22:00', graceEndTime: '23:00' }],
      specialties: [],
      transactions: [],
      authUser: { id: 'pat-u1', fullName: 'Anisur Rahman', role: 'patient' },
      currentPatient: { id: 'pat-1', name: 'Anisur Rahman', phone: '01711111111' },
      rescheduleAppointment: vi.fn(),
      patientRescheduleDelayedAppointment: vi.fn().mockResolvedValue({ success: true }),
      patientRefundDelayedAppointment: vi.fn().mockResolvedValue({ success: true, refundAmount: 1000 }),
      cancelAppointment: vi.fn(),
      refreshAllData: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <PatientAppointments />
        </LanguageProvider>
      </MemoryRouter>
    )

    expect(screen.getByText(/Delayed \+25m/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Join Call/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Reschedule Free/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /100% Refund/i })).toBeEnabled()
  })

  it('hides Enter Call / Inspect Room when no call is actively running and resets stale future IN_PROGRESS heartbeats', () => {
    const now = Date.now()
    const staleHeartbeatIso = new Date(now - 10 * 60 * 1000).toISOString()
    const freshHeartbeatIso = new Date(now - 30 * 1000).toISOString()

    const staleApt = makeApt({
      id: 'apt-stale-future',
      customId: 'APT-9301',
      date: '2099-12-27',
      time: '10:20',
      status: 'IN_PROGRESS',
      doctorInCall: true,
      callClosed: false,
      callLastHeartbeatAt: staleHeartbeatIso,
    })

    const upcomingApt = makeApt({
      id: 'apt-upcoming-only',
      customId: 'APT-9302',
      date: '2099-12-27',
      time: '19:40',
      status: 'UPCOMING',
      callClosed: false,
    })

    const liveApt = makeApt({
      id: 'apt-live-now',
      customId: 'APT-9303',
      date: '2099-12-27',
      time: '20:00',
      status: 'IN_PROGRESS',
      doctorInCall: true,
      callClosed: false,
      callLastHeartbeatAt: freshHeartbeatIso,
    })

    expect(resolveEffectiveAppointmentStatus(staleApt, now)).toBe('UPCOMING')

    mockedUseApp.mockReturnValue({
      appointments: [staleApt, upcomingApt, liveApt],
      doctors: [{ id: 'doc-1', name: 'Dr. Nadia Islam' }],
      specialties: [],
      transactions: [],
      authUser: { id: 'adm-1', fullName: 'Admin User', role: 'admin' },
      enterConsultationCall: vi.fn(),
      heartbeatConsultationCall: vi.fn(),
      leaveConsultationCall: vi.fn(),
      uploadCallScreenshot: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter>
        <LanguageProvider>
          <AdminAppointments />
        </LanguageProvider>
      </MemoryRouter>
    )

    expect(screen.queryByRole('button', { name: /Inspect Room/i })).not.toBeInTheDocument()
    const enterCallButtons = screen.getAllByRole('button', { name: /Enter Call/i })
    expect(enterCallButtons).toHaveLength(1)
  })
})
