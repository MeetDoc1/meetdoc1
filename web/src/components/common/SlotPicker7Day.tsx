import { useState, useMemo, useEffect } from 'react'
import { CalendarIcon, CheckCircleIcon } from '../Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { generateSlotsForIntervals, formatTime12Hour } from '../../utils/scheduleUtils'
import { getClinicDateIso, getWeekdayName } from '../../lib/supabase'
import type { DbBookedSlotRow } from '../../types/database'

interface SlotPicker7DayProps {
  doctorId: string
  selectedDate?: string
  selectedTime?: string
  includeToday?: boolean
  onSelectSlot: (date: string, time: string) => void
}

export const SlotPicker7Day: React.FC<SlotPicker7DayProps> = ({
  doctorId,
  selectedDate: propSelectedDate,
  selectedTime: propSelectedTime,
  includeToday = false,
  onSelectSlot,
}) => {
  const { language } = useLanguage()
  const { getScheduleForDoctor, blackoutDates, fetchDoctorBookedSlots, appointments, doctors } = useApp()

  // Generate next 7 days in consistent Asia/Dhaka clinic timezone
  const availableDates = useMemo(() => {
    const dates = []
    const startOffset = includeToday ? 0 : 1
    for (let i = startOffset; i < startOffset + 7; i++) {
      const iso = getClinicDateIso(i)
      const [y, m, d] = iso.split('-').map(Number)
      const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0))
      dates.push({
        iso,
        dayName: utcDate.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
        dayNameFull: getWeekdayName(iso),
        dayNumber: d,
        monthName: utcDate.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
      })
    }
    return dates
  }, [])

  const [activeDate, setActiveDate] = useState<string>(
    propSelectedDate || availableDates[0]?.iso || ''
  )
  const [activeTime, setActiveTime] = useState<string>(propSelectedTime || '')
  const [remoteBookedSlots, setRemoteBookedSlots] = useState<DbBookedSlotRow[]>([])
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false)

  // Fetch all occupied slots for this doctor via privacy-safe RPC (includes bookings by other patients)
  useEffect(() => {
    let mounted = true
    const loadSlots = async () => {
      setLoadingSlots(true)
      const rows = await fetchDoctorBookedSlots(doctorId)
      if (mounted) {
        setRemoteBookedSlots(rows)
        setLoadingSlots(false)
      }
    }
    void loadSlots()
    return () => {
      mounted = false
    }
  }, [doctorId, fetchDoctorBookedSlots, appointments])

  const doctorSchedule = getScheduleForDoctor(doctorId)

  const isBlackout = blackoutDates.some(
    (b) => b.doctorId === doctorId && b.date === activeDate
  )

  const dayOfWeekName = availableDates.find((d) => d.iso === activeDate)?.dayNameFull || ''
  const scheduleDay = doctorSchedule.find((s) => s.day === dayOfWeekName)
  const isWorkingDay = Boolean(
    scheduleDay?.isAvailable &&
      scheduleDay.intervals &&
      scheduleDay.intervals.length > 0
  )

  const daySlots = useMemo(() => {
    if (isBlackout) return []
    const regular = isWorkingDay && scheduleDay ? generateSlotsForIntervals(scheduleDay.intervals) : []
    if (!includeToday) return regular
    const doc = doctors.find((d) => d.id === doctorId)
    const gStart = doc?.graceStartTime || '22:00'
    const gEnd = doc?.graceEndTime || '23:00'
    const graceSlots = generateSlotsForIntervals([{ startTime: gStart, endTime: gEnd }])
    const merged = Array.from(new Set([...regular, ...graceSlots])).sort()
    if (activeDate === getClinicDateIso(0)) {
      const dhakaNow = new Date(Date.now() + 6 * 60 * 60 * 1000)
      const nowHm = `${String(dhakaNow.getUTCHours()).padStart(2, '0')}:${String(dhakaNow.getUTCMinutes()).padStart(2, '0')}`
      return merged.filter((s) => s > nowHm)
    }
    return merged
  }, [scheduleDay, isWorkingDay, isBlackout, includeToday, doctors, doctorId, activeDate])

  const bookedSlots = useMemo(() => {
    const times = new Set<string>()
    for (const row of remoteBookedSlots) {
      if (row.appointment_date === activeDate) {
        times.add(row.start_time.substring(0, 5))
      }
    }
    for (const apt of appointments) {
      if (apt.doctorId === doctorId && apt.date === activeDate && apt.status !== 'CANCELLED') {
        times.add(apt.time.substring(0, 5))
      }
    }
    return Array.from(times)
  }, [remoteBookedSlots, appointments, doctorId, activeDate])

  const handleSlotClick = (time: string, isAvailable: boolean) => {
    if (!isAvailable) return
    setActiveTime(time)
    onSelectSlot(activeDate, time)
  }

  return (
    <div className="slot-picker-container" style={{ marginTop: '1rem' }}>
      <div style={{ marginBottom: '1rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '0.75rem',
          }}
        >
          <span
            style={{
              fontWeight: 700,
              fontSize: '0.95rem',
              color: 'var(--color-text-title)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <CalendarIcon size={18} className="text-teal" />
            <span>
              {language === 'bn'
                ? 'সাক্ষাতকারের তারিখ নির্বাচন করুন (পরবর্তী ৭ দিন):'
                : 'Select Consultation Date (Next 7 Days — BST / Asia/Dhaka):'}
            </span>
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            {loadingSlots
              ? 'Checking live availability...'
              : language === 'bn'
              ? '২০ মিনিটের নির্ধারিত স্লট'
              : 'Strict 20-minute clinical slots'}
          </span>
        </div>

        <div className="slot-days-grid">
          {availableDates.map((d) => {
            const isSelected = d.iso === activeDate
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => {
                  setActiveDate(d.iso)
                  setActiveTime('')
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  padding: '10px 4px',
                  borderRadius: '10px',
                  border: isSelected ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                  backgroundColor: isSelected ? 'var(--color-primary-light)' : 'var(--color-bg-card)',
                  color: isSelected ? 'var(--color-primary)' : 'var(--color-text-title)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    color: isSelected ? 'var(--color-primary)' : 'var(--color-text-muted)',
                  }}
                >
                  {d.dayName}
                </span>
                <span style={{ fontSize: '1.15rem', fontWeight: 700, margin: '2px 0' }}>
                  {d.dayNumber}
                </span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    color: isSelected ? 'var(--color-primary)' : 'var(--color-text-muted)',
                  }}
                >
                  {d.monthName}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          gap: '16px',
          fontSize: '0.78rem',
          margin: '1rem 0',
          padding: '8px 12px',
          backgroundColor: 'var(--color-bg-card-alt)',
          borderRadius: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              width: '12px',
              height: '12px',
              borderRadius: '3px',
              background: 'var(--color-bg-card)',
              border: '1px solid var(--color-border)',
            }}
          />
          <span>{language === 'bn' ? 'উপলব্ধ (Available)' : 'Available'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              width: '12px',
              height: '12px',
              borderRadius: '3px',
              background: 'var(--color-primary)',
              border: '1px solid var(--color-primary)',
            }}
          />
          <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>
            {language === 'bn' ? 'নির্বাচিত (Selected)' : 'Selected'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              width: '12px',
              height: '12px',
              borderRadius: '3px',
              background: '#fee2e2',
              border: '1px solid #fca5a5',
            }}
          />
          <span style={{ color: '#991b1b' }}>{language === 'bn' ? 'বুকড (Booked)' : 'Booked'}</span>
        </div>
      </div>

      {isBlackout ? (
        <div
          style={{
            padding: '2rem',
            textAlign: 'center',
            backgroundColor: '#fff7ed',
            border: '1px solid #ffedd5',
            borderRadius: '10px',
            color: '#c2410c',
          }}
        >
          <strong>
            {language === 'bn'
              ? 'ডাক্তার এই তারিখে ছুটিতে রয়েছেন'
              : 'Doctor is on scheduled leave on this date'}
          </strong>
          <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>
            {blackoutDates.find((b) => b.doctorId === doctorId && b.date === activeDate)?.reason ||
              'Scheduled leave.'}
          </p>
        </div>
      ) : !isWorkingDay || daySlots.length === 0 ? (
        <div
          style={{
            padding: '2rem',
            textAlign: 'center',
            backgroundColor: 'var(--color-bg-card-alt)',
            borderRadius: '10px',
            color: 'var(--color-text-muted)',
          }}
        >
          <strong>
            {language === 'bn'
              ? 'এই বারে ডাক্তারের কোনো পরামর্শ শিডিউল নেই'
              : `No consultation hours available on ${dayOfWeekName}s.`}
          </strong>
          <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>
            {language === 'bn'
              ? 'অনুগ্রহ করে উপরের অন্য কোনো কর্মদিবস বেছে নিন।'
              : 'Please select another weekday from the top bar.'}
          </p>
        </div>
      ) : (
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
              gap: '8px',
              maxHeight: '280px',
              overflowY: 'auto',
              padding: '4px',
            }}
          >
            {daySlots.map((slot) => {
              const isBooked = bookedSlots.includes(slot)
              const isSelected = activeTime === slot
              const isAvailable = !isBooked

              return (
                <button
                  key={slot}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => handleSlotClick(slot, isAvailable)}
                  style={{
                    padding: '8px 6px',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: isSelected ? 700 : 500,
                    border: isSelected
                      ? '2px solid var(--color-primary)'
                      : isBooked
                      ? '1px solid #fecaca'
                      : '1px solid var(--color-border)',
                    backgroundColor: isSelected
                      ? 'var(--color-primary)'
                      : isBooked
                      ? '#fee2e2'
                      : 'var(--color-bg-card)',
                    color: isSelected
                      ? '#ffffff'
                      : isBooked
                      ? '#991b1b'
                      : 'var(--color-text-body)',
                    cursor: isAvailable ? 'pointer' : 'not-allowed',
                    opacity: isBooked ? 0.65 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '2px',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span>{formatTime12Hour(slot)}</span>
                  <span style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>
                    {isSelected ? '✓ Selected' : isBooked ? 'Booked' : 'Available'}
                  </span>
                </button>
              )
            })}
          </div>

          {activeTime && (
            <div
              style={{
                marginTop: '1rem',
                padding: '10px 14px',
                backgroundColor: 'var(--color-sky-light)',
                border: '1px solid var(--color-primary-border)',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircleIcon size={18} className="text-teal" />
                <span style={{ fontSize: '0.88rem', color: 'var(--color-text-title)' }}>
                  {language === 'bn' ? 'নির্বাচিত স্লট:' : 'Selected slot:'}{' '}
                  <strong>{activeDate}</strong> at <strong>{formatTime12Hour(activeTime)}</strong>
                </span>
              </div>
              <span style={{ fontSize: '0.78rem', color: 'var(--color-primary)', fontWeight: 600 }}>
                {language === 'bn' ? 'নিশ্চিত করতে নিচে ক্লিক করুন' : 'Click Confirm below'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
