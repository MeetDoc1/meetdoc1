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
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final surface = Theme.of(context).cardTheme.color ??
        (isDark ? AppColors.darkCard : AppColors.lightCard);
    final altSurface = isDark ? AppColors.darkCardAlt : AppColors.lightCardAlt;
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;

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

    final displayName = lang == 'bn' ? patient.nameBn : patient.name;
    final initial = displayName.trim().isNotEmpty ? displayName.trim()[0].toUpperCase() : 'P';

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 92),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Patient Profile Summary Header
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
                      Text(
                        displayName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 16.5,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Blood: ${patient.bloodGroup.isNotEmpty ? patient.bloodGroup : '—'} · Age: ${patient.age > 0 ? '${patient.age} yrs' : '—'} · ${patient.allergies.isNotEmpty ? patient.allergies.join(', ') : 'No allergies'}',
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
          const SizedBox(height: 20),

          // Next Consultation Card
          Text(
            AppTranslations.get('nextConsultation', lang),
            style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 10),
          if (nextAppointment != null)
            _buildUpcomingCard(context, nextAppointment, lang, surface: surface, altSurface: altSurface, border: border, muted: muted)
          else
            _buildEmptyUpcomingCard(lang, altSurface: altSurface, border: border, muted: muted),

          const SizedBox(height: 22),

          // Quick Actions Grid
          Text(
            AppTranslations.get('quickActions', lang),
            style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 10),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 1.5,
            children: [
              _buildQuickAction(
                context: context,
                icon: Icons.person_search_outlined,
                title: AppTranslations.get('findDoctors', lang),
                subtitle: lang == 'bn' ? 'বিশেষজ্ঞ চিকিৎসক' : 'Specialist directory',
                color: AppColors.primary,
                border: border,
                muted: muted,
                onTap: () => onTabChange(1),
              ),
              _buildQuickAction(
                context: context,
                icon: Icons.medical_information_outlined,
                title: AppTranslations.get('symptomCheck', lang),
                subtitle: 'CuraAI',
                color: AppColors.primary,
                border: border,
                muted: muted,
                onTap: () => onTabChange(3),
              ),
              _buildQuickAction(
                context: context,
                icon: Icons.event_note_outlined,
                title: AppTranslations.get('myAppointments', lang),
                subtitle: '${upcoming.length} upcoming',
                color: AppColors.primary,
                border: border,
                muted: muted,
                onTap: () => onTabChange(2),
              ),
              _buildQuickAction(
                context: context,
                icon: Icons.folder_shared_outlined,
                title: AppTranslations.get('medicalRecords', lang),
                subtitle: '${state.medicalRecords.length} files',
                color: AppColors.primary,
                border: border,
                muted: muted,
                onTap: () => onTabChange(4),
              ),
            ],
          ),

          const SizedBox(height: 22),

          // Recent Completed Consultations
          if (recentCompleted.isNotEmpty) ...[
            Text(
              AppTranslations.get('recentActivity', lang),
              style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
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
                    color: surface,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: border),
                  ),
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 18,
                        backgroundColor: AppColors.primary.withValues(alpha: 0.1),
                        child: const Icon(
                          Icons.check_circle_outline_rounded,
                          color: AppColors.primary,
                          size: 20,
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
                                fontWeight: FontWeight.w600,
                                fontSize: 14,
                              ),
                            ),
                            Text(
                              '${apt.date} · ${apt.time}',
                              style: TextStyle(fontSize: 12, color: muted),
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
    String lang, {
    required Color surface,
    required Color altSurface,
    required Color border,
    required Color muted,
  }) {
    final isPaid = apt.paymentStatus != 'PENDING';
    final canJoin = state.canJoinCall(apt);
    final joinLabel = apt.callClosed
        ? (lang == 'bn' ? 'কল শেষ হয়েছে' : 'Call ended')
        : !isPaid
        ? (lang == 'bn' ? 'পেমেন্ট বাকি' : 'Payment required')
        : canJoin
        ? (apt.status == 'IN_PROGRESS'
              ? (lang == 'bn' ? 'ডাক্তার লাইভ · কল-এ যোগ দিন' : 'Doctor live · Join call')
              : AppTranslations.get('joinCall', lang))
        : (lang == 'bn' ? 'অনুপলব্ধ' : 'Unavailable');

    return Container(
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
              Row(
                children: [
                  const Icon(Icons.videocam_outlined, color: AppColors.primary, size: 18),
                  const SizedBox(width: 6),
                  Text(
                    formatDisplayId(apt.customId, rawId: apt.id),
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                      color: AppColors.primary,
                    ),
                  ),
                ],
              ),
              StatusBadge(status: apt.status, language: lang),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            lang == 'bn' ? apt.doctorNameBn : apt.doctorName,
            style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 2),
          Text(
            lang == 'bn' ? apt.doctorSpecialtyBn : apt.doctorSpecialty,
            style: TextStyle(fontSize: 13, color: muted),
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: altSurface,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const Icon(Icons.calendar_today_outlined, size: 14, color: AppColors.primary),
                    const SizedBox(width: 6),
                    Text(
                      '${apt.date} · ${apt.time}',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
                    ),
                  ],
                ),
                Text(
                  '৳${apt.consultationFee}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w600,
                    color: AppColors.primary,
                    fontSize: 14,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              icon: const Icon(Icons.video_call_rounded, size: 18),
              label: Text(joinLabel),
              style: FilledButton.styleFrom(
                backgroundColor: canJoin ? AppColors.primary : Colors.grey,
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
    );
  }

  Widget _buildEmptyUpcomingCard(
    String lang, {
    required Color altSurface,
    required Color border,
    required Color muted,
  }) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: altSurface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: border),
      ),
      child: Center(
        child: Column(
          children: [
            Icon(Icons.event_available_outlined, size: 32, color: muted),
            const SizedBox(height: 8),
            Text(
              AppTranslations.get('noUpcomingAppointments', lang),
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 10),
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
    required Color border,
    required Color muted,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: color, size: 22),
            const SizedBox(height: 8),
            Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5),
            ),
            Text(
              subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11.5, color: muted),
            ),
          ],
        ),
      ),
    );
  }
}
