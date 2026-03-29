import { mkdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { SQL as BunSQL } from "bun"
import { Database } from "bun:sqlite"
import { initializeActivityLog, logActivity } from "./activity"
import { initializeAppRepositories } from "./apps"
import { initializeHostRepositories } from "./hosts"
import { initializeOrgRepositories } from "./orgs"
import type {
  ContainerRunPortBinding,
  ContainerRunVolumeBinding,
  SecretEnvBinding,
} from "../docker"
import { initializeModelRepositories } from "./models"
import { initializeRegistryRepositories } from "./registry"
import { initializeSecretRepositories } from "./secrets"
import {
  initializeStackRepositories,
  managedStackRepository,
  type ManagedStack,
} from "./stacks"
import { initializeSwarmRepositories } from "./swarm"
import { initializeSystemRepositories } from "./system"
import { initializeUserRepositories, operatorRepository } from "./users"
export type {
  Operator,
  OperatorAuthRecord,
  OperatorListItem,
} from "./users"
import {
  ensureControlPlaneKey,
  generateToken,
  hashSecret,
  initializeControlPlaneKey,
  toBase64Url,
} from "../crypto"

export type ManagedDesiredStatus = "running" | "stopped"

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

export type ManagedAppUpdateInput = Partial<ManagedAppInput>
export type ManagedStackUpdateInput = Partial<ManagedStackInput>

const dbPath =
  process.env.BINARY_FARM_DB_PATH ||
  join(process.cwd(), "data", "binary-farm.sqlite")
mkdirSync(dirname(dbPath), { recursive: true })

export const db = new Database(dbPath)
export const dbSql = new BunSQL({ adapter: "sqlite", filename: dbPath })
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
  "ALTER TABLE managed_models ADD COLUMN path TEXT",
  "ALTER TABLE managed_models ADD COLUMN repo_id TEXT",
  "ALTER TABLE managed_models ADD COLUMN filename TEXT",
  "ALTER TABLE managed_models ADD COLUMN model_str TEXT",
  "ALTER TABLE managed_models ADD COLUMN quant TEXT",
  "CREATE UNIQUE INDEX idx_operator_users_email_unique ON operator_users (email)",
  "CREATE INDEX idx_managed_apps_silo_id ON managed_apps (silo_id)",
  "CREATE INDEX idx_managed_stacks_silo_id ON managed_stacks (silo_id)",
  "CREATE INDEX idx_managed_models_source ON managed_models (source)",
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

const controlPlaneKeyStmt = db.query<{ value: string }, [string]>(`
  SELECT value
  FROM control_plane_state
  WHERE key = ?
  LIMIT 1
`)

const insertControlPlaneKeyStmt = db.query(`
  INSERT INTO control_plane_state (key, value, created_at, updated_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET
    value = excluded.value,
    updated_at = excluded.updated_at
`)

const existingControlPlaneKey = controlPlaneKeyStmt.get("control_plane_key")?.value
const bootstrappedControlPlaneKey =
  existingControlPlaneKey || toBase64Url(crypto.getRandomValues(new Uint8Array(32)))

if (!existingControlPlaneKey) {
  const now = Date.now()
  insertControlPlaneKeyStmt.run(
    "control_plane_key",
    bootstrappedControlPlaneKey,
    now,
    now
  )
}

initializeControlPlaneKey(bootstrappedControlPlaneKey)

initializeActivityLog(dbSql)
initializeOrgRepositories(dbSql)
initializeUserRepositories(dbSql)
initializeHostRepositories(dbSql)
initializeModelRepositories(dbSql)
initializeRegistryRepositories(dbSql)
initializeSecretRepositories(dbSql)
initializeAppRepositories(dbSql)
initializeStackRepositories(dbSql)
initializeSwarmRepositories(dbSql)
initializeSystemRepositories(dbSql)

export const BOOTSTRAP_OPERATOR_ID = "operator-admin"
export const BOOTSTRAP_OPERATOR_USERNAME = "admin"

async function ensureBootstrapOperator() {
  const existing = await operatorRepository.findByUsername(BOOTSTRAP_OPERATOR_USERNAME)
  if (existing) {
    return
  }

  const now = Date.now()
  const bootstrapPassword = generateToken(18)
  await operatorRepository.create({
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
await ensureBootstrapOperator()

export type StackDraftStatus =
  | "never_deployed"
  | "deployed"
  | "draft_differs"
  | "deploy_failed"

export async function computeStackDraftStatus(
  stack: ManagedStack
): Promise<StackDraftStatus> {
  if (stack.last_deploy_error) return "deploy_failed"
  if (!stack.last_deployed_at) return "never_deployed"
  const definition = await managedStackRepository.getDefinition(stack.id)
  if (!definition) return "never_deployed"
  const differs =
    stack.compose_yaml.trim() !== definition.readComposeYaml().trim() ||
    JSON.stringify(stack.readEnv()) !== JSON.stringify(definition.readEnv())
  return differs ? "draft_differs" : "deployed"
}

export { logActivity }
