import '../models/models.dart';

class MonthlyFinanceSummary {
  final String monthKey;
  final int paidCount;
  final int refundedCount;
  final int pendingCount;
  final int failedCount;
  final int grossRevenue;
  final int doctorShare;
  final int platformIncome;
  final int refundedAmount;
  final int pendingAmount;
  final double? momGrowthPct;

  const MonthlyFinanceSummary({
    required this.monthKey,
    required this.paidCount,
    required this.refundedCount,
    required this.pendingCount,
    required this.failedCount,
    required this.grossRevenue,
    required this.doctorShare,
    required this.platformIncome,
    required this.refundedAmount,
    required this.pendingAmount,
    required this.momGrowthPct,
  });

  int get avgTicket => paidCount > 0 ? (grossRevenue / paidCount).round() : 0;
}

class _PeriodAccum {
  final String monthKey;
  int paidCount = 0;
  int refundedCount = 0;
  int pendingCount = 0;
  int failedCount = 0;
  int grossRevenue = 0;
  int doctorShare = 0;
  int platformIncome = 0;
  int refundedAmount = 0;
  int pendingAmount = 0;

  _PeriodAccum(this.monthKey);

  void add(Transaction txn) {
    if (txn.status == 'PAID') {
      paidCount += 1;
      grossRevenue += txn.totalAmount;
      doctorShare += txn.doctorShare;
      platformIncome += txn.platformFee;
    } else if (txn.status == 'REFUNDED' || txn.status == 'CREDITED') {
      refundedCount += 1;
      refundedAmount += txn.totalAmount;
    } else if (txn.status == 'PENDING') {
      pendingCount += 1;
      pendingAmount += txn.totalAmount;
    } else if (txn.status == 'FAILED') {
      failedCount += 1;
    }
  }

  MonthlyFinanceSummary finalize(double? mom) => MonthlyFinanceSummary(
        monthKey: monthKey,
        paidCount: paidCount,
        refundedCount: refundedCount,
        pendingCount: pendingCount,
        failedCount: failedCount,
        grossRevenue: grossRevenue,
        doctorShare: doctorShare,
        platformIncome: platformIncome,
        refundedAmount: refundedAmount,
        pendingAmount: pendingAmount,
        momGrowthPct: mom,
      );
}

String? extractMonthKey(String? rawDate) {
  if (rawDate == null) return null;
  final m = RegExp(r'^(\d{4})-(\d{2})').firstMatch(rawDate.trim());
  if (m == null) return null;
  final month = int.tryParse(m.group(2) ?? '');
  if (month == null || month < 1 || month > 12) return null;
  return '${m.group(1)}-${m.group(2)}';
}

const List<String> _enMonths = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const List<String> _bnMonths = [
  'জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে',
];

String formatMonthKeyLabel(String monthKey, {String language = 'en'}) {
  final parts = monthKey.split('-');
  if (parts.length != 2) return monthKey;
  final month = int.tryParse(parts[1]);
  if (month == null || month < 1 || month > 12) return monthKey;
  final names = language == 'bn' ? _bnMonths : _enMonths;
  return '${names[month - 1]} ${parts[0]}';
}

String formatBdt(int amount) {
  final str = amount.abs().toString();
  final buf = StringBuffer();
  for (int i = 0; i < str.length; i++) {
    if (i > 0 && (str.length - i) % 3 == 0) {
      buf.write(',');
    }
    buf.write(str[i]);
  }
  return '${amount < 0 ? '-' : ''}৳$buf';
}

({MonthlyFinanceSummary overall, List<MonthlyFinanceSummary> monthsDesc})
    buildMobileIncomeReport(List<Transaction> transactions) {
  final overall = _PeriodAccum('all');
  final byMonth = <String, _PeriodAccum>{};

  for (final t in transactions) {
    overall.add(t);
    final key = extractMonthKey(t.date);
    if (key == null) continue;
    byMonth.putIfAbsent(key, () => _PeriodAccum(key)).add(t);
  }

  final ascKeys = byMonth.keys.toList()..sort();
  final ascSummaries = <MonthlyFinanceSummary>[];
  for (int i = 0; i < ascKeys.length; i++) {
    final acc = byMonth[ascKeys[i]]!;
    double? mom;
    if (i > 0) {
      final prev = byMonth[ascKeys[i - 1]]!.platformIncome;
      if (prev > 0) {
        mom = (((acc.platformIncome - prev) / prev) * 1000).round() / 10.0;
      } else if (acc.platformIncome > 0) {
        mom = 100.0;
      } else {
        mom = 0.0;
      }
    }
    ascSummaries.add(acc.finalize(mom));
  }

  return (
    overall: overall.finalize(null),
    monthsDesc: ascSummaries.reversed.toList(),
  );
}
