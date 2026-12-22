import 'package:flutter/material.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/consultation_room_view.dart';
import '../../../utils/display_id.dart';
import 'admin_call_records_screen.dart';

class AdminAuditScreen extends StatelessWidget {
  final AppState state;

  const AdminAuditScreen({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    final auditSessions = state.auditSessions;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Active Telemetry & Security Audit'),
        actions: [
          TextButton.icon(
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => AdminCallRecordsScreen(state: state),
                ),
              );
            },
            icon: const Icon(Icons.photo_library_rounded, size: 18),
            label: const Text('Records'),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Retention Policy Banner
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppColors.primary.withValues(alpha: 0.3)),
              ),
              child: Row(
                children: [
                  Icon(Icons.security_rounded, color: AppColors.primary, size: 28),
                  SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('7-Day Telemetry Retention Policy', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                        SizedBox(height: 2),
                        Text(
                          'WebRTC signaling telemetry, connection handshakes, and diagnostic logs are automatically purged after 7 calendar days to uphold patient privacy.',
                          style: TextStyle(fontSize: 11, color: AppColors.lightTextMuted, height: 1.4),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),

            const Text('Active Telehealth Video Sessions', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            const SizedBox(height: 10),

            ...auditSessions.map((s) => Container(
                  margin: const EdgeInsets.only(bottom: 10),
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
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            formatDisplayId(s.customId, rawId: s.id),
                            style: const TextStyle(fontWeight: FontWeight.bold, color: AppColors.primary, fontSize: 13),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: s.status == 'ENDED' ? Colors.grey.withValues(alpha: 0.15) : Colors.green.withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              s.status,
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: s.status == 'ENDED' ? Colors.grey : Colors.green),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text('${s.doctorName} ➔ ${s.patientName}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                      Text('Start: ${s.startTime} (${s.durationMinutes} mins scheduled)', style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted)),
                      const Divider(height: 16),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: const [
                              Icon(Icons.lock, size: 12, color: AppColors.success),
                              SizedBox(width: 4),
                              Text('E2EE (Simulated)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.success)),
                            ],
                          ),
                          Text(s.verifiedStatus, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.primary)),
                        ],
                      ),
                      if (s.status != 'ENDED') ...[
                        const SizedBox(height: 10),
                        Builder(
                          builder: (ctx) {
                            final matched = state.appointments
                                .where((a) => a.id == s.appointmentId)
                                .firstOrNull;
                            if (matched == null || matched.callClosed) {
                              return const SizedBox.shrink();
                            }
                            return SizedBox(
                              width: double.infinity,
                              child: FilledButton.tonalIcon(
                                icon: const Icon(Icons.video_call_rounded, size: 18),
                                label: const Text(
                                  'Enter Live Call (Audit)',
                                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                                ),
                                onPressed: () {
                                  Navigator.push(
                                    ctx,
                                    MaterialPageRoute(
                                      builder: (_) => ConsultationRoomView(
                                        appointment: matched,
                                        role: 'admin',
                                        state: state,
                                        localDisplayName: 'Platform Administrator',
                                        localEmail: state.authEmail,
                                      ),
                                    ),
                                  );
                                },
                              ),
                            );
                          },
                        ),
                      ],
                    ],
                  ),
                )),

            const SizedBox(height: 20),
            const Text('Immutable Administrative Audit Trail', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            const SizedBox(height: 10),

            _buildLogItem('2026-10-31 10:15', 'Escrow Ledger Synced', 'Platform fee split calculated for TXN-9901 (25% MeetDoc revenue).'),
            _buildLogItem('2026-10-31 09:30', 'BMDC Verification Check', 'Dr. Rafiqul Islam BMDC registry verified against council records.'),
            _buildLogItem('2026-10-30 18:20', 'Refund Processed', 'Authorized 80% refund (৳800) for APT-8380 timely patient cancellation.'),
          ],
        ),
      ),
    );
  }

  Widget _buildLogItem(String time, String title, String desc) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.lightCardAlt,
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
              Text(time, style: const TextStyle(fontSize: 10, color: AppColors.lightTextMuted)),
            ],
          ),
          const SizedBox(height: 4),
          Text(desc, style: const TextStyle(fontSize: 11, color: AppColors.lightTextBody)),
        ],
      ),
    );
  }
}
