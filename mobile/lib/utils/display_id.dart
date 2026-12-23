final RegExp _uuidRegex = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
  caseSensitive: false,
);

/// Returns true if [value] matches a PostgreSQL UUID format.
bool isUuidString(String? value) {
  final trimmed = value?.trim() ?? '';
  return trimmed.isNotEmpty && _uuidRegex.hasMatch(trimmed);
}

/// Resolves the human-readable Supabase `custom_id` code for UI display.
/// Never exposes raw PostgreSQL UUIDs; non-UUID identifiers (e.g. unit test
/// fixtures) are preserved, and missing/UUID-only values fall back cleanly.
String formatDisplayId(
  String? customId, {
  String? rawId,
  String fallback = 'ID Pending',
}) {
  final custom = customId?.trim() ?? '';
  if (custom.isNotEmpty) return custom;

  final raw = rawId?.trim() ?? '';
  if (raw.isNotEmpty && !_uuidRegex.hasMatch(raw)) return raw;

  return fallback;
}
