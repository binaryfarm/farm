import type { SQL } from "bun"

import { parseJson } from "../parse-json"
import type { SecretEnvBinding } from "../docker"
import type {
  ManagedDesiredStatus,
  ManagedStackInput,
  ManagedStackSummary,
  ManagedStackUpdateInput,
} from "./db"
import { logActivity } from "./activity"
import { hydrateModel, hydrateModels, Model, persistedPayload, Repository } from "./common"

export class ManagedStack extends Model {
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

  constructor() {
    super("managed_stacks")
    this.id = ""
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
    this.created_at = 0
    this.updated_at = 0
  }

  readHostId() {
    return normalizeHostId(this.host_id)
  }

  readSiloId() {
    return normalizeHostId(this.silo_id)
  }

  readEnv() {
    return parseJson<Record<string, string>>(this.env_json, {})
  }

  readSecretEnv() {
    return parseJson<SecretEnvBinding[]>(this.secret_env_json, [])
  }

  readDesiredStatus(): ManagedDesiredStatus {
    return parseManagedDesiredStatus(this.desired_status)
  }

  readLastDeployedBy() {
    return normalizeHostId(this.last_deployed_by)
  }
}

export class StackDefinition extends Model {
  stack_id: string
  deployed_compose_yaml: string | null
  deployed_env_json: string | null
  deployed_secret_env_json: string | null
  created_at: number
  updated_at: number
  deployed_at: number | null

  constructor() {
    super("stack_definitions")
    this.stack_id = ""
    this.deployed_compose_yaml = null
    this.deployed_env_json = null
    this.deployed_secret_env_json = null
    this.created_at = 0
    this.updated_at = 0
    this.deployed_at = null
  }

  readEnv() {
    return parseJson<Record<string, string>>(this.deployed_env_json, {})
  }

  readSecretEnv() {
    return parseJson<SecretEnvBinding[]>(this.deployed_secret_env_json, [])
  }

  readComposeYaml() {
    return this.deployed_compose_yaml ?? ""
  }
}

export class StackHistory extends Model {
  id: number
  stack_id: string
  reason: string
  snapshot_json: string
  created_at: number

  constructor() {
    super("managed_stack_history")
    this.id = 0
    this.stack_id = ""
    this.reason = ""
    this.snapshot_json = ""
    this.created_at = 0
  }

  readStackId() {
    return this.stack_id
  }

  readCreatedAt() {
    return this.created_at
  }

  readSnapshot() {
    return Object.assign(
      new ManagedStack(),
      parseJson<object>(this.snapshot_json) ?? {
        id: this.stack_id,
        name: "",
        host_id: null,
        silo_id: null,
        compose_yaml: "",
        env_json: "{}",
        secret_env_json: "[]",
        desired_status: "running",
        last_deployed_at: null,
        last_deploy_error: null,
        last_deployed_by: null,
        created_at: this.created_at,
        updated_at: this.created_at,
      }
    )
  }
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

function summarizeManagedStacks(stacks: ManagedStack[]): ManagedStackSummary {
  return {
    total: stacks.length,
    running: stacks.filter((stack) => stack.readDesiredStatus() === "running").length,
    stopped: stacks.filter((stack) => stack.readDesiredStatus() === "stopped").length,
    hosted: stacks.filter((stack) => Boolean(stack.readHostId())).length,
    withSecrets: stacks.filter((stack) => stack.readSecretEnv().length > 0).length,
    composeChars: stacks.reduce((sum, stack) => sum + stack.compose_yaml.length, 0),
  }
}

function nextManagedStackId(name: string) {
  return `stack-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function toPersistedManagedStack(input: {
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

export class ManagedStackRepository extends Repository<ManagedStack> {
  constructor(sql: SQL) {
    super(sql, new ManagedStack())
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
    const [existing] = await sql<StackDefinition[]>`
      SELECT stack_id, deployed_compose_yaml, deployed_env_json, deployed_secret_env_json, created_at, updated_at, deployed_at
      FROM stack_definitions
      WHERE stack_id = ${stack.id}
      LIMIT 1
    `
    const row = persistedPayload.from({
      stack_id: stack.id,
      deployed_compose_yaml: stack.compose_yaml,
      deployed_env_json: JSON.stringify(stack.readEnv()),
      deployed_secret_env_json: JSON.stringify(stack.readSecretEnv()),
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
    const rows = await this.sql<ManagedStack[]>`
      SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_stacks
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return hydrateModels(this.model, rows)
  }

  async listBySilos(siloIds: string[]) {
    const normalized = siloIds.map((id) => id.trim()).filter(Boolean)
    if (normalized.length === 0) {
      return []
    }
    const rows = await this.sql<ManagedStack[]>`
      SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_stacks
      WHERE silo_id IN ${this.sql(normalized)}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return hydrateModels(this.model, rows)
  }

  async get(id: string) {
    const [row] = await this.sql<ManagedStack[]>`
      SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_stacks
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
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

    const row = toPersistedManagedStack({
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
    const hostId = normalizeHostId(input.hostId ?? existing.readHostId())
    const composeYaml = (input.composeYaml ?? existing.compose_yaml).trim()
    const env = input.env ?? existing.readEnv()
    const secretEnv = input.secretEnv ?? existing.readSecretEnv()
    const desiredStatus = input.desiredStatus ?? existing.readDesiredStatus()

    if (!name) {
      throw new Error("Stack name is required")
    }

    if (!composeYaml) {
      throw new Error("Compose YAML is required")
    }

    const row = toPersistedManagedStack({
      id,
      name,
      hostId,
      composeYaml,
      env: normalizeStringRecordInput(env),
      secretEnv: normalizeBindingInput(secretEnv),
      desiredStatus,
      lastDeployedAt: existing.last_deployed_at,
      lastDeployError: existing.last_deploy_error,
      lastDeployedBy: existing.readLastDeployedBy(),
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
    await this.recordActivity(existing.readHostId(), "stack.deleted", {
      id,
      name: existing.name,
      hostId: existing.readHostId(),
    })
    return true
  }

  async summary() {
    return summarizeManagedStacks(await this.list())
  }

  async getDefinition(stackId: string) {
    const [row] = await this.sql<StackDefinition[]>`
      SELECT stack_id, deployed_compose_yaml, deployed_env_json, deployed_secret_env_json, created_at, updated_at, deployed_at
      FROM stack_definitions
      WHERE stack_id = ${stackId}
      LIMIT 1
    `
    return hydrateModel(new StackDefinition(), row ?? null)
  }

  async listHistory(stackId: string) {
    const rows = await this.sql<StackHistory[]>`
      SELECT id, stack_id, reason, snapshot_json, created_at
      FROM managed_stack_history
      WHERE stack_id = ${stackId}
      ORDER BY created_at DESC, id DESC
    `
    return hydrateModels(new StackHistory(), rows)
  }

  async getHistory(stackId: string, historyId: number) {
    const [row] = await this.sql<StackHistory[]>`
      SELECT id, stack_id, reason, snapshot_json, created_at
      FROM managed_stack_history
      WHERE id = ${historyId} AND stack_id = ${stackId}
      LIMIT 1
    `
    return hydrateModel(new StackHistory(), row ?? null)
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
      : existing.last_deployed_at ?? null
    const row = toPersistedManagedStack({
      id,
      name: existing.name,
      hostId: existing.readHostId(),
      composeYaml: existing.compose_yaml,
      env: existing.readEnv(),
      secretEnv: existing.readSecretEnv(),
      desiredStatus: existing.readDesiredStatus(),
      lastDeployedAt: persistedDeployedAt,
      lastDeployError: input.lastDeployError ?? null,
      lastDeployedBy: input.lastDeployedBy ?? existing.readLastDeployedBy(),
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

      const [updatedStack] = await tx<ManagedStack[]>`
        SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
        FROM managed_stacks
        WHERE id = ${id}
        LIMIT 1
      `
      updated = updatedStack ?? null

      if (updated && successfulDeployment) {
        await this.saveDefinition(tx, updated, persistedDeployedAt)
        await this.pushHistory(tx, updated, input.historyReason ?? "deployed")
      }
    })

    await this.recordActivity(existing.readHostId(), "stack.deployed", {
      id,
      name: existing.name,
      hostId: existing.readHostId(),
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

    const snapshot = history.readSnapshot()
    const existing = await this.get(id)
    if (!existing) {
      return null
    }
    const row = toPersistedManagedStack({
      id,
      name: snapshot.name,
      hostId: snapshot.readHostId(),
      composeYaml: snapshot.compose_yaml,
      env: snapshot.readEnv(),
      secretEnv: snapshot.readSecretEnv(),
      desiredStatus: snapshot.readDesiredStatus(),
      lastDeployedAt: existing.last_deployed_at,
      lastDeployError: null,
      lastDeployedBy: deployedBy ?? existing.readLastDeployedBy(),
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

    await this.recordActivity(snapshot.readHostId(), "stack.rollback", {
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
