class AuditSession {
  final String id;
  final String? customId;
  final String appointmentId;
  final String doctorName;
  final String patientName;
  final String startTime;
  final int durationMinutes;
  final String status; // 'ACTIVE' | 'ENDED' | 'PENDING'
  final String verifiedStatus; // 'VERIFIED' | 'UNVERIFIED'
  final String encryption;

  AuditSession({
    required this.id,
    this.customId,
    required this.appointmentId,
    required this.doctorName,
    required this.patientName,
    required this.startTime,
    required this.durationMinutes,
    required this.status,
    required this.verifiedStatus,
    this.encryption = 'E2EE (Simulated)',
  });
}

class AuditLogItem {
  final String id;
  final String action;
  final String actorName;
  final String actorRole;
  final String target;
  final String status;
  final String timestamp;

  AuditLogItem({
    required this.id,
    required this.action,
    required this.actorName,
    required this.actorRole,
    required this.target,
    required this.status,
    required this.timestamp,
  });
}
