import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  StarIcon,
  CheckCircleIcon,
  ArrowRightIcon,
  ChatIcon,
} from '../../components/Icons'
import { SlotPicker7Day } from '../../components/common/SlotPicker7Day'
import { BookingPaymentModal } from '../../components/common/BookingPaymentModal'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'

export const DoctorProfileBookingPage = () => {
  const { id } = useParams<{ id: string }>()
  const { language } = useLanguage()
  const { doctors, reviews, dataLoading, isAuthenticated, currentRole } = useApp()
  const navigate = useNavigate()

  const doctor = doctors.find((d) => d.id === id || d.customId === id)

  const [selectedSlot, setSelectedSlot] = useState<{ date: string; time: string } | null>(null)
  const [showBookingModal, setShowBookingModal] = useState(false)
  const [bookingSuccessId, setBookingSuccessId] = useState<string | null>(null)
  const [bookingPaymentNotice, setBookingPaymentNotice] = useState<string | null>(null)

  if (dataLoading && !doctor) {
    return (
      <div className="container" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
        <p>Loading doctor profile from Supabase...</p>
      </div>
    )
  }

  if (!doctor) {
    return (
      <div className="container" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
        <h2>Doctor not found</h2>
        <p style={{ color: 'var(--color-text-muted)' }}>
          This specialist profile could not be loaded from the database.
        </p>
        <Link to={isAuthenticated ? '/patient/find-doctors' : '/doctors'} className="btn btn-primary">
          Back to Specialist Directory
        </Link>
      </div>
    )
  }

  const doctorReviews = reviews.filter((r) => r.doctorId === doctor.id && r.status === 'visible')

  const doctorName = language === 'bn' ? doctor.nameBn : doctor.name
  const doctorSpecialty = language === 'bn' ? doctor.specialtyBn : doctor.specialty
  const doctorAffiliation = language === 'bn' ? doctor.affiliationBn : doctor.affiliation
  const doctorAbout = language === 'bn' ? doctor.aboutBn : doctor.about
  const doctorLanguages = language === 'bn' ? doctor.languagesBn : doctor.languages

  const initials = doctor.name
    .replace('Dr. ', '')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .substring(0, 2)

  const handleSlotSelect = (date: string, time: string) => {
    setSelectedSlot({ date, time })
  }

  const handleOpenBookingModal = () => {
    if (!selectedSlot) return
    if (!isAuthenticated || currentRole !== 'patient') {
      navigate(`/login?redirect=${encodeURIComponent(`/patient/find-doctors/${doctor.id}`)}`)
      return
    }
    setShowBookingModal(true)
  }

  const handleBookingSuccess = (appointmentId: string, paymentNotice?: string) => {
    setShowBookingModal(false)
    setBookingSuccessId(appointmentId)
    setBookingPaymentNotice(paymentNotice || null)
  }

  return (
    <div className="container" style={{ padding: '2rem 1rem', maxWidth: '1120px' }}>
      {/* Breadcrumb */}
      <div style={{ marginBottom: '1.25rem', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
        <Link to="/patient/find-doctors" style={{ color: 'var(--color-primary)', textDecoration: 'none' }}>
          ← {language === 'bn' ? 'ডাক্তার তালিকায় ফিরুন' : 'Back to Specialist Directory'}
        </Link>
      </div>

      {/* Success Notification Banner */}
      {bookingSuccessId && (
        <div
          style={{
            backgroundColor: '#dcfce7',
            border: '1px solid #86efac',
            borderRadius: '12px',
            padding: '1.25rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <CheckCircleIcon size={28} className="text-teal" />
            <div>
              <strong style={{ fontSize: '1rem', color: '#166534' }}>
                {language === 'bn' ? 'অ্যাপয়েন্টমেন্ট সফলভাবে বুক করা হয়েছে!' : 'Consultation Confirmed!'}
              </strong>
              <div style={{ fontSize: '0.85rem', color: '#15803d' }}>
                {language === 'bn'
                  ? `রেফারেন্স কোড: ${bookingSuccessId}। আপনার ড্যাশবোর্ড এবং শিডিউলে এটি যুক্ত হয়েছে।`
                  : `Appointment #${bookingSuccessId} has been saved in Supabase.`}
                {bookingPaymentNotice && (
                  <div style={{ marginTop: '4px', fontSize: '0.8rem', color: '#92400e' }}>
                    {bookingPaymentNotice}
                  </div>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/patient/appointments')}
          >
            <span>{language === 'bn' ? 'আমার অ্যাপয়েন্টমেন্ট দেখুন' : 'View My Appointments'}</span>
            <ArrowRightIcon size={16} />
          </button>
        </div>
      )}

      {/* Doctor Hero Card */}
      <div className="dashboard-card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {/* Avatar box */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            <div
              style={{
                width: '100px',
                height: '100px',
                borderRadius: '50%',
                background: 'var(--gradient-brand)',
                color: '#fff',
                fontSize: '2rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              {initials}
            </div>
            <span
              className={`role-badge-pill ${doctor.isOnline ? 'role-badge-doctor' : 'role-badge-patient'}`}
            >
              {doctor.isOnline
                ? language === 'bn' ? 'অনলাইন আছেন' : 'Online'
                : language === 'bn' ? 'শিডিউল অনুযায়ী' : 'By Schedule'}
            </span>
          </div>

          {/* Details */}
          <div style={{ flex: 1, minWidth: '280px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
                {doctorName}
              </h1>
              <span className="verified-pill">
                <CheckCircleIcon size={15} />
                <span>{language === 'bn' ? 'বিএমডিসি অনুমোদিত' : 'BMDC Verified'}</span>
              </span>
            </div>

            <p style={{ color: 'var(--color-primary)', fontWeight: 600, margin: '4px 0', fontSize: '0.95rem' }}>
              {doctor.degrees}
            </p>
            <p style={{ color: 'var(--color-text-body)', fontWeight: 500, margin: '2px 0' }}>
              {doctorSpecialty}
            </p>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.88rem', margin: '2px 0' }}>
              {doctorAffiliation}
            </p>

            {/* Badges / Metrics Strip */}
            <div
              style={{
                display: 'flex',
                gap: '20px',
                marginTop: '1.25rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--color-border)',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  {language === 'bn' ? 'রেটিং' : 'Rating'}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                  <StarIcon size={16} className="star-gold" />
                  <span>{doctor.rating}</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>({doctor.reviewCount})</span>
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  {language === 'bn' ? 'অভিজ্ঞতা' : 'Experience'}
                </span>
                <div style={{ fontWeight: 700, color: 'var(--color-text-title)' }}>
                  {doctor.experienceYears}+ {language === 'bn' ? 'বছর' : 'years'}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  {language === 'bn' ? 'কনসালটেশন ফি' : 'Consultation Fee'}
                </span>
                <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--color-primary)' }}>
                  {doctor.currency}{doctor.consultationFee}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  {language === 'bn' ? 'পরামর্শের ভাষা' : 'Languages'}
                </span>
                <div style={{ display: 'flex', gap: '4px', marginTop: '2px' }}>
                  {doctorLanguages.map((l) => (
                    <span key={l} className="lang-mini-badge">
                      {l}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Biography */}
        <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--color-border)' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.5rem', color: 'var(--color-text-title)' }}>
            {language === 'bn' ? 'চিকিৎসক পরিচিতি' : 'Doctor Biography'}
          </h3>
          <p style={{ color: 'var(--color-text-body)', lineHeight: 1.6, fontSize: '0.92rem' }}>
            {doctorAbout}
          </p>
        </div>
      </div>

      {/* 7-Day Slot Booking Section */}
      <div className="dashboard-card" style={{ marginBottom: '2rem' }}>
        <div className="dashboard-card-header">
          <div>
            <h2 className="dashboard-card-title">
              {language === 'bn' ? 'সাক্ষাতকারের সময় ও স্লট নির্ধারণ' : 'Choose Appointment Slot'}
            </h2>
            <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              {language === 'bn'
                ? 'আগামীকাল থেকে পরবর্তী ৭ দিনের যেকোনো সময় বেছে নিন।'
                : 'Appointments can be booked for tomorrow through 7 days in advance.'}
            </span>
          </div>
        </div>

        {/* The 7-Day Slot Picker */}
        <SlotPicker7Day
          doctorId={doctor.id}
          selectedDate={selectedSlot?.date}
          selectedTime={selectedSlot?.time}
          onSelectSlot={handleSlotSelect}
        />

        {/* Booking CTA button */}
        <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!selectedSlot}
            onClick={handleOpenBookingModal}
            style={{ minWidth: '220px', gap: '8px' }}
          >
            <span>
              {selectedSlot
                ? language === 'bn'
                  ? `বুক করুন (${doctor.currency}${doctor.consultationFee})`
                  : `Book Slot (${doctor.currency}${doctor.consultationFee})`
                : language === 'bn'
                ? 'একটি স্লট নির্বাচন করুন'
                : 'Select an Available Slot'}
            </span>
            <ArrowRightIcon size={18} />
          </button>
        </div>
      </div>

      {/* Patient Reviews Section */}
      <div className="dashboard-card">
        <div className="dashboard-card-header">
          <h2 className="dashboard-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ChatIcon size={20} className="text-teal" />
            <span>{language === 'bn' ? 'রোগীদের রিভিউ ও রেটিং' : 'Patient Reviews & Feedback'}</span>
          </h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            {doctorReviews.length} {language === 'bn' ? 'টি যাচাইকৃত রিভিউ' : 'verified reviews'}
          </span>
        </div>

        {doctorReviews.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {doctorReviews.map((rev) => (
              <div
                key={rev.id}
                style={{
                  padding: '1rem',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  borderRadius: '10px',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <div>
                    <strong style={{ fontSize: '0.9rem', color: 'var(--color-text-title)' }}>{rev.patientName}</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginLeft: '8px' }}>{rev.date}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                    {[...Array(rev.rating)].map((_, i) => (
                      <StarIcon key={i} size={14} className="star-gold" />
                    ))}
                  </div>
                </div>
                <p style={{ fontSize: '0.88rem', color: 'var(--color-text-body)', margin: '4px 0' }}>
                  {language === 'bn' && rev.commentBn ? rev.commentBn : rev.comment}
                </p>
                {rev.response && (
                  <div
                    style={{
                      marginTop: '8px',
                      padding: '8px 12px',
                      backgroundColor: 'var(--color-bg-card)',
                      borderRadius: '6px',
                      borderLeft: '3px solid var(--color-primary)',
                      fontSize: '0.82rem',
                    }}
                  >
                    <strong>{language === 'bn' ? 'চিকিৎসকের মন্তব্য:' : 'Doctor Response:'}</strong> {rev.response}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state-box" style={{ padding: '1.5rem' }}>
            <p>{language === 'bn' ? 'এখনো কোনো রিভিউ দেওয়া হয়নি।' : 'No verified patient reviews yet for this clinician.'}</p>
          </div>
        )}
      </div>

      {/* Payment & Booking Modal */}
      {showBookingModal && selectedSlot && (
        <BookingPaymentModal
          doctor={doctor}
          date={selectedSlot.date}
          time={selectedSlot.time}
          onClose={() => setShowBookingModal(false)}
          onSuccess={handleBookingSuccess}
        />
      )}
    </div>
  )
}
