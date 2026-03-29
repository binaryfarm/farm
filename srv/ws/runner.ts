import {
  hostRepository,
  runnerRepository,
} from "../db/hosts"
import { logActivity } from "../db/db"
import { swarmRepository } from "../db/swarm"
import type { RunnerHelloPayload, RunnerToHostMessage } from "../docker"
import { hostSnapshot } from "../runtime/state"
import { verifySecret } from "../security"
import type {
  HostRuntimeMap,
  PendingCommandsMap,
  SocketData,
} from "../routes/types"

type RunnerEventPayload = {
  type: string
  hostId: string
  runnerId: string
  [key: string]: unknown
}

export function runnerTopic(runnerId: string, channel: string) {
  return `bf:runner:${runnerId}:${channel}`
}

export function runnerCommandsTopic(runnerId: string) {
  return runnerTopic(runnerId, "commands")
}

export function swarmTopic(swarmId: string, channel: string) {
  return `bf:swarm:${swarmId}:${channel}`
}

export function swarmCommandsTopic(swarmId: string) {
  return swarmTopic(swarmId, "commands")
}

export function swarmEventsTopic(swarmId: string) {
  return swarmTopic(swarmId, "events")
}

export function swarmTelemetryTopic(swarmId: string) {
  return swarmTopic(swarmId, "telemetry")
}

export function runnerEventsTopic(runnerId: string) {
  return runnerTopic(runnerId, "events")
}

export function runnerTelemetryTopic(runnerId: string) {
  return runnerTopic(runnerId, "telemetry")
}

export function runnerInventoryTopic(runnerId: string) {
  return runnerTopic(runnerId, "inventory")
}

export function runnerLogsTopic(runnerId: string, sessionId: string) {
  return runnerTopic(runnerId, `logs:${sessionId}`)
}

function publishRunnerEvent(
  server: Bun.Server<SocketData>,
  runnerId: string,
  channel: "events" | "telemetry" | "inventory",
  payload: RunnerEventPayload | Record<string, unknown>
) {
  const topic =
    channel === "telemetry"
      ? runnerTelemetryTopic(runnerId)
      : channel === "inventory"
        ? runnerInventoryTopic(runnerId)
        : runnerEventsTopic(runnerId)

  server.publish(
    topic,
    JSON.stringify({
      topic,
      payload,
      publishedAt: Date.now(),
    })
  )
}

function publishDashboard(
  server: Bun.Server<SocketData>,
  hostRuntime: HostRuntimeMap,
  event?: unknown
) {
  void (async () => {
    server.publish(
      "dashboard",
      JSON.stringify({
        type: "snapshot",
        payload: {
          hosts: await hostSnapshot(
            hostRuntime,
            process.env.BINARY_FARM_LOCAL_HOST_ID || "local"
          ),
          generatedAt: Date.now(),
        },
        event,
      })
    )
  })()
}

async function verifyRunnerHello(payload: RunnerHelloPayload) {
  for (const runner of await runnerRepository.list()) {
    if (!verifySecret(payload.token, runner.tokenHash)) {
      continue
    }

    const host = await hostRepository.get(runner.hostId)
    if (!host) {
      return { ok: false as const, error: "Host is not registered" }
    }

    if (payload.swarmId) {
      const swarm = await swarmRepository.findByDockerSwarmId(payload.swarmId)
      return {
        ok: true as const,
        hostId: runner.hostId,
        runnerId: runner.id,
        farmSwarmId: swarm?.id ?? null,
        swarmRole: payload.swarmRole ?? null,
      }
    }

    return {
      ok: true as const,
      hostId: runner.hostId,
      runnerId: runner.id,
      farmSwarmId: null,
      swarmRole: null,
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
    swarmId: previous?.swarmId ?? null,
    swarmRole: previous?.swarmRole ?? null,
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
  void runnerRepository.recordHello({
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
  void handleRunnerMessageAsync(
    socket,
    message,
    hostRuntime,
    pendingCommands,
    server
  )
}

async function handleRunnerMessageAsync(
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
    const verification = await verifyRunnerHello(parsed.payload)
    if (!verification.ok) {
      socket.close(1008, verification.error)
      return
    }

    socket.data.hostId = verification.hostId
    socket.data.runnerId = verification.runnerId
    socket.data.authenticated = true
    socket.subscribe(runnerCommandsTopic(verification.runnerId))
    if (verification.farmSwarmId) {
      socket.subscribe(swarmCommandsTopic(verification.farmSwarmId))
      socket.data.swarmId = verification.farmSwarmId
      socket.data.swarmRole = verification.swarmRole ?? undefined
    }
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
    const runtime = hostRuntime.get(verification.hostId)
    if (runtime) {
      runtime.swarmId = verification.farmSwarmId
      runtime.swarmRole = verification.swarmRole
    }
    publishDashboard(server, hostRuntime, {
      type: "runner-connected",
      hostId: verification.hostId,
      runnerId: verification.runnerId,
    })
    publishRunnerEvent(server, verification.runnerId, "events", {
      type: "runner.connected",
      hostId: verification.hostId,
      runnerId: verification.runnerId,
      hostname: parsed.payload.hostname,
      platform: parsed.payload.platform,
      version: parsed.payload.version,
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
    await runnerRepository.updateLastSeen(
      socket.data.hostId,
      socket.data.runnerId,
      "runner.heartbeat"
    )
    publishDashboard(server, hostRuntime, {
      type: "runner-heartbeat",
      hostId: socket.data.hostId,
    })
    publishRunnerEvent(server, socket.data.runnerId, "events", {
      type: "runner.heartbeat",
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
      timestamp: parsed.payload.timestamp,
    })
    return
  }

  if (parsed.type === "telemetry") {
    runtime.telemetry = parsed.payload.telemetry
    await runnerRepository.updateTelemetry(
      socket.data.hostId,
      socket.data.runnerId,
      parsed.payload.telemetry
    )
    publishDashboard(server, hostRuntime, {
      type: "runner-telemetry",
      hostId: socket.data.hostId,
    })
    publishRunnerEvent(server, socket.data.runnerId, "telemetry", {
      type: "runner.telemetry",
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
      telemetry: parsed.payload.telemetry,
    })
    return
  }

  if (parsed.type === "inventory") {
    runtime.inventory = parsed.payload.inventory
    await runnerRepository.updateInventory(
      socket.data.hostId,
      socket.data.runnerId,
      parsed.payload.inventory
    )
    publishDashboard(server, hostRuntime, {
      type: "runner-inventory",
      hostId: socket.data.hostId,
    })
    publishRunnerEvent(server, socket.data.runnerId, "inventory", {
      type: "runner.inventory",
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
      inventory: parsed.payload.inventory,
    })
    return
  }

  if (parsed.type === "command-result") {
    await logActivity({
      eventType: "runner.command_result",
      detail: {
        requestId: parsed.payload.requestId,
        ok: parsed.payload.ok,
        output: parsed.payload.output ?? null,
        error: parsed.payload.error ?? null,
      },
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
    })
    publishRunnerEvent(server, socket.data.runnerId, "events", {
      type: "runner.command_result",
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
      requestId: parsed.payload.requestId,
      ok: parsed.payload.ok,
      output: parsed.payload.output ?? null,
      error: parsed.payload.error ?? null,
    })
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
    return
  }

  if (parsed.type === "log-chunk") {
    publishRunnerEvent(server, socket.data.runnerId, "events", {
      type: "runner.log_chunk",
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
      sessionId: parsed.payload.sessionId,
      stream: parsed.payload.stream,
      bytes: parsed.payload.chunk.length,
    })
    server.publish(
      runnerLogsTopic(socket.data.runnerId, parsed.payload.sessionId),
      JSON.stringify({
        type: "log-chunk",
        payload: parsed.payload,
        publishedAt: Date.now(),
      })
    )
    return
  }

  if (parsed.type === "log-end") {
    publishRunnerEvent(server, socket.data.runnerId, "events", {
      type: "runner.log_end",
      hostId: socket.data.hostId,
      runnerId: socket.data.runnerId,
      sessionId: parsed.payload.sessionId,
      exitCode: parsed.payload.exitCode,
    })
    server.publish(
      runnerLogsTopic(socket.data.runnerId, parsed.payload.sessionId),
      JSON.stringify({
        type: "log-end",
        payload: parsed.payload,
        publishedAt: Date.now(),
      })
    )
    return
  }
}

export function handleRunnerClose(
  socket: Bun.ServerWebSocket<SocketData>,
  hostRuntime: HostRuntimeMap,
  server: Bun.Server<SocketData>
) {
  void handleRunnerCloseAsync(socket, hostRuntime, server)
}

async function handleRunnerCloseAsync(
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
  await runnerRepository.updateLastSeen(
    socket.data.hostId,
    socket.data.runnerId,
    "runner.disconnected"
  )
  socket.unsubscribe(runnerCommandsTopic(socket.data.runnerId))
  if (socket.data.swarmId) {
    socket.unsubscribe(swarmCommandsTopic(socket.data.swarmId))
  }
  publishDashboard(server, hostRuntime, {
    type: "runner-disconnected",
    hostId: socket.data.hostId,
    runnerId: socket.data.runnerId,
  })
  publishRunnerEvent(server, socket.data.runnerId, "events", {
    type: "runner.disconnected",
    hostId: socket.data.hostId,
    runnerId: socket.data.runnerId,
  })
}
