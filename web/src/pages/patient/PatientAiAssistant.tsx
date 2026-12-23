import { useState, useRef, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  BotIcon,
  SendIcon,
  ShieldCheckIcon,
  AlertCircleIcon,
  SearchIcon,
  SparklesIcon,
  ArrowRightIcon,
  UserIcon,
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
            return <em key={partIdx}>{part.slice(1, -1)}</em>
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

  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, isTyping])

  const handleResetSession = async () => {
    await resetTriageSessionWithAi(sessionId)

    const newSessionId = `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
    setSessionId(newSessionId)
    setExtractedSymptoms([])
    setRecommendedSpecialty(null)
    setRecommendedSpecialist(null)
    setEmergencyAlert(null)
    setBackendError(null)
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

  return (
    <div>
      {/* Header */}
      <div className="portal-page-header">
        <h2 className="portal-page-title">
          {language === 'bn' ? 'কিউরাএআই স্বাস্থ্য সহকারী' : 'CuraAI Assistant'}
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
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
                  : 'Auto-read AI replies: ON'
                : language === 'bn'
                ? 'স্বয়ংক্রিয় ভয়েস পড়া চালু করুন'
                : 'Auto-read AI replies: OFF'
            }
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.76rem' }}
          >
            {autoSpeak ? <VolumeIcon size={15} /> : <VolumeOffIcon size={15} />}
            <span>{autoSpeak ? (language === 'bn' ? 'ভয়েস চালু' : 'Voice ON') : (language === 'bn' ? 'ভয়েস বন্ধ' : 'Voice OFF')}</span>
          </button>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: '#9a3412',
              backgroundColor: '#fff7ed',
              border: '1px solid #fed7aa',
              padding: '4px 10px',
              borderRadius: '9999px',
            }}
          >
            {language === 'bn' ? 'জরুরি অবস্থায় ৯৯৯ কল করুন' : 'Emergencies: Call 999'}
          </span>
        </div>
      </div>

      {/* Backend Connection Warning if triggered */}
      {backendError && (
        <div
          style={{
            backgroundColor: '#fef3c7',
            border: '1px solid #f59e0b',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1rem',
            color: '#92400e',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>⚠️ {backendError}</span>
          <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>CORS / Localhost:8000</span>
        </div>
      )}

      {/* Emergency Alert Banner if triggered */}
      {emergencyAlert && (
        <div
          style={{
            backgroundColor: '#fee2e2',
            border: '2px solid #ef4444',
            borderRadius: '10px',
            padding: '1rem 1.25rem',
            marginBottom: '1.25rem',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            animation: 'fadeIn 0.3s ease',
          }}
        >
          <AlertCircleIcon size={24} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong style={{ fontSize: '0.95rem' }}>
              {language === 'bn' ? 'জরুরি চিকিৎসা রেড-ফ্ল্যাগ চিহ্নিত হয়েছে!' : 'Emergency Red-Flag Warning!'}
            </strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', lineHeight: 1.5 }}>
              {emergencyAlert}
            </p>
          </div>
        </div>
      )}

      {/* Main Two-Column Layout */}
      <div className="dash-split-sidebar-grid">
        {/* Left Column: Conversational Chat UI */}
        <div className="dashboard-card ai-chat-card" style={{ marginBottom: 0 }}>
          {/* Chat Header */}
          <div
            style={{
              padding: '10px 14px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              backgroundColor: 'var(--color-bg-card-alt)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <div
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  background: 'var(--gradient-brand)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  flexShrink: 0,
                }}
              >
                <BotIcon size={16} />
              </div>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: '0.88rem', color: 'var(--color-text-title)', display: 'block', lineHeight: 1.2 }}>
                  CuraAI
                </strong>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-secondary)' }}>● RAG Active</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleResetSession}
                className="btn btn-secondary btn-sm"
                title="Start a new triage session"
              >
                {language === 'bn' ? 'নতুন' : 'Reset'}
              </button>

              <Link to="/patient/find-doctors" className="btn btn-secondary btn-sm">
                <span>{language === 'bn' ? 'ডাক্তার' : 'Directory'}</span>
                <ArrowRightIcon size={12} />
              </Link>
            </div>
          </div>

          {/* Chat Messages Scrollable Area */}
          <div
            style={{
              flex: 1,
              padding: '1.25rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              backgroundColor: 'var(--color-bg-card)',
            }}
          >
            {messages.map((m) => {
              const isAi = m.sender === 'ai'
              return (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    justifyContent: isAi ? 'flex-start' : 'flex-end',
                    gap: '8px',
                  }}
                >
                  {isAi && (
                    <div
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--color-primary)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        fontSize: '0.75rem',
                      }}
                    >
                      AI
                    </div>
                  )}

                  <div
                    style={{
                      maxWidth: '78%',
                      padding: '10px 14px',
                      borderRadius: isAi ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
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
                      border: isAi && m.isEmergency ? '1px solid #fca5a5' : '1px solid var(--color-border)',
                      fontSize: '0.88rem',
                      lineHeight: 1.5,
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    {/* Status/Confidence Pill if available */}
                    {isAi && m.confidence && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            backgroundColor:
                              m.confidence === 'HIGH' ? '#dcfce7' : m.confidence === 'MEDIUM' ? '#fef3c7' : '#f1f5f9',
                            color:
                              m.confidence === 'HIGH' ? '#166534' : m.confidence === 'MEDIUM' ? '#92400e' : '#475569',
                            fontWeight: 600,
                          }}
                        >
                          Confidence: {m.confidence}
                        </span>
                        {m.status === 'FOLLOWUP_REQUIRED' && (
                          <span
                            style={{
                              fontSize: '0.68rem',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              backgroundColor: '#e0e7ff',
                              color: '#3730a3',
                              fontWeight: 600,
                            }}
                          >
                            Follow-up required
                          </span>
                        )}
                      </div>
                    )}

                    <div style={{ lineHeight: 1.55 }}>{renderFormattedMessage(m.text)}</div>

                    {isAi && m.specialistReason && !m.isEmergency && (
                      <div style={{ marginTop: '8px', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                        <strong>{language === 'bn' ? 'ডাক্তার নির্বাচনের কারণ:' : 'Why this specialist:'}</strong>{' '}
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
                          className="btn btn-primary"
                          style={{
                            fontSize: '0.82rem',
                            padding: '7px 14px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            textDecoration: 'none',
                            borderRadius: '6px',
                          }}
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
                          marginTop: '8px',
                          padding: '6px 8px',
                          backgroundColor: 'rgba(0,0,0,0.03)',
                          borderRadius: '4px',
                          borderLeft: '3px solid var(--color-secondary)',
                          fontSize: '0.72rem',
                          color: 'var(--color-text-muted)',
                        }}
                      >
                        <strong>{m.knowledgeSource ? `Source (${m.knowledgeSource}):` : 'Source:'}</strong>{' '}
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
                                style={{ color: 'var(--color-primary)', textDecoration: 'underline', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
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
                        fontSize: '0.68rem',
                        marginTop: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: isAi ? 'space-between' : 'flex-end',
                        gap: '8px',
                        opacity: 0.78,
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
                            padding: '2px 4px',
                            fontSize: '0.7rem',
                          }}
                        >
                          <VolumeIcon size={12} />
                          <span>{language === 'bn' ? 'শুনুন' : 'Listen'}</span>
                        </button>
                      )}
                      <span>{m.time}</span>
                    </div>
                  </div>

                  {!isAi && (
                    <div
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--color-secondary)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <UserIcon size={14} />
                    </div>
                  )}
                </div>
              )
            })}

            {isTyping && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)', fontSize: '0.8rem', padding: '4px 8px' }}>
                <span className="inline-dot" />
                <span>CuraAI is analyzing clinical evidence and knowledge base...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Suggested Symptom Prompts */}
          <div className="ai-prompts-row">
            {SUGGESTED_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="ai-prompt-chip"
                disabled={isTyping}
                onClick={() => handleSelectPrompt(p)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  opacity: isTyping ? 0.6 : 1,
                }}
              >
                <SparklesIcon size={11} className="text-teal" />
                <span>{p.label.length > 32 ? p.label.slice(0, 32) + '...' : p.label}</span>
              </button>
            ))}
          </div>

          {/* Text Input Row */}
          <form
            onSubmit={handleSendMessage}
            style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--color-border)',
              display: 'flex',
              gap: '8px',
              backgroundColor: 'var(--color-bg-card)',
            }}
          >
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
                    : 'Transcribing with Whisper...'
                  : language === 'bn'
                  ? 'আপনার লক্ষণ লিখুন বা মাইকে বলুন...'
                  : 'Describe how you feel or tap Mic to speak...'
              }
              value={dictation.interimTranscript ? `${inputMessage}${inputMessage ? ' ' : ''}${dictation.interimTranscript}` : inputMessage}
              disabled={isTyping || dictation.isTranscribing}
              onChange={(e) => setInputMessage(e.target.value)}
              style={{ flex: 1, fontSize: '0.86rem', minWidth: 0 }}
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
                    : 'Speak symptoms (Whisper / Voice)'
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
            >
              <SendIcon size={15} />
              <span>{isTyping ? '...' : 'Send'}</span>
            </button>
          </form>
        </div>

        {/* Right Column: Symptom Summary & Recommended Specialist Panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Triage Summary Card */}
          <div className="dashboard-card" style={{ marginBottom: 0 }}>
            <h3 className="dashboard-card-title" style={{ fontSize: '0.96rem', marginBottom: '0.65rem' }}>
              {language === 'bn' ? 'লক্ষণ সারাংশ' : 'Symptom Summary'}
            </h3>

            {extractedSymptoms.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '0.85rem' }}>
                {extractedSymptoms.map((s, idx) => (
                  <span
                    key={idx}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--color-sky-light)',
                      color: 'var(--color-primary)',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      border: '1px solid var(--color-primary-border)',
                    }}
                  >
                    ✓ {s}
                  </span>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                {language === 'bn' ? 'এখনো কোনো লক্ষণ নেই।' : 'No symptoms logged yet.'}
              </p>
            )}

            {/* Recommended Specialist Box (shown only once triage clears LOW follow-up uncertainty) */}
            {(recommendedSpecialist || recommendedSpecialty) && (
              <div
                style={{
                  marginTop: '0.75rem',
                  padding: '10px 12px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  borderRadius: '10px',
                  border: '1px solid var(--color-border)',
                }}
              >
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                  {language === 'bn' ? 'প্রস্তাবিত বিশেষজ্ঞ' : 'Recommended Specialist'}
                </span>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--color-primary)', marginTop: '2px' }}>
                  {recommendedSpecialist || recommendedSpecialty}
                </div>

                <Link
                  to={`/patient/find-doctors?specialty=${encodeURIComponent(
                    recommendedSpecialist || recommendedSpecialty || 'General Medicine'
                  )}`}
                  className="btn btn-primary btn-sm w-full"
                  style={{ marginTop: '8px' }}
                >
                  <SearchIcon size={14} />
                  <span>
                    {language === 'bn'
                      ? `${recommendedSpecialist || 'ডাক্তার'} খুঁজুন`
                      : `Find ${recommendedSpecialist || 'Doctors'}`}
                  </span>
                </Link>
              </div>
            )}
          </div>

          {/* Emergency Safety Guidance Card */}
          <div
            className="dashboard-card"
            style={{
              backgroundColor: '#fff7ed',
              borderColor: '#fed7aa',
              padding: '0.9rem 1rem',
              marginBottom: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#c2410c', fontWeight: 700, fontSize: '0.82rem', marginBottom: '3px' }}>
              <ShieldCheckIcon size={16} />
              <span>{language === 'bn' ? 'জরুরি সতর্কতা' : 'Emergency Care'}</span>
            </div>
            <p style={{ fontSize: '0.76rem', color: '#9a3412', lineHeight: 1.45, margin: 0 }}>
              Crushing chest pain, stroke signs, or severe bleeding? Call <strong>999</strong> immediately.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
