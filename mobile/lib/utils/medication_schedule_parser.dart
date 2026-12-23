import '../models/medication_reminder.dart';

class ParsedMedicationSchedule {
  final bool morningDose;
  final bool noonDose;
  final bool nightDose;
  final int durationDays;

  const ParsedMedicationSchedule({
    required this.morningDose,
    required this.noonDose,
    required this.nightDose,
    required this.durationDays,
  });
}

class ScheduledMedicationAlarm {
  final int id;
  final int triggerAtMillis;
  final String title;
  final String body;

  const ScheduledMedicationAlarm({
    required this.id,
    required this.triggerAtMillis,
    required this.title,
    required this.body,
  });

  Map<String, dynamic> toMap() => {
        'id': id,
        'triggerAtMillis': triggerAtMillis,
        'title': title,
        'body': body,
      };
}

final RegExp _hhMmRegex = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$');

bool isValidReminderTime(String value) => _hhMmRegex.hasMatch(value.trim());

String normalizeReminderTime(String? value, String fallback) {
  final trimmed = (value ?? '').trim();
  return isValidReminderTime(trimmed) ? trimmed : fallback;
}

String _toBanglaDigits(String input) {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return input.replaceAllMapped(
    RegExp(r'\d'),
    (m) => digits[int.parse(m.group(0)!)],
  );
}

String formatReminderTime12h(String hhmm, {String language = 'en'}) {
  final match = _hhMmRegex.firstMatch(hhmm.trim());
  if (match == null) return hhmm;
  final h24 = int.parse(match.group(1)!);
  final mins = match.group(2)!;
  final isBn = language == 'bn';
  final period = h24 >= 12 ? (isBn ? 'পিএম' : 'PM') : (isBn ? 'এএম' : 'AM');
  final h12 = h24 % 12 == 0 ? 12 : h24 % 12;
  final formatted = '$h12:$mins';
  return '${isBn ? _toBanglaDigits(formatted) : formatted} $period';
}

/// Parses frequencies like "1+0+1", "1-0-1 (After meals)", "1+1+1", "Twice daily"
/// and durations like "5 days", "2 weeks", "1 month".
ParsedMedicationSchedule parseMedicationSchedule(
  String? frequency,
  String? duration,
) {
  final freq = (frequency ?? '').trim().toLowerCase();
  final dur = (duration ?? '').trim().toLowerCase();

  bool morningDose = false;
  bool noonDose = false;
  bool nightDose = false;

  final triplet = RegExp(
    r'(\d+)\s*[+-]\s*(\d+)\s*[+-]\s*(\d+)',
  ).firstMatch(freq);

  if (triplet != null) {
    morningDose = (int.tryParse(triplet.group(1) ?? '0') ?? 0) > 0;
    noonDose = (int.tryParse(triplet.group(2) ?? '0') ?? 0) > 0;
    nightDose = (int.tryParse(triplet.group(3) ?? '0') ?? 0) > 0;
  } else if (RegExp(
    r'(twice|2\s*times|two\s*times|\bbd\b|bid|morning.*night)',
  ).hasMatch(freq)) {
    morningDose = true;
    nightDose = true;
  } else if (RegExp(
    r'(thrice|three\s*times|3\s*times|\btds\b|\btid\b)',
  ).hasMatch(freq)) {
    morningDose = true;
    noonDose = true;
    nightDose = true;
  } else if (RegExp(r'(bedtime|night|\bhs\b|evening)').hasMatch(freq)) {
    nightDose = true;
  } else if (RegExp(r'(noon|afternoon|lunch)').hasMatch(freq)) {
    noonDose = true;
  } else if (RegExp(r'(once|daily|morning|\bod\b|\bqd\b)').hasMatch(freq)) {
    morningDose = true;
  }

  int durationDays = 7;
  final numMatch = RegExp(r'(\d+)').firstMatch(dur);
  if (numMatch != null) {
    final raw = int.tryParse(numMatch.group(1) ?? '');
    if (raw != null && raw > 0) {
      durationDays = raw;
      if (dur.contains('week')) {
        durationDays *= 7;
      } else if (dur.contains('month')) {
        durationDays *= 30;
      }
      durationDays = durationDays.clamp(1, 365);
    }
  }

  return ParsedMedicationSchedule(
    morningDose: morningDose,
    noonDose: noonDose,
    nightDose: nightDose,
    durationDays: durationDays,
  );
}

int _stableAlarmId(String reminderId, String dateIso, String slot) {
  final key = '$reminderId|$dateIso|$slot';
  var hash = 2166136261;
  for (final code in key.codeUnits) {
    hash ^= code;
    hash = (hash * 16777619) & 0x7fffffff;
  }
  return (hash % 200000000) + 1000;
}

/// Expands active [reminders] into concrete upcoming device alarms over the next
/// [horizonDays] days using the user's preferred local wall-clock times.
List<ScheduledMedicationAlarm> expandUpcomingMedicationAlarms({
  required Iterable<MedicationReminder> reminders,
  required bool enabled,
  required String morningTime,
  required String noonTime,
  required String nightTime,
  String language = 'en',
  DateTime? nowLocal,
  int horizonDays = 7,
}) {
  if (!enabled) return const [];
  final now = nowLocal ?? DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final horizonEnd = today.add(Duration(days: horizonDays));
  final alarms = <ScheduledMedicationAlarm>[];

  final safeMorning = normalizeReminderTime(morningTime, '10:00');
  final safeNoon = normalizeReminderTime(noonTime, '14:00');
  final safeNight = normalizeReminderTime(nightTime, '20:00');

  for (final r in reminders) {
    if (!r.isActive) continue;
    final start = DateTime.tryParse(r.startDate);
    final end = DateTime.tryParse(r.endDate);
    if (start == null || end == null) continue;

    final startDay = DateTime(start.year, start.month, start.day);
    final endDay = DateTime(end.year, end.month, end.day);

    final effectiveStart = startDay.isAfter(today) ? startDay : today;
    final effectiveEnd = endDay.isBefore(horizonEnd) ? endDay : horizonEnd;
    if (effectiveStart.isAfter(effectiveEnd)) continue;

    final isBn = language == 'bn';
    final slots = <({String key, String label, String hhmm, bool enabled})>[
      (key: 'morning', label: isBn ? 'সকাল' : 'Morning', hhmm: safeMorning, enabled: r.morningDose),
      (key: 'noon', label: isBn ? 'দুপুর' : 'Noon', hhmm: safeNoon, enabled: r.noonDose),
      (key: 'night', label: isBn ? 'রাত' : 'Night', hhmm: safeNight, enabled: r.nightDose),
    ];

    for (var day = effectiveStart;
        !day.isAfter(effectiveEnd);
        day = day.add(const Duration(days: 1))) {
      final dateIso =
          '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

      for (final slot in slots) {
        if (!slot.enabled) continue;
        final parts = slot.hhmm.split(':');
        if (parts.length != 2) continue;
        final hour = int.tryParse(parts[0]) ?? 10;
        final minute = int.tryParse(parts[1]) ?? 0;
        final trigger = DateTime(day.year, day.month, day.day, hour, minute);
        if (!trigger.isAfter(now)) continue;

        final dosageSuffix = r.dosage.trim().isNotEmpty ? ' (${r.dosage.trim()})' : '';
        final note = r.instructions.trim().isNotEmpty
            ? r.instructions.trim()
            : (isBn
                ? 'চিকিৎসকের নির্দেশনা অনুসরণ করুন।'
                : 'Follow your doctor\'s prescription.');
        final timeStr = formatReminderTime12h(slot.hhmm, language: language);
        alarms.add(
          ScheduledMedicationAlarm(
            id: _stableAlarmId(r.id, dateIso, slot.key),
            triggerAtMillis: trigger.millisecondsSinceEpoch,
            title: isBn
                ? '${slot.label} ওষুধের রিমাইন্ডার: ${r.medicineName}'
                : '${slot.label} Pill Reminder: ${r.medicineName}',
            body: isBn
                ? '${r.medicineName}$dosageSuffix সেবনের সময় ($timeStr)। $note'
                : 'Time ($timeStr) to take ${r.medicineName}$dosageSuffix. $note',
          ),
        );
      }
    }
  }

  alarms.sort((a, b) => a.triggerAtMillis.compareTo(b.triggerAtMillis));
  return alarms;
}
