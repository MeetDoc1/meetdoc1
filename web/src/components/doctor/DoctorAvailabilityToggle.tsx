import { useEffect, useRef, useState } from 'react'
import { supabase, isSupabaseConfigured } from '../../lib/supabase'

interface DoctorAvailabilityToggleProps {
  doctorId: string
  initialAvailable?: boolean
  language?: 'en' | 'bn'
}

export function DoctorAvailabilityToggle({
  doctorId,
  initialAvailable = true,
  language = 'en',
}: DoctorAvailabilityToggleProps) {
  const isBn = language === 'bn'
  const [isAvailable, setIsAvailable] = useState<boolean>(initialAvailable)
  const [saving, setSaving] = useState(false)
  const hasUserToggledRef = useRef(false)

  useEffect(() => {
    if (!doctorId || !isSupabaseConfigured || typeof supabase?.from !== 'function') return
    let cancelled = false

    void Promise.resolve(
      supabase
        .from('doctors')
        .select('is_available')
        .eq('id', doctorId)
        .maybeSingle()
    )
      .then(({ data, error }) => {
        if (cancelled || hasUserToggledRef.current || error || !data) return
        if (typeof (data as { is_available?: unknown }).is_available === 'boolean') {
          setIsAvailable((data as { is_available: boolean }).is_available)
        }
      })
      .catch(() => {
        // Keep fallback state if network is temporarily unavailable
      })

    return () => {
      cancelled = true
    }
  }, [doctorId])

  const handleToggle = async () => {
    if (saving || !doctorId) return
    hasUserToggledRef.current = true
    const nextValue = !isAvailable
    setIsAvailable(nextValue)

    if (!isSupabaseConfigured || typeof supabase?.from !== 'function') return

    setSaving(true)
    try {
      const { error } = await supabase
        .from('doctors')
        .update({ is_available: nextValue })
        .eq('id', doctorId)
      if (error) {
        setIsAvailable(!nextValue)
      }
    } catch {
      setIsAvailable(!nextValue)
    } finally {
      setSaving(false)
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isAvailable}
      data-testid="doctor-availability-toggle"
      disabled={saving}
      onClick={() => void handleToggle()}
      className={`doctor-availability-pill ${isAvailable ? 'is-available' : 'is-on-break'}`}
      title={
        isAvailable
          ? isBn
            ? 'রোগী দেখার জন্য উপলব্ধ — বিরতিতে যেতে ক্লিক করুন'
            : 'Currently accepting visits — click to switch to On Break'
          : isBn
            ? 'বিরতিতে আছেন — আবার রোগী দেখতে ক্লিক করুন'
            : 'Currently on break — click to resume Accepting Visits'
      }
    >
      <span className="doctor-availability-dot" aria-hidden="true" />
      <span>
        {isAvailable
          ? isBn
            ? 'রোগী দেখছেন'
            : 'Accepting Visits'
          : isBn
            ? 'বিরতিতে আছেন'
            : 'On Break'}
      </span>
    </button>
  )
}
