import { useCallback, useEffect, useRef, useState } from 'react'
import { transcribeVoiceAudioWithAi } from '../lib/aiClient'
import { getApiBaseUrl } from '../lib/apiConfig'
import type { VoiceEngineMode } from '../types/voice'

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

interface SpeechRecognitionInstanceLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

function canUseMediaRecorder(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'
  )
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm'
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime
  }
  return 'audio/webm'
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Could not encode audio clip.'))
      }
    }
    reader.onerror = () => reject(new Error('Failed reading recorded audio clip.'))
    reader.readAsDataURL(blob)
  })
}

export function speakText(
  text: string,
  language: 'en' | 'bn',
  fallbackEnglishText?: string
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return
  try {
    window.speechSynthesis.cancel()
    const voices = window.speechSynthesis.getVoices?.() || []
    const targetPrefix = language === 'bn' ? 'bn' : 'en'
    const matchedVoice = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix))

    // If Bangla was requested but Windows/browser has no Bangla TTS voice installed,
    // speak the English fallback text (when provided) so the user still hears a voice reply.
    const useEnglishFallback =
      language === 'bn' && voices.length > 0 && !matchedVoice && Boolean(fallbackEnglishText?.trim())

    const utterance = new SpeechSynthesisUtterance(
      useEnglishFallback ? fallbackEnglishText!.trim() : text
    )
    utterance.lang = useEnglishFallback ? 'en-US' : language === 'bn' ? 'bn-BD' : 'en-US'
    utterance.rate = 1.0

    if (useEnglishFallback) {
      const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en'))
      if (enVoice) utterance.voice = enVoice
    } else if (matchedVoice) {
      utterance.voice = matchedVoice
    }
    window.speechSynthesis.speak(utterance)
  } catch {
    // Gracefully ignore browser speech synthesis errors
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
  } catch {
    // Ignore
  }
}

export interface UseVoiceRecognitionOptions {
  language: 'en' | 'bn'
  mode?: 'command' | 'dictation'
  preferredEngine?: VoiceEngineMode
  onTranscriptReady?: (transcript: string, provider: string) => void
}

const WHISPER_HEALTH_TTL_MS = 60_000
let cachedWhisperHealth: { ready: boolean; expiresAt: number } | null = null
let inflightWhisperHealth: Promise<boolean> | null = null

async function probeBackendWhisperReady(): Promise<boolean> {
  const now = Date.now()
  if (cachedWhisperHealth && now < cachedWhisperHealth.expiresAt) {
    return cachedWhisperHealth.ready
  }
  if (inflightWhisperHealth) {
    return inflightWhisperHealth
  }

  inflightWhisperHealth = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = window.setTimeout(() => controller?.abort(), 2500)
    try {
      const res = await fetch(`${getApiBaseUrl()}/health`, { signal: controller?.signal })
      const data = res.ok ? ((await res.json()) as { whisper_ready?: boolean } | null) : null
      const ready = data?.whisper_ready === true
      cachedWhisperHealth = { ready, expiresAt: Date.now() + WHISPER_HEALTH_TTL_MS }
      return ready
    } catch {
      cachedWhisperHealth = { ready: false, expiresAt: Date.now() + WHISPER_HEALTH_TTL_MS }
      return false
    } finally {
      window.clearTimeout(timer)
      inflightWhisperHealth = null
    }
  })()

  return inflightWhisperHealth
}

export function useVoiceRecognition({
  language,
  mode = 'command',
  preferredEngine = 'whisper',
  onTranscriptReady,
}: UseVoiceRecognitionOptions) {
  const hasNativeSpeech = getSpeechRecognitionCtor() !== null
  const hasRecorder = canUseMediaRecorder()
  const isSupported = hasRecorder || hasNativeSpeech

  const [isListening, setIsListening] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [finalTranscript, setFinalTranscript] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [activeEngine, setActiveEngine] = useState<VoiceEngineMode>(
    preferredEngine === 'whisper' && hasRecorder ? 'whisper' : hasNativeSpeech ? 'native' : 'whisper'
  )

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const autoStopTimerRef = useRef<number | null>(null)
  const callbackRef = useRef(onTranscriptReady)
  const whisperDisabledRef = useRef(false)

  useEffect(() => {
    callbackRef.current = onTranscriptReady
  }, [onTranscriptReady])

  // Auto-detect whether backend Groq Whisper is configured (cached to avoid duplicate StrictMode/dev probes)
  useEffect(() => {
    if (preferredEngine !== 'whisper' || !hasNativeSpeech || typeof fetch !== 'function') return
    let cancelled = false
    void probeBackendWhisperReady().then((ready) => {
      if (!cancelled && !ready) {
        whisperDisabledRef.current = true
        setActiveEngine('native')
      }
    })
    return () => {
      cancelled = true
    }
  }, [hasNativeSpeech, preferredEngine])

  const cleanupMediaStream = useCallback(() => {
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current)
      autoStopTimerRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
    }
    mediaRecorderRef.current = null
    audioChunksRef.current = []
  }, [])

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore already-stopped recognition
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop()
      } catch {
        cleanupMediaStream()
        setIsListening(false)
      }
    }
  }, [cleanupMediaStream])

  const startNativeRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setError(
        language === 'bn'
          ? 'এই ব্রাউজারে সরাসরি ভয়েস সাপোর্ট নেই। নিচে লিখে কমান্ড দিন।'
          : 'Direct browser speech recognition is unavailable here. Use the command input below.'
      )
      return
    }

    setError(null)
    setInterimTranscript('')
    setFinalTranscript('')
    setActiveEngine('native')

    const recognition = new Ctor()
    recognition.lang = language === 'bn' ? 'bn-BD' : 'en-US'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    let latestFinal = ''
    let latestInterim = ''

    recognition.onstart = () => {
      setIsListening(true)
    }

    recognition.onresult = (event) => {
      let interim = ''
      let finalStr = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i]?.[0]?.transcript || ''
        if (event.results[i]?.isFinal) {
          finalStr += chunk
        } else {
          interim += chunk
        }
      }
      if (interim) {
        latestInterim = interim.trim()
        setInterimTranscript(latestInterim)
      }
      if (finalStr) {
        latestFinal = `${latestFinal} ${finalStr}`.trim()
        setFinalTranscript(latestFinal)
        setInterimTranscript('')
      }
    }

    recognition.onerror = (event) => {
      setIsListening(false)
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError(
          language === 'bn'
            ? 'মাইক্রোফোন অনুমতি দেওয়া হয়নি। ব্রাউজার সেটিংস থেকে মাইক্রোফোন চালু করুন।'
            : 'Microphone permission denied. Please allow microphone access in your browser.'
        )
      } else if (event.error === 'no-speech') {
        setError(
          language === 'bn'
            ? 'কোনো কথা শোনা যায়নি। আবার চেষ্টা করুন।'
            : 'No speech detected. Please tap the mic and try again.'
        )
      } else if (event.error !== 'aborted') {
        setError(
          language === 'bn'
            ? 'ভয়েস শনাক্তকরণে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
            : `Voice recognition error (${event.error}). Please try again.`
        )
      }
    }

    recognition.onend = () => {
      setIsListening(false)
      recognitionRef.current = null
      const resolved = (latestFinal || latestInterim).trim()
      if (resolved) {
        setFinalTranscript(resolved)
        callbackRef.current?.(resolved, 'browser_speech')
      }
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch {
      setIsListening(false)
      setError(
        language === 'bn'
          ? 'মাইক্রোফোন চালু করা যায়নি।'
          : 'Could not start microphone listening.'
      )
    }
  }, [language])

  const startWhisperRecording = useCallback(async () => {
    if (!canUseMediaRecorder()) {
      startNativeRecognition()
      return
    }

    setError(null)
    setInterimTranscript('')
    setFinalTranscript('')
    setActiveEngine('whisper')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      const mimeType = pickAudioMimeType()
      const recorder = new MediaRecorder(stream, { mimeType })
      mediaRecorderRef.current = recorder
      audioChunksRef.current = []

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        setIsListening(false)
        const chunks = [...audioChunksRef.current]
        cleanupMediaStream()

        if (chunks.length === 0) {
          setError(
            language === 'bn'
              ? 'কোনো অডিও রেকর্ড হয়নি। আবার চেষ্টা করুন।'
              : 'No audio captured. Please try speaking again.'
          )
          return
        }

        const audioBlob = new Blob(chunks, { type: mimeType })
        if (audioBlob.size < 400) {
          setError(
            language === 'bn'
              ? 'অডিওটি খুব ছোট ছিল। আবার স্পষ্টভাবে বলুন।'
              : 'Recording was too short. Tap the mic and speak clearly.'
          )
          return
        }

        setIsTranscribing(true)
        try {
          const audioBase64 = await blobToBase64(audioBlob)
          const res = await transcribeVoiceAudioWithAi({
            audio_base64: audioBase64,
            mime_type: mimeType,
            language,
            mode,
          })
          const transcript = res.transcript.trim()
          if (transcript) {
            setFinalTranscript(transcript)
            callbackRef.current?.(transcript, res.provider || 'groq_whisper')
          } else {
            setError(
              language === 'bn'
                ? 'কথাটি পরিষ্কার শোনা যায়নি। আবার চেষ্টা করুন।'
                : 'Could not hear clear speech. Please try again.'
            )
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Whisper transcription unavailable'
          const shouldSwitchToNative =
            hasNativeSpeech &&
            (/not configured|503|429|rate limit|failed to fetch|network/i.test(msg) || true)

          if (shouldSwitchToNative && hasNativeSpeech) {
            whisperDisabledRef.current = /not configured|503/i.test(msg)
            setActiveEngine('native')
            setError(
              language === 'bn'
                ? 'হুইস্পার সার্ভার ব্যস্ত/অফলাইন — ব্রাউজার ভয়েস মোডে সুইচ করা হয়েছে। আবার মাইকে ট্যাপ করুন।'
                : 'Whisper service unavailable — switched to Browser Voice mode. Tap mic to speak again.'
            )
          } else {
            setError(msg)
          }
        } finally {
          setIsTranscribing(false)
        }
      }

      recorder.start()
      setIsListening(true)
      // Cap single clip at 12 seconds to keep Whisper transcription fast & under free quota
      autoStopTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop()
        }
      }, 12000)
    } catch {
      cleanupMediaStream()
      setIsListening(false)
      setError(
        language === 'bn'
          ? 'মাইক্রোফোন অ্যাক্সেস পাওয়া যায়নি। ব্রাউজার অনুমতি যাচাই করুন।'
          : 'Microphone access denied or unavailable. Please check browser permissions.'
      )
    }
  }, [cleanupMediaStream, hasNativeSpeech, language, mode, startNativeRecognition])

  const startListening = useCallback(() => {
    stopSpeaking()
    if (isListening || isTranscribing) return
    const useWhisper =
      activeEngine === 'whisper' && !whisperDisabledRef.current && hasRecorder
    if (useWhisper) {
      void startWhisperRecording()
    } else if (hasNativeSpeech) {
      startNativeRecognition()
    } else if (hasRecorder) {
      void startWhisperRecording()
    } else {
      setError(
        language === 'bn'
          ? 'এই ব্রাউজারে মাইক্রোফোন সাপোর্ট নেই। নিচে লিখে কমান্ড দিন।'
          : 'Voice capture is not supported in this browser. Type your command below.'
      )
    }
  }, [
    activeEngine,
    hasNativeSpeech,
    hasRecorder,
    isListening,
    isTranscribing,
    language,
    startNativeRecognition,
    startWhisperRecording,
  ])

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening()
    } else {
      startListening()
    }
  }, [isListening, startListening, stopListening])

  const switchEngine = useCallback((engine: VoiceEngineMode) => {
    if (engine === 'whisper') whisperDisabledRef.current = false
    setActiveEngine(engine)
    setError(null)
  }, [])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // Ignore
        }
      }
      cleanupMediaStream()
    }
  }, [cleanupMediaStream])

  return {
    isSupported,
    hasNativeSpeech,
    hasRecorder,
    isListening,
    isTranscribing,
    interimTranscript,
    finalTranscript,
    error,
    activeEngine,
    switchEngine,
    startListening,
    stopListening,
    toggleListening,
    clearError: () => setError(null),
    speak: (text: string, fallbackEn?: string) => speakText(text, language, fallbackEn),
    stopSpeaking,
  }
}
