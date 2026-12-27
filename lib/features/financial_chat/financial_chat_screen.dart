import 'dart:async';
import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:personal_financial_management/setting/localization/app_localizations.dart';

import 'data/chat_data_source.dart';
import 'models/chat_message.dart';
import 'services/chat_api.dart';
import 'services/chat_api_exception.dart';
import 'widget/chat_amount_input_dialog.dart';
import 'widget/chat_app_bar.dart';
import 'utils/chat_category_label.dart';
import 'widget/chat_category_picker_sheet.dart';
import 'widget/chat_composer.dart';
import 'widget/chat_message_bubble.dart';
import 'widget/chat_retry_button.dart';
import 'widget/chat_thinking_indicator.dart';
import 'widget/chat_welcome.dart';

class FinancialChatScreen extends StatefulWidget {
  const FinancialChatScreen({
    super.key,
    required this.categoryCatalog,
    this.baseUrl = const String.fromEnvironment(
      'ML_BASE_URL',
      defaultValue: 'https://datn-luxfinance.onrender.com',
      // defaultValue: 'http://10.0.2.2:8000',
    ),
  });

  final String baseUrl;
  final List<Map<String, dynamic>> categoryCatalog;

  @override
  State<FinancialChatScreen> createState() => _FinancialChatScreenState();
}

class _FinancialChatScreenState extends State<FinancialChatScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final _source = ChatDataSource();
  final _messages = <ChatMessage>[];
  late ChatApi _api;
  int _generation = 0;
  bool _restoring = true;
  bool _amountOpen = false;
  StreamSubscription<User?>? _authChanges;
  String? _uid;
  bool _busy = false;
  bool _checking = false;
  bool _sessionChanged = false;
  String? _retryQuestion;
  final _confirmedContext = <String, dynamic>{};
  bool get _dark => Theme.of(context).brightness == Brightness.dark;

  Color get _background =>
      _dark ? const Color(0xFF0E1C22) : const Color(0xFFF3F9FA);

  @override
  void initState() {
    super.initState();
    _uid = FirebaseAuth.instance.currentUser?.uid;
    _api = ChatApi(baseUrl: widget.baseUrl);
    _restore();
    _authChanges = FirebaseAuth.instance.authStateChanges().listen((user) {
      if (!mounted || user?.uid == _uid) return;
      _generation++;
      _api.close();
      _source.clearCache();
      setState(() {
        _sessionChanged = true;
        _busy = false;
        _messages.clear();
        _input.clear();
        _retryQuestion = null;
        _confirmedContext.clear();
      });
    });
  }

  String get _storageKey => 'financial_chat_v2_${_uid ?? "anonymous"}';
  Future<void> _restore() async {
    try {
      if (_uid == null) return;
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_storageKey);
      if (!mounted || _sessionChanged || raw == null) return;
      final decoded = jsonDecode(raw);
      if (decoded is List) {
        setState(() => _messages.addAll(decoded.whereType<Map>().map((m) => ChatMessage.fromJson(Map<String,dynamic>.from(m)))));
      }
    } catch (_) { /* Invalid local history must not block chat. */ }
    finally { if (mounted) setState(() => _restoring = false); }
  }
  Future<void> _save() async {
    if (_uid == null || _sessionChanged) return;
    final key = _storageKey;
    // Store text only, not detailed transaction evidence or authentication tokens.
    final data = jsonEncode(_messages.where((m) => m.errorKey == null).map((m) => {'text': m.text, 'user': m.user}).toList());
    try { final prefs = await SharedPreferences.getInstance(); await prefs.setString(key, data); } catch (_) {}
  }
  void _stop() {
    if (!_busy) return;
    _generation++;
    _api.close();
    _api = ChatApi(baseUrl: widget.baseUrl);
    setState(() {
      _busy = false;
      _retryQuestion = _messages.any((m) => m.user) ? _messages.lastWhere((m) => m.user).text : null;
    });
  }
  @override
  void dispose() {
    _authChanges?.cancel();
    _api.close();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _scrollDown() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _scroll.hasClients) {
        _scroll.animateTo(
          _scroll.position.maxScrollExtent,
          duration: const Duration(milliseconds: 250),
          curve: Curves.easeOut,
        );
      }
    });
  }

  void _notice(String key) => ScaffoldMessenger.of(
    context,
  ).showSnackBar(SnackBar(content: Text(AppLocalizations.of(context).translate(key))));

  String _errorKey(Object error) {
    if (error is ChatApiException) return error.key;
    if (error is TimeoutException) return 'financial_chat_timeout';
    if (error is FirebaseException) {
      return error.code == 'permission-denied'
          ? 'financial_chat_firestore_permission'
          : error.code == 'unavailable'
          ? 'financial_chat_firestore_unavailable'
          : 'financial_chat_firestore_error';
    }
    if (error is StateError && error.message.toString().startsWith('financial_chat_')) {
      return error.message.toString();
    }
    return 'financial_chat_unexpected_error';
  }

  Future<void> _send([String? preset, bool retry = false]) async {
    final question = (preset ?? _input.text).trim();
    if (_busy || _checking || _restoring || _amountOpen || _sessionChanged || question.isEmpty) return;
    if (question.length > 2000) {
      _notice('financial_chat_question_length_limit');
      return;
    }
    final uid = _uid;
    if (uid == null) {
      _notice('financial_chat_login_required');
      return;
    }
    final generation = ++_generation;
    final requestContext = Map<String, dynamic>.from(_confirmedContext);
    _confirmedContext.clear();
    final history = _messages
        .where((m) => m.errorKey == null && m.text.trim().isNotEmpty)
        .map((m) => <String, String>{'role': m.user ? 'user' : 'assistant', 'content': m.text})
        .toList();
    if (retry) {
      final index = history.lastIndexWhere((m) => m['role'] == 'user' && m['content'] == question);
      if (index >= 0) history.removeRange(index, history.length);
    }
    setState(() {
      _busy = true;
      _retryQuestion = null;
      if (!retry) _messages.add(ChatMessage(question, user: true));
      if (retry && _messages.isNotEmpty && _messages.last.errorKey != null) {
        _messages.removeLast();
      }
    });
    _input.clear();
    unawaited(_save());
    _scrollDown();
    var stage = 'firestore';
    try {
      debugPrint('CHAT: Reading user transactions and budgets');
      final snapshot = await _source
          .load(uid, forceRefresh: true)
          .timeout(const Duration(seconds: 120));
      if (!mounted || _sessionChanged || generation != _generation) return;
      stage = 'api';
      debugPrint('CHAT: Calling backend at ${widget.baseUrl}');
      final reply = await _api.ask(
        uid: uid,
        question: question,
        snapshot: snapshot,
        catalog: _localizedCatalog(context),
        languageCode: Localizations.localeOf(context).languageCode,
        history: history,
        additionalContext: requestContext,
      );

      if (!mounted || _sessionChanged || generation != _generation) return;

      setState(() {
        _messages.add(
          ChatMessage(
            reply.answer,
            warnings: reply.warnings,
            evidence: reply.evidence,
            examples: reply.supportedExamples,
          ),
        );
      });
      if (reply.needsInput.contains('available_balance') ||
          reply.needsInput.contains('rent_amount') || reply.needsInput.contains('target_amount')) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && !_sessionChanged && generation == _generation) {
            _provideAmount(
              question,
              reply.needsInput.contains('available_balance')
                  ? 'available_balance'
                  : reply.needsInput.contains('rent_amount') ? 'rent_amount' : 'target_amount',
            );
          }
        });
      }
    } catch (error, stackTrace) {
      debugPrint('CHAT ERROR [$stage]: $error');
      debugPrintStack(stackTrace: stackTrace);
      if (!mounted || _sessionChanged || generation != _generation) return;
      final key = _errorKey(error);
      setState(() {
        _messages.add(ChatMessage('', errorKey: key));
        _retryQuestion = question;
      });
    } finally {
      if (mounted && generation == _generation) {
        setState(() => _busy = false);
        unawaited(_save());
        _scrollDown();
      }
    }
  }

  Future<void> _provideAmount(String question, String field) async {
    if (_amountOpen) return;
    setState(() => _amountOpen = true);
    final controller = TextEditingController();
    final value = await showDialog<double>(
      context: context,
      builder: (_) => ChatAmountInputDialog(
        controller: controller,
        field: field,
      ),
    );
    controller.dispose();
    if (!mounted) return;
    setState(() => _amountOpen = false);
    if (_sessionChanged || value == null) return;
    _confirmedContext[field] = value;
    await _send(question, true);

  }

  List<Map<String, dynamic>> _localizedCatalog(BuildContext context) => [
    for (final category in widget.categoryCatalog)
      {
        ...category,
        'display_name': chatCategoryLabel(
          context,
          category['title'] ?? category['id'],
          catalog: widget.categoryCatalog,
        ),
      },
  ];

  void _chooseCategory() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: _background,
      shape: RoundedRectangleBorder(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
        side: BorderSide(color: const Color(0xFF2DD8C6).withOpacity(.16)),
      ),
      clipBehavior: Clip.antiAlias,
      builder: (_) => ChatCategoryPickerSheet(
        categoryCatalog: _localizedCatalog(context),
        onSelect: (name) {
          _input.text = AppLocalizations.of(context).translate('financial_chat_category_question').replaceAll('{name}', name);
          _input.selection = TextSelection.collapsed(offset: _input.text.length);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _background,
      appBar: ChatAppBar(
        backgroundColor: _background,
        onBack: () { Navigator.maybePop(context); },
        onChooseCategory: _chooseCategory,
        canChooseCategory: !_busy && !_sessionChanged && !_restoring && !_amountOpen,
        canClear: !_busy && !_sessionChanged && !_restoring && !_amountOpen && _messages.isNotEmpty,
        onClear: () { setState(() {
          _messages.clear();
          _retryQuestion = null;
          _confirmedContext.clear();
        }); unawaited(_save()); },
      ),
      body: _sessionChanged
          ? Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(AppLocalizations.of(context).translate('financial_chat_session_changed')),
        ),
      )
          : SafeArea(
        child: Column(
          children: [
            Expanded(
              child: _restoring ? const Center(child: CircularProgressIndicator()) : _messages.isEmpty
                  ? ChatWelcome(onSend: (text) => _send(text))
                  : ListView.builder(
                controller: _scroll,
                padding: const EdgeInsets.all(16),
                itemCount: _messages.length + (_busy ? 1 : 0),
                itemBuilder: (context, index) {
                  if (index < _messages.length) {
                    return ChatMessageBubble(
                      message: _messages[index],
                      categoryCatalog: _localizedCatalog(context),
                      exampleEnabled: !_busy,
                      onExampleTap: (example) => _send(example),
                    );
                  }
                  return ChatThinkingIndicator(
                    label: AppLocalizations.of(context).translate('financial_chat_analyzing'),
                  );
                },
              ),
            ),
            if (_retryQuestion != null && !_busy)
              ChatRetryButton(
                label: AppLocalizations.of(context).translate('financial_chat_retry'),
                onTap: () => _send(_retryQuestion, true),
              ),
            ChatComposer(
              controller: _input,
              enabled: !_busy && !_restoring && !_amountOpen,
              busy: _busy,
              onStop: _stop,
              canSubmit: !_busy && !_checking && !_sessionChanged && !_restoring && !_amountOpen,
              onSend: () => _send(),
            ),
          ],
        ),
      ),
    );
  }
}
