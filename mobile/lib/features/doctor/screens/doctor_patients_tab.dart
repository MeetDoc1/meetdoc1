import 'package:flutter/material.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/patient_records_sheet.dart';

class DoctorPatientsTab extends StatelessWidget {
  final AppState state;

  const DoctorPatientsTab({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    final lang = state.language;
    final doctorId = state.currentDoctor.id;

    // Filter patients who have at least one appointment with this doctor
    final patientIds = state.appointments
        .where((a) => a.doctorId == doctorId)
        .map((a) => a.patientId)
        .toSet();

    final assignedPatients = state.patients
        .where((p) => patientIds.contains(p.id))
        .toList();

    return Scaffold(
      body: assignedPatients.isEmpty
          ? const Center(child: Text('No assigned patients.'))
          : ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: assignedPatients.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, idx) {
                final patient = assignedPatients[idx];
                final patientVisits = state.appointments
                    .where((a) => a.doctorId == doctorId && a.patientId == patient.id)
                    .toList();

                return Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Theme.of(context).cardTheme.color,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.lightBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 22,
                            backgroundColor: AppColors.primary.withValues(alpha: 0.12),
                            child: Text(
                              patient.name.substring(0, 1),
                              style: const TextStyle(fontWeight: FontWeight.bold, color: AppColors.primary),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  lang == 'bn' ? patient.nameBn : patient.name,
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                                ),
                                Text(
                                  '${patient.phone} • Age ${patient.age > 0 ? '${patient.age} yrs' : '—'} (${patient.gender})',
                                  style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
                                ),
                              ],
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: AppColors.primary.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Text(
                              '${patientVisits.length} visits',
                              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.primary),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Text(
                        'Allergies: ${patient.allergies.isNotEmpty ? patient.allergies.join(", ") : "None"}',
                        style: TextStyle(
                          fontSize: 11,
                          color: patient.allergies.isNotEmpty ? Colors.red : AppColors.lightTextMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Chronic Conditions: ${patient.chronicConditions.isNotEmpty ? patient.chronicConditions.join(", ") : "None"}',
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppColors.lightTextMuted,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton.icon(
                          icon: const Icon(Icons.folder_shared_outlined, size: 16),
                          label: Text(
                            'Past Records (${state.medicalRecords.where((r) => r.patientId == patient.id).length})',
                            style: const TextStyle(fontSize: 12),
                          ),
                          onPressed: () => showPatientRecordsSheet(
                            context,
                            state,
                            patientId: patient.id,
                            patientName: lang == 'bn' ? patient.nameBn : patient.name,
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
    );
  }
}
