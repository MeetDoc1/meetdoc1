import { useState, useRef, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BotIcon,
  SendIcon,
  ShieldCheckIcon,
  AlertCircleIcon,
  SearchIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  MicIcon,
  MicOffIcon,
  VolumeIcon,
  VolumeOffIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { useVoiceRecognition, speakText, stopSpeaking } from '../../hooks/useVoiceRecognition'
import { getApiBaseUrl } from '../../lib/apiConfig'
import { askMedicalTriageWithAi, resetTriageSessionWithAi } from '../../lib/aiClient'
import type { Doctor } from '../../types/doctor'

interface ChatMessage {
  id: string
  sender: 'ai' | 'user'
  text: string
  time: string
  isEmergency?: boolean
  recommendedSpecialty?: string
  recommendedSpecialist?: string
  specialistReason?: string
  knowledgeSource?: string
  matchingDoctors?: Doctor[]
  alternativeDoctors?: Doctor[]
  confidence?: string
  citation?: string
  disease?: string
  status?: string
}

// Maps specialist clinical designations to canonical MeetDoc doctor specialties
const SPECIALIST_MAPPINGS: Record<string, string[]> = {
  'cardiologist': ['cardiology'],
  'dermatologist': ['dermatology'],
  'urologist': ['urology', 'general medicine'],
  'neurologist': ['neurology'],
  'orthopedic specialist': ['orthopedics', 'general medicine'],
  'gynecologist': ['gynecology & obstetrics'],
  'obstetrician': ['gynecology & obstetrics'],
  'pediatrician': ['pediatrics'],
  'ophthalmologist': ['ophthalmology', 'general medicine'],
  'ent specialist': ['ent (otolaryngology)', 'general medicine'],
  'gastroenterologist': ['gastroenterology', 'general medicine'],
  'endocrinologist': ['endocrinology', 'general medicine'],
  'nephrologist': ['nephrology', 'general medicine'],
  'pulmonologist': ['pulmonology', 'general medicine'],
  'psychiatrist': ['psychiatry'],
  'clinical psychologist': ['psychiatry'],
  'educational psychologist': ['psychiatry'],
  'oncologist': ['oncology', 'general medicine'],
  'dentist': ['dentistry', 'general medicine'],
  'general physician': ['general medicine'],
  'internal medicine specialist': ['general medicine'],
  'internal medicine / general physician': ['general medicine'],
  'primary care physician': ['general medicine'],
  'infectious disease specialist': ['general medicine'],
  'urgent care physician': ['general medicine'],
  'emergency care physician': ['general medicine'],
  'general surgeon': ['general surgery', 'general medicine'],
  'emergency care surgeon': ['general surgery', 'general medicine'],
  'rheumatologist': ['rheumatology', 'general medicine'],
  'radiologist': ['radiology', 'general medicine'],
  'hematologist': ['general medicine'],
}

const findMatchingDoctors = (
  allDoctors: Doctor[],
  specialistTitle?: string,
  specialtyDepartment?: string
): { matching: Doctor[]; alternatives: Doctor[] } => {
  if (!specialistTitle && !specialtyDepartment) return { matching: [], alternatives: [] }

  const sLower = (specialistTitle || '').toLowerCase().trim()
  const deptLower = (specialtyDepartment || '').toLowerCase().trim()
  const mappedSpecialties = SPECIALIST_MAPPINGS[sLower] || []

  // 1. Direct search on registered doctor.specialty ONLY (never match bio / about text)
  const matching = allDoctors.filter((doc) => {
    if (doc.status === 'inactive') return false
    const docSpecLower = doc.specialty.toLowerCase()

    if (sLower && docSpecLower.includes(sLower)) return true
    if (mappedSpecialties.some((m) => docSpecLower.includes(m))) return true
    if (deptLower && docSpecLower === deptLower) return true
    return false
  })

  // 2. If no matching specialist is available, offer General Medicine physicians as an alternative
  let alternatives: Doctor[] = []
  if (matching.length === 0) {
    alternatives = allDoctors.filter((doc) => {
      if (doc.status === 'inactive') return false
      const docSpecLower = doc.specialty.toLowerCase()
      return docSpecLower.includes('general medicine')
    })
  }

  return { matching, alternatives }
}

const renderFormattedMessage = (rawText: string) => {
  const lines = rawText.split('\n')
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*.*?\*\*|\*.*?\*)/g)
    return (
      <div key={lineIdx} style={{ minHeight: line.trim() ? 'auto' : '0.4rem' }}>
        {parts.map((part, partIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={partIdx}>{part.slice(2, -2)}</strong>
          }
          if (part.startsWith('*') && part.endsWith('*')) {
            return (
              <span key={partIdx} style={{ fontWeight: 500 }}>
                {part.slice(1, -1)}
              </span>
            )
          }
          return part
        })}
      </div>
    )
  })
}

interface SuggestedPrompt {
  label: string
  symptoms: string[]
}

let nextMsgId = 100
const getNextMsgId = () => `msg-${++nextMsgId}`

const SUGGESTED_PROMPTS: SuggestedPrompt[] = [
  {
    label: 'I have severe burning chest pain after meals and acid reflux',
    symptoms: ['Chest Burning', 'Acid Reflux'],
  },
  {
    label: 'Sudden retrosternal chest pressure, shortness of breath, and sweating',
    symptoms: ['Chest Pressure', 'Sweating', 'Dyspnea'],
  },
  {
    label: 'Severe throbbing headache with light sensitivity and nausea for 2 days',
    symptoms: ['Throbbing Headache', 'Photophobia', 'Nausea'],
  },
  {
    label: 'Persistent itchy dry skin rash with red patches on my arm',
    symptoms: ['Skin Erythema', 'Pruritus', 'Dry Patches'],
  },
  {
    label: 'Child has high fever, runny nose, and barking seal-like cough',
    symptoms: ['Barking Cough', 'Pediatric Fever'],
  },
]

export const PatientAiAssistant = () => {
  const { language } = useLanguage()
  const { doctors } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()

  const [sessionId, setSessionId] = useState<string>(() => `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`)
  const [inputMessage, setInputMessage] = useState('')
  const [autoSpeak, setAutoSpeak] = useState(false)
  const consumedPromptRef = useRef<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg-init',
      sender: 'ai',
      text:
        language === 'bn'
          ? 'আসসালামু আলাইকুম! আমি কিউরাএআই (CuraAI), আপনার ক্লিনিক্যাল ট্রায়াজ সহকারী। আপনার কোনো শারীরিক বা মানসিক লক্ষণ থাকলে বিস্তারিত লিখুন। আমি আপনাকে প্রাথমিক তথ্য প্রদান করব এবং সঠিক বিশেষজ্ঞ চিকিৎসকের সাথে পরামর্শ করার সুপারিশ করব।'
          : 'Hello! I am CuraAI, your preliminary clinical triage assistant powered by our medical RAG knowledge base. Please describe your symptoms or discomfort, and I will evaluate them, verify clinical evidence, and recommend matching specialists.',
      time: '10:00 AM',
    },
  ])

  const [extractedSymptoms, setExtractedSymptoms] = useState<string[]>([])
  const [recommendedSpecialty, setRecommendedSpecialty] = useState<string | null>(null)
  const [recommendedSpecialist, setRecommendedSpecialist] = useState<string | null>(null)
  const [emergencyAlert, setEmergencyAlert] = useState<string | null>(null)
  const [isTyping, setIsTyping] = useState(false)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [showTriageDropdown, setShowTriageDropdown] = useState(false)
  const [showExamples, setShowExamples] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const triageDropdownRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, isTyping])

  useEffect(() => {
    if (!showTriageDropdown) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (triageDropdownRef.current && !triageDropdownRef.current.contains(event.target as Node)) {
        setShowTriageDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [showTriageDropdown])

  const handleResetSession = async () => {
    await resetTriageSessionWithAi(sessionId)

    const newSessionId = `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
    setSessionId(newSessionId)
    setExtractedSymptoms([])
    setRecommendedSpecialty(null)
    setRecommendedSpecialist(null)
    setEmergencyAlert(null)
    setBackendError(null)
    setShowTriageDropdown(false)
    setShowExamples(false)
    setMessages([
      {
        id: getNextMsgId(),
        sender: 'ai',
        text:
          language === 'bn'
            ? 'নতুন সেশন শুরু হয়েছে। আপনার নতুন কোনো শারীরিক লক্ষণ বা জিজ্ঞাসা থাকলে জানান।'
            : 'New triage session started. Please describe any symptoms or medical inquiries.',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ])
  }

  const sendQueryToBackend = async (userText: string) => {
    setIsTyping(true)
    setBackendError(null)

    const isFirst = messages.filter((m) => m.sender === 'user').length === 0

    try {
      const data = await askMedicalTriageWithAi({
        session_id: sessionId,
        message: userText,
        is_first_message: isFirst,
      })

      const isEmergency = Boolean(data.is_emergency)
      const isLowConfFollowup =
        data.status === 'FOLLOWUP_REQUIRED' &&
        (!data.confidence || data.confidence === 'LOW' || !data.recommended_specialist) &&
        !isEmergency
      const rawOverview = data.reply || data.final_answer || 'No response returned from medical engine.'
      const diseaseName = isLowConfFollowup ? undefined : data.disease || undefined
      const resolvedSpecialist = isLowConfFollowup ? undefined : data.recommended_specialist || undefined
      const resolvedSpecialty = isLowConfFollowup ? undefined : data.recommended_specialty || undefined
      const resolvedReason = isLowConfFollowup ? undefined : data.specialist_reason || undefined

      let finalText = rawOverview
      let matching: Doctor[] = []
      let alternatives: Doctor[] = []

      // When condition overview or out-of-KB specialist fallback is finalized, assemble doctor matches
      if ((data.status === 'FINAL' || data.status === 'FALLBACK') && !isEmergency) {
        const docResult = findMatchingDoctors(doctors, resolvedSpecialist, resolvedSpecialty)
        matching = docResult.matching
        alternatives = docResult.alternatives

        let formatted = ''
        if (diseaseName) {
          formatted += `**Possible condition: ${diseaseName}**\n\n`
        }
        formatted += `${rawOverview}\n\n`

        if (resolvedSpecialist) {
          formatted += `**Recommended specialist:** ${resolvedSpecialist}\n\n`
        }

        formatted += `**MeetDoc doctors:**\n`
        if (matching.length > 0) {
          matching.forEach((doc) => {
            const feeStr = `${doc.currency || '৳'}${doc.consultationFee}`
            formatted += `• ${doc.name} (${doc.degrees}) – ${doc.specialty} (Fee: ${feeStr})\n`
          })
        } else {
          const specName = resolvedSpecialist || 'specialist'
          const plural = specName.toLowerCase().endsWith('s') ? specName : `${specName}s`
          formatted += `No ${plural} are currently available on MeetDoc.\n`

          if (alternatives.length > 0) {
            formatted += `\n*Alternative consultation: You may consult a general physician for initial clinical evaluation:*\n`
            alternatives.forEach((doc) => {
              const feeStr = `${doc.currency || '৳'}${doc.consultationFee}`
              formatted += `• ${doc.name} (${doc.degrees}) – ${doc.specialty} (Fee: ${feeStr})\n`
            })
          }
        }
        finalText = formatted.trim()
      }

      const aiMsg: ChatMessage = {
        id: getNextMsgId(),
        sender: 'ai',
        text: finalText,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isEmergency: isEmergency,
        recommendedSpecialty: resolvedSpecialty,
        recommendedSpecialist: resolvedSpecialist,
        specialistReason: resolvedReason,
        knowledgeSource: data.knowledge_source || undefined,
        matchingDoctors: matching,
        alternativeDoctors: alternatives,
        confidence: data.confidence || undefined,
        citation: data.citation || undefined,
        disease: diseaseName,
        status: data.status,
      }

      setMessages((prev) => [...prev, aiMsg])
      if (autoSpeak && aiMsg.text) {
        speakText(aiMsg.text.replace(/\*/g, ''), language)
      }

      // Bind Symptom Summary chips exclusively to deduplicated backend present_symptoms
      if (Array.isArray(data.present_symptoms)) {
        const dedupedSymptoms = Array.from(
          new Set<string>(
            data.present_symptoms
              .map((s: unknown) => String(s || '').trim())
              .filter(Boolean)
          )
        )
        setExtractedSymptoms(dedupedSymptoms)
      }

      // Never prematurely lock a specialist card during LOW-confidence follow-up
      if (isLowConfFollowup) {
        setRecommendedSpecialist(null)
        setRecommendedSpecialty(null)
      } else {
        if (resolvedSpecialist) {
          setRecommendedSpecialist(resolvedSpecialist)
        }
        if (resolvedSpecialty) {
          setRecommendedSpecialty(resolvedSpecialty)
        }
      }

      if (data.is_emergency) {
        setEmergencyAlert(
          language === 'bn'
            ? 'জরুরি সতর্কবার্তা: আপনার উল্লেখিত লক্ষণসমূহ জরুরি চিকিৎসার নির্দেশক হতে পারে। অবিলম্বে ৯৯৯ নম্বরে কল করুন অথবা নিকটস্থ হাসপাতালের জরুরি বিভাগে যোগাযোগ করুন।'
            : 'CRITICAL WARNING: The reported symptoms may indicate an acute or emergency medical situation. Please call 999 or proceed to the nearest emergency department immediately.'
        )
      }

      // If medication question rejected
      if (data.status === 'REJECT') {
        // Keep existing alerts intact
      }
    } catch (err: unknown) {
      console.error('Cura AI API Error:', err)
      setBackendError(
        `Unable to reach Cura AI backend at ${getApiBaseUrl()}. Please ensure the service is available.`
      )

      const fallbackMsg: ChatMessage = {
        id: getNextMsgId(),
        sender: 'ai',
        text:
          language === 'bn'
            ? 'সার্ভারের সাথে সংযোগ স্থাপন করা যাচ্ছে না। অনুগ্রহ করে ব্যাকএন্ড সক্রিয় রয়েছে কিনা পরীক্ষা করুন।'
            : `Connection to Cura AI server failed. Please verify that the backend is reachable at ${getApiBaseUrl()}.`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isEmergency: false,
      }
      setMessages((prev) => [...prev, fallbackMsg])
    } finally {
      setIsTyping(false)
    }
  }

  const dictation = useVoiceRecognition({
    language,
    mode: 'dictation',
    preferredEngine: 'whisper',
    onTranscriptReady: (transcript) => {
      setInputMessage((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript))
    },
  })

  // Auto-consume ?prompt= handoff from global Voice Command Widget
  useEffect(() => {
    const promptParam = searchParams.get('prompt')?.trim()
    if (!promptParam || consumedPromptRef.current === promptParam || isTyping) return
    consumedPromptRef.current = promptParam

    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('prompt')
    setSearchParams(nextParams, { replace: true })

    const userMsg: ChatMessage = {
      id: getNextMsgId(),
      sender: 'user',
      text: promptParam,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
    setMessages((prev) => [...prev, userMsg])
    void sendQueryToBackend(promptParam)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const handleSelectPrompt = (prompt: SuggestedPrompt) => {
    if (isTyping) return

    const userMsg: ChatMessage = {
      id: getNextMsgId(),
      sender: 'user',
      text: prompt.label,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMessages((prev) => [...prev, userMsg])
    sendQueryToBackend(prompt.label)
  }

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputMessage.trim() || isTyping) return

    const userText = inputMessage.trim()
    const userMsg: ChatMessage = {
      id: getNextMsgId(),
      sender: 'user',
      text: userText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMessages((prev) => [...prev, userMsg])
    setInputMessage('')

    sendQueryToBackend(userText)
  }

  const resolvedTarget = recommendedSpecialist || recommendedSpecialty
  const hasUserMessages = messages.some((m) => m.sender === 'user')
  const examplesVisible = !hasUserMessages || showExamples

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Header */}
      <div className="portal-page-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 className="portal-page-title">
            {language === 'bn' ? 'কিউরাএআই স্বাস্থ্য সহকারী' : 'CuraAI Assistant'}
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? 'উপসর্গ অনুযায়ী উপযুক্ত বিশেষজ্ঞ নির্বাচন'
              : 'Clinical symptom triage to match the right specialist'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setAutoSpeak((prev) => {
                if (prev) stopSpeaking()
                return !prev
              })
            }}
            aria-label={autoSpeak ? 'Disable read aloud' : 'Enable read aloud'}
            title={
              autoSpeak
                ? language === 'bn'
                  ? 'স্বয়ংক্রিয় ভয়েস পড়া বন্ধ করুন'
                  : 'Auto-read AI replies: On'
                : language === 'bn'
                ? 'স্বয়ংক্রিয় ভয়েস পড়া চালু করুন'
                : 'Auto-read AI replies: Off'
            }
          >
            {autoSpeak ? <VolumeIcon size={14} /> : <VolumeOffIcon size={14} />}
            <span>
              {autoSpeak
                ? language === 'bn'
                  ? 'ভয়েস চালু'
                  : 'Voice: On'
                : language === 'bn'
                ? 'ভয়েস বন্ধ'
                : 'Voice: Off'}
            </span>
          </button>

          <span
            style={{
              fontSize: '0.76rem',
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-bg-card)',
              border: '1px solid var(--color-border)',
              padding: '5px 10px',
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <ShieldCheckIcon size={14} />
            <span>{language === 'bn' ? 'জরুরি অবস্থায় ৯৯৯ কল করুন' : 'Emergencies: call 999'}</span>
          </span>
        </div>
      </div>

      {/* Backend Connection Warning if triggered */}
      {backendError && (
        <div
          style={{
            backgroundColor: 'var(--color-bg-card)',
            border: '1px solid #f59e0b',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#92400e',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircleIcon size={16} />
            <span>{backendError}</span>
          </span>
          <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--color-text-muted)' }}>
            Service connection issue
          </span>
        </div>
      )}

      {/* Emergency Alert Banner if triggered */}
      {emergencyAlert && (
        <div
          style={{
            backgroundColor: '#fee2e2',
            border: '1px solid #fca5a5',
            borderRadius: '10px',
            padding: '12px 16px',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <AlertCircleIcon size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong style={{ fontSize: '0.9rem' }}>
              {language === 'bn' ? 'জরুরি চিকিৎসা সতর্কতা' : 'Emergency triage warning'}
            </strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', lineHeight: 1.5 }}>{emergencyAlert}</p>
          </div>
        </div>
      )}

      {/* Full-Height Chat Workspace */}
      <div className="dashboard-card ai-chat-card" style={{ marginBottom: 0 }}>
        {/* Quiet Chat Header with Triage Symptoms Dropdown */}
        <div className="ai-chat-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div className="ai-brand-mark">
              <BotIcon size={16} />
            </div>
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-title)', display: 'block', lineHeight: 1.2 }}>
                CuraAI
              </strong>
              <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn' ? 'ক্লিনিক্যাল ট্রায়াজ' : 'Clinical triage'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Collapsible Triage Summary & Symptoms Dropdown */}
            <div className="ai-triage-dropdown-wrap" ref={triageDropdownRef}>
              <button
                type="button"
                className={`btn btn-secondary btn-sm ai-dropdown-trigger ${showTriageDropdown ? 'is-open' : ''}`}
                aria-expanded={showTriageDropdown}
                onClick={() => setShowTriageDropdown((prev) => !prev)}
              >
                <span>
                  {language === 'bn'
                    ? `লক্ষণ (${extractedSymptoms.length})`
                    : `Symptoms (${extractedSymptoms.length})`}
                </span>
                {resolvedTarget && (
                  <span className="ai-dropdown-spec-tag">· {resolvedTarget}</span>
                )}
                <ChevronDownIcon
                  size={14}
                  style={{
                    transform: showTriageDropdown ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.16s ease',
                    flexShrink: 0,
                  }}
                />
              </button>

              {showTriageDropdown && (
                <div className="ai-triage-dropdown-menu" role="region" aria-label="Symptom Summary">
                  <div className="ai-triage-dropdown-head">
                    <strong>{language === 'bn' ? 'লক্ষণ সারাংশ' : 'Symptom Summary'}</strong>
                    <span>
                      {extractedSymptoms.length}{' '}
                      {language === 'bn' ? 'টি উপসর্গ' : 'logged'}
                    </span>
                  </div>

                  <div className="ai-triage-dropdown-body">
                    {extractedSymptoms.length > 0 ? (
                      <div className="ai-symptom-pills">
                        {extractedSymptoms.map((s, idx) => (
                          <span key={idx} className="ai-symptom-pill">
                            ✓ {s}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0 }}>
                        {language === 'bn' ? 'এখনো কোনো লক্ষণ নেই।' : 'No symptoms logged yet.'}
                      </p>
                    )}

                    {resolvedTarget && (
                      <div className="ai-dropdown-specialist-box">
                        <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                          {language === 'bn' ? 'প্রস্তাবিত বিশেষজ্ঞ' : 'Recommended specialist'}
                        </span>
                        <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--color-primary)', marginTop: '2px' }}>
                          {resolvedTarget}
                        </div>
                        <Link
                          to={`/patient/find-doctors?specialty=${encodeURIComponent(resolvedTarget)}`}
                          className="btn btn-primary btn-sm w-full"
                          style={{ marginTop: '8px' }}
                        >
                          <SearchIcon size={14} />
                          <span>
                            {language === 'bn'
                              ? `${resolvedTarget} খুঁজুন`
                              : `Find ${resolvedTarget}`}
                          </span>
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {resolvedTarget && (
              <Link
                to={`/patient/find-doctors?specialty=${encodeURIComponent(resolvedTarget)}`}
                className="btn btn-primary btn-sm"
              >
                <SearchIcon size={13} />
                <span>{language === 'bn' ? 'ডাক্তার খুঁজুন' : 'Find doctors'}</span>
              </Link>
            )}

            <button
              type="button"
              onClick={handleResetSession}
              className="btn btn-secondary btn-sm"
              title="Start a new triage session"
            >
              {language === 'bn' ? 'নতুন সেশন' : 'Reset'}
            </button>

            <Link to="/patient/find-doctors" className="btn btn-secondary btn-sm">
              <span>{language === 'bn' ? 'ডাক্তার তালিকা' : 'Directory'}</span>
              <ArrowRightIcon size={12} />
            </Link>
          </div>
        </div>

        {/* Chat Messages Scrollable Area — occupies majority of vertical height */}
        <div className="ai-messages-scroll">
          {messages.map((m) => {
            const isAi = m.sender === 'ai'
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  justifyContent: isAi ? 'flex-start' : 'flex-end',
                }}
              >
                <div
                  style={{
                    maxWidth: 'min(760px, 88%)',
                    padding: '12px 16px',
                    borderRadius: isAi ? '12px 12px 12px 4px' : '12px 12px 4px 12px',
                    backgroundColor: isAi
                      ? m.isEmergency
                        ? '#fee2e2'
                        : 'var(--color-bg-card-alt)'
                      : 'var(--color-primary)',
                    color: isAi
                      ? m.isEmergency
                        ? '#991b1b'
                        : 'var(--color-text-title)'
                      : '#ffffff',
                    border:
                      isAi && m.isEmergency
                        ? '1px solid #fca5a5'
                        : isAi
                        ? '1px solid var(--color-border)'
                        : 'none',
                    fontSize: '0.88rem',
                    lineHeight: 1.5,
                  }}
                >
                  {isAi && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '6px',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: m.isEmergency ? '#b91c1c' : 'var(--color-primary)',
                        }}
                      >
                        <BotIcon size={13} />
                        <span>CuraAI</span>
                      </span>

                      {m.confidence && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            color: 'var(--color-text-muted)',
                            fontWeight: 500,
                          }}
                        >
                          Confidence: {m.confidence}
                          {m.status === 'FOLLOWUP_REQUIRED' ? ' · Follow-up' : ''}
                        </span>
                      )}
                    </div>
                  )}

                  <div style={{ lineHeight: 1.55 }}>{renderFormattedMessage(m.text)}</div>

                  {isAi && m.specialistReason && !m.isEmergency && (
                    <div style={{ marginTop: '8px', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                      <strong style={{ color: 'var(--color-text-body)', fontWeight: 600 }}>
                        {language === 'bn' ? 'ডাক্তার নির্বাচনের কারণ:' : 'Why this specialist:'}
                      </strong>{' '}
                      {m.specialistReason}
                    </div>
                  )}

                  {/* Button navigating to Find Doctors page with recommended specialist filter */}
                  {isAi && (m.recommendedSpecialist || m.recommendedSpecialty) && !m.isEmergency && (
                    <div style={{ marginTop: '12px' }}>
                      <Link
                        to={`/patient/find-doctors?specialty=${encodeURIComponent(
                          m.recommendedSpecialist || m.recommendedSpecialty || ''
                        )}`}
                        className="btn btn-primary btn-sm"
                      >
                        <SearchIcon size={14} />
                        <span>
                          {language === 'bn'
                            ? `${m.recommendedSpecialist || m.recommendedSpecialty} খুঁজুন`
                            : `Find ${m.recommendedSpecialist || m.recommendedSpecialty} on MeetDoc`}
                        </span>
                        <ArrowRightIcon size={12} />
                      </Link>
                    </div>
                  )}

                  {/* Source Citation if available */}
                  {isAi && m.citation && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '6px 10px',
                        backgroundColor: 'var(--color-bg-card)',
                        borderRadius: '6px',
                        borderLeft: '2px solid var(--color-primary)',
                        fontSize: '0.74rem',
                        color: 'var(--color-text-muted)',
                      }}
                    >
                      <strong style={{ fontWeight: 600 }}>
                        {m.knowledgeSource ? `Source (${m.knowledgeSource}):` : 'Source:'}
                      </strong>{' '}
                      {(() => {
                        const urlMatch = m.citation.match(/https?:\/\/[^\s)]+/i)
                        if (!urlMatch) return m.citation
                        const url = urlMatch[0]
                        const label = m.citation.replace(`(${url})`, '').trim() || url
                        return (
                          <>
                            {label}{' '}
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: 'var(--color-primary)',
                                textDecoration: 'underline',
                                overflowWrap: 'anywhere',
                                wordBreak: 'break-word',
                              }}
                            >
                              {url}
                            </a>
                          </>
                        )
                      })()}
                    </div>
                  )}

                  <div
                    style={{
                      fontSize: '0.7rem',
                      marginTop: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: isAi ? 'space-between' : 'flex-end',
                      gap: '8px',
                      opacity: 0.78,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {isAi && (
                      <button
                        type="button"
                        onClick={() => speakText(m.text.replace(/\*/g, ''), language)}
                        aria-label={language === 'bn' ? 'উত্তর শুনুন' : 'Read reply aloud'}
                        title={language === 'bn' ? 'উত্তর শুনুন' : 'Read reply aloud'}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'inherit',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 0',
                          fontSize: '0.72rem',
                          fontWeight: 500,
                        }}
                      >
                        <VolumeIcon size={12} />
                        <span>{language === 'bn' ? 'শুনুন' : 'Listen'}</span>
                      </button>
                    )}
                    <span>{m.time}</span>
                  </div>
                </div>
              </div>
            )
          })}

          {isTyping && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)', fontSize: '0.82rem', padding: '4px 0' }}>
              <span className="inline-dot" />
              <span>{language === 'bn' ? 'উপসর্গ বিশ্লেষণ করা হচ্ছে' : 'Checking clinical notes'}</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Collapsible Example Symptom Prompts (auto-collapsed once conversation begins) */}
        {examplesVisible && (
          <div className="ai-prompts-row">
            {SUGGESTED_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="ai-prompt-chip"
                disabled={isTyping}
                onClick={() => handleSelectPrompt(p)}
                style={{ opacity: isTyping ? 0.6 : 1 }}
              >
                {p.label.length > 36 ? `${p.label.slice(0, 36)}...` : p.label}
              </button>
            ))}
          </div>
        )}

        {/* Composer Form */}
        <form
          onSubmit={handleSendMessage}
          style={{
            padding: '12px 16px',
            borderTop: '1px solid var(--color-border)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: 'var(--color-bg-card)',
          }}
        >
          {hasUserMessages && (
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${showExamples ? 'is-open' : ''}`}
              onClick={() => setShowExamples((prev) => !prev)}
              aria-expanded={showExamples}
              title={language === 'bn' ? 'নমুনা লক্ষণ দেখুন' : 'Toggle example prompts'}
              style={{ flexShrink: 0 }}
            >
              <span>{language === 'bn' ? 'নমুনা' : 'Examples'}</span>
              <ChevronDownIcon
                size={13}
                style={{
                  transform: showExamples ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.16s ease',
                }}
              />
            </button>
          )}

          <input
            type="text"
            className="form-input"
            placeholder={
              dictation.isListening
                ? language === 'bn'
                  ? 'শুনছি... কথা বলুন'
                  : 'Listening... speak your symptoms'
                : dictation.isTranscribing
                ? language === 'bn'
                  ? 'ভয়েস লেখা হচ্ছে...'
                  : 'Transcribing speech'
                : language === 'bn'
                ? 'আপনার উপসর্গ লিখুন'
                : 'Describe how you feel'
            }
            value={dictation.interimTranscript ? `${inputMessage}${inputMessage ? ' ' : ''}${dictation.interimTranscript}` : inputMessage}
            disabled={isTyping || dictation.isTranscribing}
            onChange={(e) => setInputMessage(e.target.value)}
            style={{ flex: 1, fontSize: '0.88rem', minWidth: 0 }}
          />
          {dictation.isSupported && (
            <button
              type="button"
              className={`btn btn-sm ${dictation.isListening ? 'btn-danger' : 'btn-secondary'}`}
              disabled={isTyping || dictation.isTranscribing}
              onClick={dictation.toggleListening}
              aria-label={dictation.isListening ? 'Stop symptom dictation' : 'Dictate symptoms with microphone'}
              title={
                dictation.isListening
                  ? language === 'bn'
                    ? 'রেকর্ডিং বন্ধ করুন'
                    : 'Stop recording'
                  : language === 'bn'
                  ? 'ভয়েসে উপসর্গ বলুন'
                  : 'Speak symptoms'
              }
              style={{ padding: '6px 10px', flexShrink: 0 }}
            >
              {dictation.isListening ? <MicOffIcon size={15} /> : <MicIcon size={15} />}
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={!inputMessage.trim() || isTyping}
            style={{ flexShrink: 0 }}
          >
            <SendIcon size={15} />
            <span>{language === 'bn' ? 'পাঠান' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  )
}
