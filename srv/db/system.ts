import type { SQL } from "bun"

import { Model, persistedPayload, Repository } from "./common"

export type ControlPlaneStateRow = {
  key: string
  value: string
  created_at: number
  updated_at: number
}

export type ActivityLogRow = {
  id: number
  host_id: string | null
  runner_id: string | null
  event_type: string
  detail_json: string | null
  created_at: number
}

export type ActivityEntry = {
  id: number
  hostId: string | null
  runnerId: string | null
  eventType: string
  detail: unknown
  createdAt: number
}

export class ActivityLogModel extends Model {
  host_id: string | null
  runner_id: string | null
  event_type: string
  detail_json: string | null

  constructor() {
    super("", "activity_log")
    this.host_id = null
    this.runner_id = null
    this.event_type = ""
    this.detail_json = null
  }
}

export class ControlPlaneStateModel extends Model {
  key: string
  value: string

  constructor() {
    super("", "control_plane_state")
    this.key = ""
    this.value = ""
  }
}

function parseJson<T>(value: string | null): T | null
function parseJson<T>(value: string | null, fallback: T): T
function parseJson<T>(value: string | null, fallback?: T): T | null {
  if (!value) return fallback ?? null
  try { return JSON.parse(value) as T } catch { return fallback ?? null }
}

function mapActivity(row: ActivityLogRow): ActivityEntry {
  return {
    id: row.id,
    hostId: row.host_id,
    runnerId: row.runner_id,
    eventType: row.event_type,
    detail: parseJson<unknown>(row.detail_json),
    createdAt: row.created_at,
  }
}

function toControlPlaneStateRow(input: {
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

export class ActivityLogRepository extends Repository<ActivityLogModel> {
  constructor(sql: SQL) {
    super(sql, new ActivityLogModel())
  }

  async listRecent(limit = 100) {
    const rows = await this.sql<ActivityLogRow[]>`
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

    const rows = await this.sql<ActivityLogRow[]>`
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

export class ControlPlaneStateRepository extends Repository<ControlPlaneStateModel> {
  constructor(sql: SQL) {
    super(sql, new ControlPlaneStateModel())
  }

  async get(key: string) {
    const [row] = await this.sql<ControlPlaneStateRow[]>`
      SELECT key, value, created_at, updated_at
      FROM control_plane_state
      WHERE key = ${key}
      LIMIT 1
    `
    return row?.value ?? null
  }

  async set(key: string, value: string) {
    const now = Date.now()
    const row = toControlPlaneStateRow({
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
