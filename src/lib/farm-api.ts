import type {
  ActivityListResponse,
  RunnerListResponse,
  FarmDataset,
  HealthRecord,
  HostListResponse,
  SecretListResponse,
} from "@/lib/farm-types"

const SESSION_STORAGE_KEY = "binary-farm-operator-session"
const ACTIVE_SILO_KEY = "bf_active_silo"

export type OperatorSilo = {
  id: string
  name: string
  slug: string
}

export type OperatorSession = {
  username: string
  email?: string | null
  role?: "admin" | "operator" | null
  mustChangePassword?: boolean
  orgId?: string | null
  teams?: string[]
  silos?: OperatorSilo[]
  token?: string | null
}

export type AuthLoginResponse = {
  ok?: boolean
  session?: OperatorSession
  token?: string
  username?: string
  user?: {
    id?: string
    username?: string
    email?: string | null
    role?: "admin" | "operator" | null
    mustChangePassword?: boolean
    orgId?: string | null
    teams?: string[]
    silos?: OperatorSilo[]
  }
}

export type AuthOptionsResponse = {
  local: { enabled: boolean }
  oidc: {
    enabled: boolean
    issuer: string
    clientId: string
    clientSecretConfigured: boolean
    scopes: string
  }
  orgEmailDomain: string | null
}

let sessionCache: OperatorSession | null =
  typeof window === "undefined"
    ? null
    : readStoredSession(window.sessionStorage.getItem(SESSION_STORAGE_KEY))

export class FarmApiError extends Error {
  status: number
  payload: unknown

  constructor(message: string, status: number, payload: unknown) {
    super(message)
    this.name = "FarmApiError"
    this.status = status
    this.payload = payload
  }
}

export type FarmApiOptions = {
  baseUrl?: string
  token?: string | null
  fetchImpl?: typeof fetch
}

type RequestOptions = RequestInit & {
  params?: Record<string, string | number | boolean | undefined>
}

function resolveBaseUrl(baseUrl = "") {
  return baseUrl.replace(/\/+$/, "")
}

function readStoredSession(value: string | null) {
  if (!value) {
    return null
  }

  try {
    const parsed = JSON.parse(value) as Partial<OperatorSession>
    const username = parsed.username?.trim()
    const token = parsed.token?.trim() || null
    const silos =
      Array.isArray(parsed.silos) &&
      parsed.silos.every(
        (entry) =>
          entry &&
          typeof entry === "object" &&
          typeof entry.id === "string" &&
          typeof entry.name === "string" &&
          typeof entry.slug === "string"
      )
        ? parsed.silos
        : []
    if (!username) {
      return null
    }

    return {
      username,
      email: parsed.email?.trim() || null,
      role: parsed.role ?? null,
      mustChangePassword: Boolean(parsed.mustChangePassword),
      orgId: parsed.orgId ?? null,
      teams: Array.isArray(parsed.teams) ? parsed.teams : [],
      silos,
      token,
    }
  } catch {
    return null
  }
}

function writeStoredSession(session: OperatorSession | null) {
  if (typeof window === "undefined") {
    return
  }

  if (!session) {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY)
    return
  }

  window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
}

export function resolveOperatorSession() {
  return sessionCache
}

export function resolveOperatorToken() {
  return sessionCache?.token?.trim() || null
}

export function resolveOperatorUsername() {
  return sessionCache?.username?.trim() || null
}

export function setOperatorSession(session: OperatorSession | null) {
  const nextSession =
    session && session.username.trim()
      ? {
        username: session.username.trim(),
        email: session.email?.trim() || null,
        role: session.role ?? null,
        mustChangePassword: Boolean(session.mustChangePassword),
        orgId: session.orgId ?? null,
        teams: session.teams ?? [],
        silos: session.silos ?? [],
        token: session.token?.trim() || null,
      }
      : null

  sessionCache = nextSession
  writeStoredSession(nextSession)
}

export function getActiveSilo(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SILO_KEY)
  } catch {
    return null
  }
}

export function setActiveSilo(id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_SILO_KEY, id)
    } else {
      localStorage.removeItem(ACTIVE_SILO_KEY)
    }
  } catch {}
}

export function clearOperatorSession() {
  setOperatorSession(null)
}

function parseAuthSession(payload: AuthLoginResponse): OperatorSession {
  const username =
    payload.session?.username?.trim() ||
    payload.username?.trim() ||
    payload.user?.username?.trim() ||
    ""
  const token = payload.session?.token?.trim() || payload.token?.trim() || null

  if (!username) {
    throw new Error("Invalid authentication response")
  }

  return {
    username,
    email: payload.session?.email?.trim() || payload.user?.email?.trim() || null,
    role: payload.session?.role ?? payload.user?.role ?? null,
    mustChangePassword:
      payload.session?.mustChangePassword ?? payload.user?.mustChangePassword ?? false,
    orgId: payload.session?.orgId ?? payload.user?.orgId ?? null,
    teams: payload.session?.teams ?? payload.user?.teams ?? [],
    silos: payload.session?.silos ?? payload.user?.silos ?? [],
    token,
  }
}

export function resolveCsrfToken() {
  if (typeof document === "undefined") {
    return null
  }

  const cookies = document.cookie.split(/;\s*/u)
  for (const entry of cookies) {
    const [name, ...rest] = entry.split("=")
    if (name?.trim() !== "bf_csrf") {
      continue
    }

    const value = rest.join("=").trim()
    return value ? decodeURIComponent(value) : null
  }

  return null
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text()
  const payload = text ? JSON.parse(text) : null

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error?: unknown }).error ?? response.statusText)
        : response.statusText || "Request failed"
    throw new FarmApiError(message, response.status, payload)
  }

  return payload as T
}

function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, string | number | boolean | undefined>
) {
  const origin =
    typeof window === "undefined"
      ? "http://localhost:3000"
      : window.location.origin
  const url = new URL(path, baseUrl || origin)
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) {
        continue
      }
      url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

export async function loginOperator(
  username: string,
  password: string,
  options: FarmApiOptions = {}
) {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = resolveBaseUrl(options.baseUrl)
  const url = buildUrl(baseUrl, "/api/auth/login")
  const response = await fetchImpl(url, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      username,
      password,
    }),
  })

  const payload = (await parseResponse<AuthLoginResponse>(response))
  const session = parseAuthSession(payload)
  setOperatorSession(session)
  return session
}

export async function logoutOperator(options: FarmApiOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = resolveBaseUrl(options.baseUrl)
  const token = options.token ?? resolveOperatorToken()
  try {
    await fetchImpl(buildUrl(baseUrl, "/api/auth/logout"), {
      method: "POST",
      credentials: "same-origin",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(resolveCsrfToken()
          ? { "X-Binary-Farm-CSRF": resolveCsrfToken() as string }
          : {}),
      },
    })
  } catch {
    // Logout should not block local session cleanup.
  }

  clearOperatorSession()
}

export async function restoreOperatorSession(options: FarmApiOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = resolveBaseUrl(options.baseUrl)
  const response = await fetchImpl(buildUrl(baseUrl, "/api/auth/me"), {
    method: "GET",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
    },
  })

  const payload = await parseResponse<AuthLoginResponse>(response)
  const session = parseAuthSession(payload)
  setOperatorSession(session)
  return session
}

export async function fetchAuthOptions(options: FarmApiOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = resolveBaseUrl(options.baseUrl)
  const response = await fetchImpl(buildUrl(baseUrl, "/api/auth/options"), {
    method: "GET",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
    },
  })

  return await parseResponse<AuthOptionsResponse>(response)
}

export async function changeOperatorPassword(
  currentPassword: string,
  newPassword: string,
  options: FarmApiOptions = {}
) {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = resolveBaseUrl(options.baseUrl)
  const response = await fetchImpl(buildUrl(baseUrl, "/api/auth/password"), {
    method: "POST",
    credentials: "same-origin",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      ...(resolveOperatorToken()
        ? { Authorization: `Bearer ${resolveOperatorToken()}` }
        : {}),
      ...(resolveCsrfToken()
        ? { "X-Binary-Farm-CSRF": resolveCsrfToken() as string }
        : {}),
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  })

  const payload = await parseResponse<AuthLoginResponse>(response)
  const session = parseAuthSession(payload)
  setOperatorSession(session)
  return session
}

export function createFarmApi(options: FarmApiOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch
  const baseUrl = resolveBaseUrl(options.baseUrl)
  const token = options.token ?? resolveOperatorToken()

  async function request<T>(path: string, init: RequestOptions = {}) {
    const { params, ...requestInit } = init
    const headers = new Headers(requestInit.headers)
    if (token) {
      headers.set("Authorization", `Bearer ${token}`)
    }
    if (
      requestInit.method &&
      !["GET", "HEAD", "OPTIONS"].includes(requestInit.method.toUpperCase())
    ) {
      const csrfToken = resolveCsrfToken()
      if (csrfToken) {
        headers.set("X-Binary-Farm-CSRF", csrfToken)
      }
    }

    const url = buildUrl(baseUrl, path, params)
    const response = await fetchImpl(url, {
      ...requestInit,
      credentials: "same-origin",
      headers,
    })

    return await parseResponse<T>(response)
  }

  return {
    request,
    health: () => request<HealthRecord>("/api/health"),
    hosts: () => request<HostListResponse>("/api/hosts"),
    host: (id: string) => request<{ host: unknown }>(`/api/hosts/${id}`),
    secrets: () => request<SecretListResponse>("/api/secrets"),
    secret: (id: string) => request<{ secret: unknown }>(`/api/secrets/${id}`),
    runners: () => request<RunnerListResponse>("/api/runners"),
    activity: (limit = 100) =>
      request<ActivityListResponse>("/api/activity", {
        params: { limit },
      }),
  }
}

export async function loadFarmDataset(
  options: FarmApiOptions = {}
): Promise<FarmDataset> {
  const api = createFarmApi(options)
  const [
    health,
    hostsResponse,
    secretsResponse,
    runnersResponse,
    activityResponse,
  ] = await Promise.all([
    api.health(),
    api.hosts(),
    api.secrets(),
    api.runners(),
    api.activity(),
  ])

  return {
    health,
    hosts: hostsResponse.hosts,
    secrets: secretsResponse.secrets,
    runners: runnersResponse.runners,
    activity: activityResponse.activity,
  }
}
