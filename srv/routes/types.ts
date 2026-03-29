import type { DockerCommand } from "../docker"
import type { ManagedDesiredStatus } from "../db/apps"
import type { HostRuntimeState } from "../runtime/state"

export type SocketData =
  | {
    kind: "runner"
    hostId?: string
    runnerId?: string
    swarmId?: string
    swarmRole?: "manager" | "worker"
    authenticated?: boolean
  }
  | { kind: "dashboard" }
  | { kind: "logs"; topic: string }

export type PendingCommand = {
  hostId: string
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

export type PendingCommandsMap = Map<string, PendingCommand>
export type HostRuntimeMap = Map<string, HostRuntimeState>

export type RouteMap = NonNullable<Bun.Serve.Options<SocketData>["routes"]>
export type RoutedRequest = Request & { params: Record<string, string> }

export type AppContext = {
  hostRuntime: HostRuntimeMap
  pendingCommands: PendingCommandsMap
  publishDashboard: (event?: unknown) => void | Promise<void>
  dispatchCommand: (hostId: string, command: DockerCommand) => Promise<unknown>
  resolveCommandSecrets: (command: DockerCommand) => Promise<DockerCommand>
  localHostId: string
  isAdminOperator: (request: Request) => Promise<boolean>
  requestIsSecure: (request: Request) => boolean
  serializeCookie: (
    name: string,
    value: string,
    options?: {
      httpOnly?: boolean
      secure?: boolean
      sameSite?: "Strict" | "Lax" | "None"
      maxAge?: number
      path?: string
    }
  ) => string
}

export type ManagedAppPayload = {
  id?: string
  name?: string
  hostId?: string | null
  image?: string
  command?: string[] | null
  env?: Record<string, string> | null
  secretEnv?:
  | Array<{ secretId: string; env: string }>
  | null
  ports?:
  | Array<{
    host?: string
    container: string
    protocol?: "tcp" | "udp"
  }>
  | null
  volumes?:
  | Array<{
    source: string
    target: string
    mode?: "ro" | "rw"
  }>
  | null
  labels?: Record<string, string> | null
  stackId?: string | null
  network?: string | null
  restart?: string | null
  desiredStatus?: ManagedDesiredStatus
}

export type ManagedStackPayload = {
  id?: string
  name?: string
  hostId?: string | null
  composeYaml?: string
  env?: Record<string, string> | null
  secretEnv?: Array<{ secretId: string; env: string }> | null
  desiredStatus?: ManagedDesiredStatus
}
