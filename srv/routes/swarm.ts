import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"
import { ensureOperator } from "../auth/session"
import { hostRepository } from "../db/hosts"
import {
  Swarm,
  swarmRepository,
} from "../db/swarm"
import { docker } from "../docker"

import { initDockerSwarm } from "../ssh-bootstrap"
import type { AppContext, RouteMap, RoutedRequest } from "./types"

function swarmManagerAddr(advertiseAddr: string | null) {
  const value = advertiseAddr?.trim() || ""
  if (!value) {
    return null
  }

  if (value.startsWith("[") || value.includes(":")) {
    return value
  }

  return `${value}:2377`
}

function toSwarmResponse(swarm: Swarm) {
  return {
    id: swarm.id,
    managerHostId: swarm.readManagerHostId(),
    swarmId: swarm.readSwarmId(),
    advertiseAddr: swarm.readAdvertiseAddr(),
    workerToken: swarm.readWorkerToken(),
    managerToken: swarm.readManagerToken(),
    createdAt: swarm.created_at,
    updatedAt: swarm.updated_at,
  }
}

export function registerSwarmRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/swarm/init"] = {
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN()
      }

      try {
        const body = (await request.json()) as {
          hostId?: string
          advertiseAddr?: string | null
          sshUser?: string | null
        }
        const hostId = body.hostId?.trim()
        if (!hostId) {
          return Response.json(
            { ok: false, error: "hostId is required" },
            { status: 400 }
          )
        }

        const host = await hostRepository.get(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const swarm = await initDockerSwarm(
          {
            host,
            user: body.sshUser?.trim() || "root",
            timeoutMs: 30_000,
          },
          body.advertiseAddr?.trim() || host.ip
        )

        const record = await swarmRepository.create({
          managerHostId: host.id,
          swarmId: swarm.swarmId,
          advertiseAddr: body.advertiseAddr?.trim() || host.ip,
          workerToken: swarm.workerToken,
          managerToken: swarm.managerToken,
        })

        await ctx.publishDashboard({ type: "swarm-created", id: record?.id ?? null })
        return Response.json({
          ok: true,
          swarm: record ? toSwarmResponse(record) : null,
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to initialize swarm",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/swarms"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      return Response.json({
        swarms: (await swarmRepository.list()).map(toSwarmResponse),
      })
    },
  }

  app["/api/swarm/:id"] = {
    DELETE: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN()
      }

      const deleted = await swarmRepository.remove(request.params.id)
      if (!deleted) {
        return Response.json({ ok: false, error: "Swarm not found" }, { status: 404 })
      }

      await ctx.publishDashboard({ type: "swarm-deleted", id: request.params.id })
      return Response.json({ ok: true })
    },
  }

  app["/api/swarm/:id/join-host"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN()
      }

      try {
        const swarm = await swarmRepository.get(request.params.id)
        if (!swarm) {
          return Response.json({ ok: false, error: "Swarm not found" }, { status: 404 })
        }

        const body = (await request.json()) as { hostId?: string }
        const hostId = body.hostId?.trim() || ""
        if (!hostId) {
          return Response.json({ ok: false, error: "hostId is required" }, { status: 400 })
        }

        const host = await hostRepository.get(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const managerAddr = swarmManagerAddr(swarm.readAdvertiseAddr())
        if (!swarm.readWorkerToken() || !managerAddr) {
          return Response.json(
            { ok: false, error: "Swarm is missing worker token or manager address" },
            { status: 400 }
          )
        }

        const result = await ctx.dispatchCommand(
          hostId,
          docker.swarm.join(swarm.readWorkerToken()!, managerAddr)
        )
        return Response.json({ ok: true, swarm: toSwarmResponse(swarm), host, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to join swarm",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/swarm/:id/leave-host"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN()
      }

      try {
        const swarm = await swarmRepository.get(request.params.id)
        if (!swarm) {
          return Response.json({ ok: false, error: "Swarm not found" }, { status: 404 })
        }

        const body = (await request.json()) as {
          hostId?: string
          force?: boolean
        }
        const hostId = body.hostId?.trim() || ""
        if (!hostId) {
          return Response.json({ ok: false, error: "hostId is required" }, { status: 400 })
        }

        const host = await hostRepository.get(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const result = await ctx.dispatchCommand(
          hostId,
          docker.swarm.leave(Boolean(body.force))
        )
        return Response.json({ ok: true, swarm: toSwarmResponse(swarm), host, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to leave swarm",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/swarm/:id/host-status"] = {
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const swarm = await swarmRepository.get(request.params.id)
        if (!swarm) {
          return Response.json({ ok: false, error: "Swarm not found" }, { status: 404 })
        }

        const url = new URL(request.url)
        const hostId = url.searchParams.get("hostId")?.trim() || ""
        if (!hostId) {
          return Response.json({ ok: false, error: "hostId is required" }, { status: 400 })
        }

        const host = await hostRepository.get(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const result = await ctx.dispatchCommand(hostId, docker.swarm.status())
        return Response.json({ ok: true, swarm: toSwarmResponse(swarm), host, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Unable to inspect swarm status",
          },
          { status: 400 }
        )
      }
    },
  }
}
