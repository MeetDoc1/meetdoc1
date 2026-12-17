/** Shared FastAPI / Backend HTTP client configuration and JSON transport helper. */

export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api'
}

export async function postApiJson<TRes>(path: string, body: unknown): Promise<TRes> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'web',
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    let detail = `AI service returned HTTP ${response.status}`
    try {
      const errJson = (await response.json()) as { detail?: string }
      if (errJson?.detail) detail = errJson.detail
    } catch {
      // Preserve HTTP status fallback
    }
    throw new Error(detail)
  }

  return (await response.json()) as TRes
}
