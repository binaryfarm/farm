import { randomUUID } from "node:crypto"
import { teamRepository, siloRepository } from "./db/orgs"
import { normalizeOperatorRole, operatorRepository, sessionRepository } from "./db/users"
import { generateToken, hashSecret, verifySecret } from "./crypto"

export { generateToken, hashSecret, verifySecret }
export const listOperators = () => operatorRepository.list()
export const BOOTSTRAP_OPERATOR_ID = "operator-admin"
export const BOOTSTRAP_OPERATOR_USERNAME = "admin"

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

export async function verifyOperatorCredentials(username: string, password: string) {
  const normalizedUsername = username.trim()
  const candidatePassword = password.trim()
  if (!normalizedUsername || !candidatePassword) {
    return null
  }

  const user = await operatorRepository.findAuthByUsername(normalizedUsername)
  if (!user || !user.localAuthEnabled || !verifySecret(candidatePassword, user.passwordHash)) {
    return null
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: normalizeOperatorRole(user.role),
    mustChangePassword: user.mustChangePassword,
  }
}

export async function issueSessionToken(userId: string) {
  await sessionRepository.deleteExpired(Date.now())

  const user = await operatorRepository.get(userId)
  if (!user) {
    throw new Error("Operator not found")
  }
  const silos = await siloRepository.findByUser(user.id)
  const teams = await teamRepository.listOperatorTeams(user.id)

  const now = Date.now()
  const sessionId = randomUUID()
  const sessionSecret = generateToken(24)
  const token = `${sessionId}.${sessionSecret}`
  const expiresAt = now + SESSION_TTL_MS

  await sessionRepository.create({ id: sessionId, userId, tokenHash: hashSecret(sessionSecret), now, expiresAt })
  await operatorRepository.updateLastLogin(userId, now)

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
      role: normalizeOperatorRole(user.role),
      mustChangePassword: user.mustChangePassword,
      orgId: user.orgId ?? null,
      teams,
      silos,
    },
  }
}

export async function verifySessionToken(token: string | null | undefined) {
  if (!token) {
    return null
  }

  const parsed = parseSessionToken(token)
  if (!parsed) {
    return null
  }

  await sessionRepository.deleteExpired(Date.now())

  const session = await sessionRepository.get(parsed.sessionId)
  if (!session) {
    return null
  }

  if (session.expires_at <= Date.now()) {
    await sessionRepository.remove(session.id)
    return null
  }

  if (!verifySecret(parsed.sessionSecret, session.token_hash)) {
    return null
  }

  const user = await operatorRepository.get(session.user_id)
  if (!user) {
    await sessionRepository.remove(session.id)
    return null
  }
  const silos = await siloRepository.findByUser(user.id)
  const teams = await teamRepository.listOperatorTeams(user.id)

  const nextExpiry = Date.now() + SESSION_TTL_MS
  await sessionRepository.touch(session.id, Date.now(), nextExpiry)

  return {
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: normalizeOperatorRole(user.role),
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

export async function revokeSessionToken(token: string | null | undefined) {
  if (!token) {
    return false
  }

  const parsed = parseSessionToken(token)
  if (!parsed) {
    return false
  }

  await sessionRepository.remove(parsed.sessionId)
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
