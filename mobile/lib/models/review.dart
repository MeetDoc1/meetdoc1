class ReviewItem {
  final String id;
  final String? customId;
  final String appointmentId;
  final String? appointmentCustomId;
  final String patientId;
  final String patientName;
  final String doctorId;
  final String doctorName;
  final double rating;
  final String comment;
  final String? commentBn;
  final String date;
  String status; // 'visible' | 'hidden' | 'under_review'
  String? response;

  ReviewItem({
    required this.id,
    this.customId,
    required this.appointmentId,
    this.appointmentCustomId,
    required this.patientId,
    required this.patientName,
    required this.doctorId,
    required this.doctorName,
    required this.rating,
    required this.comment,
    this.commentBn,
    required this.date,
    this.status = 'visible',
    this.response,
  });
}

class DisputeItem {
  final String id;
  final String? customId;
  final String appointmentId;
  final String? appointmentCustomId;
  final String patientId;
  final String patientName;
  final String doctorId;
  final String doctorName;
  final String reason;
  String status; // 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'REJECTED'
  final String createdAt;
  String? resolutionNotes;
  bool? refundGranted;

  DisputeItem({
    required this.id,
    this.customId,
    required this.appointmentId,
    this.appointmentCustomId,
    required this.patientId,
    required this.patientName,
    required this.doctorId,
    required this.doctorName,
    required this.reason,
    this.status = 'OPEN',
    required this.createdAt,
    this.resolutionNotes,
    this.refundGranted,
  });
}

