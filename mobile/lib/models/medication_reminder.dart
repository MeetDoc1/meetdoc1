class MedicationReminder {
  final String id;
  final String appointmentId;
  final String patientId;
  final String patientUserId;
  final String? doctorId;
  final String doctorName;
  final String medicineName;
  final String dosage;
  final String frequency;
  final String instructions;
  final String? instructionsBn;
  final bool morningDose;
  final bool noonDose;
  final bool nightDose;
  final String morningTime;
  final String noonTime;
  final String nightTime;
  final String startDate;
  final int durationDays;
  final String endDate;
  bool isActive;
  final String createdAt;

  MedicationReminder({
    required this.id,
    required this.appointmentId,
    required this.patientId,
    required this.patientUserId,
    this.doctorId,
    required this.doctorName,
    required this.medicineName,
    required this.dosage,
    required this.frequency,
    required this.instructions,
    this.instructionsBn,
    required this.morningDose,
    required this.noonDose,
    required this.nightDose,
    required this.morningTime,
    required this.noonTime,
    required this.nightTime,
    required this.startDate,
    required this.durationDays,
    required this.endDate,
    required this.isActive,
    required this.createdAt,
  });
}
