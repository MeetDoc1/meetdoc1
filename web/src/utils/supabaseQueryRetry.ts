export interface SupabaseQueryResult<TData = unknown> {
  data: TData | null
  error: { message: string } | null
}

const TRANSIENT_NETWORK_PATTERN =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|timed out|timeout|err_connection|err_network/i

/**
 * Returns true when a Supabase client/fetch error reflects a transient browser
 * or network transport drop rather than an authorization/validation rejection.
 */
export function isTransientFetchError(message?: string | null): boolean {
  if (!message) return false
  return TRANSIENT_NETWORK_PATTERN.test(message)
}

/**
 * Retries transient network errors (such as `TypeError: Failed to fetch` during
 * upstream slowdowns) with a short linear backoff, returning immediately on
 * success or non-transient database/auth errors.
 */
export async function runQueryWithRetry<TResult extends SupabaseQueryResult>(
  execute: () => PromiseLike<TResult>,
  retries = 2,
  delayMs = 350
): Promise<TResult> {
  let attempt = 0
  while (true) {
    try {
      const result = await execute()
      if (!result.error || !isTransientFetchError(result.error.message) || attempt >= retries) {
        return result
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!isTransientFetchError(message) || attempt >= retries) {
        return { data: null, error: { message } } as TResult
      }
    }

    attempt += 1
    await new Promise((resolve) => setTimeout(resolve, delayMs * attempt))
  }
}
