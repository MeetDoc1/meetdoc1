import { useEffect, useRef, useState } from 'react'
import {
  UserIcon,
  CheckCircleIcon,
  PhoneIcon,
  GlobeIcon,
  HeartPulseIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import { MedicationReminderSettingsCard } from '../../components/common/MedicationReminderSettingsCard'
import { DigitalEmergencyMedicalCard } from '../../components/patient/DigitalEmergencyMedicalCard'
import { formatEmergencySummaryText } from '../../utils/qrCodeGenerator'

import type { PatientProfile as PatientProfileModel } from '../../types/models'

export const PatientProfile = () => {
  const { currentPatient, dataLoading } = useApp()

  if (dataLoading && !currentPatient) {
    return <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>Loading patient profile from Supabase...</div>
  }

  if (!currentPatient) {
    return <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>No patient profile available.</div>
  }

  const profileKey = `${currentPatient.id}:${currentPatient.name}:${currentPatient.phone}:${currentPatient.age}:${currentPatient.gender}:${currentPatient.bloodGroup}:${currentPatient.address}:${currentPatient.allergies.join(',')}:${currentPatient.chronicConditions.join(',')}`
  return <PatientProfileForm key={profileKey} currentPatient={currentPatient} />
}

const PatientProfileForm = ({ currentPatient }: { currentPatient: PatientProfileModel }) => {
  const { t, language, setLanguage } = useLanguage()
  const { updatePatientProfile, uploadUserAvatar } = useApp()

  const [name, setName] = useState(currentPatient.name || '')
  const [nameBn, setNameBn] = useState(currentPatient.nameBn || '')
  const [email] = useState(currentPatient.email || '')
  const [phone, setPhone] = useState(currentPatient.phone || '')
  const [age, setAge] = useState(currentPatient.age || 0)
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(currentPatient.gender || 'male')
  const [bloodGroup, setBloodGroup] = useState(currentPatient.bloodGroup || '')
  const [address, setAddress] = useState(currentPatient.address || '')

  const [emergencyName, setEmergencyName] = useState(currentPatient.emergencyContact.name || '')
  const [emergencyRel, setEmergencyRel] = useState(currentPatient.emergencyContact.relationship || '')
  const [emergencyPhone, setEmergencyPhone] = useState(currentPatient.emergencyContact.phone || '')

  const [allergyInput, setAllergyInput] = useState('')
  const [allergies, setAllergies] = useState<string[]>(currentPatient.allergies || [])
  const [chronicInput, setChronicInput] = useState('')
  const [chronicConditions, setChronicConditions] = useState<string[]>(currentPatient.chronicConditions || [])

  const [smsReminders, setSmsReminders] = useState(true)
  const [emailAlerts, setEmailAlerts] = useState(true)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [copiedEmergency, setCopiedEmergency] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const handleCopyEmergencySummary = async () => {
    const summaryText = formatEmergencySummaryText(
      {
        name,
        nameBn,
        bloodGroup,
        address,
        emergencyName,
        emergencyRel,
        emergencyPhone,
      },
      language
    )

    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText)
        copied = true
      }
    } catch {
      copied = false
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea')
        textarea.value = summaryText
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        copied = document.execCommand('copy')
        document.body.removeChild(textarea)
      } catch {
        copied = false
      }
    }

    if (copied) {
      setCopiedEmergency(true)
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedEmergency(false)
        copyTimerRef.current = null
      }, 2000)
    }
  }

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleAddAllergy = () => {
    if (allergyInput.trim() && !allergies.includes(allergyInput.trim())) {
      setAllergies([...allergies, allergyInput.trim()])
      setAllergyInput('')
    }
  }

  const handleRemoveAllergy = (item: string) => {
    setAllergies(allergies.filter((a) => a !== item))
  }

  const handleAddChronicCondition = () => {
    if (chronicInput.trim() && !chronicConditions.includes(chronicInput.trim())) {
      setChronicConditions([...chronicConditions, chronicInput.trim()])
      setChronicInput('')
    }
  }

  const handleRemoveChronicCondition = (item: string) => {
    setChronicConditions(chronicConditions.filter((c) => c !== item))
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaveError(null)
    setIsSaving(true)
    const res = await updatePatientProfile(currentPatient.id, {
      name,
      nameBn,
      phone,
      age: Number(age),
      gender,
      bloodGroup,
      address,
      allergies,
      chronicConditions,
      preferredLanguage: language,
      emergencyContact: {
        name: emergencyName,
        relationship: emergencyRel,
        phone: emergencyPhone,
      },
    })
    setIsSaving(false)
    if (!res.success) {
      setSaveError(res.error || 'Failed to update profile in Supabase.')
      return
    }
    setSavedSuccess(true)
    setTimeout(() => setSavedSuccess(false), 2500)
  }

  return (
    <div style={{ maxWidth: '880px' }}>
      {/* Title */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, color: 'var(--color-text-title)' }}>
          {language === 'bn' ? 'রোগী প্রোফাইল ও স্বাস্থ্য সেটিংস' : 'Patient Profile & Health Settings'}
        </h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
          {language === 'bn'
            ? 'আপনার ব্যক্তিগত যোগাযোগের তথ্য এবং স্বাস্থ্যসংক্রান্ত প্রোফাইল পরিচালনা করুন।'
            : 'Manage contact details, emergency contacts, preferred language, and clinical alerts.'}
        </span>
      </div>

      {saveError && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            backgroundColor: '#fee2e2',
            border: '1px solid #fca5a5',
            borderRadius: '10px',
            marginBottom: '1.5rem',
            color: '#991b1b',
            fontSize: '0.88rem',
          }}
        >
          {saveError}
        </div>
      )}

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
          <strong>
            {language === 'bn' ? 'প্রোফাইল তথ্য সফলভাবে সুপাবেজে সংরক্ষিত হয়েছে!' : 'Profile updated and saved to Supabase!'}
          </strong>
        </div>
      )}

      <form onSubmit={(e) => void handleSaveProfile(e)} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* Personal & Demographic Info */}
        <div className="dashboard-card">
          <h3 className="dashboard-card-title" style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserIcon size={18} className="text-teal" />
            <span>{language === 'bn' ? 'ব্যক্তিগত তথ্য' : 'Personal & Contact Information'}</span>
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '1rem' }}>
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Full Legal Name (English):</label>
              <input
                type="text"
                required
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>রোগীর পূর্ণ নাম (বাংলা):</label>
              <input
                type="text"
                className="form-input"
                value={nameBn}
                onChange={(e) => setNameBn(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Email Address (Locked by Auth):</label>
              <input
                type="email"
                disabled
                className="form-input"
                value={email}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Profile Avatar (Public Storage):</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="form-input"
                onChange={(e) => void handleAvatarChange(e)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Phone Number:</label>
              <input
                type="text"
                required
                className="form-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="patient-age-input" className="form-label" style={{ fontWeight: 600 }}>Age:</label>
              <input
                id="patient-age-input"
                type="number"
                min="1"
                max="120"
                className="form-input"
                placeholder="e.g. 28"
                value={age > 0 ? age : ''}
                onChange={(e) => setAge(e.target.value ? Number(e.target.value) : 0)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {language === 'bn' ? 'রক্তের গ্রুপ:' : 'Blood Group:'}
              </label>
              <select
                className="form-input"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
              >
                <option value="">{language === 'bn' ? 'নির্বাচন করুন' : 'Select'}</option>
                <option value="A+">A+</option>
                <option value="A-">A-</option>
                <option value="B+">B+</option>
                <option value="B-">B-</option>
                <option value="AB+">AB+</option>
                <option value="AB-">AB-</option>
                <option value="O+">O+</option>
                <option value="O-">O-</option>
              </select>
            </div>

            <div>
              <label htmlFor="patient-gender-select" className="form-label" style={{ fontWeight: 600 }}>
                {language === 'bn' ? 'লিঙ্গ:' : 'Gender:'}
              </label>
              <select
                id="patient-gender-select"
                className="form-input"
                value={gender}
                onChange={(e) => setGender(e.target.value as 'male' | 'female' | 'other')}
              >
                <option value="male">{language === 'bn' ? 'পুরুষ' : 'Male'}</option>
                <option value="female">{language === 'bn' ? 'মহিলা' : 'Female'}</option>
                <option value="other">{language === 'bn' ? 'অন্যান্য' : 'Other'}</option>
              </select>
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                {language === 'bn' ? 'বর্তমান ঠিকানা:' : 'Residential Address:'}
              </label>
              <input
                type="text"
                className="form-input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Emergency Contact */}
        <div className="dashboard-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '1rem',
            }}
          >
            <h3 className="dashboard-card-title" style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <PhoneIcon size={18} className="text-teal" />
              <span>{language === 'bn' ? 'জরুরি যোগাযোগের ব্যক্তি' : 'Emergency Contact'}</span>
            </h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleCopyEmergencySummary()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 11px',
                fontSize: '0.78rem',
                fontWeight: 600,
                ...(copiedEmergency
                  ? {
                      backgroundColor: '#ecfdf5',
                      borderColor: '#86efac',
                      color: '#166534',
                    }
                  : {}),
              }}
            >
              {copiedEmergency ? (
                <CheckCircleIcon size={14} />
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
              <span>
                {copiedEmergency
                  ? language === 'bn'
                    ? 'কপি হয়েছে!'
                    : 'Copied!'
                  : language === 'bn'
                    ? 'জরুরি তথ্য কপি করুন'
                    : 'Copy Emergency Summary'}
              </span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '1rem' }}>
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Contact Name:</label>
              <input
                type="text"
                className="form-input"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Relationship:</label>
              <input
                type="text"
                className="form-input"
                value={emergencyRel}
                onChange={(e) => setEmergencyRel(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Phone Number:</label>
              <input
                type="text"
                className="form-input"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Clinical Alerts & Allergies */}
        <div className="dashboard-card">
          <h3 className="dashboard-card-title" style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HeartPulseIcon size={18} className="text-teal" />
            <span>{language === 'bn' ? 'অ্যালার্জি ও ক্লিনিক্যাল সতর্কতা' : 'Allergies & Clinical Flags'}</span>
          </h3>

          <div style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="form-input"
                style={{ flex: '1 1 200px' }}
                placeholder="Add allergy (e.g. Penicillin, Peanuts)..."
                value={allergyInput}
                onChange={(e) => setAllergyInput(e.target.value)}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddAllergy}>
                Add
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {allergies.length === 0 ? (
                <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>None recorded</span>
              ) : (
                allergies.map((item) => (
                  <span
                    key={item}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      backgroundColor: '#fee2e2',
                      color: '#991b1b',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>⚠️ {item}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAllergy(item)}
                      style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer', padding: 0 }}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          <div>
            <label className="form-label" style={{ fontWeight: 600 }}>Chronic Conditions:</label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="form-input"
                style={{ flex: '1 1 200px' }}
                placeholder="Add chronic condition (e.g. Asthma, Diabetes)..."
                value={chronicInput}
                onChange={(e) => setChronicInput(e.target.value)}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddChronicCondition}>
                Add
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {chronicConditions.length === 0 ? (
                <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>None recorded</span>
              ) : (
                chronicConditions.map((item) => (
                  <span
                    key={item}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveChronicCondition(item)}
                      style={{ background: 'none', border: 'none', color: '#92400e', cursor: 'pointer', padding: 0 }}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Preferences & Language */}
        <div className="dashboard-card">
          <h3 className="dashboard-card-title" style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <GlobeIcon size={18} className="text-teal" />
            <span>{language === 'bn' ? 'ভাষা ও নোটিফিকেশন অগ্রাধিকার' : 'Language & Notifications'}</span>
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Default Language:</label>
              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button
                  type="button"
                  className={`filter-btn-pill ${language === 'en' ? 'active' : ''}`}
                  onClick={() => setLanguage('en')}
                >
                  English
                </button>
                <button
                  type="button"
                  className={`filter-btn-pill ${language === 'bn' ? 'active' : ''}`}
                  onClick={() => setLanguage('bn')}
                >
                  বাংলা (Bengali)
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={smsReminders}
                  onChange={(e) => setSmsReminders(e.target.checked)}
                />
                <span>SMS reminders before visits</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                />
                <span>Email prescription summaries</span>
              </label>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" disabled={isSaving} className="btn btn-primary">
            {isSaving ? 'Saving...' : t.dashboard.saveChanges}
          </button>
        </div>
      </form>

      <div style={{ marginTop: '1.5rem' }}>
        <MedicationReminderSettingsCard />
      </div>

      <div style={{ marginTop: '1.5rem' }}>
        <DigitalEmergencyMedicalCard
          language={language}
          data={{
            name,
            nameBn,
            age: Number(age) || 0,
            bloodGroup,
            phone,
            address,
            emergencyName,
            emergencyRel,
            emergencyPhone,
            patientCode: currentPatient.customId,
          }}
        />
      </div>
    </div>
  )
}
