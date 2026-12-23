import { useState, useMemo } from 'react'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
  CloseIcon,
  CheckCircleIcon,
  EditIcon,
} from '../../components/Icons'
import { StatusBadge } from '../../components/common/StatusBadge'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { formatDisplayId } from '../../utils/displayId'
import { withEffectiveAppointmentStatus } from '../../utils/callEligibility'
import type { Appointment, DoctorScheduleDay, TimeInterval } from '../../types/models'
import {
  formatInterval,
  validateDayIntervals,
  generateSlotsForIntervals,
  formatTime12Hour,
} from '../../utils/scheduleUtils'

export const DoctorSchedule = () => {
  const { language } = useLanguage()
  const {
    currentDoctor,
    appointments,
    schedule,
    updateSchedule,
    blackoutDates,
    addBlackoutDate,
    removeBlackoutDate,
  } = useApp()

  // Calendar View mode
  const [calendarView, setCalendarView] = useState<'week' | 'day' | 'agenda'>('week')
  const [weekOffset, setWeekOffset] = useState(0)
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)

  // Availability editor state
  const [editingDay, setEditingDay] = useState<DoctorScheduleDay | null>(null)
  const [editingIntervals, setEditingIntervals] = useState<TimeInterval[]>([])
  const [editingIsAvailable, setEditingIsAvailable] = useState<boolean>(true)
  const [modalError, setModalError] = useState<string | null>(null)
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null)

  // Blackout date form
  const [newBlackoutDate, setNewBlackoutDate] = useState('')
  const [newBlackoutReason, setNewBlackoutReason] = useState('')

  // Compute 7 days of the active week
  const weekDays = useMemo(() => {
    const days = []
    const base = new Date()
    // adjust to Monday of current week + offset
    const currentDay = base.getDay() // 0 = Sun
    const distanceToMonday = (currentDay + 6) % 7
    base.setDate(base.getDate() - distanceToMonday + weekOffset * 7)

    for (let i = 0; i < 7; i++) {
      const d = new Date(base)
      d.setDate(base.getDate() + i)
      const iso = d.toISOString().split('T')[0]
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' })
      const dayNameFull = d.toLocaleDateString('en-US', { weekday: 'long' })
      const dayNumber = d.getDate()
      const isToday = iso === new Date().toISOString().split('T')[0]
      days.push({ iso, dayName, dayNameFull, dayNumber, dateObj: d, isToday })
    }
    return days
  }, [weekOffset])

  // Doctor's appointments
  const doctorApts = useMemo(() => {
    if (!currentDoctor) return []
    return appointments
      .filter((a) => a.doctorId === currentDoctor.id)
      .map((a) => withEffectiveAppointmentStatus(a))
  }, [appointments, currentDoctor])

  // Active appointments for visible days
  const appointmentsForWeek = useMemo(() => {
    const isoList = weekDays.map((w) => w.iso)
    return doctorApts.filter((a) => isoList.includes(a.date))
  }, [doctorApts, weekDays])

  // Open Edit Intervals Modal
  const handleOpenEditModal = (dayItem: DoctorScheduleDay) => {
    setEditingDay(dayItem)
    setEditingIsAvailable(dayItem.isAvailable)
    const existing =
      dayItem.intervals && dayItem.intervals.length > 0
        ? dayItem.intervals.map((i) => ({ ...i }))
        : dayItem.startTime && dayItem.endTime
          ? [{ startTime: dayItem.startTime, endTime: dayItem.endTime }]
          : []
    setEditingIntervals(existing)
    setModalError(null)
  }

  // Add Time Slot (Interval)
  const handleAddInterval = () => {
    let defStart = '09:00'
    let defEnd = '12:00'
    if (editingIntervals.length > 0) {
      const last = editingIntervals[editingIntervals.length - 1]
      const [h, m] = last.endTime.split(':').map(Number)
      const nextH = Math.min(22, h + 1)
      const endH = Math.min(23, nextH + 2)
      defStart = `${String(nextH).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      defEnd = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
    const next = [...editingIntervals, { startTime: defStart, endTime: defEnd }]
    setEditingIntervals(next)
    const validation = validateDayIntervals(next)
    setModalError(validation.valid ? null : validation.error || null)
  }

  // Update specific interval
  const handleUpdateInterval = (index: number, field: 'startTime' | 'endTime', val: string) => {
    const next = editingIntervals.map((it, i) => (i === index ? { ...it, [field]: val } : it))
    setEditingIntervals(next)
    const validation = validateDayIntervals(next)
    setModalError(validation.valid ? null : validation.error || null)
  }

  // Remove specific interval
  const handleRemoveInterval = (index: number) => {
    const next = editingIntervals.filter((_, i) => i !== index)
    setEditingIntervals(next)
    const validation = validateDayIntervals(next)
    setModalError(validation.valid ? null : validation.error || null)
  }

  // Toggle Day Available in schedule
  const handleToggleDayAvailable = async (dayName: string) => {
    const updated = schedule.map((s) => {
      if (s.day !== dayName) return s
      const willBeAvailable = !s.isAvailable
      let ints = s.intervals && s.intervals.length > 0 ? s.intervals : []
      if (willBeAvailable && ints.length === 0) {
        ints = [{ startTime: '09:00', endTime: '13:00' }]
      }
      return {
        ...s,
        isAvailable: willBeAvailable,
        intervals: willBeAvailable ? ints : [],
        slotDurationMinutes: 20,
      }
    })
    const res = await updateSchedule(updated)
    setSaveSuccessNotice(
      res.success
        ? `Updated availability for ${dayName} in Supabase.`
        : `Failed to update schedule: ${res.error || 'Unknown error'}`
    )
    setTimeout(() => setSaveSuccessNotice(null), 2500)
  }

  // Save Day Hours & Intervals
  const handleSaveDayHours = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingDay) return

    if (editingIsAvailable && editingIntervals.length > 0) {
      const validation = validateDayIntervals(editingIntervals)
      if (!validation.valid) {
        setModalError(validation.error || 'Please correct interval validation errors before saving.')
        return
      }
    }

    const updatedIntervals = editingIsAvailable ? editingIntervals : []
    const isAvail = editingIsAvailable && updatedIntervals.length > 0

    const updated = schedule.map((s) => {
      if (s.day !== editingDay.day) return s
      return {
        ...s,
        isAvailable: isAvail,
        intervals: updatedIntervals,
        startTime: updatedIntervals[0]?.startTime || '07:00',
        endTime: updatedIntervals[updatedIntervals.length - 1]?.endTime || '22:00',
        slotDurationMinutes: 20,
      }
    })

    const res = await updateSchedule(updated)
    if (!res.success) {
      setModalError(res.error || 'Failed to save schedule to Supabase.')
      return
    }
    setEditingDay(null)
    setSaveSuccessNotice(`Saved schedule intervals for ${editingDay.day} to Supabase.`)
    setTimeout(() => setSaveSuccessNotice(null), 2500)
  }

  // Add Blackout Leave
  const handleAddBlackout = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newBlackoutDate || !newBlackoutReason) return
    const res = await addBlackoutDate(newBlackoutDate, newBlackoutReason)
    if (res.success) {
      setNewBlackoutDate('')
      setNewBlackoutReason('')
      setSaveSuccessNotice('Blackout leave date saved to Supabase.')
    } else {
      setSaveSuccessNotice(`Failed to add blackout date: ${res.error || 'Unknown error'}`)
    }
    setTimeout(() => setSaveSuccessNotice(null), 2500)
  }

  // Hours rows for calendar grid
  const timeHours = [
    '08:00',
    '09:00',
    '10:00',
    '11:00',
    '12:00',
    '13:00',
    '14:00',
    '15:00',
    '16:00',
    '17:00',
    '18:00',
    '19:00',
    '20:00',
    '21:00',
  ]

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
            {language === 'bn' ? 'সাপ্তাহিক ক্যালেন্ডার ও প্রাপ্যতা শিডিউল' : 'Calendar & Schedule Management'}
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? 'সাপ্তাহিক রুটিন কর্মঘণ্টা নির্ধারণ, ক্যালেন্ডার ও ছুটির দিন ব্যবস্থাপনা করুন।'
              : 'Configure recurring weekly working hours, inspect your calendar, and manage blocked dates.'}
          </span>
        </div>
      </div>

      {saveSuccessNotice && (
        <div
          style={{
            padding: '10px 14px',
            backgroundColor: '#dcfce7',
            border: '1px solid #86efac',
            borderRadius: '10px',
            marginBottom: '1.25rem',
            color: '#166534',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircleIcon size={18} />
          <span>{saveSuccessNotice}</span>
        </div>
      )}

      {/* 1. WEEKLY RECURRING AVAILABILITY MATRIX */}
      <div className="dashboard-card" style={{ marginBottom: '2rem' }}>
        <div className="dashboard-card-header">
          <div>
            <h3 className="dashboard-card-title">
              {language === 'bn' ? 'সাপ্তাহিক নিয়মিত কর্মঘণ্টা টেবিল' : 'Weekly Recurring Availability Matrix'}
            </h3>
            <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              Configure open slots from 07:00 AM to 10:00 PM (30 min duration). Changes update patient booking slots in real time.
            </span>
          </div>
        </div>

        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>Status</th>
                <th>Availability Intervals</th>
                <th>Generated Slots (30 min)</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((dayItem) => {
                const intervals =
                  dayItem.intervals && dayItem.intervals.length > 0
                    ? dayItem.intervals
                    : dayItem.startTime && dayItem.endTime
                      ? [{ startTime: dayItem.startTime, endTime: dayItem.endTime }]
                      : []
                const slots = dayItem.isAvailable ? generateSlotsForIntervals(intervals) : []

                return (
                  <tr key={dayItem.day}>
                    <td><strong>{dayItem.day}</strong></td>
                    <td>
                      <button
                        type="button"
                        onClick={() => handleToggleDayAvailable(dayItem.day)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '9999px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          backgroundColor: dayItem.isAvailable && intervals.length > 0 ? '#dcfce7' : '#fee2e2',
                          color: dayItem.isAvailable && intervals.length > 0 ? '#166534' : '#991b1b',
                        }}
                      >
                        {dayItem.isAvailable && intervals.length > 0
                          ? `✓ Active (${intervals.length} interval${intervals.length > 1 ? 's' : ''})`
                          : '✗ Off / Closed'}
                      </button>
                    </td>
                    <td>
                      {dayItem.isAvailable && intervals.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {intervals.map((intv, idx) => (
                            <span
                              key={idx}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                backgroundColor: 'var(--color-bg-card-alt)',
                                border: '1px solid var(--color-border)',
                                borderRadius: '6px',
                                padding: '2px 8px',
                                fontSize: '0.78rem',
                                color: 'var(--color-text-title)',
                                fontWeight: 600,
                              }}
                            >
                              {formatInterval(intv)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>
                          — Closed (No intervals)
                        </span>
                      )}
                    </td>
                    <td>
                      {dayItem.isAvailable && slots.length > 0 ? (
                        <span style={{ fontSize: '0.82rem', color: 'var(--color-primary)', fontWeight: 600 }}>
                          {slots.length} appointments (30m each)
                        </span>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>0 slots</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handleOpenEditModal(dayItem)}
                        style={{ padding: '4px 8px', fontSize: '0.78rem' }}
                      >
                        <EditIcon size={14} />
                        <span>Edit Intervals</span>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. INTERACTIVE CALENDAR SECTION */}
      <div className="dashboard-card" style={{ marginBottom: '2rem' }}>
        <div
          className="dashboard-card-header"
          style={{ flexWrap: 'wrap', gap: '10px', marginBottom: '1rem' }}
        >
          <h3 className="dashboard-card-title" style={{ margin: 0 }}>
            {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট ক্যালেন্ডার' : 'Consultation Calendar'}
          </h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`filter-btn-pill ${calendarView === 'week' ? 'active' : ''}`}
              onClick={() => setCalendarView('week')}
            >
              Week View
            </button>
            <button
              type="button"
              className={`filter-btn-pill ${calendarView === 'day' ? 'active' : ''}`}
              onClick={() => setCalendarView('day')}
            >
              Day View
            </button>
            <button
              type="button"
              className={`filter-btn-pill ${calendarView === 'agenda' ? 'active' : ''}`}
              onClick={() => setCalendarView('agenda')}
            >
              Agenda / List
            </button>
          </div>
        </div>

        {/* Navigation Toolbar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.25rem',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="icon-btn-header"
              onClick={() => setWeekOffset(weekOffset - 1)}
              title="Previous Week"
            >
              <ChevronLeftIcon size={18} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setWeekOffset(0)}
              style={{ fontSize: '0.82rem', padding: '6px 12px' }}
            >
              Today
            </button>
            <button
              type="button"
              className="icon-btn-header"
              onClick={() => setWeekOffset(weekOffset + 1)}
              title="Next Week"
            >
              <ChevronRightIcon size={18} />
            </button>

            <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text-title)', marginLeft: '6px' }}>
              {weekDays[0].dayName} {weekDays[0].dayNumber} — {weekDays[6].dayName} {weekDays[6].dayNumber} ({weekDays[0].dateObj.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })})
            </span>
          </div>

          <div style={{ display: 'flex', gap: '12px', fontSize: '0.78rem' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '10px', height: '10px', backgroundColor: 'var(--color-primary)', borderRadius: '2px' }} />
              Upcoming
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '10px', height: '10px', backgroundColor: '#10b981', borderRadius: '2px' }} />
              Completed
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '10px', height: '10px', backgroundColor: '#f59e0b', borderRadius: '2px' }} />
              Rescheduled
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '10px', height: '10px', backgroundColor: '#ef4444', borderRadius: '2px' }} />
              Cancelled
            </span>
          </div>
        </div>

        {/* VIEW 1: WEEK VIEW GRID */}
        {calendarView === 'week' && (
          <div style={{ overflowX: 'auto' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '70px repeat(7, 1fr)',
                minWidth: '780px',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
              }}
            >
              {/* Header row: days */}
              <div style={{ padding: '10px', backgroundColor: 'var(--color-bg-card-alt)', borderBottom: '1px solid var(--color-border)', fontWeight: 600, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                Time
              </div>
              {weekDays.map((d) => (
                <div
                  key={d.iso}
                  style={{
                    padding: '8px',
                    backgroundColor: d.isToday ? 'var(--color-sky-light)' : 'var(--color-bg-card-alt)',
                    borderBottom: '1px solid var(--color-border)',
                    borderLeft: '1px solid var(--color-border)',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', color: d.isToday ? 'var(--color-primary)' : 'var(--color-text-muted)', fontWeight: 600 }}>
                    {d.dayName}
                  </div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, color: d.isToday ? 'var(--color-primary)' : 'var(--color-text-title)' }}>
                    {d.dayNumber} {d.isToday && '•'}
                  </div>
                </div>
              ))}

              {/* Time rows */}
              {timeHours.map((hour) => (
                <div key={hour} style={{ display: 'contents' }}>
                  <div
                    style={{
                      padding: '8px 4px',
                      borderBottom: '1px solid var(--color-border)',
                      fontSize: '0.75rem',
                      color: 'var(--color-text-muted)',
                      textAlign: 'center',
                    }}
                  >
                    {hour}
                  </div>

                  {weekDays.map((d) => {
                    const aptsInSlot = appointmentsForWeek.filter((a) => {
                      if (a.date !== d.iso) return false
                      const aptH = a.time.split(':')[0] + ':00'
                      return aptH === hour
                    })

                    // Check blackout
                    const isBlackoutDay = Boolean(
                      currentDoctor &&
                      blackoutDates.some((b) => b.doctorId === currentDoctor.id && b.date === d.iso)
                    )

                    return (
                      <div
                        key={`${d.iso}-${hour}`}
                        style={{
                          minHeight: '48px',
                          borderBottom: '1px solid var(--color-border)',
                          borderLeft: '1px solid var(--color-border)',
                          backgroundColor: isBlackoutDay ? '#f8fafc' : 'var(--color-bg-card)',
                          padding: '2px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '2px',
                        }}
                      >
                        {aptsInSlot.map((apt) => {
                          const bg =
                            apt.status === 'COMPLETED'
                              ? '#dcfce7'
                              : apt.status === 'CANCELLED'
                                ? '#fee2e2'
                                : apt.status === 'RESCHEDULED'
                                  ? '#fef3c7'
                                  : 'var(--color-sky-light)'
                          const borderC =
                            apt.status === 'COMPLETED'
                              ? '#16a34a'
                              : apt.status === 'CANCELLED'
                                ? '#ef4444'
                                : apt.status === 'RESCHEDULED'
                                  ? '#d97706'
                                  : 'var(--color-primary)'

                          return (
                            <button
                              key={apt.id}
                              type="button"
                              onClick={() => setSelectedAppointment(apt)}
                              style={{
                                backgroundColor: bg,
                                borderLeft: `3px solid ${borderC}`,
                                border: `1px solid ${borderC}`,
                                borderRadius: '4px',
                                padding: '3px 5px',
                                fontSize: '0.72rem',
                                textAlign: 'left',
                                cursor: 'pointer',
                                color: 'var(--color-text-title)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={`${apt.time}: ${apt.patientName} (${apt.status})`}
                            >
                              <strong>{apt.time}</strong> {apt.patientName}
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VIEW 2 & 3: DAY VIEW & AGENDA VIEW */}
        {(calendarView === 'day' || calendarView === 'agenda') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {appointmentsForWeek.length > 0 ? (
              appointmentsForWeek.map((apt) => (
                <div
                  key={apt.id}
                  onClick={() => setSelectedAppointment(apt)}
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--color-bg-card-alt)',
                    border: '1px solid var(--color-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div style={{ textAlign: 'center', minWidth: '70px' }}>
                      <strong style={{ fontSize: '0.92rem', color: 'var(--color-primary)' }}>{apt.time}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{apt.date}</div>
                    </div>
                    <div>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--color-text-title)' }}>
                        {apt.patientName} ({formatDisplayId(apt.customId, apt.id, 'Appointment')})
                      </strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        {apt.reasonForVisit} • ৳{apt.consultationFee} (Share: ৳{apt.doctorShare})
                      </div>
                    </div>
                  </div>
                  <StatusBadge status={apt.status} />
                </div>
              ))
            ) : (
              <div className="empty-state-box" style={{ padding: '2rem' }}>
                <p>No appointments scheduled for this selected period.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. DATE-SPECIFIC BLACKOUT / LEAVE MANAGER */}
      <div className="dashboard-card">
        <div className="dashboard-card-header">
          <div>
            <h3 className="dashboard-card-title">
              {language === 'bn' ? 'তারিখভিত্তিক ছুটি ও ব্ল্যাকআউট ব্যবস্থাপনা' : 'Blackout Dates & Leave Manager'}
            </h3>
            <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              Block out specific calendar days for conferences, travel, or personal leaves.
            </span>
          </div>
        </div>

        {/* Add Leave Form */}
        <form onSubmit={handleAddBlackout} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
          <input
            type="date"
            required
            className="form-input"
            value={newBlackoutDate}
            onChange={(e) => setNewBlackoutDate(e.target.value)}
            style={{ width: '180px' }}
          />
          <input
            type="text"
            required
            className="form-input"
            placeholder="Reason (e.g. National Medical Conference, Vacation)..."
            value={newBlackoutReason}
            onChange={(e) => setNewBlackoutReason(e.target.value)}
            style={{ flex: 1, minWidth: '220px' }}
          />
          <button type="submit" className="btn btn-primary" style={{ gap: '6px' }}>
            <PlusIcon size={16} />
            <span>Block Date</span>
          </button>
        </form>

        {/* Blocked Dates Table */}
        <div className="responsive-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Blocked Date</th>
                <th>Reason / Purpose</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {blackoutDates
                .filter((b) => currentDoctor && b.doctorId === currentDoctor.id)
                .map((b) => (
                  <tr key={b.id}>
                    <td><strong>{b.date}</strong></td>
                    <td>{b.reason}</td>
                    <td><span className="badge-status badge-cancelled">Blocked</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => removeBlackoutDate(b.id)}
                        style={{ color: 'var(--color-rose)', padding: '4px 8px' }}
                      >
                        <TrashIcon size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: Edit Working Intervals for Day */}
      {editingDay && (
        <div className="modal-overlay" onClick={() => setEditingDay(null)}>
          <div
            className="modal-dialog"
            style={{ maxWidth: '580px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Configure Intervals — {editingDay.day}</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                  Add multiple availability intervals. Consultation slots are strictly 30 minutes each.
                </span>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setEditingDay(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveDayHours}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div>
                  <label className="checkbox-label" style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={editingIsAvailable}
                      onChange={(e) => setEditingIsAvailable(e.target.checked)}
                    />
                    <strong style={{ fontSize: '0.92rem', color: 'var(--color-text-title)' }}>
                      Available for consultations on {editingDay.day}
                    </strong>
                  </label>
                  {!editingIsAvailable && (
                    <p style={{ margin: '6px 0 0 24px', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                      Patients will not be able to book any consultations on this day.
                    </p>
                  )}
                </div>

                {editingIsAvailable && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <label className="form-label" style={{ margin: 0, fontWeight: 700 }}>
                        Time Intervals ({editingIntervals.length}):
                      </label>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleAddInterval}
                        style={{ padding: '4px 10px', fontSize: '0.78rem', gap: '4px' }}
                      >
                        <PlusIcon size={14} />
                        <span>Add Time Slot</span>
                      </button>
                    </div>

                    {editingIntervals.length === 0 ? (
                      <div
                        style={{
                          padding: '1.25rem',
                          textAlign: 'center',
                          backgroundColor: 'var(--color-bg-card-alt)',
                          borderRadius: '8px',
                          border: '1px dashed var(--color-border)',
                          color: 'var(--color-text-muted)',
                          fontSize: '0.85rem',
                        }}
                      >
                        No intervals added yet. Click &ldquo;Add Time Slot&rdquo; above to set your hours for {editingDay.day}.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {editingIntervals.map((interval, idx) => {
                          const generated = generateSlotsForIntervals([interval])
                          return (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '8px 10px',
                                borderRadius: '8px',
                                border: '1px solid var(--color-border)',
                                backgroundColor: 'var(--color-bg-card-alt)',
                              }}
                            >
                              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', minWidth: '45px' }}>
                                #{idx + 1}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1 }}>
                                <input
                                  type="time"
                                  className="form-input"
                                  value={interval.startTime}
                                  onChange={(e) => handleUpdateInterval(idx, 'startTime', e.target.value)}
                                  style={{ padding: '4px 8px', fontSize: '0.85rem' }}
                                />
                                <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>to</span>
                                <input
                                  type="time"
                                  className="form-input"
                                  value={interval.endTime}
                                  onChange={(e) => handleUpdateInterval(idx, 'endTime', e.target.value)}
                                  style={{ padding: '4px 8px', fontSize: '0.85rem' }}
                                />
                              </div>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '2px 6px',
                                  borderRadius: '4px',
                                  backgroundColor: generated.length > 0 ? '#dcfce7' : '#fee2e2',
                                  color: generated.length > 0 ? '#166534' : '#991b1b',
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {generated.length} slots
                              </span>
                              <button
                                type="button"
                                className="btn btn-ghost"
                                onClick={() => handleRemoveInterval(idx)}
                                title="Remove interval"
                                style={{ color: 'var(--color-rose)', padding: '4px' }}
                              >
                                <TrashIcon size={16} />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Validation Error Banner */}
                    {modalError && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          backgroundColor: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#991b1b',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                        }}
                      >
                        ⚠️ {modalError}
                      </div>
                    )}

                    {/* Slots Preview */}
                    {editingIntervals.length > 0 && !modalError && (
                      <div
                        style={{
                          marginTop: '12px',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--color-bg-card)',
                          border: '1px solid var(--color-border)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-text-title)' }}>
                            Generated 30-min Consultation Slots ({generateSlotsForIntervals(editingIntervals).length}):
                          </span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--color-primary)', fontWeight: 600 }}>
                            30 mins fixed
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxHeight: '100px', overflowY: 'auto' }}>
                          {generateSlotsForIntervals(editingIntervals).map((s) => (
                            <span
                              key={s}
                              style={{
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'var(--color-bg-card-alt)',
                                border: '1px solid var(--color-border)',
                                fontSize: '0.72rem',
                                color: 'var(--color-text-body)',
                              }}
                            >
                              {formatTime12Hour(s)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditingDay(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={Boolean(editingIsAvailable && (editingIntervals.length === 0 || modalError))}
                >
                  Save {editingDay.day} Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Appointment Detail Drawer */}
      {selectedAppointment && (
        <div className="modal-overlay" onClick={() => setSelectedAppointment(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Appointment — {formatDisplayId(selectedAppointment.customId, selectedAppointment.id, 'Appointment')}
              </h3>
              <button type="button" className="btn btn-ghost" onClick={() => setSelectedAppointment(null)}>
                <CloseIcon size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '1.1rem' }}>{selectedAppointment.patientName}</h4>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                    Phone: {selectedAppointment.patientPhone}
                  </span>
                </div>
                <StatusBadge status={selectedAppointment.status} />
              </div>

              <div style={{ backgroundColor: 'var(--color-bg-card-alt)', padding: '12px', borderRadius: '8px', fontSize: '0.85rem' }}>
                <div>Date & Time: <strong>{selectedAppointment.date} at {selectedAppointment.time}</strong></div>
                <div>Consultation Fee: <strong>৳{selectedAppointment.consultationFee}</strong> (Your share: <strong>৳{selectedAppointment.doctorShare}</strong>)</div>
                <div>Reason: {selectedAppointment.reasonForVisit}</div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedAppointment(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
