class RecordInterpretation {
  final String summary;
  final String summaryBn;
  final List<String> findings;
  final List<String> findingsBn;
  final List<Map<String, String>> medicines;

  RecordInterpretation({
    required this.summary,
    required this.summaryBn,
    required this.findings,
    required this.findingsBn,
    this.medicines = const [],
  });

  Map<String, dynamic> toJson() => {
        'summary': summary,
        'summaryBn': summaryBn,
        'findings': findings,
        'findingsBn': findingsBn,
        'medicines': medicines,
      };
}

class MedicalRecordItem {
  final String id;
  final String? customId;
  final String patientId;
  final String? doctorId;
  final String? appointmentId;
  final String? appointmentCustomId;
  final String title;
  final String titleBn;
  final String type; // 'Prescription' | 'Lab Report' | 'Imaging' | 'Clinical Summary'
  final String doctorName;
  final String date;
  final String fileName;
  final String fileSize;
  final String? fileUrl;
  final RecordInterpretation? interpretation;

  MedicalRecordItem({
    required this.id,
    this.customId,
    required this.patientId,
    this.doctorId,
    this.appointmentId,
    this.appointmentCustomId,
    required this.title,
    required this.titleBn,
    required this.type,
    required this.doctorName,
    required this.date,
    required this.fileName,
    required this.fileSize,
    this.fileUrl,
    this.interpretation,
  });
}
