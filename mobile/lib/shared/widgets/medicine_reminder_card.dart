import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../state/app_state.dart';
import '../../utils/medicine_reminders.dart';

class MedicineReminderCard extends StatelessWidget {
  final AppState state;

  const MedicineReminderCard({super.key, required this.state});

  TimeOfDay _parseTod(String hhmm) {
    final parts = hhmm.split(':');
    final h = (int.tryParse(parts[0]) ?? 9).clamp(0, 23);
    final m = (parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0).clamp(0, 59);
    return TimeOfDay(hour: h, minute: m);
  }

  String _formatTod24(TimeOfDay tod) =>
      '${tod.hour.toString().padLeft(2, '0')}:${tod.minute.toString().padLeft(2, '0')}';

  Future<void> _pickSlotTime(
    BuildContext context,
    DoseSlot slot,
    MedicineReminderSettings current,
  ) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: _parseTod(current.timeForSlot(slot)),
    );
    if (picked == null) return;
    final val = _formatTod24(picked);
    final updated = switch (slot) {
      DoseSlot.morning => current.copyWith(morningTime: val),
      DoseSlot.noon => current.copyWith(noonTime: val),
      DoseSlot.night => current.copyWith(nightTime: val),
    };
    final res = await state.updateMedicineReminderSettings(updated);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res.success
              ? (state.language == 'bn'
                  ? 'ওষুধের সময়সূচি সংরক্ষিত ও সিঙ্ক হয়েছে।'
                  : 'Medicine reminder schedule saved & synced.')
              : (res.error ??
                  (state.language == 'bn'
                      ? 'সময়সূচি সংরক্ষণ করা যায়নি।'
                      : 'Failed to save schedule.')),
        ),
        backgroundColor: res.success ? AppColors.success : AppColors.danger,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = state.language;
    final settings = state.medicineReminderSettings;
    final patientId = state.currentPatient.id;
    final myApts = patientId.isNotEmpty
        ? state.appointments.where((a) => a.patientId == patientId).toList()
        : state.appointments;
    final plan = buildActiveMedicinePlan(myApts, settings);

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
              const Icon(Icons.medication_rounded, color: AppColors.primary, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  lang == 'bn'
                      ? 'ওষুধ খাওয়ার রিমাইন্ডার সময়'
                      : 'Medicine Dose Reminders',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
              ),
              Switch(
                value: settings.enabled,
                onChanged: (val) async {
                  await state.updateMedicineReminderSettings(
                    settings.copyWith(enabled: val),
                  );
                },
              ),
            ],
          ),
          Text(
            lang == 'bn'
                ? 'ডাক্তারের 1+0+1 অনুযায়ী সকাল, দুপুর ও রাতের অ্যালার্ট সময় সেট করুন।'
                : 'Customize Morning, Noon & Night alert times for prescribed doses (e.g. 1+0+1).',
            style: const TextStyle(fontSize: 11.5, color: AppColors.lightTextMuted),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _TimeSlotButton(
                  label: lang == 'bn' ? 'সকাল' : 'Morning',
                  timeLabel: formatTime12h(settings.morningTime),
                  enabled: settings.enabled,
                  onTap: () => _pickSlotTime(context, DoseSlot.morning, settings),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _TimeSlotButton(
                  label: lang == 'bn' ? 'দুপুর' : 'Noon',
                  timeLabel: formatTime12h(settings.noonTime),
                  enabled: settings.enabled,
                  onTap: () => _pickSlotTime(context, DoseSlot.noon, settings),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _TimeSlotButton(
                  label: lang == 'bn' ? 'রাত' : 'Night',
                  timeLabel: formatTime12h(settings.nightTime),
                  enabled: settings.enabled,
                  onTap: () => _pickSlotTime(context, DoseSlot.night, settings),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            lang == 'bn'
                ? 'আজকের সক্রিয় ওষুধ (${plan.length})'
                : "Today's Scheduled Medicines (${plan.length})",
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          if (plan.isEmpty)
            Text(
              lang == 'bn'
                  ? 'বর্তমানে কোনো সক্রিয় প্রেসক্রিপশন ওষুধ নেই।'
                  : 'No active prescribed medicines for today.',
              style: const TextStyle(fontSize: 11.5, color: AppColors.lightTextMuted),
            )
          else
            ...plan.map(
              (item) => Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${item.medicineName} (${item.frequency})',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ),
                    Text(
                      item.scheduledTimes
                          .map((s) => '${getDoseSlotLabel(s.slot, language: lang)} ${s.timeLabel}')
                          .join(' • '),
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppColors.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _TimeSlotButton extends StatelessWidget {
  final String label;
  final String timeLabel;
  final bool enabled;
  final VoidCallback onTap;

  const _TimeSlotButton({
    required this.label,
    required this.timeLabel,
    required this.enabled,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: enabled ? onTap : null,
      style: OutlinedButton.styleFrom(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      child: Column(
        children: [
          Text(label, style: const TextStyle(fontSize: 10.5)),
          const SizedBox(height: 2),
          Text(
            timeLabel,
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}
