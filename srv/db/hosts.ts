import type { SQL } from "bun"

import { parseJson } from "../parse-json"
import type { RuntimeInventory, TelemetrySnapshot } from "../docker"
import { decryptValue, encryptValue } from "../crypto"
import { logActivity } from "./activity"
import { hydrateModel, hydrateModels, Model, persistedPayload, Repository } from "./common"

type HostWithRunnerRecord = Host & {
  runner_id: string | null
  runner_hostname: string | null
  runner_platform: string | null
  runner_version: string | null
  runner_connected_at: number | null
  runner_last_seen_at: number | null
}

export class Host extends Model {
  id: string
  name: string
  ip: string
  ssh_key_encrypted: string | null
  created_at: number
  updated_at: number

  constructor() {
    super("hosts")
    this.id = ""
    this.name = ""
    this.ip = ""
    this.ssh_key_encrypted = null
    this.created_at = 0
    this.updated_at = 0
  }

  readSshKey() {
    return this.ssh_key_encrypted ? decryptValue(this.ssh_key_encrypted) : null
  }

  get sshKey() {
    return this.readSshKey()
  }

  get createdAt() {
    return this.created_at
  }

  get updatedAt() {
    return this.updated_at
  }
}

export class Runner extends Model {
  id: string
  host_id: string
  hostname: string
  platform: string
  version: string
  token_hash: string
  enrolled_at: number
  connected_at: number | null
  last_seen_at: number | null
  telemetry_json: string | null
  inventory_json: string | null

  constructor() {
    super("runners")
    this.id = ""
    this.host_id = ""
    this.hostname = ""
    this.platform = ""
    this.version = ""
    this.token_hash = ""
    this.enrolled_at = 0
    this.connected_at = null
    this.last_seen_at = null
    this.telemetry_json = null
    this.inventory_json = null
  }

  readHostId() {
    return this.host_id
  }

  readTokenHash() {
    return this.token_hash
  }

  readTelemetry() {
    return parseJson<TelemetrySnapshot>(this.telemetry_json)
  }

  readInventory() {
    return parseJson<RuntimeInventory>(this.inventory_json)
  }

  get hostId() {
    return this.readHostId()
  }

  get tokenHash() {
    return this.readTokenHash()
  }

  get enrolledAt() {
    return this.enrolled_at
  }

  get connectedAt() {
    return this.connected_at
  }

  get lastSeenAt() {
    return this.last_seen_at
  }

  get telemetry() {
    return this.readTelemetry()
  }

  get inventory() {
    return this.readInventory()
  }
}

function toPersistedHost(input: {
  id: string
  name: string
  ip: string
  sshKey: string | null
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    name: input.name,
    ip: input.ip,
    ssh_key_encrypted: input.sshKey ? encryptValue(input.sshKey) : null,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toPersistedRunner(input: {
  id: string
  hostId: string
  hostname: string
  platform: string
  version: string
  tokenHash?: string
  enrolledAt?: number
  connectedAt: number | null
  lastSeenAt: number | null
  telemetry: TelemetrySnapshot | null
  inventory: RuntimeInventory | null
}) {
  return persistedPayload.from({
    id: input.id,
    host_id: input.hostId,
    hostname: input.hostname,
    platform: input.platform,
    version: input.version,
    token_hash: input.tokenHash,
    enrolled_at: input.enrolledAt,
    connected_at: input.connectedAt,
    last_seen_at: input.lastSeenAt,
    telemetry_json: input.telemetry ? JSON.stringify(input.telemetry) : null,
    inventory_json: input.inventory ? JSON.stringify(input.inventory) : null,
  })
}

export class HostRepository extends Repository<Host> {
  constructor(sql: SQL) {
    super(sql, new Host())
  }

  private async recordActivity(eventType: string, detail: unknown, hostId: string | null) {
    await logActivity({ hostId, eventType, detail })
  }

  async list() {
    const rows = await this.sql<Host[]>`
      SELECT id, name, ip, ssh_key_encrypted, created_at, updated_at
      FROM hosts
      ORDER BY name, id
    `
    return hydrateModels(this.model, rows)
  }

  async get(id: string) {
    const [row] = await this.sql<Host[]>`
      SELECT id, name, ip, ssh_key_encrypted, created_at, updated_at
      FROM hosts
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async findByIp(ip: string) {
    const [row] = await this.sql<Host[]>`
      SELECT id, name, ip, ssh_key_encrypted, created_at, updated_at
      FROM hosts
      WHERE ip = ${ip.trim()}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async listWithRunners() {
    const rows = await this.sql<HostWithRunnerRecord[]>`
      SELECT
        h.id,
        h.name,
        h.ip,
        h.ssh_key_encrypted,
        h.created_at,
        h.updated_at,
        r.id AS runner_id,
        r.hostname AS runner_hostname,
        r.platform AS runner_platform,
        r.version AS runner_version,
        r.connected_at AS runner_connected_at,
        r.last_seen_at AS runner_last_seen_at
      FROM hosts h
      LEFT JOIN runners r ON r.host_id = h.id
      ORDER BY h.name, h.id
    `
    return rows.map((row) => ({
      ...hydrateModel(this.model, row),
      runner: row.runner_id
        ? {
          id: row.runner_id,
          hostname: row.runner_hostname ?? "",
          platform: row.runner_platform ?? "",
          version: row.runner_version ?? "",
          connectedAt: row.runner_connected_at,
          lastSeenAt: row.runner_last_seen_at,
        }
        : null,
    }))
  }

  async create(input: { id?: string; name: string; ip: string; sshKey?: string | null }) {
    const now = Date.now()
    const id = input.id?.trim() || crypto.randomUUID()
    const name = input.name.trim()
    const ip = input.ip.trim()
    const row = toPersistedHost({
      id,
      name,
      ip,
      sshKey: input.sshKey ?? null,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO hosts ${this.sql(row)}
    `
    await this.recordActivity("host.created", { id, name, ip }, id)
    return await this.get(id)
  }

  async ensureHost(input: {
    id: string
    name: string
    ip: string
    sshKey?: string | null
  }) {
    return await this.get(input.id) ?? await this.create(input)
  }

  async updateHost(id: string, input: { name: string; ip: string; sshKey?: string | null }) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const sshKey = input.sshKey === undefined ? existing.sshKey : input.sshKey
    const name = input.name.trim()
    const ip = input.ip.trim()
    const row = toPersistedHost({
      id,
      name,
      ip,
      sshKey: sshKey ?? null,
      updatedAt: Date.now(),
    })
    await this.sql`
      UPDATE hosts
      SET ${this.sql(
        persistedPayload.pick(row, "name", "ip", "ssh_key_encrypted", "updated_at")
      )}
      WHERE id = ${id}
    `
    await this.recordActivity("host.updated", { id, name, ip }, id)
    return await this.get(id)
  }

  async remove(id: string) {
    const existing = await this.get(id)
    if (!existing) {
      return false
    }

    await this.sql`
      DELETE FROM hosts
      WHERE id = ${id}
    `
    await this.recordActivity("host.deleted", { id }, id)
    return true
  }
}

export class RunnerRepository extends Repository<Runner> {
  constructor(sql: SQL) {
    super(sql, new Runner())
  }

  private async recordActivity(
    eventType: string,
    detail: unknown,
    hostId: string | null,
    runnerId: string | null
  ) {
    await logActivity({ hostId, runnerId, eventType, detail })
  }

  async list() {
    const rows = await this.sql<Runner[]>`
      SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
      FROM runners
      ORDER BY host_id, id
    `
    return hydrateModels(this.model, rows)
  }

  async get(id: string) {
    const [row] = await this.sql<Runner[]>`
      SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
      FROM runners
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async findByHost(hostId: string) {
    const [row] = await this.sql<Runner[]>`
      SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
      FROM runners
      WHERE host_id = ${hostId}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async findByToken(tokenHash: string) {
    const [row] = await this.sql<Runner[]>`
      SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
      FROM runners
      WHERE token_hash = ${tokenHash}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async enrollForHost(input: {
    id: string
    hostId: string
    hostname: string
    tokenHash: string
  }) {
    const now = Date.now()
    const row = toPersistedRunner({
      id: input.id,
      hostId: input.hostId,
      hostname: input.hostname,
      platform: "",
      version: "",
      tokenHash: input.tokenHash,
      enrolledAt: now,
      connectedAt: null,
      lastSeenAt: null,
      telemetry: null,
      inventory: null,
    })
    await this.sql`
      INSERT INTO runners ${this.sql(row)}
      ON CONFLICT(host_id) DO UPDATE SET
        id = excluded.id,
        hostname = excluded.hostname,
        token_hash = excluded.token_hash,
        enrolled_at = excluded.enrolled_at
    `
    await this.recordActivity(
      "runner.enrolled",
      { hostname: input.hostname, hostId: input.hostId },
      input.hostId,
      input.id
    )
    return await this.findByHost(input.hostId)
  }

  async recordHello(input: {
    id: string
    hostId: string
    hostname: string
    platform: string
    version: string
  }) {
    const now = Date.now()
    const row = toPersistedRunner({
      id: input.id,
      hostId: input.hostId,
      hostname: input.hostname,
      platform: input.platform,
      version: input.version,
      connectedAt: now,
      lastSeenAt: now,
      telemetry: null,
      inventory: null,
    })
    await this.sql`
      UPDATE runners
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "hostname",
          "platform",
          "version",
          "connected_at",
          "last_seen_at"
        )
      )}
      WHERE host_id = ${input.hostId}
    `
    await this.recordActivity("runner.connected", input, input.hostId, input.id)
    return await this.findByHost(input.hostId)
  }

  async updateLastSeen(hostId: string, runnerId: string, eventType = "runner.heartbeat") {
    const now = Date.now()
    await this.sql`
      UPDATE runners
      SET ${this.sql({ last_seen_at: now })}
      WHERE host_id = ${hostId}
    `
    await this.recordActivity(eventType, null, hostId, runnerId)
    return await this.findByHost(hostId)
  }

  async updateTelemetry(hostId: string, runnerId: string, telemetry: TelemetrySnapshot) {
    await this.sql`
      UPDATE runners
      SET ${this.sql({
        last_seen_at: Date.now(),
        telemetry_json: JSON.stringify(telemetry),
      })}
      WHERE host_id = ${hostId}
    `
    await this.recordActivity("runner.telemetry", null, hostId, runnerId)
    return await this.findByHost(hostId)
  }

  async updateInventory(hostId: string, runnerId: string, inventory: RuntimeInventory) {
    await this.sql`
      UPDATE runners
      SET ${this.sql({
        last_seen_at: Date.now(),
        inventory_json: JSON.stringify(inventory),
      })}
      WHERE host_id = ${hostId}
    `
    await this.recordActivity("runner.inventory", null, hostId, runnerId)
    return await this.findByHost(hostId)
  }
}

export let hostRepository: HostRepository
export let runnerRepository: RunnerRepository

export function initializeHostRepositories(sql: SQL) {
  hostRepository = new HostRepository(sql)
  runnerRepository = new RunnerRepository(sql)
}
