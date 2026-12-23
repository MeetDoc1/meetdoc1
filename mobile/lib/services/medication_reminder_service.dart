import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../models/medication_reminder.dart';
import '../utils/medication_schedule_parser.dart';

class MedicationReminderService {
  static const _channel = MethodChannel('meetdoc/medication_reminders');

  static Future<void> syncReminders({
    required List<MedicationReminder> reminders,
    required bool enabled,
    required String morningTime,
    required String noonTime,
    required String nightTime,
    String language = 'en',
  }) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      if (!enabled) {
        await _channel.invokeMethod('cancelAll');
        return;
      }
      final alarms = expandUpcomingMedicationAlarms(
        reminders: reminders,
        enabled: enabled,
        morningTime: morningTime,
        noonTime: noonTime,
        nightTime: nightTime,
        language: language,
      );
      await _channel.invokeMethod('syncReminders', {
        'alarms': alarms.map((a) => a.toMap()).toList(),
      });
    } on MissingPluginException {
      // Safe no-op on test/desktop hosts
    } catch (e) {
      debugPrint('[MedicationReminderService] sync notice: $e');
    }
  }

  static Future<void> cancelAll() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _channel.invokeMethod('cancelAll');
    } on MissingPluginException {
      // Safe no-op on test/desktop hosts
    } catch (_) {}
  }

  static Future<bool> triggerTestAlert({
    required String title,
    required String body,
  }) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return false;
    try {
      await _channel.invokeMethod('triggerTestAlert', {
        'title': title,
        'body': body,
      });
      return true;
    } on MissingPluginException {
      return false;
    } catch (e) {
      debugPrint('[MedicationReminderService] test alert notice: $e');
      return false;
    }
  }
}
