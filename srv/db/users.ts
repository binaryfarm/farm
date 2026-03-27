export type OperatorRow = {
  id: string
  username: string
  password_hash: string
  created_at: number
  updated_at: number
  last_login_at: number | null
}

export type OperatorListRow = {
  id: string
  username: string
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
