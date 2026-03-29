import type { SQL } from "bun"

import { decryptValue, encryptValue } from "../crypto"
import { logActivity } from "./activity"
import { Model as BaseModel, persistedPayload, Repository } from "./common"

export type SecretRow = {
  id: string
  name: string
  value_encrypted: string
  created_at: number
  updated_at: number
}

type SecretBinding = {
  secretId: string
  env: string
}

export class SecretModel extends BaseModel {
  name: string
  value_encrypted: string

  constructor() {
    super("", "secrets")
    this.name = ""
    this.value_encrypted = ""
  }
}

function mapSecret(row: SecretRow) {
  return {
    id: row.id,
    name: row.name,
    value: decryptValue(row.value_encrypted),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toSecretRow(input: {
  id: string
  name: string
  value: string
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    name: input.name,
    value_encrypted: encryptValue(input.value),
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class SecretRepository extends Repository<SecretModel> {
  constructor(sql: SQL) {
    super(sql, new SecretModel())
  }

  private async recordActivity(eventType: string, detail: unknown) {
    await logActivity({ eventType, detail })
  }

  async list() {
    const rows = await this.sql<SecretRow[]>`
      SELECT id, name, value_encrypted, created_at, updated_at
      FROM secrets
      ORDER BY name, id
    `
    return rows.map(mapSecret)
  }

  async get(id: string) {
    const [row] = await this.sql<SecretRow[]>`
      SELECT id, name, value_encrypted, created_at, updated_at
      FROM secrets
      WHERE id = ${id}
      LIMIT 1
    `
    return row ? mapSecret(row) : null
  }

  async findByName(name: string) {
    const normalized = name.trim()
    const [row] = await this.sql<SecretRow[]>`
      SELECT id, name, value_encrypted, created_at, updated_at
      FROM secrets
      WHERE name = ${normalized}
      LIMIT 1
    `
    return row ? mapSecret(row) : null
  }

  async create(input: { id?: string; name: string; value: string }) {
    const now = Date.now()
    const id = input.id?.trim() || crypto.randomUUID()
    const name = input.name.trim()
    const row = toSecretRow({
      id,
      name,
      value: input.value,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO secrets ${this.sql(row)}
    `
    await this.recordActivity("secret.created", { id, name })
    return await this.get(id)
  }

  async updateSecret(id: string, input: { name: string; value?: string }) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const name = input.name.trim()
    const row = toSecretRow({
      id,
      name,
      value: input.value ?? existing.value,
      updatedAt: Date.now(),
    })
    await this.sql`
      UPDATE secrets
      SET ${this.sql(
        persistedPayload.pick(row, "name", "value_encrypted", "updated_at")
      )}
      WHERE id = ${id}
    `
    await this.recordActivity("secret.updated", { id, name })
    return await this.get(id)
  }

  async remove(id: string) {
    const existing = await this.get(id)
    if (!existing) {
      return false
    }

    await this.sql`
      DELETE FROM secrets
      WHERE id = ${id}
    `
    await this.recordActivity("secret.deleted", { id, name: existing.name })
    return true
  }

  async resolveSecretEnv(bindings: SecretBinding[] | undefined) {
    if (!bindings?.length) {
      return {}
    }

    const env: Record<string, string> = {}
    for (const binding of bindings) {
      const secret = await this.get(binding.secretId)
      if (!secret) {
        throw new Error(`Secret not found: ${binding.secretId}`)
      }
      env[binding.env] = secret.value
    }

    return env
  }
}

export let secretRepository: SecretRepository

export function initializeSecretRepositories(sql: SQL) {
  secretRepository = new SecretRepository(sql)
}
