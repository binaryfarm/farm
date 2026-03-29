import type { SQL } from "bun"

import type {
  ContainerRunPortBinding,
  ContainerRunVolumeBinding,
  SecretEnvBinding,
} from "../docker"
import type {
  ManagedApp,
  ManagedAppInput,
  ManagedAppSummary,
  ManagedAppUpdateInput,
  ManagedDesiredStatus,
} from "./db"
export type { ManagedDesiredStatus } from "./db"
import { logActivity } from "./activity"
import { Model, persistedPayload, Repository } from "./common"
import { managedStackRepository } from "./stacks"

export type ManagedAppRow = {
  id: string
  name: string
  host_id: string | null
  silo_id: string | null
  stack_id: string | null
  image: string
  command_json: string
  env_json: string
  secret_env_json: string
  ports_json: string
  volumes_json: string
  labels_json: string
  network: string | null
  restart: string | null
  desired_status: string
  last_deployed_at: number | null
  last_deploy_error: string | null
  last_deployed_by: string | null
  created_at: number
  updated_at: number
}

export class ManagedAppModel extends Model {
  name: string
  host_id: string | null
  silo_id: string | null
  stack_id: string | null
  image: string
  command_json: string
  env_json: string
  secret_env_json: string
  ports_json: string
  volumes_json: string
  labels_json: string
  network: string | null
  restart: string | null
  desired_status: string
  last_deployed_at: number | null
  last_deploy_error: string | null
  last_deployed_by: string | null

  constructor() {
    super("", "managed_apps")
    this.name = ""
    this.host_id = null
    this.silo_id = null
    this.stack_id = null
    this.image = ""
    this.command_json = "[]"
    this.env_json = "{}"
    this.secret_env_json = "[]"
    this.ports_json = "[]"
    this.volumes_json = "[]"
    this.labels_json = "{}"
    this.network = null
    this.restart = null
    this.desired_status = "running"
    this.last_deployed_at = null
    this.last_deploy_error = null
    this.last_deployed_by = null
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

function normalizePortBindings(
  input: ContainerRunPortBinding[] | null | undefined
) {
  return (input ?? [])
    .map((binding) => ({
      host: binding.host?.trim() || undefined,
      container: binding.container.trim(),
      protocol: binding.protocol,
    }))
    .filter((binding) => binding.container)
}

function normalizeVolumeBindings(
  input: ContainerRunVolumeBinding[] | null | undefined
) {
  return (input ?? [])
    .map((binding) => ({
      source: binding.source.trim(),
      target: binding.target.trim(),
      mode: binding.mode,
    }))
    .filter((binding) => binding.source && binding.target)
}

function mapManagedApp(row: ManagedAppRow): ManagedApp {
  return {
    id: row.id,
    name: row.name,
    hostId: normalizeHostId(row.host_id),
    siloId: row.silo_id ?? null,
    stackId: row.stack_id ?? null,
    image: row.image,
    command: parseJson<string[]>(row.command_json, []),
    env: parseJson<Record<string, string>>(row.env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.secret_env_json, []),
    ports: parseJson<ContainerRunPortBinding[]>(row.ports_json, []),
    volumes: parseJson<ContainerRunVolumeBinding[]>(row.volumes_json, []),
    labels: parseJson<Record<string, string>>(row.labels_json, {}),
    network: normalizeHostId(row.network),
    restart: normalizeHostId(row.restart),
    desiredStatus: parseManagedDesiredStatus(row.desired_status),
    lastDeployedAt: row.last_deployed_at,
    lastDeployError: row.last_deploy_error,
    lastDeployedBy: normalizeHostId(row.last_deployed_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function summarizeManagedApps(apps: ManagedApp[]): ManagedAppSummary {
  return {
    total: apps.length,
    running: apps.filter((app) => app.desiredStatus === "running").length,
    stopped: apps.filter((app) => app.desiredStatus === "stopped").length,
    hosted: apps.filter((app) => Boolean(app.hostId)).length,
    withSecrets: apps.filter((app) => app.secretEnv.length > 0).length,
    withVolumes: apps.filter((app) => app.volumes.length > 0).length,
    withNetwork: apps.filter((app) => Boolean(app.network)).length,
  }
}

function nextManagedAppId(name: string) {
  return `app-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function toManagedAppRow(input: {
  id: string
  name: string
  hostId: string | null
  stackId: string | null
  image: string
  command: string[]
  env: Record<string, string>
  secretEnv: SecretEnvBinding[]
  ports: ContainerRunPortBinding[]
  volumes: ContainerRunVolumeBinding[]
  labels: Record<string, string>
  network: string | null
  restart: string | null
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
    stack_id: input.stackId,
    image: input.image,
    command_json: JSON.stringify(input.command),
    env_json: JSON.stringify(input.env),
    secret_env_json: JSON.stringify(input.secretEnv),
    ports_json: JSON.stringify(input.ports),
    volumes_json: JSON.stringify(input.volumes),
    labels_json: JSON.stringify(input.labels),
    network: input.network,
    restart: input.restart,
    desired_status: input.desiredStatus,
    last_deployed_at: input.lastDeployedAt,
    last_deploy_error: input.lastDeployError,
    last_deployed_by: input.lastDeployedBy,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class ManagedAppRepository extends Repository<ManagedAppModel> {
  constructor(sql: SQL) {
    super(sql, new ManagedAppModel())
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

  private async ensureStackExists(stackId: string | null) {
    if (!stackId) {
      return
    }

    const stack = await managedStackRepository.get(stackId)
    if (!stack) {
      throw new Error(`Stack not found: ${stackId}`)
    }
  }

  private async recordActivity(
    hostId: string | null,
    eventType: string,
    detail: unknown
  ) {
    await logActivity({ hostId, eventType, detail })
  }

  async reconcileStackObservedApps(input: {
    stackId: string
    hostId: string | null
    desiredStatus: ManagedDesiredStatus
    lastDeployedAt: number | null
    lastDeployedBy: string | null
    observedApps: Array<{
      name: string
      image: string
      hostId: string | null
      labels: Record<string, string>
      running: boolean
    }>
  }) {
    const observedApps = input.observedApps
      .map((app) => ({
        name: app.name.trim(),
        image: app.image.trim(),
        hostId: normalizeHostId(app.hostId ?? input.hostId),
        labels: normalizeStringRecordInput(app.labels),
        running: app.running,
      }))
      .filter((app) => app.name && app.image)

    if (observedApps.length === 0) {
      return await this.listByStack(input.stackId)
    }

    await this.ensureStackExists(input.stackId)

    const existing = await this.listByStack(input.stackId)
    const existingByName = new Map(existing.map((app) => [app.name, app] as const))
    const observedNames = new Set(observedApps.map((app) => app.name))
    const now = Date.now()

    await this.sql.begin(async (tx) => {
      for (const observed of observedApps) {
        const current = existingByName.get(observed.name) ?? null
        const row = toManagedAppRow({
          id: current?.id ?? nextManagedAppId(observed.name),
          name: observed.name,
          hostId: observed.hostId,
          stackId: input.stackId,
          image: observed.image,
          command: current?.command ?? [],
          env: current?.env ?? {},
          secretEnv: current?.secretEnv ?? [],
          ports: current?.ports ?? [],
          volumes: current?.volumes ?? [],
          labels: {
            ...(current?.labels ?? {}),
            ...observed.labels,
          },
          network: current?.network ?? null,
          restart: current?.restart ?? null,
          desiredStatus: observed.running ? "running" : input.desiredStatus,
          lastDeployedAt: input.lastDeployedAt ?? current?.lastDeployedAt ?? null,
          lastDeployError: null,
          lastDeployedBy: input.lastDeployedBy ?? current?.lastDeployedBy ?? null,
          createdAt: current?.createdAt ?? now,
          updatedAt: now,
        })

        await tx`
          INSERT INTO managed_apps ${tx(row)}
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            host_id = excluded.host_id,
            stack_id = excluded.stack_id,
            image = excluded.image,
            command_json = excluded.command_json,
            env_json = excluded.env_json,
            secret_env_json = excluded.secret_env_json,
            ports_json = excluded.ports_json,
            volumes_json = excluded.volumes_json,
            labels_json = excluded.labels_json,
            network = excluded.network,
            restart = excluded.restart,
            desired_status = excluded.desired_status,
            last_deployed_at = excluded.last_deployed_at,
            last_deploy_error = excluded.last_deploy_error,
            last_deployed_by = excluded.last_deployed_by,
            updated_at = excluded.updated_at
        `
      }

      for (const stale of existing) {
        if (observedNames.has(stale.name)) {
          continue
        }

        await tx`
          DELETE FROM managed_apps
          WHERE id = ${stale.id}
        `
      }
    })

    return await this.listByStack(input.stackId)
  }

  async list() {
    const rows = await this.sql<ManagedAppRow[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows.map(mapManagedApp)
  }

  async listBySilos(siloIds: string[]) {
    const normalized = siloIds.map((id) => id.trim()).filter(Boolean)
    if (normalized.length === 0) {
      return []
    }

    const rows = await this.sql<ManagedAppRow[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE silo_id IN ${this.sql(normalized)}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows.map(mapManagedApp)
  }

  async listByStack(stackId: string) {
    const rows = await this.sql<ManagedAppRow[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE stack_id = ${stackId}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows.map(mapManagedApp)
  }

  async get(id: string) {
    const [row] = await this.sql<ManagedAppRow[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE id = ${id}
      LIMIT 1
    `
    return row ? mapManagedApp(row) : null
  }

  async create(input: ManagedAppInput) {
    const now = Date.now()
    const id = input.id?.trim() || nextManagedAppId(input.name.trim())
    const name = input.name.trim()
    const hostId = normalizeHostId(input.hostId)
    const stackId = normalizeHostId(input.stackId)
    const desiredStatus = input.desiredStatus ?? "running"
    const image = input.image.trim()
    const row = toManagedAppRow({
      id,
      name,
      hostId,
      stackId,
      image,
      command: (input.command ?? []).map((item) => item.trim()).filter(Boolean),
      env: normalizeStringRecordInput(input.env),
      secretEnv: normalizeBindingInput(input.secretEnv),
      ports: normalizePortBindings(input.ports),
      volumes: normalizeVolumeBindings(input.volumes),
      labels: normalizeStringRecordInput(input.labels),
      network: input.network?.trim() || null,
      restart: input.restart?.trim() || null,
      desiredStatus,
      lastDeployedAt: null,
      lastDeployError: null,
      lastDeployedBy: null,
      createdAt: now,
      updatedAt: now,
    })

    await this.ensureHostExists(hostId)
    await this.ensureStackExists(stackId)

    await this.sql`
      INSERT INTO managed_apps ${this.sql(row)}
    `

      await this.recordActivity(hostId, "app.created", {
      id,
      name,
      hostId,
      stackId,
      image,
      desiredStatus,
    })

    return await this.get(id)
  }

  async updateApp(id: string, input: ManagedAppUpdateInput) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const name = (input.name ?? existing.name).trim()
    const hostId = normalizeHostId(input.hostId ?? existing.hostId)
    const stackId = normalizeHostId(input.stackId ?? existing.stackId)
    const image = (input.image ?? existing.image).trim()
    const command = input.command ?? existing.command
    const env = input.env ?? existing.env
    const secretEnv = input.secretEnv ?? existing.secretEnv
    const ports = input.ports ?? existing.ports
    const volumes = input.volumes ?? existing.volumes
    const labels = input.labels ?? existing.labels
    const network =
      input.network === undefined
        ? existing.network
        : input.network?.trim() || null
    const restart =
      input.restart === undefined
        ? existing.restart
        : input.restart?.trim() || null
    const desiredStatus = input.desiredStatus ?? existing.desiredStatus
    const row = toManagedAppRow({
      id,
      name,
      hostId,
      stackId,
      image,
      command: command.map((item) => item.trim()).filter(Boolean),
      env: normalizeStringRecordInput(env),
      secretEnv: normalizeBindingInput(secretEnv),
      ports: normalizePortBindings(ports),
      volumes: normalizeVolumeBindings(volumes),
      labels: normalizeStringRecordInput(labels),
      network,
      restart,
      desiredStatus,
      lastDeployedAt: existing.lastDeployedAt,
      lastDeployError: existing.lastDeployError,
      lastDeployedBy: existing.lastDeployedBy,
      updatedAt: Date.now(),
    })

    await this.ensureHostExists(hostId)
    await this.ensureStackExists(stackId)

    await this.sql`
      UPDATE managed_apps
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "name",
          "host_id",
          "stack_id",
          "image",
          "command_json",
          "env_json",
          "secret_env_json",
          "ports_json",
          "volumes_json",
          "labels_json",
          "network",
          "restart",
          "desired_status",
          "last_deployed_at",
          "last_deploy_error",
          "last_deployed_by",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `

    await this.recordActivity(hostId, "app.updated", {
      id,
      name,
      hostId,
      stackId,
      image,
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
      DELETE FROM managed_apps
      WHERE id = ${id}
    `
    await this.recordActivity(existing.hostId, "app.deleted", {
      id,
      name: existing.name,
      hostId: existing.hostId,
      stackId: existing.stackId,
    })
    return true
  }

  async summary() {
    return summarizeManagedApps(await this.list())
  }

  async markDeployment(
    id: string,
    input: {
      lastDeployedAt: number
      lastDeployError?: string | null
      lastDeployedBy?: string | null
    }
  ) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }
    const row = toManagedAppRow({
      id,
      name: existing.name,
      hostId: existing.hostId,
      stackId: existing.stackId,
      image: existing.image,
      command: existing.command,
      env: existing.env,
      secretEnv: existing.secretEnv,
      ports: existing.ports,
      volumes: existing.volumes,
      labels: existing.labels,
      network: existing.network,
      restart: existing.restart,
      desiredStatus: existing.desiredStatus,
      lastDeployedAt: input.lastDeployedAt,
      lastDeployError: input.lastDeployError ?? null,
      lastDeployedBy: input.lastDeployedBy ?? existing.lastDeployedBy,
      updatedAt: Date.now(),
    })

    await this.sql`
      UPDATE managed_apps
      SET ${this.sql(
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

    await this.recordActivity(existing.hostId, "app.deployed", {
      id,
      name: existing.name,
      hostId: existing.hostId,
      deployedAt: input.lastDeployedAt,
      deployedBy: input.lastDeployedBy ?? null,
      error: input.lastDeployError ?? null,
    })

    return await this.get(id)
  }
}

export let managedAppRepository: ManagedAppRepository

export function initializeAppRepositories(sql: SQL) {
  managedAppRepository = new ManagedAppRepository(sql)
}
