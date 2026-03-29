import type { SQL } from "bun"

import { parseJson } from "../parse-json"
import type {
  ContainerRunPortBinding,
  ContainerRunVolumeBinding,
  SecretEnvBinding,
} from "../docker"
import type {
  ManagedAppInput,
  ManagedAppSummary,
  ManagedAppUpdateInput,
  ManagedDesiredStatus,
} from "./db"
export type { ManagedDesiredStatus } from "./db"
import { logActivity } from "./activity"
import { Model, persistedPayload, Repository } from "./common"
import { managedStackRepository } from "./stacks"

export class ManagedApp extends Model {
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

  constructor() {
    super("managed_apps")
    this.id = ""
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
    this.created_at = 0
    this.updated_at = 0
  }

  readHostId() {
    return normalizeText(this.host_id)
  }

  readSiloId() {
    return normalizeText(this.silo_id)
  }

  readStackId() {
    return normalizeText(this.stack_id)
  }

  readCommand() {
    return parseJson<string[]>(this.command_json, [])
  }

  readEnv() {
    return parseJson<Record<string, string>>(this.env_json, {})
  }

  readSecretEnv() {
    return parseJson<SecretEnvBinding[]>(this.secret_env_json, [])
  }

  readPorts() {
    return parseJson<ContainerRunPortBinding[]>(this.ports_json, [])
  }

  readVolumes() {
    return parseJson<ContainerRunVolumeBinding[]>(this.volumes_json, [])
  }

  readLabels() {
    return parseJson<Record<string, string>>(this.labels_json, {})
  }

  isAgent() {
    return this.readLabels()["binary-farm.agent"] === "true"
  }

  readAgentProvider() {
    const labels = this.readLabels()
    return (
      normalizeText(labels["binary-farm.agent.runtime"]) ||
      normalizeText(labels["binary-farm.agent.provider"])
    )
  }

  readAgentEndpoint() {
    const labels = this.readLabels()
    return (
      normalizeText(labels["binary-farm.endpoint"]) ||
      normalizeText(labels.DOMAIN) ||
      normalizeText(labels.domain)
    )
  }

  readAgentModelNames() {
    const labels = this.readLabels()
    const value =
      normalizeText(labels["binary-farm.agent.model"]) ||
      normalizeText(labels.MODEL) ||
      normalizeText(labels.MODELS) ||
      normalizeText(labels.model) ||
      normalizeText(labels.models)

    if (!value) {
      return []
    }

    return value
      .split(/[,\s]+/u)
      .map((entry) => entry.trim())
      .filter(Boolean)
  }

  readNetwork() {
    return normalizeText(this.network)
  }

  readRestart() {
    return normalizeText(this.restart)
  }

  readDesiredStatus(): ManagedDesiredStatus {
    return parseManagedDesiredStatus(this.desired_status)
  }

  readLastDeployedBy() {
    return normalizeText(this.last_deployed_by)
  }
}

function normalizeText(value?: string | null) {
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

function summarizeManagedApps(apps: ManagedApp[]): ManagedAppSummary {
  return {
    total: apps.length,
    running: apps.filter((app) => app.readDesiredStatus() === "running").length,
    stopped: apps.filter((app) => app.readDesiredStatus() === "stopped").length,
    hosted: apps.filter((app) => Boolean(app.readHostId())).length,
    withSecrets: apps.filter((app) => app.readSecretEnv().length > 0).length,
    withVolumes: apps.filter((app) => app.readVolumes().length > 0).length,
    withNetwork: apps.filter((app) => Boolean(app.readNetwork())).length,
  }
}

export function nextManagedAppId(name: string) {
  return `app-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function toPersistedManagedApp(input: {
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

export class ManagedAppRepository extends Repository<ManagedApp> {
  constructor(sql: SQL) {
    super(sql, new ManagedApp())
  }

  private hydrate(row: ManagedApp | null) {
    if (!row) {
      return null
    }

    return Object.assign(new ManagedApp(), row)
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
        hostId: normalizeText(app.hostId ?? input.hostId),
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
        const row = toPersistedManagedApp({
          id: current?.id ?? nextManagedAppId(observed.name),
          name: observed.name,
          hostId: observed.hostId,
          stackId: input.stackId,
          image: observed.image,
          command: current?.readCommand() ?? [],
          env: current?.readEnv() ?? {},
          secretEnv: current?.readSecretEnv() ?? [],
          ports: current?.readPorts() ?? [],
          volumes: current?.readVolumes() ?? [],
          labels: {
            ...(current?.readLabels() ?? {}),
            ...observed.labels,
          },
          network: current?.readNetwork() ?? null,
          restart: current?.readRestart() ?? null,
          desiredStatus: observed.running
            ? "running"
            : current?.readDesiredStatus() ?? input.desiredStatus,
          lastDeployedAt: input.lastDeployedAt ?? current?.last_deployed_at ?? null,
          lastDeployError: null,
          lastDeployedBy: input.lastDeployedBy ?? current?.readLastDeployedBy() ?? null,
          createdAt: current?.created_at ?? now,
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
    const rows = await this.sql<ManagedApp[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows
      .map((row) => this.hydrate(row))
      .filter((row): row is ManagedApp => Boolean(row))
  }

  async listBySilos(siloIds: string[]) {
    const normalized = siloIds.map((id) => id.trim()).filter(Boolean)
    if (normalized.length === 0) {
      return []
    }

    const rows = await this.sql<ManagedApp[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE silo_id IN ${this.sql(normalized)}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows
      .map((row) => this.hydrate(row))
      .filter((row): row is ManagedApp => Boolean(row))
  }

  async listByStack(stackId: string) {
    const rows = await this.sql<ManagedApp[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE stack_id = ${stackId}
      ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
    `
    return rows
      .map((row) => this.hydrate(row))
      .filter((row): row is ManagedApp => Boolean(row))
  }

  async get(id: string) {
    const [row] = await this.sql<ManagedApp[]>`
      SELECT id, name, host_id, silo_id, stack_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
      FROM managed_apps
      WHERE id = ${id}
      LIMIT 1
    `
    return this.hydrate(row ?? null)
  }

  async create(input: ManagedAppInput) {
    const now = Date.now()
    const id = input.id?.trim() || nextManagedAppId(input.name.trim())
    const name = input.name.trim()
    const hostId = normalizeText(input.hostId)
    const stackId = normalizeText(input.stackId)
    const desiredStatus = input.desiredStatus ?? "running"
    const image = input.image.trim()
    const row = toPersistedManagedApp({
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
    const hostId = normalizeText(input.hostId ?? existing.readHostId())
    const stackId = normalizeText(input.stackId ?? existing.readStackId())
    const image = (input.image ?? existing.image).trim()
    const command = input.command ?? existing.readCommand()
    const env = input.env ?? existing.readEnv()
    const secretEnv = input.secretEnv ?? existing.readSecretEnv()
    const ports = input.ports ?? existing.readPorts()
    const volumes = input.volumes ?? existing.readVolumes()
    const labels = input.labels ?? existing.readLabels()
    const network =
      input.network === undefined
        ? existing.readNetwork()
        : input.network?.trim() || null
    const restart =
      input.restart === undefined
        ? existing.readRestart()
        : input.restart?.trim() || null
    const desiredStatus = input.desiredStatus ?? existing.readDesiredStatus()
    const row = toPersistedManagedApp({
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
      lastDeployedAt: existing.last_deployed_at,
      lastDeployError: existing.last_deploy_error,
      lastDeployedBy: existing.readLastDeployedBy(),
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
    await this.recordActivity(existing.readHostId(), "app.deleted", {
      id,
      name: existing.name,
      hostId: existing.readHostId(),
      stackId: existing.readStackId(),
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
    const row = toPersistedManagedApp({
      id,
      name: existing.name,
      hostId: existing.readHostId(),
      stackId: existing.readStackId(),
      image: existing.image,
      command: existing.readCommand(),
      env: existing.readEnv(),
      secretEnv: existing.readSecretEnv(),
      ports: existing.readPorts(),
      volumes: existing.readVolumes(),
      labels: existing.readLabels(),
      network: existing.readNetwork(),
      restart: existing.readRestart(),
      desiredStatus: existing.readDesiredStatus(),
      lastDeployedAt: input.lastDeployedAt,
      lastDeployError: input.lastDeployError ?? null,
      lastDeployedBy: input.lastDeployedBy ?? existing.readLastDeployedBy(),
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

    await this.recordActivity(existing.readHostId(), "app.deployed", {
      id,
      name: existing.name,
      hostId: existing.readHostId(),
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
