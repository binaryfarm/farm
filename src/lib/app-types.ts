export type RuntimeTelemetry = {
  cpuUsage?: number
  memoryUsed?: number
  memoryTotal?: number
  diskUsed?: number
  diskTotal?: number
  loadAverage?: number[]
  timestamp?: number
  runtime?: string
}

export type RuntimeInventory = {
  runtime?: string
  containers?: Array<Record<string, unknown>>
  images?: Array<Record<string, unknown>>
  volumes?: Array<Record<string, unknown>>
  networks?: Array<Record<string, unknown>>
  stacks?: Array<{ name: string; services: string[] }>
  timestamp?: number
}

export type RunnerRecord = {
  id: string
  hostId: string
  hostname: string
  platform: string
  version: string
  connectedAt: number | null
  lastSeenAt: number | null
  telemetry: RuntimeTelemetry | null
  inventory: RuntimeInventory | null
  online: boolean
}

export type HostRuntime = {
  hostId: string
  runnerId: string | null
  hostname: string
  platform: string
  version: string
  connectedAt: number
  lastSeenAt: number
  telemetry: RuntimeTelemetry | null
  inventory: RuntimeInventory | null
  online: boolean
}

export type HostRecord = {
  id: string
  name: string
  ip: string
  sshKey: string | null
  createdAt: number
  updatedAt: number
  runtime: HostRuntime | null
  isLocal: boolean
}

export type SecretRecord = {
  id: string
  name: string
  createdAt: number
  updatedAt: number
}

export type ActivityRecord = {
  id: number
  hostId: string | null
  runnerId: string | null
  eventType: string
  detail: unknown
  createdAt: number
}

export type SnapshotMessage = {
  type: "snapshot"
  payload: {
    hosts: HostRecord[]
    generatedAt: number
  }
}

export type AppInstanceView = {
  id: string
  name: string
  host: string
  image: string
  status: string
  uptime: string
}

export type AppGroupView = {
  key: string
  namespace: string
  instances: AppInstanceView[]
}

export type ViewModel = {
  apps: AppGroupView[]
  volumes: Array<Record<string, string | number>>
  networks: Array<Record<string, string | number>>
  stacks: Array<Record<string, string | number>>
}
