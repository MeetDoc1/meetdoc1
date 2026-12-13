import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../utils/display_id.dart';

class AdminReviewsScreen extends StatefulWidget {
  final AppState state;

  const AdminReviewsScreen({super.key, required this.state});

  @override
  State<AdminReviewsScreen> createState() => _AdminReviewsScreenState();
}

class _AdminReviewsScreenState extends State<AdminReviewsScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  void _resolveDispute(DisputeItem dispute) {
    final notesController = TextEditingController(text: 'Policy verified: Patient authorized credit refund.');
    bool grantRefund = true;

    showDialog(
      context: context,
      builder: (_) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Resolve Quality Dispute', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Dispute: ${formatDisplayId(dispute.customId, rawId: dispute.id)} • Apt: ${formatDisplayId(dispute.appointmentCustomId, rawId: dispute.appointmentId)}',
              ),
              const SizedBox(height: 6),
              Text('Issue: ${dispute.reason}', style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted)),
              const SizedBox(height: 12),
              TextField(
                controller: notesController,
                decoration: const InputDecoration(labelText: 'Resolution Notes'),
              ),
              const SizedBox(height: 8),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Grant Escrow Refund', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                value: grantRefund,
                onChanged: (val) => setDialogState(() => grantRefund = val ?? true),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: () {
                widget.state.resolveDispute(dispute.id, notesController.text.trim(), grantRefund);
                Navigator.pop(ctx);
                setState(() {});
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Dispute resolved successfully!'), backgroundColor: AppColors.success),
                );
              },
              child: const Text('Save & Resolve'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final reviews = widget.state.reviews;
    final disputes = widget.state.disputes;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Reviews & Quality Disputes'),
        bottom: TabBar(
          controller: _tabController,
          labelColor: AppColors.primary,
          indicatorColor: AppColors.primary,
          tabs: [
            Tab(text: 'Reviews (${reviews.length})'),
            Tab(text: 'Disputes (${disputes.length})'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // Tab 1: Reviews Moderation
          ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: reviews.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, idx) {
              final r = reviews[idx];
              final isVisible = r.status == 'visible';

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
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('${r.patientName} ➔ ${r.doctorName}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                        Row(
                          children: [
                            const Icon(Icons.star, color: Colors.amber, size: 16),
                            const SizedBox(width: 4),
                            Text('${r.rating}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(r.comment, style: const TextStyle(fontSize: 12, color: AppColors.lightTextBody)),
                    const Divider(height: 16),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Status: ${r.status.toUpperCase()}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: isVisible ? AppColors.success : Colors.red)),
                        Row(
                          children: [
                            OutlinedButton(
                              style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8)),
                              onPressed: () {
                                widget.state.moderateReview(r.id, isVisible ? 'hidden' : 'visible');
                                setState(() {});
                              },
                              child: Text(isVisible ? 'Hide' : 'Publish', style: const TextStyle(fontSize: 11)),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ],
                ),
              );
            },
          ),

          // Tab 2: Quality Disputes
          ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: disputes.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (context, idx) {
              final d = disputes[idx];
              final isResolved = d.status == 'RESOLVED';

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
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          formatDisplayId(d.customId, rawId: d.id),
                          style: const TextStyle(fontWeight: FontWeight.bold, color: AppColors.primary, fontSize: 13),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: isResolved ? Colors.green.withValues(alpha: 0.1) : Colors.amber.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            d.status,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                              color: isResolved ? Colors.green[800] : Colors.amber[800],
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text('${d.patientName} vs ${d.doctorName}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                    const SizedBox(height: 4),
                    Text(d.reason, style: const TextStyle(fontSize: 12, color: AppColors.lightTextBody)),
                    if (d.resolutionNotes != null) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: AppColors.lightCardAlt,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text('Notes: ${d.resolutionNotes}', style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
                      ),
                    ],
                    if (!isResolved) ...[
                      const SizedBox(height: 10),
                      Align(
                        alignment: Alignment.centerRight,
                        child: FilledButton(
                          onPressed: () => _resolveDispute(d),
                          child: const Text('Investigate & Resolve', style: TextStyle(fontSize: 11)),
                        ),
                      ),
                    ],
                  ],
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}
