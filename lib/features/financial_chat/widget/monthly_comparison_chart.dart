import 'package:flutter/material.dart';
import 'package:personal_financial_management/setting/localization/app_localizations.dart';

import 'monthly_comparison_bar.dart';

class MonthlyComparisonChart extends StatelessWidget {
  const MonthlyComparisonChart({
    super.key,
    required this.evidence,
  });

  final Map<String, dynamic> evidence;

  double? _amount(Map period, String key) {
    final value = period[key];
    return value is num && value.isFinite ? value.toDouble() : null;
  }

  @override
  Widget build(BuildContext context) {
    final current = evidence['current'];
    final previous = evidence['previous'];
    if (current is! Map || previous is! Map) return const SizedBox.shrink();
    final keys = ['amount', 'expense', 'income'].where((key) => _amount(current, key) != null && _amount(previous, key) != null).toList();
    if (keys.isEmpty) return const SizedBox.shrink();
    final vi = Localizations.localeOf(context).languageCode == 'vi';
    final textColor = Theme.of(context).colorScheme.onSurface;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: const Color(0xFF2DD8C6).withValues(alpha: 0.3),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            AppLocalizations.of(context).translate('financial_chat_comparison_chart'),
            style: TextStyle(
              color: textColor,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          for (final key in keys) ...[
            Text(key == 'expense' ? (vi ? 'Chi tiêu' : 'Expenses') : key == 'income' ? (vi ? 'Thu nhập' : 'Income') : (vi ? 'Số tiền' : 'Amount')),
            for (final entry in [previous, current]) MonthlyComparisonBar(
              label: '${entry['startDate'] ?? ''} – ${entry['endDate'] ?? ''}',
              amount: _amount(entry, key)!,
              maximum: [_amount(previous, key)!.abs(), _amount(current, key)!.abs()].reduce((a,b) => a > b ? a : b),
              color: identical(entry, previous) ? const Color(0xFF00A8CC) : const Color(0xFF2DD8C6),
            ),
          ],
        ],
      ),
    );
  }
}
