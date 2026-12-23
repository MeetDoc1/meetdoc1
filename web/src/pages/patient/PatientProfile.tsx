import { useState } from 'react'
import {
  UserIcon,
  CheckCircleIcon,
  PhoneIcon,
  GlobeIcon,
  HeartPulseIcon,
} from '../../components/Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'

export const PatientProfile = () => {
  const { t, language, setLanguage } = useLanguage()
  const { currentPatient, updatePatientProfile, uploadUserAvatar, dataLoading } = useApp()

  const [name, setName] = useState(currentPatient?.name || '')
  const [nameBn, setNameBn] = useState(currentPatient?.nameBn || '')
  const [email] = useState(currentPatient?.email || '')
  const [phone, setPhone] = useState(currentPatient?.phone || '')
  const [age, setAge] = useState(currentPatient?.age || 0)
  const [bloodGroup, setBloodGroup] = useState(currentPatient?.bloodGroup || '')
  const [address, setAddress] = useState(currentPatient?.address || '')

  const [emergencyName, setEmergencyName] = useState(currentPatient?.emergencyContact.name || '')
  const [emergencyRel, setEmergencyRel] = useState(currentPatient?.emergencyContact.relationship || '')
  const [emergencyPhone, setEmergencyPhone] = useState(currentPatient?.emergencyContact.phone || '')

  const [allergyInput, setAllergyInput] = useState('')
  const [allergies, setAllergies] = useState<string[]>(currentPatient?.allergies || [])

  const [smsReminders, setSmsReminders] = useState(true)
  const [emailAlerts, setEmailAlerts] = useState(true)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  if (dataLoading && !currentPatient) {
    return <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>Loading patient profile from Supabase...</div>
  }

  if (!currentPatient) {
    return <div className="dashboard-card" style={{ padding: '2rem', textAlign: 'center' }}>No patient profile available.</div>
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaveError(null)
    setIsSaving(true)
    const res = await updatePatientProfile(currentPatient.id, {
      name,
      nameBn,
      phone,
      age: Number(age),
      bloodGroup,
      address,
      allergies,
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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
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
              <label className="form-label" style={{ fontWeight: 600 }}>Age:</label>
              <input
                type="number"
                min="1"
                max="120"
                className="form-input"
                value={age}
                onChange={(e) => setAge(Number(e.target.value))}
              />
            </div>

            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>Blood Group:</label>
              <select
                className="form-input"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
              >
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

            <div style={{ gridColumn: '1 / -1' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Residential Address:</label>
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
          <h3 className="dashboard-card-title" style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PhoneIcon size={18} className="text-teal" />
            <span>{language === 'bn' ? 'জরুরি যোগাযোগের ব্যক্তি' : 'Emergency Contact'}</span>
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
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
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
              <input
                type="text"
                className="form-input"
                placeholder="Add drug or food allergy (e.g. Penicillin, Sulfa, Peanuts)..."
                value={allergyInput}
                onChange={(e) => setAllergyInput(e.target.value)}
              />
              <button type="button" className="btn btn-secondary" onClick={handleAddAllergy}>
                Add
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {allergies.map((item) => (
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
              ))}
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
                <span>SMS notification 24 hours and 1 hour before scheduled call</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                />
                <span>Email summary when digital prescription or clinical note is uploaded</span>
              </label>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" disabled={isSaving} className="btn btn-primary btn-lg" style={{ minWidth: '180px' }}>
            {isSaving ? 'Saving...' : t.dashboard.saveChanges}
          </button>
        </div>
      </form>
    </div>
  )
}
