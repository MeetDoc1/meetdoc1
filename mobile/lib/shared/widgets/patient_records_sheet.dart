import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/theme/app_theme.dart';
import '../../models/models.dart';
import '../../state/app_state.dart';

/// Displays detailed metadata, clinical interpretation, prescribed medicines,
/// and cloud vault link for a single medical record.
Future<void> showMedicalRecordDetailDialog(
  BuildContext context,
  AppState state,
  MedicalRecordItem record,
) async {
  await showDialog<void>(
    context: context,
    builder: (ctx) {
      final interp = record.interpretation;
      return AlertDialog(
        title: Text(
          record.title,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
        ),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${record.type} • ${record.doctorName}',
                style: const TextStyle(
                  fontSize: 12,
                  color: AppColors.primary,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text(
                'Date: ${record.date} • File: ${record.fileName} (${record.fileSize})',
                style: const TextStyle(
                  fontSize: 11.5,
                  color: AppColors.lightTextMuted,
                ),
              ),
              if (interp != null) ...[
                const Divider(height: 18),
                if (interp.summary.isNotEmpty) ...[
                  const Text(
                    'Clinical Summary',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  Text(interp.summary, style: const TextStyle(fontSize: 13)),
                  const SizedBox(height: 10),
                ],
                if (interp.findings.isNotEmpty) ...[
                  const Text(
                    'Key Findings',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  ...interp.findings.map(
                    (f) => Padding(
                      padding: const EdgeInsets.only(bottom: 3),
                      child: Text('• $f', style: const TextStyle(fontSize: 12.5)),
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                if (interp.medicines.isNotEmpty) ...[
                  const Text(
                    'Medicines',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 4),
                  ...interp.medicines.map(
                    (m) => Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text(
                        '• ${m['name'] ?? ''} (${m['dosage'] ?? ''}, ${m['frequency'] ?? ''})',
                        style: const TextStyle(fontSize: 12.5),
                      ),
                    ),
                  ),
                ],
              ],
            ],
          ),
        ),
        actions: [
          if (record.fileUrl != null && record.fileUrl!.isNotEmpty)
            TextButton.icon(
              icon: const Icon(Icons.open_in_new, size: 16),
              label: const Text('Open File'),
              onPressed: () async {
                final url = await state.createMedicalRecordSignedUrl(
                  record.fileUrl!,
                );
                if (url != null && url.isNotEmpty) {
                  await launchUrl(
                    Uri.parse(url),
                    mode: LaunchMode.externalApplication,
                  );
                }
              },
            ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Close'),
          ),
        ],
      );
    },
  );
}

/// Opens a scrollable bottom sheet showing a patient's allergies, chronic
/// conditions, past medical records, and completed consultation notes for
/// doctors preparing for or running a consultation.
Future<void> showPatientRecordsSheet(
  BuildContext context,
  AppState state, {
  required String patientId,
  required String patientName,
}) async {
  unawaited(state.syncPatientsFromSupabase());

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (sheetCtx) {
      return ListenableBuilder(
        listenable: state,
        builder: (sheetCtx, _) {
          PatientProfile? patientProfile;
          for (final p in state.patients) {
            if (p.id == patientId) {
              patientProfile = p;
              break;
            }
          }

          final records = state.medicalRecords
              .where((r) => r.patientId == patientId)
              .toList();
          final pastConsultations = state.appointments
              .where((a) => a.patientId == patientId && a.status == 'COMPLETED')
              .toList();

          return Container(
        height: MediaQuery.of(sheetCtx).size.height * 0.78,
        decoration: BoxDecoration(
          color: Theme.of(sheetCtx).cardTheme.color ?? Colors.white,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: SafeArea(
          child: Column(
            children: [
              const SizedBox(height: 10),
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.withValues(alpha: 0.35),
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 12, 10, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Past Medical Records — $patientName',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          Text(
                            '${records.length} record(s) • ${pastConsultations.length} completed visit(s)',
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.lightTextMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.of(sheetCtx).pop(),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (patientProfile != null)
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(bottom: 14),
                        decoration: BoxDecoration(
                          color: AppColors.lightCardAlt,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppColors.lightBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Age: ${patientProfile.age > 0 ? '${patientProfile.age} yrs' : '—'} • ${patientProfile.gender} • Blood: ${patientProfile.bloodGroup.isNotEmpty ? patientProfile.bloodGroup : '—'}',
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'Allergies: ${patientProfile.allergies.isNotEmpty ? patientProfile.allergies.join(', ') : 'None'}',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: patientProfile.allergies.isNotEmpty
                                    ? Colors.red
                                    : AppColors.lightTextMuted,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              'Chronic Conditions: ${patientProfile.chronicConditions.isNotEmpty ? patientProfile.chronicConditions.join(', ') : 'None'}',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: patientProfile.chronicConditions.isNotEmpty
                                    ? const Color(0xFF92400E)
                                    : AppColors.lightTextMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    Text(
                      'Medical Records & Lab Reports (${records.length})',
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 8),
                    if (records.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 8),
                        child: Text(
                          'No medical records uploaded or issued for this patient yet.',
                          style: TextStyle(
                            fontSize: 12.5,
                            color: AppColors.lightTextMuted,
                          ),
                        ),
                      )
                    else
                      ...records.map(
                        (r) => Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: ListTile(
                            leading: const Icon(
                              Icons.description_rounded,
                              color: AppColors.primary,
                            ),
                            title: Text(
                              r.title,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 13.5,
                              ),
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${r.type} • ${r.doctorName} • ${r.date}',
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                                if (r.interpretation?.summary.isNotEmpty == true)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 3),
                                    child: Text(
                                      r.interpretation!.summary,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontSize: 11.5),
                                    ),
                                  ),
                              ],
                            ),
                            trailing: TextButton(
                              onPressed: () =>
                                  showMedicalRecordDetailDialog(sheetCtx, state, r),
                              child: const Text('View'),
                            ),
                          ),
                        ),
                      ),
                    if (pastConsultations.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Text(
                        'Past Completed Consultations (${pastConsultations.length})',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 8),
                      ...pastConsultations.map(
                        (apt) => Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: AppColors.lightCardAlt,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: AppColors.lightBorder),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${apt.date} • ${apt.time} (${apt.doctorName})',
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 12.5,
                                ),
                              ),
                              Text(
                                'Reason: ${apt.reasonForVisit}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              if (apt.notes != null && apt.notes!.isNotEmpty)
                                Text(
                                  'Notes: ${apt.notes}',
                                  style: const TextStyle(fontSize: 11.5),
                                ),
                              if (apt.prescription != null)
                                Text(
                                  'Rx: ${apt.prescription!.diagnosis}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: AppColors.primary,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      );
        },
      );
    },
  );
}
