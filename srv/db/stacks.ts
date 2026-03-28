export type ManagedStackRow = {
  id: string
  name: string
  host_id: string | null
  silo_id: string | null
  compose_yaml: string
  env_json: string
  secret_env_json: string
  desired_status: string
  last_deployed_at: number | null
  last_deploy_error: string | null
  last_deployed_by: string | null
  created_at: number
  updated_at: number
}

export type ManagedStackDefinitionRow = {
  stack_id: string
  deployed_compose_yaml: string | null
  deployed_env_json: string | null
  deployed_secret_env_json: string | null
  created_at: number
  updated_at: number
  deployed_at: number | null
}

export type ManagedStackHistoryRow = {
  id: number
  stack_id: string
  reason: string
  snapshot_json: string
  created_at: number
}
