export type ManagedStackRow = {
  id: string
  name: string
  host_id: string | null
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

export type ManagedStackHistoryRow = {
  id: number
  stack_id: string
  reason: string
  snapshot_json: string
  created_at: number
}
