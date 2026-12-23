import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  BotIcon,
  SendIcon,
  ShieldCheckIcon,
  AlertCircleIcon,
  SearchIcon,
  SparklesIcon,
  ArrowRightIcon,
  UserIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import type { Doctor } from '../../types/doctor'

interface ChatMessage {
  id: string
  sender: 'ai' | 'user'
  text: string
  time: string
  isEmergency?: boolean
  recommendedSpecialty?: string
  recommendedSpecialist?: string
  matchingDoctors?: Doctor[]
  alternativeDoctors?: Doctor[]
  confidence?: string
  citation?: string
  disease?: string
  status?: string
}

// Maps specialist clinical designations to registered MeetDoc doctor specialties
const SPECIALIST_MAPPINGS: Record<string, string[]> = {
  'cardiologist': ['cardiology & heart health'],
  'dermatologist': ['dermatology & skin care'],
  'neurologist': ['neurology'],
  'psychiatrist': ['mental health & therapy'],
  'clinical psychologist': ['mental health & therapy'],
  'educational psychologist': ['mental health & therapy'],
  'pediatrician': ['pediatrics (child health)'],
  'gynecologist': ['women’s health & ob-gyn', "women's health & ob-gyn"],
  'obstetrician': ['women’s health & ob-gyn', "women's health & ob-gyn"],
  'infectious disease specialist': ['urgent care & infections'],
  'urgent care physician': ['urgent care & infections'],
  'emergency care physician': ['urgent care & infections'],
  'emergency care surgeon': ['urgent care & infections'],
  'general physician': ['family medicine & primary care'],
  'primary care physician': ['family medicine & primary care'],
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

  // 2. If no matching specialist is available, offer general physicians as an accurately labeled alternative
  let alternatives: Doctor[] = []
  if (matching.length === 0) {
    alternatives = allDoctors.filter((doc) => {
      if (doc.status === 'inactive') return false
      const docSpecLower = doc.specialty.toLowerCase()
      return docSpecLower.includes('family medicine') || docSpecLower.includes('primary care')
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

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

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

  const [sessionId, setSessionId] = useState<string>(() => `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`)
  const [inputMessage, setInputMessage] = useState('')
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
    try {
      await fetch(`${API_BASE_URL}/reset-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      }).catch(() => null)
    } catch {
      // Ignore network errors on reset
    }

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
      const response = await fetch(`${API_BASE_URL}/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          session_id: sessionId,
          message: userText,
          is_first_message: isFirst,
        }),
      })

      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}`)
      }

      const data = await response.json()

      const isEmergency = Boolean(data.is_emergency)
      const rawOverview = data.reply || data.final_answer || 'No response returned from medical engine.'
      const diseaseName = data.disease
      const recommendedSpecialist = data.recommended_specialist
      const recommendedSpecialty = data.recommended_specialty

      let finalText = rawOverview
      let matching: Doctor[] = []
      let alternatives: Doctor[] = []

      // When condition overview is finalized, assemble the response layout
      if (data.status === 'FINAL' && !isEmergency) {
        const docResult = findMatchingDoctors(doctors, recommendedSpecialist, recommendedSpecialty)
        matching = docResult.matching
        alternatives = docResult.alternatives

        let formatted = ''
        if (diseaseName) {
          formatted += `**Possible condition: ${diseaseName}**\n\n`
        }
        formatted += `${rawOverview}\n\n`

        if (recommendedSpecialist) {
          formatted += `**Recommended specialist:** ${recommendedSpecialist}\n\n`
        }

        formatted += `**MeetDoc doctors:**\n`
        if (matching.length > 0) {
          matching.forEach((doc) => {
            const feeStr = `${doc.currency || '৳'}${doc.consultationFee}`
            formatted += `• ${doc.name} (${doc.degrees}) – ${doc.specialty} (Fee: ${feeStr})\n`
          })
        } else {
          const specName = recommendedSpecialist || 'specialist'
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
        recommendedSpecialty: recommendedSpecialty,
        recommendedSpecialist: recommendedSpecialist,
        matchingDoctors: matching,
        alternativeDoctors: alternatives,
        confidence: data.confidence,
        citation: data.citation,
        disease: diseaseName,
        status: data.status,
      }

      setMessages((prev) => [...prev, aiMsg])

      if (data.recommended_specialist) {
        setRecommendedSpecialist(data.recommended_specialist)
      }

      if (data.recommended_specialty) {
        setRecommendedSpecialty(data.recommended_specialty)
      }

      if (data.disease && !extractedSymptoms.includes(data.disease)) {
        setExtractedSymptoms((prev) => Array.from(new Set([...prev, data.disease])))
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
        'Unable to reach Cura AI backend at http://localhost:8000. Please ensure the Python server is running.'
      )

      const fallbackMsg: ChatMessage = {
        id: getNextMsgId(),
        sender: 'ai',
        text:
          language === 'bn'
            ? 'সার্ভারের সাথে সংযোগ স্থাপন করা যাচ্ছে না। অনুগ্রহ করে ব্যাকএন্ড সক্রিয় রয়েছে কিনা পরীক্ষা করুন।'
            : 'Connection to Cura AI server failed. Please verify that the backend is running at http://localhost:8000.',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isEmergency: false,
      }
      setMessages((prev) => [...prev, fallbackMsg])
    } finally {
      setIsTyping(false)
    }
  }

  const handleSelectPrompt = (prompt: SuggestedPrompt) => {
    if (isTyping) return

    const userMsg: ChatMessage = {
      id: getNextMsgId(),
      sender: 'user',
      text: prompt.label,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMessages((prev) => [...prev, userMsg])
    setExtractedSymptoms((prev) => Array.from(new Set([...prev, ...prompt.symptoms])))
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

    // Add snippet to symptoms display
    const snippet = userText.length > 30 ? userText.slice(0, 30) + '...' : userText
    setExtractedSymptoms((prev) => Array.from(new Set([...prev, snippet])))

    sendQueryToBackend(userText)
  }

  return (
    <div>
      {/* Header & Disclaimer */}
      <div style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span className="role-badge-pill role-badge-doctor">CuraAI Integrated RAG</span>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Clinical Retrieval-Augmented Generation
          </span>
        </div>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: '4px 0', color: 'var(--color-text-title)' }}>
          {language === 'bn' ? 'কিউরাএআই স্বাস্থ্য ট্রায়াজ সহকারী' : 'CuraAI Medical Triage Assistant'}
        </h2>
        <div
          style={{
            padding: '8px 12px',
            backgroundColor: 'var(--color-bg-card-alt)',
            borderLeft: '4px solid var(--color-primary)',
            borderRadius: '6px',
            fontSize: '0.8rem',
            color: 'var(--color-text-body)',
            marginTop: '8px',
          }}
        >
          <strong>{language === 'bn' ? 'চিকিৎসা দাবিত্যাগ (Disclaimer):' : 'Clinical Disclaimer:'}</strong>{' '}
          {language === 'bn'
            ? 'কিউরাএআই একটি কৃত্রিম বুদ্ধিমত্তা চালিত প্রাথমিক তথ্য নির্দেশক টুল, এটি কোনো চূড়ান্ত চিকিৎসা ডায়াগনোসিস নয়। জীবনঘাতী সংকটে অবিলম্বে নিকটস্থ জরুরি বিভাগে যোগাযোগ করুন।'
            : 'CuraAI is an informational triage and routing tool, not a definitive diagnosis or physician substitute. In case of life-threatening symptoms, immediately call 999 or proceed to an emergency department.'}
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
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 340px',
          gap: '1.5rem',
          alignItems: 'start',
        }}
      >
        {/* Left Column: Conversational Chat UI */}
        <div className="dashboard-card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '620px' }}>
          {/* Chat Header */}
          <div
            style={{
              padding: '12px 18px',
              borderBottom: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: 'var(--color-bg-card-alt)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '50%',
                  background: 'var(--gradient-brand)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                }}
              >
                <BotIcon size={18} />
              </div>
              <div>
                <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-title)' }}>CuraAI Clinical Agent</strong>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-secondary)' }}>● Connected to RAG Engine</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={handleResetSession}
                className="btn btn-secondary"
                style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                title="Start a new triage session"
              >
                {language === 'bn' ? 'নতুন সেশন' : 'Reset Session'}
              </button>

              {/* Direct Directory Bypass Button */}
              <Link
                to="/patient/find-doctors"
                className="btn btn-secondary"
                style={{ fontSize: '0.78rem', padding: '5px 10px' }}
              >
                <span>{language === 'bn' ? 'সরাসরি ডাক্তার খুঁজুন' : 'Directory'}</span>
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
                        <strong>Source:</strong> {m.citation}
                      </div>
                    )}

                    <div
                      style={{
                        fontSize: '0.68rem',
                        marginTop: '4px',
                        textAlign: 'right',
                        opacity: 0.7,
                      }}
                    >
                      {m.time}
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
          <div
            style={{
              padding: '8px 12px',
              borderTop: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-bg-card-alt)',
              display: 'flex',
              gap: '6px',
              overflowX: 'auto',
            }}
          >
            {SUGGESTED_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={isTyping}
                onClick={() => handleSelectPrompt(p)}
                style={{
                  padding: '5px 10px',
                  borderRadius: '9999px',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-bg-card)',
                  color: 'var(--color-text-body)',
                  fontSize: '0.75rem',
                  whiteSpace: 'nowrap',
                  cursor: isTyping ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  opacity: isTyping ? 0.6 : 1,
                }}
              >
                <SparklesIcon size={12} className="text-teal" />
                <span>{p.label.length > 36 ? p.label.slice(0, 36) + '...' : p.label}</span>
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
                language === 'bn'
                  ? 'আপনার কোনো লক্ষণ বা কষ্ট বিস্তারিত লিখুন...'
                  : 'Describe how you feel (e.g., burning chest pain after meals)...'
              }
              value={inputMessage}
              disabled={isTyping}
              onChange={(e) => setInputMessage(e.target.value)}
              style={{ flex: 1, fontSize: '0.88rem' }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!inputMessage.trim() || isTyping}
              style={{ padding: '8px 14px' }}
            >
              <SendIcon size={16} />
              <span>{isTyping ? '...' : 'Send'}</span>
            </button>
          </form>
        </div>

        {/* Right Column: Symptom Summary & Recommended Specialist Panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Triage Summary Card */}
          <div className="dashboard-card">
            <h3 className="dashboard-card-title" style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
              {language === 'bn' ? 'লক্ষণ সারাংশ প্যানেল' : 'Symptom Summary Panel'}
            </h3>

            {extractedSymptoms.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '1rem' }}>
                {extractedSymptoms.map((s, idx) => (
                  <span
                    key={idx}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--color-sky-light)',
                      color: 'var(--color-primary)',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      border: '1px solid var(--color-primary-border)',
                    }}
                  >
                    ✓ {s}
                  </span>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                {language === 'bn'
                  ? 'কোনো লক্ষণ এখনো শনাক্ত করা হয়নি। চ্যাট শুরু করুন বা নিচের প্রম্পট চাপুন।'
                  : 'No symptoms logged yet. Chat with CuraAI or click a suggested prompt to begin.'}
              </p>
            )}

            {/* Recommended Specialty Box */}
            <div
              style={{
                marginTop: '1rem',
                padding: '12px',
                backgroundColor: 'var(--color-bg-card-alt)',
                borderRadius: '8px',
                border: '1px solid var(--color-border)',
              }}
            >
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                {language === 'bn' ? 'সুপারিশকৃত বিশেষজ্ঞ' : 'Recommended Specialist'}
              </span>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--color-primary)', marginTop: '2px' }}>
                {recommendedSpecialist || recommendedSpecialty || 'Family Medicine & Primary Care'}
              </div>

              <Link
                to={`/patient/find-doctors?specialty=${encodeURIComponent(
                  recommendedSpecialist || recommendedSpecialty || 'Family Medicine & Primary Care'
                )}`}
                className="btn btn-primary"
                style={{
                  width: '100%',
                  marginTop: '10px',
                  justifyContent: 'center',
                  fontSize: '0.82rem',
                  padding: '8px',
                }}
              >
                <SearchIcon size={14} />
                <span>
                  {language === 'bn'
                    ? `${recommendedSpecialist || 'ডাক্তার'} খুঁজুন`
                    : `Find ${recommendedSpecialist || 'Doctors'}`}
                </span>
              </Link>
            </div>
          </div>

          {/* Emergency Safety Guidance Card */}
          <div
            className="dashboard-card"
            style={{
              backgroundColor: '#fff7ed',
              borderColor: '#fed7aa',
              padding: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#c2410c', fontWeight: 700, marginBottom: '6px' }}>
              <ShieldCheckIcon size={18} />
              <span>{language === 'bn' ? 'জরুরি রেড-ফ্ল্যাগ গাইড' : 'When to Seek Immediate Care'}</span>
            </div>
            <p style={{ fontSize: '0.78rem', color: '#9a3412', lineHeight: 1.5, margin: 0 }}>
              If you experience crushing chest pain, difficulty speaking, sudden weakness on one side, or uncontrollable bleeding, do not wait for virtual consultation. Call <strong>999</strong> immediately.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
