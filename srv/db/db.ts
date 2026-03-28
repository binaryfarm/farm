import { mkdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto"
import { Database } from "bun:sqlite"
import type { ManagedAppRow } from "./apps"
import type {
  ContainerRunPortBinding,
  ContainerRunVolumeBinding,
  RuntimeInventory,
  SecretEnvBinding,
  TelemetrySnapshot,
} from "../docker"
import type { HostRow, RunnerRow } from "./hosts"
import type { ManagedModelRow } from "./models"
import type { SecretRow } from "./secrets"
import type {
  ManagedStackDefinitionRow,
  ManagedStackHistoryRow,
  ManagedStackRow,
} from "./stacks"
import type { ActivityLogRow, ControlPlaneStateRow } from "./system"
import type { OperatorListRow, OperatorRow, SessionRow } from "./users"
import {
  toBase64Url,
  generateToken,
  hashSecret,
  verifySecret,
} from "../crypto"

export type PersistedHost = {
  id: string
  name: string
  ip: string
  sshKey: string | null
  createdAt: number
  updatedAt: number
}

export type PersistedRunner = {
  id: string
  hostId: string
  hostname: string
  platform: string
  version: string
  connectedAt: number | null
  lastSeenAt: number | null
  telemetry: TelemetrySnapshot | null
  inventory: RuntimeInventory | null
  tokenHash: string
  enrolledAt: number
}

export type PersistedSecret = {
  id: string
  name: string
  value: string
  createdAt: number
  updatedAt: number
}

export type ManagedDesiredStatus = "running" | "stopped"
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

export type OrgRow = {
  id: string
  name: string
  slug: string
  created_at: number
  updated_at: number
}

export type SiloRow = {
  id: string
  org_id: string
  name: string
  slug: string
  created_at: number
  updated_at: number
}

export type TeamRow = {
  id: string
  org_id: string
  name: string
  slug: string
  created_at: number
  updated_at: number
}

export type ManagedApp = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  image: string
  command: string[]
  env: Record<string, string>
  secretEnv: SecretEnvBinding[]
  ports: ContainerRunPortBinding[]
  volumes: ContainerRunVolumeBinding[]
  labels: Record<string, string>
  stackId: string | null
  network: string | null
  restart: string | null
  desiredStatus: ManagedDesiredStatus
  lastDeployedAt: number | null
  lastDeployError: string | null
  lastDeployedBy: string | null
  createdAt: number
  updatedAt: number
}

export type ManagedStack = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  composeYaml: string
  env: Record<string, string>
  secretEnv: SecretEnvBinding[]
  desiredStatus: ManagedDesiredStatus
  lastDeployedAt: number | null
  lastDeployError: string | null
  lastDeployedBy: string | null
  createdAt: number
  updatedAt: number
}

export type ManagedStackHistoryRecord = {
  id: number
  stackId: string
  reason: string
  createdAt: number
  snapshot: ManagedStack
}

export type ManagedModel = {
  id: string
  name: string
  provider: string | null
  endpoint: string | null
  hostId: string | null
  appId: string | null
  stackId: string | null
  source: string | null
  createdAt: number
  updatedAt: number
}

export type ManagedAppSummary = {
  total: number
  running: number
  stopped: number
  hosted: number
  withSecrets: number
  withVolumes: number
  withNetwork: number
}

export type ManagedStackSummary = {
  total: number
  running: number
  stopped: number
  hosted: number
  withSecrets: number
  composeChars: number
}

export type ManagedAppInput = {
  id?: string
  name: string
  hostId?: string | null
  image: string
  command?: string[] | null
  env?: Record<string, string> | null
  secretEnv?: SecretEnvBinding[] | null
  ports?: ContainerRunPortBinding[] | null
  volumes?: ContainerRunVolumeBinding[] | null
  labels?: Record<string, string> | null
  stackId?: string | null
  network?: string | null
  restart?: string | null
  desiredStatus?: ManagedDesiredStatus
}

export type ManagedStackInput = {
  id?: string
  name: string
  hostId?: string | null
  composeYaml: string
  env?: Record<string, string> | null
  secretEnv?: SecretEnvBinding[] | null
  desiredStatus?: ManagedDesiredStatus
}

export type ManagedModelInput = {
  id?: string
  name: string
  provider?: string | null
  endpoint?: string | null
  hostId?: string | null
  appId?: string | null
  stackId?: string | null
  source?: string | null
}

export type ManagedAppUpdateInput = Partial<ManagedAppInput>
export type ManagedStackUpdateInput = Partial<ManagedStackInput>
export type ManagedModelUpdateInput = Partial<ManagedModelInput>

const dbPath =
  process.env.BINARY_FARM_DB_PATH ||
  join(process.cwd(), "data", "binary-farm.sqlite")
mkdirSync(dirname(dbPath), { recursive: true })

export const db = new Database(dbPath)
db.run("PRAGMA journal_mode = WAL")
db.exec(readFileSync(join(import.meta.dir, "..", "init.sql"), "utf8"))

const migrations = [
  "ALTER TABLE agents ADD COLUMN host_id TEXT",
  "ALTER TABLE activity_log ADD COLUMN host_id TEXT",
  "ALTER TABLE managed_apps ADD COLUMN host_id TEXT",
  "ALTER TABLE managed_apps ADD COLUMN labels_json TEXT NOT NULL DEFAULT '{}'",
  "ALTER TABLE managed_apps ADD COLUMN stack_id TEXT",
  "ALTER TABLE managed_apps ADD COLUMN last_deployed_at INTEGER",
  "ALTER TABLE managed_apps ADD COLUMN last_deploy_error TEXT",
  "ALTER TABLE managed_apps ADD COLUMN last_deployed_by TEXT",
  "ALTER TABLE managed_stacks ADD COLUMN host_id TEXT",
  "ALTER TABLE managed_stacks ADD COLUMN last_deployed_at INTEGER",
  "ALTER TABLE managed_stacks ADD COLUMN last_deploy_error TEXT",
  "ALTER TABLE managed_stacks ADD COLUMN last_deployed_by TEXT",
  "ALTER TABLE hosts DROP COLUMN agent_id",
  "ALTER TABLE agents RENAME TO runners",
  "ALTER TABLE activity_log RENAME COLUMN agent_id TO runner_id",
  "ALTER TABLE operator_users ADD COLUMN last_login_at INTEGER",
  "ALTER TABLE operator_users ADD COLUMN email TEXT",
  "ALTER TABLE operator_users ADD COLUMN role TEXT NOT NULL DEFAULT 'operator'",
  "ALTER TABLE operator_users ADD COLUMN local_auth_enabled INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE operator_users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE operator_users ADD COLUMN oidc_subject TEXT",
  "ALTER TABLE managed_apps ADD COLUMN silo_id TEXT REFERENCES silos(id)",
  "ALTER TABLE managed_stacks ADD COLUMN silo_id TEXT REFERENCES silos(id)",
  "ALTER TABLE operator_users ADD COLUMN org_id TEXT REFERENCES orgs(id)",
  "CREATE UNIQUE INDEX idx_operator_users_email_unique ON operator_users (email)",
  "CREATE INDEX idx_managed_apps_silo_id ON managed_apps (silo_id)",
  "CREATE INDEX idx_managed_stacks_silo_id ON managed_stacks (silo_id)",
  `INSERT INTO stack_definitions (
    stack_id,
    deployed_compose_yaml,
    deployed_env_json,
    deployed_secret_env_json,
    created_at,
    updated_at,
    deployed_at
  )
  SELECT
    id,
    CASE WHEN last_deployed_at IS NOT NULL THEN compose_yaml ELSE NULL END,
    CASE WHEN last_deployed_at IS NOT NULL THEN env_json ELSE NULL END,
    CASE WHEN last_deployed_at IS NOT NULL THEN secret_env_json ELSE NULL END,
    created_at,
    updated_at,
    last_deployed_at
  FROM managed_stacks
  WHERE NOT EXISTS (
    SELECT 1 FROM stack_definitions WHERE stack_definitions.stack_id = managed_stacks.id
  )`,
]

for (const sql of migrations) {
  try { db.run(sql) } catch { /* column already exists or not supported */ }
}

// ── Auth constants ────────────────────────────────────────────────────────────

export const BOOTSTRAP_OPERATOR_ID = "operator-admin"
export const BOOTSTRAP_OPERATOR_USERNAME = "admin"
const CONTROL_PLANE_KEY_BYTES = 32

// ── State prepared statements ─────────────────────────────────────────────────

const getStateStmt = db.query<Pick<ControlPlaneStateRow, "value">, [string]>(`
  SELECT value FROM control_plane_state WHERE key = ?
`)

const upsertStateStmt = db.query(`
  INSERT INTO control_plane_state (key, value, created_at, updated_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET
    value = excluded.value,
    updated_at = excluded.updated_at
`)

const deleteStateStmt = db.query(`
  DELETE FROM control_plane_state
  WHERE key = ?
`)

export function readState(key: string) {
  return getStateStmt.get(key)?.value ?? null
}

export function writeState(key: string, value: string) {
  const now = Date.now()
  upsertStateStmt.run(key, value, now, now)
}

export function deleteState(key: string) {
  deleteStateStmt.run(key)
}

// ── Encryption ────────────────────────────────────────────────────────────────

function ensureControlPlaneKey() {
  const existing = readState("control_plane_key")
  if (existing) {
    return existing
  }

  const generated = toBase64Url(randomBytes(CONTROL_PLANE_KEY_BYTES))
  writeState("control_plane_key", generated)
  return generated
}

function encryptionKey() {
  return createHash("sha256").update(ensureControlPlaneKey()).digest()
}

export function encryptValue(plaintext: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`
}

export function decryptValue(ciphertext: string) {
  const [ivPart, tagPart, bodyPart] = ciphertext.split(":")
  if (!ivPart || !tagPart || !bodyPart) {
    throw new Error("Invalid encrypted payload")
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivPart, "base64")
  )
  decipher.setAuthTag(Buffer.from(tagPart, "base64"))
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bodyPart, "base64")),
    decipher.final(),
  ])
  return decrypted.toString("utf8")
}

// ── Operator prepared statements ──────────────────────────────────────────────

const getOperatorByUsernameStmt = db.query<OperatorRow, [string]>(`
  SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
  FROM operator_users
  WHERE username = ?
`)

const getOperatorByIdStmt = db.query<OperatorRow, [string]>(`
  SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
  FROM operator_users
  WHERE id = ?
`)

const getOperatorByEmailStmt = db.query<OperatorRow, [string]>(`
  SELECT id, username, email, org_id, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at
  FROM operator_users
  WHERE email = ?
`)

const insertOperatorStmt = db.query(`
  INSERT INTO operator_users (id, username, email, password_hash, role, local_auth_enabled, must_change_password, oidc_subject, created_at, updated_at, last_login_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
`)

const updateOperatorLoginStmt = db.query(`
  UPDATE operator_users
  SET last_login_at = ?, updated_at = ?
  WHERE id = ?
`)

const updateOperatorPasswordStmt = db.query(`
  UPDATE operator_users
  SET password_hash = ?, must_change_password = ?, updated_at = ?
  WHERE id = ?
`)

const updateOperatorOidcSubjectStmt = db.query(`
  UPDATE operator_users
  SET oidc_subject = ?, updated_at = ?
  WHERE id = ?
`)

const listOperatorsStmt = db.query<OperatorListRow, []>(`
  SELECT id, username, email, role, local_auth_enabled, must_change_password, created_at, last_login_at
  FROM operator_users
  ORDER BY username
`)

const listOrgsStmt = db.query<OrgRow, []>(`
  SELECT id, name, slug, created_at, updated_at
  FROM orgs
  ORDER BY name, id
`)

const getOrgStmt = db.query<OrgRow, [string]>(`
  SELECT id, name, slug, created_at, updated_at
  FROM orgs
  WHERE id = ?
`)

const insertOrgStmt = db.query(`
  INSERT INTO orgs (id, name, slug, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?)
`)

const listSilosStmt = db.query<SiloRow, [string]>(`
  SELECT id, org_id, name, slug, created_at, updated_at
  FROM silos
  WHERE org_id = ?
  ORDER BY name, id
`)

const getSiloStmt = db.query<SiloRow, [string]>(`
  SELECT id, org_id, name, slug, created_at, updated_at
  FROM silos
  WHERE id = ?
`)

const insertSiloStmt = db.query(`
  INSERT INTO silos (id, org_id, name, slug, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`)

const deleteSiloStmt = db.query(`
  DELETE FROM silos
  WHERE id = ?
`)

const listTeamsStmt = db.query<TeamRow, [string]>(`
  SELECT id, org_id, name, slug, created_at, updated_at
  FROM teams
  WHERE org_id = ?
  ORDER BY name, id
`)

const getTeamStmt = db.query<TeamRow, [string]>(`
  SELECT id, org_id, name, slug, created_at, updated_at
  FROM teams
  WHERE id = ?
`)

const insertTeamStmt = db.query(`
  INSERT INTO teams (id, org_id, name, slug, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`)

const deleteTeamStmt = db.query(`
  DELETE FROM teams
  WHERE id = ?
`)

const insertTeamMemberStmt = db.query(`
  INSERT OR IGNORE INTO team_members (team_id, user_id, joined_at)
  VALUES (?, ?, ?)
`)

const deleteTeamMemberStmt = db.query(`
  DELETE FROM team_members
  WHERE team_id = ? AND user_id = ?
`)

const listTeamMembersStmt = db.query<{ user_id: string }, [string]>(`
  SELECT user_id
  FROM team_members
  WHERE team_id = ?
  ORDER BY user_id
`)

const insertTeamSiloStmt = db.query(`
  INSERT OR IGNORE INTO team_silos (team_id, silo_id, assigned_at)
  VALUES (?, ?, ?)
`)

const deleteTeamSiloStmt = db.query(`
  DELETE FROM team_silos
  WHERE team_id = ? AND silo_id = ?
`)

const listTeamSilosStmt = db.query<{ silo_id: string }, [string]>(`
  SELECT silo_id
  FROM team_silos
  WHERE team_id = ?
  ORDER BY silo_id
`)

const listUserSilosStmt = db.query<
  { id: string; name: string; slug: string },
  [string]
>(`
  SELECT DISTINCT silos.id, silos.name, silos.slug
  FROM team_members
  INNER JOIN team_silos ON team_silos.team_id = team_members.team_id
  INNER JOIN silos ON silos.id = team_silos.silo_id
  WHERE team_members.user_id = ?
  ORDER BY silos.name
`)

const getOperatorTeamsStmt = db.query<{ team_id: string }, [string]>(`
  SELECT team_id FROM team_members WHERE user_id = ?
`)

function normalizeOperatorEmail(email: string | null | undefined) {
  const normalized = email?.trim().toLowerCase() || null
  return normalized || null
}

function nextOrgId(name: string) {
  return `org-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function nextSiloId(name: string) {
  return `silo-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function nextTeamId(name: string) {
  return `team-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function normalizeOperatorRole(role: string | null | undefined): OperatorRole {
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

export function getOperatorByUsername(username: string) {
  const row = getOperatorByUsernameStmt.get(username)
  return row ? mapOperator(row) : null
}

export function getOperatorAuthByUsername(username: string) {
  const row = getOperatorByUsernameStmt.get(username)
  return row ? mapOperatorAuth(row) : null
}

export function getOperatorById(id: string) {
  const row = getOperatorByIdStmt.get(id)
  return row ? mapOperator(row) : null
}

export function getOperatorAuthById(id: string) {
  const row = getOperatorByIdStmt.get(id)
  return row ? mapOperatorAuth(row) : null
}

export function getOperatorByEmail(email: string) {
  const row = getOperatorByEmailStmt.get(normalizeOperatorEmail(email) || "")
  return row ? mapOperator(row) : null
}

export function insertOperator(input: {
  id: string
  username: string
  email?: string | null
  passwordHash: string
  role?: OperatorRole
  localAuthEnabled?: boolean
  mustChangePassword?: boolean
  oidcSubject?: string | null
  now: number
}) {
  insertOperatorStmt.run(
    input.id,
    input.username,
    normalizeOperatorEmail(input.email),
    input.passwordHash,
    normalizeOperatorRole(input.role),
    input.localAuthEnabled === false ? 0 : 1,
    input.mustChangePassword ? 1 : 0,
    input.oidcSubject?.trim() || null,
    input.now,
    input.now
  )
  return getOperatorById(input.id)
}

export function updateOperatorLogin(id: string, now: number) {
  updateOperatorLoginStmt.run(now, now, id)
}

export function updateOperatorPassword(
  id: string,
  passwordHash: string,
  mustChangePassword: boolean,
  now: number
) {
  updateOperatorPasswordStmt.run(passwordHash, mustChangePassword ? 1 : 0, now, id)
  return getOperatorById(id)
}

export function updateOperatorOidcSubject(
  id: string,
  oidcSubject: string | null,
  now: number
) {
  updateOperatorOidcSubjectStmt.run(oidcSubject?.trim() || null, now, id)
  return getOperatorById(id)
}

export function listOperators() {
  return listOperatorsStmt.all().map((row) => ({
    id: row.id,
    username: row.username,
    email: row.email,
    role: normalizeOperatorRole(row.role),
    localAuthEnabled: Boolean(row.local_auth_enabled),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }))
}

// ── Org and team prepared statements ──────────────────────────────────────────

export function listOrgs() {
  return listOrgsStmt.all()
}

export function getOrg(id: string) {
  return getOrgStmt.get(id) ?? null
}

export function createOrg(input: { name: string; slug: string }) {
  const now = Date.now()
  const name = input.name.trim()
  const slug = input.slug.trim()
  const id = nextOrgId(name)
  insertOrgStmt.run(id, name, slug, now, now)
  return getOrg(id) as OrgRow
}

export function listSilos(orgId: string) {
  return listSilosStmt.all(orgId)
}

export function getSilo(id: string) {
  return getSiloStmt.get(id) ?? null
}

export function createSilo(input: { orgId: string; name: string; slug: string }) {
  const now = Date.now()
  const name = input.name.trim()
  const slug = input.slug.trim()
  const id = nextSiloId(name)
  insertSiloStmt.run(id, input.orgId, name, slug, now, now)
  return getSilo(id) as SiloRow
}

export function deleteSilo(id: string) {
  deleteSiloStmt.run(id)
}

export function listTeams(orgId: string) {
  return listTeamsStmt.all(orgId)
}

export function getTeam(id: string) {
  return getTeamStmt.get(id) ?? null
}

export function createTeam(input: { orgId: string; name: string; slug: string }) {
  const now = Date.now()
  const name = input.name.trim()
  const slug = input.slug.trim()
  const id = nextTeamId(name)
  insertTeamStmt.run(id, input.orgId, name, slug, now, now)
  return getTeam(id) as TeamRow
}

export function deleteTeam(id: string) {
  deleteTeamStmt.run(id)
}

export function addTeamMember(teamId: string, userId: string) {
  insertTeamMemberStmt.run(teamId, userId, Date.now())
}

export function removeTeamMember(teamId: string, userId: string) {
  deleteTeamMemberStmt.run(teamId, userId)
}

export function listTeamMembers(teamId: string) {
  return listTeamMembersStmt.all(teamId).map((row) => row.user_id)
}

export function assignTeamToSilo(teamId: string, siloId: string) {
  insertTeamSiloStmt.run(teamId, siloId, Date.now())
}

export function removeTeamFromSilo(teamId: string, siloId: string) {
  deleteTeamSiloStmt.run(teamId, siloId)
}

export function listTeamSilos(teamId: string) {
  return listTeamSilosStmt.all(teamId).map((row) => row.silo_id)
}

export function getUserSilos(userId: string) {
  return listUserSilosStmt.all(userId)
}

export function getOperatorTeams(userId: string) {
  return getOperatorTeamsStmt.all(userId).map((row) => row.team_id)
}

// ── Session prepared statements ───────────────────────────────────────────────

const getSessionByIdStmt = db.query<SessionRow, [string]>(`
  SELECT id, user_id, token_hash, created_at, expires_at, last_seen_at
  FROM operator_sessions
  WHERE id = ?
`)

const insertSessionStmt = db.query(`
  INSERT INTO operator_sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at)
  VALUES (?, ?, ?, ?, ?, ?)
`)

const deleteSessionStmt = db.query(`
  DELETE FROM operator_sessions
  WHERE id = ?
`)

const deleteExpiredSessionsStmt = db.query(`
  DELETE FROM operator_sessions
  WHERE expires_at <= ?
`)

const deleteSessionsForUserStmt = db.query(`
  DELETE FROM operator_sessions
  WHERE user_id = ?
`)

const touchSessionStmt = db.query(`
  UPDATE operator_sessions
  SET last_seen_at = ?, expires_at = ?
  WHERE id = ?
`)

export function getSessionById(id: string) {
  return getSessionByIdStmt.get(id) ?? null
}

export function insertSession(
  id: string,
  userId: string,
  tokenHash: string,
  now: number,
  expiresAt: number
) {
  insertSessionStmt.run(id, userId, tokenHash, now, expiresAt, now)
}

export function deleteSession(id: string) {
  deleteSessionStmt.run(id)
}

export function deleteExpiredSessions(now: number) {
  deleteExpiredSessionsStmt.run(now)
}

export function deleteSessionsForUser(userId: string) {
  deleteSessionsForUserStmt.run(userId)
}

export function touchSession(id: string, now: number, expiresAt: number) {
  touchSessionStmt.run(now, expiresAt, id)
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

function ensureBootstrapOperator() {
  const existing = getOperatorByUsernameStmt.get(BOOTSTRAP_OPERATOR_USERNAME)
  if (existing) {
    return
  }

  const now = Date.now()
  const bootstrapPassword = generateToken(18)
  insertOperator({
    id: BOOTSTRAP_OPERATOR_ID,
    username: BOOTSTRAP_OPERATOR_USERNAME,
    passwordHash: hashSecret(bootstrapPassword),
    role: "admin",
    localAuthEnabled: true,
    mustChangePassword: false,
    now,
  })
  console.warn(
    `Binary Farm bootstrap operator credentials (shown once): ${BOOTSTRAP_OPERATOR_USERNAME} / ${bootstrapPassword}`
  )
}

ensureControlPlaneKey()
ensureBootstrapOperator()

// Re-export crypto helpers that callers may need
export { generateToken, hashSecret, verifySecret }


const listHostsStmt = db.query<HostRow, []>(`
  SELECT id, name, ip, ssh_key_encrypted, created_at, updated_at
  FROM hosts
  ORDER BY name, id
`)

const getHostStmt = db.query<HostRow, [string]>(`
  SELECT id, name, ip, ssh_key_encrypted, created_at, updated_at
  FROM hosts
  WHERE id = ?
`)

const insertHostStmt = db.query(`
  INSERT INTO hosts (id, name, ip, ssh_key_encrypted, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`)

const updateHostStmt = db.query(`
  UPDATE hosts
  SET name = ?, ip = ?, ssh_key_encrypted = ?, updated_at = ?
  WHERE id = ?
`)

const deleteHostStmt = db.query(`
  DELETE FROM hosts
  WHERE id = ?
`)

const listRunnersStmt = db.query<RunnerRow, []>(`
  SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
  FROM runners
  ORDER BY host_id, id
`)

const listSecretsStmt = db.query<SecretRow, []>(`
  SELECT id, name, value_encrypted, created_at, updated_at
  FROM secrets
  ORDER BY name, id
`)

const getSecretStmt = db.query<SecretRow, [string]>(`
  SELECT id, name, value_encrypted, created_at, updated_at
  FROM secrets
  WHERE id = ?
`)

const listManagedAppsStmt = db.query<ManagedAppRow, []>(`
  SELECT id, name, host_id, silo_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, stack_id, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
  FROM managed_apps
  ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
`)

const listManagedAppsBySilosStmt = db.query<ManagedAppRow, [string]>(`
  SELECT id, name, host_id, silo_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, stack_id, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
  FROM managed_apps
  WHERE silo_id IN (SELECT value FROM json_each(?))
  ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
`)

const getManagedAppStmt = db.query<ManagedAppRow, [string]>(`
  SELECT id, name, host_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, stack_id, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
  FROM managed_apps
  WHERE id = ?
`)

const insertManagedAppStmt = db.query(`
  INSERT INTO managed_apps (id, name, host_id, image, command_json, env_json, secret_env_json, ports_json, volumes_json, labels_json, stack_id, network, restart, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const updateManagedAppStmt = db.query(`
  UPDATE managed_apps
  SET name = ?, host_id = ?, image = ?, command_json = ?, env_json = ?, secret_env_json = ?, ports_json = ?, volumes_json = ?, labels_json = ?, stack_id = ?, network = ?, restart = ?, desired_status = ?, last_deployed_at = ?, last_deploy_error = ?, last_deployed_by = ?, updated_at = ?
  WHERE id = ?
`)

const deleteManagedAppStmt = db.query(`
  DELETE FROM managed_apps
  WHERE id = ?
`)

const listManagedStacksStmt = db.query<ManagedStackRow, []>(`
  SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
  FROM managed_stacks
  ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
`)

const listManagedStacksBySilosStmt = db.query<ManagedStackRow, [string]>(`
  SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
  FROM managed_stacks
  WHERE silo_id IN (SELECT value FROM json_each(?))
  ORDER BY CASE desired_status WHEN 'running' THEN 0 ELSE 1 END, name, id
`)

const getManagedStackStmt = db.query<ManagedStackRow, [string]>(`
  SELECT id, name, host_id, silo_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at
  FROM managed_stacks
  WHERE id = ?
`)

const insertManagedStackStmt = db.query(`
  INSERT INTO managed_stacks (id, name, host_id, compose_yaml, env_json, secret_env_json, desired_status, last_deployed_at, last_deploy_error, last_deployed_by, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const updateManagedStackStmt = db.query(`
  UPDATE managed_stacks
  SET name = ?, host_id = ?, compose_yaml = ?, env_json = ?, secret_env_json = ?, desired_status = ?, last_deployed_at = ?, last_deploy_error = ?, last_deployed_by = ?, updated_at = ?
  WHERE id = ?
`)

const deleteManagedStackStmt = db.query(`
  DELETE FROM managed_stacks
  WHERE id = ?
`)

const getManagedStackDefinitionStmt = db.query<
  ManagedStackDefinitionRow,
  [string]
>(`
  SELECT stack_id, deployed_compose_yaml, deployed_env_json, deployed_secret_env_json, created_at, updated_at, deployed_at
  FROM stack_definitions
  WHERE stack_id = ?
`)

const upsertManagedStackDefinitionStmt = db.query(`
  INSERT INTO stack_definitions (
    stack_id,
    deployed_compose_yaml,
    deployed_env_json,
    deployed_secret_env_json,
    created_at,
    updated_at,
    deployed_at
  )
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(stack_id) DO UPDATE SET
    deployed_compose_yaml = excluded.deployed_compose_yaml,
    deployed_env_json = excluded.deployed_env_json,
    deployed_secret_env_json = excluded.deployed_secret_env_json,
    updated_at = excluded.updated_at,
    deployed_at = excluded.deployed_at
`)

const listManagedModelsStmt = db.query<ManagedModelRow, []>(`
  SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
  FROM managed_models
  ORDER BY name, id
`)

const getManagedModelStmt = db.query<ManagedModelRow, [string]>(`
  SELECT id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at
  FROM managed_models
  WHERE id = ?
`)

const insertManagedModelStmt = db.query(`
  INSERT INTO managed_models (id, name, provider, endpoint, host_id, app_id, stack_id, source, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`)

const updateManagedModelStmt = db.query(`
  UPDATE managed_models
  SET name = ?, provider = ?, endpoint = ?, host_id = ?, app_id = ?, stack_id = ?, source = ?, updated_at = ?
  WHERE id = ?
`)

const deleteManagedModelStmt = db.query(`
  DELETE FROM managed_models
  WHERE id = ?
`)

const getControlPlaneStateStmt = db.query<
  Pick<ControlPlaneStateRow, "value">,
  [string]
>(`
  SELECT value
  FROM control_plane_state
  WHERE key = ?
`)

const upsertControlPlaneStateStmt = db.query(`
  INSERT INTO control_plane_state (key, value, created_at, updated_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET
    value = excluded.value,
    updated_at = excluded.updated_at
`)

const listManagedStackHistoryStmt = db.query<ManagedStackHistoryRow, [string]>(`
  SELECT id, stack_id, reason, snapshot_json, created_at
  FROM managed_stack_history
  WHERE stack_id = ?
    AND reason IN ('deployed', 'rollback')
  ORDER BY created_at DESC, id DESC
`)

const getManagedStackHistoryStmt = db.query<ManagedStackHistoryRow, [number, string]>(`
  SELECT id, stack_id, reason, snapshot_json, created_at
  FROM managed_stack_history
  WHERE id = ? AND stack_id = ?
    AND reason IN ('deployed', 'rollback')
`)

const insertManagedStackHistoryStmt = db.query(`
  INSERT INTO managed_stack_history (stack_id, reason, snapshot_json, created_at)
  VALUES (?, ?, ?, ?)
`)

const getRunnerByIdStmt = db.query<RunnerRow, [string]>(`
  SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
  FROM runners
  WHERE id = ?
`)

const getRunnerByHostStmt = db.query<RunnerRow, [string]>(`
  SELECT id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json
  FROM runners
  WHERE host_id = ?
`)

const insertSecretStmt = db.query(`
  INSERT INTO secrets (id, name, value_encrypted, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?)
`)

const updateSecretStmt = db.query(`
  UPDATE secrets
  SET name = ?, value_encrypted = ?, updated_at = ?
  WHERE id = ?
`)

const deleteSecretStmt = db.query(`
  DELETE FROM secrets
  WHERE id = ?
`)

const upsertRunnerEnrollmentStmt = db.query(`
  INSERT INTO runners (id, host_id, hostname, platform, version, token_hash, enrolled_at, connected_at, last_seen_at, telemetry_json, inventory_json)
  VALUES (?, ?, ?, '', '', ?, ?, NULL, NULL, NULL, NULL)
  ON CONFLICT(host_id) DO UPDATE SET
    id = excluded.id,
    hostname = excluded.hostname,
    token_hash = excluded.token_hash,
    enrolled_at = excluded.enrolled_at
`)

const updateRunnerHelloStmt = db.query(`
  UPDATE runners
  SET hostname = ?, platform = ?, version = ?, connected_at = ?, last_seen_at = ?
  WHERE host_id = ?
`)

const updateRunnerHeartbeatStmt = db.query(`
  UPDATE runners
  SET last_seen_at = ?
  WHERE host_id = ?
`)

const updateRunnerTelemetryStmt = db.query(`
  UPDATE runners
  SET last_seen_at = ?, telemetry_json = ?
  WHERE host_id = ?
`)

const updateRunnerInventoryStmt = db.query(`
  UPDATE runners
  SET last_seen_at = ?, inventory_json = ?
  WHERE host_id = ?
`)

const insertActivityStmt = db.query(`
  INSERT INTO activity_log (host_id, runner_id, event_type, detail_json, created_at)
  VALUES (?, ?, ?, ?, ?)
`)

const listActivityStmt = db.query<ActivityLogRow, [number]>(`
  SELECT id, host_id, runner_id, event_type, detail_json, created_at
  FROM activity_log
  ORDER BY created_at DESC, id DESC
  LIMIT ?
`)

function parseJson<T>(value: string | null): T | null
function parseJson<T>(value: string | null, fallback: T): T
function parseJson<T>(value: string | null, fallback?: T): T | null {
  if (!value) return fallback ?? null
  try { return JSON.parse(value) as T } catch { return fallback ?? null }
}

function parseManagedDesiredStatus(value: string): ManagedDesiredStatus {
  if (value === "running" || value === "stopped") {
    return value
  }

  throw new Error(`Invalid desired status: ${value}`)
}

function parseManagedStackHistory(row: ManagedStackHistoryRow): ManagedStackHistoryRecord {
  return {
    id: row.id,
    stackId: row.stack_id,
    reason: row.reason,
    createdAt: row.created_at,
    snapshot: parseJson<ManagedStack>(row.snapshot_json) ?? {
      id: row.stack_id,
      name: "",
      hostId: null,
      siloId: null,
      composeYaml: "",
      env: {},
      secretEnv: [],
      desiredStatus: "running",
      lastDeployedAt: null,
      lastDeployError: null,
      lastDeployedBy: null,
      createdAt: row.created_at,
      updatedAt: row.created_at,
    },
  }
}

function parseManagedStackDefinition(row: ManagedStackDefinitionRow) {
  return {
    composeYaml: row.deployed_compose_yaml ?? "",
    env: parseJson<Record<string, string>>(row.deployed_env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.deployed_secret_env_json, []),
    deployedAt: row.deployed_at,
  }
}

function parseManagedModel(row: ManagedModelRow): ManagedModel {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    endpoint: row.endpoint,
    hostId: normalizeHostId(row.host_id),
    appId: normalizeHostId(row.app_id),
    stackId: normalizeHostId(row.stack_id),
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function normalizeHostId(hostId?: string | null) {
  const value = hostId?.trim()
  return value ? value : null
}

const ALLOWED_MODEL_PROVIDERS = new Set([
  "llama.cpp",
  "ollama",
  "vllm",
  "litellm",
  "openai",
])

function normalizeManagedModelProvider(provider?: string | null) {
  const value = provider?.trim()
  if (!value) {
    return null
  }

  if (!ALLOWED_MODEL_PROVIDERS.has(value)) {
    throw new Error(
      `Invalid provider: ${value}. Expected one of ${Array.from(ALLOWED_MODEL_PROVIDERS).join(", ")}`
    )
  }

  return value
}

function normalizeManagedModelText(value?: string | null) {
  const text = value?.trim()
  return text ? text : null
}

function normalizeManagedModelEndpoint(endpoint?: string | null) {
  const text = endpoint?.trim()
  if (!text) {
    return null
  }

  const parsed = new URL(text)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Model endpoint must use http or https")
  }

  if (parsed.username || parsed.password) {
    throw new Error("Model endpoint cannot include credentials")
  }

  return parsed.toString()
}

function ensureHostExists(hostId: string | null) {
  if (hostId && !getHost(hostId)) {
    throw new Error(`Host not found: ${hostId}`)
  }
}

function ensureManagedStackExists(stackId: string | null) {
  if (stackId && !getManagedStack(stackId)) {
    throw new Error(`Stack not found: ${stackId}`)
  }
}

function ensureManagedAppExists(appId: string | null) {
  if (appId && !getManagedApp(appId)) {
    throw new Error(`App not found: ${appId}`)
  }
}

function nextManagedModelId(name: string) {
  return `model-${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "") || "item"
    }-${crypto.randomUUID().slice(0, 8)}`
}

function mapHost(row: HostRow): PersistedHost {
  return {
    id: row.id,
    name: row.name,
    ip: row.ip,
    sshKey: row.ssh_key_encrypted ? decryptValue(row.ssh_key_encrypted) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapRunner(row: RunnerRow): PersistedRunner {
  return {
    id: row.id,
    hostId: row.host_id,
    hostname: row.hostname,
    platform: row.platform,
    version: row.version,
    tokenHash: row.token_hash,
    enrolledAt: row.enrolled_at,
    connectedAt: row.connected_at,
    lastSeenAt: row.last_seen_at,
    telemetry: parseJson<TelemetrySnapshot>(row.telemetry_json),
    inventory: parseJson<RuntimeInventory>(row.inventory_json),
  }
}

function mapSecret(row: SecretRow): PersistedSecret {
  return {
    id: row.id,
    name: row.name,
    value: decryptValue(row.value_encrypted),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapManagedApp(row: ManagedAppRow): ManagedApp {
  return {
    id: row.id,
    name: row.name,
    hostId: normalizeHostId(row.host_id),
    siloId: row.silo_id ?? null,
    image: row.image,
    command: parseJson<string[]>(row.command_json, []),
    env: parseJson<Record<string, string>>(row.env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.secret_env_json, []),
    ports: parseJson<ContainerRunPortBinding[]>(row.ports_json, []),
    volumes: parseJson<ContainerRunVolumeBinding[]>(row.volumes_json, []),
    labels: parseJson<Record<string, string>>(row.labels_json, {}),
    stackId: normalizeHostId(row.stack_id),
    network: normalizeHostId(row.network),
    restart: normalizeHostId(row.restart),
    desiredStatus: parseManagedDesiredStatus(row.desired_status),
    lastDeployedAt: row.last_deployed_at,
    lastDeployError: row.last_deploy_error,
    lastDeployedBy: normalizeHostId(row.last_deployed_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapManagedStack(row: ManagedStackRow): ManagedStack {
  return {
    id: row.id,
    name: row.name,
    hostId: normalizeHostId(row.host_id),
    siloId: row.silo_id ?? null,
    composeYaml: row.compose_yaml,
    env: parseJson<Record<string, string>>(row.env_json, {}),
    secretEnv: parseJson<SecretEnvBinding[]>(row.secret_env_json, []),
    desiredStatus: parseManagedDesiredStatus(row.desired_status),
    lastDeployedAt: row.last_deployed_at,
    lastDeployError: row.last_deploy_error,
    lastDeployedBy: normalizeHostId(row.last_deployed_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listHosts() {
  return listHostsStmt.all().map(mapHost)
}

export function getHost(id: string) {
  const row = getHostStmt.get(id)
  return row ? mapHost(row) : null
}

export function createHost(input: {
  id?: string
  name: string
  ip: string
  sshKey?: string | null
}) {
  const now = Date.now()
  const id = input.id?.trim() || crypto.randomUUID()
  insertHostStmt.run(
    id,
    input.name.trim(),
    input.ip.trim(),
    input.sshKey ? encryptValue(input.sshKey) : null,
    now,
    now
  )
  insertActivityStmt.run(
    id,
    null,
    "host.created",
    JSON.stringify({ id, name: input.name.trim(), ip: input.ip.trim() }),
    now
  )
  return getHost(id)
}

export function ensureHost(input: {
  id: string
  name: string
  ip: string
  sshKey?: string | null
}) {
  return getHost(input.id) ?? createHost(input)
}

export function updateHost(
  id: string,
  input: {
    name: string
    ip: string
    sshKey?: string | null
  }
) {
  const existing = getHost(id)
  if (!existing) {
    return null
  }

  const sshKey = input.sshKey === undefined ? existing.sshKey : input.sshKey
  updateHostStmt.run(
    input.name.trim(),
    input.ip.trim(),
    sshKey ? encryptValue(sshKey) : null,
    Date.now(),
    id
  )
  insertActivityStmt.run(
    id,
    null,
    "host.updated",
    JSON.stringify({ id, name: input.name.trim(), ip: input.ip.trim() }),
    Date.now()
  )
  return getHost(id)
}

export function deleteHost(id: string) {
  const existing = getHost(id)
  if (!existing) {
    return false
  }

  deleteHostStmt.run(id)
  insertActivityStmt.run(
    id,
    null,
    "host.deleted",
    JSON.stringify({ id }),
    Date.now()
  )
  return true
}

export function listPersistedRunners() {
  return listRunnersStmt.all().map(mapRunner)
}

export function getPersistedRunner(id: string) {
  const row = getRunnerByIdStmt.get(id)
  return row ? mapRunner(row) : null
}

export function getPersistedRunnerByHost(hostId: string) {
  const row = getRunnerByHostStmt.get(hostId)
  return row ? mapRunner(row) : null
}

export function listSecrets() {
  return listSecretsStmt.all().map(mapSecret)
}

export function getSecret(id: string) {
  const row = getSecretStmt.get(id)
  return row ? mapSecret(row) : null
}

export function createSecret(input: {
  id?: string
  name: string
  value: string
}) {
  const now = Date.now()
  const id = input.id?.trim() || crypto.randomUUID()
  insertSecretStmt.run(
    id,
    input.name.trim(),
    encryptValue(input.value),
    now,
    now
  )
  insertActivityStmt.run(
    null,
    null,
    "secret.created",
    JSON.stringify({ id, name: input.name.trim() }),
    now
  )
  return getSecret(id)
}

export function updateSecret(
  id: string,
  input: { name: string; value?: string }
) {
  const existing = getSecret(id)
  if (!existing) {
    return null
  }

  updateSecretStmt.run(
    input.name.trim(),
    encryptValue(input.value ?? existing.value),
    Date.now(),
    id
  )
  insertActivityStmt.run(
    null,
    null,
    "secret.updated",
    JSON.stringify({ id, name: input.name.trim() }),
    Date.now()
  )
  return getSecret(id)
}

export function deleteSecret(id: string) {
  const existing = getSecret(id)
  if (!existing) {
    return false
  }

  deleteSecretStmt.run(id)
  insertActivityStmt.run(
    null,
    null,
    "secret.deleted",
    JSON.stringify({ id, name: existing.name }),
    Date.now()
  )
  return true
}

function normalizeStringRecordInput(
  input: Record<string, string> | null | undefined
) {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(input ?? {})) {
    const name = key.trim()
    if (!name) {
      continue
    }
    result[name] = value
  }
  return result
}

function normalizeBindingInput(input: SecretEnvBinding[] | null | undefined) {
  return (input ?? [])
    .map((binding) => ({
      secretId: binding.secretId.trim(),
      env: binding.env.trim(),
    }))
    .filter((binding) => binding.secretId && binding.env)
}

function normalizePortBindings(
  input: ContainerRunPortBinding[] | null | undefined
) {
  return (input ?? [])
    .map((binding) => ({
      host: binding.host?.trim() || undefined,
      container: binding.container.trim(),
      protocol: binding.protocol,
    }))
    .filter((binding) => binding.container)
}

function normalizeVolumeBindings(
  input: ContainerRunVolumeBinding[] | null | undefined
) {
  return (input ?? [])
    .map((binding) => ({
      source: binding.source.trim(),
      target: binding.target.trim(),
      mode: binding.mode,
    }))
    .filter((binding) => binding.source && binding.target)
}

function summarizeManagedApps(apps: ManagedApp[]): ManagedAppSummary {
  return {
    total: apps.length,
    running: apps.filter((app) => app.desiredStatus === "running").length,
    stopped: apps.filter((app) => app.desiredStatus === "stopped").length,
    hosted: apps.filter((app) => Boolean(app.hostId)).length,
    withSecrets: apps.filter((app) => app.secretEnv.length > 0).length,
    withVolumes: apps.filter((app) => app.volumes.length > 0).length,
    withNetwork: apps.filter((app) => Boolean(app.network)).length,
  }
}

function summarizeManagedStacks(stacks: ManagedStack[]): ManagedStackSummary {
  return {
    total: stacks.length,
    running: stacks.filter((stack) => stack.desiredStatus === "running").length,
    stopped: stacks.filter((stack) => stack.desiredStatus === "stopped").length,
    hosted: stacks.filter((stack) => Boolean(stack.hostId)).length,
    withSecrets: stacks.filter((stack) => stack.secretEnv.length > 0).length,
    composeChars: stacks.reduce(
      (sum, stack) => sum + stack.composeYaml.length,
      0
    ),
  }
}

function nextManagedAppId(name: string) {
  return `app-${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "") || "item"
    }-${crypto.randomUUID().slice(0, 8)}`
}

function nextManagedStackId(name: string) {
  return `stack-${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "") || "item"
    }-${crypto.randomUUID().slice(0, 8)}`
}

function normalizeSiloIdList(
  siloIds: Array<string | { id: string; name?: string; slug?: string }>
) {
  return siloIds
    .map((entry) => (typeof entry === "string" ? entry : entry.id))
    .map((entry) => entry.trim())
    .filter(Boolean)
}

export function listManagedApps() {
  return listManagedAppsStmt.all().map(mapManagedApp)
}

export function listManagedAppsBySilos(
  siloIds: Array<string | { id: string; name?: string; slug?: string }>
) {
  return listManagedAppsBySilosStmt
    .all(JSON.stringify(normalizeSiloIdList(siloIds)))
    .map(mapManagedApp)
}

export function getManagedApp(id: string) {
  const row = getManagedAppStmt.get(id)
  return row ? mapManagedApp(row) : null
}

export function createManagedApp(input: ManagedAppInput) {
  const now = Date.now()
  const id = input.id?.trim() || nextManagedAppId(input.name.trim())
  const name = input.name.trim()
  const hostId = normalizeHostId(input.hostId)
  const desiredStatus = input.desiredStatus ?? "running"
  const labels = normalizeStringRecordInput(input.labels)
  const stackId = normalizeHostId(input.stackId)

  ensureHostExists(hostId)
  ensureManagedStackExists(stackId)

  insertManagedAppStmt.run(
    id,
    name,
    hostId,
    input.image.trim(),
    JSON.stringify(
      (input.command ?? []).map((item) => item.trim()).filter(Boolean)
    ),
    JSON.stringify(normalizeStringRecordInput(input.env)),
    JSON.stringify(normalizeBindingInput(input.secretEnv)),
    JSON.stringify(normalizePortBindings(input.ports)),
    JSON.stringify(normalizeVolumeBindings(input.volumes)),
    JSON.stringify(labels),
    stackId,
    input.network?.trim() || null,
    input.restart?.trim() || null,
    desiredStatus,
    null,
    null,
    null,
    now,
    now
  )
  insertActivityStmt.run(
    hostId,
    null,
    "app.created",
    JSON.stringify({
      id,
      name,
      hostId,
      image: input.image.trim(),
      desiredStatus,
    }),
    now
  )
  return getManagedApp(id)
}

export function updateManagedApp(id: string, input: ManagedAppUpdateInput) {
  const existing = getManagedApp(id)
  if (!existing) {
    return null
  }

  const name = (input.name ?? existing.name).trim()
  const hostId = normalizeHostId(input.hostId ?? existing.hostId)
  const image = (input.image ?? existing.image).trim()
  const command = input.command ?? existing.command
  const env = input.env ?? existing.env
  const secretEnv = input.secretEnv ?? existing.secretEnv
  const ports = input.ports ?? existing.ports
  const volumes = input.volumes ?? existing.volumes
  const labels = input.labels ?? existing.labels
  const stackId =
    input.stackId === undefined
      ? existing.stackId
      : normalizeHostId(input.stackId)
  const network =
    input.network === undefined
      ? existing.network
      : input.network?.trim() || null
  const restart =
    input.restart === undefined
      ? existing.restart
      : input.restart?.trim() || null
  const desiredStatus = input.desiredStatus ?? existing.desiredStatus

  ensureHostExists(hostId)
  ensureManagedStackExists(stackId)

  updateManagedAppStmt.run(
    name,
    hostId,
    image,
    JSON.stringify(command.map((item) => item.trim()).filter(Boolean)),
    JSON.stringify(normalizeStringRecordInput(env)),
    JSON.stringify(normalizeBindingInput(secretEnv)),
    JSON.stringify(normalizePortBindings(ports)),
    JSON.stringify(normalizeVolumeBindings(volumes)),
    JSON.stringify(normalizeStringRecordInput(labels)),
    stackId,
    network,
    restart,
    desiredStatus,
    existing.lastDeployedAt,
    existing.lastDeployError,
    existing.lastDeployedBy,
    Date.now(),
    id
  )
  insertActivityStmt.run(
    hostId,
    null,
    "app.updated",
    JSON.stringify({ id, name, hostId, image, desiredStatus }),
    Date.now()
  )
  return getManagedApp(id)
}

export function deleteManagedApp(id: string) {
  const existing = getManagedApp(id)
  if (!existing) {
    return false
  }

  deleteManagedAppStmt.run(id)
  insertActivityStmt.run(
    existing.hostId,
    null,
    "app.deleted",
    JSON.stringify({ id, name: existing.name, hostId: existing.hostId }),
    Date.now()
  )
  return true
}

export function listManagedAppsSummary() {
  return summarizeManagedApps(listManagedApps())
}

export function listManagedStacks() {
  return listManagedStacksStmt.all().map(mapManagedStack)
}

export function listManagedStacksBySilos(
  siloIds: Array<string | { id: string; name?: string; slug?: string }>
) {
  return listManagedStacksBySilosStmt
    .all(JSON.stringify(normalizeSiloIdList(siloIds)))
    .map(mapManagedStack)
}

export function getManagedStack(id: string) {
  const row = getManagedStackStmt.get(id)
  return row ? mapManagedStack(row) : null
}

export function createManagedStack(input: ManagedStackInput) {
  const now = Date.now()
  const id = input.id?.trim() || nextManagedStackId(input.name.trim())
  const name = input.name.trim()
  const hostId = normalizeHostId(input.hostId)
  const desiredStatus = input.desiredStatus ?? "running"

  ensureHostExists(hostId)

  insertManagedStackStmt.run(
    id,
    name,
    hostId,
    input.composeYaml.trim(),
    JSON.stringify(normalizeStringRecordInput(input.env)),
    JSON.stringify(normalizeBindingInput(input.secretEnv)),
    desiredStatus,
    null,
    null,
    null,
    now,
    now
  )
  insertActivityStmt.run(
    hostId,
    null,
    "stack.created",
    JSON.stringify({ id, name, hostId, desiredStatus }),
    now
  )
  return getManagedStack(id)
}

export function updateManagedStack(id: string, input: ManagedStackUpdateInput) {
  const existing = getManagedStack(id)
  if (!existing) {
    return null
  }

  const name = (input.name ?? existing.name).trim()
  const hostId = normalizeHostId(input.hostId ?? existing.hostId)
  const composeYaml = (input.composeYaml ?? existing.composeYaml).trim()
  const env = input.env ?? existing.env
  const secretEnv = input.secretEnv ?? existing.secretEnv
  const desiredStatus = input.desiredStatus ?? existing.desiredStatus

  ensureHostExists(hostId)

  updateManagedStackStmt.run(
    name,
    hostId,
    composeYaml,
    JSON.stringify(normalizeStringRecordInput(env)),
    JSON.stringify(normalizeBindingInput(secretEnv)),
    desiredStatus,
    existing.lastDeployedAt,
    existing.lastDeployError,
    existing.lastDeployedBy,
    Date.now(),
    id
  )
  insertActivityStmt.run(
    hostId,
    null,
    "stack.updated",
    JSON.stringify({ id, name, hostId, desiredStatus }),
    Date.now()
  )
  return getManagedStack(id)
}

export function deleteManagedStack(id: string) {
  const existing = getManagedStack(id)
  if (!existing) {
    return false
  }

  deleteManagedStackStmt.run(id)
  insertActivityStmt.run(
    existing.hostId,
    null,
    "stack.deleted",
    JSON.stringify({ id, name: existing.name, hostId: existing.hostId }),
    Date.now()
  )
  return true
}

export function listManagedStacksSummary() {
  return summarizeManagedStacks(listManagedStacks())
}

export function listManagedModels() {
  return listManagedModelsStmt.all().map(parseManagedModel)
}

export function getManagedModel(id: string) {
  const row = getManagedModelStmt.get(id)
  return row ? parseManagedModel(row) : null
}

export function createManagedModel(input: ManagedModelInput) {
  const now = Date.now()
  const id = input.id?.trim() || nextManagedModelId(input.name.trim())
  const name = input.name.trim()
  const provider = normalizeManagedModelProvider(input.provider)
  const endpoint = normalizeManagedModelEndpoint(input.endpoint)
  const hostId = normalizeHostId(input.hostId)
  const appId = normalizeHostId(input.appId)
  const stackId = normalizeHostId(input.stackId)
  const source = normalizeManagedModelText(input.source)

  ensureHostExists(hostId)
  ensureManagedAppExists(appId)
  ensureManagedStackExists(stackId)

  insertManagedModelStmt.run(
    id,
    name,
    provider,
    endpoint,
    hostId,
    appId,
    stackId,
    source,
    now,
    now
  )
  insertActivityStmt.run(
    hostId,
    null,
    "model.created",
    JSON.stringify({ id, name, provider, endpoint, hostId, appId, stackId }),
    now
  )
  return getManagedModel(id)
}

export function updateManagedModel(id: string, input: ManagedModelUpdateInput) {
  const existing = getManagedModel(id)
  if (!existing) {
    return null
  }

  const name = (input.name ?? existing.name).trim()
  const provider =
    input.provider === undefined
      ? existing.provider
      : normalizeManagedModelProvider(input.provider)
  const endpoint =
    input.endpoint === undefined
      ? existing.endpoint
      : normalizeManagedModelEndpoint(input.endpoint)
  const hostId = normalizeHostId(input.hostId ?? existing.hostId)
  const appId = normalizeHostId(input.appId ?? existing.appId)
  const stackId = normalizeHostId(input.stackId ?? existing.stackId)
  const source =
    input.source === undefined
      ? existing.source
      : normalizeManagedModelText(input.source)

  ensureHostExists(hostId)
  ensureManagedAppExists(appId)
  ensureManagedStackExists(stackId)

  updateManagedModelStmt.run(
    name,
    provider,
    endpoint,
    hostId,
    appId,
    stackId,
    source,
    Date.now(),
    id
  )
  insertActivityStmt.run(
    hostId,
    null,
    "model.updated",
    JSON.stringify({ id, name, provider, endpoint, hostId, appId, stackId }),
    Date.now()
  )
  return getManagedModel(id)
}

export function deleteManagedModel(id: string) {
  const existing = getManagedModel(id)
  if (!existing) {
    return false
  }

  deleteManagedModelStmt.run(id)
  insertActivityStmt.run(
    existing.hostId,
    null,
    "model.deleted",
    JSON.stringify({ id, name: existing.name, hostId: existing.hostId }),
    Date.now()
  )
  return true
}

export function getControlPlaneState(key: string) {
  return getControlPlaneStateStmt.get(key)?.value ?? null
}

export function setControlPlaneState(key: string, value: string) {
  const now = Date.now()
  upsertControlPlaneStateStmt.run(key, value, now, now)
}

function pushManagedStackHistory(stack: ManagedStack, reason: string) {
  insertManagedStackHistoryStmt.run(
    stack.id,
    reason,
    JSON.stringify(stack),
    Date.now()
  )
}

function saveManagedStackDefinition(
  stack: ManagedStack,
  deployedAt: number | null
) {
  const now = Date.now()
  const existing = getManagedStackDefinitionStmt.get(stack.id)
  upsertManagedStackDefinitionStmt.run(
    stack.id,
    stack.composeYaml,
    JSON.stringify(stack.env),
    JSON.stringify(stack.secretEnv),
    existing?.created_at ?? now,
    now,
    deployedAt
  )
}

export function listManagedStackHistory(stackId: string) {
  return listManagedStackHistoryStmt.all(stackId).map(parseManagedStackHistory)
}

export function getManagedStackHistory(stackId: string, historyId: number) {
  const row = getManagedStackHistoryStmt.get(historyId, stackId)
  return row ? parseManagedStackHistory(row) : null
}

export function getManagedStackDefinition(stackId: string) {
  const row = getManagedStackDefinitionStmt.get(stackId)
  return row ? parseManagedStackDefinition(row) : null
}

export type StackDraftStatus =
  | "never_deployed"
  | "deployed"
  | "draft_differs"
  | "deploy_failed"

export function computeStackDraftStatus(stack: ManagedStack): StackDraftStatus {
  if (stack.lastDeployError) return "deploy_failed"
  if (!stack.lastDeployedAt) return "never_deployed"
  const definition = getManagedStackDefinition(stack.id)
  if (!definition) return "never_deployed"
  const differs =
    stack.composeYaml.trim() !== (definition.composeYaml ?? "").trim() ||
    JSON.stringify(stack.env) !== JSON.stringify(definition.env)
  return differs ? "draft_differs" : "deployed"
}

export function markManagedAppDeployment(
  id: string,
  input: {
    lastDeployedAt: number
    lastDeployError?: string | null
    lastDeployedBy?: string | null
  }
) {
  const existing = getManagedApp(id)
  if (!existing) {
    return null
  }

  updateManagedAppStmt.run(
    existing.name,
    existing.hostId,
    existing.image,
    JSON.stringify(existing.command),
    JSON.stringify(existing.env),
    JSON.stringify(existing.secretEnv),
    JSON.stringify(existing.ports),
    JSON.stringify(existing.volumes),
    JSON.stringify(existing.labels),
    existing.stackId,
    existing.network,
    existing.restart,
    existing.desiredStatus,
    input.lastDeployedAt,
    input.lastDeployError ?? null,
    input.lastDeployedBy ?? existing.lastDeployedBy,
    Date.now(),
    id
  )

  insertActivityStmt.run(
    existing.hostId,
    null,
    "app.deployed",
    JSON.stringify({
      id,
      name: existing.name,
      hostId: existing.hostId,
      deployedAt: input.lastDeployedAt,
      deployedBy: input.lastDeployedBy ?? null,
      error: input.lastDeployError ?? null,
    }),
    Date.now()
  )

  return getManagedApp(id)
}

export function markManagedStackDeployment(
  id: string,
  input: {
    deployedAt?: number | null
    lastDeployError?: string | null
    lastDeployedBy?: string | null
    historyReason?: "deployed" | "rollback" | null
  }
) {
  const existing = getManagedStack(id)
  if (!existing) {
    return null
  }

  const successfulDeployment =
    typeof input.deployedAt === "number" && !input.lastDeployError
  const persistedDeployedAt = successfulDeployment
    ? input.deployedAt ?? Date.now()
    : existing.lastDeployedAt ?? null

  updateManagedStackStmt.run(
    existing.name,
    existing.hostId,
    existing.composeYaml,
    JSON.stringify(existing.env),
    JSON.stringify(existing.secretEnv),
    existing.desiredStatus,
    persistedDeployedAt,
    input.lastDeployError ?? null,
    input.lastDeployedBy ?? existing.lastDeployedBy,
    Date.now(),
    id
  )

  const updated = getManagedStack(id)
  if (updated && successfulDeployment) {
    saveManagedStackDefinition(updated, persistedDeployedAt)
    pushManagedStackHistory(updated, input.historyReason ?? "deployed")
  }

  insertActivityStmt.run(
    existing.hostId,
    null,
    "stack.deployed",
    JSON.stringify({
      id,
      name: existing.name,
      hostId: existing.hostId,
      deployedAt: successfulDeployment ? persistedDeployedAt : null,
      deployedBy: input.lastDeployedBy ?? null,
      error: input.lastDeployError ?? null,
    }),
    Date.now()
  )

  return updated
}

export function rollbackManagedStack(
  id: string,
  historyId?: number,
  deployedBy?: string | null
) {
  const historyEntries = listManagedStackHistory(id)
  const history = historyId
    ? getManagedStackHistory(id, historyId)
    : historyEntries[1] ?? historyEntries[0]

  if (!history) {
    return null
  }

  const snapshot = history.snapshot
  const existing = getManagedStack(id)
  if (!existing) {
    return null
  }

  updateManagedStackStmt.run(
    snapshot.name,
    snapshot.hostId,
    snapshot.composeYaml,
    JSON.stringify(snapshot.env),
    JSON.stringify(snapshot.secretEnv),
    snapshot.desiredStatus,
    existing.lastDeployedAt,
    null,
    deployedBy ?? existing.lastDeployedBy,
    Date.now(),
    id
  )

  insertActivityStmt.run(
    snapshot.hostId,
    null,
    "stack.rollback",
    JSON.stringify({ id, historyId: history.id, deployedBy: deployedBy ?? null }),
    Date.now()
  )

  return getManagedStack(id)
}

export function resolveSecretEnv(
  bindings: Array<{ secretId: string; env: string }> | undefined
) {
  if (!bindings?.length) {
    return {}
  }

  const env: Record<string, string> = {}
  for (const binding of bindings) {
    const secret = getSecret(binding.secretId)
    if (!secret) {
      throw new Error(`Secret not found: ${binding.secretId}`)
    }
    env[binding.env] = secret.value
  }

  return env
}

export function enrollRunnerForHost(input: {
  id: string
  hostId: string
  hostname: string
  tokenHash: string
}) {
  const now = Date.now()
  upsertRunnerEnrollmentStmt.run(
    input.id,
    input.hostId,
    input.hostname,
    input.tokenHash,
    now
  )
  insertActivityStmt.run(
    input.hostId,
    input.id,
    "runner.enrolled",
    JSON.stringify({ hostname: input.hostname, hostId: input.hostId }),
    now
  )
}

export function recordHello(input: {
  id: string
  hostId: string
  hostname: string
  platform: string
  version: string
}) {
  const now = Date.now()
  updateRunnerHelloStmt.run(
    input.hostname,
    input.platform,
    input.version,
    now,
    now,
    input.hostId
  )
  insertActivityStmt.run(
    input.hostId,
    input.id,
    "runner.connected",
    JSON.stringify(input),
    now
  )
}

export function recordHeartbeat(hostId: string, runnerId: string) {
  updateRunnerHeartbeatStmt.run(Date.now(), hostId)
  insertActivityStmt.run(hostId, runnerId, "runner.heartbeat", null, Date.now())
}

export function recordTelemetry(
  hostId: string,
  runnerId: string,
  telemetry: TelemetrySnapshot
) {
  updateRunnerTelemetryStmt.run(Date.now(), JSON.stringify(telemetry), hostId)
  insertActivityStmt.run(hostId, runnerId, "runner.telemetry", null, Date.now())
}

export function recordInventory(
  hostId: string,
  runnerId: string,
  inventory: RuntimeInventory
) {
  updateRunnerInventoryStmt.run(Date.now(), JSON.stringify(inventory), hostId)
  insertActivityStmt.run(hostId, runnerId, "runner.inventory", null, Date.now())
}

export function recordDisconnect(hostId: string, runnerId: string) {
  const now = Date.now()
  updateRunnerHeartbeatStmt.run(now, hostId)
  insertActivityStmt.run(hostId, runnerId, "runner.disconnected", null, now)
}

export function recordCommandResult(
  hostId: string,
  runnerId: string,
  requestId: string,
  ok: boolean,
  output?: unknown,
  error?: string
) {
  insertActivityStmt.run(
    hostId,
    runnerId,
    "runner.command_result",
    JSON.stringify({
      requestId,
      ok,
      output: output ?? null,
      error: error ?? null,
    }),
    Date.now()
  )
}

export function listActivity(limit = 100) {
  return listActivityStmt.all(limit).map((row) => ({
    id: row.id,
    hostId: row.host_id,
    runnerId: row.runner_id,
    eventType: row.event_type,
    detail: parseJson<unknown>(row.detail_json),
    createdAt: row.created_at,
  }))
}

export function recordActivity(
  eventType: string,
  detail: unknown = null,
  hostId: string | null = null,
  runnerId: string | null = null
) {
  insertActivityStmt.run(
    hostId,
    runnerId,
    eventType,
    detail === null ? null : JSON.stringify(detail),
    Date.now()
  )
}
