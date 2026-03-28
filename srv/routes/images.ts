import { getHost, recordActivity } from "../db/db"
import { docker } from "../docker"
import { ensureOperator } from "../auth/session"

import { flattenRuntimeImages } from "../runtime/state"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

export function registerImagesRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/images"] = (request: Request) => {
    if (!ensureOperator(request)) {
      return UNAUTHORIZED()
    }

    const images = flattenRuntimeImages(ctx.hostRuntime, ctx.localHostId)
    return Response.json({
      images,
      summary: {
        total: images.length,
        dangling: images.filter((image) => image.dangling).length,
        hosts: new Set(images.map((image) => image.hostId)).size,
        containers: images.reduce((sum, image) => sum + image.containers, 0),
      },
      generatedAt: Date.now(),
    })
  }

  app["/api/images/:hostId"] = {
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const images = flattenRuntimeImages(ctx.hostRuntime, ctx.localHostId).filter(
        (image) => image.hostId === request.params.hostId
      )
      return Response.json({
        hostId: request.params.hostId,
        images,
        summary: {
          total: images.length,
          dangling: images.filter((image) => image.dangling).length,
          containers: images.reduce((sum, image) => sum + image.containers, 0),
        },
      })
    },
  }

  app["/api/images/pull"] = {
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          hostId?: string
          image?: string
        }
        const hostId = body.hostId?.trim() || ""
        const image = body.image?.trim() || ""
        if (!hostId || !image) {
          return Response.json(
            { ok: false, error: "Missing hostId or image" },
            { status: 400 }
          )
        }

        const host = getHost(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const result = await ctx.dispatchCommand(hostId, docker.images.pull(image))
        recordActivity("image.pulled", { image }, hostId)
        return Response.json({ ok: true, host, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to pull image",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/images/remove"] = {
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          hostId?: string
          ref?: string
          force?: boolean
        }
        const hostId = body.hostId?.trim() || ""
        const ref = body.ref?.trim() || ""
        if (!hostId || !ref) {
          return Response.json(
            { ok: false, error: "Missing hostId or ref" },
            { status: 400 }
          )
        }

        const host = getHost(hostId)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const result = await ctx.dispatchCommand(
          hostId,
          docker.images.remove(ref, Boolean(body.force))
        )
        recordActivity("image.removed", { ref, force: Boolean(body.force) }, hostId)
        return Response.json({ ok: true, host, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to remove image",
          },
          { status: 400 }
        )
      }
    },
  }
}
