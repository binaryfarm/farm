import {
  computeStackDraftStatus,
  type ManagedApp,
  type ManagedModel,
  type ManagedStack,
  type StackDraftStatus,
} from "../db/db"
import { hostRepository } from "../db/hosts"
import { managedAppRepository } from "../db/apps"
import { managedStackRepository } from "../db/stacks"
import { secretRepository } from "../db/secrets"
import { docker, type RuntimeInventory, type TelemetrySnapshot } from "../docker"

export type HostRef = {
  id: string
  name: string
  ip: string
  isLocal: boolean
}

export type ManagedAppResponse = ManagedApp & {
  host: HostRef | null
}

export type ManagedStackResponse = ManagedStack & {
  host: HostRef | null
  draftStatus: StackDraftStatus
  definition: {
    composeYaml: string
    env: Record<string, string>
    deployedAt: number | null
  } | null
}

export type ManagedModelResponse = ManagedModel & {
  host: HostRef | null
}

export type HostRuntimeState = {
  hostId: string
  runnerId: string | null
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
    ...host,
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
  return containers.filter((container) => {
    const managedId = container.labels["binary-farm.managed-app-id"]
    const managedStack = container.labels["binary-farm.managed-stack-id"]
    return (
      managedId === app.id ||
      managedStack === app.stackId ||
      (container.hostId === app.hostId &&
        (container.name === app.name || container.image === app.image))
    )
  })
}

export function setDeploymentLabels(base: Record<string, string>, app: ManagedApp) {
  return {
    ...base,
    "binary-farm.managed": "true",
    "binary-farm.managed-app-id": app.id,
    "binary-farm.managed-app-name": app.name,
    ...(app.stackId ? { "binary-farm.managed-stack-id": app.stackId } : {}),
  }
}

function sanitizeContainerName(name: string, fallbackId: string) {
  const normalized = name
    .trim()
    .replace(/[^A-Za-z0-9_.-]+/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .replace(/-+/g, "-")
    .replace(/[.-]+$/g, "")

  if (normalized) {
    return normalized
  }

  return `app-${fallbackId.replace(/[^A-Za-z0-9_.-]+/g, "-")}`
}

export async function buildAppDeployCommand(app: ManagedApp) {
  return docker.containers.deploy({
    name: sanitizeContainerName(app.name, app.id),
    image: app.image,
    command: app.command,
    env: app.env,
    secretEnv: app.secretEnv,
    resolvedEnv: await secretRepository.resolveSecretEnv(app.secretEnv),
    ports: app.ports,
    volumes: app.volumes,
    labels: setDeploymentLabels(app.labels, app),
    restart: app.restart ?? undefined,
    network: app.network ?? undefined,
    detach: true,
  })
}

export async function buildStackDeployCommand(stack: ManagedStack) {
  return docker.stacks.deploy({
    stack: stack.name,
    composeYaml: stack.composeYaml,
    env: stack.env,
    secretEnv: stack.secretEnv,
    resolvedEnv: await secretRepository.resolveSecretEnv(stack.secretEnv),
  })
}

export function toManagedAppResponse(
  app: ManagedApp,
  refs: Map<string, HostRef>
): ManagedAppResponse {
  return {
    ...app,
    host: app.hostId ? (refs.get(app.hostId) ?? null) : null,
  }
}

export async function toManagedStackResponse(
  stack: ManagedStack,
  refs: Map<string, HostRef>
): Promise<ManagedStackResponse> {
  return {
    ...stack,
    host: stack.hostId ? (refs.get(stack.hostId) ?? null) : null,
    draftStatus: await computeStackDraftStatus(stack),
    definition: await managedStackRepository.getDefinition(stack.id),
  }
}

export function toManagedModelResponse(
  model: ManagedModel,
  refs: Map<string, HostRef>
): ManagedModelResponse {
  return {
    ...model,
    host: model.hostId ? (refs.get(model.hostId) ?? null) : null,
  }
}

export async function inferModelsFromApps(
  hostRuntime: Map<string, HostRuntimeState>,
  localHostId: string
) {
  const refs = await hostRefMap(hostRuntime, localHostId)
  const models = new Map<string, ManagedModelResponse>()
  const apps = await managedAppRepository.list()

  for (const app of apps) {
    const labelValues = [
      app.labels.MODEL,
      app.labels.MODELS,
      app.labels.model,
      app.labels.models,
    ]
      .filter((value): value is string => Boolean(value))
      .flatMap((value) =>
        value
          .split(/[,\s]+/u)
          .map((entry) => entry.trim())
          .filter(Boolean)
      )

    const provider =
      app.image.toLowerCase().includes("ollama")
        ? "ollama"
        : app.image.toLowerCase().includes("vllm")
          ? "vllm"
          : app.image.toLowerCase().includes("litellm")
            ? "litellm"
            : app.image.toLowerCase().includes("openai")
              ? "openai"
              : "llama.cpp"

    const endpoint =
      app.labels.DOMAIN ||
      app.labels.domain ||
      app.labels["binary-farm.endpoint"] ||
      null
    const modelNames =
      labelValues.length > 0
        ? labelValues
        : [app.image.split(":")[1] || app.image].filter(Boolean)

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
        hostId: app.hostId,
        appId: app.id,
        stackId: app.stackId,
        source: labelValues.length > 0 ? "label" : "inferred",
        createdAt: app.createdAt,
        updatedAt: app.updatedAt,
        host: app.hostId ? (refs.get(app.hostId) ?? null) : null,
      })
    }
  }

  return [...models.values()].sort((a, b) => a.name.localeCompare(b.name))
}
