import type { SQL } from "bun"

let sql: SQL | null = null

export function initializeActivityLog(nextSql: SQL) {
  sql = nextSql
}

export async function logActivity(input: {
  eventType: string
  detail?: unknown
  hostId?: string | null
  runnerId?: string | null
  createdAt?: number
}) {
  if (!sql) {
    throw new Error("Activity log is not initialized")
  }

  await sql`
    INSERT INTO activity_log (host_id, runner_id, event_type, detail_json, created_at)
    VALUES (
      ${input.hostId ?? null},
      ${input.runnerId ?? null},
      ${input.eventType},
      ${input.detail === undefined || input.detail === null
        ? null
        : JSON.stringify(input.detail)},
      ${input.createdAt ?? Date.now()}
    )
  `
}
