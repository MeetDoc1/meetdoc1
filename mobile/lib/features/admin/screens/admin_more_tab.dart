import 'package:flutter/material.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/localization/app_translations.dart';
import '../../auth/login_screen.dart';
import 'admin_patients_screen.dart';
import 'admin_reviews_screen.dart';
import 'admin_audit_screen.dart';
import 'admin_security_monitor_screen.dart';
import 'admin_call_records_screen.dart';
import 'admin_reports_screen.dart';

class AdminMoreTab extends StatelessWidget {
  final AppState state;

  const AdminMoreTab({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    final lang = state.language;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Administration Hub Header
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF6366F1), Color(0xFF4F46E5)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                const CircleAvatar(
                  radius: 26,
                  backgroundColor: Colors.white,
                  child: Icon(Icons.admin_panel_settings_rounded, color: Color(0xFF4F46E5), size: 28),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text(
                        'MeetDoc Management Console',
                        style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold),
                      ),
                      SizedBox(height: 2),
                      Text(
                        'Administrative Audit & Quality Hub',
                        style: TextStyle(color: Colors.white70, fontSize: 12),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // Secondary Admin Screen Links
          _buildMenuTile(
            icon: Icons.people_alt_rounded,
            title: 'Patient Accounts & Status',
            subtitle: 'Inspect user registry & compliance status',
            color: AppColors.primary,
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => AdminPatientsScreen(state: state)),
              );
            },
          ),
          const SizedBox(height: 10),

          _buildMenuTile(
            icon: Icons.rate_review_rounded,
            title: 'Reviews Moderation & Disputes',
            subtitle: 'Moderate patient feedback and resolve quality issues',
            color: Colors.amber[800]!,
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => AdminReviewsScreen(state: state)),
              );
            },
          ),
          const SizedBox(height: 10),

          _buildMenuTile(
            icon: Icons.gpp_maybe_rounded,
            title: 'Live IP & Threat Security Monitor',
            subtitle: 'Track Web/Mobile IPs, flag suspicious bursts, and block immediately',
            color: const Color(0xFFDC2626),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => AdminSecurityMonitorScreen(state: state)),
              );
            },
          ),
          const SizedBox(height: 10),

          _buildMenuTile(
            icon: Icons.security_rounded,
            title: 'Active Telemetry & Security Audit',
            subtitle: 'Live session monitor & 7-day retention policy',
            color: const Color(0xFF10B981),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => AdminAuditScreen(state: state)),
              );
            },
          ),
          const SizedBox(height: 10),

          _buildMenuTile(
            icon: Icons.photo_library_rounded,
            title: 'Call Records & JPG Screenshots',
            subtitle: 'Search by Meeting ID or date (auto-deleted after 7 days)',
            color: const Color(0xFF6366F1),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => AdminCallRecordsScreen(state: state),
                ),
              );
            },
          ),
          const SizedBox(height: 10),

          _buildMenuTile(
            icon: Icons.analytics_rounded,
            title: 'Reports & Clinical Ledger Export',
            subtitle: 'Doctor performance summaries and CSV export',
            color: const Color(0xFF0284C7),
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => AdminReportsScreen(state: state)),
              );
            },
          ),
          const SizedBox(height: 20),

          // Settings Section
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lightBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(AppTranslations.get('settings', lang), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                const SizedBox(height: 6),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.language_rounded, color: AppColors.primary),
                  title: Text(AppTranslations.get('language', lang)),
                  trailing: SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'en', label: Text('ENG')),
                      ButtonSegment(value: 'bn', label: Text('বাং')),
                    ],
                    selected: {state.language},
                    onSelectionChanged: (set) => state.setLanguage(set.first),
                  ),
                ),
                const Divider(),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.brightness_6_rounded, color: AppColors.primary),
                  title: Text(AppTranslations.get('theme', lang)),
                  trailing: Switch(
                    value: state.themeMode == ThemeMode.dark,
                    onChanged: (_) => state.toggleTheme(),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // Sign Out (Real Supabase SignOut)
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              icon: const Icon(Icons.logout, color: Colors.red),
              label: Text(AppTranslations.get('logout', lang), style: const TextStyle(color: Colors.red)),
              style: OutlinedButton.styleFrom(side: const BorderSide(color: Colors.red)),
              onPressed: () async {
                await state.signOut();
                if (!context.mounted) return;
                Navigator.pushAndRemoveUntil(
                  context,
                  MaterialPageRoute(builder: (_) => const LoginScreen()),
                  (r) => false,
                );
              },
            ),
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }

  Widget _buildMenuTile({
    required IconData icon,
    required String title,
    required String subtitle,
    required Color color,
    required VoidCallback onTap,
  }) {
    return ListTile(
      tileColor: color.withValues(alpha: 0.06),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: color.withValues(alpha: 0.2)),
      ),
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.15),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(icon, color: color, size: 22),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
      subtitle: Text(subtitle, style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
      trailing: const Icon(Icons.chevron_right_rounded, size: 20),
      onTap: onTap,
    );
  }
}
