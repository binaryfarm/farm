import os from "node:os"

import { ensureHost, listPersistedRunners, resolveSecretEnv } from "./db/db"
import type { DockerCommand, HostToRunnerMessage } from "./docker"
import {
  executeLocalDockerCommand,
  readLocalRuntimeSnapshot,
} from "./runtime/local"
import { hostSnapshot, type HostRuntimeState } from "./runtime/state"
import { html, json } from "./http/response"
import { operatorRole } from "./auth/session"
import { handleDashboardMessage, handleDashboardOpen, handleDashboardUpgrade } from "./ws/dashboard"
import {
  handleRunnerClose,
  handleRunnerMessage,
  handleRunnerUpgrade,
} from "./ws/runner"
import { registerAppsRoutes } from "./routes/apps"
import { registerAuthRoutes } from "./routes/auth"
import { registerCatalogRoutes } from "./routes/catalog"
import { registerHostsRoutes } from "./routes/hosts"
import { registerImagesRoutes } from "./routes/images"
import { registerModelsRoutes } from "./routes/models"
import { registerNetworksRoutes } from "./routes/networks"
import { registerOperatorsRoutes } from "./routes/operators"
import { registerSecretsRoutes } from "./routes/secrets"
import { registerSettingsRoutes } from "./routes/settings"
import { registerStacksRoutes } from "./routes/stacks"
import { registerSwarmRoutes } from "./routes/swarm"
import type {
  AppContext,
  PendingCommandsMap,
  RouteMap,
  SocketData,
} from "./routes/types"
import { registerVolumesRoutes } from "./routes/volumes"
import { registerSystemRoutes } from "./routes/system"
import { handleRegistryRequest, registerRegistryRoutes } from "./registry/registry"

const port = Number(process.env.PORT || 3000)
const localHostId = process.env.BINARY_FARM_LOCAL_HOST_ID || "local"

function isAdminOperator(request: Request) {
  return operatorRole(request) === "admin"
}

function requestIsSecure(request: Request) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.trim()
  if (forwardedProto) {
    return forwardedProto === "https"
  }

  return new URL(request.url).protocol === "https:"
}

function serializeCookie(
  name: string,
  value: string,
  options: {
    httpOnly?: boolean
    secure?: boolean
    sameSite?: "Strict" | "Lax" | "None"
    maxAge?: number
    path?: string
  } = {}
) {
  const parts = [`${name}=${encodeURIComponent(value)}`]
  parts.push(`Path=${options.path ?? "/"}`)
  if (typeof options.maxAge === "number") {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`)
  }
  if (options.httpOnly) {
    parts.push("HttpOnly")
  }
  if (options.secure) {
    parts.push("Secure")
  }
  parts.push(`SameSite=${options.sameSite ?? "Strict"}`)
  return parts.join("; ")
}

function primaryLocalIp() {
  const interfaces = os.networkInterfaces()
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        return entry.address
      }
    }
  }

  return "127.0.0.1"
}

ensureHost({
  id: localHostId,
  name: process.env.BINARY_FARM_LOCAL_HOSTNAME || os.hostname(),
  ip: process.env.BINARY_FARM_LOCAL_IP || primaryLocalIp(),
})

const hostRuntime = new Map<string, HostRuntimeState>(
  listPersistedRunners().map((runner) => [
    runner.hostId,
    {
      hostId: runner.hostId,
      runnerId: runner.id,
      hostname: runner.hostname,
      platform: runner.platform,
      version: runner.version,
      connectedAt: runner.connectedAt ?? runner.enrolledAt,
      lastSeenAt: runner.lastSeenAt ?? runner.enrolledAt,
      telemetry: runner.telemetry,
      inventory: runner.inventory,
      socket: null,
      transport: "runner",
    },
  ])
)

const pendingCommands: PendingCommandsMap = new Map()
let localRuntimeRefreshInFlight: Promise<void> | null = null

const appShellHtml = await Bun.file("./dist/index.html").text()

async function refreshLocalRuntimeState() {
  if (localRuntimeRefreshInFlight) {
    return localRuntimeRefreshInFlight
  }

  localRuntimeRefreshInFlight = (async () => {
    try {
      const snapshot = await readLocalRuntimeSnapshot()
      const now = Date.now()
      const current = hostRuntime.get(localHostId)
      if (current?.socket && current.runnerId) {
        return
      }

      const runtime = snapshot.inventory.runtime
      if (runtime === "unknown") {
        if (current?.transport === "local") {
          hostRuntime.delete(localHostId)
        }
        return
      }

      hostRuntime.set(localHostId, {
        hostId: localHostId,
        runnerId: null,
        hostname: snapshot.hostname,
        platform: snapshot.platform,
        version: snapshot.version,
        connectedAt: current?.connectedAt ?? now,
        lastSeenAt: now,
        telemetry: snapshot.telemetry,
        inventory: snapshot.inventory,
        socket: null,
        transport: "local",
      })
    } finally {
      localRuntimeRefreshInFlight = null
    }
  })()

  return localRuntimeRefreshInFlight
}

await refreshLocalRuntimeState().catch((error) => {
  console.warn("[binary-farm] Unable to snapshot local runtime:", error)
})

setInterval(() => {
  void refreshLocalRuntimeState().catch((error) => {
    console.warn("[binary-farm] Unable to refresh local runtime:", error)
  })
}, 15_000)

async function dispatchCommand(hostId: string, command: DockerCommand) {
  const runtime = hostRuntime.get(hostId)
  if (hostId === localHostId && (!runtime?.socket || !runtime?.runnerId)) {
    const result = await executeLocalDockerCommand(command)
    await refreshLocalRuntimeState().catch(() => { })
    return result
  }

  if (!runtime?.socket || !runtime.runnerId) {
    throw new Error("Host runner is offline")
  }

  const requestId = crypto.randomUUID()
  const message: HostToRunnerMessage = {
    type: "command",
    payload: { requestId, command },
  }
  runtime.socket.send(JSON.stringify(message))

  return await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingCommands.delete(requestId)
      reject(new Error("Command timed out"))
    }, 15_000)

    pendingCommands.set(requestId, {
      hostId,
      resolve: (value) => {
        clearTimeout(timeout)
        resolve(value)
      },
      reject: (reason) => {
        clearTimeout(timeout)
        reject(reason)
      },
    })
  })
}

function resolveCommandSecrets(command: DockerCommand): DockerCommand {
  if (command.kind === "containers.deploy") {
    return {
      ...command,
      spec: {
        ...command.spec,
        resolvedEnv: {
          ...(command.spec.env ?? {}),
          ...resolveSecretEnv(command.spec.secretEnv),
          ...(command.spec.resolvedEnv ?? {}),
        },
      },
    }
  }

  if (command.kind === "stacks.deploy") {
    return {
      ...command,
      spec: {
        ...command.spec,
        resolvedEnv: {
          ...(command.spec.env ?? {}),
          ...resolveSecretEnv(command.spec.secretEnv),
          ...(command.spec.resolvedEnv ?? {}),
        },
      },
    }
  }

  return command
}

let server: Bun.Server<SocketData>

function publishDashboard(event?: unknown) {
  server.publish(
    "dashboard",
    JSON.stringify({
      type: "snapshot",
      payload: {
        hosts: hostSnapshot(hostRuntime, localHostId),
        generatedAt: Date.now(),
      },
      event,
    })
  )
}

const routes: RouteMap = {
  "/": () => html(appShellHtml),
}

const ctx: AppContext = {
  hostRuntime,
  pendingCommands,
  publishDashboard,
  dispatchCommand,
  resolveCommandSecrets,
  localHostId,
  isAdminOperator,
  requestIsSecure,
  serializeCookie,
}

registerAuthRoutes(routes, ctx)
registerCatalogRoutes(routes, ctx)
registerHostsRoutes(routes, ctx)
registerAppsRoutes(routes, ctx)
registerStacksRoutes(routes, ctx)
registerSecretsRoutes(routes, ctx)
registerModelsRoutes(routes, ctx)
registerImagesRoutes(routes, ctx)
registerVolumesRoutes(routes, ctx)
registerNetworksRoutes(routes, ctx)
registerSettingsRoutes(routes, ctx)
registerOperatorsRoutes(routes, ctx)
registerSystemRoutes(routes, ctx)
registerSwarmRoutes(routes, ctx)
registerRegistryRoutes(routes, ctx)
server = Bun.serve<SocketData>({
  port,
  development: true, // TODO: Needs to be set by env
  routes,
  async fetch(request, server) {
    const url = new URL(request.url)

    if (url.pathname === "/v2" || url.pathname.startsWith("/v2/")) {
      const response = await handleRegistryRequest(request)
      if (response) {
        return response
      }
    }

    if (url.pathname === "/ws/runners") {
      return handleRunnerUpgrade(request, server, hostRuntime, pendingCommands)
    }

    if (url.pathname === "/ws/dashboard") {
      return handleDashboardUpgrade(request, server)
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ ok: false, error: "Not found" }, { status: 404 })
    }

    if (url.pathname !== "/") {
      const asset = Bun.file(`./dist${url.pathname}`)
      if (await asset.exists()) {
        return new Response(asset, {
          headers: {
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "cross-origin-resource-policy": "same-origin",
          },
        })
      }
    }

    return html(appShellHtml)
  },
  websocket: {
    open(socket) {
      if (socket.data.kind === "dashboard") {
        handleDashboardOpen(socket, hostRuntime, localHostId)
      }
    },
    message(socket, raw) {
      if (socket.data.kind === "dashboard") {
        handleDashboardMessage()
        return
      }

      handleRunnerMessage(socket, raw, hostRuntime, pendingCommands, server)
    },
    close(socket) {
      if (socket.data.kind === "runner") {
        handleRunnerClose(socket, hostRuntime, server)
      }
    },
  },
})
// TODO: needs to be set by env or use the ADDR const above.
console.log(`Binary Farm Bun host listening on http://localhost:${server.port}`)
