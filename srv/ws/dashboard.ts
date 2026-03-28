import { ensureOperator } from "../auth/session"
import { hostSnapshot } from "../runtime/state"
import type { HostRuntimeMap, SocketData } from "../routes/types"

function snapshotPayload(
  hostRuntime: HostRuntimeMap,
  localHostId: string,
  event?: unknown
) {
  return JSON.stringify({
    type: "snapshot",
    payload: {
      hosts: hostSnapshot(hostRuntime, localHostId),
      generatedAt: Date.now(),
    },
    event,
  })
}

export function handleDashboardUpgrade(
  request: Request,
  server: Bun.Server<SocketData>
) {
  if (!ensureOperator(request)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  if (server.upgrade(request, { data: { kind: "dashboard" } })) {
    return new Response(null)
  }

  return Response.json(
    { ok: false, error: "Unable to upgrade dashboard websocket" },
    { status: 400 }
  )
}

export function handleDashboardOpen(
  socket: Bun.ServerWebSocket<SocketData>,
  hostRuntime: HostRuntimeMap,
  localHostId: string
) {
  socket.subscribe("dashboard")
  socket.send(snapshotPayload(hostRuntime, localHostId))
}

export function handleDashboardMessage() { }
