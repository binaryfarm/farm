import { hostRepository } from "../db/hosts"
import { logActivity } from "../db/db"
import { docker } from "../docker"
import { ensureOperator } from "../auth/session"

import { flattenRuntimeVolumes } from "../runtime/state"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

export function registerVolumesRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/volumes"] = async (request: Request) => {
    if (!(await ensureOperator(request))) {
      return UNAUTHORIZED()
    }

    const volumes = await flattenRuntimeVolumes(ctx.hostRuntime, ctx.localHostId)
    return Response.json({
      volumes,
      summary: {
        total: volumes.length,
        attached: volumes.filter((volume) => !volume.dangling).length,
        unused: volumes.filter((volume) => volume.dangling).length,
        nfs: volumes.filter((volume) => volume.driver.includes("nfs")).length,
        hosts: new Set(volumes.map((volume) => volume.hostId)).size,
      },
      generatedAt: Date.now(),
    })
  }

  app["/api/volumes/:hostId"] = {
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const volumes = (await flattenRuntimeVolumes(ctx.hostRuntime, ctx.localHostId)).filter(
        (volume) => volume.hostId === request.params.hostId
      )
      return Response.json({
        hostId: request.params.hostId,
        volumes,
        summary: {
          total: volumes.length,
          attached: volumes.filter((volume) => !volume.dangling).length,
          unused: volumes.filter((volume) => volume.dangling).length,
          nfs: volumes.filter((volume) => volume.driver.includes("nfs")).length,
        },
      })
    },
  }

  app["/api/volumes/remove"] = {
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          hostId?: string
          name?: string
          force?: boolean
        }
        const hostId = body.hostId?.trim() || ""
        const name = body.name?.trim() || ""
        if (!hostId || !name) {
          return Response.json(
            { ok: false, error: "Missing hostId or name" },
            { status: 400 }
          )
        }

        const host = await hostRepository.get(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const result = await ctx.dispatchCommand(
          hostId,
          docker.volumes.remove(name, Boolean(body.force))
        )
        logActivity({
          eventType: "volume.removed",
          detail: { name, force: Boolean(body.force) },
          hostId,
        })
        return Response.json({ ok: true, host, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to remove volume",
          },
          { status: 400 }
        )
      }
    },
  }
}
