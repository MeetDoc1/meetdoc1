import 'package:flutter/material.dart';

import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/doctor_consultation_launcher.dart';
import '../../../shared/widgets/patient_records_sheet.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../utils/appointment_filters.dart';
import '../../../utils/display_id.dart';

class DoctorDashboardTab extends StatelessWidget {
  final AppState state;
  final Function(int) onTabChange;

  const DoctorDashboardTab({
    super.key,
    required this.state,
    required this.onTabChange,
  });

  @override
  Widget build(BuildContext context) {
    final lang = state.language;
    final doctor = state.currentDoctor;

    final docAppointments = state.appointments
        .where((a) => a.doctorId == doctor.id)
        .toList();
    final upcoming = filterDoctorUpcomingAppointments(
      docAppointments,
      doctor.id,
    );
    final completed = docAppointments
        .where((a) => a.status == 'COMPLETED')
        .toList();

    int totalEarnings = 0;
    for (final a in completed) {
      totalEarnings += a.doctorShare;
    }

    final nextPatient = upcoming.isNotEmpty ? upcoming.first : null;

    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Doctor Profile Header
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: AppColors.brandGradient,
              borderRadius: BorderRadius.circular(18),
              boxShadow: [
                BoxShadow(
                  color: AppColors.primary.withValues(alpha: 0.25),
                  blurRadius: 15,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: Colors.white,
                  child: Text(
                    doctor.name.substring(4, 5),
                    style: const TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.bold,
                      color: AppColors.primary,
                    ),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              lang == 'bn' ? doctor.nameBn : doctor.name,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 17,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          const SizedBox(width: 4),
                          const Icon(
                            Icons.verified,
                            color: Colors.white,
                            size: 16,
                          ),
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${doctor.specialty} • ${doctor.bmdcRegNumber}',
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.9),
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),

          // 4 Metric KPI Cards
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.8,
            children: [
              _buildKpiCard(
                title: AppTranslations.get('upcomingVisits', lang),
                value: '${upcoming.length}',
                icon: Icons.event_available_rounded,
                color: AppColors.primary,
              ),
              _buildKpiCard(
                title: AppTranslations.get('completedVisits', lang),
                value: '${completed.length}',
                icon: Icons.check_circle_outline_rounded,
                color: AppColors.success,
              ),
              _buildKpiCard(
                title: AppTranslations.get('mockEarnings', lang),
                value: '৳$totalEarnings',
                icon: Icons.payments_rounded,
                color: const Color(0xFF6366F1),
              ),
              _buildKpiCard(
                title: lang == 'bn' ? 'রেটিং' : 'Rating',
                value: '${doctor.rating} ★',
                icon: Icons.star_rounded,
                color: Colors.amber,
              ),
            ],
          ),
          const SizedBox(height: 20),

          // Next Patient Card
          Text(
            lang == 'bn' ? 'পরবর্তী রোগী' : 'Next Patient Consultation',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 10),

          if (nextPatient != null)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Theme.of(context).cardTheme.color,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: AppColors.primary.withValues(alpha: 0.4),
                  width: 1.5,
                ),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.primary.withValues(alpha: 0.08),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        formatDisplayId(nextPatient.customId, rawId: nextPatient.id),
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          color: AppColors.primary,
                          fontSize: 13,
                        ),
                      ),
                      StatusBadge(status: nextPatient.status, language: lang),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    lang == 'bn'
                        ? nextPatient.patientNameBn
                        : nextPatient.patientName,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  Text(
                    'Reason: ${nextPatient.reasonForVisit}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.lightTextMuted,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.lightCardAlt,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${nextPatient.date} • ${nextPatient.time}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        Text(
                          'Doctor Share: ৳${nextPatient.doctorShare}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: Builder(
                      builder: (context) {
                        final canStart = state.canDoctorJoinCall(nextPatient);
                        return Column(
                          children: [
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                icon: const Icon(Icons.video_call_rounded),
                                label: Text(
                                  canStart
                                      ? (lang == 'bn'
                                            ? 'পরামর্শ শুরু করুন'
                                            : 'Open Consultation Room')
                                      : (lang == 'bn'
                                            ? 'নির্ধারিত সময়ের ১০ মি. পূর্বে সক্রিয় হবে'
                                            : 'Available 10m Prior to Slot'),
                                ),
                                onPressed: canStart
                                    ? () => launchDoctorConsultation(
                                        context,
                                        state,
                                        nextPatient,
                                      )
                                    : null,
                              ),
                            ),
                            const SizedBox(height: 8),
                            SizedBox(
                              width: double.infinity,
                              child: OutlinedButton.icon(
                                icon: const Icon(Icons.bolt_rounded, size: 18),
                                label: Text(
                                  lang == 'bn'
                                      ? 'এখনই কনসাল্ট করুন (জরুরি / টেস্ট)'
                                      : 'Consult Now',
                                ),
                                onPressed: () => launchDoctorConsultation(
                                  context,
                                  state,
                                  nextPatient,
                                  forceImmediate: true,
                                ),
                              ),
                            ),
                            const SizedBox(height: 8),
                            SizedBox(
                              width: double.infinity,
                              child: OutlinedButton.icon(
                                icon: const Icon(Icons.folder_shared_outlined, size: 18),
                                label: Text(
                                  lang == 'bn'
                                      ? 'পূর্বের মেডিক্যাল রেকর্ড (${state.medicalRecords.where((r) => r.patientId == nextPatient.patientId).length})'
                                      : 'View Past Records (${state.medicalRecords.where((r) => r.patientId == nextPatient.patientId).length})',
                                ),
                                onPressed: () => showPatientRecordsSheet(
                                  context,
                                  state,
                                  patientId: nextPatient.patientId,
                                  patientName: lang == 'bn'
                                      ? nextPatient.patientNameBn
                                      : nextPatient.patientName,
                                ),
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                  ),
                ],
              ),
            )
          else
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: AppColors.lightCardAlt,
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Center(
                child: Text(
                  'No upcoming visits queued for today.',
                  style: TextStyle(color: AppColors.lightTextMuted),
                ),
              ),
            ),

          const SizedBox(height: 22),

          // Quick Shortcuts
          Text(
            AppTranslations.get('quickActions', lang),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.calendar_month, size: 16),
                  label: Text(lang == 'bn' ? 'রুটিন এডিটর' : 'Availability'),
                  onPressed: () => onTabChange(1),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.schedule_send, size: 16),
                  label: Text(lang == 'bn' ? 'বিলম্ব পুশ' : 'Delay Push'),
                  onPressed: () => onTabChange(2),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
        ],
      ),
    );
  }

  Widget _buildKpiCard({
    required String title,
    required String value,
    required IconData icon,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withValues(alpha: 0.2)),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 28),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  value,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 18,
                    color: color,
                  ),
                ),
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 11,
                    color: AppColors.lightTextMuted,
                  ),
                  maxLines: 1,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
