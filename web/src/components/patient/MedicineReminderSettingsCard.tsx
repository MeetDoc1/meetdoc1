import { useState, useMemo } from 'react'
import { BellIcon, CheckCircleIcon, ClockIcon } from '../Icons'
import { useLanguage } from '../../context/useLanguage'
import { useApp } from '../../context/AppContext'
import {
  buildActiveMedicinePlan,
  DEFAULT_MEDICINE_REMINDER_SETTINGS,
  formatTime12h,
  getDoseSlotLabel,
  type MedicineReminderSettings,
} from '../../utils/medicineReminders'

export const MedicineReminderSettingsCard = () => {
  const { language } = useLanguage()
  const {
    appointments = [],
    currentPatient,
    medicineReminderSettings = DEFAULT_MEDICINE_REMINDER_SETTINGS,
    updateMedicineReminderSettings,
  } = useApp()

  const [draft, setDraft] = useState<MedicineReminderSettings>(medicineReminderSettings)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  )

  const patientApts = useMemo(() => {
    if (!currentPatient) return appointments
    return appointments.filter((a) => a.patientId === currentPatient.id)
  }, [appointments, currentPatient])

  const activePlan = useMemo(
    () => buildActiveMedicinePlan(patientApts, draft),
    [patientApts, draft]
  )

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSavedMsg(null)
    setErrorMsg(null)
    try {
      const res = await updateMedicineReminderSettings(draft)
      if (!res.success) {
        setErrorMsg(
          res.error ||
            (language === 'bn'
              ? 'রিমাইন্ডার সময় সংরক্ষণ করা যায়নি।'
              : 'Could not save reminder times.')
        )
        return
      }
      setSavedMsg(
        language === 'bn'
          ? 'ওষুধ খাওয়ার সময়সূচি সংরক্ষিত হয়েছে (ওয়েব ও মোবাইল অ্যাপে সিঙ্ক)।'
          : 'Medicine reminder schedule saved & synced to Web and Mobile app.'
      )
      setTimeout(() => setSavedMsg(null), 3500)
    } finally {
      setSaving(false)
    }
  }

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    try {
      const result = await window.Notification.requestPermission()
      setBrowserPermission(result)
    } catch {
      // Ignore permission rejection
    }
  }

  return (
    <div className="dashboard-card" style={{ marginBottom: '1.25rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '1rem',
        }}
      >
        <div>
          <h3
            className="dashboard-card-title"
            style={{
              fontSize: '1.08rem',
              margin: '0 0 4px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <ClockIcon size={18} className="text-teal" />
            <span>
              {language === 'bn'
                ? 'ওষুধ সেবনের রিমাইন্ডার সময়সূচি'
                : 'Medicine Dose Reminder Schedule'}
            </span>
          </h3>
          <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? 'ডাক্তারের প্রেসক্রিপশন (যেমন 1+0+1) অনুযায়ী সকাল, দুপুর ও রাতের সময় নির্ধারণ করুন।'
              : 'Set your preferred morning, noon, and night times. Prescribed schedules like 1+0+1 automatically alert you at matching times.'}
          </p>
        </div>

        <label className="checkbox-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          <span>{language === 'bn' ? 'রিমাইন্ডার চালু' : 'Reminders Enabled'}</span>
        </label>
      </div>

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: '#fee2e2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            fontSize: '0.84rem',
            marginBottom: '0.85rem',
          }}
        >
          {errorMsg}
        </div>
      )}

      {savedMsg && (
        <div
          role="status"
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: '#dcfce7',
            border: '1px solid #86efac',
            color: '#166534',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '0.85rem',
          }}
        >
          <CheckCircleIcon size={16} />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '12px',
            marginBottom: '1rem',
          }}
        >
          <div>
            <label htmlFor="med-time-morning" className="form-label" style={{ fontWeight: 600 }}>
              {language === 'bn' ? 'সকাল (১ম মাত্রা)' : `Morning (${formatTime12h(draft.morningTime)})`}
            </label>
            <input
              id="med-time-morning"
              type="time"
              className="form-input"
              disabled={!draft.enabled}
              value={draft.morningTime}
              onChange={(e) => setDraft({ ...draft, morningTime: e.target.value || '09:00' })}
            />
          </div>

          <div>
            <label htmlFor="med-time-noon" className="form-label" style={{ fontWeight: 600 }}>
              {language === 'bn' ? 'দুপুর (২য় মাত্রা)' : `Noon (${formatTime12h(draft.noonTime)})`}
            </label>
            <input
              id="med-time-noon"
              type="time"
              className="form-input"
              disabled={!draft.enabled}
              value={draft.noonTime}
              onChange={(e) => setDraft({ ...draft, noonTime: e.target.value || '14:00' })}
            />
          </div>

          <div>
            <label htmlFor="med-time-night" className="form-label" style={{ fontWeight: 600 }}>
              {language === 'bn' ? 'রাত (৩য় মাত্রা)' : `Night (${formatTime12h(draft.nightTime)})`}
            </label>
            <input
              id="med-time-night"
              type="time"
              className="form-input"
              disabled={!draft.enabled}
              value={draft.nightTime}
              onChange={(e) => setDraft({ ...draft, nightTime: e.target.value || '22:00' })}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          {browserPermission === 'default' ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleEnableBrowserAlerts()}
              style={{ gap: '6px' }}
            >
              <BellIcon size={14} />
              <span>
                {language === 'bn' ? 'ব্রাউজার অ্যালার্ট চালু করুন' : 'Enable Browser Alerts'}
              </span>
            </button>
          ) : (
            <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              {browserPermission === 'granted'
                ? language === 'bn'
                  ? '✓ ব্রাউজার নোটিফিকেশন সক্রিয় আছে'
                  : '✓ Browser desktop/mobile web alerts active'
                : language === 'bn'
                  ? 'ইন-অ্যাপ রিমাইন্ডার সক্রিয় আছে'
                  : 'In-app reminder alerts active'}
            </span>
          )}

          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving
              ? language === 'bn'
                ? 'সংরক্ষণ হচ্ছে...'
                : 'Saving...'
              : language === 'bn'
                ? 'ওষুধের সময় সংরক্ষণ করুন'
                : 'Save Medicine Times'}
          </button>
        </div>
      </form>

      {/* Active Prescribed Medicine Dose Plan */}
      <div
        style={{
          marginTop: '1rem',
          paddingTop: '0.9rem',
          borderTop: '1px solid var(--color-border)',
        }}
      >
        <div
          style={{
            fontSize: '0.8rem',
            fontWeight: 700,
            color: 'var(--color-text-title)',
            marginBottom: '8px',
          }}
        >
          {language === 'bn'
            ? `আজকের সক্রিয় ওষুধের তালিকা (${activePlan.length})`
            : `Today's Active Medicine Reminders (${activePlan.length})`}
        </div>

        {activePlan.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? 'বর্তমানে কোনো সক্রিয় প্রেসক্রিপশন ওষুধ নেই। ডাক্তার প্রেসক্রিপশন দিলে এখানে দেখাবে।'
              : 'No active prescribed medicines for today yet. Once a doctor finalizes a prescription, dose times will appear here automatically.'}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {activePlan.map((item) => (
              <div
                key={item.key}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  border: '1px solid var(--color-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  fontSize: '0.82rem',
                }}
              >
                <div>
                  <strong>{item.medicineName}</strong>{' '}
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    • {item.dosage} • {item.frequency} ({item.duration})
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {item.scheduledTimes.map((st) => (
                    <span
                      key={st.slot}
                      style={{
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        backgroundColor: 'var(--color-primary-light)',
                        color: 'var(--color-primary)',
                        fontWeight: 600,
                        fontSize: '0.75rem',
                      }}
                    >
                      {getDoseSlotLabel(st.slot, language)} {st.timeLabel}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
