import 'package:flutter/material.dart';
import 'package:personal_financial_management/setting/localization/app_localizations.dart';

import 'chat_suggestion_tile.dart';
import 'chat_assistant_avatar.dart';

class ChatWelcome extends StatelessWidget {
  const ChatWelcome({super.key, required this.onSend});

  final ValueChanged<String> onSend;

  static const _teal = Color(0xFF2DD8C6);

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
      children: [
        Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: dark
                  ? [const Color(0xFF163A46), const Color(0xFF16463F)]
                  : [const Color(0xFFE1F7FF), const Color(0xFFDCF9F1)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(26),
            border: Border.all(color: _teal.withOpacity(.18)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const ChatAssistantAvatar(size: 54),
              const SizedBox(height: 22),
              Text(
                AppLocalizations.of(context).translate('financial_chat_welcome_title'),
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: colors.onSurface,
                  height: 1.25,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                AppLocalizations.of(context).translate('financial_chat_welcome'),
                style: TextStyle(
                  color: colors.onSurface.withOpacity(.68),
                  height: 1.6,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 26),
        Text(
          AppLocalizations.of(context).translate('financial_chat_suggestions'),
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 15,
            color: colors.onSurface.withOpacity(.75),
          ),
        ),
        const SizedBox(height: 14),
        for (final item in <(String,String,IconData)>[
          ('So sánh chi tiêu tháng này với tháng 9','Compare spending this month with September',Icons.bar_chart),
          ('Có ai đang nợ tiền tôi không?','Who owes me money?',Icons.people_outline),
          ('Tôi đang nợ ai?','Who do I owe money to?',Icons.receipt_long),
          ('Phân tích hành vi chi tiêu','Analyze my spending behavior',Icons.insights),
          ('Kiểm tra giao dịch bất thường','Check unusual transactions',Icons.warning_amber),
          ('Lập kế hoạch tiết kiệm','Create a savings plan',Icons.savings),
          ('Số dư và thu nhập tháng này','Balance and income this month',Icons.account_balance_wallet),
        ]) ChatSuggestionTile(title: Localizations.localeOf(context).languageCode == 'en' ? item.$2 : item.$1, icon: item.$3, onTap: () => onSend(Localizations.localeOf(context).languageCode == 'en' ? item.$2 : item.$1)),
        ChatSuggestionTile(
          title: AppLocalizations.of(context).translate('financial_chat_question_summary'),
          icon: Icons.account_balance_wallet_outlined,
          onTap: () => onSend(AppLocalizations.of(context).translate('financial_chat_question_summary')),
        ),
        ChatSuggestionTile(
          title: AppLocalizations.of(context).translate('financial_chat_question_budget'),
          icon: Icons.savings_outlined,
          onTap: () => onSend(AppLocalizations.of(context).translate('financial_chat_question_budget')),
        ),
        ChatSuggestionTile(
          title: AppLocalizations.of(context).translate('financial_chat_question_forecast'),
          icon: Icons.trending_up_rounded,
          onTap: () => onSend(AppLocalizations.of(context).translate('financial_chat_question_forecast')),
        ),
      ],
    );
  }
}
