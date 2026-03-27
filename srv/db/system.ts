export type ControlPlaneStateRow = {
  key: string
  value: string
  created_at: number
  updated_at: number
}

export type ActivityLogRow = {
  id: number
  host_id: string | null
  runner_id: string | null
  event_type: string
  detail_json: string | null
  created_at: number
}
