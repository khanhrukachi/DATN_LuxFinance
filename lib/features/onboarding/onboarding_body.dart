import 'package:flutter/material.dart';
import 'package:personal_financial_management/setting/localization/app_localizations.dart';

class ItemOnBoarding extends StatelessWidget {
  const ItemOnBoarding({super.key, required this.item});
  final Map<String, String> item;

  @override
  Widget build(BuildContext context) {
    final tr = AppLocalizations.of(context);
    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20),
        child: Column(
          children: [
            Text(
              tr.translate(item['title']!),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            Text(
              tr.translate(item['content']!),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 16),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: (constraints.maxHeight - 140).clamp(80.0, 650.0).toDouble(),
              child: Image.asset(item['image']!, fit: BoxFit.contain),
            ),
          ],
        ),
      ),
    );
  }
}
