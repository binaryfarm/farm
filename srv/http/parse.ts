import type { ManagedDesiredStatus } from "../db/apps"
import type {
  ContainerRunPortBinding,
  ContainerRunVolumeBinding,
  SecretEnvBinding,
} from "../docker"
import type {
  ManagedAppPayload,
  ManagedStackPayload,
} from "../routes/types"

export function readText(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

export function readOptionalText(value: unknown) {
  const text = readText(value)
  return text || null
}

export function readDesiredStatus(
  value: unknown
): ManagedDesiredStatus | undefined {
  if (value === undefined || value === null) {
    return undefined
  }

  const text = readText(value)
  if (!text) {
    return undefined
  }

  if (text === "running" || text === "stopped") {
    return text
  }

  throw new Error(`Invalid desired status: ${text}`)
}

export function readStringArray(value: unknown, field: string) {
  if (value === undefined || value === null) {
    return null
  }

  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${field}; expected an array of strings`)
  }

  return value.map((entry) => {
    if (typeof entry !== "string") {
      throw new Error(`Invalid ${field}; expected an array of strings`)
    }

    return entry.trim()
  })
}

export function readStringRecord(value: unknown, field: string) {
  if (value === undefined || value === null) {
    return null
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid ${field}; expected an object`)
  }

  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry !== "string") {
      throw new Error(`Invalid ${field}; expected string values`)
    }

    const normalizedKey = key.trim()
    if (!normalizedKey) {
      continue
    }

    result[normalizedKey] = entry
  }

  return result
}

export function readSecretBindings(
  value: unknown,
  field: string
): SecretEnvBinding[] | null {
  if (value === undefined || value === null) {
    return null
  }

  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${field}; expected secret bindings`)
  }

  return value.map((binding) => {
    if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
      throw new Error(`Invalid ${field}; expected secret bindings`)
    }

    const record = binding as Record<string, unknown>
    const secretId = readText(record.secretId)
    const env = readText(record.env)
    if (!secretId || !env) {
      throw new Error(`Invalid ${field}; each binding needs secretId and env`)
    }

    return { secretId, env }
  })
}

export function readPortBindings(
  value: unknown,
  field: string
): ContainerRunPortBinding[] | null {
  if (value === undefined || value === null) {
    return null
  }

  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${field}; expected port bindings`)
  }

  return value.map((binding) => {
    if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
      throw new Error(`Invalid ${field}; expected port bindings`)
    }

    const record = binding as Record<string, unknown>
    const container = readText(record.container)
    if (!container) {
      throw new Error(`Invalid ${field}; each binding needs container`)
    }

    const host = readOptionalText(record.host)
    const protocol = readOptionalText(record.protocol)
    if (protocol && protocol !== "tcp" && protocol !== "udp") {
      throw new Error(`Invalid ${field}; protocol must be tcp or udp`)
    }

    const result: ContainerRunPortBinding = { container }
    if (host) {
      result.host = host
    }
    if (protocol) {
      result.protocol = protocol as "tcp" | "udp"
    }

    return result
  })
}

export function readVolumeBindings(
  value: unknown,
  field: string
): ContainerRunVolumeBinding[] | null {
  if (value === undefined || value === null) {
    return null
  }

  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${field}; expected volume bindings`)
  }

  return value.map((binding) => {
    if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
      throw new Error(`Invalid ${field}; expected volume bindings`)
    }

    const record = binding as Record<string, unknown>
    const source = readText(record.source)
    const target = readText(record.target)
    if (!source || !target) {
      throw new Error(`Invalid ${field}; each binding needs source and target`)
    }

    const mode = readOptionalText(record.mode)
    if (mode && mode !== "ro" && mode !== "rw") {
      throw new Error(`Invalid ${field}; mode must be ro or rw`)
    }

    const result: ContainerRunVolumeBinding = { source, target }
    if (mode) {
      result.mode = mode as "ro" | "rw"
    }

    return result
  })
}

export function parseManagedAppPayload(body: unknown, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Invalid request body")
  }

  const payload = body as ManagedAppPayload
  const name = readText(payload.name)
  const image = readText(payload.image)

  if (!partial && !name) {
    throw new Error("Missing app name")
  }

  if (!partial && !image) {
    throw new Error("Missing app image")
  }

  return {
    id: readOptionalText(payload.id),
    name: name || undefined,
    hostId:
      payload.hostId === undefined
        ? undefined
        : readOptionalText(payload.hostId),
    image: image || undefined,
    command: readStringArray(payload.command, "command"),
    env: readStringRecord(payload.env, "env"),
    secretEnv: readSecretBindings(payload.secretEnv, "secretEnv"),
    ports: readPortBindings(payload.ports, "ports"),
    volumes: readVolumeBindings(payload.volumes, "volumes"),
    labels: readStringRecord(payload.labels, "labels"),
    stackId:
      payload.stackId === undefined
        ? undefined
        : readOptionalText(payload.stackId),
    network:
      payload.network === undefined
        ? undefined
        : readOptionalText(payload.network),
    restart:
      payload.restart === undefined
        ? undefined
        : readOptionalText(payload.restart),
    desiredStatus: readDesiredStatus(payload.desiredStatus) ?? undefined,
  }
}

export function parseManagedStackPayload(body: unknown, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Invalid request body")
  }

  const payload = body as ManagedStackPayload
  const name = readText(payload.name)
  const composeYaml = readText(payload.composeYaml)

  if (!partial && !name) {
    throw new Error("Missing stack name")
  }

  if (!partial && !composeYaml) {
    throw new Error("Missing compose YAML")
  }

  return {
    id: readOptionalText(payload.id),
    name: name || undefined,
    hostId:
      payload.hostId === undefined
        ? undefined
        : readOptionalText(payload.hostId),
    composeYaml: composeYaml || undefined,
    env: readStringRecord(payload.env, "env"),
    secretEnv: readSecretBindings(payload.secretEnv, "secretEnv"),
    desiredStatus: readDesiredStatus(payload.desiredStatus) ?? undefined,
  }
}
