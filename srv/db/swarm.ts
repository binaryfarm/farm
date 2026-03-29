import { randomUUID } from "node:crypto"

import { logActivity } from "./activity"
import { db } from "./db"

export type SwarmRow = {
  id: string
  manager_host_id: string
  swarm_id: string | null
  advertise_addr: string | null
  worker_token: string | null
  manager_token: string | null
  created_at: number
  updated_at: number
}

export type SwarmRecord = {
  id: string
  managerHostId: string
  swarmId: string | null
  advertiseAddr: string | null
  workerToken: string | null
  managerToken: string | null
  createdAt: number
  updatedAt: number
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

const getSwarmStmt = db.query<SwarmRow, [string]>(`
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
  WHERE id = ?
`)

const listSwarmsStmt = db.query<SwarmRow, []>(`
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

const insertSwarmStmt = db.query(`
  INSERT INTO swarms (
    id,
    manager_host_id,
    swarm_id,
    advertise_addr,
    worker_token,
    manager_token,
    created_at,
    updated_at
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`)

const updateSwarmStmt = db.query(`
  UPDATE swarms
  SET
    manager_host_id = ?,
    swarm_id = ?,
    advertise_addr = ?,
    worker_token = ?,
    manager_token = ?,
    updated_at = ?
  WHERE id = ?
`)

const deleteSwarmStmt = db.query(`
  DELETE FROM swarms
  WHERE id = ?
`)

function mapSwarm(row: SwarmRow): SwarmRecord {
  return {
    id: row.id,
    managerHostId: row.manager_host_id,
    swarmId: row.swarm_id,
    advertiseAddr: row.advertise_addr,
    workerToken: row.worker_token,
    managerToken: row.manager_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function createSwarm(input: SwarmInput) {
  const now = Date.now()
  const id = input.id?.trim() || randomUUID()
  insertSwarmStmt.run(
    id,
    input.managerHostId,
    input.swarmId ?? null,
    input.advertiseAddr ?? null,
    input.workerToken ?? null,
    input.managerToken ?? null,
    now,
    now
  )

  logActivity({
    eventType: "swarm.created",
    detail: {
      swarmId: input.swarmId ?? null,
      advertiseAddr: input.advertiseAddr ?? null,
    },
    hostId: input.managerHostId,
  })

  return getSwarm(id)
}

export function getSwarm(id: string) {
  const row = getSwarmStmt.get(id)
  return row ? mapSwarm(row) : null
}

export function listSwarms() {
  return listSwarmsStmt.all().map(mapSwarm)
}

export function updateSwarm(id: string, input: SwarmUpdateInput) {
  const current = getSwarm(id)
  if (!current) {
    return null
  }

  const next: SwarmRecord = {
    ...current,
    managerHostId: input.managerHostId ?? current.managerHostId,
    swarmId: input.swarmId === undefined ? current.swarmId : input.swarmId,
    advertiseAddr:
      input.advertiseAddr === undefined
        ? current.advertiseAddr
        : input.advertiseAddr,
    workerToken:
      input.workerToken === undefined ? current.workerToken : input.workerToken,
    managerToken:
      input.managerToken === undefined
        ? current.managerToken
        : input.managerToken,
    updatedAt: Date.now(),
  }

  updateSwarmStmt.run(
    next.managerHostId,
    next.swarmId,
    next.advertiseAddr,
    next.workerToken,
    next.managerToken,
    next.updatedAt,
    id
  )

  logActivity({
    eventType: "swarm.updated",
    detail: {
      swarmId: next.swarmId,
      advertiseAddr: next.advertiseAddr,
    },
    hostId: next.managerHostId,
  })

  return getSwarm(id)
}

export function deleteSwarm(id: string) {
  const current = getSwarm(id)
  if (!current) {
    return false
  }

  deleteSwarmStmt.run(id)
  logActivity({
    eventType: "swarm.deleted",
    detail: {
      swarmId: current.swarmId,
      advertiseAddr: current.advertiseAddr,
    },
    hostId: current.managerHostId,
  })
  return true
}
