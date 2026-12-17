import 'package:flutter/services.dart';

import '../utils/medicine_reminders.dart';

class MedicineNotificationService {
  MedicineNotificationService._();

  static const MethodChannel _channel = MethodChannel('meetdoc/medicine_reminders');

  static Future<void> requestPermission() async {
    try {
      await _channel.invokeMethod<bool>('requestPermission');
    } on MissingPluginException {
      // No native platform implementation in unit tests or non-Android hosts
    } catch (_) {
      // Best-effort permission request
    }
  }

  static Future<void> syncDailyReminders({
    required List<PlannedMedicineItem> plan,
    required MedicineReminderSettings settings,
    String language = 'en',
  }) async {
    if (!settings.enabled || plan.isEmpty) {
      await cancelAll();
      return;
    }

    final slotMeds = <DoseSlot, List<PlannedMedicineItem>>{};
    for (final item in plan) {
      for (final slot in item.slots) {
        slotMeds.putIfAbsent(slot, () => []).add(item);
      }
    }

    final schedules = slotMeds.entries.map((entry) {
      final slot = entry.key;
      final meds = entry.value;
      final time24 = settings.timeForSlot(slot);
      final parts = time24.split(':');
      final hour = int.tryParse(parts[0]) ?? 9;
      final minute = parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0;
      final slotLabel = getDoseSlotLabel(slot, language: language);
      final medSummary = meds
          .map((m) => '${m.medicineName} (${m.dosage})')
          .join(', ');

      return {
        'requestCode': 9100 + slot.index,
        'hour': hour,
        'minute': minute,
        'title': language == 'bn'
            ? '$slotLabel ওষুধের সময় (${formatTime12h(time24)})'
            : '$slotLabel Medicine Reminder (${formatTime12h(time24)})',
        'body': language == 'bn'
            ? 'এখন ওষুধ নিন: $medSummary'
            : 'Time to take: $medSummary',
      };
    }).toList();

    try {
      await _channel.invokeMethod<void>('syncDailyReminders', {
        'schedules': schedules,
      });
    } on MissingPluginException {
      // Ignore in test environment
    } catch (_) {
      // Non-blocking native alarm sync
    }
  }

  static Future<void> showImmediateAlert({
    required int id,
    required String title,
    required String body,
  }) async {
    try {
      await _channel.invokeMethod<void>('showImmediateReminder', {
        'id': id,
        'title': title,
        'body': body,
      });
    } on MissingPluginException {
      // Ignore in test environment
    } catch (_) {
      // Non-blocking local notification
    }
  }

  static Future<void> cancelAll() async {
    try {
      await _channel.invokeMethod<void>('cancelAllReminders');
    } on MissingPluginException {
      // Ignore in test environment
    } catch (_) {
      // Non-blocking cancel
    }
  }
}
