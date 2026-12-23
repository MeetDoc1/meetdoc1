import 'package:flutter/material.dart';

import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../shared/widgets/consultation_room_view.dart';
import '../../../models/models.dart';
import '../../../utils/appointment_filters.dart';
import '../../../utils/display_id.dart';

class PatientHomeTab extends StatelessWidget {
  final AppState state;
  final Function(int) onTabChange;

  const PatientHomeTab({
    super.key,
    required this.state,
    required this.onTabChange,
  });

  @override
  Widget build(BuildContext context) {
    final lang = state.language;
    final patient = state.currentPatient;

    final clinicNow = state.clinicNow;
    final upcoming = filterPatientUpcomingAppointments(
      state.appointments,
      patient.id,
      clinicNowUtc: clinicNow,
    );
    final nextAppointment = upcoming.isNotEmpty ? upcoming.first : null;

    final recentCompleted = state.appointments
        .where(
          (a) =>
              a.patientId == patient.id &&
              effectiveAppointmentStatus(a, clinicNow) == 'COMPLETED',
        )
        .toList();

    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Greeting & Profile Banner
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: AppColors.brandGradient,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: Colors.white,
                  child: Text(
                    patient.name.substring(0, 1),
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
                      Text(
                        '${AppTranslations.get('greeting', lang)} ${lang == 'bn' ? patient.nameBn : patient.name}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Blood: ${patient.bloodGroup.isNotEmpty ? patient.bloodGroup : '—'} • Age: ${patient.age > 0 ? '${patient.age} yrs' : '—'} • ${patient.allergies.isNotEmpty ? patient.allergies.join(", ") : 'None'}',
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
          const SizedBox(height: 20),

          // Next Consultation Card
          Text(
            AppTranslations.get('nextConsultation', lang),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 10),
          if (nextAppointment != null)
            _buildUpcomingCard(context, nextAppointment, lang)
          else
            _buildEmptyUpcomingCard(lang),

          const SizedBox(height: 22),

          // Quick Actions Grid
          Text(
            AppTranslations.get('quickActions', lang),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 1.55,
            children: [
              _buildQuickAction(
                context: context,
                icon: Icons.person_search_rounded,
                title: AppTranslations.get('findDoctors', lang),
                subtitle: lang == 'bn'
                    ? 'বিশেষজ্ঞ চিকিৎসক'
                    : 'Specialist Directory',
                color: AppColors.primary,
                onTap: () => onTabChange(1),
              ),
              _buildQuickAction(
                context: context,
                icon: Icons.smart_toy_rounded,
                title: AppTranslations.get('symptomCheck', lang),
                subtitle: lang == 'bn'
                    ? 'স্মার্ট এআই ট্রায়াজ'
                    : 'CuraAI Assistant',
                color: AppColors.accent,
                onTap: () => onTabChange(3),
              ),
              _buildQuickAction(
                context: context,
                icon: Icons.event_note_rounded,
                title: AppTranslations.get('myAppointments', lang),
                subtitle: '${upcoming.length} upcoming',
                color: AppColors.primaryDark,
                onTap: () => onTabChange(2),
              ),
              _buildQuickAction(
                context: context,
                icon: Icons.folder_shared_rounded,
                title: AppTranslations.get('medicalRecords', lang),
                subtitle: '${state.medicalRecords.length} documents',
                color: const Color(0xFFF59E0B),
                onTap: () => onTabChange(4),
              ),
            ],
          ),

          const SizedBox(height: 22),

          // Recent Completed Consultations
          if (recentCompleted.isNotEmpty) ...[
            Text(
              AppTranslations.get('recentActivity', lang),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 10),
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: recentCompleted.take(3).length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, idx) {
                final apt = recentCompleted[idx];
                return Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).cardTheme.color,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.lightBorder),
                  ),
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 20,
                        backgroundColor: AppColors.primary.withValues(
                          alpha: 0.12,
                        ),
                        child: const Icon(
                          Icons.check_circle_rounded,
                          color: AppColors.primary,
                          size: 22,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              lang == 'bn' ? apt.doctorNameBn : apt.doctorName,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 14,
                              ),
                            ),
                            Text(
                              '${apt.date} • ${apt.time}',
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.lightTextMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      StatusBadge(
                        status: effectiveAppointmentStatus(apt, clinicNow),
                        language: lang,
                      ),
                    ],
                  ),
                );
              },
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildUpcomingCard(
    BuildContext context,
    Appointment apt,
    String lang,
  ) {
    final isPaid = apt.paymentStatus != 'PENDING';
    final canJoin = state.canJoinCall(apt);
    final isExpired = !canJoin && state.isJoinWindowExpired(apt);
    final joinLabel = apt.callClosed
        ? (lang == 'bn' ? 'কল শেষ হয়েছে' : 'Call Ended')
        : !isPaid
        ? (lang == 'bn' ? 'পেমেন্ট বাকি' : 'Payment Required')
        : canJoin
        ? (apt.status == 'IN_PROGRESS'
              ? (lang == 'bn'
                    ? 'ডাক্তার লাইভ • কল-এ যোগ দিন'
                    : 'Doctor Live • Join Call')
              : AppTranslations.get('joinCall', lang))
        : isExpired && apt.status != 'IN_PROGRESS'
        ? (lang == 'bn' ? 'ডাক্তার যোগ দেননি' : 'Doctor Not Joined')
        : (lang == 'bn' ? 'কল শুরু হবে ${apt.time}' : 'Starts at ${apt.time}');

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).cardTheme.color,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: AppColors.primary.withValues(alpha: 0.3),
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
              Row(
                children: [
                  const Icon(
                    Icons.videocam_rounded,
                    color: AppColors.primary,
                    size: 20,
                  ),
                  const SizedBox(width: 6),
                  Text(
                    formatDisplayId(apt.customId, rawId: apt.id),
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                      color: AppColors.primary,
                    ),
                  ),
                ],
              ),
              StatusBadge(status: apt.status, language: lang),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            lang == 'bn' ? apt.doctorNameBn : apt.doctorName,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 2),
          Text(
            lang == 'bn' ? apt.doctorSpecialtyBn : apt.doctorSpecialty,
            style: const TextStyle(
              fontSize: 13,
              color: AppColors.lightTextMuted,
            ),
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: AppColors.primary.withValues(alpha: 0.06),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const Icon(
                      Icons.calendar_today_rounded,
                      size: 14,
                      color: AppColors.primary,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      '${apt.date} • ${apt.time}',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
                Text(
                  '৳${apt.consultationFee}',
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    color: AppColors.primary,
                    fontSize: 14,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  icon: const Icon(Icons.video_call_rounded, size: 18),
                  label: Text(joinLabel),
                  style: FilledButton.styleFrom(
                    backgroundColor: canJoin ? AppColors.success : Colors.grey,
                  ),
                  onPressed: canJoin
                      ? () {
                          Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => ConsultationRoomView(
                                appointment: apt,
                                role: 'patient',
                                state: state,
                                localDisplayName: state.currentPatient.name,
                                localEmail: state.currentPatient.email,
                              ),
                            ),
                          );
                        }
                      : null,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyUpcomingCard(String lang) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppColors.lightCardAlt,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.lightBorder),
      ),
      child: Center(
        child: Column(
          children: [
            const Icon(
              Icons.event_available_rounded,
              size: 36,
              color: AppColors.lightTextMuted,
            ),
            const SizedBox(height: 8),
            Text(
              AppTranslations.get('noUpcomingAppointments', lang),
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: () => onTabChange(1),
              child: Text(AppTranslations.get('bookNow', lang)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickAction({
    required BuildContext context,
    required IconData icon,
    required String title,
    required String subtitle,
    required Color color,
    required VoidCallback onTap,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.lightBorder),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.02),
              blurRadius: 6,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, color: color, size: 22),
            ),
            const SizedBox(height: 8),
            Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
            ),
            Text(
              subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                color: AppColors.lightTextMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
