import { useState } from 'react'
import {
  CheckCircleIcon,
  LockIcon,
  ShieldCheckIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { MedicationReminderSettingsCard } from '../../components/common/MedicationReminderSettingsCard'

export const DoctorProfile = () => {
  const { language } = useLanguage()
  const {
    currentDoctor,
    authUser,
    updateDoctorProfile,
    updateDoctorGracePeriod,
    uploadUserAvatar,
    dataLoading,
  } = useApp()

  const [about, setAbout] = useState(currentDoctor?.about || '')
  const [aboutBn, setAboutBn] = useState(currentDoctor?.aboutBn || '')
  const [phone, setPhone] = useState(currentDoctor?.phone || '')
  const [languages, setLanguages] = useState((currentDoctor?.languages || []).join(', '))
  const [graceStart, setGraceStart] = useState(currentDoctor?.graceStartTime || '22:00')
  const [graceEnd, setGraceEnd] = useState(currentDoctor?.graceEndTime || '23:00')
  const [graceSaving, setGraceSaving] = useState(false)
  const [graceFeedback, setGraceFeedback] = useState<string | null>(null)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const handleSaveGracePeriod = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentDoctor) return
    setSaveError(null)
    setGraceFeedback(null)
    setGraceSaving(true)
    const res = await updateDoctorGracePeriod(currentDoctor.id, graceStart, graceEnd)
    setGraceSaving(false)
    if (!res.success) {
      setSaveError(res.error || 'Failed to update grace period.')
      return
    }
    setGraceFeedback(`Assigned grace period updated to ${graceStart} – ${graceEnd}.`)
    setTimeout(() => setGraceFeedback(null), 3000)
  }

  if (dataLoading && !currentDoctor) {
    return <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>Loading doctor profile from Supabase...</div>
  }

  if (!currentDoctor) {
    return <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>No doctor profile available.</div>
  }

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaveError(null)
    setIsSaving(true)
    const res = await updateDoctorProfile(currentDoctor.id, {
      about,
      aboutBn,
      phone,
      languages: languages.split(',').map((l) => l.trim()).filter(Boolean),
    })
    setIsSaving(false)
    if (!res.success) {
      setSaveError(res.error || 'Failed to update practice profile.')
      return
    }
    setSavedSuccess(true)
    setTimeout(() => setSavedSuccess(false), 2500)
  }

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSaveError(null)
    const res = await uploadUserAvatar(file)
    if (!res.success) setSaveError(res.error || 'Avatar upload failed.')
    else {
      setSavedSuccess(true)
      setTimeout(() => setSavedSuccess(false), 2500)
    }
  }

  const doctorName = language === 'bn' ? currentDoctor.nameBn : currentDoctor.name
  const doctorSpecialty = language === 'bn' ? currentDoctor.specialtyBn : currentDoctor.specialty

  return (
    <div style={{ maxWidth: '880px' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          {language === 'bn' ? 'চিকিৎসক প্রোফাইল ও সেটিংস' : 'Doctor Profile & Practice Settings'}
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          {language === 'bn'
            ? 'পেশাগত তথ্য এবং টেলিমেডিসিন ডিসপ্লে অগ্রাধিকার পরিচালনা করুন।'
            : 'Preview public credentials and edit personal practice bio and language preferences.'}
        </span>
      </div>

      {savedSuccess && (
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
            gap: '8px',
          }}
        >
          <CheckCircleIcon size={20} />
          <strong>Doctor display preferences updated successfully!</strong>
        </div>
      )}

      {/* Admin Managed Verified Credentials (Read-only / Locked) */}
      <div className="dashboard-card" style={{ borderLeft: '4px solid var(--color-primary)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheckIcon size={20} className="text-teal" />
            <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', margin: 0 }}>
              Official BMDC Verified Credentials (Admin-Managed)
            </h3>
          </div>
          <span className="role-badge-pill role-badge-doctor">
            <LockIcon size={12} />
            <span>Locked Field</span>
          </span>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: '0 0 1rem' }}>
          Core professional license numbers, degrees, and certified clinical specialties are managed strictly by MeetDoc Medical Board Administrators for patient safety compliance.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '12px',
            backgroundColor: 'var(--color-bg-card-alt)',
            padding: '14px',
            borderRadius: '8px',
            fontSize: '0.85rem',
          }}
        >
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Doctor Name:</span>
            <div><strong>{doctorName}</strong></div>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>BMDC Registration ID:</span>
            <div><strong style={{ fontFamily: 'monospace' }}>{currentDoctor.bmdcRegNumber || 'A-45892'}</strong> (Active)</div>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Certified Specialty:</span>
            <div><strong>{doctorSpecialty}</strong></div>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Medical Degrees:</span>
            <div>{currentDoctor.degrees}</div>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Hospital Affiliation:</span>
            <div>{currentDoctor.affiliation}</div>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Consultation Fee:</span>
            <div><strong>{currentDoctor.currency}{currentDoctor.consultationFee}</strong> (Standard Session)</div>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Age:</span>
            <div><strong>{(currentDoctor.age ?? authUser?.age) ? `${currentDoctor.age ?? authUser?.age} yrs` : '—'}</strong></div>
          </div>
        </div>
      </div>

      {/* Editable Practice Display Preferences Form */}
      <form onSubmit={handleSavePreferences}>
        <div className="dashboard-card">
          <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>
            Practitioner Bio & Language Settings
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="responsive-modal-grid">
              <div>
                <label className="form-label" style={{ fontWeight: 600 }}>Phone (Telehealth Clinic Contact):</label>
                <input
                  type="text"
                  className="form-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 600 }}>Professional Email (Locked by Auth):</label>
                <input
                  type="email"
                  disabled
                  className="form-input"
                  value={currentDoctor.email || ''}
                />
              </div>
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Profile Avatar (Public Supabase Storage):</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="form-input"
                onChange={(e) => void handleAvatarUpload(e)}
              />
            </div>

            {saveError && (
              <div role="alert" style={{ padding: '10px 12px', backgroundColor: '#fee2e2', borderRadius: '8px', color: '#991b1b', fontSize: '0.84rem' }}>
                {saveError}
              </div>
            )}

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Spoken Languages (Comma separated):</label>
              <input
                type="text"
                className="form-input"
                value={languages}
                onChange={(e) => setLanguages(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Doctor Biography (English):</label>
              <textarea
                className="form-input"
                rows={4}
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                style={{ fontSize: '0.88rem', lineHeight: 1.5 }}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>চিকিৎসক পরিচিতি (বাংলা):</label>
              <textarea
                className="form-input"
                rows={4}
                value={aboutBn}
                onChange={(e) => setAboutBn(e.target.value)}
                style={{ fontSize: '0.88rem', lineHeight: 1.5 }}
              />
            </div>
          </div>

          <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" disabled={isSaving} className="btn btn-primary btn-lg">
              {isSaving ? 'Saving to Supabase...' : 'Save Practice Preferences'}
            </button>
          </div>
        </div>
      </form>

      <div style={{ marginTop: '1.5rem' }}>
        <form onSubmit={(e) => void handleSaveGracePeriod(e)} className="dashboard-card">
          <h3 className="dashboard-card-title" style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
            {language === 'bn'
              ? 'জরুরি গ্রেস পিরিয়ড সময় (শিডিউল বিলম্ব বাফার)'
              : 'Assigned Emergency Grace Period (Schedule Delay Buffer)'}
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: '0 0 1rem' }}>
            Default is 10:00 PM – 11:00 PM. If a consultation is delayed more than 20 minutes, subsequent appointments automatically cascade into your next open slots and this grace window.
          </p>
          <div className="responsive-modal-grid">
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Grace Start Time:</label>
              <input
                type="time"
                className="form-input"
                value={graceStart}
                onChange={(e) => setGraceStart(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Grace End Time:</label>
              <input
                type="time"
                className="form-input"
                value={graceEnd}
                onChange={(e) => setGraceEnd(e.target.value)}
                required
              />
            </div>
          </div>
          {graceFeedback && (
            <div style={{ marginTop: '10px', padding: '8px 12px', backgroundColor: '#dcfce7', color: '#166534', borderRadius: '8px', fontSize: '0.82rem' }}>
              ✓ {graceFeedback}
            </div>
          )}
          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" disabled={graceSaving} className="btn btn-secondary">
              {graceSaving ? 'Saving Grace Period...' : 'Save Grace Period'}
            </button>
          </div>
        </form>
      </div>

      <div style={{ marginTop: '1.5rem' }}>
        <MedicationReminderSettingsCard />
      </div>
    </div>
  )
}
