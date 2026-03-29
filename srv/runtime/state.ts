import {
  computeStackDraftStatus,
  type StackDraftStatus,
} from "../db/db"
import { ManagedApp } from "../db/apps"
import { hostRepository } from "../db/hosts"
import { managedAppRepository } from "../db/apps"
import { managedStackRepository } from "../db/stacks"
import { ManagedStack } from "../db/stacks"
import { StackDefinition, StackHistory } from "../db/stacks"
import { secretRepository } from "../db/secrets"
import { docker, type RuntimeInventory, type TelemetrySnapshot } from "../docker"
import { buildVllmContainerSpec } from "./vllm"

export type HostRef = {
  id: string
  name: string
  ip: string
  isLocal: boolean
}

export type ManagedAppResponse = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  stackId: string | null
  image: string
  command: string[]
  env: Record<string, string>
  secretEnv: Array<{ secretId: string; env: string }>
  ports: Array<{ host?: string; container: string; protocol?: "tcp" | "udp" }>
  volumes: Array<{
    source: string
    target: string
    mode?: "ro" | "rw"
  }>
  labels: Record<string, string>
  network: string | null
  restart: string | null
  desiredStatus: "running" | "stopped"
  lastDeployedAt: number | null
  lastDeployError: string | null
  lastDeployedBy: string | null
  createdAt: number
  updatedAt: number
  host: HostRef | null
}

export type ManagedStackResponse = {
  id: string
  name: string
  hostId: string | null
  siloId: string | null
  composeYaml: string
  env: Record<string, string>
  secretEnv: Array<{ secretId: string; env: string }>
  desiredStatus: "running" | "stopped"
  lastDeployedAt: number | null
  lastDeployError: string | null
  lastDeployedBy: string | null
  createdAt: number
  updatedAt: number
  host: HostRef | null
  draftStatus: StackDraftStatus
  definition: {
    composeYaml: string
    env: Record<string, string>
    secretEnv: Array<{ secretId: string; env: string }>
    deployedAt: number | null
  } | null
}

export type ManagedStackHistoryResponse = {
  id: number
  stackId: string
  reason: string
  createdAt: number
}

export type AgentAppResponse = {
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
  host: HostRef | null
}

export type AvailableModelResponse = {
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
  host: HostRef | null
}

export type HostRuntimeState = {
  hostId: string
  runnerId: string | null
  swarmId: string | null
  swarmRole: "manager" | "worker" | null
  hostname: string
  platform: string
  version: string
  connectedAt: number
  lastSeenAt: number
  telemetry: TelemetrySnapshot | null
  inventory: RuntimeInventory | null
  socket: Bun.ServerWebSocket<any> | null
  transport: "runner" | "local"
}

export type RuntimeContainerRecord = {
  id: string
  hostId: string
  hostName: string
  name: string
  image: string
  status: string
  labels: Record<string, string>
  ports: string
  mounts: string
}

export type RuntimeImageRecord = {
  id: string
  hostId: string
  hostName: string
  reference: string
  size: string
  created: string
  containers: number
  dangling: boolean
}

export type RuntimeVolumeRecord = {
  id: string
  hostId: string
  hostName: string
  name: string
  driver: string
  scope: string
  created: string
  mountedAt: string
  dangling: boolean
  labels: Record<string, string>
}

export type RuntimeNetworkRecord = {
  id: string
  hostId: string
  hostName: string
  name: string
  driver: string
  scope: string
  created: string
  internal: boolean
  attachable: boolean
  ingress: boolean
  labels: Record<string, string>
}

function readText(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function readOptionalText(value: unknown) {
  const text = readText(value)
  return text || null
}

function readString(value: Record<string, unknown>, fields: string[]) {
  for (const field of fields) {
    const text = readOptionalText(value[field])
    if (text) {
      return text
    }
  }

  return ""
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function parseRuntimeLabels(raw: unknown) {
  if (!raw) {
    return {}
  }

  if (isRecord(raw)) {
    return Object.fromEntries(
      Object.entries(raw).flatMap(([key, value]) => {
        const text = readOptionalText(value)
        return text ? [[key, text]] : []
      })
    )
  }

  const text = readOptionalText(raw)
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
    const name = key.trim()
    const value = rest.join(delimiter).trim()
    if (name && value) {
      labels[name] = value
    }
  }

  return labels
}

export function runtimeSnapshot(
  hostRuntime: Map<string, HostRuntimeState>,
  hostId: string
) {
  const runtime = hostRuntime.get(hostId)
  if (!runtime) {
    return null
  }

  return {
    hostId: runtime.hostId,
    runnerId: runtime.runnerId,
    swarmId: runtime.swarmId,
    swarmRole: runtime.swarmRole,
    hostname: runtime.hostname,
    platform: runtime.platform,
    version: runtime.version,
    connectedAt: runtime.connectedAt,
    lastSeenAt: runtime.lastSeenAt,
    telemetry: runtime.telemetry,
    inventory: runtime.inventory,
    online: runtime.transport === "local" || Boolean(runtime.socket),
  }
}

export async function hostSnapshot(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostRepository.list()
  return hosts.map((host) => ({
    id: host.id,
    name: host.name,
    ip: host.ip,
    sshKey: host.readSshKey(),
    createdAt: host.created_at,
    updatedAt: host.updated_at,
    runtime: runtimeSnapshot(hostRuntime, host.id),
    isLocal: host.id === localHostId,
  }))
}

export async function runnerSnapshot(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostSnapshot(hostRuntime, localHostId)
  return hosts
    .map((host) => {
      if (!host.runtime?.runnerId) {
        return null
      }

      return {
        id: host.runtime.runnerId,
        hostId: host.id,
        hostname: host.runtime.hostname,
        platform: host.runtime.platform,
        version: host.runtime.version,
        connectedAt: host.runtime.connectedAt,
        lastSeenAt: host.runtime.lastSeenAt,
        telemetry: host.runtime.telemetry,
        inventory: host.runtime.inventory,
        online: host.runtime.online,
      }
    })
    .filter(Boolean)
}

export async function hostRefMap(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostSnapshot(hostRuntime, localHostId)
  return new Map<string, HostRef>(
    hosts.map((host) => [
      host.id,
      {
        id: host.id,
        name: host.name,
        ip: host.ip,
        isLocal: host.isLocal,
      },
    ])
  )
}

function readTelemetryNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function hostPlacementScore(
  host: Awaited<ReturnType<typeof hostSnapshot>>[number]
) {
  const telemetry = host.runtime?.telemetry
  const online = Boolean(host.runtime?.online)
  if (!online) {
    return Number.NEGATIVE_INFINITY
  }

  const cpuUsage = readTelemetryNumber(telemetry?.cpuUsage) ?? 1
  const memoryTotal = readTelemetryNumber(telemetry?.memoryTotal) ?? 0
  const memoryUsed = readTelemetryNumber(telemetry?.memoryUsed) ?? 0
  const diskTotal = readTelemetryNumber(telemetry?.diskTotal) ?? 0
  const diskUsed = readTelemetryNumber(telemetry?.diskUsed) ?? 0

  const memoryFreeRatio =
    memoryTotal > 0 ? Math.max(0, (memoryTotal - memoryUsed) / memoryTotal) : 0
  const diskFreeRatio =
    diskTotal > 0 ? Math.max(0, (diskTotal - diskUsed) / diskTotal) : 0
  const cpuHeadroom = Math.max(0, 1 - cpuUsage)

  return memoryFreeRatio * 0.5 + diskFreeRatio * 0.3 + cpuHeadroom * 0.2
}

export async function selectBestFitHost(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const candidates = (await hostSnapshot(hostRuntime, localHostId))
    .filter((host) => Boolean(host.runtime?.online))
    .sort((a, b) => {
      const scoreDiff = hostPlacementScore(b) - hostPlacementScore(a)
      if (scoreDiff !== 0) {
        return scoreDiff
      }

      return a.name.localeCompare(b.name)
    })

  return candidates[0] ?? null
}

export async function flattenRuntimeContainers(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostSnapshot(hostRuntime, localHostId)
  return hosts.flatMap((host) => {
    const containers = Array.isArray(host.runtime?.inventory?.containers)
      ? host.runtime?.inventory?.containers ?? []
      : []

    return containers.map((container, index) => {
      const record = isRecord(container) ? container : {}
      const labels = parseRuntimeLabels(record.Labels ?? record.labels)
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
        labels,
        ports: readString(record, ["Ports", "ports"]) || "n/a",
        mounts: readString(record, ["Mounts", "mounts"]) || "n/a",
      } satisfies RuntimeContainerRecord
    })
  })
}

export async function flattenRuntimeImages(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostSnapshot(hostRuntime, localHostId)
  return hosts.flatMap((host) => {
    const images = Array.isArray(host.runtime?.inventory?.images)
      ? host.runtime?.inventory?.images ?? []
      : []

    return images.map((image, index) => {
      const record = isRecord(image) ? image : {}
      const repository =
        readString(record, ["Repository", "repository", "Name", "name"]) ||
        "<none>"
      const tag = readString(record, ["Tag", "tag"]) || "<none>"
      const id =
        readString(record, ["ID", "Id", "id"]) ||
        `${repository}:${tag}:${index}`

      return {
        id,
        hostId: host.id,
        hostName: host.name,
        reference: `${repository}:${tag}`,
        size: readString(record, ["Size", "size"]) || "n/a",
        created: readString(record, ["CreatedSince", "CreatedAt"]) || "n/a",
        containers: Number(readString(record, ["Containers", "containers"]) || 0),
        dangling:
          repository === "<none>" ||
          tag === "<none>" ||
          repository === "" ||
          tag === "",
      } satisfies RuntimeImageRecord
    })
  })
}

export async function flattenRuntimeVolumes(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostSnapshot(hostRuntime, localHostId)
  return hosts.flatMap((host) => {
    const volumes = Array.isArray(host.runtime?.inventory?.volumes)
      ? host.runtime?.inventory?.volumes ?? []
      : []

    return volumes.map((volume, index) => {
      const record = isRecord(volume) ? volume : {}
      const name = readString(record, ["Name", "name"]) || `unnamed-${index}`
      return {
        id: `${host.id}:${name}`,
        hostId: host.id,
        hostName: host.name,
        name,
        driver: readString(record, ["Driver", "driver"]) || "local",
        scope: readString(record, ["Scope", "scope"]) || "local",
        created: readString(record, ["CreatedAt", "CreatedSince"]) || "n/a",
        mountedAt: readString(record, ["Mountpoint", "mountpoint"]) || "n/a",
        dangling:
          readString(record, ["Scope", "scope"]) === "local" &&
          readString(record, ["Containers", "containers"]) === "0",
        labels: parseRuntimeLabels(record.Labels ?? record.labels),
      } satisfies RuntimeVolumeRecord
    })
  })
}

export async function flattenRuntimeNetworks(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const hosts = await hostSnapshot(hostRuntime, localHostId)
  return hosts.flatMap((host) => {
    const networks = Array.isArray(host.runtime?.inventory?.networks)
      ? host.runtime?.inventory?.networks ?? []
      : []

    return networks.map((network, index) => {
      const record = isRecord(network) ? network : {}
      const name = readString(record, ["Name", "name"]) || `network-${index}`
      return {
        id: `${host.id}:${name}`,
        hostId: host.id,
        hostName: host.name,
        name,
        driver: readString(record, ["Driver", "driver"]) || "bridge",
        scope: readString(record, ["Scope", "scope"]) || "local",
        created: readString(record, ["CreatedAt", "CreatedSince"]) || "n/a",
        internal:
          String(record.Internal ?? record.internal ?? "false") === "true",
        attachable:
          String(record.Attachable ?? record.attachable ?? "false") === "true",
        ingress:
          String(record.Ingress ?? record.ingress ?? "false") === "true",
        labels: parseRuntimeLabels(record.Labels ?? record.labels),
      } satisfies RuntimeNetworkRecord
    })
  })
}

export async function findManagedAppContainers(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string,
  app: ManagedApp
) {
  const containers = await flattenRuntimeContainers(hostRuntime, localHostId)
  return containers.filter(
    (container) => container.labels["binary-farm.managed-app-id"] === app.id
  )
}

export function setDeploymentLabels(base: Record<string, string>, app: ManagedApp) {
  const stackId = app.readStackId()
  return {
    ...base,
    "binary-farm.managed-app-id": app.id,
    "binary-farm.managed-app-name": app.name,
    ...(stackId ? { "binary-farm.managed-stack-id": stackId } : {}),
  }
}

export function nextRuntimeContainerName(_app: ManagedApp) {
  return crypto.randomUUID()
}

export async function buildAppDeployCommand(
  app: ManagedApp,
  options: { runtimeName?: string } = {}
) {
  const runtimeName = options.runtimeName ?? nextRuntimeContainerName(app)

  if (app.readAgentProvider() === "vllm") {
    const command = app.readCommand()
    const serveIndex = command.findIndex((entry) => entry.trim() === "serve")
    const modelIndex = command.findIndex((entry) => entry.trim() === "--model")
    const positionalModel =
      command.find((entry, index) => {
        const trimmed = entry.trim()
        if (!trimmed || trimmed.startsWith("-")) {
          return false
        }

        if (index > 0 && command[index - 1]?.trim() === "serve") {
          return false
        }

        return true
      })?.trim() ?? null
    const model =
      (modelIndex >= 0 ? command[modelIndex + 1]?.trim() : null) ||
      (serveIndex >= 0 ? command[serveIndex + 1]?.trim() : null) ||
      positionalModel ||
      app.readAgentModelNames()[0] ||
      app.readEnv().MODEL

    if (!model) {
      throw new Error(`Unable to determine vLLM model for ${app.name}`)
    }

    let removedPositionalModel = false
    const extraArgs = command.filter((entry, index) => {
      const trimmed = entry.trim()
      const previous = command[index - 1]?.trim()
      const next = command[index + 1]?.trim()
      if (
        trimmed === "--model" ||
        previous === "--model" ||
        trimmed === "--host" ||
        previous === "--host" ||
        trimmed === "--port" ||
        previous === "--port" ||
        trimmed === "--uds" ||
        previous === "--uds"
      ) {
        return false
      }

      if (trimmed === "serve" && next === model) {
        return false
      }

      if (previous === "serve") {
        return false
      }

      if (
        !removedPositionalModel &&
        trimmed === model &&
        !trimmed.startsWith("-")
      ) {
        removedPositionalModel = true
        return false
      }

      return true
    })

    return docker.containers.deploy({
      ...buildVllmContainerSpec({
        name: runtimeName,
        model,
        env: app.readEnv(),
        ports: app.readPorts(),
        volumes: app.readVolumes(),
        labels: setDeploymentLabels(app.readLabels(), app),
        restart: app.readRestart() ?? undefined,
        network: app.readNetwork() ?? undefined,
        extraArgs,
      }),
      secretEnv: app.readSecretEnv(),
      resolvedEnv: await secretRepository.resolveSecretEnv(app.readSecretEnv()),
    })
  }

  return docker.containers.deploy({
    name: runtimeName,
    image: app.image,
    command: app.readCommand(),
    env: app.readEnv(),
    secretEnv: app.readSecretEnv(),
    resolvedEnv: await secretRepository.resolveSecretEnv(app.readSecretEnv()),
    ports: app.readPorts(),
    volumes: app.readVolumes(),
    labels: setDeploymentLabels(app.readLabels(), app),
    restart: app.readRestart() ?? undefined,
    network: app.readNetwork() ?? undefined,
    detach: true,
  })
}

export async function buildStackDeployCommand(stack: ManagedStack) {
  return docker.stacks.deploy({
    stack: stack.name,
    composeYaml: stack.compose_yaml,
    env: stack.readEnv(),
    secretEnv: stack.readSecretEnv(),
    resolvedEnv: await secretRepository.resolveSecretEnv(stack.readSecretEnv()),
  })
}

export function toManagedAppResponse(
  app: ManagedApp,
  refs: Map<string, HostRef>
): ManagedAppResponse {
  return {
    id: app.id,
    name: app.name,
    hostId: app.readHostId(),
    siloId: app.readSiloId(),
    stackId: app.readStackId(),
    image: app.image,
    command: app.readCommand(),
    env: app.readEnv(),
    secretEnv: app.readSecretEnv(),
    ports: app.readPorts(),
    volumes: app.readVolumes(),
    labels: app.readLabels(),
    network: app.readNetwork(),
    restart: app.readRestart(),
    desiredStatus: app.readDesiredStatus(),
    lastDeployedAt: app.last_deployed_at,
    lastDeployError: app.last_deploy_error,
    lastDeployedBy: app.readLastDeployedBy(),
    createdAt: app.created_at,
    updatedAt: app.updated_at,
    host: app.readHostId() ? (refs.get(app.readHostId()!) ?? null) : null,
  }
}

export async function toManagedStackResponse(
  stack: ManagedStack,
  refs: Map<string, HostRef>
): Promise<ManagedStackResponse> {
  const definition = await managedStackRepository.getDefinition(stack.id)
  return {
    id: stack.id,
    name: stack.name,
    hostId: stack.readHostId(),
    siloId: stack.readSiloId(),
    composeYaml: stack.compose_yaml,
    env: stack.readEnv(),
    secretEnv: stack.readSecretEnv(),
    desiredStatus: stack.readDesiredStatus(),
    lastDeployedAt: stack.last_deployed_at,
    lastDeployError: stack.last_deploy_error,
    lastDeployedBy: stack.readLastDeployedBy(),
    createdAt: stack.created_at,
    updatedAt: stack.updated_at,
    host: stack.readHostId() ? (refs.get(stack.readHostId()!) ?? null) : null,
    draftStatus: await computeStackDraftStatus(stack),
    definition: definition ? toManagedStackDefinitionResponse(definition) : null,
  }
}

export function toManagedStackDefinitionResponse(definition: StackDefinition) {
  return {
    composeYaml: definition.readComposeYaml(),
    env: definition.readEnv(),
    secretEnv: definition.readSecretEnv(),
    deployedAt: definition.deployed_at,
  }
}

export function toManagedStackHistoryResponse(
  history: StackHistory
): ManagedStackHistoryResponse {
  return {
    id: history.id,
    stackId: history.readStackId(),
    reason: history.reason,
    createdAt: history.readCreatedAt(),
  }
}

export function toAgentAppResponse(
  app: ManagedApp,
  refs: Map<string, HostRef>
): AgentAppResponse {
  return {
    id: app.id,
    name: app.name,
    provider: app.readAgentProvider(),
    endpoint: app.readAgentEndpoint(),
    hostId: app.readHostId(),
    appId: app.id,
    stackId: app.readStackId(),
    source: "app",
    createdAt: app.created_at,
    updatedAt: app.updated_at,
    host: app.readHostId() ? (refs.get(app.readHostId()!) ?? null) : null,
  }
}

export async function listAgentApps(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const refs = await hostRefMap(hostRuntime, localHostId)
  const apps = await managedAppRepository.list()
  return apps
    .filter((app) => app.isAgent())
    .map((app) => toAgentAppResponse(app, refs))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function listAvailableModelsFromApps(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const refs = await hostRefMap(hostRuntime, localHostId)
  const models = new Map<string, AvailableModelResponse>()
  const apps = await managedAppRepository.list()

  for (const app of apps) {
    if (!app.isAgent()) {
      continue
    }

    const provider = app.readAgentProvider()
    const endpoint = app.readAgentEndpoint()
    const modelNames = app.readAgentModelNames()

    if (!provider || modelNames.length === 0) {
      continue
    }

    for (const modelName of modelNames) {
      const key = `${provider}:${endpoint ?? "unpublished"}:${modelName}:${app.id}`
      if (models.has(key)) {
        continue
      }

      models.set(key, {
        id: key,
        name: modelName,
        provider,
        endpoint,
        hostId: app.readHostId(),
        appId: app.id,
        stackId: app.readStackId(),
        source: "app-label",
        createdAt: app.created_at,
        updatedAt: app.updated_at,
        host: app.readHostId() ? (refs.get(app.readHostId()!) ?? null) : null,
      })
    }
  }

  return [...models.values()].sort((a, b) => a.name.localeCompare(b.name))
}
