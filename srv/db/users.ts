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
