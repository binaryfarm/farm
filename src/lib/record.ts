export function readString(
  record: Record<string, unknown>,
  keys: string[],
  fallback = "-"
) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === "string" && value.trim()) {
      return value
    }
  }

  return fallback
}

export function readNumber(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      return value
    }
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value)
      if (!Number.isNaN(parsed)) {
        return parsed
      }
    }
  }

  return null
}

export function readRecord(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  }

  return null
}

export function parseKeyValuePairs(value: unknown) {
  if (!value) {
    return {}
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    const pairs: Record<string, string> = {}
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "string") {
        pairs[key] = entry
      }
    }
    return pairs
  }

  const text = String(value).trim()
  if (!text) {
    return {}
  }

  return text.split(",").reduce<Record<string, string>>((pairs, chunk) => {
    const [rawKey, ...rest] = chunk.split("=")
    const key = rawKey?.trim()
    const entry = rest.join("=").trim()
    if (key && entry) {
      pairs[key] = entry
    }
    return pairs
  }, {})
}

export function parseList(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry).trim()).filter(Boolean)
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
  }

  return []
}
