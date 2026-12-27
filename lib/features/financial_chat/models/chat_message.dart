class ChatMessage {
  const ChatMessage(
      this.text, {
        this.user = false,
        this.errorKey,
        this.warnings = const [],
        this.evidence = const {},
        this.examples = const [],
      });

  Map<String, dynamic> toJson() => {
    'text': text, 'user': user, 'errorKey': errorKey,
    'warnings': warnings, 'evidence': evidence, 'examples': examples,
  };
  factory ChatMessage.fromJson(Map<String, dynamic> json) => ChatMessage(
    json['text']?.toString() ?? '', user: json['user'] == true,
    errorKey: json['errorKey']?.toString(),
    warnings: (json['warnings'] is List ? json['warnings'] as List : []).whereType<String>().toList(),
    evidence: json['evidence'] is Map ? Map<String, dynamic>.from(json['evidence'] as Map) : {},
    examples: (json['examples'] is List ? json['examples'] as List : []).whereType<String>().toList(),
  );
  final String text;
  final bool user;
  final String? errorKey;
  final List<String> warnings;
  final Map<String, dynamic> evidence;
  final List<String> examples;
}
