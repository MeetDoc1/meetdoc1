import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../models/models.dart';
import '../../../shared/widgets/status_badge.dart';
import '../../../state/app_state.dart';
import '../../../utils/display_id.dart';
import '../../../utils/finance_metrics.dart';

class AdminTransactionsTab extends StatefulWidget {
  final AppState state;

  const AdminTransactionsTab({super.key, required this.state});

  @override
  State<AdminTransactionsTab> createState() => _AdminTransactionsTabState();
}

class _AdminTransactionsTabState extends State<AdminTransactionsTab> {
  String _selectedMonth = 'all';
  String _selectedStatus = 'all';

  void _showRefundDialog(Transaction txn) {
    final reasonController = TextEditingController();

    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text(
          'Authorize refund',
          style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${formatDisplayId(txn.customId, rawId: txn.id)} · ${formatDisplayId(txn.appointmentCustomId, rawId: txn.appointmentId)}',
            ),
            const SizedBox(height: 6),
            Text(
              'Amount: ${formatBdt(txn.totalAmount)}',
              style: const TextStyle(
                fontWeight: FontWeight.w600,
                color: AppColors.primary,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: reasonController,
              decoration: const InputDecoration(labelText: 'Refund reason'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () {
              final reason = reasonController.text.trim().isNotEmpty
                  ? reasonController.text.trim()
                  : 'Authorized by administrator';
              widget.state.authorizeRefund(txn.id, reason);
              Navigator.pop(context);
              setState(() {});
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text('Refund of ${formatBdt(txn.totalAmount)} processed'),
                  backgroundColor: AppColors.success,
                ),
              );
            },
            child: const Text('Authorize refund'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final border = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final muted = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final surface = Theme.of(context).cardTheme.color ??
        (isDark ? AppColors.darkCard : AppColors.lightCard);

    final txns = widget.state.transactions;
    final report = buildMobileIncomeReport(txns);

    final activeSummary = _selectedMonth == 'all'
        ? report.overall
        : report.monthsDesc.firstWhere(
            (m) => m.monthKey == _selectedMonth,
            orElse: () => report.overall,
          );

    final periodTxns = _selectedMonth == 'all'
        ? txns
        : txns.where((t) => extractMonthKey(t.date) == _selectedMonth).toList();

    final filteredTxns = periodTxns.where((t) {
      if (_selectedStatus == 'REFUNDED') {
        return t.status == 'REFUNDED' || t.status == 'CREDITED';
      }
      if (_selectedStatus != 'all') {
        return t.status == _selectedStatus;
      }
      return true;
    }).toList();

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 96),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
        // Month filter bar
        if (report.monthsDesc.isNotEmpty) ...[
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _buildMonthChip(
                  label: lang == 'bn' ? 'সব মাস' : 'All months',
                  selected: _selectedMonth == 'all',
                  onTap: () => setState(() => _selectedMonth = 'all'),
                ),
                const SizedBox(width: 8),
                ...report.monthsDesc.map(
                  (m) => Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: _buildMonthChip(
                      label: formatMonthKeyLabel(m.monthKey, language: lang),
                      selected: _selectedMonth == m.monthKey,
                      onTap: () => setState(
                        () => _selectedMonth =
                            _selectedMonth == m.monthKey ? 'all' : m.monthKey,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
        ],

        // 2x2 Monthly Business Income KPIs
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisSpacing: 10,
          mainAxisSpacing: 10,
          childAspectRatio: 1.75,
          children: [
            _IncomeKpiTile(
              label: lang == 'bn' ? 'মোট গ্রস আয়' : 'Gross volume',
              value: formatBdt(activeSummary.grossRevenue),
              sub: '${activeSummary.paidCount} settled · avg ${formatBdt(activeSummary.avgTicket)}',
              accentColor: AppColors.accent,
              surface: surface,
              border: border,
              muted: muted,
            ),
            _IncomeKpiTile(
              label: lang == 'bn' ? 'প্ল্যাটফর্ম নিট আয় (২৫%)' : 'Net income (25%)',
              value: formatBdt(activeSummary.platformIncome),
              sub: activeSummary.momGrowthPct == null
                  ? (lang == 'bn' ? 'প্ল্যাটফর্ম মার্জিন' : 'Platform earnings')
                  : '${activeSummary.momGrowthPct! >= 0 ? '+' : ''}${activeSummary.momGrowthPct}% vs prev month',
              accentColor: AppColors.primary,
              surface: surface,
              border: border,
              muted: muted,
            ),
            _IncomeKpiTile(
              label: lang == 'bn' ? 'ডাক্তার শেয়ার (৭৫%)' : 'Doctor share (75%)',
              value: formatBdt(activeSummary.doctorShare),
              sub: lang == 'bn' ? 'চিকিৎসক প্রাপ্য' : 'Clinical payout share',
              accentColor: isDark ? AppColors.darkTextTitle : AppColors.lightTextTitle,
              surface: surface,
              border: border,
              muted: muted,
            ),
            _IncomeKpiTile(
              label: lang == 'bn' ? 'রিফান্ড ও বকেয়া' : 'Refunded',
              value: formatBdt(activeSummary.refundedAmount),
              sub: '${activeSummary.refundedCount} reversed · ${formatBdt(activeSummary.pendingAmount)} pending',
              accentColor: AppColors.danger,
              surface: surface,
              border: border,
              muted: muted,
            ),
          ],
        ),
        const SizedBox(height: 16),

        // Monthly Business Income Statement list
        if (report.monthsDesc.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  lang == 'bn' ? 'মাসিক আয়ের বিবরণী' : 'Monthly income statement',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5),
                ),
                const SizedBox(height: 4),
                Text(
                  lang == 'bn'
                      ? 'যেকোনো মাসে ট্যাপ করে লেনদেন ফিল্টার করুন'
                      : 'Tap a month to filter transactions below',
                  style: TextStyle(fontSize: 12, color: muted),
                ),
                const SizedBox(height: 12),
                ...report.monthsDesc.map((m) {
                  final isSel = _selectedMonth == m.monthKey;
                  return InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => setState(
                      () => _selectedMonth = isSel ? 'all' : m.monthKey,
                    ),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                      margin: const EdgeInsets.only(bottom: 6),
                      decoration: BoxDecoration(
                        color: isSel
                            ? AppColors.primary.withValues(alpha: 0.08)
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: isSel
                              ? AppColors.primary.withValues(alpha: 0.35)
                              : border,
                        ),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  formatMonthKeyLabel(m.monthKey, language: lang),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 13.5,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${m.paidCount} paid · Gross ${formatBdt(m.grossRevenue)}',
                                  style: TextStyle(fontSize: 11.5, color: muted),
                                ),
                              ],
                            ),
                          ),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(
                                formatBdt(m.platformIncome),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 14,
                                  color: AppColors.primary,
                                  fontFeatures: [FontFeature.tabularFigures()],
                                ),
                              ),
                              if (m.momGrowthPct != null)
                                Text(
                                  '${m.momGrowthPct! >= 0 ? '+' : ''}${m.momGrowthPct}% MoM',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: m.momGrowthPct! >= 0
                                        ? AppColors.success
                                        : AppColors.danger,
                                  ),
                                )
                              else
                                Text(
                                  'Baseline',
                                  style: TextStyle(fontSize: 11, color: muted),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              ],
            ),
          ),
          const SizedBox(height: 16),
        ],

        // Status filters
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              _buildStatusPill('all', 'All (${periodTxns.length})'),
              const SizedBox(width: 8),
              _buildStatusPill('PAID', 'Paid'),
              const SizedBox(width: 8),
              _buildStatusPill('PENDING', 'Pending'),
              const SizedBox(width: 8),
              _buildStatusPill('REFUNDED', 'Refunded'),
              const SizedBox(width: 8),
              _buildStatusPill('FAILED', 'Failed'),
            ],
          ),
        ),
        const SizedBox(height: 12),

        if (filteredTxns.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 32),
            child: Center(
              child: Text(
                lang == 'bn' ? 'কোনো লেনদেন পাওয়া যায়নি' : 'No matching transactions',
                style: TextStyle(color: muted, fontSize: 13.5),
              ),
            ),
          )
        else
          ...filteredTxns.map((txn) {
            final isPaid = txn.status == 'PAID';
            return Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: surface,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        formatDisplayId(txn.customId, rawId: txn.id),
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 13,
                          color: AppColors.primary,
                        ),
                      ),
                      StatusBadge(status: txn.status, language: lang),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${txn.patientName} · ${txn.doctorName}',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${txn.paymentMethod} · ${txn.date}',
                    style: TextStyle(fontSize: 11.5, color: muted),
                  ),
                  const Divider(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Doctor share: ${formatBdt(txn.doctorShare)}',
                            style: TextStyle(fontSize: 12, color: muted),
                          ),
                          Text(
                            'Platform fee: ${formatBdt(txn.platformFee)}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                      Text(
                        formatBdt(txn.totalAmount),
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                          fontFeatures: [FontFeature.tabularFigures()],
                        ),
                      ),
                    ],
                  ),
                  if (isPaid) ...[
                    const SizedBox(height: 10),
                    Align(
                      alignment: Alignment.centerRight,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppColors.danger,
                          side: BorderSide(color: AppColors.danger.withValues(alpha: 0.45)),
                          minimumSize: const Size(0, 34),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        ),
                        onPressed: () => _showRefundDialog(txn),
                        child: const Text('Authorize refund', style: TextStyle(fontSize: 12)),
                      ),
                    ),
                  ],
                ],
              ),
            );
          }),
      ],
      ),
    );
  }

  Widget _buildMonthChip({
    required String label,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return ChoiceChip(
      label: Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
      selected: selected,
      onSelected: (_) => onTap(),
      visualDensity: VisualDensity.compact,
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
    );
  }

  Widget _buildStatusPill(String status, String label) {
    final selected = _selectedStatus == status;
    return ChoiceChip(
      label: Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
      selected: selected,
      onSelected: (_) => setState(() => _selectedStatus = status),
      visualDensity: VisualDensity.compact,
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
    );
  }
}

class _IncomeKpiTile extends StatelessWidget {
  final String label;
  final String value;
  final String sub;
  final Color accentColor;
  final Color surface;
  final Color border;
  final Color muted;

  const _IncomeKpiTile({
    required this.label,
    required this.value,
    required this.sub,
    required this.accentColor,
    required this.surface,
    required this.border,
    required this.muted,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w500, color: muted),
          ),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w700,
              color: accentColor,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
          Text(
            sub,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 10.5, color: muted),
          ),
        ],
      ),
    );
  }
}
