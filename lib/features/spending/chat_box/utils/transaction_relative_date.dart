/// Shared relative-day recognition for date, category evidence and note.
class TransactionRelativeDate {
  static const _word = r'[a-zA-ZÀ-ỹĐđ0-9]';
  static final Map<int, RegExp> _patterns = {
    -2: _pattern(r'hôm kia|hom kia|day before yesterday'),
    -1: _pattern(r'(?:hôm|hom|sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem|khuya)\s+qua|yesterday|last night'),
    0: _pattern(r'(?:hôm|hom|sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem|khuya)\s+nay|today|this morning|this afternoon|this evening'),
    1: _pattern(r'ngày mai|ngay mai|tomorrow'),
    2: _pattern(r'ngày kia|ngay kia|day after tomorrow'),
  };
  static RegExp _pattern(String body) =>
      RegExp('(?<!$_word)(?:$body)(?!$_word)', caseSensitive: false);

  // Do not match a shorter phrase inside a longer one (day before yesterday).
  static List<MapEntry<int, RegExpMatch>> _matches(String input) {
    final hits = <MapEntry<int, RegExpMatch>>[];
    for (final entry in _patterns.entries) {
      for (final match in entry.value.allMatches(input)) {
        hits.add(MapEntry(entry.key, match));
      }
    }
    hits.sort((a, b) => (b.value.end - b.value.start)
        .compareTo(a.value.end - a.value.start));
    final accepted = <MapEntry<int, RegExpMatch>>[];
    for (final hit in hits) {
      if (!accepted.any((e) => e.value.start < hit.value.end &&
          hit.value.start < e.value.end)) accepted.add(hit);
    }
    accepted.sort((a, b) => a.value.start.compareTo(b.value.start));
    return accepted;
  }

  static DateTime? resolve(String input, DateTime now) {
    final hits = _matches(input);
    if (hits.isEmpty) return null;
    return DateTime(now.year, now.month, now.day + hits.first.key);
  }

  static String strip(String input) {
    var result = input;
    for (final hit in _matches(input).reversed) {
      final m = hit.value;
      result = result.replaceRange(m.start, m.end, ' ');
    }
    return result;
  }
}
