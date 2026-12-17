import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircleIcon,
  CloseIcon,
  MicIcon,
  MicOffIcon,
  SendIcon,
  SparklesIcon,
  VolumeIcon,
  VolumeOffIcon,
} from './Icons'
import { useApp } from '../context/AppContext'
import { useLanguage } from '../context/useLanguage'
import { useTheme } from '../context/useTheme'
import { useVoiceRecognition } from '../hooks/useVoiceRecognition'
import { parseVoiceCommandWithAi } from '../lib/aiClient'
import { sendClientHeartbeat } from '../lib/securityClient'
import {
  parseVoiceCommandLocally,
  resolveWebRouteForVoiceResult,
} from '../lib/voiceCommandParser'
import type { VoiceCommandResult, VoiceRole } from '../types/voice'

const TTS_STORAGE_KEY = 'meetdoc-voice-tts'

function getInitialTtsEnabled(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const stored = localStorage.getItem(TTS_STORAGE_KEY)
    return stored === null ? true : stored === 'true'
  } catch {
    return true
  }
}

interface QuickChip {
  en: string
  bn: string
  command: string
}

const ROLE_CHIPS: Record<VoiceRole, QuickChip[]> = {
  public: [
    { en: 'Find Cardiologist', bn: 'হৃদরোগের ডাক্তার', command: 'Find a cardiologist' },
    { en: 'Doctors List', bn: 'ডাক্তার তালিকা', command: 'Open doctors' },
    { en: 'Login', bn: 'লগইন', command: 'Open login' },
    { en: 'FAQ', bn: 'প্রশ্নোত্তর', command: 'Open FAQ' },
  ],
  patient: [
    { en: 'Find Cardiologist', bn: 'হৃদরোগের ডাক্তার', command: 'Find a cardiologist' },
    { en: 'My Appointments', bn: 'অ্যাপয়েন্টমেন্ট', command: 'Open appointments' },
    { en: 'Ask Cura AI', bn: 'কিউরা এআই', command: 'Open Cura AI' },
    { en: 'Medical Records', bn: 'মেডিকেল রেকর্ড', command: 'Open medical records' },
  ],
  doctor: [
    { en: 'My Schedule', bn: 'আমার শিডিউল', command: 'Open my schedule' },
    { en: 'Appointments', bn: 'অ্যাপয়েন্টমেন্ট', command: 'Open appointments' },
    { en: 'Consultations', bn: 'কনসালটেশন', command: 'Open consultations' },
    { en: 'My Patients', bn: 'রোগী তালিকা', command: 'Open patients' },
  ],
  admin: [
    { en: 'Financial Ledger', bn: 'আর্থিক লেজার', command: 'Open financial ledger' },
    { en: 'Doctor Approvals', bn: 'ডাক্তার ম্যানেজমেন্ট', command: 'Open doctors' },
    { en: 'Audit Sessions', bn: 'অডিট সেশন', command: 'Open audit' },
    { en: 'Analytics Reports', bn: 'অ্যানালিটিক্স রিপোর্ট', command: 'Open reports' },
  ],
}

export const VoiceCommandWidget = () => {
  const { isAuthenticated, authUser, currentRole, refreshAllData } = useApp()
  const { language, setLanguage } = useLanguage()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  const activeRole: VoiceRole = useMemo(() => {
    if (!isAuthenticated) return 'public'
    const role = authUser?.role ?? currentRole
    if (role === 'doctor' || role === 'admin' || role === 'patient') return role
    return 'patient'
  }, [authUser?.role, currentRole, isAuthenticated])

  // Detect active video consultation room dynamically so we never hijack live call audio
  const checkLiveCallActive = () => {
    if (typeof document === 'undefined') return false
    return Boolean(
      document.querySelector('[data-live-consultation="true"], iframe[src*="meet.jit.si"]')
    )
  }

  const [isOpen, setIsOpen] = useState(false)
  const [typedCommand, setTypedCommand] = useState('')
  const [isRoutingAi, setIsRoutingAi] = useState(false)
  const [lastTranscript, setLastTranscript] = useState('')
  const [lastResult, setLastResult] = useState<VoiceCommandResult | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(getInitialTtsEnabled)
  // Allow user to choose spoken mic language independently of page UI language
  const [micLanguageOverride, setMicLanguageOverride] = useState<'en' | 'bn' | null>(null)
  const effectiveMicLanguage: 'en' | 'bn' = micLanguageOverride ?? language

  const toggleTts = () => {
    setTtsEnabled((prev) => {
      const next = !prev
      try {
        localStorage.setItem(TTS_STORAGE_KEY, String(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  const executeIntent = useCallback(
    (result: VoiceCommandResult, speakFn: (text: string, fallbackEn?: string) => void) => {
      setLastResult(result)
      const spokenReply = language === 'bn' ? result.reply_bn : result.reply_en
      setStatusMessage(spokenReply)

      if (result.action === 'emergency_alert' || result.action === 'reply') {
        if (ttsEnabled) speakFn(spokenReply, result.reply_en)
        return
      }

      if (result.action === 'set_language' && result.params.language) {
        setLanguage(result.params.language)
        setMicLanguageOverride(null)
        if (ttsEnabled) {
          speakFn(
            result.params.language === 'bn' ? result.reply_bn : result.reply_en,
            result.reply_en
          )
        }
        return
      }

      if (result.action === 'set_theme' && result.params.theme) {
        if (
          (result.params.theme === 'dark' && theme !== 'dark') ||
          (result.params.theme === 'light' && theme !== 'light')
        ) {
          toggleTheme()
        }
        if (ttsEnabled) speakFn(spokenReply, result.reply_en)
        return
      }

      if (result.action === 'refresh') {
        void refreshAllData()
        if (ttsEnabled) speakFn(spokenReply, result.reply_en)
        return
      }

      const route = resolveWebRouteForVoiceResult(result, activeRole)
      if (route) {
        navigate(route)
        if (ttsEnabled) speakFn(spokenReply, result.reply_en)
        // Auto-close drawer cleanly after navigation so user immediately sees destination page
        window.setTimeout(() => setIsOpen(false), 1100)
        return
      }

      if (ttsEnabled && spokenReply) {
        speakFn(spokenReply, result.reply_en)
      }
    },
    [activeRole, language, navigate, refreshAllData, setLanguage, theme, toggleTheme, ttsEnabled]
  )

  const handleTranscript = useCallback(
    async (transcript: string, speakFn: (text: string, fallbackEn?: string) => void) => {
      const clean = transcript.trim()
      if (!clean) return
      setLastTranscript(clean)
      setStatusMessage(null)

      // 1. Try zero-latency local bilingual parser first
      const localMatch = parseVoiceCommandLocally(clean, activeRole)
      if (localMatch) {
        executeIntent(localMatch, speakFn)
        return
      }

      // 2. Fall back to FastAPI POST /voice-command LLM intent router with 8s timeout
      setIsRoutingAi(true)
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('AI_TIMEOUT')), 8000)
        )
        const aiResult = await Promise.race([
          parseVoiceCommandWithAi({
            transcript: clean,
            role: activeRole,
            language,
            current_route: location.pathname,
          }),
          timeoutPromise,
        ])
        executeIntent(aiResult, speakFn)
      } catch (err) {
        const isTimeout = err instanceof Error && err.message === 'AI_TIMEOUT'
        const fallback: VoiceCommandResult = {
          action: 'unknown',
          target: null,
          params: {},
          confidence: 'low',
          reply_en: isTimeout
            ? 'AI router is taking too long. Tap a quick chip below or say a direct command like "Open profile" or "Find cardiologist".'
            : 'Could not reach the AI router (make sure FastAPI backend is running on port 8000), or tap a quick command below.',
          reply_bn: isTimeout
            ? 'এআই রাউটার উত্তর দিতে দেরি করছে। নিচের শর্টকাট বাটনে ট্যাপ করুন বা সরাসরি বলুন "প্রোফাইল খোলো" বা "হৃদরোগের ডাক্তার"।'
            : 'এআই ব্যাকএন্ডের সাথে সংযোগ হয়নি (পোর্ট ৮০০০ চালু আছে কিনা দেখুন), অথবা নিচের শর্টকাট কমান্ড ব্যবহার করুন।',
          requires_confirmation: false,
          source: 'local',
        }
        executeIntent(fallback, speakFn)
      } finally {
        setIsRoutingAi(false)
      }
    },
    [activeRole, executeIntent, language, location.pathname]
  )

  const voice = useVoiceRecognition({
    language: effectiveMicLanguage,
    mode: 'command',
    preferredEngine: 'whisper',
    onTranscriptReady: (transcript) => {
      void handleTranscript(transcript, voice.speak)
    },
  })

  // Keyboard shortcut: Alt + V toggles the voice assistant from any page
  useEffect(() => {
    void sendClientHeartbeat({
      role: activeRole,
      userLabel: authUser?.fullName || (activeRole === 'public' ? 'Guest Visitor' : activeRole),
      route: location.pathname,
    })
  }, [activeRole, authUser?.fullName, location.pathname])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === 'v') {
        event.preventDefault()
        setIsOpen((prev) => !prev)
      } else if (event.key === 'Escape' && isOpen) {
        voice.stopListening()
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, voice])

  const handleFabClick = () => {
    if (!isOpen) {
      setIsOpen(true)
      setStatusMessage(null)
      if (!checkLiveCallActive() && voice.isSupported) {
        voice.startListening()
      }
    } else if (voice.isListening) {
      voice.stopListening()
    } else {
      setIsOpen(false)
    }
  }

  const handleMicToggleInDrawer = () => {
    if (checkLiveCallActive()) {
      setStatusMessage(
        language === 'bn'
          ? 'লাইভ ভিডিও কল চলাকালীন ভয়েস কমান্ড বিরতিতে থাকে যাতে কলের অডিওতে সমস্যা না হয়।'
          : 'Voice capture pauses during live video calls so consultation audio is never interrupted.'
      )
      return
    }
    voice.toggleListening()
  }

  const handleTypedSubmit = (event: FormEvent) => {
    event.preventDefault()
    const clean = typedCommand.trim()
    if (!clean || isRoutingAi) return
    setTypedCommand('')
    void handleTranscript(clean, voice.speak)
  }

  const chips = ROLE_CHIPS[activeRole]

  return (
    <div className="voice-widget-root" data-testid="voice-command-widget">
      {isOpen && (
        <section
          className="voice-drawer"
          role="dialog"
          aria-label={language === 'bn' ? 'ভয়েস কমান্ড সহকারী' : 'MeetDoc Voice Command Assistant'}
        >
          <div className="voice-drawer-header">
            <div className="voice-drawer-title-group">
              <SparklesIcon size={16} />
              <span>{language === 'bn' ? 'মিটডক ভয়েস কমান্ড' : 'MeetDoc Voice'}</span>
              <span className="voice-engine-badge">
                {voice.activeEngine === 'whisper' ? 'Whisper AI' : 'Browser'}
              </span>
            </div>

            <div className="voice-drawer-controls">
              <button
                type="button"
                className="voice-mini-btn"
                onClick={() =>
                  setMicLanguageOverride(effectiveMicLanguage === 'en' ? 'bn' : 'en')
                }
                aria-label="Switch spoken mic language"
                title={
                  effectiveMicLanguage === 'en'
                    ? 'Mic listening in English (click for Bangla)'
                    : 'Mic listening in Bangla (click for English)'
                }
              >
                {effectiveMicLanguage === 'en' ? 'MIC: EN' : 'MIC: বাং'}
              </button>

              {voice.hasRecorder && voice.hasNativeSpeech && (
                <button
                  type="button"
                  className="voice-mini-btn"
                  onClick={() =>
                    voice.switchEngine(voice.activeEngine === 'whisper' ? 'native' : 'whisper')
                  }
                  title={
                    voice.activeEngine === 'whisper'
                      ? 'Switch to instant Browser Speech'
                      : 'Switch to Whisper AI (best for Bangla/Banglish)'
                  }
                >
                  {voice.activeEngine === 'whisper' ? 'WHISPER' : 'LOCAL'}
                </button>
              )}

              <button
                type="button"
                className="voice-mini-btn"
                onClick={toggleTts}
                aria-label={ttsEnabled ? 'Disable spoken replies' : 'Enable spoken replies'}
                title={ttsEnabled ? 'Voice Reply: ON' : 'Voice Reply: OFF'}
              >
                {ttsEnabled ? <VolumeIcon size={15} /> : <VolumeOffIcon size={15} />}
              </button>

              <button
                type="button"
                className="voice-mini-btn"
                onClick={() => {
                  voice.stopListening()
                  voice.stopSpeaking()
                  setIsOpen(false)
                }}
                aria-label="Close voice assistant"
              >
                <CloseIcon size={15} />
              </button>
            </div>
          </div>

          <div className="voice-drawer-body">
            {/* Primary Hold/Tap Mic Control */}
            <div className="voice-capture-row">
              <button
                type="button"
                className={`voice-mic-circle ${voice.isListening ? 'listening' : ''}`}
                onClick={handleMicToggleInDrawer}
                disabled={voice.isTranscribing || isRoutingAi}
                aria-label={voice.isListening ? 'Stop listening' : 'Start listening'}
              >
                {voice.isListening ? <MicOffIcon size={22} /> : <MicIcon size={22} />}
              </button>
              <div className="voice-capture-status">
                <div className="voice-capture-headline">
                  {voice.isListening
                    ? language === 'bn'
                      ? 'শুনছি... কথা শেষে মাইকে ট্যাপ করুন'
                      : 'Listening... Tap mic when done'
                    : voice.isTranscribing
                    ? language === 'bn'
                      ? 'হুইস্পার ভয়েস প্রসেস করছে...'
                      : 'Transcribing with Whisper AI...'
                    : isRoutingAi
                    ? language === 'bn'
                      ? 'কমান্ড বিশ্লেষণ করা হচ্ছে...'
                      : 'Understanding command...'
                    : language === 'bn'
                    ? 'মাইকে ট্যাপ করে ইংরেজি বা বাংলায় বলুন'
                    : 'Tap mic & speak in English or Bangla'}
                </div>
                <div className="voice-capture-sub">
                  {voice.interimTranscript
                    ? `"${voice.interimTranscript}"`
                    : lastTranscript
                    ? `"${lastTranscript}"`
                    : language === 'bn'
                    ? 'শর্টকাট: Alt + V'
                    : 'Shortcut: Alt + V • Role: ' + activeRole}
                </div>
              </div>
            </div>

            {/* Emergency Alert Banner */}
            {lastResult?.action === 'emergency_alert' && (
              <div className="voice-alert-emergency" role="alert">
                <AlertCircleIcon size={18} />
                <div>
                  <strong>{language === 'bn' ? 'জরুরি সতর্কতা (৯৯৯)' : 'EMERGENCY ALERT (999)'}</strong>
                  <p>{language === 'bn' ? lastResult.reply_bn : lastResult.reply_en}</p>
                </div>
              </div>
            )}

            {/* Status / Confirmation Feedback */}
            {statusMessage && lastResult?.action !== 'emergency_alert' && (
              <div className="voice-status-feedback" role="status">
                {statusMessage}
              </div>
            )}

            {/* Error Notice */}
            {voice.error && (
              <div className="voice-status-error" role="alert">
                {voice.error}
              </div>
            )}

            {/* Role-Aware Quick Command Chips */}
            <div className="voice-chips-wrap">
              {chips.map((chip) => (
                <button
                  key={chip.command}
                  type="button"
                  className="voice-chip"
                  disabled={isRoutingAi}
                  onClick={() => void handleTranscript(chip.command, voice.speak)}
                >
                  {language === 'bn' ? chip.bn : chip.en}
                </button>
              ))}
            </div>

            {/* Typed Command Fallback Bar (Works in every browser & noisy environments) */}
            <form className="voice-fallback-form" onSubmit={handleTypedSubmit}>
              <input
                type="text"
                className="voice-fallback-input"
                value={typedCommand}
                onChange={(e) => setTypedCommand(e.target.value)}
                placeholder={
                  language === 'bn'
                    ? 'বা এখানে কমান্ড লিখুন (যেমন: কার্ডিওলজিস্ট)...'
                    : 'Or type a command (e.g. Find cardiologist)...'
                }
                aria-label="Type voice command"
              />
              <button
                type="submit"
                className="voice-fallback-submit"
                disabled={!typedCommand.trim() || isRoutingAi}
                aria-label="Run command"
              >
                <SendIcon size={14} />
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Persistent Global Floating Mic Icon (Always visible on every page) */}
      <button
        type="button"
        className={`voice-fab ${voice.isListening ? 'listening' : ''} ${isOpen ? 'open' : ''}`}
        onClick={handleFabClick}
        aria-label={
          voice.isListening
            ? language === 'bn'
              ? 'ভয়েস শোনা বন্ধ করুন'
              : 'Stop voice command'
            : language === 'bn'
            ? 'মিটডক ভয়েস কমান্ড চালু করুন'
            : 'Open MeetDoc Voice Command'
        }
        title={language === 'bn' ? 'ভয়েস কমান্ড (Alt+V)' : 'Voice Command (Alt+V)'}
      >
        {voice.isListening ? <MicOffIcon size={22} /> : <MicIcon size={22} />}
      </button>
    </div>
  )
}
