import '../models/models.dart';

enum DoseSlot { morning, noon, night }

class MedicineReminderSettings {
  final bool enabled;
  final String morningTime; // 24h HH:mm
  final String noonTime; // 24h HH:mm
  final String nightTime; // 24h HH:mm

  const MedicineReminderSettings({
    this.enabled = true,
    this.morningTime = '09:00',
    this.noonTime = '14:00',
    this.nightTime = '22:00',
  });

  static const defaults = MedicineReminderSettings();

  MedicineReminderSettings copyWith({
    bool? enabled,
    String? morningTime,
    String? noonTime,
    String? nightTime,
  }) {
    return MedicineReminderSettings(
      enabled: enabled ?? this.enabled,
      morningTime: morningTime ?? this.morningTime,
      noonTime: noonTime ?? this.noonTime,
      nightTime: nightTime ?? this.nightTime,
    );
  }

  Map<String, dynamic> toJson() => {
    'enabled': enabled,
    'morningTime': morningTime,
    'noonTime': noonTime,
    'nightTime': nightTime,
  };

  factory MedicineReminderSettings.fromMap(dynamic raw) {
    if (raw is! Map) return defaults;
    return MedicineReminderSettings(
      enabled: raw['enabled'] is bool ? raw['enabled'] as bool : defaults.enabled,
      morningTime: normalizeTimeHm(raw['morningTime'] ?? raw['morning_time'], defaults.morningTime),
      noonTime: normalizeTimeHm(raw['noonTime'] ?? raw['noon_time'], defaults.noonTime),
      nightTime: normalizeTimeHm(raw['nightTime'] ?? raw['night_time'], defaults.nightTime),
    );
  }

  String timeForSlot(DoseSlot slot) {
    switch (slot) {
      case DoseSlot.morning:
        return morningTime;
      case DoseSlot.noon:
        return noonTime;
      case DoseSlot.night:
        return nightTime;
    }
  }
}

class ScheduledDoseTime {
  final DoseSlot slot;
  final String time24;
  final String timeLabel;

  const ScheduledDoseTime({
    required this.slot,
    required this.time24,
    required this.timeLabel,
  });
}

class PlannedMedicineItem {
  final String key;
  final String appointmentId;
  final String medicineName;
  final String dosage;
  final String frequency;
  final String duration;
  final String instructions;
  final String doctorName;
  final String startDate;
  final String endDate;
  final List<DoseSlot> slots;
  final List<ScheduledDoseTime> scheduledTimes;

  const PlannedMedicineItem({
    required this.key,
    required this.appointmentId,
    required this.medicineName,
    required this.dosage,
    required this.frequency,
    required this.duration,
    required this.instructions,
    required this.doctorName,
    required this.startDate,
    required this.endDate,
    required this.slots,
    required this.scheduledTimes,
  });
}

String _normalizeNumericText(String input) {
  const bnToAscii = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9',
    '½': '0.5',
    '¼': '0.25',
    '¾': '0.75',
  };
  var out = input;
  bnToAscii.forEach((k, v) {
    out = out.replaceAll(k, v);
  });
  return out;
}

double _parseAmount(String token) {
  final cleaned = token.trim();
  if (cleaned.contains('/')) {
    final parts = cleaned.split('/');
    if (parts.length == 2) {
      final n = double.tryParse(parts[0]) ?? 0;
      final d = double.tryParse(parts[1]) ?? 0;
      if (d > 0) return n / d;
    }
  }
  return double.tryParse(cleaned) ?? 0;
}

String normalizeTimeHm(dynamic raw, String fallback) {
  if (raw is! String) return fallback;
  final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(raw.trim());
  if (m == null) return fallback;
  final h = int.tryParse(m.group(1)!) ?? -1;
  final min = int.tryParse(m.group(2)!) ?? -1;
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback;
  return '${h.toString().padLeft(2, '0')}:${min.toString().padLeft(2, '0')}';
}

String formatTime12h(String hhmm) {
  final norm = normalizeTimeHm(hhmm, '09:00');
  final parts = norm.split(':');
  final h = int.parse(parts[0]);
  final m = parts[1];
  final suffix = h >= 12 ? 'PM' : 'AM';
  final h12 = h % 12 == 0 ? 12 : h % 12;
  return '$h12:$m $suffix';
}

String getDoseSlotLabel(DoseSlot slot, {String language = 'en'}) {
  if (language == 'bn') {
    switch (slot) {
      case DoseSlot.morning:
        return 'সকাল';
      case DoseSlot.noon:
        return 'দুপুর';
      case DoseSlot.night:
        return 'রাত';
    }
  }
  switch (slot) {
    case DoseSlot.morning:
      return 'Morning';
    case DoseSlot.noon:
      return 'Noon';
    case DoseSlot.night:
      return 'Night';
  }
}

List<DoseSlot> parseMedicineDoseSlots(String frequency) {
  final norm = _normalizeNumericText(frequency).trim().toLowerCase();
  if (norm.isEmpty) return const [];

  final threeSlot = RegExp(
    r'(\d+(?:\.\d+)?|\d+\/\d+)\s*[+\-\s]\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*[+\-\s]\s*(\d+(?:\.\d+)?|\d+\/\d+)',
  ).firstMatch(norm);
  if (threeSlot != null) {
    final slots = <DoseSlot>[];
    if (_parseAmount(threeSlot.group(1)!) > 0) slots.add(DoseSlot.morning);
    if (_parseAmount(threeSlot.group(2)!) > 0) slots.add(DoseSlot.noon);
    if (_parseAmount(threeSlot.group(3)!) > 0) slots.add(DoseSlot.night);
    return slots;
  }

  final keywordSlots = <DoseSlot>[];
  if (RegExp(r'(morning|সকাল|breakfast|\bam\b)').hasMatch(norm)) {
    keywordSlots.add(DoseSlot.morning);
  }
  if (RegExp(r'(noon|afternoon|lunch|midday|দুপুর)').hasMatch(norm)) {
    keywordSlots.add(DoseSlot.noon);
  }
  if (RegExp(r'(night|bedtime|dinner|sleep|\bhs\b|রাত)').hasMatch(norm)) {
    keywordSlots.add(DoseSlot.night);
  }
  if (keywordSlots.isNotEmpty) return keywordSlots;

  if (RegExp(r'(3\s*times|three\s*times|thrice|\btds\b|\btid\b|3\s*বার)').hasMatch(norm)) {
    return const [DoseSlot.morning, DoseSlot.noon, DoseSlot.night];
  }
  if (RegExp(r'(2\s*times|twice|\bbd\b|\bbid\b|2\s*বার)').hasMatch(norm)) {
    return const [DoseSlot.morning, DoseSlot.night];
  }
  if (RegExp(r'(1\s*time|once|\bod\b|\bqd\b|daily|1\s*বার)').hasMatch(norm)) {
    return const [DoseSlot.morning];
  }
  return const [];
}

int parseMedicineDurationDays(String? duration) {
  final norm = _normalizeNumericText(duration ?? '').trim().toLowerCase();
  if (norm.isEmpty) return 7;
  if (RegExp(r'(ongoing|continue|indefinite|চলমান)').hasMatch(norm)) return 3650;
  final m = RegExp(r'(\d+)').firstMatch(norm);
  if (m == null) return 7;
  final n = int.parse(m.group(1)!).clamp(1, 3650);
  if (RegExp(r'(week|সপ্তাহ)').hasMatch(norm)) return n * 7;
  if (RegExp(r'(month|মাস)').hasMatch(norm)) return n * 30;
  return n;
}

String _addDaysIso(String isoDate, int offsetDays) {
  final parts = isoDate.split('-').map((e) => int.tryParse(e) ?? 1).toList();
  final dt = DateTime.utc(
    parts.isNotEmpty ? parts[0] : 2026,
    parts.length > 1 ? parts[1] : 1,
    (parts.length > 2 ? parts[2] : 1) + offsetDays,
  );
  return dt.toIso8601String().substring(0, 10);
}

String formatLocalDateIso(DateTime dt) {
  final y = dt.year.toString().padLeft(4, '0');
  final m = dt.month.toString().padLeft(2, '0');
  final d = dt.day.toString().padLeft(2, '0');
  return '$y-$m-$d';
}

String formatLocalHm(DateTime dt) {
  final h = dt.hour.toString().padLeft(2, '0');
  final m = dt.minute.toString().padLeft(2, '0');
  return '$h:$m';
}

List<PlannedMedicineItem> buildActiveMedicinePlan(
  List<Appointment> appointments,
  MedicineReminderSettings settings, {
  String? todayIso,
}) {
  final activeDate = todayIso ?? formatLocalDateIso(DateTime.now());
  final items = <PlannedMedicineItem>[];

  for (final apt in appointments) {
    if (apt.status == 'CANCELLED' || apt.status == 'NO_SHOW') continue;
    final meds = apt.prescription?.medicines ?? const <PrescriptionItem>[];
    if (meds.isEmpty) continue;

    for (final med in meds) {
      final slots = parseMedicineDoseSlots(med.frequency);
      if (slots.isEmpty) continue;
      final days = parseMedicineDurationDays(med.duration);
      final endDate = _addDaysIso(apt.date, days - 1);
      if (activeDate.compareTo(apt.date) < 0 || activeDate.compareTo(endDate) > 0) {
        continue;
      }

      items.add(
        PlannedMedicineItem(
          key: '${apt.id}|${med.name}',
          appointmentId: apt.id,
          medicineName: med.name,
          dosage: med.dosage.isNotEmpty ? med.dosage : '1 dose',
          frequency: med.frequency,
          duration: med.duration.isNotEmpty ? med.duration : '$days days',
          instructions: med.instructions,
          doctorName: apt.doctorName,
          startDate: apt.date,
          endDate: endDate,
          slots: slots,
          scheduledTimes: slots
              .map(
                (slot) => ScheduledDoseTime(
                  slot: slot,
                  time24: settings.timeForSlot(slot),
                  timeLabel: formatTime12h(settings.timeForSlot(slot)),
                ),
              )
              .toList(),
        ),
      );
    }
  }
  return items;
}

class DueMedicineAlertResult {
  final List<NotificationItem> notifications;
  final List<String> newlyTriggeredKeys;

  const DueMedicineAlertResult({
    required this.notifications,
    required this.newlyTriggeredKeys,
  });
}

DueMedicineAlertResult findDueMedicineReminders({
  required List<Appointment> appointments,
  required MedicineReminderSettings settings,
  required String recipientId,
  required Set<String> triggeredKeys,
  DateTime? now,
}) {
  if (!settings.enabled || recipientId.isEmpty) {
    return const DueMedicineAlertResult(notifications: [], newlyTriggeredKeys: []);
  }
  final current = now ?? DateTime.now();
  final dateIso = formatLocalDateIso(current);
  final hhmm = formatLocalHm(current);
  final plan = buildActiveMedicinePlan(appointments, settings, todayIso: dateIso);
  final notifications = <NotificationItem>[];
  final keys = <String>[];

  for (final item in plan) {
    for (final st in item.scheduledTimes) {
      if (hhmm.compareTo(st.time24) < 0) continue;
      final doseKey = 'med:${item.appointmentId}:${item.medicineName}:$dateIso:${st.slot.name}';
      if (triggeredKeys.contains(doseKey)) continue;

      final slotEn = getDoseSlotLabel(st.slot, language: 'en');
      final slotBn = getDoseSlotLabel(st.slot, language: 'bn');
      final instr = item.instructions.isNotEmpty ? ' ${item.instructions}.' : '';
      keys.add(doseKey);
      notifications.add(
        NotificationItem(
          id: doseKey,
          recipientRole: 'patient',
          recipientId: recipientId,
          title: 'Medicine Reminder: ${item.medicineName} ($slotEn)',
          titleBn: 'ওষুধের সময়: ${item.medicineName} ($slotBn)',
          message:
              'Time for your ${slotEn.toLowerCase()} dose (${st.timeLabel}): ${item.medicineName} — ${item.dosage} (${item.frequency}).$instr Prescribed by ${item.doctorName}.',
          messageBn:
              '$slotBn (${st.timeLabel}) ওষুধ সেবনের সময় হয়েছে: ${item.medicineName} — ${item.dosage} (${item.frequency})।$instr চিকিৎসক: ${item.doctorName}।',
          timestamp: current.toIso8601String(),
          read: false,
          category: 'reminder',
          link: '/patient/notifications',
        ),
      );
    }
  }
  return DueMedicineAlertResult(notifications: notifications, newlyTriggeredKeys: keys);
}
