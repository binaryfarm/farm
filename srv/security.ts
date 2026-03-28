import { randomUUID } from "node:crypto"
import {
  BOOTSTRAP_OPERATOR_ID,
  BOOTSTRAP_OPERATOR_USERNAME,
  deleteExpiredSessions,
  deleteSession,
  getOperatorAuthByUsername,
  getOperatorTeams,
  getOperatorById,
  getSessionById,
  getUserSilos,
  insertSession,
  listOperators,
  touchSession,
  updateOperatorLogin,
} from "./db/db"
import { generateToken, hashSecret, verifySecret } from "./crypto"

export { generateToken, hashSecret, verifySecret }
export { listOperators, BOOTSTRAP_OPERATOR_ID, BOOTSTRAP_OPERATOR_USERNAME }

export const SESSION_COOKIE_NAME = "bf_session"
export const CSRF_COOKIE_NAME = "bf_csrf"

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7

function parseSessionToken(token: string) {
  const [sessionId, sessionSecret] = token.split(".")
  if (!sessionId || !sessionSecret) {
    return null
  }

  return { sessionId, sessionSecret }
}

export function verifyOperatorCredentials(username: string, password: string) {
  const normalizedUsername = username.trim()
  const candidatePassword = password.trim()
  if (!normalizedUsername || !candidatePassword) {
    return null
  }

  const user = getOperatorAuthByUsername(normalizedUsername)
  if (!user || !user.localAuthEnabled || !verifySecret(candidatePassword, user.passwordHash)) {
    return null
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  }
}

export function issueSessionToken(userId: string) {
  deleteExpiredSessions(Date.now())

  const user = getOperatorById(userId)
  if (!user) {
    throw new Error("Operator not found")
  }
  const silos = getUserSilos(user.id)
  const teams = getOperatorTeams(user.id)

  const now = Date.now()
  const sessionId = randomUUID()
  const sessionSecret = generateToken(24)
  const token = `${sessionId}.${sessionSecret}`
  const expiresAt = now + SESSION_TTL_MS

  insertSession(sessionId, userId, hashSecret(sessionSecret), now, expiresAt)
  updateOperatorLogin(userId, now)

  return {
    token,
    session: {
      id: sessionId,
      expiresAt,
    },
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      orgId: user.orgId ?? null,
      teams,
      silos,
    },
  }
}

export function verifySessionToken(token: string | null | undefined) {
  if (!token) {
    return null
  }

  const parsed = parseSessionToken(token)
  if (!parsed) {
    return null
  }

  deleteExpiredSessions(Date.now())

  const session = getSessionById(parsed.sessionId)
  if (!session) {
    return null
  }

  if (session.expires_at <= Date.now()) {
    deleteSession(session.id)
    return null
  }

  if (!verifySecret(parsed.sessionSecret, session.token_hash)) {
    return null
  }

  const user = getOperatorById(session.user_id)
  if (!user) {
    deleteSession(session.id)
    return null
  }
  const silos = getUserSilos(user.id)
  const teams = getOperatorTeams(user.id)

  const nextExpiry = Date.now() + SESSION_TTL_MS
  touchSession(session.id, Date.now(), nextExpiry)

  return {
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      orgId: user.orgId ?? null,
      teams,
      silos,
    },
    session: {
      id: session.id,
      expiresAt: nextExpiry,
    },
  }
}

export function revokeSessionToken(token: string | null | undefined) {
  if (!token) {
    return false
  }

  const parsed = parseSessionToken(token)
  if (!parsed) {
    return false
  }

  deleteSession(parsed.sessionId)
  return true
}

export function readBearerToken(request: Request) {
  const header = request.headers.get("authorization")
  if (header) {
    const [scheme, token] = header.split(/\s+/u)
    if (scheme?.toLowerCase() === "bearer" && token) {
      return token
    }
  }

  const cookieHeader = request.headers.get("cookie") || ""
  const cookies = cookieHeader.split(/;\s*/u)
  for (const entry of cookies) {
    const [name, ...rest] = entry.split("=")
    if (name?.trim() !== SESSION_COOKIE_NAME) {
      continue
    }

    const token = rest.join("=").trim()
    if (token) {
      return decodeURIComponent(token)
    }
  }

  return null
}
