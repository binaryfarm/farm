import type { SQL } from "bun"

import type {
  ManagedModel as PersistedManagedModel,
  ManagedModelInput,
  ManagedModelUpdateInput,
} from "./db"
import { logActivity } from "./activity"
import { hostRepository } from "./hosts"
import { managedAppRepository } from "./apps"
import { managedStackRepository } from "./stacks"
import { Model, persistedPayload, Repository } from "./common"

export type ManagedModelRow = {
  id: string
  name: string
  provider: string | null
  endpoint: string | null
  host_id: string | null
  app_id: string | null
  stack_id: string | null
  source: string | null
  created_at: number
  updated_at: number
}

export class ManagedModel extends Model {
  name: string
  provider: string | null
  endpoint: string | null
  host_id: string | null
  app_id: string | null
  stack_id: string | null
  source: string | null

  constructor() {
    super("", "managed_models")
    this.name = ""
    this.provider = null
    this.endpoint = null
    this.host_id = null
    this.app_id = null
    this.stack_id = null
    this.source = null
  }
}

function normalizeHostId(value?: string | null) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

const ALLOWED_MODEL_PROVIDERS = new Set([
  "llama.cpp",
  "ollama",
  "vllm",
  "litellm",
  "openai",
])

function normalizeManagedModelProvider(provider?: string | null) {
  const value = provider?.trim()
  if (!value) {
    return null
  }

  if (!ALLOWED_MODEL_PROVIDERS.has(value)) {
    throw new Error(
      `Invalid provider: ${value}. Expected one of ${Array.from(ALLOWED_MODEL_PROVIDERS).join(", ")}`
    )
  }

  return value
}

function normalizeManagedModelText(value?: string | null) {
  const text = value?.trim()
  return text ? text : null
}

function normalizeManagedModelEndpoint(endpoint?: string | null) {
  const text = endpoint?.trim()
  if (!text) {
    return null
  }

  const parsed = new URL(text)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Model endpoint must use http or https")
  }

  if (parsed.username || parsed.password) {
    throw new Error("Model endpoint cannot include credentials")
  }

  return parsed.toString()
}

async function ensureHostExists(hostId: string | null) {
  if (hostId && !await hostRepository.get(hostId)) {
    throw new Error(`Host not found: ${hostId}`)
  }
}

async function ensureManagedStackExists(stackId: string | null) {
  if (stackId && !await managedStackRepository.get(stackId)) {
    throw new Error(`Stack not found: ${stackId}`)
  }
}

async function ensureManagedAppExists(appId: string | null) {
  if (appId && !await managedAppRepository.get(appId)) {
    throw new Error(`App not found: ${appId}`)
  }
}

function nextManagedModelId(name: string) {
  return `model-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function parseManagedModel(row: ManagedModelRow): PersistedManagedModel {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    endpoint: row.endpoint,
    hostId: normalizeHostId(row.host_id),
    appId: normalizeHostId(row.app_id),
    stackId: normalizeHostId(row.stack_id),
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toManagedModelRow(input: {
  id: string
  name: string
  provider: string | null
  endpoint: string | null
  hostId: string | null
  appId: string | null
  stackId: string | null
  source: string | null
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    name: input.name,
    provider: input.provider,
    endpoint: input.endpoint,
    host_id: input.hostId,
    app_id: input.appId,
    stack_id: input.stackId,
    source: input.source,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class ManagedModelRepository extends Repository<ManagedModel> {
  constructor(sql: SQL) {
    super(sql, new ManagedModel())
  }

  private async recordActivity(eventType: string, detail: unknown, hostId: string | null) {
    await logActivity({ hostId, eventType, detail })
  }

  async list() {
    const rows = await this.sql<ManagedModelRow[]>`
      SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
      FROM managed_models
      ORDER BY name, id
    `
    return rows.map(parseManagedModel)
  }

  async get(id: string) {
    const [row] = await this.sql<ManagedModelRow[]>`
      SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
      FROM managed_models
      WHERE id = ${id}
      LIMIT 1
    `
    return row ? parseManagedModel(row) : null
  }

  async listByHost(hostId: string) {
    const rows = await this.sql<ManagedModelRow[]>`
      SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
      FROM managed_models
      WHERE host_id = ${hostId}
      ORDER BY name, id
    `
    return rows.map(parseManagedModel)
  }

  async listByApp(appId: string) {
    const rows = await this.sql<ManagedModelRow[]>`
      SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
      FROM managed_models
      WHERE app_id = ${appId}
      ORDER BY name, id
    `
    return rows.map(parseManagedModel)
  }

  async listByStack(stackId: string) {
    const rows = await this.sql<ManagedModelRow[]>`
      SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
      FROM managed_models
      WHERE stack_id = ${stackId}
      ORDER BY name, id
    `
    return rows.map(parseManagedModel)
  }

  async create(input: ManagedModelInput) {
    const now = Date.now()
    const id = input.id?.trim() || nextManagedModelId(input.name.trim())
    const name = input.name.trim()
    const provider = normalizeManagedModelProvider(input.provider)
    const endpoint = normalizeManagedModelEndpoint(input.endpoint)
    const hostId = normalizeHostId(input.hostId)
    const appId = normalizeHostId(input.appId)
    const stackId = normalizeHostId(input.stackId)
    const source = normalizeManagedModelText(input.source)
    const row = toManagedModelRow({
      id,
      name,
      provider,
      endpoint,
      hostId,
      appId,
      stackId,
      source,
      createdAt: now,
      updatedAt: now,
    })

    await ensureHostExists(hostId)
    await ensureManagedAppExists(appId)
    await ensureManagedStackExists(stackId)

    await this.sql`
      INSERT INTO managed_models ${this.sql(row)}
    `

    await this.recordActivity(
      "model.created",
      { id, name, provider, endpoint, hostId, appId, stackId },
      hostId
    )

    return await this.get(id)
  }

  async updateModel(id: string, input: ManagedModelUpdateInput) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const name = (input.name ?? existing.name).trim()
    const provider =
      input.provider === undefined
        ? existing.provider
        : normalizeManagedModelProvider(input.provider)
    const endpoint =
      input.endpoint === undefined
        ? existing.endpoint
        : normalizeManagedModelEndpoint(input.endpoint)
    const hostId = normalizeHostId(input.hostId ?? existing.hostId)
    const appId = normalizeHostId(input.appId ?? existing.appId)
    const stackId = normalizeHostId(input.stackId ?? existing.stackId)
    const source =
      input.source === undefined
        ? existing.source
        : normalizeManagedModelText(input.source)
    const row = toManagedModelRow({
      id,
      name,
      provider,
      endpoint,
      hostId,
      appId,
      stackId,
      source,
      updatedAt: Date.now(),
    })

    await ensureHostExists(hostId)
    await ensureManagedAppExists(appId)
    await ensureManagedStackExists(stackId)

    await this.sql`
      UPDATE managed_models
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "name",
          "provider",
          "endpoint",
          "host_id",
          "app_id",
          "stack_id",
          "source",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `

    await this.recordActivity(
      "model.updated",
      { id, name, provider, endpoint, hostId, appId, stackId },
      hostId
    )

    return await this.get(id)
  }

  async remove(id: string) {
    const existing = await this.get(id)
    if (!existing) {
      return false
    }

    await this.sql`
      DELETE FROM managed_models
      WHERE id = ${id}
    `
    await this.recordActivity(
      "model.deleted",
      { id, name: existing.name, hostId: existing.hostId },
      existing.hostId
    )
    return true
  }
}

export let managedModelRepository: ManagedModelRepository

export function initializeManagedModelRepositories(sql: SQL) {
  managedModelRepository = new ManagedModelRepository(sql)
}
