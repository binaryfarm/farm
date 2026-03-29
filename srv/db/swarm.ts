import { randomUUID } from "node:crypto"

import type { SQL } from "bun"

import { logActivity } from "./activity"
import { hydrateModel, hydrateModels, Model, persistedPayload, Repository } from "./common"

export class Swarm extends Model {
  id: string
  manager_host_id: string
  swarm_id: string | null
  advertise_addr: string | null
  worker_token: string | null
  manager_token: string | null
  created_at: number
  updated_at: number

  constructor() {
    super("swarms")
    this.id = ""
    this.manager_host_id = ""
    this.swarm_id = null
    this.advertise_addr = null
    this.worker_token = null
    this.manager_token = null
    this.created_at = 0
    this.updated_at = 0
  }

  readManagerHostId() {
    return this.manager_host_id.trim()
  }

  readSwarmId() {
    return this.swarm_id?.trim() || null
  }

  readAdvertiseAddr() {
    return this.advertise_addr?.trim() || null
  }

  readWorkerToken() {
    return this.worker_token?.trim() || null
  }

  readManagerToken() {
    return this.manager_token?.trim() || null
  }
}

type SwarmInput = {
  id?: string
  managerHostId: string
  swarmId?: string | null
  advertiseAddr?: string | null
  workerToken?: string | null
  managerToken?: string | null
}

type SwarmUpdateInput = Partial<Omit<SwarmInput, "id" | "managerHostId">> & {
  managerHostId?: string
}

function normalizeText(value?: string | null) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

function toPersistedSwarm(input: {
  id: string
  managerHostId: string
  swarmId: string | null
  advertiseAddr: string | null
  workerToken: string | null
  managerToken: string | null
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    manager_host_id: input.managerHostId,
    swarm_id: input.swarmId,
    advertise_addr: input.advertiseAddr,
    worker_token: input.workerToken,
    manager_token: input.managerToken,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class SwarmRepository extends Repository<Swarm> {
  constructor(sql: SQL) {
    super(sql, new Swarm())
  }

  async list() {
    return hydrateModels(this.model, await this.sql<Swarm[]>`
      SELECT
        id,
        manager_host_id,
        swarm_id,
        advertise_addr,
        worker_token,
        manager_token,
        created_at,
        updated_at
      FROM swarms
      ORDER BY created_at DESC
    `)
  }

  async get(id: string) {
    const [row] = await this.sql<Swarm[]>`
      SELECT
        id,
        manager_host_id,
        swarm_id,
        advertise_addr,
        worker_token,
        manager_token,
        created_at,
        updated_at
      FROM swarms
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async findByDockerSwarmId(dockerSwarmId: string) {
    const [row] = await this.sql<Swarm[]>`
      SELECT
        id,
        manager_host_id,
        swarm_id,
        advertise_addr,
        worker_token,
        manager_token,
        created_at,
        updated_at
      FROM swarms
      WHERE swarm_id = ${dockerSwarmId}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async create(input: SwarmInput) {
    const managerHostId = input.managerHostId.trim()
    if (!managerHostId) {
      throw new Error("managerHostId is required")
    }

    const now = Date.now()
    const id = input.id?.trim() || randomUUID()
    const row = toPersistedSwarm({
      id,
      managerHostId,
      swarmId: normalizeText(input.swarmId),
      advertiseAddr: normalizeText(input.advertiseAddr),
      workerToken: normalizeText(input.workerToken),
      managerToken: normalizeText(input.managerToken),
      createdAt: now,
      updatedAt: now,
    })

    await this.sql`
      INSERT INTO swarms ${this.sql(row)}
    `

    const created = await this.get(id)
    await logActivity({
      eventType: "swarm.created",
      detail: {
        swarmId: created?.readSwarmId() ?? null,
        advertiseAddr: created?.readAdvertiseAddr() ?? null,
      },
      hostId: managerHostId,
    })
    return created
  }

  async updateSwarm(id: string, input: SwarmUpdateInput) {
    const current = await this.get(id)
    if (!current) {
      return null
    }

    const row = toPersistedSwarm({
      id,
      managerHostId: normalizeText(input.managerHostId) ?? current.readManagerHostId(),
      swarmId:
        input.swarmId === undefined ? current.readSwarmId() : normalizeText(input.swarmId),
      advertiseAddr:
        input.advertiseAddr === undefined
          ? current.readAdvertiseAddr()
          : normalizeText(input.advertiseAddr),
      workerToken:
        input.workerToken === undefined
          ? current.readWorkerToken()
          : normalizeText(input.workerToken),
      managerToken:
        input.managerToken === undefined
          ? current.readManagerToken()
          : normalizeText(input.managerToken),
      createdAt: current.created_at,
      updatedAt: Date.now(),
    })

    await this.sql`
      UPDATE swarms
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "manager_host_id",
          "swarm_id",
          "advertise_addr",
          "worker_token",
          "manager_token",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `

    const updated = await this.get(id)
    await logActivity({
      eventType: "swarm.updated",
      detail: {
        swarmId: updated?.readSwarmId() ?? null,
        advertiseAddr: updated?.readAdvertiseAddr() ?? null,
      },
      hostId: updated?.readManagerHostId() ?? current.readManagerHostId(),
    })
    return updated
  }

  async remove(id: string) {
    const current = await this.get(id)
    if (!current) {
      return false
    }

    await this.sql`
      DELETE FROM swarms
      WHERE id = ${id}
    `

    await logActivity({
      eventType: "swarm.deleted",
      detail: {
        swarmId: current.readSwarmId(),
        advertiseAddr: current.readAdvertiseAddr(),
      },
      hostId: current.readManagerHostId(),
    })
    return true
  }
}

export let swarmRepository: SwarmRepository

export function initializeSwarmRepositories(sql: SQL) {
  swarmRepository = new SwarmRepository(sql)
}
