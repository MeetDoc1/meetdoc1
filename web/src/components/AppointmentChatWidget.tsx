import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../context/AppContext'
import { useLanguage } from '../context/useLanguage'
import { ChatIcon, CloseIcon, SendIcon } from './Icons'
import {
  buildPaidChatThreads,
  computeChatWindowState,
  fetchAppointmentChatMessages,
  fetchInitialPaymentTimestamps,
  formatRemainingChatWindow,
  sendAppointmentChatMessage,
  subscribeAppointmentChatMessages,
  type AppointmentChatMessage,
} from '../lib/appointmentChatClient'

export function AppointmentChatWidget() {
  const { authUser, appointments } = useApp()
  const { language } = useLanguage()
  const isBn = language === 'bn'

  const userRole =
    authUser?.role === 'patient' || authUser?.role === 'doctor' ? authUser.role : null

  const [isOpen, setIsOpen] = useState(false)
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string>('')
  const [paymentTimestamps, setPaymentTimestamps] = useState<Record<string, string>>({})
  const [messages, setMessages] = useState<AppointmentChatMessage[]>([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())

  const listEndRef = useRef<HTMLDivElement | null>(null)

  const paidAppointmentIdsKey = useMemo(() => {
    if (!userRole) return ''
    return appointments
      .filter((apt) => apt.paymentStatus === 'PAID')
      .map((apt) => apt.id)
      .sort()
      .join(',')
  }, [appointments, userRole])

  // Refresh clock every 30s so the 24h countdown transitions cleanly into read-only mode
  useEffect(() => {
    if (!userRole || !paidAppointmentIdsKey) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [userRole, paidAppointmentIdsKey])

  // Load exact payment timestamps from payments_and_refunds (falls back to appointment.createdAt)
  useEffect(() => {
    if (!userRole || !paidAppointmentIdsKey) return
    let cancelled = false
    const ids = paidAppointmentIdsKey.split(',').filter(Boolean)
    void fetchInitialPaymentTimestamps(ids).then((tsMap) => {
      if (!cancelled) {
        setPaymentTimestamps(tsMap)
      }
    })
    return () => {
      cancelled = true
    }
  }, [userRole, paidAppointmentIdsKey])

  const threads = useMemo(() => {
    if (!userRole) return []
    return buildPaidChatThreads(appointments, userRole, paymentTimestamps, nowMs)
  }, [appointments, userRole, paymentTimestamps, nowMs])

  const activeThread = useMemo(() => {
    if (threads.length === 0) return null
    return (
      threads.find((t) => t.appointmentId === selectedAppointmentId) || threads[0]
    )
  }, [threads, selectedAppointmentId])

  const activeWindow = useMemo(() => {
    if (!activeThread) return null
    return computeChatWindowState(activeThread.paidAtIso, activeThread.status, nowMs)
  }, [activeThread, nowMs])

  const activeWritableCount = useMemo(
    () =>
      threads.filter((t) => computeChatWindowState(t.paidAtIso, t.status, nowMs).isWritable)
        .length,
    [threads, nowMs]
  )

  const activeAppointmentId = activeThread?.appointmentId ?? ''

  // Load history + subscribe to Supabase Realtime when the panel is open
  useEffect(() => {
    if (!isOpen || !activeAppointmentId) return
    let cancelled = false

    void Promise.resolve()
      .then(() => {
        if (!cancelled) {
          setLoadingMessages(true)
          setErrorText(null)
        }
        return fetchAppointmentChatMessages(activeAppointmentId)
      })
      .then((rows) => {
        if (!cancelled) {
          setMessages(rows)
          setLoadingMessages(false)
        }
      })

    const unsubscribe = subscribeAppointmentChatMessages(activeAppointmentId, (incoming) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev
        return [...prev, incoming]
      })
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [isOpen, activeAppointmentId])

  useEffect(() => {
    if (isOpen && typeof listEndRef.current?.scrollIntoView === 'function') {
      listEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages.length, isOpen])

  if (!userRole || !authUser || threads.length === 0 || !activeThread || !activeWindow) {
    return null
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!activeWindow.isWritable || sending) return
    const text = draft.trim()
    if (!text) return

    setSending(true)
    setErrorText(null)
    const { data, error } = await sendAppointmentChatMessage({
      appointmentId: activeThread.appointmentId,
      senderUserId: authUser.id,
      senderRole: userRole,
      senderName: authUser.fullName || (userRole === 'doctor' ? 'Doctor' : 'Patient'),
      message: text,
    })
    setSending(false)

    if (error) {
      setErrorText(error)
      return
    }
    setDraft('')
    if (data) {
      setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]))
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        right: '20px',
        bottom: '86px',
        zIndex: 9998,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: '10px',
      }}
    >
      {isOpen && (
        <div
          role="dialog"
          aria-label={isBn ? '২৪ ঘণ্টার ডাক্তার চ্যাটবক্স' : '24-Hour Doctor Chatbox'}
          style={{
            width: 'min(370px, calc(100vw - 32px))',
            height: 'min(480px, calc(100vh - 160px))',
            background: 'var(--surface-card, #ffffff)',
            color: 'var(--text-primary, #0f172a)',
            border: '1px solid var(--border-subtle, #e2e8f0)',
            borderRadius: '18px',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '12px 14px',
              background: 'var(--brand-primary, #1f6f54)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: '0.94rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {isBn ? activeThread.counterpartNameBn : activeThread.counterpartName}
              </div>
              <div
                style={{
                  fontSize: '0.75rem',
                  opacity: 0.9,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  flexWrap: 'wrap',
                  marginTop: '2px',
                }}
              >
                <span>
                  {activeThread.customId || activeThread.appointmentDate} ·{' '}
                  {activeThread.appointmentTime}
                </span>
                <span
                  style={{
                    padding: '1px 7px',
                    borderRadius: '999px',
                    fontWeight: 600,
                    background: activeWindow.isWritable
                      ? 'rgba(255, 255, 255, 0.22)'
                      : 'rgba(251, 191, 36, 0.28)',
                  }}
                >
                  {formatRemainingChatWindow(activeWindow.remainingMs, isBn)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={isBn ? 'চ্যাটবক্স বন্ধ করুন' : 'Close chatbox'}
              style={{
                background: 'rgba(255, 255, 255, 0.16)',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                width: '30px',
                height: '30px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <CloseIcon size={16} />
            </button>
          </div>

          {/* Thread switcher if multiple paid bookings exist */}
          {threads.length > 1 && (
            <div
              style={{
                padding: '8px 12px',
                borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
                background: 'var(--surface-ground, #f8fafc)',
              }}
            >
              <select
                aria-label={isBn ? 'অ্যাপয়েন্টমেন্ট চ্যাট নির্বাচন করুন' : 'Select appointment chat'}
                value={activeThread.appointmentId}
                onChange={(e) => setSelectedAppointmentId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle, #cbd5e1)',
                  background: 'var(--surface-card, #ffffff)',
                  color: 'var(--text-primary, #0f172a)',
                  fontSize: '0.8rem',
                }}
              >
                {threads.map((t) => {
                  const win = computeChatWindowState(t.paidAtIso, t.status, nowMs)
                  const name = isBn ? t.counterpartNameBn : t.counterpartName
                  const statusLabel = win.isWritable
                    ? formatRemainingChatWindow(win.remainingMs, isBn)
                    : isBn
                      ? 'শুধু পড়ার জন্য'
                      : 'Read-only'
                  return (
                    <option key={t.appointmentId} value={t.appointmentId}>
                      {name} ({t.customId || t.appointmentDate}) — {statusLabel}
                    </option>
                  )
                })}
              </select>
            </div>
          )}

          {/* Messages */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              background: 'var(--surface-ground, #f8fafc)',
            }}
          >
            {loadingMessages ? (
              <div
                style={{
                  margin: 'auto',
                  fontSize: '0.84rem',
                  color: 'var(--text-secondary, #64748b)',
                }}
              >
                {isBn ? 'বার্তা লোড হচ্ছে...' : 'Loading messages...'}
              </div>
            ) : messages.length === 0 ? (
              <div
                style={{
                  margin: 'auto',
                  textAlign: 'center',
                  fontSize: '0.84rem',
                  color: 'var(--text-secondary, #64748b)',
                  padding: '12px',
                }}
              >
                {activeWindow.isWritable
                  ? isBn
                    ? 'পেমেন্ট সম্পন্ন হয়েছে! পরবর্তী ২৪ ঘণ্টা এখানে সরাসরি চ্যাট করতে পারবেন।'
                    : 'Payment confirmed! You can chat directly here for the next 24 hours.'
                  : isBn
                    ? 'এই অ্যাপয়েন্টমেন্টে কোনো চ্যাট বার্তা নেই।'
                    : 'No messages were sent during this 24-hour chat window.'}
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderUserId === authUser.id
                return (
                  <div
                    key={msg.id}
                    style={{
                      alignSelf: isMine ? 'flex-end' : 'flex-start',
                      maxWidth: '82%',
                      background: isMine
                        ? 'var(--brand-primary, #1f6f54)'
                        : 'var(--surface-card, #ffffff)',
                      color: isMine ? '#ffffff' : 'var(--text-primary, #0f172a)',
                      border: isMine
                        ? 'none'
                        : '1px solid var(--border-subtle, #e2e8f0)',
                      borderRadius: isMine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                      padding: '8px 11px',
                      fontSize: '0.86rem',
                      lineHeight: 1.45,
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)',
                    }}
                  >
                    {!isMine && (
                      <div
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          opacity: 0.78,
                          marginBottom: '2px',
                        }}
                      >
                        {msg.senderName}
                      </div>
                    )}
                    <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {msg.message}
                    </div>
                    <div
                      style={{
                        fontSize: '0.68rem',
                        opacity: 0.72,
                        marginTop: '4px',
                        textAlign: 'right',
                      }}
                    >
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                )
              })
            )}
            <div ref={listEndRef} />
          </div>

          {errorText && (
            <div
              style={{
                padding: '6px 12px',
                background: 'rgba(220, 38, 38, 0.1)',
                color: '#b91c1c',
                fontSize: '0.78rem',
              }}
            >
              {errorText}
            </div>
          )}

          {/* Input or Read-only footer */}
          {activeWindow.isWritable ? (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              style={{
                padding: '10px',
                borderTop: '1px solid var(--border-subtle, #e2e8f0)',
                background: 'var(--surface-card, #ffffff)',
                display: 'flex',
                gap: '8px',
                alignItems: 'center',
              }}
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  isBn ? 'আপনার বার্তা লিখুন...' : 'Type your message...'
                }
                maxLength={2000}
                disabled={sending}
                style={{
                  flex: 1,
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle, #cbd5e1)',
                  background: 'var(--surface-ground, #f8fafc)',
                  color: 'var(--text-primary, #0f172a)',
                  fontSize: '0.86rem',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label={isBn ? 'বার্তা পাঠান' : 'Send message'}
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'var(--brand-primary, #1f6f54)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: sending || !draft.trim() ? 'not-allowed' : 'pointer',
                  opacity: sending || !draft.trim() ? 0.55 : 1,
                  flexShrink: 0,
                }}
              >
                <SendIcon size={16} />
              </button>
            </form>
          ) : (
            <div
              style={{
                padding: '11px 14px',
                borderTop: '1px solid var(--border-subtle, #e2e8f0)',
                background: 'rgba(245, 158, 11, 0.1)',
                color: '#92400e',
                fontSize: '0.8rem',
                fontWeight: 600,
                textAlign: 'center',
              }}
            >
              {isBn
                ? '২৪ ঘণ্টার চ্যাট সময় শেষ হয়েছে — এটি এখন শুধু পড়ার জন্য (Read-only)।'
                : '24-hour chat window ended — Read-only history.'}
            </div>
          )}
        </div>
      )}

      {/* Floating launcher button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={
          isBn ? 'ডাক্তার চ্যাটবক্স খুলুন' : 'Open 24-hour doctor chatbox'
        }
        title={
          activeWritableCount > 0
            ? isBn
              ? `সক্রিয় ২৪ ঘণ্টার চ্যাট (${activeWritableCount})`
              : `Active 24h Doctor Chat (${activeWritableCount})`
            : isBn
              ? 'চ্যাট ইতিহাস (শুধু পড়ার জন্য)'
              : 'Appointment Chat History (Read-only)'
        }
        style={{
          position: 'relative',
          width: '52px',
          height: '52px',
          borderRadius: '50%',
          border: 'none',
          background: activeWritableCount > 0 ? '#1f6f54' : '#475569',
          color: '#ffffff',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 10px 24px rgba(15, 23, 42, 0.22)',
          cursor: 'pointer',
        }}
      >
        <ChatIcon size={22} />
        {activeWritableCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '2px',
              right: '2px',
              minWidth: '18px',
              height: '18px',
              padding: '0 4px',
              borderRadius: '999px',
              background: '#22c55e',
              color: '#ffffff',
              fontSize: '0.68rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid #ffffff',
            }}
          >
            {activeWritableCount}
          </span>
        )}
      </button>
    </div>
  )
}
