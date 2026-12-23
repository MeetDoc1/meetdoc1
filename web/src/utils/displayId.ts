const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Returns true if the string matches a PostgreSQL UUID v4/standard format.
 */
export function isUuid(value?: string | null): boolean {
  return Boolean(value && UUID_REGEX.test(value.trim()))
}

/**
 * Resolves the human-readable Supabase custom code (`custom_id`) for UI display.
 * Never exposes raw PostgreSQL UUIDs; non-UUID identifiers (e.g. unit test fixtures)
 * are preserved as-is, and missing/UUID-only values fall back cleanly.
 */
export function formatDisplayId(
  customId?: string | null,
  rawId?: string | null,
  fallback = 'ID Pending'
): string {
  const custom = customId?.trim() ?? ''
  if (custom.length > 0) return custom

  const raw = rawId?.trim() ?? ''
  if (raw.length > 0 && !UUID_REGEX.test(raw)) return raw

  return fallback
}
