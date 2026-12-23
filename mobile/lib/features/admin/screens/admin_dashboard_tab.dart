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

    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Platform Financial Escrow Card
          Container(
            padding: const EdgeInsets.all(18),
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
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      AppTranslations.get('grossRevenue', lang),
                      style: const TextStyle(color: Colors.white70, fontSize: 13, fontWeight: FontWeight.bold),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: Colors.white24,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: const Text('Escrow Vault', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  '৳$grossVolume',
                  style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: Colors.white),
                ),
                const Divider(color: Colors.white24, height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      AppTranslations.get('platformRevenue', lang),
                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                    ),
                    Text(
                      '৳$platformRevenue',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16),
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
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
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
                icon: Icons.people_alt_rounded,
                color: AppColors.primary,
              ),
              _buildMetricCard(
                title: AppTranslations.get('verifiedDoctors', lang),
                value: '$verifiedDoctors',
                icon: Icons.verified_user_rounded,
                color: AppColors.accent,
              ),
              _buildMetricCard(
                title: AppTranslations.get('totalAppointments', lang),
                value: '$totalApts',
                icon: Icons.calendar_month_rounded,
                color: const Color(0xFF8B5CF6),
              ),
              _buildMetricCard(
                title: AppTranslations.get('completedVisits', lang),
                value: '$completedApts',
                icon: Icons.check_circle_rounded,
                color: AppColors.success,
              ),
              _buildMetricCard(
                title: 'Cancelled Visits',
                value: '$cancelledApts',
                icon: Icons.cancel_rounded,
                color: Colors.redAccent,
              ),
              _buildMetricCard(
                title: 'No-Shows',
                value: '$noShowApts',
                icon: Icons.person_off_rounded,
                color: Colors.orange,
              ),
            ],
          ),
          const SizedBox(height: 20),

          // Status Distribution Visual Chart
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Appointment Breakdown', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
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
          Text(
            'Administrative Controls',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: FilledButton.tonalIcon(
                  icon: const Icon(Icons.medical_services_rounded, size: 16),
                  label: const Text('Doctors (6)'),
                  onPressed: () => onTabChange(1),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: FilledButton.tonalIcon(
                  icon: const Icon(Icons.account_balance_wallet_rounded, size: 16),
                  label: const Text('Ledger'),
                  onPressed: () => onTabChange(3),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: FilledButton.tonalIcon(
                  icon: const Icon(Icons.photo_camera_back_rounded, size: 16),
                  label: const Text('Records'),
                  onPressed: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => AdminCallRecordsScreen(state: state),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 30),
        ],
      ),
    );
  }

  Widget _buildMetricCard({required String title, required String value, required IconData icon, required Color color}) {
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
                Text(value, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: color)),
                Text(title, style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted), maxLines: 1),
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
