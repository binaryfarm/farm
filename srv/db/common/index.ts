import type { SecretEnvBinding } from "../../docker"

export { Model } from "./Model"
export { persistedPayload } from "./PersistedPayload"
export { hydrateModel, hydrateModels, Repository } from "./Repository"

export type ManagedDesiredStatus = "running" | "stopped"

export function normalizeText(value?: string | null): string | null {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

export function parseManagedDesiredStatus(value: string): ManagedDesiredStatus {
  if (value === "running" || value === "stopped") {
    return value
  }
  throw new Error(`Invalid desired status: ${value}`)
}

export function normalizeStringRecord(
  input: Record<string, string> | null | undefined
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(input ?? {})) {
    const name = key.trim()
    if (!name) continue
    result[name] = value
  }
  return result
}

export function normalizeSecretEnvBindings(
  input: SecretEnvBinding[] | null | undefined
): SecretEnvBinding[] {
  return (input ?? [])
    .map((b) => ({ secretId: b.secretId.trim(), env: b.env.trim() }))
    .filter((b) => b.secretId && b.env)
}
