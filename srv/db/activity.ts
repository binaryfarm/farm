import type { SQL } from "bun"

import { persistedPayload } from "./common"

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

  const row = persistedPayload.from({
    host_id: input.hostId ?? null,
    runner_id: input.runnerId ?? null,
    event_type: input.eventType,
    detail_json:
      input.detail === undefined || input.detail === null
        ? null
        : JSON.stringify(input.detail),
    created_at: input.createdAt ?? Date.now(),
  })

  await sql`
    INSERT INTO activity_log ${sql(row)}
  `
}
