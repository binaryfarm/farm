export function parseJson<T>(value: string | null | undefined): T | null
export function parseJson<T>(value: string | null | undefined, fallback: T): T
export function parseJson<T>(
  value: string | null | undefined,
  fallback?: T
): T | null {
  if (!value || !value.trim()) {
    return fallback ?? null
  }

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback ?? null
  }
}
