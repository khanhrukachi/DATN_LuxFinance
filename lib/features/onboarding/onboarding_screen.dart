import 'package:flutter/material.dart';
import 'package:personal_financial_management/core/constants/function/on_will_pop.dart';
import 'package:personal_financial_management/setting/localization/app_localizations.dart';
import 'package:smooth_page_indicator/smooth_page_indicator.dart';

import 'onboarding_body.dart';

class OnBoardingPage extends StatefulWidget {
  const OnBoardingPage({super.key});

  @override
  State<OnBoardingPage> createState() => _OnBoardingPageState();
}

class _OnBoardingPageState extends State<OnBoardingPage> {
  final controller = PageController();
  bool isLastPage = false;
  DateTime? currentBackPressTime;
  List<Map<String, String>> listPage = [
    {
      "image": "assets/intro/home.jpg",
      "title": "home",
      "content": "view_monthly_spending_summary_and_remaining_balance",
    },
    {
      "image": "assets/intro/budget.jpg",
      "title": "budget",
      "content": "review_your_scheduled_expenses",
    },
    {
      "image": "assets/intro/add.jpg",
      "title": "add_spending",
      "content": "add_and_edit_your_daily_spending",
    },
    {
      "image": "assets/intro/share.jpg",
      "title": "share",
      "content": "share_your_spending_with_friends",
    },
    {
      "image": "assets/intro/search.jpg",
      "title": "search",
      "content": "search_for_your_expenses",
    },
    {
      "image": "assets/intro/analytic.jpg",
      "title": "statistical",
      "content": "view_your_spending_and_income_reports_through_graphs",
    },
    {
      "image": "assets/intro/profile.jpg",
      "title": "account",
      "content": "edit_personal_information_and_other_settings",
    },
    {
      "image": "assets/intro/util.jpg",
      "title": "main_shortcuts",
      "content": "edit_personal_information_and_other_settings",
    },
  ];

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tr = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;

    return WillPopScope(
      onWillPop: () => onWillPop(
        action: (now) => currentBackPressTime = now,
        currentBackPressTime: currentBackPressTime,
      ),
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: PageView.builder(
            controller: controller,
            itemCount: listPage.length,
            onPageChanged: (value) {
              setState(() => isLastPage = value == listPage.length - 1);
            },
            itemBuilder: (context, index) =>
                ItemOnBoarding(item: listPage[index]),
          ),
        ),
        bottomNavigationBar: SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                child: SmoothPageIndicator(
                  controller: controller,
                  count: listPage.length,
                  effect: WormEffect(
                    spacing: 8,
                    dotWidth: 9,
                    dotHeight: 9,
                    dotColor: colors.onSurface.withOpacity(.25),
                    activeDotColor: colors.primary,
                  ),
                  onDotClicked: (index) {
                    if (!controller.hasClients) return;
                    controller.animateToPage(
                      index,
                      duration: const Duration(milliseconds: 350),
                      curve: Curves.easeInOut,
                    );
                  },
                ),
              ),
              const SizedBox(height: 12),
              if (isLastPage)
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      minimumSize: const Size(0, 48),
                      backgroundColor: colors.primary,
                      foregroundColor: colors.onPrimary,
                    ),
                    onPressed: () => Navigator.pushReplacementNamed(context, '/login'),
                    child: Text(tr.translate('get_started')),
                  ),
                )
              else
                Row(
                  children: [
                    Expanded(
                      child: TextButton(
                        onPressed: () {
                          if (controller.hasClients) {
                            controller.jumpToPage(listPage.length - 1);
                          }
                        },
                        child: Text(tr.translate('skip'), textAlign: TextAlign.center),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          minimumSize: const Size(0, 48),
                          backgroundColor: colors.primary,
                          foregroundColor: colors.onPrimary,
                        ),
                        onPressed: () {
                          if (!controller.hasClients) return;
                          controller.nextPage(
                            duration: const Duration(milliseconds: 350),
                            curve: Curves.easeInOut,
                          );
                        },
                        child: Text(tr.translate('next'), textAlign: TextAlign.center),
                      ),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}
