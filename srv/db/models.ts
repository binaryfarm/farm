import type { SQL } from "bun"

import { Model, persistedPayload, Repository } from "./common"

export class MLModel extends Model {
  id: string
  name: string
  model_str: string
  quant: string | null
  created_at: number
  updated_at: number

  constructor() {
    super("managed_models")
    this.id = ""
    this.name = ""
    this.model_str = ""
    this.quant = null
    this.created_at = 0
    this.updated_at = 0
  }

  readModelString() {
    return this.model_str.trim()
  }

  readQuant() {
    return normalizeText(this.quant)
  }

  readReference() {
    const modelString = this.readModelString()
    const quant = this.readQuant()
    return quant ? `${modelString}:${quant}` : modelString
  }
}

export type MLModelInput = {
  id?: string
  name: string
  modelString: string
  quant?: string | null
}

export type MLModelUpdateInput = Partial<MLModelInput>

function normalizeText(value?: string | null) {
  const normalized = value?.trim()
  return normalized ? normalized : null
}

function nextModelId(name: string) {
  return `model-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function toPersistedMLModel(input: {
  id: string
  name: string
  modelString: string
  quant: string | null
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    name: input.name,
    path: input.quant ? `${input.modelString}:${input.quant}` : input.modelString,
    model_str: input.modelString,
    quant: input.quant,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class MLModelRepository extends Repository<MLModel> {
  constructor(sql: SQL) {
    super(sql, new MLModel())
  }

  private hydrate(row: MLModel | null) {
    if (!row) {
      return null
    }

    return Object.assign(new MLModel(), row)
  }

  async list() {
    const rows = await this.sql<MLModel[]>`
      SELECT id, name, model_str, quant, created_at, updated_at
      FROM managed_models
      ORDER BY name, id
    `
    return rows
      .map((row) => this.hydrate(row))
      .filter((row): row is MLModel => Boolean(row))
  }

  async get(id: string) {
    const [row] = await this.sql<MLModel[]>`
      SELECT id, name, model_str, quant, created_at, updated_at
      FROM managed_models
      WHERE id = ${id}
      LIMIT 1
    `
    return this.hydrate(row ?? null)
  }

  async findByName(name: string) {
    const [row] = await this.sql<MLModel[]>`
      SELECT id, name, model_str, quant, created_at, updated_at
      FROM managed_models
      WHERE name = ${name}
      LIMIT 1
    `
    return this.hydrate(row ?? null)
  }

  async create(input: MLModelInput) {
    const now = Date.now()
    const name = input.name.trim()
    if (!name) {
      throw new Error("Model name is required")
    }
    const modelString = normalizeText(input.modelString)
    if (!modelString) {
      throw new Error("Model string is required")
    }
    const quant = normalizeText(input.quant)

    const existing = await this.findByName(name)
    if (existing) {
      const sameReference =
        existing.readModelString() === modelString &&
        existing.readQuant() === quant

      if (!sameReference) {
        throw new Error("Model name already exists")
      }

      return await this.updateModel(existing.id, {
        name,
        modelString,
        quant,
      })
    }

    const id = input.id?.trim() || nextModelId(name)
    const row = toPersistedMLModel({
      id,
      name,
      modelString,
      quant,
      createdAt: now,
      updatedAt: now,
    })

    await this.sql`
      INSERT INTO managed_models ${this.sql(row)}
    `

    return await this.get(id)
  }

  async updateModel(id: string, input: MLModelUpdateInput) {
    const existing = await this.get(id)
    if (!existing) {
      return null
    }

    const name = (input.name ?? existing.name).trim()
    if (!name) {
      throw new Error("Model name is required")
    }
    const modelString = normalizeText(input.modelString ?? existing.readModelString())
    if (!modelString) {
      throw new Error("Model string is required")
    }
    const quant =
      input.quant === undefined ? existing.readQuant() : normalizeText(input.quant)

    const row = toPersistedMLModel({
      id,
      name,
      modelString,
      quant,
      createdAt: existing.created_at,
      updatedAt: Date.now(),
    })

    await this.sql`
      UPDATE managed_models
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "name",
          "path",
          "model_str",
          "quant",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `

    return await this.get(id)
  }

  async remove(id: string) {
    const existing = await this.get(id)
    if (!existing) {
      return false
    }

    await this.sql`
      DELETE FROM managed_models
      WHERE id = ${id}
    `
    return true
  }

  async backfillLegacyRows() {
    let legacyRows: Array<{
      id: string
      path: string | null
      repo_id: string | null
      filename: string | null
      model_str: string | null
      quant: string | null
    }>

    try {
      legacyRows = await this.sql<
        Array<{ id: string; path: string | null; repo_id: string | null; filename: string | null; model_str: string | null; quant: string | null }>
      >`
        SELECT id, path, repo_id, filename, model_str, quant
        FROM managed_models
        WHERE (model_str IS NULL OR model_str = '')
           OR quant IS NULL
      `
    } catch {
      return
    }

    for (const row of legacyRows) {
      const modelString = normalizeText(row.model_str)
      if (modelString && row.quant !== undefined) {
        continue
      }

      let nextModelString = modelString
      let nextQuant = normalizeText(row.quant)

      if (!nextModelString) {
        const repoId = normalizeText(row.repo_id)
        if (repoId) {
          nextModelString = repoId
          nextQuant = normalizeText(row.filename)
        } else {
          const path = normalizeText(row.path)
          if (path) {
            const normalized = path
              .replace(/^hf:\/\//u, "")
              .replace(/^https:\/\/huggingface\.co\//u, "")
              .replace(/^\/+/u, "")
            const [base, maybeQuant] = normalized.split(":")
            nextModelString = normalizeText(base)
            nextQuant = normalizeText(maybeQuant)
          }
        }
      }

      if (!nextModelString) {
        continue
      }

      await this.sql`
        UPDATE managed_models
        SET model_str = ${nextModelString},
            path = ${nextQuant ? `${nextModelString}:${nextQuant}` : nextModelString},
            quant = ${nextQuant},
            updated_at = ${Date.now()}
        WHERE id = ${row.id}
      `
    }
  }
}

export let mlModelRepository: MLModelRepository

export function initializeModelRepositories(sql: SQL) {
  mlModelRepository = new MLModelRepository(sql)
  void mlModelRepository.backfillLegacyRows()
}
