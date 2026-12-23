import { useState, useMemo } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import {
  SearchIcon,
  StarIcon,
  ClockIcon,
  CheckCircleIcon,
  VideoIcon,
  LockIcon,
  CloseIcon,
  ArrowRightIcon,
} from '../components/Icons'
import type { Doctor } from '../types/doctor'
import { useLanguage } from '../context/useLanguage'
import { useApp } from '../context/AppContext'
import { matchDoctorSpecialty, resolveSpecialtyOptions } from '../constants/specialties'

export const DoctorsPage = () => {
  const { t, language } = useLanguage()
  const { doctors, specialties, dataLoading, dataError, isAuthenticated, currentRole } = useApp()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const selectedSpecialty = searchParams.get('specialty') || 'all'
  const searchTerm = searchParams.get('q') || ''
  const setSearchTerm = (val: string) => {
    const newParams = new URLSearchParams(searchParams)
    if (val) {
      newParams.set('q', val)
    } else {
      newParams.delete('q')
    }
    setSearchParams(newParams, { replace: true })
  }
  const [selectedAvailability, setSelectedAvailability] = useState<'all' | 'today' | 'online'>('all')
  const [selectedGender, setSelectedGender] = useState<'all' | 'female' | 'male'>('all')
  const [bookingDoctor, setBookingDoctor] = useState<Doctor | null>(null)

  const specialtyOptions = useMemo(() => resolveSpecialtyOptions(specialties), [specialties])

  const activeDoctors = useMemo(() => {
    return doctors.filter((doc) => doc.status !== 'inactive' && doc.isVerified !== false)
  }, [doctors])

  const filteredDoctors = useMemo(() => {
    return activeDoctors.filter((doc) => {
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const matchesName = doc.name.toLowerCase().includes(query) || doc.nameBn.includes(query)
        const matchesSpec = doc.specialty.toLowerCase().includes(query) || doc.specialtyBn.includes(query)
        const matchesAffil = doc.affiliation.toLowerCase().includes(query) || doc.affiliationBn.includes(query)
        const matchesAbout = doc.about.toLowerCase().includes(query) || doc.aboutBn.includes(query)
        if (!matchesName && !matchesSpec && !matchesAffil && !matchesAbout) {
          return false
        }
      }

      if (selectedSpecialty !== 'all') {
        if (!matchDoctorSpecialty(doc.specialty, selectedSpecialty)) return false
      }

      if (selectedAvailability === 'online' && !doc.isOnline) {
        return false
      }

      if (selectedGender !== 'all' && doc.gender !== selectedGender) {
        return false
      }

      return true
    })
  }, [activeDoctors, searchTerm, selectedSpecialty, selectedAvailability, selectedGender])

  const handleResetFilters = () => {
    setSearchTerm('')
    setSelectedAvailability('all')
    setSelectedGender('all')
    setSearchParams({})
  }

  const handleOpenBooking = (doc: Doctor) => {
    if (isAuthenticated && currentRole === 'patient') {
      navigate(`/patient/find-doctors/${doc.id}`)
      return
    }
    setBookingDoctor(doc)
  }

  const handleProceedToLogin = () => {
    if (bookingDoctor) {
      navigate(`/login?redirect=${encodeURIComponent(`/patient/find-doctors/${bookingDoctor.id}`)}`)
    } else {
      navigate('/login')
    }
  }

  return (
    <div className="doctors-directory-page">
      <section className="directory-header-section">
        <div className="container">
          <div className="directory-header-content text-center">
            <h1 className="section-heading">
              {language === 'bn' ? 'ডাক্তার খুঁজুন' : 'Find a Doctor'}
            </h1>
            <p className="section-subheading">
              {language === 'bn'
                ? 'যাচাইকৃত বিশেষজ্ঞ চিকিৎসকগণ পরামর্শের জন্য প্রস্তুত।'
                : 'Verified specialists ready for video consultation.'}
            </p>
          </div>

          <div className="directory-toolbar-card">
            <div className="toolbar-search-row">
              <div className="input-with-icon flex-grow">
                <SearchIcon size={18} className="input-icon" />
                <input
                  type="text"
                  className="search-input"
                  placeholder={
                    language === 'bn'
                      ? 'ডাক্তার, বিভাগ বা হাসপাতাল খুঁজুন...'
                      : 'Search doctor, specialty, or hospital...'
                  }
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label={t.doctorsPage.searchPlaceholder}
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="input-clear-btn"
                    onClick={() => setSearchTerm('')}
                    aria-label="Clear search input"
                  >
                    <CloseIcon size={16} />
                  </button>
                )}
              </div>
            </div>

            <div className="toolbar-filters-row">
              <div className="filter-group">
                <select
                  className="filter-select"
                  value={selectedSpecialty}
                  onChange={(e) => {
                    const newParams = new URLSearchParams(searchParams)
                    if (e.target.value === 'all') {
                      newParams.delete('specialty')
                    } else {
                      newParams.set('specialty', e.target.value)
                    }
                    setSearchParams(newParams)
                  }}
                  aria-label={t.doctorsPage.filterSpecialty}
                >
                  <option value="all">{t.doctorsPage.allSpecialties}</option>
                  {specialtyOptions.map((s) => (
                    <option key={s.id} value={s.name}>
                      {language === 'bn' ? s.nameBn : s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="filter-group">
                <div className="filter-button-group">
                  <button
                    type="button"
                    className={`filter-btn-pill ${selectedAvailability === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedAvailability('all')}
                  >
                    {t.doctorsPage.availAll}
                  </button>
                  <button
                    type="button"
                    className={`filter-btn-pill ${selectedAvailability === 'online' ? 'active' : ''}`}
                    onClick={() => setSelectedAvailability('online')}
                  >
                    <span className="inline-dot"></span>
                    <span>{t.doctorsPage.availOnline}</span>
                  </button>
                </div>
              </div>

              <div className="filter-group">
                <select
                  className="filter-select"
                  value={selectedGender}
                  onChange={(e) => setSelectedGender(e.target.value as 'all' | 'female' | 'male')}
                  aria-label={t.doctorsPage.filterGender}
                >
                  <option value="all">{t.doctorsPage.genderAll}</option>
                  <option value="female">{t.doctorsPage.genderFemale}</option>
                  <option value="male">{t.doctorsPage.genderMale}</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="directory-results-section">
        <div className="container">
          {dataError && (
            <div
              role="alert"
              style={{
                padding: '12px 16px',
                marginBottom: '1rem',
                borderRadius: '8px',
                backgroundColor: '#fee2e2',
                border: '1px solid #fca5a5',
                color: '#991b1b',
                fontSize: '0.88rem',
              }}
            >
              {dataError}
            </div>
          )}

          <div className="results-header-bar">
            <span className="results-counter">
              {dataLoading
                ? 'Loading doctors...'
                : language === 'bn'
                  ? `${filteredDoctors.length} জন বিশেষজ্ঞ`
                  : `${filteredDoctors.length} specialists`}
            </span>
            {(searchTerm || selectedSpecialty !== 'all' || selectedAvailability !== 'all' || selectedGender !== 'all') && (
              <button type="button" className="btn-text-action" onClick={handleResetFilters}>
                {t.doctorsPage.resetFilters}
              </button>
            )}
          </div>

          {dataLoading ? (
            <div className="empty-results-box">
              <p>Loading verified specialists from Supabase...</p>
            </div>
          ) : filteredDoctors.length > 0 ? (
            <div className="doctors-grid">
              {filteredDoctors.map((doc) => {
                const docName = language === 'bn' ? doc.nameBn : doc.name
                const docSpecialty = language === 'bn' ? doc.specialtyBn : doc.specialty
                const docAffiliation = language === 'bn' ? doc.affiliationBn : doc.affiliation
                const docNextSlot = language === 'bn' ? doc.nextAvailableBn : doc.nextAvailable
                const docLanguages = language === 'bn' ? doc.languagesBn : doc.languages
                const docAbout = language === 'bn' ? doc.aboutBn : doc.about

                const initials = doc.name
                  .replace('Dr. ', '')
                  .split(' ')
                  .map((n) => n[0])
                  .join('')
                  .substring(0, 2)

                return (
                  <article key={doc.id} className="doctor-profile-card">
                    <div className="doctor-card-top-row">
                      <div className="doctor-avatar-box">
                        {doc.avatarUrl ? (
                          <img
                            src={doc.avatarUrl}
                            alt={docName}
                            className="doctor-avatar-circle"
                            style={{ objectFit: 'cover' }}
                          />
                        ) : (
                          <div className="doctor-avatar-circle">
                            <span>{initials}</span>
                          </div>
                        )}
                        <span
                          className={`doctor-status-badge ${doc.isOnline ? 'online' : 'offline'}`}
                          title={doc.isOnline ? t.doctorsPage.onlineNow : t.doctorsPage.offline}
                        ></span>
                      </div>

                      <div className="doctor-info-col">
                        <div className="doctor-name-badge-row">
                          <h2 className="doctor-card-name">{docName}</h2>
                          <span className="verified-pill" title="Verified License & Credentials">
                            <CheckCircleIcon size={14} />
                            <span>{t.doctorsPage.verifiedBadge}</span>
                          </span>
                        </div>
                        <span className="doctor-degrees">{doc.degrees}</span>
                        <p className="doctor-specialty-line">{docSpecialty}</p>
                        <p className="doctor-affiliation-line">{docAffiliation}</p>
                      </div>
                    </div>

                    <p className="doctor-bio-snippet">{docAbout}</p>

                    <div className="doctor-tags-row">
                      <span className="tag-label">{t.doctorsPage.languagesLabel}:</span>
                      <div className="languages-pills">
                        {docLanguages.map((langItem) => (
                          <span key={langItem} className="lang-mini-badge">
                            {langItem}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="doctor-metrics-strip">
                      <div className="metric-col">
                        <span className="metric-strip-label">Rating</span>
                        <div className="metric-strip-val">
                          <StarIcon size={15} className="star-gold" />
                          <strong>{doc.rating}</strong>
                          <span className="metric-sub-val">({doc.reviewCount})</span>
                        </div>
                      </div>

                      <div className="metric-col">
                        <span className="metric-strip-label">Experience</span>
                        <span className="metric-strip-val font-semibold">
                          {doc.experienceYears}+ {t.doctorsPage.yearsExp}
                        </span>
                      </div>

                      <div className="metric-col">
                        <span className="metric-strip-label">{t.doctorsPage.feeLabel}</span>
                        <span className="metric-strip-val fee-val">
                          {doc.currency}
                          {doc.consultationFee}
                        </span>
                      </div>
                    </div>

                    <div className="doctor-card-action-row">
                      <div className="next-slot-info">
                        <ClockIcon size={16} className="text-teal" />
                        <div className="next-slot-text">
                          <span className="slot-label">{t.doctorsPage.nextAvailable}:</span>
                          <strong className="slot-val">{docNextSlot}</strong>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <Link
                          to={`/doctors/${doc.id}`}
                          className="btn btn-secondary"
                          style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                        >
                          {language === 'bn' ? 'প্রোফাইল ও স্লট' : 'View Profile & Slots'}
                        </Link>
                        <button
                          type="button"
                          className="btn btn-primary btn-book"
                          onClick={() => handleOpenBooking(doc)}
                          aria-label={`${t.doctorsPage.bookBtn} with ${docName}`}
                        >
                          <VideoIcon size={16} />
                          <span>{t.doctorsPage.bookBtn}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="empty-results-box">
              <div className="empty-icon-wrap">
                <SearchIcon size={28} />
              </div>
              <h3 className="empty-title">{t.doctorsPage.noResultsTitle}</h3>
              {(searchTerm || selectedSpecialty !== 'all' || selectedAvailability !== 'all' || selectedGender !== 'all') && (
                <button type="button" className="btn btn-secondary" onClick={handleResetFilters}>
                  {t.doctorsPage.resetFilters}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {bookingDoctor && (
        <div
          className="auth-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-modal-title"
          onClick={() => setBookingDoctor(null)}
        >
          <div className="auth-modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="auth-modal-close"
              onClick={() => setBookingDoctor(null)}
              aria-label={t.doctorsPage.cancelBtn}
            >
              <CloseIcon size={20} />
            </button>

            <div className="auth-modal-icon-wrap bg-sky-light text-sky">
              <LockIcon size={28} />
            </div>

            <h3 id="booking-modal-title" className="auth-modal-title">
              {t.doctorsPage.loginToBookTitle}
            </h3>

            <p className="auth-modal-desc">{t.doctorsPage.loginToBookDesc}</p>

            <div className="selected-doctor-summary-box">
              <div className="doc-summary-name">
                {language === 'bn' ? bookingDoctor.nameBn : bookingDoctor.name}
              </div>
              <div className="doc-summary-spec">
                {language === 'bn' ? bookingDoctor.specialtyBn : bookingDoctor.specialty} •{' '}
                {bookingDoctor.currency}
                {bookingDoctor.consultationFee}
              </div>
            </div>

            <div className="auth-modal-actions gap-3">
              <button type="button" className="btn btn-primary w-full" onClick={handleProceedToLogin}>
                <span>{t.doctorsPage.loginToBookBtn}</span>
                <ArrowRightIcon size={16} />
              </button>
              <button
                type="button"
                className="btn btn-ghost w-full"
                onClick={() => setBookingDoctor(null)}
              >
                {t.doctorsPage.cancelBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
