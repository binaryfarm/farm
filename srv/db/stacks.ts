import type { SQL } from "bun"

import type { SecretEnvBinding } from "../docker"
import type {
  ManagedDesiredStatus,
  ManagedStack,
  ManagedStackHistoryRecord,
  ManagedStackInput,
  ManagedStackSummary,
  ManagedStackUpdateInput,
} from "./db"
import { logActivity } from "./activity"
import { Model, persistedPayload, Repository } from "./common"

export type ManagedStackRow = {
  id: string
  name: string
  host_id: string | null
  silo_id: string | null
  compose_yaml: string
  env_json: string
  secret_env_json: string
  desired_status: string
  last_deployed_at: number | null
  last_deploy_error: string | null
  last_deployed_by: string | null
  created_at: number
  updated_at: number
}

export type ManagedStackDefinitionRow = {
  stack_id: string
  deployed_compose_yaml: string | null
  deployed_env_json: string | null
  deployed_secret_env_json: string | null
  created_at: number
  updated_at: number
  deployed_at: number | null
}

export type ManagedStackHistoryRow = {
  id: number
  stack_id: string
  reason: string
  snapshot_json: string
  created_at: number
}

export class ManagedStackModel extends Model {
  name: string
  host_id: string | null
  silo_id: string | null
  compose_yaml: string
  env_json: string
  secret_env_json: string
  desired_status: string
  last_deployed_at: number | null
  last_deploy_error: string | null
  last_deployed_by: string | null

  constructor() {
    super("", "managed_stacks")
    this.name = ""
    this.host_id = null
    this.silo_id = null
    this.compose_yaml = ""
    this.env_json = "{}"
    this.secret_env_json = "[]"
    this.desired_status = "running"
    this.last_deployed_at = null
    this.last_deploy_error = null
    this.last_deployed_by = null
  }
}

export class StackDefinitionModel extends Model {
  stack_id: string
  deployed_compose_yaml: string | null
  deployed_env_json: string | null
  deployed_secret_env_json: string | null
  deployed_at: number | null

  constructor() {
    super("", "stack_definitions")
    this.stack_id = ""
    this.deployed_compose_yaml = null
    this.deployed_env_json = null
    this.deployed_secret_env_json = null
    this.deployed_at = null
  }
}

export class StackHistoryModel extends Model {
  stack_id: string
  reason: string
  snapshot_json: string

  constructor() {
    super("", "managed_stack_history")
    this.stack_id = ""
    this.reason = ""
    this.snapshot_json = ""
  }
}

function parseJson<T>(value: string | null): T | null
function parseJson<T>(value: string | null, fallback: T): T
function parseJson<T>(value: string | null, fallback?: T): T | null {
  if (!value) return fallback ?? null
  try { return JSON.parse(value) as T } catch { return fallback ?? null }
}

function normalizeHostId(value?: string | null) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

function parseManagedDesiredStatus(value: string): ManagedDesiredStatus {
  if (value === "running" || value === "stopped") {
    return value
  }

  throw new Error(`Invalid desired status: ${value}`)
}

function normalizeStringRecordInput(
  input: Record<string, string> | null | undefined
) {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(input ?? {})) {
    const name = key.trim()
    if (!name) {
      continue
    }
    result[name] = value
  }
  return result
}

function normalizeBindingInput(input: SecretEnvBinding[] | null | undefined) {
  return (input ?? [])
    .map((binding) => ({
      secretId: binding.secretId.trim(),
      env: binding.env.trim(),
    }))
    .filter((binding) => binding.secretId && binding.env)
}

function mapManagedStack(row: ManagedStackRow): ManagedStack {
  return {
    id: row.id,
    name: row.name,
    hostId: normalizeHostId(row.host_id),
    siloId: row.silo_id ?? null,
    composeYaml: row.compose_yaml,
    env: parseJson<Record<string, string>>(row.env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.secret_env_json, []),
    desiredStatus: parseManagedDesiredStatus(row.desired_status),
    lastDeployedAt: row.last_deployed_at,
    lastDeployError: row.last_deploy_error,
    lastDeployedBy: normalizeHostId(row.last_deployed_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function parseManagedStackDefinition(row: ManagedStackDefinitionRow) {
  return {
    composeYaml: row.deployed_compose_yaml ?? "",
    env: parseJson<Record<string, string>>(row.deployed_env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.deployed_secret_env_json, []),
    deployedAt: row.deployed_at,
  }
}

function parseManagedStackHistory(
  row: ManagedStackHistoryRow
): ManagedStackHistoryRecord {
  return {
    id: row.id,
    stackId: row.stack_id,
    reason: row.reason,
    createdAt: row.created_at,
    snapshot: parseJson<ManagedStack>(row.snapshot_json) ?? {
      id: row.stack_id,
      name: "",
      hostId: null,
      siloId: null,
      composeYaml: "",
      env: {},
      secretEnv: [],
      desiredStatus: "running",
      lastDeployedAt: null,
      lastDeployError: null,
      lastDeployedBy: null,
      createdAt: row.created_at,
      updatedAt: row.created_at,
    },
  }
}

function summarizeManagedStacks(stacks: ManagedStack[]): ManagedStackSummary {
  return {
    total: stacks.length,
    running: stacks.filter((stack) => stack.desiredStatus === "running").length,
    stopped: stacks.filter((stack) => stack.desiredStatus === "stopped").length,
    hosted: stacks.filter((stack) => Boolean(stack.hostId)).length,
    withSecrets: stacks.filter((stack) => stack.secretEnv.length > 0).length,
    composeChars: stacks.reduce(
      (sum, stack) => sum + stack.composeYaml.length,
      0
    ),
  }
}

function nextManagedStackId(name: string) {
  return `stack-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function toManagedStackRow(input: {
  id: string
  name: string
  hostId: string | null
  composeYaml: string
  env: Record<string, string>
  secretEnv: SecretEnvBinding[]
  desiredStatus: ManagedDesiredStatus
  lastDeployedAt: number | null
  lastDeployError: string | null
  lastDeployedBy: string | null
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    name: input.name,
    host_id: input.hostId,
    compose_yaml: input.composeYaml,
    env_json: JSON.stringify(input.env),
    secret_env_json: JSON.stringify(input.secretEnv),
    desired_status: input.desiredStatus,
    last_deployed_at: input.lastDeployedAt,
    last_deploy_error: input.lastDeployError,
    last_deployed_by: input.lastDeployedBy,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class ManagedStackRepository extends Repository<ManagedStackModel> {
  constructor(sql: SQL) {
    super(sql, new ManagedStackModel())
  }

  private async ensureHostExists(hostId: string | null) {
    if (!hostId) {
      return
    }
    const [row] = await this.sql<Array<{ id: string }>>`
      SELECT id
      FROM hosts
      WHERE id = ${hostId}
      LIMIT 1
    `
    if (!row) {
      throw new Error(`Host not found: ${hostId}`)
    }
  }

  private async recordActivity(
    hostId: string | null,
    eventType: string,
    detail: unknown
  ) {
    await logActivity({ hostId, eventType, detail })
  }

  private async pushHistory(sql: SQL, stack: ManagedStack, reason: string) {
    await sql`
      INSERT INTO managed_stack_history (stack_id, reason, snapshot_json, created_at)
      VALUES (${stack.id}, ${reason}, ${JSON.stringify(stack)}, ${Date.now()})
    `
  }

  private async saveDefinition(sql: SQL, stack: ManagedStack, deployedAt: number | null) {
    const now = Date.now()
    const [existing] = await sql<ManagedStackDefinitionRow[]>`
      SELECT stack_id, deployed_compose_yaml, deployed_env_json, deployed_secret_env_json, created_at, updated_at, deployed_at
      FROM stack_definitions
      WHERE stack_id = ${stack.id}
      LIMIT 1
    `
    const row = persistedPayload.from({
      stack_id: stack.id,
      deployed_compose_yaml: stack.composeYaml,
      deployed_env_json: JSON.stringify(stack.env),
      deployed_secret_env_json: JSON.stringify(stack.secretEnv),
      created_at: existing?.created_at ?? now,
      updated_at: now,
      deployed_at: deployedAt,
    })
    await sql`
      INSERT INTO stack_definitions ${this.sql(row)}
      ON CONFLICT(stack_id) DO UPDATE SET
        deployed_compose_yaml = excluded.deployed_compose_yaml,
        deployed_env_json = excluded.deployed_env_json,
        deployed_secret_env_json = excluded.deployed_secret_env_json,
        updated_at = excluded.updated_at,
        deployed_at = excluded.deployed_at
    `
  }

  async list() {
    const rows = await this.sql<ManagedStackRow[]>`
      SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_stacks
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows.map(mapManagedStack)
  }

  async listBySilos(siloIds: string[]) {
    const normalized = siloIds.map((id) => id.trim()).filter(Boolean)
    if (normalized.length === 0) {
      return []
    }
    const rows = await this.sql<ManagedStackRow[]>`
      SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_stacks
      WHERE silo_id IN ${this.sql(normalized)}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows.map(mapManagedStack)
  }

  async get(id: string) {
    const [row] = await this.sql<ManagedStackRow[]>`
      SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_stacks
      WHERE id = ${id}
      LIMIT 1
    `
    return row ? mapManagedStack(row) : null
  }

  async create(input: ManagedStackInput) {
    const now = Date.now()
    const id = input.id?.trim() || nextManagedStackId(input.name.trim())
    const name = input.name.trim()
    const hostId = normalizeHostId(input.hostId)
    const composeYaml = input.composeYaml.trim()
    const desiredStatus = input.desiredStatus ?? "running"

    if (!name) {
      throw new Error("Stack name is required")
    }

    if (!composeYaml) {
      throw new Error("Compose YAML is required")
    }

    const row = toManagedStackRow({
      id,
      name,
      hostId,
      composeYaml,
      env: normalizeStringRecordInput(input.env),
      secretEnv: normalizeBindingInput(input.secretEnv),
      desiredStatus,
      lastDeployedAt: null,
      lastDeployError: null,
      lastDeployedBy: null,
      createdAt: now,
      updatedAt: now,
    })

    await this.ensureHostExists(hostId)

    await this.sql`
      INSERT INTO managed_stacks ${this.sql(row)}
    `

    await this.recordActivity(hostId, "stack.created", {
      id,
      name,
      hostId,
      desiredStatus,
    })

    return await this.get(id)
  }

  async updateStack(id: string, input: ManagedStackUpdateInput) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const name = (input.name ?? existing.name).trim()
    const hostId = normalizeHostId(input.hostId ?? existing.hostId)
    const composeYaml = (input.composeYaml ?? existing.composeYaml).trim()
    const env = input.env ?? existing.env
    const secretEnv = input.secretEnv ?? existing.secretEnv
    const desiredStatus = input.desiredStatus ?? existing.desiredStatus

    if (!name) {
      throw new Error("Stack name is required")
    }

    if (!composeYaml) {
      throw new Error("Compose YAML is required")
    }

    const row = toManagedStackRow({
      id,
      name,
      hostId,
      composeYaml,
      env: normalizeStringRecordInput(env),
      secretEnv: normalizeBindingInput(secretEnv),
      desiredStatus,
      lastDeployedAt: existing.lastDeployedAt,
      lastDeployError: existing.lastDeployError,
      lastDeployedBy: existing.lastDeployedBy,
      updatedAt: Date.now(),
    })

    await this.ensureHostExists(hostId)

    await this.sql`
      UPDATE managed_stacks
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "name",
          "host_id",
          "compose_yaml",
          "env_json",
          "secret_env_json",
          "desired_status",
          "last_deployed_at",
          "last_deploy_error",
          "last_deployed_by",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `

    await this.recordActivity(hostId, "stack.updated", {
      id,
      name,
      hostId,
      desiredStatus,
    })

    return await this.get(id)
  }

  async remove(id: string) {
    const existing = await this.get(id)
    if (!existing) {
      return false
    }

    await this.sql`
      DELETE FROM managed_stack_history
      WHERE stack_id = ${id}
    `

    await this.sql`
      DELETE FROM stack_definitions
      WHERE stack_id = ${id}
    `

    await this.sql`
      DELETE FROM managed_stacks
      WHERE id = ${id}
    `
    await this.recordActivity(existing.hostId, "stack.deleted", {
      id,
      name: existing.name,
      hostId: existing.hostId,
    })
    return true
  }

  async summary() {
    return summarizeManagedStacks(await this.list())
  }

  async getDefinition(stackId: string) {
    const [row] = await this.sql<ManagedStackDefinitionRow[]>`
      SELECT stack_id, deployed_compose_yaml, deployed_env_json, deployed_secret_env_json, created_at, updated_at, deployed_at
      FROM stack_definitions
      WHERE stack_id = ${stackId}
      LIMIT 1
    `
    return row ? parseManagedStackDefinition(row) : null
  }

  async listHistory(stackId: string) {
    const rows = await this.sql<ManagedStackHistoryRow[]>`
      SELECT id, stack_id, reason, snapshot_json, created_at
      FROM managed_stack_history
      WHERE stack_id = ${stackId}
      ORDER BY created_at DESC, id DESC
    `
    return rows.map(parseManagedStackHistory)
  }

  async getHistory(stackId: string, historyId: number) {
    const [row] = await this.sql<ManagedStackHistoryRow[]>`
      SELECT id, stack_id, reason, snapshot_json, created_at
      FROM managed_stack_history
      WHERE id = ${historyId} AND stack_id = ${stackId}
      LIMIT 1
    `
    return row ? parseManagedStackHistory(row) : null
  }

  async markDeployment(
    id: string,
    input: {
      deployedAt?: number | null
      lastDeployError?: string | null
      lastDeployedBy?: string | null
      historyReason?: "deployed" | "rollback" | null
    }
  ) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const successfulDeployment =
      typeof input.deployedAt === "number" && !input.lastDeployError
    const persistedDeployedAt = successfulDeployment
      ? input.deployedAt ?? Date.now()
      : existing.lastDeployedAt ?? null
    const row = toManagedStackRow({
      id,
      name: existing.name,
      hostId: existing.hostId,
      composeYaml: existing.composeYaml,
      env: existing.env,
      secretEnv: existing.secretEnv,
      desiredStatus: existing.desiredStatus,
      lastDeployedAt: persistedDeployedAt,
      lastDeployError: input.lastDeployError ?? null,
      lastDeployedBy: input.lastDeployedBy ?? existing.lastDeployedBy,
      updatedAt: Date.now(),
    })

    let updated: ManagedStack | null = null
    await this.sql.begin(async (tx) => {
      await tx`
        UPDATE managed_stacks
        SET ${tx(
          persistedPayload.pick(
            row,
            "last_deployed_at",
            "last_deploy_error",
            "last_deployed_by",
            "updated_at"
          )
        )}
        WHERE id = ${id}
      `

      const [updatedRow] = await tx<ManagedStackRow[]>`
        SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
        FROM managed_stacks
        WHERE id = ${id}
        LIMIT 1
      `
      updated = updatedRow ? mapManagedStack(updatedRow) : null

      if (updated && successfulDeployment) {
        await this.saveDefinition(tx, updated, persistedDeployedAt)
        await this.pushHistory(tx, updated, input.historyReason ?? "deployed")
      }
    })

    await this.recordActivity(existing.hostId, "stack.deployed", {
      id,
      name: existing.name,
      hostId: existing.hostId,
      deployedAt: successfulDeployment ? persistedDeployedAt : null,
      deployedBy: input.lastDeployedBy ?? null,
      error: input.lastDeployError ?? null,
    })

    return updated
  }

  async rollback(id: string, historyId?: number, deployedBy?: string | null) {
    const historyEntries = await this.listHistory(id)
    const history = historyId
      ? await this.getHistory(id, historyId)
      : historyEntries[1] ?? historyEntries[0]

    if (!history) {
      return null
    }

    const snapshot = history.snapshot
    const existing = await this.get(id)
    if (!existing) {
      return null
    }
    const row = toManagedStackRow({
      id,
      name: snapshot.name,
      hostId: snapshot.hostId,
      composeYaml: snapshot.composeYaml,
      env: snapshot.env,
      secretEnv: snapshot.secretEnv,
      desiredStatus: snapshot.desiredStatus,
      lastDeployedAt: existing.lastDeployedAt,
      lastDeployError: null,
      lastDeployedBy: deployedBy ?? existing.lastDeployedBy,
      updatedAt: Date.now(),
    })

    await this.sql`
      UPDATE managed_stacks
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "name",
          "host_id",
          "compose_yaml",
          "env_json",
          "secret_env_json",
          "desired_status",
          "last_deployed_at",
          "last_deploy_error",
          "last_deployed_by",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `

    await this.recordActivity(snapshot.hostId, "stack.rollback", {
      id,
      historyId: history.id,
      deployedBy: deployedBy ?? null,
    })

    return await this.get(id)
  }
}

export let managedStackRepository: ManagedStackRepository

export function initializeStackRepositories(sql: SQL) {
  managedStackRepository = new ManagedStackRepository(sql)
}
