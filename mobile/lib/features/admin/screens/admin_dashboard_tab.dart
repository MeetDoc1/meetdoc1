import 'package:flutter/material.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../../utils/appointment_filters.dart';
import 'admin_call_records_screen.dart';

class AdminDashboardTab extends StatelessWidget {
  final AppState state;
  final Function(int) onTabChange;

  const AdminDashboardTab({
    super.key,
    required this.state,
    required this.onTabChange,
  });

  @override
  Widget build(BuildContext context) {
    final lang = state.language;

    final clinicNow = state.clinicNow;
    final totalPatients = state.patients.length;
    final verifiedDoctors = state.doctors.where((d) => d.isVerified).length;
    final totalApts = state.appointments.length;
    final completedApts = state.appointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'COMPLETED')
        .length;
    final cancelledApts = state.appointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'CANCELLED')
        .length;
    final noShowApts = state.appointments
        .where((a) => effectiveAppointmentStatus(a, clinicNow) == 'NO_SHOW')
        .length;

    int grossVolume = 0;
    int platformRevenue = 0;
    for (final t in state.transactions) {
      if (t.status == 'PAID') {
        grossVolume += t.totalAmount;
        platformRevenue += t.platformFee;
      }
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final surface = Theme.of(context).cardTheme.color ??
        (isDark ? AppColors.darkCard : AppColors.lightCard);
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 92),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Platform Financial Summary Card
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
                      AppTranslations.get('grossRevenue', lang),
                      style: TextStyle(color: muted, fontSize: 12.5, fontWeight: FontWeight.w500),
                    ),
                    Text(
                      'Escrow ledger',
                      style: TextStyle(color: muted, fontSize: 11.5, fontWeight: FontWeight.w500),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  '৳$grossVolume',
                  style: const TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                    fontFeatures: [FontFeature.tabularFigures()],
                  ),
                ),
                const Divider(height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      AppTranslations.get('platformRevenue', lang),
                      style: TextStyle(color: muted, fontSize: 12.5),
                    ),
                    Text(
                      '৳$platformRevenue',
                      style: const TextStyle(
                        color: AppColors.primary,
                        fontWeight: FontWeight.w700,
                        fontSize: 15.5,
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),

          // 6 Core Operational Metric Cards
          Text(
            AppTranslations.get('overview', lang),
            style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 10),

          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.8,
            children: [
              _buildMetricCard(
                title: AppTranslations.get('totalPatients', lang),
                value: '$totalPatients',
                icon: Icons.people_outline_rounded,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildMetricCard(
                title: AppTranslations.get('verifiedDoctors', lang),
                value: '$verifiedDoctors',
                icon: Icons.verified_user_outlined,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildMetricCard(
                title: AppTranslations.get('totalAppointments', lang),
                value: '$totalApts',
                icon: Icons.calendar_month_outlined,
                color: AppColors.primary,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildMetricCard(
                title: AppTranslations.get('completedVisits', lang),
                value: '$completedApts',
                icon: Icons.check_circle_outline_rounded,
                color: AppColors.success,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildMetricCard(
                title: 'Cancelled',
                value: '$cancelledApts',
                icon: Icons.cancel_outlined,
                color: AppColors.danger,
                surface: surface,
                border: border,
                muted: muted,
              ),
              _buildMetricCard(
                title: 'No-shows',
                value: '$noShowApts',
                icon: Icons.person_off_outlined,
                color: AppColors.warning,
                surface: surface,
                border: border,
                muted: muted,
              ),
            ],
          ),
          const SizedBox(height: 18),

          // Status Distribution Visual Chart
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
                const Text('Appointment breakdown', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5)),
                const SizedBox(height: 14),

                _buildProgressBar(
                  label: 'Completed ($completedApts)',
                  value: totalApts > 0 ? completedApts / totalApts : 0,
                  color: AppColors.success,
                ),
                const SizedBox(height: 10),
                _buildProgressBar(
                  label: 'Upcoming (${totalApts - completedApts - cancelledApts - noShowApts})',
                  value: totalApts > 0 ? (totalApts - completedApts - cancelledApts - noShowApts) / totalApts : 0,
                  color: AppColors.primary,
                ),
                const SizedBox(height: 10),
                _buildProgressBar(
                  label: 'Cancelled ($cancelledApts)',
                  value: totalApts > 0 ? cancelledApts / totalApts : 0,
                  color: Colors.redAccent,
                ),
                const SizedBox(height: 10),
                _buildProgressBar(
                  label: 'No-Shows ($noShowApts)',
                  value: totalApts > 0 ? noShowApts / totalApts : 0,
                  color: Colors.orange,
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Quick Management Hub Shortcuts
          const Text(
            'Quick actions',
            style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 42),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  onPressed: () => onTabChange(1),
                  child: Text('Doctors (${state.doctors.length})', overflow: TextOverflow.ellipsis),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 42),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  onPressed: () => onTabChange(3),
                  child: const Text('Income', overflow: TextOverflow.ellipsis),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 42),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  onPressed: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => AdminCallRecordsScreen(state: state),
                      ),
                    );
                  },
                  child: const Text('Calls', overflow: TextOverflow.ellipsis),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
        ],
      ),
    );
  }

  Widget _buildMetricCard({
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

  Widget _buildProgressBar({required String label, required double value, required Color color}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
            Text('${(value * 100).toStringAsFixed(0)}%', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: color)),
          ],
        ),
        const SizedBox(height: 4),
        LinearProgressIndicator(
          value: value.clamp(0.0, 1.0),
          backgroundColor: color.withValues(alpha: 0.15),
          color: color,
          borderRadius: BorderRadius.circular(4),
          minHeight: 6,
        ),
      ],
    );
  }
}
