import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../models/medication_reminder.dart';
import '../../state/app_state.dart';
import '../../utils/medication_schedule_parser.dart';

class MedicationReminderSettingsCard extends StatefulWidget {
  final AppState state;

  const MedicationReminderSettingsCard({super.key, required this.state});

  @override
  State<MedicationReminderSettingsCard> createState() =>
      _MedicationReminderSettingsCardState();
}

class _MedicationReminderSettingsCardState
    extends State<MedicationReminderSettingsCard> {
  late bool _enabled;
  late String _morningTime;
  late String _noonTime;
  late String _nightTime;
  bool _saving = false;

  late bool _syncedEnabled;
  late String _syncedMorning;
  late String _syncedNoon;
  late String _syncedNight;

  @override
  void initState() {
    super.initState();
    _syncFromState();
  }

  @override
  void didUpdateWidget(covariant MedicationReminderSettingsCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.state.medicationRemindersEnabled != _syncedEnabled ||
        widget.state.reminderMorningTime != _syncedMorning ||
        widget.state.reminderNoonTime != _syncedNoon ||
        widget.state.reminderNightTime != _syncedNight) {
      _syncFromState();
    }
  }

  void _syncFromState() {
    _syncedEnabled = widget.state.medicationRemindersEnabled;
    _syncedMorning = widget.state.reminderMorningTime;
    _syncedNoon = widget.state.reminderNoonTime;
    _syncedNight = widget.state.reminderNightTime;
    _enabled = _syncedEnabled;
    _morningTime = _syncedMorning;
    _noonTime = _syncedNoon;
    _nightTime = _syncedNight;
  }

  Future<void> _pickTime({
    required String current,
    required ValueChanged<String> onSelected,
  }) async {
    final parts = current.split(':');
    final initial = TimeOfDay(
      hour: int.tryParse(parts.first) ?? 10,
      minute: parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0,
    );
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked == null) return;
    final formatted =
        '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
    setState(() => onSelected(formatted));
  }

  Future<void> _savePreferences() async {
    setState(() => _saving = true);
    final res = await widget.state.updateMedicationReminderPreferences(
      enabled: _enabled,
      morningTime: _morningTime,
      noonTime: _noonTime,
      nightTime: _nightTime,
    );
    if (!mounted) return;
    setState(() => _saving = false);
    final isBn = widget.state.language == 'bn';
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.success
              ? (isBn
                  ? 'ওষুধের রিমাইন্ডার সময় সংরক্ষিত হয়েছে!'
                  : 'Pill reminder times saved to Supabase!')
              : (res.error ??
                  (isBn
                      ? 'রিমাইন্ডার সময় সংরক্ষণ করা যায়নি।'
                      : 'Failed to save reminder times.')),
        ),
        backgroundColor: res.success ? AppColors.success : AppColors.danger,
      ),
    );
  }

  Future<void> _triggerTestAlert() async {
    final isBn = widget.state.language == 'bn';
    final sent = await widget.state.triggerTestMedicationAlert();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          sent
              ? (isBn
                  ? 'আপনার ফোনের নোটিফিকেশন প্যানেলে রিমাইন্ডার অ্যালার্ট পাঠানো হয়েছে!'
                  : 'Pill reminder alert triggered in your phone notification panel!')
              : (isBn
                  ? 'নোটিফিকেশন টেস্ট শুধু অ্যান্ড্রয়েড ডিভাইসে উপলব্ধ।'
                  : 'Notification test is available on Android devices.'),
        ),
        backgroundColor: sent ? AppColors.primary : Colors.orange,
      ),
    );
  }

  String _formatSlotsSummary(MedicationReminder rem, String lang) {
    final parts = <String>[];
    if (rem.morningDose) {
      parts.add(
        '${lang == 'bn' ? 'সকাল' : 'Morning'} (${formatReminderTime12h(rem.morningTime, language: lang)})',
      );
    }
    if (rem.noonDose) {
      parts.add(
        '${lang == 'bn' ? 'দুপুর' : 'Noon'} (${formatReminderTime12h(rem.noonTime, language: lang)})',
      );
    }
    if (rem.nightDose) {
      parts.add(
        '${lang == 'bn' ? 'রাত' : 'Night'} (${formatReminderTime12h(rem.nightTime, language: lang)})',
      );
    }
    return parts.join(' • ');
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final uid = widget.state.authUserId;
    final myReminders = uid == null
        ? <MedicationReminder>[]
        : widget.state.medicationReminders
              .where((r) => r.patientUserId == uid)
              .toList();

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Theme.of(context).cardTheme.color,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.lightBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.alarm_rounded, color: AppColors.primary, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  lang == 'bn'
                      ? 'ওষুধ খাওয়ার রিমাইন্ডার সময়সূচী'
                      : 'Medication Pill Reminder Times',
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                  ),
                ),
              ),
              Switch(
                value: _enabled,
                onChanged: (v) => setState(() => _enabled = v),
              ),
            ],
          ),
          Text(
            lang == 'bn'
                ? '১+০+১ বা ১+১+১ প্রেসক্রিপশনের জন্য ডিফল্ট সময় সেট করুন এবং যেকোনো সময় পরিবর্তন করুন।'
                : 'Default times for prescribed doses (e.g., 1+0+1 rings Morning & Night). Customize anytime — synced to Supabase.',
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.lightTextMuted,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _TimeSlotButton(
                  label: lang == 'bn' ? 'সকাল' : 'Morning',
                  time12h: formatReminderTime12h(_morningTime, language: lang),
                  enabled: _enabled,
                  onTap: () => _pickTime(
                    current: _morningTime,
                    onSelected: (v) => _morningTime = v,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _TimeSlotButton(
                  label: lang == 'bn' ? 'দুপুর' : 'Noon',
                  time12h: formatReminderTime12h(_noonTime, language: lang),
                  enabled: _enabled,
                  onTap: () => _pickTime(
                    current: _noonTime,
                    onSelected: (v) => _noonTime = v,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _TimeSlotButton(
                  label: lang == 'bn' ? 'রাত' : 'Night',
                  time12h: formatReminderTime12h(_nightTime, language: lang),
                  enabled: _enabled,
                  onTap: () => _pickTime(
                    current: _nightTime,
                    onSelected: (v) => _nightTime = v,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                    elevation: 0,
                    minimumSize: const Size(48, 48),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  onPressed: _saving ? null : _savePreferences,
                  child: Text(
                    _saving
                        ? (lang == 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...')
                        : (lang == 'bn' ? 'সময় সংরক্ষণ করুন' : 'Save Times'),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: () {
                  setState(() {
                    _enabled = true;
                    _morningTime = '10:00';
                    _noonTime = '14:00';
                    _nightTime = '20:00';
                  });
                },
                child: Text(lang == 'bn' ? 'ডিফল্ট' : 'Defaults'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              icon: const Icon(Icons.notifications_active_outlined, size: 18),
              label: Text(
                lang == 'bn' ? 'টেস্ট রিং ও নোটিফিকেশন পাঠান' : 'Test Pill Ring Alert',
              ),
              onPressed: _triggerTestAlert,
            ),
          ),
          if (myReminders.isNotEmpty) ...[
            const Divider(height: 22),
            Text(
              lang == 'bn'
                  ? 'সক্রিয় ওষুধের রিমাইন্ডার (${myReminders.length})'
                  : 'Active Prescribed Pill Schedules (${myReminders.length})',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
            ),
            const SizedBox(height: 8),
            ...myReminders.map(
              (rem) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.lightCardAlt,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${rem.medicineName} (${rem.frequency})',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _formatSlotsSummary(rem, lang),
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppColors.primary,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          Text(
                            '${rem.startDate} → ${rem.endDate}',
                            style: const TextStyle(
                              fontSize: 10,
                              color: AppColors.lightTextMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Switch(
                      value: rem.isActive,
                      onChanged: (v) =>
                          widget.state.toggleMedicationReminderActive(rem.id, v),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _TimeSlotButton extends StatelessWidget {
  final String label;
  final String time12h;
  final bool enabled;
  final VoidCallback onTap;

  const _TimeSlotButton({
    required this.label,
    required this.time12h,
    required this.enabled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: enabled ? onTap : null,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(
          color: enabled
              ? AppColors.primary.withValues(alpha: 0.08)
              : AppColors.lightCardAlt,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: enabled
                ? AppColors.primary.withValues(alpha: 0.35)
                : AppColors.lightBorder,
          ),
        ),
        child: Column(
          children: [
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                color: AppColors.lightTextMuted,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              time12h,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: enabled ? AppColors.primary : AppColors.lightTextMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
