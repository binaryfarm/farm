import type { SQL } from "bun"

export function hydrateModel<TModel extends { __tablename__: string }>(
  model: TModel,
  row: TModel | null
): TModel | null {
  if (!row) {
    return null
  }

  return Object.assign(
    Object.create(Object.getPrototypeOf(model)),
    model,
    row
  ) as TModel
}

export function hydrateModels<TModel extends { __tablename__: string }>(
  model: TModel,
  rows: TModel[]
): TModel[] {
  return rows
    .map((row) => hydrateModel(model, row))
    .filter((row): row is TModel => Boolean(row))
}

export class Repository<TModel extends { __tablename__: string }> {
  protected readonly sql: SQL
  protected readonly model: TModel

  constructor(
    sql: SQL,
    model: TModel
  ) {
    this.sql = sql
    this.model = model
  }

  async findMany(
    where?: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>
  ): Promise<TModel[]> {
    const whereFragment = this.buildWhere(where)
    const [tableName] = this.splitTable(this.model)
    return hydrateModels(this.model, await this.sql<TModel[]>`
      SELECT *
      FROM ${this.sql(tableName)}
      ${whereFragment}
    `)
  }

  async findOne(
    where: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>
  ): Promise<TModel | null> {
    const whereFragment = this.buildWhere(where)
    const [tableName] = this.splitTable(this.model)
    const [row] = await this.sql<TModel[]>`
      SELECT *
      FROM ${this.sql(tableName)}
      ${whereFragment}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async insert(
    value: Omit<TModel, "__tablename__">
  ): Promise<TModel | null> {
    const [tableName, insertedValue] = this.splitTable(value)
    const [created] = await this.sql<TModel[]>`
      INSERT INTO ${this.sql(tableName)}
      ${this.sql(insertedValue)}
      RETURNING *
    `
    return hydrateModel(this.model, created ?? null)
  }

  async update(
    where: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>,
    value: Partial<Omit<TModel, "__tablename__">>
  ): Promise<TModel[]> {
    const [tableName, patch] = this.splitTable(value)
    if (Object.keys(patch).length === 0) {
      return []
    }

    const whereFragment = this.buildWhere(where)
    return hydrateModels(this.model, await this.sql<TModel[]>`
      UPDATE ${this.sql(tableName)}
      SET ${this.sql(patch)}
      ${whereFragment}
      RETURNING *
    `)
  }

  async delete(
    where: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>
  ): Promise<TModel[]> {
    const whereFragment = this.buildWhere(where)
    const [tableName] = this.splitTable(this.model)
    return hydrateModels(this.model, await this.sql<TModel[]>`
      DELETE FROM ${this.sql(tableName)}
      ${whereFragment}
      RETURNING *
    `)
  }

  async count(
    where?: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>
  ): Promise<number> {
    const whereFragment = this.buildWhere(where)
    const [tableName] = this.splitTable(this.model)
    const [row] = await this.sql<Array<{ count: number | string | bigint }>>`
      SELECT COUNT(*) AS count
      FROM ${this.sql(tableName)}
      ${whereFragment}
    `

    if (!row) {
      return 0
    }

    const count = row.count
    if (typeof count === "bigint") {
      return Number(count)
    }
    if (typeof count === "string") {
      return Number(count)
    }
    return count
  }

  async exists(
    where: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>
  ): Promise<boolean> {
    const row = await this.findOne(where)
    return Boolean(row)
  }

  private buildWhere(
    where?: Partial<Record<keyof TModel, TModel[keyof TModel] | null>>
  ) {
    const [, filteredWhere] = this.splitTable(where ?? {})
    const entries = Object.entries(filteredWhere) as Array<
      [keyof TModel, TModel[keyof TModel] | null]
    >

    if (entries.length === 0) {
      return this.sql``
    }

    let fragment = this.sql``
    let first = true

    for (const [key, value] of entries) {
      const column = this.sql(String(key))

      if (Array.isArray(value)) {
        const clause =
          value.length === 0
            ? first
              ? this.sql`WHERE 1 = 0`
              : this.sql` AND 1 = 0`
            : first
              ? this.sql`WHERE ${column} IN ${this.sql(value)}`
              : this.sql` AND ${column} IN ${this.sql(value)}`
        fragment = this.sql`${fragment}${clause}`
        first = false
        continue
      }

      const clause =
        value === null
          ? first
            ? this.sql`WHERE ${column} IS NULL`
            : this.sql` AND ${column} IS NULL`
          : first
            ? this.sql`WHERE ${column} = ${value}`
            : this.sql` AND ${column} = ${value}`

      fragment = this.sql`${fragment}${clause}`
      first = false
    }

    return fragment
  }

  private compact<TValue extends object>(value: TValue): TValue {
    return Object.fromEntries(
      Object.entries(value).filter(([, entry]) => entry !== undefined)
    ) as TValue
  }

  private splitTable<TValue extends object>(value: TValue): [string, TValue] {
    const compacted = this.compact(value)
    const tableName =
      "__tablename__" in compacted &&
      typeof compacted.__tablename__ === "string" &&
      compacted.__tablename__.trim()
        ? compacted.__tablename__.trim()
        : this.model.__tablename__

    const { __tablename__, ...row } = compacted as TValue & {
      __tablename__?: string
    }
    void __tablename__
    return [tableName, row as TValue]
  }
}
