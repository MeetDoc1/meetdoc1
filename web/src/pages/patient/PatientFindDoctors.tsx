import { useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  SearchIcon,
  StarIcon,
  ClockIcon,
  CheckCircleIcon,
  VideoIcon,
  CloseIcon,
  CalendarIcon,
  FilterIcon,
} from '../../components/Icons'
import { BookingPaymentModal } from '../../components/common/BookingPaymentModal'
import { SlotPicker7Day } from '../../components/common/SlotPicker7Day'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import type { Doctor } from '../../types/doctor'

const matchDoctorSpecialty = (doctorSpec: string, filterVal: string): boolean => {
  if (!filterVal || filterVal === 'all') return true
  const docLower = doctorSpec.toLowerCase().trim()
  const filterLower = filterVal.toLowerCase().trim()

  // Exact or substring match
  if (docLower.includes(filterLower) || filterLower.includes(docLower)) return true

  // Medical root stems mapping (specialist title <-> department)
  const rootPairs: [string, string][] = [
    ['cardiolog', 'cardiology'],
    ['dermatolog', 'dermatology'],
    ['neurolog', 'neurology'],
    ['pediatric', 'pediatrics'],
    ['psychiatr', 'mental health'],
    ['psycholog', 'mental health'],
    ['gynecolog', 'women'],
    ['obstetric', 'women'],
    ['urgent care', 'urgent care'],
    ['infectious', 'infections'],
    ['family medicine', 'family medicine'],
    ['primary care', 'primary care'],
    ['general physician', 'family medicine'],
    ['gastroenterol', 'gastroenterology'],
    ['pulmonolog', 'pulmonology'],
    ['ophthalmolog', 'ophthalmology'],
    ['endocrinolog', 'endocrinology'],
    ['nephrolog', 'nephrology'],
    ['urolog', 'urology'],
  ]

  for (const [stem, target] of rootPairs) {
    if (filterLower.includes(stem)) {
      return docLower.includes(stem) || docLower.includes(target)
    }
  }

  return false
}

export const PatientFindDoctors = () => {
  const { language } = useLanguage()
  const { doctors, appointments, blackoutDates } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()

  // State filters (synchronize with ?specialty= query param if present)
  const [searchTerm, setSearchTerm] = useState('')
  const selectedSpecialty = searchParams.get('specialty') || 'all'
  const [selectedFeeMax, setSelectedFeeMax] = useState<number>(2000)
  const [selectedMinRating, setSelectedMinRating] = useState<number>(4.0)

  const handleSpecialtyChange = (val: string) => {
    const newParams = new URLSearchParams(searchParams)
    if (val === 'all') {
      newParams.delete('specialty')
    } else {
      newParams.set('specialty', val)
    }
    setSearchParams(newParams)
  }

  const setSelectedSpecialty = (val: string) => {
    handleSpecialtyChange(val)
  }

  // Target booking date (defaults to tomorrow's ISO date)
  const defaultDate = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d.toISOString().split('T')[0]
  }, [])
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate)

  // Booking modal state
  const [slotPickerDoctor, setSlotPickerDoctor] = useState<Doctor | null>(null)
  const [modalDoctor, setModalDoctor] = useState<Doctor | null>(null)
  const [selectedSlotTime, setSelectedSlotTime] = useState<string | null>(null)
  const [bookingSuccessNotice, setBookingSuccessNotice] = useState<string | null>(null)

  // Check if doctor is fully booked on selectedDate
  const isDoctorFullyBookedOnDate = (doctorId: string, date: string) => {
    // Check blackout
    const isLeave = blackoutDates.some((b) => b.doctorId === doctorId && b.date === date)
    if (isLeave) return true

    // Check count of booked appointments for doctor on date (assume 10 slots max capacity per day for simulation)
    const bookedCount = appointments.filter(
      (a) => a.doctorId === doctorId && a.date === date && a.status !== 'CANCELLED'
    ).length
    // For demo: if doctor has >= 6 appointments on that date, consider fully booked
    return bookedCount >= 6
  }

  // Filtered doctors
  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      // Status filter: active only
      if (doc.status === 'inactive') return false

      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const matchesName = doc.name.toLowerCase().includes(query) || doc.nameBn.includes(query)
        const matchesSpec = doc.specialty.toLowerCase().includes(query) || doc.specialtyBn.includes(query)
        const matchesDegrees = doc.degrees.toLowerCase().includes(query)
        if (!matchesName && !matchesSpec && !matchesDegrees) return false
      }

      // Specialty filter
      if (selectedSpecialty !== 'all') {
        if (!matchDoctorSpecialty(doc.specialty, selectedSpecialty)) return false
      }

      // Fee filter
      if (doc.consultationFee > selectedFeeMax) return false

      // Rating filter
      if (doc.rating < selectedMinRating) return false

      return true
    })
  }, [doctors, searchTerm, selectedSpecialty, selectedFeeMax, selectedMinRating])

  const handleOpenBooking = (doc: Doctor) => {
    setSlotPickerDoctor(doc)
    setSelectedSlotTime(null)
  }

  const handleSlotPicked = (date: string, time: string) => {
    if (slotPickerDoctor) {
      setSelectedSlotTime(time)
      setSelectedDate(date)
      setModalDoctor(slotPickerDoctor)
      setSlotPickerDoctor(null)
    }
  }

  const handleBookingSuccess = (appointmentId: string) => {
    setModalDoctor(null)
    setSelectedSlotTime(null)
    setBookingSuccessNotice(
      language === 'bn'
        ? `অ্যাপয়েন্টমেন্ট #${appointmentId} সফলভাবে বুক করা হয়েছে!`
        : `Appointment #${appointmentId} has been successfully scheduled!`
    )
  }

  return (
    <div>
      {/* Page Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          {language === 'bn' ? 'বিশেষজ্ঞ চিকিৎসক তালিকা ও বুকিং' : 'Find Specialists & Book Consultations'}
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          {language === 'bn'
            ? 'বিএমডিসি অনুমোদিত চিকিৎসকদের তালিকা ব্রাউজ করুন এবং আপনার পছন্দের স্লট বুক করুন।'
            : 'Explore board-certified medical specialists across Bangladesh and book available slots.'}
        </span>
      </div>

      {/* Success Notification */}
      {bookingSuccessNotice && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: '#dcfce7',
            border: '1px solid #86efac',
            borderRadius: '10px',
            marginBottom: '1.5rem',
            color: '#166534',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircleIcon size={20} />
            <strong>{bookingSuccessNotice}</strong>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setBookingSuccessNotice(null)}
            style={{ padding: '4px' }}
          >
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="dashboard-card" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Top row: search & date */}
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <div className="input-with-icon" style={{ flex: 1, minWidth: '260px' }}>
              <SearchIcon size={18} className="input-icon" />
              <input
                type="text"
                className="search-input"
                placeholder={
                  language === 'bn'
                    ? 'ডাক্তারের নাম বা বিশেষত্ব দিয়ে খুঁজুন...'
                    : 'Search by doctor name, specialty, degrees...'
                }
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="input-clear-btn"
                  onClick={() => setSearchTerm('')}
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>

            {/* Target Consultation Date Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CalendarIcon size={18} className="text-teal" />
              <input
                type="date"
                className="form-input"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                title="Target consultation date to check slot availability"
              />
            </div>
          </div>

          {/* Bottom row: specialty, max fee slider, min rating */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '12px',
              alignItems: 'center',
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--color-border)',
            }}
          >
            {/* Specialty dropdown */}
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
                {language === 'bn' ? 'চিকিৎসা বিভাগ:' : 'Specialty:'}
              </label>
              <select
                className="form-input"
                value={selectedSpecialty}
                onChange={(e) => handleSpecialtyChange(e.target.value)}
                style={{ padding: '6px 10px', fontSize: '0.85rem', marginTop: '4px' }}
              >
                <option value="all">{language === 'bn' ? 'সকল বিভাগ' : 'All Specialties'}</option>
                {/* Dynamically display recommended specialist option if not listed in static departments */}
                {selectedSpecialty !== 'all' &&
                  !['family medicine', 'pediatrics', 'dermatology', 'mental health', 'cardiology', 'women', 'urgent care', 'neurology'].some(
                    (s) => s === selectedSpecialty.toLowerCase()
                  ) && (
                    <option value={selectedSpecialty}>{selectedSpecialty}</option>
                  )}
                <option value="family medicine">Family Medicine & Primary Care</option>
                <option value="pediatrics">Pediatrics (Child Health)</option>
                <option value="dermatology">Dermatology & Skin Care</option>
                <option value="mental health">Mental Health & Therapy</option>
                <option value="cardiology">Cardiology & Heart Health</option>
                <option value="women">Women’s Health & OB-GYN</option>
                <option value="urgent care">Urgent Care & Infections</option>
                <option value="neurology">Neurology</option>
              </select>
            </div>

            {/* Consultation Fee Range */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
                <span>{language === 'bn' ? 'সর্বোচ্চ ফি:' : 'Max Consultation Fee:'}</span>
                <span style={{ color: 'var(--color-primary)' }}>৳{selectedFeeMax}</span>
              </div>
              <input
                type="range"
                min="500"
                max="2500"
                step="100"
                value={selectedFeeMax}
                onChange={(e) => setSelectedFeeMax(parseInt(e.target.value, 10))}
                style={{ width: '100%', marginTop: '6px' }}
              />
            </div>

            {/* Minimum Rating */}
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
                {language === 'bn' ? 'সর্বনিম্ন রেটিং:' : 'Minimum Rating:'}
              </label>
              <select
                className="form-input"
                value={selectedMinRating}
                onChange={(e) => setSelectedMinRating(parseFloat(e.target.value))}
                style={{ padding: '6px 10px', fontSize: '0.85rem', marginTop: '4px' }}
              >
                <option value="4.0">⭐ 4.0 & above</option>
                <option value="4.5">⭐ 4.5 & above</option>
                <option value="4.8">⭐ 4.8 & above</option>
              </select>
            </div>

            {/* Reset */}
            <div style={{ display: 'flex', alignItems: 'flex-end', height: '100%' }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setSearchTerm('')
                  setSelectedSpecialty('all')
                  setSelectedFeeMax(2000)
                  setSelectedMinRating(4.0)
                }}
                style={{ fontSize: '0.82rem', padding: '6px 12px' }}
              >
                <FilterIcon size={14} />
                <span>{language === 'bn' ? 'ফিল্টার রিসেট' : 'Reset Filters'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Results Count Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--color-text-title)' }}>
          {language === 'bn'
            ? `${filteredDoctors.length} জন যাচাইকৃত চিকিৎসক পাওয়া গেছে (${selectedDate}-এর প্রাপ্যতা সহ)`
            : `Showing ${filteredDoctors.length} verified clinicians (availability on ${selectedDate})`}
        </span>
      </div>

      {/* Doctors Grid */}
      {filteredDoctors.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: '1.25rem',
          }}
        >
          {filteredDoctors.map((doc) => {
            const isFullyBooked = isDoctorFullyBookedOnDate(doc.id, selectedDate)
            const initials = doc.name
              .replace('Dr. ', '')
              .split(' ')
              .map((n) => n[0])
              .join('')
              .substring(0, 2)

            const docName = language === 'bn' ? doc.nameBn : doc.name
            const docSpecialty = language === 'bn' ? doc.specialtyBn : doc.specialty
            const docAffiliation = language === 'bn' ? doc.affiliationBn : doc.affiliation

            return (
              <div
                key={doc.id}
                className="dashboard-card"
                style={{
                  margin: 0,
                  opacity: isFullyBooked ? 0.75 : 1,
                  border: isFullyBooked ? '1px dashed #fca5a5' : '1px solid var(--color-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  {/* Top card row */}
                  <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', marginBottom: '12px' }}>
                    <div
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '50%',
                        background: 'var(--gradient-brand)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '1.2rem',
                        flexShrink: 0,
                      }}
                    >
                      {initials}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1rem', color: 'var(--color-text-title)' }}>
                          {docName}
                        </strong>
                        <span className="verified-pill" style={{ fontSize: '0.68rem', padding: '2px 6px' }}>
                          <CheckCircleIcon size={12} />
                          <span>Verified</span>
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-primary)', fontWeight: 600 }}>
                        {doc.degrees}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--color-text-body)', fontWeight: 500 }}>
                        {docSpecialty}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {docAffiliation}
                      </div>
                    </div>
                  </div>

                  {/* Highlights Strip */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      backgroundColor: 'var(--color-bg-card-alt)',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      margin: '10px 0',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Rating</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '3px', fontWeight: 700 }}>
                        <StarIcon size={14} className="star-gold" />
                        <span>{doc.rating}</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>({doc.reviewCount})</span>
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Experience</div>
                      <strong>{doc.experienceYears}+ yrs</strong>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Fee</div>
                      <strong style={{ color: 'var(--color-primary)', fontSize: '0.95rem' }}>
                        {doc.currency}{doc.consultationFee}
                      </strong>
                    </div>
                  </div>

                  {/* Availability badge / Fully booked alert */}
                  {isFullyBooked ? (
                    <div
                      style={{
                        padding: '6px 10px',
                        backgroundColor: '#fee2e2',
                        borderRadius: '6px',
                        color: '#991b1b',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        margin: '8px 0',
                      }}
                    >
                      <ClockIcon size={14} />
                      <span>{language === 'bn' ? 'এই তারিখে সকল স্লট বুকড' : 'All slots booked for this date.'}</span>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '6px 10px',
                        backgroundColor: 'var(--color-sky-light)',
                        borderRadius: '6px',
                        color: 'var(--color-primary)',
                        fontSize: '0.78rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        margin: '8px 0',
                      }}
                    >
                      <ClockIcon size={14} />
                      <span>Available on {selectedDate}</span>
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div style={{ display: 'flex', gap: '8px', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--color-border)' }}>
                  <Link
                    to={`/patient/find-doctors/${doc.id}`}
                    className="btn btn-secondary"
                    style={{ flex: 1, justifyContent: 'center', fontSize: '0.82rem', padding: '8px' }}
                  >
                    {language === 'bn' ? 'প্রোফাইল দেখুন' : 'View Profile'}
                  </Link>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isFullyBooked}
                    onClick={() => handleOpenBooking(doc)}
                    style={{ flex: 1, justifyContent: 'center', fontSize: '0.82rem', padding: '8px', gap: '6px' }}
                  >
                    <VideoIcon size={14} />
                    <span>{isFullyBooked ? 'Full' : language === 'bn' ? 'স্লট বুক করুন' : 'Book'}</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="empty-state-box">
          <SearchIcon size={44} className="empty-state-icon" />
          <h3 style={{ fontSize: '1.15rem', color: 'var(--color-text-title)' }}>
            {language === 'bn' ? 'কোনো ডাক্তার পাওয়া যায়নি' : 'No doctors match your filter selection'}
          </h3>
          <p style={{ fontSize: '0.85rem' }}>
            {language === 'bn'
              ? 'অনুগ্রহ করে সার্চ বা ফি রেঞ্জের ফিল্টার পরিবর্তন করে পুনরায় চেষ্টা করুন।'
              : 'Try broadening your search keyword, adjusting the fee slider, or clearing the specialty filter.'}
          </p>
        </div>
      )}

      {/* Direct Slot Picker Modal when clicking "Book" on doctor card */}
      {slotPickerDoctor && (
        <div className="modal-overlay" onClick={() => setSlotPickerDoctor(null)}>
          <div className="modal-dialog modal-dialog-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">
                  {language === 'bn' ? 'স্লট নির্বাচন করুন' : 'Select Consultation Slot'} — {slotPickerDoctor.name}
                </h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                  {slotPickerDoctor.specialty} • Fee: {slotPickerDoctor.currency}{slotPickerDoctor.consultationFee}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSlotPickerDoctor(null)}
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="modal-body">
              <SlotPicker7Day
                doctorId={slotPickerDoctor.id}
                onSelectSlot={handleSlotPicked}
              />
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSlotPickerDoctor(null)}
              >
                {language === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation & Mock Payment Modal */}
      {modalDoctor && selectedSlotTime && (
        <BookingPaymentModal
          doctor={modalDoctor}
          date={selectedDate}
          time={selectedSlotTime}
          onClose={() => setModalDoctor(null)}
          onSuccess={handleBookingSuccess}
        />
      )}
    </div>
  )
}

