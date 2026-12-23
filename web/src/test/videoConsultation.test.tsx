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
import { PatientAppointments } from '../pages/patient/PatientAppointments'
import { PatientDashboard } from '../pages/patient/PatientDashboard'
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
    date: '2099-05-10',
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

    // Switch between WebRTC and Jitsi Meet room
    fireEvent.click(screen.getByRole('button', { name: /Jitsi Room/i }))
    const jitsiFrame = await screen.findByTitle(/Jitsi Consultation Room/i)
    expect(jitsiFrame).toHaveAttribute('src', expect.stringContaining('https://meet.jit.si/meetdoc-room-hd-99'))

    fireEvent.click(screen.getByRole('button', { name: /Use WebRTC/i }))
    expect(screen.queryByTitle(/Jitsi Consultation Room/i)).not.toBeInTheDocument()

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
      status: 'IN_PROGRESS',
      paymentStatus: 'PAID',
      meetingRoomId: 'room-live-99',
    })
    const unpaidApt = makeApt({
      id: 'apt-unpaid',
      customId: 'APT-UNPAID',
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
    expect(screen.getByRole('button', { name: /Starts at 10:00/i })).toBeDisabled()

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

  it('Consult Now starts consultation immediately regardless of scheduled timing and auto-opens video room via ?autostart=1', async () => {
    const updateAppointmentStatusMock = vi.fn().mockResolvedValue({ success: true })
    const farFutureApt = makeApt({
      id: 'apt-future-1',
      customId: 'APT-9999',
      date: '2099-12-31',
      time: '11:30 PM',
      status: 'UPCOMING',
      meetingRoomId: 'room-future-1',
    })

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
      updateAppointmentStatus: updateAppointmentStatusMock,
    } as unknown as ReturnType<typeof useApp>)

    const { unmount } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DoctorDashboard />
        </LanguageProvider>
      </MemoryRouter>
    )

    const dashConsultButtons = screen.getAllByRole('button', { name: /Consult Now/i })
    expect(dashConsultButtons.length).toBeGreaterThanOrEqual(2)
    fireEvent.click(dashConsultButtons[0])

    await waitFor(() => {
      expect(updateAppointmentStatusMock).toHaveBeenCalledWith('apt-future-1', 'IN_PROGRESS')
    })

    unmount()
    updateAppointmentStatusMock.mockClear()

    const { unmount: unmountApts } = render(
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
      expect(updateAppointmentStatusMock).toHaveBeenCalledWith('apt-future-1', 'IN_PROGRESS')
    })

    unmountApts()
    updateAppointmentStatusMock.mockClear()

    mockedUseApp.mockReturnValue({
      currentDoctor: { id: 'doc-1', name: 'Dr. Nadia Islam' },
      appointments: [farFutureApt],
      medicalRecords: [],
      saveClinicalNotes: vi.fn().mockResolvedValue({ success: true }),
      completeConsultation: vi.fn().mockResolvedValue({ success: true }),
      updateAppointmentStatus: updateAppointmentStatusMock,
      getMedicalRecordDownloadUrl: vi.fn().mockResolvedValue(null),
      addToast: vi.fn(),
    } as unknown as ReturnType<typeof useApp>)

    render(
      <MemoryRouter initialEntries={['/doctor/consultations?appointmentId=apt-future-1&autostart=1']}>
        <LanguageProvider>
          <DoctorConsultation />
        </LanguageProvider>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(updateAppointmentStatusMock).toHaveBeenCalledWith('apt-future-1', 'IN_PROGRESS')
    })
    expect(await screen.findByText(/Anisur Rahman · APT-9999/i)).toBeInTheDocument()
    expect(screen.getByText('Waiting for Patient...')).toBeInTheDocument()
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
})
