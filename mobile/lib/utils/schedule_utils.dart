import 'dart:math';
import '../models/schedule.dart';

class ValidationResult {
  final bool isValid;
  final String? error;

  const ValidationResult({required this.isValid, this.error});

  static const valid = ValidationResult(isValid: true);
}

/// Converts "HH:mm" 24-hour time to minutes since midnight.
int timeToMinutes(String time) {
  if (time.isEmpty) return 0;
  final parts = time.split(':');
  if (parts.length < 2) return 0;
  final h = int.tryParse(parts[0]) ?? 0;
  final m = int.tryParse(parts[1]) ?? 0;
  return h * 60 + m;
}

/// Converts minutes since midnight back to "HH:mm" 24-hour time.
String minutesToTime(int mins) {
  final normalized = max(0, min(mins, 24 * 60 - 1));
  final h = normalized ~/ 60;
  final m = normalized % 60;
  return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}';
}

/// Formats "HH:mm" into a 12-hour AM/PM string (e.g. "10:00 AM", "1:30 PM").
String formatTime12Hour(String time) {
  if (time.isEmpty) return '';
  final parts = time.split(':');
  if (parts.length < 2) return time;
  final hour = int.tryParse(parts[0]) ?? 0;
  final minute = parts[1];
  final ampm = hour >= 12 ? 'PM' : 'AM';
  final displayHour = hour % 12 == 0 ? 12 : hour % 12;
  return '$displayHour:$minute $ampm';
}

/// Formats a time interval (e.g. "10:00 AM – 1:00 PM").
String formatInterval(TimeInterval interval) {
  return '${formatTime12Hour(interval.startTime)} – ${formatTime12Hour(interval.endTime)}';
}

/// Validates a single interval against constraints and ensures no collisions
/// with existing intervals for the same weekday.
ValidationResult validateInterval(
  String startTime,
  String endTime,
  List<TimeInterval> existingIntervals, {
  int ignoreIndex = -1,
}) {
  if (startTime.isEmpty || endTime.isEmpty) {
    return const ValidationResult(isValid: false, error: 'Start and end times are required.');
  }

  final startMins = timeToMinutes(startTime);
  final endMins = timeToMinutes(endTime);

  if (endMins <= startMins) {
    return const ValidationResult(
      isValid: false,
      error: 'End time must be strictly later than start time.',
    );
  }

  final duration = endMins - startMins;
  if (duration < 20) {
    return const ValidationResult(
      isValid: false,
      error: 'Interval duration must be at least 20 minutes to fit a consultation slot.',
    );
  }

  for (int i = 0; i < existingIntervals.length; i++) {
    if (i == ignoreIndex) continue;
    final other = existingIntervals[i];
    final otherStart = timeToMinutes(other.startTime);
    final otherEnd = timeToMinutes(other.endTime);

    // Overlap condition: max(start1, start2) < min(end1, end2)
    final overlapStart = max(startMins, otherStart);
    final overlapEnd = min(endMins, otherEnd);

    if (overlapStart < overlapEnd) {
      return ValidationResult(
        isValid: false,
        error:
            'Interval ($startTime–$endTime) overlaps with existing interval (${other.startTime}–${other.endTime}).',
      );
    }
  }

  return ValidationResult.valid;
}

/// Validates all intervals in a day's schedule.
ValidationResult validateDayIntervals(List<TimeInterval> intervals) {
  for (int i = 0; i < intervals.length; i++) {
    final item = intervals[i];
    final check = validateInterval(item.startTime, item.endTime, intervals, ignoreIndex: i);
    if (!check.isValid) return check;
  }
  return ValidationResult.valid;
}

/// Automatically generates strict 20-minute consultation slots inside availability intervals.
/// 
/// Rules:
/// - Every slot is exactly 20 minutes (per MeetDoc business rules).
/// - No partial appointments.
/// - No appointments cross interval boundaries.
/// - Slots are sorted chronologically and deduplicated.
List<String> generateSlotsForIntervals(List<TimeInterval> intervals) {
  if (intervals.isEmpty) return [];

  final sorted = List<TimeInterval>.from(intervals)
    ..sort((a, b) => timeToMinutes(a.startTime).compareTo(timeToMinutes(b.startTime)));

  final slotsSet = <String>{};

  for (final interval in sorted) {
    final startMins = timeToMinutes(interval.startTime);
    final endMins = timeToMinutes(interval.endTime);

    for (int t = startMins; t + 20 <= endMins; t += 20) {
      slotsSet.add(minutesToTime(t));
    }
  }

  final list = slotsSet.toList();
  list.sort((a, b) => timeToMinutes(a).compareTo(timeToMinutes(b)));
  return list;
}

