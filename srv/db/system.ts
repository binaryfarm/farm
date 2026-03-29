import type { SQL } from "bun"

import { parseJson } from "../parse-json"
import { Model, persistedPayload, Repository } from "./common"

export type ActivityEntry = {
  id: number
  hostId: string | null
  runnerId: string | null
  eventType: string
  detail: unknown
  createdAt: number
}

export class ActivityLog extends Model {
  id: number
  host_id: string | null
  runner_id: string | null
  event_type: string
  detail_json: string | null
  created_at: number

  constructor() {
    super("activity_log")
    this.id = 0
    this.host_id = null
    this.runner_id = null
    this.event_type = ""
    this.detail_json = null
    this.created_at = 0
  }
}

export class ControlPlaneState extends Model {
  key: string
  value: string
  created_at: number
  updated_at: number

  constructor() {
    super("control_plane_state")
    this.key = ""
    this.value = ""
    this.created_at = 0
    this.updated_at = 0
  }
}

function mapActivity(row: ActivityLog): ActivityEntry {
  return {
    id: row.id,
    hostId: row.host_id,
    runnerId: row.runner_id,
    eventType: row.event_type,
    detail: parseJson<unknown>(row.detail_json),
    createdAt: row.created_at,
  }
}

function toPersistedControlPlaneState(input: {
  key: string
  value: string
  createdAt: number
  updatedAt: number
}) {
  return persistedPayload.from({
    key: input.key,
    value: input.value,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class ActivityLogRepository extends Repository<ActivityLog> {
  constructor(sql: SQL) {
    super(sql, new ActivityLog())
  }

  async listRecent(limit = 100) {
    const rows = await this.sql<ActivityLog[]>`
      SELECT id, host_id, runner_id, event_type, detail_json, created_at
      FROM activity_log
      ORDER BY created_at DESC, id DESC
      LIMIT ${limit}
    `
    return rows.map(mapActivity)
  }

  async listByEntity(entityId: string, limit = 100) {
    const id = entityId.trim()
    if (!id) {
      return []
    }

    const rows = await this.sql<ActivityLog[]>`
      SELECT id, host_id, runner_id, event_type, detail_json, created_at
      FROM activity_log
      WHERE host_id = ${id} OR runner_id = ${id}
      ORDER BY created_at DESC, id DESC
      LIMIT ${limit}
    `
    return rows.map(mapActivity)
  }

  async count() {
    const [row] = await this.sql<Array<{ count: number | string | bigint }>>`
      SELECT COUNT(*) AS count
      FROM activity_log
    `

    if (!row) {
      return 0
    }

    return Number(row.count)
  }
}

export class ControlPlaneStateRepository extends Repository<ControlPlaneState> {
  constructor(sql: SQL) {
    super(sql, new ControlPlaneState())
  }

  async get(key: string) {
    const [row] = await this.sql<ControlPlaneState[]>`
      SELECT key, value, created_at, updated_at
      FROM control_plane_state
      WHERE key = ${key}
      LIMIT 1
    `
    return row?.value ?? null
  }

  async set(key: string, value: string) {
    const now = Date.now()
    const row = toPersistedControlPlaneState({
      key,
      value,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO control_plane_state ${this.sql(row)}
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `
  }

  async remove(key: string) {
    await this.sql`
      DELETE FROM control_plane_state
      WHERE key = ${key}
    `
  }
}

export let activityLogRepository: ActivityLogRepository
export let controlPlaneStateRepository: ControlPlaneStateRepository

export function initializeSystemRepositories(sql: SQL) {
  activityLogRepository = new ActivityLogRepository(sql)
  controlPlaneStateRepository = new ControlPlaneStateRepository(sql)
}
