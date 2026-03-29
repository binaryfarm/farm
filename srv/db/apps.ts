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
import { Model, Repository } from "./common"

export type ManagedAppRow = {
  id: string
  name: string
  host_id: string | null
  silo_id: string | null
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
    image: row.image,
    command: parseJson<string[]>(row.command_json, []),
    env: parseJson<Record<string, string>>(row.env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.secret_env_json, []),
    ports: parseJson<ContainerRunPortBinding[]>(row.ports_json, []),
    volumes: parseJson<ContainerRunVolumeBinding[]>(row.volumes_json, []),
    labels: parseJson<Record<string, string>>(row.labels_json, {}),
    stackId: null,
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

  private async recordActivity(
    hostId: string | null,
    eventType: string,
    detail: unknown
  ) {
    await logActivity({ hostId, eventType, detail })
  }

  async list() {
    const rows = await this.sql<ManagedAppRow[]>`
      SELECT id, name, host_id, silo_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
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
      SELECT id, name, host_id, silo_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE silo_id IN ${this.sql(normalized)}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows.map(mapManagedApp)
  }

  async get(id: string) {
    const [row] = await this.sql<ManagedAppRow[]>`
      SELECT id, name, host_id, silo_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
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
    const desiredStatus = input.desiredStatus ?? "running"
    const image = input.image.trim()

    await this.ensureHostExists(hostId)

    await this.sql`
      INSERT INTO managed_apps (
        id,
        name,
        host_id,
        image,
        command_json,
        env_json,
        secret_env_json,
        ports_json,
        volumes_json,
        labels_json,
        network,
        restart,
        desired_status,
        last_deployed_at,
        last_deploy_error,
        last_deployed_by,
        created_at,
        updated_at
      )
      VALUES (
        ${id},
        ${name},
        ${hostId},
        ${image},
        ${JSON.stringify((input.command ?? []).map((item) => item.trim()).filter(Boolean))},
        ${JSON.stringify(normalizeStringRecordInput(input.env))},
        ${JSON.stringify(normalizeBindingInput(input.secretEnv))},
        ${JSON.stringify(normalizePortBindings(input.ports))},
        ${JSON.stringify(normalizeVolumeBindings(input.volumes))},
        ${JSON.stringify(normalizeStringRecordInput(input.labels))},
        ${input.network?.trim() || null},
        ${input.restart?.trim() || null},
        ${desiredStatus},
        ${null},
        ${null},
        ${null},
        ${now},
        ${now}
      )
    `

    await this.recordActivity(hostId, "app.created", {
      id,
      name,
      hostId,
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

    await this.ensureHostExists(hostId)

    await this.sql`
      UPDATE managed_apps
      SET name = ${name},
          host_id = ${hostId},
          image = ${image},
          command_json = ${JSON.stringify(command.map((item) => item.trim()).filter(Boolean))},
          env_json = ${JSON.stringify(normalizeStringRecordInput(env))},
          secret_env_json = ${JSON.stringify(normalizeBindingInput(secretEnv))},
          ports_json = ${JSON.stringify(normalizePortBindings(ports))},
          volumes_json = ${JSON.stringify(normalizeVolumeBindings(volumes))},
          labels_json = ${JSON.stringify(normalizeStringRecordInput(labels))},
          network = ${network},
          restart = ${restart},
          desired_status = ${desiredStatus},
          last_deployed_at = ${existing.lastDeployedAt},
          last_deploy_error = ${existing.lastDeployError},
          last_deployed_by = ${existing.lastDeployedBy},
          updated_at = ${Date.now()}
      WHERE id = ${id}
    `

    await this.recordActivity(hostId, "app.updated", {
      id,
      name,
      hostId,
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

    await this.sql`
      UPDATE managed_apps
      SET name = ${existing.name},
          host_id = ${existing.hostId},
          image = ${existing.image},
          command_json = ${JSON.stringify(existing.command)},
          env_json = ${JSON.stringify(existing.env)},
          secret_env_json = ${JSON.stringify(existing.secretEnv)},
          ports_json = ${JSON.stringify(existing.ports)},
          volumes_json = ${JSON.stringify(existing.volumes)},
          labels_json = ${JSON.stringify(existing.labels)},
          network = ${existing.network},
          restart = ${existing.restart},
          desired_status = ${existing.desiredStatus},
          last_deployed_at = ${input.lastDeployedAt},
          last_deploy_error = ${input.lastDeployError ?? null},
          last_deployed_by = ${input.lastDeployedBy ?? existing.lastDeployedBy},
          updated_at = ${Date.now()}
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
