import type { SQL } from "bun"

import { Model, Repository } from "./common"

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
    await this.sql`
      INSERT INTO operator_users (
        id,
        username,
        email,
        org_id,
        password_hash,
        role,
        local_auth_enabled,
        must_change_password,
        oidc_subject,
        created_at,
        updated_at,
        last_login_at
      )
      VALUES (
        ${input.id},
        ${input.username.trim()},
        ${normalizeOperatorEmail(input.email)},
        ${input.orgId?.trim() || null},
        ${input.passwordHash},
        ${normalizeOperatorRole(input.role)},
        ${input.localAuthEnabled === false ? 0 : 1},
        ${input.mustChangePassword ? 1 : 0},
        ${input.oidcSubject?.trim() || null},
        ${input.now},
        ${input.now},
        NULL
      )
    `
    return await this.get(input.id)
  }

  async updatePassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
    now: number
  ) {
    await this.sql`
      UPDATE operator_users
      SET password_hash = ${passwordHash},
          must_change_password = ${mustChangePassword ? 1 : 0},
          updated_at = ${now}
      WHERE id = ${id}
    `
    return await this.get(id)
  }

  async updateLastLogin(id: string, now: number) {
    await this.sql`
      UPDATE operator_users
      SET last_login_at = ${now},
          updated_at = ${now}
      WHERE id = ${id}
    `
  }

  async updateOidcSubject(id: string, oidcSubject: string | null, now: number) {
    await this.sql`
      UPDATE operator_users
      SET oidc_subject = ${oidcSubject?.trim() || null},
          updated_at = ${now}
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
    await this.sql`
      INSERT INTO operator_sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at)
      VALUES (
        ${input.id},
        ${input.userId},
        ${input.tokenHash},
        ${input.now},
        ${input.expiresAt},
        ${input.now}
      )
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
      SET last_seen_at = ${now},
          expires_at = ${expiresAt}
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
