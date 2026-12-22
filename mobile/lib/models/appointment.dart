class PrescriptionItem {
  final String name;
  final String dosage;
  final String frequency;
  final String duration;
  final String instructions;
  final String? instructionsBn;

  PrescriptionItem({
    required this.name,
    required this.dosage,
    required this.frequency,
    required this.duration,
    required this.instructions,
    this.instructionsBn,
  });

  Map<String, dynamic> toJson() => {
        'name': name,
        'dosage': dosage,
        'frequency': frequency,
        'duration': duration,
        'instructions': instructions,
        if (instructionsBn != null) 'instructionsBn': instructionsBn,
      };

  factory PrescriptionItem.fromJson(Map<String, dynamic> json) => PrescriptionItem(
        name: json['name']?.toString() ?? '',
        dosage: json['dosage']?.toString() ?? '',
        frequency: json['frequency']?.toString() ?? '',
        duration: json['duration']?.toString() ?? '',
        instructions: json['instructions']?.toString() ?? '',
        instructionsBn: json['instructionsBn']?.toString(),
      );
}

class DigitalPrescription {
  final String diagnosis;
  final List<PrescriptionItem> medicines;
  final String advice;
  final String? followUpDate;

  DigitalPrescription({
    required this.diagnosis,
    required this.medicines,
    required this.advice,
    this.followUpDate,
  });

  Map<String, dynamic> toJson() => {
        'diagnosis': diagnosis,
        'advice': advice,
        if (followUpDate != null) 'followUpDate': followUpDate,
        'medicines': medicines.map((m) => m.toJson()).toList(),
      };

  factory DigitalPrescription.fromJson(Map<String, dynamic> json) => DigitalPrescription(
        diagnosis: json['diagnosis']?.toString() ?? '',
        advice: json['advice']?.toString() ?? '',
        followUpDate: json['followUpDate']?.toString(),
        medicines: ((json['medicines'] as List?) ?? [])
            .whereType<Map>()
            .map((e) => PrescriptionItem.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
      );
}

class Appointment {
  /// PostgreSQL public.appointments.id UUID
  final String id;
  final String? customId;
  final String patientId;
  final String? patientCustomId;
  final String patientName;
  final String patientNameBn;
  final String patientPhone;
  final String doctorId;
  final String? doctorCustomId;
  final String doctorName;
  final String doctorNameBn;
  final String doctorSpecialty;
  final String doctorSpecialtyBn;
  String date; // YYYY-MM-DD
  String time; // HH:mm
  final int durationMinutes;
  final int consultationFee;
  final int doctorShare;
  final int platformFee;
  int? reschedulingFee;
  String status; // 'PENDING' | 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'RESCHEDULED' | 'NO_SHOW'
  String paymentStatus; // 'PAID' | 'REFUNDED' | 'CREDITED' | 'PENDING'
  final String reasonForVisit;
  final List<String> symptoms;
  String? notes;
  DigitalPrescription? prescription;
  final String createdAt;
  String? cancelledAt;
  String? cancellationReason;
  String? rescheduledFromId;
  final String meetingRoomId;
  bool doctorInCall;
  bool patientInCall;
  bool doctorEverJoined;
  bool patientEverJoined;
  bool callClosed;
  DateTime? callLastHeartbeatAt;
  DateTime? callStartedAt;
  bool isDelayed;
  int delayMinutes;
  String? delayReason;
  String? originalDate;
  String? originalTime;
  bool delayInGracePeriod;
  bool delayOverflow;

  Appointment({
    required this.id,
    this.customId,
    required this.patientId,
    this.patientCustomId,
    required this.patientName,
    required this.patientNameBn,
    required this.patientPhone,
    required this.doctorId,
    this.doctorCustomId,
    required this.doctorName,
    required this.doctorNameBn,
    required this.doctorSpecialty,
    required this.doctorSpecialtyBn,
    required this.date,
    required this.time,
    this.durationMinutes = 20,
    required this.consultationFee,
    required this.doctorShare,
    required this.platformFee,
    this.reschedulingFee,
    required this.status,
    required this.paymentStatus,
    required this.reasonForVisit,
    this.symptoms = const [],
    this.notes,
    this.prescription,
    required this.createdAt,
    this.cancelledAt,
    this.cancellationReason,
    this.rescheduledFromId,
    required this.meetingRoomId,
    this.doctorInCall = false,
    this.patientInCall = false,
    this.doctorEverJoined = false,
    this.patientEverJoined = false,
    this.callClosed = false,
    this.callLastHeartbeatAt,
    this.callStartedAt,
    this.isDelayed = false,
    this.delayMinutes = 0,
    this.delayReason,
    this.originalDate,
    this.originalTime,
    this.delayInGracePeriod = false,
    this.delayOverflow = false,
  });
}
