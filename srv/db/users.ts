import type { SQL } from "bun"

import { Model, persistedPayload, Repository } from "./common"

export type OperatorRole = "admin" | "operator"

export type Operator = {
  id: string
  username: string
  email: string | null
  orgId: string | null
  role: OperatorRole
  localAuthEnabled: boolean
  mustChangePassword: boolean
  oidcSubject: string | null
  createdAt: number
  updatedAt: number
  lastLoginAt: number | null
}

export type OperatorListItem = Omit<Operator, "updatedAt" | "oidcSubject">
export type OperatorAuthRecord = Operator & { passwordHash: string }

export type OperatorRow = {
  id: string
  username: string
  email: string | null
  org_id: string | null
  password_hash: string
  role: string
  local_auth_enabled: number
  must_change_password: number
  oidc_subject: string | null
  created_at: number
  updated_at: number
  last_login_at: number | null
}

export type OperatorListRow = {
  id: string
  username: string
  email: string | null
  org_id: string | null
  role: string
  local_auth_enabled: number
  must_change_password: number
  created_at: number
  last_login_at: number | null
}

export type SessionRow = {
  id: string
  user_id: string
  token_hash: string
  created_at: number
  expires_at: number
  last_seen_at: number
}

export class OperatorModel extends Model {
  username: string
  email: string | null
  org_id: string | null
  password_hash: string
  role: string
  local_auth_enabled: number
  must_change_password: number
  oidc_subject: string | null
  last_login_at: number | null

  constructor() {
    super("", "operator_users")
    this.username = ""
    this.email = null
    this.org_id = null
    this.password_hash = ""
    this.role = "operator"
    this.local_auth_enabled = 1
    this.must_change_password = 0
    this.oidc_subject = null
    this.last_login_at = null
  }
}

export class SessionModel extends Model {
  user_id: string
  token_hash: string
  expires_at: number
  last_seen_at: number

  constructor() {
    super("", "operator_sessions")
    this.user_id = ""
    this.token_hash = ""
    this.expires_at = 0
    this.last_seen_at = 0
  }
}

export function normalizeOperatorEmail(email: string | null | undefined) {
  const normalized = email?.trim().toLowerCase() || null
  return normalized || null
}

export function normalizeOperatorRole(
  role: string | null | undefined
): OperatorRole {
  return role === "admin" ? "admin" : "operator"
}

function mapOperator(row: OperatorRow): Operator {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    orgId: row.org_id,
    role: normalizeOperatorRole(row.role),
    localAuthEnabled: Boolean(row.local_auth_enabled),
    mustChangePassword: Boolean(row.must_change_password),
    oidcSubject: row.oidc_subject,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  }
}

function mapOperatorAuth(row: OperatorRow): OperatorAuthRecord {
  return {
    ...mapOperator(row),
    passwordHash: row.password_hash,
  }
}

function mapOperatorListItem(row: OperatorListRow): OperatorListItem {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    orgId: row.org_id,
    role: normalizeOperatorRole(row.role),
    localAuthEnabled: Boolean(row.local_auth_enabled),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }
}

function toOperatorRow(input: {
  id: string
  username: string
  email: string | null
  orgId: string | null
  passwordHash: string
  role: OperatorRole
  localAuthEnabled: boolean
  mustChangePassword: boolean
  oidcSubject: string | null
  createdAt?: number
  updatedAt: number
  lastLoginAt: number | null
}) {
  return persistedPayload.from({
    id: input.id,
    username: input.username,
    email: input.email,
    org_id: input.orgId,
    password_hash: input.passwordHash,
    role: input.role,
    local_auth_enabled: input.localAuthEnabled ? 1 : 0,
    must_change_password: input.mustChangePassword ? 1 : 0,
    oidc_subject: input.oidcSubject,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
    last_login_at: input.lastLoginAt,
  })
}

function toSessionRow(input: {
  id: string
  userId: string
  tokenHash: string
  createdAt: number
  expiresAt: number
  lastSeenAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    user_id: input.userId,
    token_hash: input.tokenHash,
    created_at: input.createdAt,
    expires_at: input.expiresAt,
    last_seen_at: input.lastSeenAt,
  })
}

export class OperatorRepository extends Repository<OperatorModel> {
  constructor(sql: SQL) {
    super(sql, new OperatorModel())
  }

  async get(id: string) {
    const [row] = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      WHERE id = ${id}
      LIMIT 1
    `
    return row ? mapOperator(row) : null
  }

  async getAuth(id: string) {
    const [row] = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      WHERE id = ${id}
      LIMIT 1
    `
    return row ? mapOperatorAuth(row) : null
  }

  async findByUsername(username: string) {
    const normalized = username.trim()
    const [row] = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      WHERE username = ${normalized}
      LIMIT 1
    `
    return row ? mapOperator(row) : null
  }

  async findAuthByUsername(username: string) {
    const normalized = username.trim()
    const [row] = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      WHERE username = ${normalized}
      LIMIT 1
    `
    return row ? mapOperatorAuth(row) : null
  }

  async findByEmail(email: string) {
    const normalized = normalizeOperatorEmail(email)
    if (!normalized) {
      return null
    }

    const [row] = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      WHERE email = ${normalized}
      LIMIT 1
    `
    return row ? mapOperator(row) : null
  }

  async findByOidcSubject(oidcSubject: string) {
    const subject = oidcSubject.trim()
    if (!subject) {
      return null
    }

    const [row] = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      WHERE oidc_subject = ${subject}
      LIMIT 1
    `
    return row ? mapOperator(row) : null
  }

  async list() {
    const rows = await this.sql<OperatorListRow[]>`
      SELECT id, username, email, org_id, role, local_auth_enabled, must_change_password, created_at, last_login_at
      FROM operator_users
      ORDER BY username
    `
    return rows.map(mapOperatorListItem)
  }

  async listWithAuth() {
    const rows = await this.sql<OperatorRow[]>`
      SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
      FROM operator_users
      ORDER BY username
    `
    return rows.map(mapOperatorAuth)
  }

  async create(input: {
    id: string
    username: string
    email?: string | null
    orgId?: string | null
    passwordHash: string
    role?: OperatorRole
    localAuthEnabled?: boolean
    mustChangePassword?: boolean
    oidcSubject?: string | null
    now: number
  }) {
    const row = toOperatorRow({
      id: input.id,
      username: input.username.trim(),
      email: normalizeOperatorEmail(input.email),
      orgId: input.orgId?.trim() || null,
      passwordHash: input.passwordHash,
      role: normalizeOperatorRole(input.role),
      localAuthEnabled: input.localAuthEnabled !== false,
      mustChangePassword: Boolean(input.mustChangePassword),
      oidcSubject: input.oidcSubject?.trim() || null,
      createdAt: input.now,
      updatedAt: input.now,
      lastLoginAt: null,
    })
    await this.sql`
      INSERT INTO operator_users ${this.sql(row)}
    `
    return await this.get(input.id)
  }

  async updatePassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
    now: number
  ) {
    const row = toOperatorRow({
      id,
      username: "",
      email: null,
      orgId: null,
      passwordHash,
      role: "operator",
      localAuthEnabled: true,
      mustChangePassword,
      oidcSubject: null,
      updatedAt: now,
      lastLoginAt: null,
    })
    await this.sql`
      UPDATE operator_users
      SET ${this.sql(
        persistedPayload.pick(
          row,
          "password_hash",
          "must_change_password",
          "updated_at"
        )
      )}
      WHERE id = ${id}
    `
    return await this.get(id)
  }

  async updateLastLogin(id: string, now: number) {
    await this.sql`
      UPDATE operator_users
      SET ${this.sql({ last_login_at: now, updated_at: now })}
      WHERE id = ${id}
    `
  }

  async updateOidcSubject(id: string, oidcSubject: string | null, now: number) {
    const row = toOperatorRow({
      id,
      username: "",
      email: null,
      orgId: null,
      passwordHash: "",
      role: "operator",
      localAuthEnabled: true,
      mustChangePassword: false,
      oidcSubject: oidcSubject?.trim() || null,
      updatedAt: now,
      lastLoginAt: null,
    })
    await this.sql`
      UPDATE operator_users
      SET ${this.sql(
        persistedPayload.pick(row, "oidc_subject", "updated_at")
      )}
      WHERE id = ${id}
    `
    return await this.get(id)
  }
}

export class SessionRepository extends Repository<SessionModel> {
  constructor(sql: SQL) {
    super(sql, new SessionModel())
  }

  async get(id: string) {
    const [row] = await this.sql<SessionRow[]>`
      SELECT id, user_id, token_hash, created_at, expires_at, last_seen_at
      FROM operator_sessions
      WHERE id = ${id}
      LIMIT 1
    `
    return row ?? null
  }

  async findByToken(tokenHash: string) {
    const [row] = await this.sql<SessionRow[]>`
      SELECT id, user_id, token_hash, created_at, expires_at, last_seen_at
      FROM operator_sessions
      WHERE token_hash = ${tokenHash}
      LIMIT 1
    `
    return row ?? null
  }

  async create(input: {
    id: string
    userId: string
    tokenHash: string
    now: number
    expiresAt: number
  }) {
    const row = toSessionRow({
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      createdAt: input.now,
      expiresAt: input.expiresAt,
      lastSeenAt: input.now,
    })
    await this.sql`
      INSERT INTO operator_sessions ${this.sql(row)}
    `
  }

  async remove(id: string) {
    await this.sql`
      DELETE FROM operator_sessions
      WHERE id = ${id}
    `
  }

  async deleteExpired(now: number) {
    await this.sql`
      DELETE FROM operator_sessions
      WHERE expires_at <= ${now}
    `
  }

  async deleteByUser(userId: string) {
    await this.sql`
      DELETE FROM operator_sessions
      WHERE user_id = ${userId}
    `
  }

  async touch(id: string, now: number, expiresAt: number) {
    await this.sql`
      UPDATE operator_sessions
      SET ${this.sql({ last_seen_at: now, expires_at: expiresAt })}
      WHERE id = ${id}
    `
  }
}

export let operatorRepository: OperatorRepository
export let sessionRepository: SessionRepository

export function initializeUserRepositories(sql: SQL) {
  operatorRepository = new OperatorRepository(sql)
  sessionRepository = new SessionRepository(sql)
}
