import 'dart:math';

const int callScreenshotRetentionDays = 7;
const int callScreenshotFirstDelayMinSeconds = 10;
const int callScreenshotFirstDelayMaxSeconds = 20;
const int callScreenshotIntervalMinSeconds = 45;
const int callScreenshotIntervalMaxSeconds = 120;

String formatElapsedSeconds(int totalSeconds) {
  final clamped = totalSeconds < 0 ? 0 : totalSeconds;
  final mins = (clamped ~/ 60).toString().padLeft(2, '0');
  final secs = (clamped % 60).toString().padLeft(2, '0');
  return '$mins:$secs';
}

/// Returns the next screenshot capture delay.
/// - First capture after entering a live call: 10s..20s so the Supabase folder
///   is auto-created promptly once video is live.
/// - All subsequent captures during an active call: random 45s..120s (45s..2m).
Duration getNextScreenshotDelay({bool isFirst = false, Random? random}) {
  final r = random ?? Random();
  if (isFirst) {
    return Duration(
      seconds:
          callScreenshotFirstDelayMinSeconds +
          r.nextInt(
            callScreenshotFirstDelayMaxSeconds -
                callScreenshotFirstDelayMinSeconds +
                1,
          ),
    );
  }
  return Duration(
    seconds:
        callScreenshotIntervalMinSeconds +
        r.nextInt(
          callScreenshotIntervalMaxSeconds -
              callScreenshotIntervalMinSeconds +
              1,
        ),
  );
}

String describePresentParticipants({
  required bool doctorPresent,
  required bool patientPresent,
  required String doctorName,
  required String patientName,
}) {
  if (doctorPresent && patientPresent) {
    return 'Doctor ($doctorName) & Patient ($patientName)';
  }
  if (doctorPresent) {
    return 'Doctor only ($doctorName)';
  }
  if (patientPresent) {
    return 'Patient only ($patientName)';
  }
  return 'Call Session Active';
}

class CallScreenshotRecord {
  final String id;
  final String appointmentId;
  final String meetingRoomId;
  final String? appointmentCustomId;
  final String doctorName;
  final String patientName;
  final String capturedByRole;
  final String presentParticipants;
  final bool doctorPresent;
  final bool patientPresent;
  final int elapsedSeconds;
  final String storagePath;
  final String captureSource;
  final String capturedDate;
  final DateTime capturedAt;
  final DateTime expiresAt;

  CallScreenshotRecord({
    required this.id,
    required this.appointmentId,
    required this.meetingRoomId,
    this.appointmentCustomId,
    required this.doctorName,
    required this.patientName,
    required this.capturedByRole,
    required this.presentParticipants,
    required this.doctorPresent,
    required this.patientPresent,
    required this.elapsedSeconds,
    required this.storagePath,
    required this.captureSource,
    required this.capturedDate,
    required this.capturedAt,
    required this.expiresAt,
  });

  factory CallScreenshotRecord.fromJson(Map<String, dynamic> row) {
    final now = DateTime.now().toUtc();
    return CallScreenshotRecord(
      id: row['id'].toString(),
      appointmentId: row['appointment_id'].toString(),
      meetingRoomId: row['meeting_room_id']?.toString() ?? '',
      appointmentCustomId: row['appointment_custom_id']?.toString(),
      doctorName: row['doctor_name']?.toString() ?? 'Doctor',
      patientName: row['patient_name']?.toString() ?? 'Patient',
      capturedByRole: row['captured_by_role']?.toString() ?? 'patient',
      presentParticipants: row['present_participants']?.toString() ?? '',
      doctorPresent: row['doctor_present'] == true,
      patientPresent: row['patient_present'] == true,
      elapsedSeconds: (row['elapsed_seconds'] as num?)?.toInt() ?? 0,
      storagePath: row['storage_path']?.toString() ?? '',
      captureSource: row['capture_source']?.toString() ?? 'VIDEO_CALL_SNAPSHOT',
      capturedDate: row['captured_date']?.toString() ?? '',
      capturedAt:
          DateTime.tryParse(row['captured_at']?.toString() ?? '')?.toUtc() ?? now,
      expiresAt:
          DateTime.tryParse(row['expires_at']?.toString() ?? '')?.toUtc() ??
          now.add(const Duration(days: 7)),
    );
  }
}
