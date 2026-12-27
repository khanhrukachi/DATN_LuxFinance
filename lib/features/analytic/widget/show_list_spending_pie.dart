import 'package:flutter/material.dart';
import 'package:personal_financial_management/core/constants/function/route_function.dart';
import 'package:personal_financial_management/core/constants/list.dart';
import 'package:personal_financial_management/features/analytic/widget/analytic_style.dart';
import 'package:personal_financial_management/features/main/home/view_list_spending_screen.dart';
import 'package:personal_financial_management/setting/localization/app_localizations.dart';
import 'package:personal_financial_management/models/spending.dart';
const _groupTitles = <String>{
  'expense', 'expense_living', 'expense_fixed', 'expense_unexpected',
  'income', 'investment_saving', 'loan_borrow', 'current_money', 'new_group',
};

bool _isValidCategory(int index) {
  if (index < 0 || index >= listType.length) return false;
  final category = listType[index];
  final isParent = category['isParent'].toString().toLowerCase() == 'true';
  return !isParent && !_groupTitles.contains(category['title']);
}

Widget showListSpendingPie({required List<Spending> list}) {
  final grouped = <int, List<Spending>>{};
  for (final item in list) {
    if (!_isValidCategory(item.type) || item.money == 0) continue;
    grouped.putIfAbsent(item.type, () => <Spending>[]).add(item);
  }
  final categoryIds = grouped.keys.toList()..sort();
  final total = grouped.values.expand((items) => items)
      .fold<int>(0, (s, e) => s + e.money.abs());
  return ListView.builder(shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
    itemCount: categoryIds.length,
    itemBuilder: (context, position) {
      final index = categoryIds[position];
      final items = grouped[index]!;
      final sum = items.fold<int>(0, (s, e) => s + e.money);
      final share = total == 0 ? 0.0 : items.fold<int>(0, (s, e) => s + e.money.abs()) / total;
      return Container(margin: const EdgeInsets.symmetric(vertical: 5),
        padding: const EdgeInsets.all(4), decoration: AnalyticStyle.decoration(context),
        child: AnalyticCategoryRow(
          title: AppLocalizations.of(context).translate(listType[index]['title'] ?? 'other'),
          image: listType[index]['image'], amount: sum, share: share,
          color: AnalyticStyle.palette[index % AnalyticStyle.palette.length],
          onTap: () => Navigator.of(context).push(createRoute(
              screen: ViewListSpendingPage(spendingList: items), begin: const Offset(1, 0))),
        ),
      );
    },
  );
}
