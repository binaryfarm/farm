CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  ip TEXT NOT NULL,
  ssh_key_encrypted TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runners (
  id TEXT PRIMARY KEY,
  host_id TEXT NOT NULL UNIQUE,
  hostname TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL,
  enrolled_at INTEGER NOT NULL,
  connected_at INTEGER,
  last_seen_at INTEGER,
  telemetry_json TEXT,
  inventory_json TEXT
);
CREATE TABLE IF NOT EXISTS secrets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  value_encrypted TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS managed_apps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  host_id TEXT,
  image TEXT NOT NULL,
  command_json TEXT NOT NULL,
  env_json TEXT NOT NULL,
  secret_env_json TEXT NOT NULL,
  ports_json TEXT NOT NULL,
  volumes_json TEXT NOT NULL,
  labels_json TEXT NOT NULL DEFAULT '{}',
  stack_id TEXT,
  network TEXT,
  restart TEXT,
  desired_status TEXT NOT NULL DEFAULT 'running',
  last_deployed_at INTEGER,
  last_deploy_error TEXT,
  last_deployed_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS managed_stacks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  host_id TEXT,
  compose_yaml TEXT NOT NULL,
  env_json TEXT NOT NULL,
  secret_env_json TEXT NOT NULL,
  desired_status TEXT NOT NULL DEFAULT 'running',
  last_deployed_at INTEGER,
  last_deploy_error TEXT,
  last_deployed_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS managed_stack_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stack_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS managed_models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  provider TEXT,
  endpoint TEXT,
  host_id TEXT,
  app_id TEXT,
  stack_id TEXT,
  source TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id TEXT,
  runner_id TEXT,
  event_type TEXT NOT NULL,
  detail_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS control_plane_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS registry_repositories (
  name TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS registry_blobs (
  digest TEXT PRIMARY KEY,
  media_type TEXT,
  size INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  pull_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS registry_manifests (
  repository TEXT NOT NULL,
  digest TEXT NOT NULL,
  media_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  config_digest TEXT,
  pushed_by TEXT,
  source TEXT NOT NULL DEFAULT 'local',
  pull_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (repository, digest)
);

CREATE TABLE IF NOT EXISTS registry_manifest_blobs (
  repository TEXT NOT NULL,
  manifest_digest TEXT NOT NULL,
  blob_digest TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (repository, manifest_digest, blob_digest, kind)
);

CREATE TABLE IF NOT EXISTS registry_tags (
  repository TEXT NOT NULL,
  tag TEXT NOT NULL,
  manifest_digest TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (repository, tag)
);

CREATE TABLE IF NOT EXISTS swarms (
  id TEXT PRIMARY KEY,
  manager_host_id TEXT NOT NULL REFERENCES hosts(id),
  swarm_id TEXT,
  advertise_addr TEXT,
  worker_token TEXT,
  manager_token TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS operator_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'operator',
  local_auth_enabled INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  oidc_subject TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS operator_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

UPDATE runners
SET host_id = COALESCE(host_id, id)
WHERE host_id IS NULL
  OR host_id = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_runners_host_id_unique ON runners (host_id);
CREATE INDEX IF NOT EXISTS idx_activity_log_host_id_created_at ON activity_log (host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_log_runner_id_created_at ON activity_log (runner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_managed_apps_host_id ON managed_apps (host_id);
CREATE INDEX IF NOT EXISTS idx_managed_apps_desired_status ON managed_apps (desired_status);
CREATE INDEX IF NOT EXISTS idx_managed_stacks_host_id ON managed_stacks (host_id);
CREATE INDEX IF NOT EXISTS idx_managed_stacks_desired_status ON managed_stacks (desired_status);
CREATE INDEX IF NOT EXISTS idx_managed_models_host_id ON managed_models (host_id);
CREATE INDEX IF NOT EXISTS idx_managed_models_app_id ON managed_models (app_id);
CREATE INDEX IF NOT EXISTS idx_managed_models_stack_id ON managed_models (stack_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_operator_users_email_unique ON operator_users (email);
CREATE INDEX IF NOT EXISTS idx_registry_manifests_repository_updated_at ON registry_manifests (repository, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_registry_manifest_blobs_blob_digest ON registry_manifest_blobs (blob_digest);
CREATE INDEX IF NOT EXISTS idx_registry_tags_repository_updated_at ON registry_tags (repository, updated_at DESC);

CREATE TABLE IF NOT EXISTS orgs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS silos (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (org_id, slug)
);

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (org_id, slug)
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES operator_users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS team_silos (
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  silo_id TEXT NOT NULL REFERENCES silos(id) ON DELETE CASCADE,
  assigned_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (team_id, silo_id)
);

CREATE INDEX IF NOT EXISTS idx_silos_org_id ON silos (org_id);
CREATE INDEX IF NOT EXISTS idx_teams_org_id ON teams (org_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON team_members (user_id);
CREATE INDEX IF NOT EXISTS idx_team_silos_silo_id ON team_silos (silo_id);

CREATE TABLE IF NOT EXISTS stack_definitions (
  stack_id TEXT PRIMARY KEY REFERENCES managed_stacks(id) ON DELETE CASCADE,
  deployed_compose_yaml TEXT,
  deployed_env_json TEXT,
  deployed_secret_env_json TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  deployed_at INTEGER
);
