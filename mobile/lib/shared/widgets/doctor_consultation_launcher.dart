import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../features/doctor/screens/doctor_consultation_screen.dart';
import '../../models/models.dart';
import '../../state/app_state.dart';

/// Transitions an eligible appointment to IN_PROGRESS on the server before
/// opening [DoctorConsultationScreen]. Aborts navigation if the RPC fails.
Future<void> launchDoctorConsultation(
  BuildContext context,
  AppState state,
  Appointment appointment, {
  bool forceImmediate = false,
}) async {
  final res = await state.startConsultation(
    appointment,
    forceImmediate: forceImmediate,
  );
  if (!context.mounted) return;
  if (!res.success) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(res.error ?? 'Unable to start consultation.'),
        backgroundColor: AppColors.danger,
      ),
    );
    return;
  }

  Navigator.push(
    context,
    MaterialPageRoute(
      builder: (_) =>
          DoctorConsultationScreen(appointment: appointment, state: state),
    ),
  );
}

/// Shows a read-only historical consultation summary (notes & prescription)
/// for completed appointments without entering the live consultation room.
void showHistoricalConsultationDialog(
  BuildContext context,
  Appointment appointment,
  String lang,
) {
  final rx = appointment.prescription;
  showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(
        lang == 'bn' ? 'পূর্ববর্তী পরামর্শের বিবরণ' : 'Consultation Summary',
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
      ),
      content: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              '${appointment.patientName} • ${appointment.date} ${appointment.time}',
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.lightTextMuted,
              ),
            ),
            const SizedBox(height: 10),
            if (rx != null) ...[
              Text(
                'Diagnosis: ${rx.diagnosis}',
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 6),
              if (rx.medicines.isNotEmpty) ...[
                const Text(
                  'Prescribed Medicines:',
                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 12),
                ),
                const SizedBox(height: 4),
                ...rx.medicines.map(
                  (m) => Padding(
                    padding: const EdgeInsets.only(bottom: 3),
                    child: Text(
                      '• ${m.name} (${m.dosage}, ${m.frequency}, ${m.duration})',
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                ),
                const SizedBox(height: 6),
              ],
              if (rx.advice.isNotEmpty)
                Text(
                  'Advice: ${rx.advice}',
                  style: const TextStyle(fontSize: 12),
                ),
            ] else ...[
              Text(
                appointment.notes?.isNotEmpty == true
                    ? appointment.notes!
                    : 'No clinical notes recorded for this consultation.',
                style: const TextStyle(fontSize: 12),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('Close'),
        ),
      ],
    ),
  );
}
