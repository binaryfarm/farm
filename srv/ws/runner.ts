import {
  getHost,
  listPersistedRunners,
  recordCommandResult,
  recordDisconnect,
  recordHeartbeat,
  recordHello,
  recordInventory,
  recordTelemetry,
} from "../db/db"
import type { RunnerHelloPayload, RunnerToHostMessage } from "../docker"
import { hostSnapshot } from "../runtime/state"
import { verifySecret } from "../security"
import type {
  HostRuntimeMap,
  PendingCommandsMap,
  SocketData,
} from "../routes/types"

function publishDashboard(
  server: Bun.Server<SocketData>,
  hostRuntime: HostRuntimeMap,
  event?: unknown
) {
  server.publish(
    "dashboard",
    JSON.stringify({
      type: "snapshot",
      payload: {
        hosts: hostSnapshot(
          hostRuntime,
          process.env.BINARY_FARM_LOCAL_HOST_ID || "local"
        ),
        generatedAt: Date.now(),
      },
      event,
    })
  )
}

function verifyRunnerHello(payload: RunnerHelloPayload) {
  for (const runner of listPersistedRunners()) {
    if (!verifySecret(payload.token, runner.tokenHash)) {
      continue
    }

    const host = getHost(runner.hostId)
    if (!host) {
      return { ok: false as const, error: "Host is not registered" }
    }

    return {
      ok: true as const,
      hostId: runner.hostId,
      runnerId: runner.id,
    }
  }

  return { ok: false as const, error: "Runner token is invalid" }
}

function syncRuntimeState(
  payload: {
    hostId: string
    runnerId: string
    hostname: string
    platform: string
    version: string
  },
  socket: Bun.ServerWebSocket<SocketData>,
  hostRuntime: HostRuntimeMap
) {
  const previous = hostRuntime.get(payload.hostId)
  const connectedAt = previous?.connectedAt ?? Date.now()
  hostRuntime.set(payload.hostId, {
    hostId: payload.hostId,
    runnerId: payload.runnerId,
    hostname: payload.hostname,
    platform: payload.platform,
    version: payload.version,
    connectedAt,
    lastSeenAt: Date.now(),
    telemetry: previous?.telemetry ?? null,
    inventory: previous?.inventory ?? null,
    socket,
    transport: "runner",
  })
  recordHello({
    id: payload.runnerId,
    hostId: payload.hostId,
    hostname: payload.hostname,
    platform: payload.platform,
    version: payload.version,
  })
}

export function handleRunnerUpgrade(
  request: Request,
  server: Bun.Server<SocketData>,
  _hostRuntime: HostRuntimeMap,
  _pendingCommands: PendingCommandsMap
) {
  if (server.upgrade(request, { data: { kind: "runner", authenticated: false } })) {
    return new Response(null)
  }

  return new Response("Unable to upgrade runner websocket", { status: 400 })
}

export function handleRunnerMessage(
  socket: Bun.ServerWebSocket<SocketData>,
  message: string | Buffer,
  hostRuntime: HostRuntimeMap,
  pendingCommands: PendingCommandsMap,
  server: Bun.Server<SocketData>
) {
  const text = typeof message === "string" ? message : message.toString()
  const parsed = JSON.parse(text) as RunnerToHostMessage

  if (socket.data.kind !== "runner") {
    return
  }

  if (parsed.type === "hello") {
    const verification = verifyRunnerHello(parsed.payload)
    if (!verification.ok) {
      socket.close(1008, verification.error)
      return
    }

    socket.data.hostId = verification.hostId
    socket.data.runnerId = verification.runnerId
    socket.data.authenticated = true
    syncRuntimeState(
      {
        runnerId: verification.runnerId,
        hostId: verification.hostId,
        hostname: parsed.payload.hostname,
        platform: parsed.payload.platform,
        version: parsed.payload.version,
      },
      socket,
      hostRuntime
    )
    publishDashboard(server, hostRuntime, {
      type: "runner-connected",
      hostId: verification.hostId,
      runnerId: verification.runnerId,
    })
    return
  }

  if (
    !socket.data.authenticated ||
    !socket.data.hostId ||
    !socket.data.runnerId
  ) {
    socket.close(1008, "Runner is not authenticated")
    return
  }

  const runtime = hostRuntime.get(socket.data.hostId)
  if (!runtime) {
    socket.close(1011, "Host runtime missing")
    return
  }

  runtime.lastSeenAt = Date.now()
  runtime.socket = socket

  if (parsed.type === "heartbeat") {
    recordHeartbeat(socket.data.hostId, socket.data.runnerId)
    publishDashboard(server, hostRuntime, {
      type: "runner-heartbeat",
      hostId: socket.data.hostId,
    })
    return
  }

  if (parsed.type === "telemetry") {
    runtime.telemetry = parsed.payload.telemetry
    recordTelemetry(
      socket.data.hostId,
      socket.data.runnerId,
      parsed.payload.telemetry
    )
    publishDashboard(server, hostRuntime, {
      type: "runner-telemetry",
      hostId: socket.data.hostId,
    })
    return
  }

  if (parsed.type === "inventory") {
    runtime.inventory = parsed.payload.inventory
    recordInventory(
      socket.data.hostId,
      socket.data.runnerId,
      parsed.payload.inventory
    )
    publishDashboard(server, hostRuntime, {
      type: "runner-inventory",
      hostId: socket.data.hostId,
    })
    return
  }

  if (parsed.type === "command-result") {
    recordCommandResult(
      socket.data.hostId,
      socket.data.runnerId,
      parsed.payload.requestId,
      parsed.payload.ok,
      parsed.payload.output,
      parsed.payload.error
    )
    const pending = pendingCommands.get(parsed.payload.requestId)
    if (!pending) {
      return
    }

    pendingCommands.delete(parsed.payload.requestId)
    if (parsed.payload.ok) {
      pending.resolve(parsed.payload.output ?? "")
    } else {
      pending.reject(new Error(parsed.payload.error || "Command failed"))
    }
  }
}

export function handleRunnerClose(
  socket: Bun.ServerWebSocket<SocketData>,
  hostRuntime: HostRuntimeMap,
  server: Bun.Server<SocketData>
) {
  if (
    socket.data.kind !== "runner" ||
    !socket.data.hostId ||
    !socket.data.runnerId
  ) {
    return
  }

  const runtime = hostRuntime.get(socket.data.hostId)
  if (runtime) {
    runtime.socket = null
    runtime.lastSeenAt = Date.now()
  }
  recordDisconnect(socket.data.hostId, socket.data.runnerId)
  publishDashboard(server, hostRuntime, {
    type: "runner-disconnected",
    hostId: socket.data.hostId,
    runnerId: socket.data.runnerId,
  })
}
