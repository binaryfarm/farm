export type ManagedAppRow = {
  id: string
  name: string
  host_id: string | null
  silo_id: string | null
  image: string
  command_json: string
  env_json: string
  secret_env_json: string
  ports_json: string
  volumes_json: string
  labels_json: string
  stack_id: string | null
  network: string | null
  restart: string | null
  desired_status: string
  last_deployed_at: number | null
  last_deploy_error: string | null
  last_deployed_by: string | null
  created_at: number
  updated_at: number
}
