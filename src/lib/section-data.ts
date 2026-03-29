import { useEffect, useState } from "react"
import { redirect } from "react-router-dom"

import type {
  ActivityRecord,
  RunnerRecord,
  HostRecord,
  HostRuntime,
  SecretRecord,
} from "@/lib/app-types"
import { clearOperatorSession, resolveCsrfToken, resolveOperatorToken } from "@/lib/farm-api"

type AnyRecord = Record<string, unknown>

type ResourceState<T> = {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => void
}

type HostResponse = { hosts: HostRecord[] }
type RunnerResponse = { runners: RunnerRecord[] }
type SecretResponse = { secrets: SecretRecord[] }
type HealthResponse = {
  ok: boolean
  hosts: number
  runnersOnline: number
  managedApps?: number
  managedStacks?: number
}
type CatalogResponse = { catalog: CatalogEntry[] }
type RunnerEnrollmentResponse = {
  ok: true
  enrollment: {
    hostId: string
    runnerId: string
    token: string
  }
}

export type ManagedAppRecord = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  image: string
  command: string[]
  env: Record<string, string>
  secretEnv: Array<{ secretId: string; env: string }>
  ports: Array<{ host?: string; container: string; protocol?: "tcp" | "udp" }>
  volumes: Array<{
    source: string
    target: string
    mode?: "ro" | "rw"
    type?: "volume" | "bind" | "nfs"
    driver?: string
    nfsServer?: string
    nfsExport?: string
  }>
  labels: Record<string, string>
  restart: string | null
  network: string | null
  desiredStatus: "running" | "stopped"
  stackId: string | null
  createdAt: number
  updatedAt: number
  lastDeployedAt: number | null
  lastDeployedBy?: string | null
  lastDeployError: string | null
  host: HostRecord | null
  runtime: HostRuntime | null
}

type ManagedStackRecord = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  composeYaml: string
  env: Record<string, string>
  secretEnv: Array<{ secretId: string; env: string }>
  desiredStatus: "running" | "stopped"
  createdAt: number
  updatedAt: number
  lastDeployedAt: number | null
  lastDeployedBy?: string | null
  lastDeployError: string | null
  draftStatus?: "never_deployed" | "deployed" | "draft_differs" | "deploy_failed"
  history?: StackHistoryRow[]
  host: HostRecord | null
  runtime: HostRuntime | null
}

type AppResponse = { apps: ManagedAppRecord[] }
type StackResponse = { stacks: ManagedStackRecord[] }
type ModelResponse = {
  models: ManagedModelRecord[]
  inferredModels: ManagedModelRecord[]
  summary: {
    total: number
    inferred: number
    hosts: number
  }
  generatedAt: number
}
type SettingsResponse = {
  settings: {
    environment: string
    managementPlaneUrl: string
    runnerSecretKeyConfigured: boolean
    clusterName: string
    orgEmailDomain: string | null
    oidc: {
      enabled: boolean
      issuer: string
      clientId: string
      clientSecretConfigured: boolean
      scopes: string
    }
    localHostId: string
  }
  generatedAt: number
}

type ManagedModelRecord = {
  id: string
  name: string
  provider: string | null
  endpoint: string | null
  hostId: string | null
  appId: string | null
  stackId: string | null
  source: string | null
  createdAt: number
  updatedAt: number
  host: HostRecord | null
}

export type HostRuntimeRow = {
  id: string
  name: string
  ip: string
  isLocal: boolean
  sshConfigured: boolean
  online: boolean
  runnerId: string | null
  runnerHostname: string | null
  platform: string
  version: string
  runtime: string
  cpuText: string
  memoryText: string
  diskText: string
  connectedText: string
  lastSeenText: string
  inventoryCount: number
  runningContainers: number
}

export type HostPageData = {
  hosts: HostRuntimeRow[]
  summary: {
    total: number
    online: number
    withRunner: number
    withInventory: number
    withSsh: number
  }
  generatedAt: number
}

export type RunnerRow = {
  id: string
  hostId: string
  hostName: string
  hostname: string
  platform: string
  version: string
  online: boolean
  connectedText: string
  lastSeenText: string
  telemetry: string
  inventory: number
}

export type LlamaAgentRow = {
  id: string
  name: string
  hostId: string
  hostName: string
  image: string
  endpoint: string | null
  status: "running" | "exited" | string
  modelHint: string
  managedAppId: string | null
  managedAppName: string | null
  selectedModel: string | null
  managed: boolean
}

export type AgentEndpointRow = {
  id: string
  name: string
  hostName: string
  provider: string
  url: string
  modelHint: string
  source: string
  status: "online" | "offline" | "planned"
}

export type AgentModelRow = {
  id: string
  name: string
  provider: string
  endpoint: string | null
  hostId: string | null
  hostName: string
  appId: string | null
  appName: string
  stackId: string | null
  stackName: string
  source: string
  origin: "managed" | "inferred"
  createdText: string
  updatedText: string
}

export type AgentsPageData = {
  agents: LlamaAgentRow[]
  managedApps: ManagedAppRecord[]
  models: ModelResponse
  generatedAt: number
}

export type AppRow = {
  id: string
  name: string
  managed: boolean
  managedByStack: boolean
  hostId: string | null
  siloId: string | null
  hostName: string
  desiredStatus: "running" | "stopped"
  image: string
  network: string | null
  restart: string | null
  stackName: string
  stackId: string | null
  secrets: number
  ports: string
  volumes: string
  runtimeStatus: string
  deploymentState: string
  lastDeployedText: string
  lastDeployedBy: string | null
  lastDeployError: string | null
  commandPreview: string
  labels: Record<string, string>
  runtimeContainerIds: string[]
  runtimeContainerNames: string[]
  updatedText: string
}

export type HostOption = {
  id: string
  name: string
}

export type CatalogEntry = {
  name: string | null
  description: string | null
  image: string | null
  version: string | null
  stack: string | boolean | null
  tags: string[],
  file: string | null
}

export type CatalogPageData = {
  entries: CatalogEntry[]
  generatedAt: number
}

export type AppsPageData = {
  apps: AppRow[]
  hostOptions: HostOption[]
  secrets: SecretRow[]
  summary: {
    total: number
    running: number
    stopped: number
    stacks: number
    hosts: number
  }
  generatedAt: number
}

export type RegistryImageRow = {
  id: string
  repository: string
  tag: string
  digest: string
  mediaType: string
  size: number
  pushedAt: number
  pushedBy: string | null
  source: string
  pullCount: number
}

export type RegistryImageDetails = {
  repository: string
  reference: string
  digest: string
  mediaType: string
  size: number
  storageKey: string
  configDigest: string | null
  pushedBy: string | null
  source: string
  pullCount: number
  createdAt: number
  updatedAt: number
  tags: string[]
  domain: string
}

export type RegistryPageData = {
  images: RegistryImageRow[]
  page: number
  pageSize: number
  total: number
}

export type SwarmRow = {
  id: string
  managerHostId: string
  swarmId: string | null
  advertiseAddr: string | null
  workerToken: string | null
  managerToken: string | null
  createdAt: number
  updatedAt: number
}

export type SwarmPageData = {
  swarms: SwarmRow[]
}

export type ImageRow = {
  id: string
  reference: string
  hostCount: number
  hostIds: string[]
  hostNames: string[]
  containers: number
  size: string
  created: string
  dangling: boolean
}

export type ImagesPageData = {
  images: ImageRow[]
  hostOptions: HostOption[]
  summary: {
    total: number
    dangling: number
    hosts: number
    containers: number
  }
  generatedAt: number
}

export type SecretRow = {
  id: string
  name: string
  scope: "cluster" | "app" | "stack" | "mixed"
  targets: string[]
  createdText: string
  updatedText: string
  ageText: string
}

export type SecretsPageData = {
  secrets: SecretRow[]
  summary: {
    total: number
    recentlyUpdated: number
    cluster: number
    app: number
    stack: number
    mixed: number
  }
  generatedAt: number
}

export type VolumeRow = {
  id: string
  hostId: string
  name: string
  host: string
  driver: string
  scope: string
  attachedContainers: number
  attachedNames: string[]
  mountHint: string
  created: string
  kind: "local" | "nfs" | "bind" | "unknown"
}

export type VolumesPageData = {
  volumes: VolumeRow[]
  hostOptions: HostOption[]
  summary: {
    total: number
    attached: number
    unused: number
    nfs: number
    hosts: number
  }
  generatedAt: number
}

export type NetworkRow = {
  id: string
  host: string
  name: string
  driver: string
  scope: string
  containers: number
  notes: string
}

export type NetworkPageData = {
  networks: NetworkRow[]
  summary: {
    total: number
    hosts: number
    custom: number
    attached: number
  }
  generatedAt: number
}

export type StackRow = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  hostName: string
  desiredStatus: "running" | "stopped"
  serviceCount: number
  secretCount: number
  runtimeStatus: string
  deploymentState: string
  draftStatus: "never_deployed" | "deployed" | "draft_differs" | "deploy_failed"
  lastDeployedText: string
  lastDeployedBy: string | null
  lastDeployError: string | null
  updatedText: string
  composeYaml: string
  composePreview: string
  apps: Array<{ id: string; name: string; image: string }>
  containers: { id: string; name: string; image: string; status: string }[]
  history: StackHistoryRow[]
}

export type StackHistoryRow = {
  id: number
  stackId: string
  reason: string
  createdAt: number
}

export type DashboardPageData = {
  metrics: Array<{ label: string; value: string; hint: string }>
  hostResources: Array<{
    id: string
    name: string
    cpu: number
    memory: number
    disk: number
    online: boolean
  }>
  topApps: Array<{
    id: string
    name: string
    hostName: string
    replicas: number
    state: string
    score: number
    detail: string
  }>
  activity: Array<{ id: number; summary: string; age: string }>
  generatedAt: number
}

export type StacksPageData = {
  stacks: StackRow[]
  hostOptions: HostOption[]
  summary: {
    total: number
    running: number
    stopped: number
    services: number
    hosts: number
  }
  generatedAt: number
}

export type SettingsPageData = {
  items: Array<{ label: string; value: string; hint: string }>
  auth: SettingsResponse["settings"]
  generatedAt: number
}

export type ManagementPageData = {
  operators: Array<{
    id: string
    username: string
    email: string | null
    role: "admin" | "operator"
    localAuthEnabled: boolean
    mustChangePassword: boolean
    createdAt: number
    lastLoginAt: number | null
  }>
  activity: ActivityRecord[]
  orgs?: OrgRecord[]
  teams?: TeamRecord[]
  silos?: SiloRecord[]
  generatedAt: number
}

export type OrgRecord = {
  id: string
  name: string
  slug: string
  createdAt: number
}

export type SiloRecord = {
  id: string
  orgId: string
  name: string
  slug: string
  createdAt: number
}

export type TeamRecord = {
  id: string
  orgId: string
  name: string
  slug: string
  members: Array<{ userId: string }>
  silos: Array<{ siloId: string }>
  createdAt: number
}

function isManagementLabels(labels: Record<string, string>) {
  return (
    labels["binary-farm.system"] === "true" ||
    labels["binary-farm.plane"] === "management" ||
    labels["binary-farm.guardrails.hide-from-cluster"] === "true"
  )
}

function isManagementName(value: string | null | undefined) {
  const text = value?.trim().toLowerCase() || ""
  return text.includes("binary-farm") || text.includes("control-plane")
}

const relativeFormatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
})

function getAuthToken() {
  return resolveOperatorToken()?.trim() || null
}

function authHeaders(method = "GET", extra?: HeadersInit) {
  const token = getAuthToken()
  const csrfToken = resolveCsrfToken()
  return {
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) && csrfToken
      ? { "x-binary-farm-csrf": csrfToken }
      : {}),
    accept: "application/json",
    "content-type": "application/json",
    ...extra,
  }
}

function isRecord(value: unknown): value is AnyRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function textOrNull(value: unknown) {
  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed || null
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value)
  }

  return null
}

function numberOrNull(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value
  }

  if (typeof value === "string") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

function readString(record: AnyRecord, keys: string[]) {
  for (const key of keys) {
    const value = textOrNull(record[key])
    if (value) {
      return value
    }
  }

  return null
}

function readNumber(record: AnyRecord, keys: string[]) {
  for (const key of keys) {
    const value = numberOrNull(record[key])
    if (value !== null) {
      return value
    }
  }

  return null
}

function readArray(record: AnyRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (Array.isArray(value)) {
      return value
    }
  }

  return []
}

function formatBytes(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "n/a"
  }

  const units = ["B", "KB", "MB", "GB", "TB"]
  let current = value
  let unit = 0

  while (current >= 1024 && unit < units.length - 1) {
    current /= 1024
    unit += 1
  }

  const precision = current >= 100 ? 0 : current >= 10 ? 1 : 2
  return `${current.toFixed(precision)} ${units[unit]}`
}

function formatPercent(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "n/a"
  }

  return `${Math.round(value)}%`
}

function formatRelativeTime(
  timestamp: number | null | undefined,
  now = Date.now()
) {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) {
    return "n/a"
  }

  const diff = now - timestamp
  const minutes = Math.round(diff / 60_000)

  if (Math.abs(minutes) < 1) {
    return "just now"
  }
  if (Math.abs(minutes) < 60) {
    return relativeFormatter.format(-minutes, "minute")
  }

  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) {
    return relativeFormatter.format(-hours, "hour")
  }

  const days = Math.round(hours / 24)
  return relativeFormatter.format(-days, "day")
}

function formatDateTime(timestamp: number | null | undefined) {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) {
    return "n/a"
  }

  return dateFormatter.format(timestamp)
}

function parseLabels(raw: unknown) {
  if (!raw) {
    return {}
  }

  if (isRecord(raw)) {
    return Object.fromEntries(
      Object.entries(raw).flatMap(([key, value]) => {
        const text = textOrNull(value)
        return text ? [[key, text]] : []
      })
    )
  }

  const text = textOrNull(raw)
  if (!text) {
    return {}
  }

  const labels: Record<string, string> = {}
  for (const chunk of text.split(/[;,|]/u)) {
    const entry = chunk.trim()
    if (!entry) {
      continue
    }

    const delimiter = entry.includes("=")
      ? "="
      : entry.includes(":")
        ? ":"
        : null
    if (!delimiter) {
      continue
    }

    const [key, ...rest] = entry.split(delimiter)
    const value = rest.join(delimiter).trim()
    const name = key.trim()
    if (name && value) {
      labels[name] = value
    }
  }

  return labels
}

function inferContainerState(status: string) {
  const lower = status.toLowerCase()
  if (
    lower.includes("up") ||
    lower.includes("running") ||
    lower.includes("healthy")
  ) {
    return "running"
  }
  if (lower.includes("pause")) {
    return "paused"
  }
  if (lower.includes("restart")) {
    return "restarting"
  }
  return "stopped"
}

function readCommandFlagValue(command: string[], ...flags: string[]) {
  const index = command.findIndex((entry) => flags.includes(entry.trim()))
  return index >= 0 ? command[index + 1]?.trim() || null : null
}

function inferSelectedManagedModel(app: ManagedAppRecord | null) {
  if (!app) {
    return null
  }

  return (
    app.labels["binary-farm.agent.model"] ||
    app.labels.MODEL ||
    app.env.MODEL ||
    readCommandFlagValue(app.command, "-dr", "--docker-repo") ||
    readCommandFlagValue(app.command, "-m", "--model")
  )
}

function inventoryCount(
  inventory: HostRuntime["inventory"] | undefined | null
) {
  if (!inventory) {
    return 0
  }

  return (
    (inventory.containers?.length ?? 0) +
    (inventory.images?.length ?? 0) +
    (inventory.volumes?.length ?? 0) +
    (inventory.networks?.length ?? 0) +
    (inventory.stacks?.length ?? 0)
  )
}

function flattenRuntimeContainers(hosts: HostRecord[]) {
  return hosts.flatMap((host) => {
    const containers = readArray((host.runtime?.inventory as AnyRecord) ?? {}, [
      "containers",
    ])

    return containers.map((container, index) => {
      const record = isRecord(container) ? container : {}
      const labels = parseLabels(record.Labels)
      const name =
        readString(record, ["Names", "Name", "name"]) ||
        `${host.name}-${index + 1}`
      const status =
        readString(record, ["Status", "State", "state"]) || "unknown"

      return {
        id:
          readString(record, ["ID", "Id", "id"]) ||
          `${host.id}:${name}:${index}`,
        hostId: host.id,
        hostName: host.name,
        name,
        image: readString(record, ["Image", "image"]) || "n/a",
        status,
        state: inferContainerState(status),
        labels,
        ports: readString(record, ["Ports", "ports"]) || "n/a",
        mounts: readString(record, ["Mounts", "mounts"]) || "n/a",
      }
    })
  })
}

function managementRuntimeContainers(hosts: HostRecord[]) {
  return flattenRuntimeContainers(hosts).filter(
    (container) =>
      isManagementLabels(container.labels) ||
      isManagementName(container.name) ||
      isManagementName(container.image)
  )
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    signal,
    credentials: "same-origin",
    headers: authHeaders("GET"),
  })

  if (response.status === 401) {
    clearOperatorSession()
    window.location.replace("/logout")
    throw redirect("/logout")
  }

  if (!response.ok) {
    const body = await response.text()
    try {
      const parsed = JSON.parse(body) as { error?: string }
      throw new Error(parsed.error || response.statusText)
    } catch {
      throw new Error(body || response.statusText)
    }
  }

  return (await response.json()) as T
}

async function postJson<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    signal,
    credentials: "same-origin",
    headers: authHeaders("POST"),
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const bodyText = await response.text()
    try {
      const parsed = JSON.parse(bodyText) as { error?: string }
      throw new Error(parsed.error || response.statusText)
    } catch {
      throw new Error(bodyText || response.statusText)
    }
  }

  return (await response.json()) as T
}

async function patchJson<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(path, {
    method: "PATCH",
    signal,
    credentials: "same-origin",
    headers: authHeaders("PATCH"),
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const bodyText = await response.text()
    try {
      const parsed = JSON.parse(bodyText) as { error?: string }
      throw new Error(parsed.error || response.statusText)
    } catch {
      throw new Error(bodyText || response.statusText)
    }
  }

  return (await response.json()) as T
}

async function deleteJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: "DELETE",
    signal,
    credentials: "same-origin",
    headers: authHeaders("DELETE"),
  })

  if (!response.ok) {
    const bodyText = await response.text()
    try {
      const parsed = JSON.parse(bodyText) as { error?: string }
      throw new Error(parsed.error || response.statusText)
    } catch {
      throw new Error(bodyText || response.statusText)
    }
  }

  return (await response.json()) as T
}

function ensureMutationOk<T extends { ok?: boolean; error?: string }>(payload: T) {
  if (payload.ok === false) {
    throw new Error(payload.error || "Request failed")
  }

  return payload
}

async function fetchText(path: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(path, {
    signal,
    credentials: "same-origin",
    headers: {
      ...(getAuthToken() ? { authorization: `Bearer ${getAuthToken()}` } : {}),
      accept: "text/plain",
    },
  })

  if (!response.ok) {
    const bodyText = await response.text()
    try {
      const parsed = JSON.parse(bodyText) as { error?: string }
      throw new Error(parsed.error || response.statusText)
    } catch {
      throw new Error(bodyText || response.statusText)
    }
  }

  return await response.text()
}

export function useSectionData<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  enabled = true
): ResourceState<T> {
  const [nonce, setNonce] = useState(0)
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) {
      return
    }

    const controller = new AbortController()
    let alive = true

    setLoading(true)
    setError(null)

    loader(controller.signal)
      .then((result) => {
        if (alive) {
          setData(result)
        }
      })
      .catch((err: unknown) => {
        if (!alive) {
          return
        }

        if (err instanceof DOMException && err.name === "AbortError") {
          return
        }

        setError(err instanceof Error ? err.message : "Unable to load data")
      })
      .finally(() => {
        if (alive) {
          setLoading(false)
        }
      })

    return () => {
      alive = false
      controller.abort()
    }
  }, [enabled, loader, nonce])

  return {
    data,
    loading: enabled ? loading : false,
    error: enabled ? error : null,
    reload: () => setNonce((value) => value + 1),
  }
}

export async function enrollHostRunner(hostId: string) {
  const response = await fetch(`/api/hosts/${hostId}/enroll`, {
    method: "POST",
    credentials: "same-origin",
    headers: authHeaders("POST"),
    body: JSON.stringify({}),
  })

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: string
    } | null
    throw new Error(payload?.error || "Unable to enroll host runner")
  }

  return (await response.json()) as RunnerEnrollmentResponse
}

export async function createHostRecord(input: {
  name: string
  ip: string
  sshKey?: string
}) {
  return await postJson<{ ok: true; host: HostRecord | null }>("/api/hosts", {
    name: input.name,
    ip: input.ip,
    sshKey: input.sshKey || null,
  })
}

export async function updateHostRecord(
  id: string,
  input: {
    name: string
    ip: string
    sshKey?: string | null
  }
) {
  return await patchJson<{ ok: true; host: HostRecord | null }>(
    `/api/hosts/${id}`,
    {
      name: input.name,
      ip: input.ip,
      sshKey: input.sshKey ?? null,
    }
  )
}

export async function deleteHostRecord(id: string) {
  return await deleteJson<{ ok: true }>(`/api/hosts/${id}`)
}

export async function runHostCommand(
  id: string,
  command: Record<string, unknown>
) {
  return await postJson<{ ok: true; result: unknown }>(
    `/api/hosts/${id}/commands`,
    { command }
  )
}

export async function createSecretRecord(input: {
  name: string
  value: string
}) {
  return await postJson<{ ok: true; secret: SecretRecord | null }>(
    "/api/secrets",
    input
  )
}

export async function updateSecretRecord(
  id: string,
  input: {
    name: string
    value?: string
  }
) {
  return await patchJson<{ ok: true; secret: SecretRecord | null }>(
    `/api/secrets/${id}`,
    input
  )
}

export async function deleteSecretRecord(id: string) {
  return await deleteJson<{ ok: true }>(`/api/secrets/${id}`)
}

export async function createManagedAppRecord(input: {
  name: string
  hostId?: string | null
  image: string
  env?: Record<string, string>
  secretEnv?: Array<{ secretId: string; env: string }>
  desiredStatus?: "running" | "stopped"
}) {
  return await postJson<{ ok: true; app: Record<string, unknown> | null }>(
    "/api/apps",
    {
      name: input.name,
      hostId: input.hostId || null,
      image: input.image,
      env: input.env,
      secretEnv: input.secretEnv,
      desiredStatus: input.desiredStatus ?? "running",
    }
  )
}

export async function updateManagedAppRecord(
  id: string,
  input: {
    name: string
    hostId?: string | null
    image: string
    command?: string[]
    env?: Record<string, string>
    secretEnv?: Array<{ secretId: string; env: string }>
    ports?: Array<{ host?: string; container: string; protocol?: "tcp" | "udp" }>
    volumes?: Array<{
      source: string
      target: string
      mode?: "ro" | "rw"
      type?: "volume" | "bind" | "nfs"
      driver?: string
      nfsServer?: string
      nfsExport?: string
    }>
    labels?: Record<string, string>
    stackId?: string | null
    network?: string | null
    restart?: string | null
    desiredStatus?: "running" | "stopped"
  }
) {
  return await patchJson<{ ok: true; app: Record<string, unknown> | null }>(
    `/api/apps/${id}`,
    {
      name: input.name,
      hostId: input.hostId || null,
      image: input.image,
      command: input.command,
      env: input.env,
      secretEnv: input.secretEnv,
      ports: input.ports,
      volumes: input.volumes,
      labels: input.labels,
      stackId: input.stackId ?? undefined,
      network: input.network ?? undefined,
      restart: input.restart ?? undefined,
      desiredStatus: input.desiredStatus ?? "running",
    }
  )
}

export async function deleteManagedAppRecord(id: string) {
  return await deleteJson<{ ok: true }>(`/api/apps/${id}`)
}

export async function createManagedStackRecord(input: {
  name: string
  hostId?: string | null
  composeYaml: string
  desiredStatus?: "running" | "stopped"
}) {
  return await postJson<{ ok: true; stack: Record<string, unknown> | null }>(
    "/api/stacks",
    {
      name: input.name,
      hostId: input.hostId || null,
      composeYaml: input.composeYaml,
      desiredStatus: input.desiredStatus ?? "running",
    }
  )
}

export async function fetchCatalogEntryYaml(
  name: string,
  signal?: AbortSignal
) {
  return await fetchText(`/api/catalog/${encodeURIComponent(name)}`, signal)
}

export async function updateManagedStackRecord(
  id: string,
  input: {
    name: string
    hostId?: string | null
    composeYaml: string
    desiredStatus?: "running" | "stopped"
  }
) {
  return await patchJson<{ ok: true; stack: Record<string, unknown> | null }>(
    `/api/stacks/${id}`,
    {
      name: input.name,
      hostId: input.hostId || null,
      composeYaml: input.composeYaml,
      desiredStatus: input.desiredStatus ?? "running",
    }
  )
}

export async function deleteManagedStackRecord(id: string) {
  return await deleteJson<{ ok: true }>(`/api/stacks/${id}`)
}

export async function createManagedModelRecord(input: {
  name: string
  provider?: string | null
  endpoint?: string | null
  hostId?: string | null
  appId?: string | null
  stackId?: string | null
  source?: string | null
}) {
  return await postJson<{ ok: true; model: ManagedModelRecord | null }>(
    "/api/models",
    {
      name: input.name,
      provider: input.provider ?? null,
      endpoint: input.endpoint ?? null,
      hostId: input.hostId ?? null,
      appId: input.appId ?? null,
      stackId: input.stackId ?? null,
      source: input.source ?? null,
    }
  )
}

export async function updateManagedModelRecord(
  id: string,
  input: {
    name: string
    provider?: string | null
    endpoint?: string | null
    hostId?: string | null
    appId?: string | null
    stackId?: string | null
    source?: string | null
  }
) {
  return await patchJson<{ ok: true; model: ManagedModelRecord | null }>(
    `/api/models/${id}`,
    {
      name: input.name,
      provider: input.provider ?? null,
      endpoint: input.endpoint ?? null,
      hostId: input.hostId ?? null,
      appId: input.appId ?? null,
      stackId: input.stackId ?? null,
      source: input.source ?? null,
    }
  )
}

export async function deleteManagedModelRecord(id: string) {
  return await deleteJson<{ ok: true }>(`/api/models/${id}`)
}

export async function deployManagedAppRecord(id: string) {
  return await postJson<{ ok: true; result?: unknown; app?: Record<string, unknown> | null }>(
    `/api/apps/${id}/deploy`,
    {}
  )
}

export async function fetchManagedAppLogs(
  id: string,
  input: { tail?: number; since?: string; timestamps?: boolean },
  signal?: AbortSignal
) {
  const params = new URLSearchParams()
  if (typeof input.tail === "number") {
    params.set("tail", String(input.tail))
  }
  if (input.since) {
    params.set("since", input.since)
  }
  if (input.timestamps) {
    params.set("timestamps", "true")
  }

  const path = params.size > 0 ? `/api/apps/${id}/logs?${params}` : `/api/apps/${id}/logs`
  return await fetchJson<{
    ok: true
    logs: string
    container: unknown
  }>(path, signal)
}

export async function loadRegistryPageData(
  signal: AbortSignal,
  page = 1,
  pageSize = 20
): Promise<RegistryPageData> {
  return await fetchJson<RegistryPageData>(
    `/api/registry/images?page=${page}&pageSize=${pageSize}`,
    signal
  )
}

export async function fetchRegistryImageDetails(
  repository: string,
  reference: string,
  signal?: AbortSignal
) {
  const params = new URLSearchParams({
    repository,
    reference,
  })
  return await fetchJson<{ image: RegistryImageDetails }>(
    `/api/registry/image?${params}`,
    signal
  )
}

export async function deleteRegistryImage(
  repository: string,
  reference: string
) {
  const params = new URLSearchParams({
    repository,
    reference,
  })
  return await deleteJson<{ ok?: boolean }>(`/api/registry/image?${params}`)
}

export async function loadSwarmPageData(
  signal: AbortSignal
): Promise<SwarmPageData> {
  return await fetchJson<SwarmPageData>("/api/swarms", signal)
}

export async function initSwarm(hostId: string, advertiseAddr?: string) {
  return await postJson<{ ok: true; swarm: SwarmRow | null }>("/api/swarm/init", {
    hostId,
    advertiseAddr: advertiseAddr?.trim() || undefined,
  })
}

export async function joinSwarm(swarmId: string, hostId: string) {
  return await postJson<{ ok: true; result?: unknown }>(
    `/api/swarm/${swarmId}/join-host`,
    { hostId }
  )
}

export async function leaveSwarm(
  swarmId: string,
  hostId: string,
  force = false
) {
  return await postJson<{ ok: true; result?: unknown }>(
    `/api/swarm/${swarmId}/leave-host`,
    { hostId, force }
  )
}

export async function deleteSwarm(swarmId: string) {
  return await deleteJson<{ ok: true }>(`/api/swarm/${swarmId}`)
}

export async function deployManagedStackRecord(id: string) {
  return await postJson<{ ok: true; result?: unknown; stack?: Record<string, unknown> | null }>(
    `/api/stacks/${id}/deploy`,
    {}
  )
}

export async function saveAndDeployManagedStackRecord(
  id: string,
  payload: { composeYaml: string; env?: Record<string, string> }
) {
  return await postJson<{ ok: boolean; result?: unknown; stack?: Record<string, unknown> | null }>(
    `/api/stacks/${id}/save-and-deploy`,
    payload
  )
}

export async function verifyHostBootstrap(
  hostId: string,
  input?: { sshUser?: string; installDir?: string }
) {
  return await postJson<{ ok: true; mode: "verify"; result: unknown }>(
    `/api/hosts/${hostId}/bootstrap`,
    {
      mode: "verify",
      ...input,
    }
  )
}

export async function installHostBootstrap(
  hostId: string,
  input?: { sshUser?: string; installDir?: string; hostname?: string }
) {
  return await postJson<{ ok: true; mode: "install"; result: unknown }>(
    `/api/hosts/${hostId}/bootstrap`,
    {
      mode: "install",
      ...input,
    }
  )
}

export async function updatePlaneSettings(input: {
  managementPlaneUrl?: string
  clusterName?: string
  orgEmailDomain?: string | null
  oidc?: {
    enabled?: boolean
    issuer?: string
    clientId?: string
    clientSecret?: string | null
    scopes?: string
  }
}) {
  return await patchJson<{ ok: true; settings: SettingsResponse["settings"] }>(
    `/api/settings`,
    input
  )
}

export async function createOperatorRecord(input: {
  username: string
  email: string
  password: string
  role?: "admin" | "operator"
}) {
  return await postJson<{ ok: true; operator: ManagementPageData["operators"][number] }>(
    `/api/operators`,
    input
  )
}

export async function setOperatorPassword(
  id: string,
  input: { password: string; mustChangePassword?: boolean }
) {
  return await postJson<{ ok: true; operator: ManagementPageData["operators"][number] }>(
    `/api/operators/${id}/password`,
    input
  )
}

export async function createOrgRecord(body: { name: string; slug: string }) {
  return ensureMutationOk(
    await postJson<{ ok: boolean; error?: string; org?: OrgRecord }>("/api/orgs", body)
  )
}

export async function createSiloRecord(
  orgId: string,
  body: { name: string; slug: string }
) {
  return ensureMutationOk(
    await postJson<{ ok: boolean; error?: string; silo?: SiloRecord }>(
      `/api/orgs/${orgId}/silos`,
      body
    )
  )
}

export async function deleteSiloRecord(orgId: string, siloId: string) {
  return ensureMutationOk(
    await deleteJson<{ ok: boolean; error?: string }>(
      `/api/orgs/${orgId}/silos/${siloId}`
    )
  )
}

export async function createTeamRecord(
  orgId: string,
  body: { name: string; slug: string }
) {
  return ensureMutationOk(
    await postJson<{ ok: boolean; error?: string; team?: TeamRecord }>(
      `/api/orgs/${orgId}/teams`,
      body
    )
  )
}

export async function deleteTeamRecord(orgId: string, teamId: string) {
  return ensureMutationOk(
    await deleteJson<{ ok: boolean; error?: string }>(
      `/api/orgs/${orgId}/teams/${teamId}`
    )
  )
}

export async function addTeamMemberRecord(
  orgId: string,
  teamId: string,
  userId: string
) {
  return ensureMutationOk(
    await postJson<{ ok: boolean; error?: string }>(
      `/api/orgs/${orgId}/teams/${teamId}/members`,
      { userId }
    )
  )
}

export async function removeTeamMemberRecord(
  orgId: string,
  teamId: string,
  userId: string
) {
  return ensureMutationOk(
    await deleteJson<{ ok: boolean; error?: string }>(
      `/api/orgs/${orgId}/teams/${teamId}/members/${userId}`
    )
  )
}

export async function assignTeamToSiloRecord(
  orgId: string,
  teamId: string,
  siloId: string
) {
  return ensureMutationOk(
    await postJson<{ ok: boolean; error?: string }>(
      `/api/orgs/${orgId}/teams/${teamId}/silos`,
      { siloId }
    )
  )
}

export async function removeTeamFromSiloRecord(
  orgId: string,
  teamId: string,
  siloId: string
) {
  return ensureMutationOk(
    await deleteJson<{ ok: boolean; error?: string }>(
      `/api/orgs/${orgId}/teams/${teamId}/silos/${siloId}`
    )
  )
}

export async function fetchManagedStackHistory(id: string, signal?: AbortSignal) {
  return await fetchJson<{ stackId: string; history: StackHistoryRow[] }>(
    `/api/stacks/${id}/history`,
    signal
  )
}

export async function rollbackManagedStackRecord(
  id: string,
  historyId?: number
) {
  return await postJson<{ ok: true; result?: unknown; stack?: Record<string, unknown> | null }>(
    `/api/stacks/${id}/rollback`,
    historyId === undefined ? {} : { historyId }
  )
}

export async function pullManagedImage(input: {
  hostId: string
  image: string
}) {
  return await postJson<{ ok: true; host?: unknown; result?: unknown }>(
    "/api/images/pull",
    input
  )
}

export async function removeManagedImage(input: {
  hostId: string
  ref: string
  force?: boolean
}) {
  return await postJson<{ ok: true; host?: unknown; result?: unknown }>(
    "/api/images/remove",
    input
  )
}

export async function removeManagedVolume(input: {
  hostId: string
  name: string
  force?: boolean
}) {
  return await postJson<{ ok: true; host?: unknown; result?: unknown }>(
    "/api/volumes/remove",
    input
  )
}

export function buildRunnerInstallCommand(host: HostRuntimeRow, token: string) {
  const controlUrl = `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws/runners`
  return `ssh root@${host.ip} 'cd /opt/binary-farm && CONTROL_URL=${controlUrl} RUNNER_TOKEN=${token} bun srv/runner.ts'`
}

export async function loadHostPageData(
  signal: AbortSignal
): Promise<HostPageData> {
  const response = await fetchJson<HostResponse>("/api/hosts", signal)
  const now = Date.now()
  const hosts = response.hosts
    .map((host) => {
      const inventory = host.runtime?.inventory
      const telemetry = host.runtime?.telemetry
      const runtime = inventory?.runtime || telemetry?.runtime || "n/a"
      const runningContainers = flattenRuntimeContainers([host]).filter(
        (container) => container.state === "running"
      ).length

      return {
        id: host.id,
        name: host.name,
        ip: host.ip,
        isLocal: host.isLocal,
        sshConfigured: Boolean(host.sshKey),
        online: Boolean(host.runtime?.online),
        runnerId: host.runtime?.runnerId ?? null,
        runnerHostname: host.runtime?.hostname ?? null,
        platform: host.runtime?.platform || "n/a",
        version: host.runtime?.version || "n/a",
        runtime,
        cpuText: formatPercent(telemetry?.cpuUsage),
        memoryText: `${formatBytes(telemetry?.memoryUsed)} / ${formatBytes(telemetry?.memoryTotal)}`,
        diskText: `${formatBytes(telemetry?.diskUsed)} / ${formatBytes(telemetry?.diskTotal)}`,
        connectedText: formatRelativeTime(host.runtime?.connectedAt, now),
        lastSeenText: formatRelativeTime(host.runtime?.lastSeenAt, now),
        inventoryCount: inventoryCount(inventory),
        runningContainers,
      }
    })
    .sort((a, b) => {
      if (a.isLocal !== b.isLocal) {
        return a.isLocal ? -1 : 1
      }

      if (a.online !== b.online) {
        return a.online ? -1 : 1
      }

      return a.name.localeCompare(b.name)
    })

  return {
    hosts,
    summary: {
      total: hosts.length,
      online: hosts.filter((host) => host.online).length,
      withRunner: hosts.filter((host) => Boolean(host.runnerId)).length,
      withInventory: hosts.filter((host) => host.inventoryCount > 0).length,
      withSsh: hosts.filter((host) => host.sshConfigured).length,
    },
    generatedAt: now,
  }
}

export async function loadAgentsPageData(
  signal: AbortSignal
): Promise<AgentsPageData> {
  const [runnersResponse, modelsResponse, appsResponse] = await Promise.all([
    fetchJson<RunnerResponse>("/api/runners", signal),
    fetchJson<ModelResponse>("/api/models", signal),
    fetchJson<AppResponse>("/api/apps", signal),
  ])

  const managedAppsById = new Map(
    appsResponse.apps.map((app) => [app.id, app] as const)
  )

  const agents = runnersResponse.runners
    .flatMap((runner) => {
      const containers = Array.isArray(runner.inventory?.containers)
        ? runner.inventory?.containers ?? []
        : []

      return containers
        .map((container, index) => {
          const record = isRecord(container) ? container : {}
          const image = readString(record, ["Image"]) || "n/a"
          if (!image.toLowerCase().includes("llama.cpp")) {
            return null
          }

          const labels = parseLabels(record.Labels)
          const name =
            readString(record, ["Names", "Name"]) ||
            `${runner.hostname || runner.hostId}-llama-${index + 1}`
          const ports = readString(record, ["Ports"]) || ""
          const endpointMatch = ports.match(
            /(?<host>(?:\d{1,3}\.){3}\d{1,3}|localhost|0\.0\.0\.0|\[::\]|::):(?<port>\d+)/u
          )
          const host =
            endpointMatch?.groups?.host === "0.0.0.0" ||
              endpointMatch?.groups?.host === "[::]" ||
              endpointMatch?.groups?.host === "::"
              ? "localhost"
              : endpointMatch?.groups?.host ?? null
          const port = endpointMatch?.groups?.port ?? null
          const imageTag = image.split(":").slice(1).join(":").trim()
          const modelNameMatch = name.match(
            /(?:^|[-_/])(?:llama|model|gguf)[-_/]?([a-z0-9][a-z0-9._-]*)/iu
          )
          const imageModelMatch = image.match(/:([a-z0-9][a-z0-9._-]*)$/iu)
          const state = readString(record, ["State"])?.toLowerCase() || ""
          const status =
            state === "running" || state === "exited"
              ? state
              : readString(record, ["Status", "State"]) || "unknown"
          const managedAppId =
            labels["binary-farm.managed-app-id"] ||
            appsResponse.apps.find(
              (app) =>
                app.hostId === runner.hostId &&
                (app.name === name || app.image === image)
            )?.id ||
            null
          const managedApp = managedAppId
            ? managedAppsById.get(managedAppId) ?? null
            : null
          const selectedModel = inferSelectedManagedModel(managedApp)

          return {
            id: readString(record, ["ID", "Id", "Names"]) || `${runner.id}:${name}`,
            name,
            hostId: runner.hostId,
            hostName: runner.hostname || runner.hostId,
            image,
            endpoint: host && port ? `http://${host}:${port}` : null,
            status,
            modelHint:
              modelNameMatch?.[1] ||
              imageModelMatch?.[1] ||
              imageTag ||
              name,
            managedAppId,
            managedAppName: managedApp?.name ?? null,
            selectedModel,
            managed: Boolean(managedAppId),
          } satisfies LlamaAgentRow
        })
        .filter((agent): agent is LlamaAgentRow => Boolean(agent))
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        if (a.status === "running") {
          return -1
        }
        if (b.status === "running") {
          return 1
        }
      }

      if (a.hostName !== b.hostName) {
        return a.hostName.localeCompare(b.hostName)
      }

      return a.name.localeCompare(b.name)
    })

  return {
    agents,
    managedApps: appsResponse.apps,
    models: modelsResponse,
    generatedAt: Date.now(),
  }
}

export async function loadAppsPageData(
  signal: AbortSignal
): Promise<AppsPageData> {
  const [appsResponse, hostsResponse, secretsResponse, stacksResponse] = await Promise.all([
    fetchJson<AppResponse>("/api/apps", signal),
    fetchJson<HostResponse>("/api/hosts", signal),
    fetchJson<SecretResponse>("/api/secrets", signal),
    fetchJson<StackResponse>("/api/stacks", signal),
  ])

  const runtimeContainers = flattenRuntimeContainers(hostsResponse.hosts)
  const observedRuntimeContainerIds = new Set<string>()
  const stacksById = new Map(stacksResponse.stacks.map((stack) => [stack.id, stack] as const))
  const stacksByName = new Map(
    stacksResponse.stacks.map((stack) => [stack.name, stack] as const)
  )
  const apps = appsResponse.apps
    .filter(
      (app) =>
        !isManagementLabels(app.labels) &&
        !isManagementName(app.name) &&
        !isManagementName(app.image)
    )
    .map((app) => {
      const runtimeMatches = runtimeContainers.filter((container) => {
        const managedId = container.labels["binary-farm.managed-app-id"]
        return (
          managedId === app.id ||
          (container.hostId === app.hostId &&
            (container.name === app.name || container.image === app.image))
        )
      })
      runtimeMatches.forEach((match) => observedRuntimeContainerIds.add(match.id))

      return {
        id: app.id,
        name: app.name,
        managed: true,
        managedByStack: false,
        hostId: app.hostId,
        siloId: app.siloId,
        hostName: app.host?.name || app.hostId || "unassigned",
        desiredStatus: app.desiredStatus,
        image: app.image,
        network: app.network,
        restart: app.restart,
        stackName: app.stackId || "manual",
        stackId: app.stackId,
        secrets: app.secretEnv.length,
        ports:
          app.ports.length > 0
            ? app.ports
              .map(
                (port) =>
                  `${port.host ? `${port.host}:` : ""}${port.container}${port.protocol ? `/${port.protocol}` : ""}`
              )
              .join(", ")
            : "none",
        volumes:
          app.volumes.length > 0
            ? app.volumes
              .map((volume) => `${volume.source}:${volume.target}`)
              .join(", ")
            : "none",
        runtimeStatus:
          runtimeMatches.length > 0
            ? runtimeMatches
              .map((match) => `${match.name}: ${match.state}`)
              .join(" | ")
            : "not observed",
        deploymentState: app.lastDeployError
          ? "failed"
          : app.lastDeployedAt
            ? "deployed"
            : "pending",
        lastDeployedText: formatRelativeTime(app.lastDeployedAt),
        lastDeployedBy: app.lastDeployedBy ?? null,
        lastDeployError: app.lastDeployError,
        commandPreview:
          app.command.length > 0 ? app.command.join(" ") : "default entrypoint",
        labels: app.labels,
        runtimeContainerIds: runtimeMatches.map((match) => match.id),
        runtimeContainerNames: runtimeMatches.map((match) => match.name),
        updatedText: formatRelativeTime(app.updatedAt),
      }
    })

  const unmanagedApps = runtimeContainers
    .filter(
      (container) =>
        !observedRuntimeContainerIds.has(container.id) &&
        !isManagementLabels(container.labels) &&
        !isManagementName(container.name) &&
        !isManagementName(container.image)
    )
    .map((container) => {
      const stackNamespace =
        container.labels["binary-farm.managed-stack-id"] ||
        container.labels["com.docker.compose.project"] ||
        container.labels["com.docker.stack.namespace"] ||
        null
      const stack = stackNamespace
        ? stacksById.get(stackNamespace) ?? stacksByName.get(stackNamespace) ?? null
        : null

      return {
        id: `runtime:${container.id}`,
        name: container.name,
        managed: false,
        managedByStack: Boolean(stack),
        hostId: container.hostId,
        siloId: stack?.siloId ?? null,
        hostName: container.hostName,
        desiredStatus:
          container.state === "running" ? "running" : "stopped",
        image: container.image,
        network: null,
        restart: null,
        stackName: stack?.name ?? "unmanaged",
        stackId: stack?.id ?? null,
        secrets: 0,
        ports: container.ports,
        volumes: container.mounts,
        runtimeStatus: `${container.name}: ${container.state}`,
        deploymentState: stack
          ? stack.lastDeployError
            ? "failed"
            : stack.lastDeployedAt
              ? "stack"
              : "stack pending"
          : "unmanaged",
        lastDeployedText: stack
          ? formatRelativeTime(stack.lastDeployedAt)
          : "runtime only",
        lastDeployedBy: stack?.lastDeployedBy ?? null,
        lastDeployError: stack?.lastDeployError ?? null,
        commandPreview: stack
          ? `Service managed by stack ${stack.name}`
          : "Unmanaged runtime container",
        labels: container.labels,
        runtimeContainerIds: [container.id],
        runtimeContainerNames: [container.name],
        updatedText: "live runtime",
      } satisfies AppRow
    })

  const rows = [...apps, ...unmanagedApps].sort((a, b) =>
    a.name.localeCompare(b.name)
  )

  return {
    apps: rows,
    hostOptions: hostsResponse.hosts
      .map((host) => ({ id: host.id, name: host.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    secrets: secretsResponse.secrets
      .map((secret) => ({
        id: secret.id,
        name: secret.name,
        scope: "cluster" as const,
        targets: [],
        createdText: formatRelativeTime(secret.createdAt),
        updatedText: formatRelativeTime(secret.updatedAt),
        ageText: formatRelativeTime(secret.createdAt),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      total: rows.length,
      running: rows.filter((app) => app.desiredStatus === "running").length,
      stopped: rows.filter((app) => app.desiredStatus === "stopped").length,
      stacks: new Set(
        rows
          .map((app) => app.stackName)
          .filter((name) => name !== "manual" && name !== "unmanaged")
      ).size,
      hosts: new Set(rows.map((app) => app.hostName)).size,
    },
    generatedAt: Date.now(),
  }
}

export async function loadImagesPageData(
  signal: AbortSignal
): Promise<ImagesPageData> {
  const response = await fetchJson<HostResponse>("/api/hosts", signal)
  const managementContainers = managementRuntimeContainers(response.hosts)
  const managementImageRefs = new Set(
    managementContainers.map((container) => container.image.toLowerCase())
  )
  const images = new Map<string, ImageRow>()

  for (const host of response.hosts) {
    const imageRecords = readArray(
      (host.runtime?.inventory as AnyRecord) ?? {},
      ["images"]
    )

    for (const image of imageRecords) {
      const record = isRecord(image) ? image : {}
      const repository =
        readString(record, ["Repository", "repository", "Name", "name"]) ||
        "<none>"
      const tag = readString(record, ["Tag", "tag"]) || "<none>"
      const id =
        readString(record, ["ID", "Id", "id"]) || `${repository}:${tag}`
      const key = `${repository}:${tag}:${id}`
      const current = images.get(key) ?? {
        id,
        reference: `${repository}:${tag}`,
        hostCount: 0,
        hostIds: [],
        hostNames: [],
        containers: 0,
        size: readString(record, ["Size", "size"]) || "n/a",
        created: readString(record, ["CreatedSince", "CreatedAt"]) || "n/a",
        dangling:
          repository === "<none>" ||
          tag === "<none>" ||
          repository === "" ||
          tag === "",
      }

      current.hostCount += 1
      if (!current.hostIds.includes(host.id)) {
        current.hostIds.push(host.id)
      }
      if (!current.hostNames.includes(host.name)) {
        current.hostNames.push(host.name)
      }
      current.containers +=
        readNumber(record, ["Containers", "containers"]) ?? 0
      images.set(key, current)
    }
  }

  const rows = Array.from(images.values())
    .filter((image) => !managementImageRefs.has(image.reference.toLowerCase()))
    .sort((a, b) =>
      a.reference.localeCompare(b.reference)
    )

  return {
    images: rows,
    hostOptions: response.hosts
      .map((host) => ({ id: host.id, name: host.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      total: rows.length,
      dangling: rows.filter((image) => image.dangling).length,
      hosts: response.hosts.length,
      containers: rows.reduce((total, image) => total + image.containers, 0),
    },
    generatedAt: Date.now(),
  }
}

export async function loadCatalogData(
  signal: AbortSignal
): Promise<CatalogPageData> {
  const catalogResponse = await fetchJson<CatalogResponse>("/api/catalog", signal)

  return {
    entries: catalogResponse.catalog
      .filter((entry) => entry.name && entry.stack)
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    generatedAt: Date.now(),
  }
}

export async function loadSecretsPageData(
  signal: AbortSignal
): Promise<SecretsPageData> {
  const [response, appsResponse, stacksResponse] = await Promise.all([
    fetchJson<SecretResponse>("/api/secrets", signal),
    fetchJson<AppResponse>("/api/apps", signal),
    fetchJson<StackResponse>("/api/stacks", signal),
  ])
  const now = Date.now()
  const secrets = response.secrets
    .map((secret) => {
      const appTargets = appsResponse.apps
        .filter((app) =>
          app.secretEnv.some((binding) => binding.secretId === secret.id)
        )
        .map((app) => `app:${app.name}`)
      const stackTargets = stacksResponse.stacks
        .filter((stack) =>
          stack.secretEnv.some((binding) => binding.secretId === secret.id)
        )
        .map((stack) => `stack:${stack.name}`)
      const targets = [...appTargets, ...stackTargets]
      const scope =
        appTargets.length > 0 && stackTargets.length > 0
          ? ("mixed" as const)
          : appTargets.length > 0
            ? ("app" as const)
            : stackTargets.length > 0
              ? ("stack" as const)
              : ("cluster" as const)

      return {
        id: secret.id,
        name: secret.name,
        scope,
        targets,
        createdText: formatDateTime(secret.createdAt),
        updatedText: formatDateTime(secret.updatedAt),
        ageText: formatRelativeTime(secret.updatedAt, now),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  return {
    secrets,
    summary: {
      total: secrets.length,
      recentlyUpdated: response.secrets.filter(
        (secret) => now - secret.updatedAt < 7 * 24 * 60 * 60 * 1000
      ).length,
      cluster: secrets.filter((secret) => secret.scope === "cluster").length,
      app: secrets.filter((secret) => secret.scope === "app").length,
      stack: secrets.filter((secret) => secret.scope === "stack").length,
      mixed: secrets.filter((secret) => secret.scope === "mixed").length,
    },
    generatedAt: now,
  }
}

function inferVolumeKind(volume: AnyRecord) {
  const driver = (readString(volume, ["Driver", "driver"]) || "").toLowerCase()
  const optionsText = JSON.stringify(volume).toLowerCase()

  if (driver.includes("nfs") || optionsText.includes("nfs")) {
    return "nfs" as const
  }
  if (driver.includes("local")) {
    return "local" as const
  }
  return "unknown" as const
}

export async function loadVolumesPageData(
  signal: AbortSignal
): Promise<VolumesPageData> {
  const response = await fetchJson<HostResponse>("/api/hosts", signal)
  const containers = flattenRuntimeContainers(response.hosts)
  const volumes: VolumeRow[] = []

  for (const host of response.hosts) {
    const volumeRecords = readArray(
      (host.runtime?.inventory as AnyRecord) ?? {},
      ["volumes"]
    )

    for (const volume of volumeRecords) {
      const record = isRecord(volume) ? volume : {}
      const name = readString(record, ["Name", "name"]) || "unnamed"
      const mounts = containers.filter(
        (container) =>
          container.hostId === host.id &&
          container.mounts.toLowerCase().includes(name.toLowerCase())
      )

      const attachedNames = mounts.slice(0, 3).map((container) => container.name)
      const allManagementMounts =
        mounts.length > 0 &&
        mounts.every(
          (container) =>
            isManagementLabels(container.labels) || isManagementName(container.name)
        )
      const volumeLooksManaged =
        isManagementName(name) ||
        isManagementLabels(parseLabels(record.Labels)) ||
        allManagementMounts

      if (volumeLooksManaged) {
        continue
      }

      volumes.push({
        id: `${host.id}:${name}`,
        hostId: host.id,
        name,
        host: host.name,
        driver: readString(record, ["Driver", "driver"]) || "local",
        scope: readString(record, ["Scope", "scope"]) || "local",
        attachedContainers: mounts.length,
        attachedNames,
        mountHint:
          mounts.length > 0
            ? mounts
              .slice(0, 3)
              .map((container) => container.name)
              .join(", ")
            : "unused",
        created: readString(record, ["CreatedAt", "CreatedSince"]) || "n/a",
        kind: inferVolumeKind(record),
      })
    }
  }

  return {
    volumes: volumes.sort((a, b) => a.name.localeCompare(b.name)),
    hostOptions: response.hosts
      .map((host) => ({ id: host.id, name: host.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      total: volumes.length,
      attached: volumes.filter((volume) => volume.attachedContainers > 0)
        .length,
      unused: volumes.filter((volume) => volume.attachedContainers === 0)
        .length,
      nfs: volumes.filter((volume) => volume.kind === "nfs").length,
      hosts: new Set(volumes.map((volume) => volume.host)).size,
    },
    generatedAt: Date.now(),
  }
}

export async function loadNetworkPageData(
  signal: AbortSignal
): Promise<NetworkPageData> {
  const response = await fetchJson<HostResponse>("/api/hosts", signal)
  const managementContainers = managementRuntimeContainers(response.hosts)
  const rows: NetworkRow[] = []

  for (const host of response.hosts) {
    const networkRecords = readArray(
      (host.runtime?.inventory as AnyRecord) ?? {},
      ["networks"]
    )

    for (const network of networkRecords) {
      const record = isRecord(network) ? network : {}
      const name = readString(record, ["Name", "name"]) || "unnamed"
      const driver = readString(record, ["Driver", "driver"]) || "bridge"
      const scope = readString(record, ["Scope", "scope"]) || "local"
      const labels = parseLabels(record.Labels)
      const containers =
        readNumber(record, ["Containers"]) ??
        (isRecord(record.Containers)
          ? Object.keys(record.Containers).length
          : Array.isArray(record.Containers)
            ? record.Containers.length
            : 0)

      const looksManaged =
        isManagementLabels(labels) ||
        isManagementName(name) ||
        managementContainers.some(
          (container) =>
            container.hostId === host.id &&
            container.state === "running" &&
            (container.labels["com.docker.compose.project"] === name ||
              container.labels["com.docker.stack.namespace"] === name)
        )

      if (looksManaged) {
        continue
      }

      rows.push({
        id: `${host.id}:${name}`,
        host: host.name,
        name,
        driver,
        scope,
        containers,
        notes:
          name === "bridge" || name === "host" || name === "none"
            ? "default docker network"
            : "custom network",
      })
    }
  }

  return {
    networks: rows.sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      total: rows.length,
      hosts: new Set(rows.map((row) => row.host)).size,
      custom: rows.filter((row) => row.notes === "custom network").length,
      attached: rows.filter((row) => row.containers > 0).length,
    },
    generatedAt: Date.now(),
  }
}

function countComposeServices(composeYaml: string) {
  const match = composeYaml.match(/services:\s*([\s\S]*)/u)
  if (!match) {
    return 0
  }

  return Array.from(match[1].matchAll(/^\s{2}([A-Za-z0-9_-]+):/gmu)).length
}

export async function loadStacksPageData(
  signal: AbortSignal
): Promise<StacksPageData> {
  const [stacksResponse, hostsResponse, appsResponse] = await Promise.all([
    fetchJson<StackResponse>("/api/stacks", signal),
    fetchJson<HostResponse>("/api/hosts", signal),
    fetchJson<AppResponse>("/api/apps", signal),
  ])

  const runtimeContainers = flattenRuntimeContainers(hostsResponse.hosts)
  const appsByStackId = new Map<
    string,
    Array<{ id: string; name: string; image: string }>
  >()

  for (const app of appsResponse.apps) {
    if (!app.stackId) {
      continue
    }

    const stackApps = appsByStackId.get(app.stackId) ?? []
    stackApps.push({
      id: app.id,
      name: app.name,
      image: app.image,
    })
    appsByStackId.set(app.stackId, stackApps)
  }

  const stacks = stacksResponse.stacks
    .filter((stack) => {
      const composeYaml = typeof stack.composeYaml === "string" ? stack.composeYaml : ""
      return (
        !isManagementName(stack.name) &&
        !composeYaml.includes("binary-farm.plane: \"management\"") &&
        !composeYaml.includes("binary-farm.plane: management") &&
        !composeYaml.includes("binary-farm.system: \"true\"") &&
        !composeYaml.includes("binary-farm.system: true")
      )
    })
    .map((stack) => {
      const composeYaml = typeof stack.composeYaml === "string" ? stack.composeYaml : ""
      const secretEnv = Array.isArray(stack.secretEnv) ? stack.secretEnv : []
      const runtimeMatches = runtimeContainers.filter((container) => {
        const namespace =
          container.labels["com.docker.compose.project"] ||
          container.labels["com.docker.stack.namespace"]
        return container.hostId === stack.hostId && namespace === stack.name
      })

      return {
        id: stack.id,
        name: stack.name,
        hostId: stack.hostId,
        siloId: stack.siloId,
        hostName: stack.host?.name || stack.hostId || "unassigned",
        desiredStatus: stack.desiredStatus,
        serviceCount: countComposeServices(composeYaml),
        secretCount: secretEnv.length,
        runtimeStatus:
          runtimeMatches.length > 0
            ? `${runtimeMatches.length} containers observed`
            : "not observed",
        deploymentState: stack.lastDeployError
          ? "failed"
          : stack.lastDeployedAt
            ? "deployed"
            : "pending",
        draftStatus: stack.draftStatus ?? "never_deployed",
        lastDeployedText: formatRelativeTime(stack.lastDeployedAt),
        lastDeployedBy: stack.lastDeployedBy ?? null,
        lastDeployError: stack.lastDeployError,
        updatedText: formatRelativeTime(stack.updatedAt),
        composeYaml,
        composePreview: composeYaml.split("\n").slice(0, 8).join("\n"),
        apps: (appsByStackId.get(stack.id) ?? []).sort((a, b) =>
          a.name.localeCompare(b.name)
        ),
        containers: runtimeMatches.map((container) => ({
          id: container.id,
          name: container.name,
          image: container.image,
          status: container.status,
        })),
        history: Array.isArray(stack.history)
          ? stack.history.map((entry) => ({
            id: entry.id,
            stackId: entry.stackId,
            reason: entry.reason,
            createdAt: entry.createdAt,
          }))
          : [],
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  return {
    stacks,
    hostOptions: hostsResponse.hosts
      .map((host) => ({ id: host.id, name: host.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      total: stacks.length,
      running: stacks.filter((stack) => stack.desiredStatus === "running")
        .length,
      stopped: stacks.filter((stack) => stack.desiredStatus === "stopped")
        .length,
      services: stacks.reduce((total, stack) => total + stack.serviceCount, 0),
      hosts: new Set(stacks.map((stack) => stack.hostName)).size,
    },
    generatedAt: Date.now(),
  }
}

export async function loadDashboardData(
  signal: AbortSignal
): Promise<DashboardPageData> {
  const [health, hosts, apps, stacks, secrets, rawHosts] = await Promise.all([
    fetchJson<HealthResponse>("/api/health", signal),
    loadHostPageData(signal),
    loadAppsPageData(signal),
    loadStacksPageData(signal),
    loadSecretsPageData(signal),
    fetchJson<HostResponse>("/api/hosts", signal),
  ])

  const activity = (
    await fetchJson<{
      activity: Array<{
        id: number
        eventType: string
        hostId: string | null
        createdAt: number
      }>
    }>("/api/activity?limit=8", signal)
  ).activity

  return {
    metrics: [
      {
        label: "Hosts online",
        value: `${hosts.summary.online}/${hosts.summary.total}`,
        hint: `${health.runnersOnline} runners currently connected`,
      },
      {
        label: "Managed apps",
        value: String(apps.summary.total),
        hint: `${apps.summary.running} expected to be running`,
      },
      {
        label: "Managed stacks",
        value: String(stacks.summary.total),
        hint: `${stacks.summary.services} compose services modeled`,
      },
      {
        label: "Secrets",
        value: String(secrets.summary.total),
        hint: "Resolved by runners at runtime",
      },
    ],
    hostResources: rawHosts.hosts.map((host) => {
      const telemetry = host.runtime?.telemetry
      const percent = (part?: number, total?: number) =>
        part !== undefined && total !== undefined && total > 0
          ? Math.max(0, Math.min(100, Math.round((part / total) * 100)))
          : 0
      return {
        id: host.id,
        name: host.name,
        cpu: Math.max(
          0,
          Math.min(100, Math.round((telemetry?.cpuUsage ?? 0) * 100))
        ),
        memory: percent(telemetry?.memoryUsed, telemetry?.memoryTotal),
        disk: percent(telemetry?.diskUsed, telemetry?.diskTotal),
        online: Boolean(host.runtime?.online),
      }
    }),
    topApps: apps.apps
      .map((app) => ({
        id: app.id,
        name: app.name,
        hostName: app.hostName,
        replicas: app.runtimeContainerIds.length,
        state: app.deploymentState,
        score:
          app.runtimeContainerIds.length * 3 +
          app.secrets * 2 +
          (app.volumes === "none" ? 0 : 1),
        detail: `${app.runtimeContainerIds.length} replicas, ${app.secrets} secrets, ${app.volumes === "none" ? "no persistent storage" : "persistent storage"}`,
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, 6),
    activity: activity.map((event) => ({
      id: event.id,
      summary: `${event.eventType.replaceAll(".", " ")}${event.hostId ? ` on ${event.hostId}` : ""}`,
      age: formatRelativeTime(event.createdAt),
    })),
    generatedAt: Date.now(),
  }
}

function normalizeMemberRecords(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((entry) => {
      if (typeof entry === "string") {
        const userId = entry.trim()
        return userId ? { userId } : null
      }

      if (!isRecord(entry)) {
        return null
      }

      const userId = readString(entry, ["userId", "user_id", "id"])
      return userId ? { userId } : null
    })
    .filter((entry): entry is { userId: string } => Boolean(entry))
}

function normalizeSiloAssignmentRecords(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((entry) => {
      if (typeof entry === "string") {
        const siloId = entry.trim()
        return siloId ? { siloId } : null
      }

      if (!isRecord(entry)) {
        return null
      }

      const siloId = readString(entry, ["siloId", "silo_id", "id"])
      return siloId ? { siloId } : null
    })
    .filter((entry): entry is { siloId: string } => Boolean(entry))
}

function normalizeOrgRecord(value: unknown): OrgRecord | null {
  if (!isRecord(value)) {
    return null
  }

  const id = readString(value, ["id"])
  const name = readString(value, ["name"])
  const slug = readString(value, ["slug"])
  const createdAt = readNumber(value, ["createdAt", "created_at"])

  if (!id || !name || !slug || createdAt === null) {
    return null
  }

  return { id, name, slug, createdAt }
}

function normalizeSiloRecord(value: unknown): SiloRecord | null {
  if (!isRecord(value)) {
    return null
  }

  const id = readString(value, ["id"])
  const orgId = readString(value, ["orgId", "org_id"])
  const name = readString(value, ["name"])
  const slug = readString(value, ["slug"])
  const createdAt = readNumber(value, ["createdAt", "created_at"])

  if (!id || !orgId || !name || !slug || createdAt === null) {
    return null
  }

  return { id, orgId, name, slug, createdAt }
}

function normalizeTeamRecord(value: unknown): TeamRecord | null {
  if (!isRecord(value)) {
    return null
  }

  const id = readString(value, ["id"])
  const orgId = readString(value, ["orgId", "org_id"])
  const name = readString(value, ["name"])
  const slug = readString(value, ["slug"])
  const createdAt = readNumber(value, ["createdAt", "created_at"])

  if (!id || !orgId || !name || !slug || createdAt === null) {
    return null
  }

  return {
    id,
    orgId,
    name,
    slug,
    members: normalizeMemberRecords(value.members),
    silos: normalizeSiloAssignmentRecords(value.silos),
    createdAt,
  }
}

export async function loadManagementPageData(
  signal: AbortSignal
): Promise<ManagementPageData> {
  const [operatorsResponse, activityResponse] = await Promise.all([
    fetchJson<{ operators: ManagementPageData["operators"] }>("/api/operators", signal),
    fetchJson<{ activity: ActivityRecord[] }>("/api/activity?limit=100", signal),
  ])
  const baseData: ManagementPageData = {
    operators: operatorsResponse.operators,
    activity: activityResponse.activity,
    generatedAt: Date.now(),
  }

  const orgsResponse = await fetchJson<{ orgs: unknown[] }>("/api/orgs", signal).catch(
    () => null
  )

  if (orgsResponse) {
    const orgs = orgsResponse.orgs
      .map(normalizeOrgRecord)
      .filter((org): org is OrgRecord => Boolean(org))
    const orgIds = orgs.map((org) => org.id)
    const [teamsArrays, silosArrays] = await Promise.all([
      Promise.all(
        orgIds.map((id) => fetchJson<{ teams: unknown[] }>(`/api/orgs/${id}/teams`, signal))
      ),
      Promise.all(
        orgIds.map((id) => fetchJson<{ silos: unknown[] }>(`/api/orgs/${id}/silos`, signal))
      ),
    ])

    return {
      ...baseData,
      orgs,
      teams: teamsArrays
        .flatMap((response) => response.teams)
        .map(normalizeTeamRecord)
        .filter((team): team is TeamRecord => Boolean(team)),
      silos: silosArrays
        .flatMap((response) => response.silos)
        .map(normalizeSiloRecord)
        .filter((silo): silo is SiloRecord => Boolean(silo)),
    }
  }

  return baseData
}

export async function loadSettingsPageData(
  signal: AbortSignal
): Promise<SettingsPageData> {
  const [response, health, hosts] = await Promise.all([
    fetchJson<SettingsResponse>("/api/settings", signal),
    fetchJson<HealthResponse>("/api/health", signal),
    fetchJson<HostResponse>("/api/hosts", signal),
  ])

  return {
    items: [
      {
        label: "Management URL",
        value: response.settings.managementPlaneUrl,
        hint: "Primary control-plane URL for operators and runners.",
      },
      {
        label: "Cluster name",
        value: response.settings.clusterName,
        hint: `Environment: ${response.settings.environment}`,
      },
      {
        label: "Runner secret key",
        value: response.settings.runnerSecretKeyConfigured ? "configured" : "missing",
        hint: "Used for the control-plane encryption posture.",
      },
      {
        label: "Cluster hosts",
        value: String(hosts.hosts.length),
        hint: `${health.runnersOnline} runners currently online.`,
      },
      {
        label: "Managed apps",
        value: String(health.managedApps ?? 0),
        hint: "Desired workloads tracked by the plane.",
      },
      {
        label: "Managed stacks",
        value: String(health.managedStacks ?? 0),
        hint: "Compose groups tracked as first-class state.",
      },
      {
        label: "Org email domain",
        value: response.settings.orgEmailDomain ?? "unset",
        hint: "New operators must match this company email suffix.",
      },
      {
        label: "OIDC",
        value: response.settings.oidc.enabled ? "enabled" : "disabled",
        hint: response.settings.oidc.issuer || "Federation is not configured.",
      },
      {
        label: "Local host",
        value: response.settings.localHostId,
        hint: "The host record running the control plane.",
      },
    ],
    auth: response.settings,
    generatedAt: response.generatedAt,
  }
}
