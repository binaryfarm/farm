import type { ReactNode } from "react"

import type { HostRecord, SecretRecord } from "@/lib/app-types"
import { formatBytes, formatRelativeTime, normalizeStatus } from "@/lib/format"
import type { FarmDataset, FarmSection } from "@/lib/farm-types"
import { parseKeyValuePairs, readString } from "@/lib/record"
import { sectionById } from "@/lib/sections"

type ResolvedHost = HostRecord & {
  runtime: NonNullable<HostRecord["runtime"]> | null
}

export type HostViewModel = HostRecord & {
  status: "online" | "offline" | "degraded"
  runnerHostname: string
  platform: string
  version: string
  connectedAt: number | null
  lastSeenAt: number | null
  containerCount: number
  imageCount: number
  volumeCount: number
  networkCount: number
  stackCount: number
  memoryUsage: string
  diskUsage: string
}

export type AppInstanceView = {
  id: string
  name: string
  host: string
  image: string
  status: string
  uptime: string
}

export type AppInstanceViewModel = AppInstanceView & {
  hostId: string
  labels: Record<string, string>
  createdAt: string
}

export type AppGroupViewModel = {
  key: string
  namespace: string
  instances: AppInstanceViewModel[]
  instanceCount: number
  hostCount: number
  lastSeenAt: number | null
  imageCount: number
  status: "running" | "restarting" | "paused" | "stopped"
}

export type ImageViewModel = {
  id: string
  hostId: string
  hostName: string
  repository: string
  tag: string
  digest: string
  size: string
  createdAt: string
  raw: Record<string, unknown>
}

export type VolumeViewModel = {
  id: string
  hostId: string
  hostName: string
  name: string
  driver: string
  mountpoint: string
  scope: string
  createdAt: string
  raw: Record<string, unknown>
}

export type SecretViewModel = SecretRecord & {
  valuePreview: string
  age: string
}

export type DashboardViewModel = {
  title: string
  metrics: Array<{ label: string; value: ReactNode; hint?: string }>
  recentActivity: Array<{ id: number; summary: string; age: string }>
}

export type FarmViewModel = {
  dashboard: DashboardViewModel
  hosts: HostViewModel[]
  apps: AppGroupViewModel[]
  images: ImageViewModel[]
  volumes: VolumeViewModel[]
  secrets: SecretViewModel[]
  network: Array<Record<string, string | number>>
  settings: Array<Record<string, string | number>>
}

function resolveHosts(dataset: FarmDataset): ResolvedHost[] {
  const runnerByHost = new Map(
    dataset.runners.map((runner) => [runner.hostId, runner])
  )

  return dataset.hosts.map((host) => {
    const runner = runnerByHost.get(host.id)
    if (!runner) {
      return {
        ...host,
        runtime: host.runtime ?? null,
      }
    }

    return {
      ...host,
      runtime: host.runtime ?? {
        hostId: host.id,
        runnerId: runner.id,
        hostname: runner.hostname,
        platform: runner.platform,
        version: runner.version,
        connectedAt: runner.connectedAt ?? 0,
        lastSeenAt: runner.lastSeenAt ?? 0,
        telemetry: runner.telemetry,
        inventory: runner.inventory,
        online: runner.online,
      },
    }
  })
}

function buildHostViewModel(host: ResolvedHost): HostViewModel {
  const runtime = host.runtime
  const inventory = runtime?.inventory
  const telemetry = runtime?.telemetry
  const memoryUsage =
    typeof telemetry?.memoryUsed === "number" &&
    typeof telemetry?.memoryTotal === "number"
      ? `${formatBytes(telemetry.memoryUsed)} / ${formatBytes(telemetry.memoryTotal)}`
      : "-"
  const diskUsage =
    typeof telemetry?.diskUsed === "number" &&
    typeof telemetry?.diskTotal === "number"
      ? `${formatBytes(telemetry.diskUsed)} / ${formatBytes(telemetry.diskTotal)}`
      : "-"

  return {
    ...host,
    status: runtime?.online ? "online" : runtime ? "degraded" : "offline",
    runnerHostname: runtime?.hostname ?? host.name,
    platform: runtime?.platform ?? "-",
    version: runtime?.version ?? "-",
    connectedAt: runtime?.connectedAt ?? null,
    lastSeenAt: runtime?.lastSeenAt ?? null,
    containerCount: inventory?.containers?.length ?? 0,
    imageCount: inventory?.images?.length ?? 0,
    volumeCount: inventory?.volumes?.length ?? 0,
    networkCount: inventory?.networks?.length ?? 0,
    stackCount: inventory?.stacks?.length ?? 0,
    memoryUsage,
    diskUsage,
  }
}

function buildAppGroups(hosts: ResolvedHost[]): AppGroupViewModel[] {
  const groups = new Map<string, AppGroupViewModel>()

  for (const host of hosts) {
    for (const container of host.runtime?.inventory?.containers ?? []) {
      const labels = parseKeyValuePairs(
        readString(container, ["Labels", "labels"], "")
      )
      const namespace =
        labels["com.docker.compose.project"] ??
        labels["io.kubernetes.pod.namespace"] ??
        readString(container, ["Project", "Namespace", "Stack", "Group"], "")
      const image = readString(container, ["Image", "Repository", "ImageName"])
      const name = readString(container, ["Names", "Name", "ContainerName"])
      const status = normalizeStatus(readString(container, ["Status", "State"]))
      const instanceId = readString(
        container,
        ["ID", "Id", "ContainerID"],
        name
      )
      const groupKey = namespace || image || name
      const groupName = namespace || image || name
      const uptime = readString(container, [
        "RunningFor",
        "CreatedAt",
        "Status",
      ])
      const createdAt = readString(container, ["CreatedAt", "Created"])
      const existing = groups.get(groupKey)
      const instance: AppInstanceViewModel = {
        id: instanceId,
        name,
        host: host.name,
        hostId: host.id,
        image,
        status,
        uptime,
        labels,
        createdAt,
      }

      if (!existing) {
        groups.set(groupKey, {
          key: groupKey,
          namespace: groupName,
          instances: [instance],
          instanceCount: 1,
          hostCount: 1,
          lastSeenAt: host.runtime?.lastSeenAt ?? null,
          imageCount: 1,
          status,
        })
        continue
      }

      existing.instances.push(instance)
      existing.instanceCount += 1
      existing.hostCount = new Set(
        existing.instances.map((item) => item.hostId)
      ).size
      existing.imageCount = new Set(
        existing.instances.map((item) => item.image)
      ).size
      existing.lastSeenAt =
        Math.max(existing.lastSeenAt ?? 0, host.runtime?.lastSeenAt ?? 0) ||
        null
      if (existing.status !== "running") {
        existing.status = status
      }
    }
  }

  return [...groups.values()].sort((a, b) =>
    a.namespace.localeCompare(b.namespace)
  )
}

function buildImages(hosts: ResolvedHost[]) {
  const images: ImageViewModel[] = []

  for (const host of hosts) {
    for (const image of host.runtime?.inventory?.images ?? []) {
      const repository = readString(image, ["Repository", "Repo", "Name"])
      const tag = readString(image, ["Tag", "tag"])
      const digest = readString(image, ["Digest", "digest"])
      const size = readString(image, ["Size"])
      const createdAt = readString(image, ["CreatedAt", "CreatedSince"], "-")
      const id = readString(
        image,
        ["ID", "Id", "ImageID"],
        `${repository}:${tag}`
      )

      images.push({
        id: `${host.id}:${id}`,
        hostId: host.id,
        hostName: host.name,
        repository,
        tag,
        digest,
        size,
        createdAt,
        raw: image,
      })
    }
  }

  return images.sort(
    (a, b) =>
      a.repository.localeCompare(b.repository) || a.tag.localeCompare(b.tag)
  )
}

function buildVolumes(hosts: ResolvedHost[]) {
  const volumes: VolumeViewModel[] = []

  for (const host of hosts) {
    for (const volume of host.runtime?.inventory?.volumes ?? []) {
      const name = readString(volume, ["Name", "VolumeName", "name"])
      const driver = readString(volume, ["Driver", "driver"])
      const mountpoint = readString(volume, [
        "Mountpoint",
        "MountPoint",
        "mountpoint",
      ])
      const scope = readString(volume, ["Scope", "scope"])
      const createdAt = readString(volume, ["CreatedAt", "CreatedSince"], "-")

      volumes.push({
        id: `${host.id}:${name}`,
        hostId: host.id,
        hostName: host.name,
        name,
        driver,
        mountpoint,
        scope,
        createdAt,
        raw: volume,
      })
    }
  }

  return volumes.sort((a, b) => a.name.localeCompare(b.name))
}

function buildSecrets(secrets: SecretRecord[]): SecretViewModel[] {
  return secrets
    .map((secret) => ({
      ...secret,
      valuePreview: `${secret.name.slice(0, 1).toUpperCase()}...`,
      age: formatRelativeTime(secret.updatedAt),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function buildDashboard(dataset: FarmDataset): DashboardViewModel {
  const onlineHosts = dataset.hosts.filter(
    (host) => host.runtime?.online
  ).length
  const containers = dataset.hosts.reduce(
    (count, host) => count + (host.runtime?.inventory?.containers?.length ?? 0),
    0
  )
  const images = dataset.hosts.reduce(
    (count, host) => count + (host.runtime?.inventory?.images?.length ?? 0),
    0
  )
  const volumes = dataset.hosts.reduce(
    (count, host) => count + (host.runtime?.inventory?.volumes?.length ?? 0),
    0
  )

  return {
    title: sectionById.dashboard.title,
    metrics: [
      { label: "Hosts", value: dataset.hosts.length, hint: "registered" },
      { label: "Online", value: onlineHosts, hint: "active runners" },
      { label: "Containers", value: containers, hint: "running or stopped" },
      { label: "Images", value: images, hint: "across hosts" },
      { label: "Volumes", value: volumes, hint: "persistent storage" },
      {
        label: "Secrets",
        value: dataset.secrets.length,
        hint: "stored centrally",
      },
    ],
    recentActivity: dataset.activity.slice(0, 6).map((event) => ({
      id: event.id,
      summary: `${event.eventType.replaceAll(".", " ")} on ${event.hostId ?? "control plane"}`,
      age: formatRelativeTime(event.createdAt),
    })),
  }
}

export function buildFarmViewModel(dataset: FarmDataset): FarmViewModel {
  const hosts = resolveHosts(dataset)

  return {
    dashboard: buildDashboard(dataset),
    hosts: hosts.map(buildHostViewModel),
    apps: buildAppGroups(hosts),
    images: buildImages(hosts),
    volumes: buildVolumes(hosts),
    secrets: buildSecrets(dataset.secrets),
    network: [],
    settings: [],
  }
}

export function buildSectionViewModel(
  section: FarmSection,
  dataset: FarmDataset
) {
  const model = buildFarmViewModel(dataset)

  switch (section) {
    case "dashboard":
      return model.dashboard
    case "hosts":
      return model.hosts
    case "apps":
      return model.apps
    case "images":
      return model.images
    case "secrets":
      return model.secrets
    case "network":
      return model.network
    case "volumes":
      return model.volumes
    case "settings":
      return model.settings
  }
}

export function buildRouteViewModel(pathname: string, dataset: FarmDataset) {
  const normalized = pathname.replace(/\/+$/, "") || "/"
  const section =
    normalized === "/" ? "dashboard" : (normalized.slice(1) as FarmSection)
  const resolvedSection = section in sectionById ? section : "dashboard"

  return {
    section: resolvedSection,
    title: sectionById[resolvedSection].title,
    data: buildSectionViewModel(resolvedSection, dataset),
  }
}
