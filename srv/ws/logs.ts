import { ensureOperator } from "../auth/session"
import type { SocketData } from "../routes/types"
import { runnerLogsTopic } from "./runner"

export async function handleLogsUpgrade(
  request: Request,
  server: Bun.Server<SocketData>
) {
  if (!(await ensureOperator(request))) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  const url = new URL(request.url)
  const runnerId = url.searchParams.get("runnerId")?.trim() || ""
  const sessionId = url.searchParams.get("sessionId")?.trim() || ""
  if (!runnerId || !sessionId) {
    return Response.json(
      { ok: false, error: "runnerId and sessionId are required" },
      { status: 400 }
    )
  }

  const topic = runnerLogsTopic(runnerId, sessionId)
  if (server.upgrade(request, { data: { kind: "logs", topic } })) {
    return new Response(null)
  }

  return Response.json(
    { ok: false, error: "Unable to upgrade logs websocket" },
    { status: 400 }
  )
}

export function handleLogsOpen(socket: Bun.ServerWebSocket<SocketData>) {
  if (socket.data.kind !== "logs") {
    return
  }

  socket.subscribe(socket.data.topic)
}

export function handleLogsClose(socket: Bun.ServerWebSocket<SocketData>) {
  if (socket.data.kind !== "logs") {
    return
  }

  socket.unsubscribe(socket.data.topic)
}
