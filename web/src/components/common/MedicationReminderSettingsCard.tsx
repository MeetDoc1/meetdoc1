import { useState } from 'react'
import { BellIcon, CheckCircleIcon, ClockIcon } from '../Icons'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/useLanguage'
import {
  DEFAULT_MEDICATION_REMINDER_PREFS,
  formatReminderSlotsSummary,
  formatReminderTime12h,
  playPillReminderChime,
  requestWebNotificationPermission,
  showBrowserPillNotification,
} from '../../utils/medicationReminders'

export const MedicationReminderSettingsCard = () => {
  const { authUser } = useApp()
  const initialEnabled = authUser?.medicationRemindersEnabled ?? true
  const initialMorning =
    authUser?.reminderMorningTime || DEFAULT_MEDICATION_REMINDER_PREFS.morningTime
  const initialNoon =
    authUser?.reminderNoonTime || DEFAULT_MEDICATION_REMINDER_PREFS.noonTime
  const initialNight =
    authUser?.reminderNightTime || DEFAULT_MEDICATION_REMINDER_PREFS.nightTime
  const prefsKey = `${authUser?.id ?? 'anon'}:${initialEnabled}:${initialMorning}:${initialNoon}:${initialNight}`

  return (
    <MedicationReminderSettingsForm
      key={prefsKey}
      initialEnabled={initialEnabled}
      initialMorning={initialMorning}
      initialNoon={initialNoon}
      initialNight={initialNight}
    />
  )
}

interface FormProps {
  initialEnabled: boolean
  initialMorning: string
  initialNoon: string
  initialNight: string
}

const MedicationReminderSettingsForm = ({
  initialEnabled,
  initialMorning,
  initialNoon,
  initialNight,
}: FormProps) => {
  const { language } = useLanguage()
  const {
    authUser,
    medicationReminders = [],
    updateMedicationReminderPreferences,
    toggleMedicationReminderActive,
  } = useApp()

  const [enabled, setEnabled] = useState<boolean>(initialEnabled)
  const [morningTime, setMorningTime] = useState<string>(initialMorning)
  const [noonTime, setNoonTime] = useState<string>(initialNoon)
  const [nightTime, setNightTime] = useState<string>(initialNight)
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null)
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  )

  const handleSaveReminderTimes = async () => {
    setFeedback(null)
    setIsSaving(true)
    const res = await updateMedicationReminderPreferences({
      enabled,
      morningTime,
      noonTime,
      nightTime,
    })
    setIsSaving(false)
    if (!res.success) {
      setFeedback({
        ok: false,
        msg:
          res.error ||
          (language === 'bn'
            ? 'রিমাইন্ডার সময়সূচি সংরক্ষণ করা যায়নি।'
            : 'Failed to save reminder schedule.'),
      })
      return
    }
    setFeedback({
      ok: true,
      msg:
        language === 'bn'
          ? 'ওষুধ খাওয়ার রিমাইন্ডার সময় সুপাবেজে সংরক্ষিত হয়েছে!'
          : 'Medication reminder times saved to Supabase and synced to active prescriptions!',
    })
    window.setTimeout(() => setFeedback(null), 3500)
  }

  const handleResetDefaults = () => {
    setEnabled(DEFAULT_MEDICATION_REMINDER_PREFS.enabled)
    setMorningTime(DEFAULT_MEDICATION_REMINDER_PREFS.morningTime)
    setNoonTime(DEFAULT_MEDICATION_REMINDER_PREFS.noonTime)
    setNightTime(DEFAULT_MEDICATION_REMINDER_PREFS.nightTime)
  }

  const handleTestWebAlert = async () => {
    const perm = await requestWebNotificationPermission()
    setNotifPerm(perm)
    playPillReminderChime()
    showBrowserPillNotification(
      language === 'bn' ? 'ওষুধের রিমাইন্ডার পরীক্ষা' : 'MeetDoc Pill Reminder Test',
      language === 'bn'
        ? `সকাল (${formatReminderTime12h(morningTime)}) • রাত (${formatReminderTime12h(nightTime)})`
        : `Example 1+0+1 schedule: Morning ${formatReminderTime12h(morningTime)} & Night ${formatReminderTime12h(nightTime)}`
    )
    setFeedback({
      ok: true,
      msg:
        perm === 'granted'
          ? language === 'bn'
            ? 'টেস্ট অ্যালার্ট শব্দ ও ডেস্কটপ নোটিফিকেশন পাঠানো হয়েছে!'
            : 'Test chime played & desktop notification sent!'
          : language === 'bn'
            ? 'টেস্ট অ্যালার্ট শব্দ বাজানো হয়েছে! (ডেস্কটপ ব্যানারের জন্য ব্রাউজার নোটিফিকেশন চালু করুন।)'
            : 'Test chime played! (Enable browser notifications for desktop banners.)',
    })
    window.setTimeout(() => setFeedback(null), 3500)
  }

  const myReminders = authUser
    ? medicationReminders.filter((r) => r.patientUserId === authUser.id)
    : []

  return (
    <div className="dashboard-card">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '0.75rem',
        }}
      >
        <h3
          className="dashboard-card-title"
          style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <ClockIcon size={18} className="text-teal" />
          <span>
            {language === 'bn'
              ? 'ওষুধ খাওয়ার ডিফল্ট সময়সূচী (১+০+১)'
              : 'Medication Pill Reminder Times (1+0+1 Alerts)'}
          </span>
        </h3>

        <label className="checkbox-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>{language === 'bn' ? 'রিমাইন্ডার চালু' : 'Alerts Enabled'}</span>
        </label>
      </div>

      <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', margin: '0 0 1rem' }}>
        {language === 'bn'
          ? 'ডাক্তার ১+০+১ বা ১+১+১ প্রেসক্রিপশন লিখলে আপনার নির্ধারিত সময়েই মোবাইল রিং এবং ওয়েব নোটিফিকেশন পাবেন। যেকোনো সময় এটি পরিবর্তন করতে পারবেন।'
          : 'Default times used whenever a doctor prescribes pills (e.g. 1+0+1 triggers Morning & Night). Customize your times anytime — synced across Web, Mobile, and Supabase.'}
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <label htmlFor="reminder-morning-time" className="form-label" style={{ fontWeight: 600 }}>
            {language === 'bn' ? 'সকালের ডোজ' : 'Morning Dose'}
          </label>
          <input
            id="reminder-morning-time"
            type="time"
            className="form-input"
            value={morningTime}
            disabled={!enabled}
            onChange={(e) => setMorningTime(e.target.value)}
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? `ডিফল্ট: ১০:০০ এএম (${formatReminderTime12h(morningTime, 'bn')})`
              : `Default: 10:00 AM (${formatReminderTime12h(morningTime)})`}
          </span>
        </div>

        <div>
          <label htmlFor="reminder-noon-time" className="form-label" style={{ fontWeight: 600 }}>
            {language === 'bn' ? 'দুপুরের ডোজ' : 'Noon Dose'}
          </label>
          <input
            id="reminder-noon-time"
            type="time"
            className="form-input"
            value={noonTime}
            disabled={!enabled}
            onChange={(e) => setNoonTime(e.target.value)}
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? `ডিফল্ট: ২:০০ পিএম (${formatReminderTime12h(noonTime, 'bn')})`
              : `Default: 2:00 PM (${formatReminderTime12h(noonTime)})`}
          </span>
        </div>

        <div>
          <label htmlFor="reminder-night-time" className="form-label" style={{ fontWeight: 600 }}>
            {language === 'bn' ? 'রাতের ডোজ' : 'Night Dose'}
          </label>
          <input
            id="reminder-night-time"
            type="time"
            className="form-input"
            value={nightTime}
            disabled={!enabled}
            onChange={(e) => setNightTime(e.target.value)}
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            {language === 'bn'
              ? `ডিফল্ট: ৮:০০ পিএম (${formatReminderTime12h(nightTime, 'bn')})`
              : `Default: 8:00 PM (${formatReminderTime12h(nightTime)})`}
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            marginBottom: '1rem',
            backgroundColor: feedback.ok ? '#dcfce7' : '#fee2e2',
            color: feedback.ok ? '#166534' : '#991b1b',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircleIcon size={16} />
          <span>{feedback.msg}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={isSaving}
          onClick={() => void handleSaveReminderTimes()}
        >
          {isSaving
            ? language === 'bn'
              ? 'সংরক্ষণ হচ্ছে...'
              : 'Saving...'
            : language === 'bn'
              ? 'রিমাইন্ডার সময় সংরক্ষণ করুন'
              : 'Save Reminder Times'}
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleResetDefaults}
        >
          {language === 'bn' ? 'ডিফল্ট (১০:০০ / ২:০০ / ৮:০০)' : 'Reset Defaults (10 AM / 2 PM / 8 PM)'}
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void handleTestWebAlert()}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <BellIcon size={14} />
          <span>
            {notifPerm === 'granted'
              ? language === 'bn'
                ? 'অ্যালার্ট শব্দ পরীক্ষা করুন'
                : 'Test Alert Chime'
              : language === 'bn'
                ? 'ওয়েব অ্যালার্ট চালু ও পরীক্ষা'
                : 'Enable & Test Web Alert'}
          </span>
        </button>
      </div>

      {myReminders.length > 0 && (
        <div style={{ marginTop: '1.25rem', borderTop: '1px solid var(--color-border)', paddingTop: '1rem' }}>
          <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: '8px' }}>
            {language === 'bn'
              ? `সক্রিয় প্রেসক্রিপশন রিমাইন্ডার (${myReminders.length})`
              : `Your Prescribed Pill Schedules (${myReminders.length})`}
          </strong>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {myReminders.map((rem) => (
              <div
                key={rem.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-bg-card-alt)',
                  border: '1px solid var(--color-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {rem.medicineName} {rem.dosage ? `(${rem.dosage})` : ''} ·{' '}
                    <span style={{ color: 'var(--color-primary)' }}>{rem.frequency}</span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                    {formatReminderSlotsSummary(rem, language)} · {rem.startDate} → {rem.endDate}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${rem.isActive ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => void toggleMedicationReminderActive(rem.id, !rem.isActive)}
                >
                  {rem.isActive
                    ? language === 'bn'
                      ? 'বিরতি'
                      : 'Pause'
                    : language === 'bn'
                      ? 'পুনরায় চালু'
                      : 'Resume'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
