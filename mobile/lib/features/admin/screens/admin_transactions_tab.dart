import 'package:flutter/material.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../utils/display_id.dart';

class AdminTransactionsTab extends StatefulWidget {
  final AppState state;

  const AdminTransactionsTab({super.key, required this.state});

  @override
  State<AdminTransactionsTab> createState() => _AdminTransactionsTabState();
}

class _AdminTransactionsTabState extends State<AdminTransactionsTab> {
  void _showRefundDialog(Transaction txn) {
    final reasonController = TextEditingController();

    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Authorize Escrow Refund', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Transaction: ${formatDisplayId(txn.customId, rawId: txn.id)} • Apt: ${formatDisplayId(txn.appointmentCustomId, rawId: txn.appointmentId)}',
            ),
            const SizedBox(height: 6),
            Text('Refund Amount: ৳${txn.totalAmount}', style: const TextStyle(fontWeight: FontWeight.bold, color: AppColors.primary)),
            const SizedBox(height: 12),
            TextField(
              controller: reasonController,
              decoration: const InputDecoration(labelText: 'Administrative Justification'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () {
              final reason = reasonController.text.trim().isNotEmpty
                  ? reasonController.text.trim()
                  : 'Authorized by Chief Administrator';
              widget.state.authorizeRefund(txn.id, reason);
              Navigator.pop(context);
              setState(() {});
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Refund of ৳${txn.totalAmount} authorized and processed!'), backgroundColor: AppColors.success),
              );
            },
            child: const Text('Authorize Refund'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final txns = widget.state.transactions;

    return Scaffold(
      body: txns.isEmpty
          ? const Center(child: Text('No transactions recorded.'))
          : ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: txns.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, idx) {
                final txn = txns[idx];
                final isPaid = txn.status == 'PAID';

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
                            formatDisplayId(txn.customId, rawId: txn.id),
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: AppColors.primary),
                          ),
                          StatusBadge(status: txn.status),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text('${txn.patientName} ➔ ${txn.doctorName}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                      Text('${txn.paymentMethod} • ${txn.date}', style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted)),
                      const Divider(height: 16),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Doctor Share (75%): ৳${txn.doctorShare}', style: const TextStyle(fontSize: 12)),
                              Text('Platform Revenue (25%): ৳${txn.platformFee}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: AppColors.primary)),
                            ],
                          ),
                          Text('৳${txn.totalAmount}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                        ],
                      ),
                      if (isPaid) ...[
                        const SizedBox(height: 10),
                        Align(
                          alignment: Alignment.centerRight,
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.red,
                              side: const BorderSide(color: Colors.red),
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            ),
                            onPressed: () => _showRefundDialog(txn),
                            child: const Text('Authorize Refund', style: TextStyle(fontSize: 11)),
                          ),
                        ),
                      ],
                    ],
                  ),
                );
              },
            ),
    );
  }
}
