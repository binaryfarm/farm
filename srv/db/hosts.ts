export type HostRow = {
  id: string
  name: string
  ip: string
  ssh_key_encrypted: string | null
  created_at: number
  updated_at: number
}

export type RunnerRow = {
  id: string
  host_id: string
  hostname: string
  platform: string
  version: string
  token_hash: string
  enrolled_at: number
  connected_at: number | null
  last_seen_at: number | null
  telemetry_json: string | null
  inventory_json: string | null
}
