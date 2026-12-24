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

    final clinicNow = state.clinicNow;
    final docAppointments = state.appointments
        .where((a) => a.doctorId == doctor.id)
        .toList();
    final upcoming = filterDoctorUpcomingAppointments(
      docAppointments,
      doctor.id,
      clinicNowUtc: clinicNow,
    );
    final completed = docAppointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'COMPLETED')
        .toList();

    int totalEarnings = 0;
    for (final a in completed) {
      totalEarnings += a.doctorShare;
    }

    final nextPatient = upcoming.isNotEmpty ? upcoming.first : null;

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final surface = Theme.of(context).cardTheme.color ??
        (isDark ? AppColors.darkCard : AppColors.lightCard);
    final altSurface = isDark ? AppColors.darkCardAlt : AppColors.lightCardAlt;
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final cleanDocName = doctor.name.replaceFirst(RegExp(r'^Dr\.\s*', caseSensitive: false), '').trim();
    final initial = cleanDocName.isNotEmpty ? cleanDocName[0].toUpperCase() : 'D';

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 92),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Doctor Profile Header
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: border),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 24,
                  backgroundColor: AppColors.primary.withValues(alpha: 0.12),
                  child: Text(
                    initial,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w600,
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
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 16.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          const SizedBox(width: 4),
                          const Icon(
                            Icons.verified_outlined,
                            color: AppColors.primary,
                            size: 16,
                          ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text(
                        '${doctor.specialty} · ${doctor.bmdcRegNumber}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: muted, fontSize: 12),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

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
                icon: Icons.event_available_outlined,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildKpiCard(
                title: AppTranslations.get('completedVisits', lang),
                value: '${completed.length}',
                icon: Icons.check_circle_outline_rounded,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildKpiCard(
                title: AppTranslations.get('mockEarnings', lang),
                value: '৳$totalEarnings',
                icon: Icons.payments_outlined,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildKpiCard(
                title: lang == 'bn' ? 'রেটিং' : 'Rating',
                value: '${doctor.rating}',
                icon: Icons.star_outline_rounded,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
            ],
          ),
          const SizedBox(height: 20),

          // Next Patient Card
          Text(
            lang == 'bn' ? 'পরবর্তী রোগী' : 'Next patient consultation',
            style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 10),

          if (nextPatient != null)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: surface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: border),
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
                      StatusBadge(
                        status: effectiveAppointmentStatus(
                          nextPatient,
                          clinicNow,
                        ),
                        language: lang,
                      ),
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
                                  nextPatient.callClosed
                                      ? (lang == 'bn'
                                            ? 'কল শেষ হয়েছে'
                                            : 'Call Ended')
                                      : canStart
                                      ? (lang == 'bn'
                                            ? 'এখনই পরামর্শ শুরু করুন'
                                            : 'Consult Now')
                                      : (lang == 'bn'
                                            ? 'উপলব্ধ নয়'
                                            : 'Unavailable'),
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
                color: altSurface,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: border),
              ),
              child: Center(
                child: Text(
                  'No upcoming visits queued for today.',
                  style: TextStyle(color: muted),
                ),
              ),
            ),

          const SizedBox(height: 20),

          // Quick Shortcuts
          Text(
            AppTranslations.get('quickActions', lang),
            style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.calendar_month_outlined, size: 16),
                  label: Text(lang == 'bn' ? 'রুটিন এডিটর' : 'Availability'),
                  onPressed: () => onTabChange(1),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.schedule_send_outlined, size: 16),
                  label: Text(lang == 'bn' ? 'বিলম্ব পুশ' : 'Delay queue'),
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
    required Color surface,
    required Color border,
    required Color muted,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 17,
                    color: color,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
                Text(
                  title,
                  style: TextStyle(fontSize: 11, color: muted),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
