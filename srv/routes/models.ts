import {
  createManagedModel,
  deleteManagedModel,
  getManagedModel,
  listManagedModels,
  updateManagedModel,
} from "../db/db"
import { ensureOperator } from "../auth/session"

import {
  hostRefMap,
  inferModelsFromApps,
  toManagedModelResponse,
} from "../runtime/state"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"

export function registerModelsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/models"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
      const models = listManagedModels().map((model) =>
        toManagedModelResponse(model, refs)
      )
      const inferredModels = inferModelsFromApps(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        models,
        inferredModels,
        summary: {
          total: models.length,
          inferred: inferredModels.length,
          hosts: new Set(
            [...models, ...inferredModels]
              .map((model) => model.hostId)
              .filter(Boolean)
          ).size,
        },
        generatedAt: Date.now(),
      })
    },
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      if (!ctx.isAdminOperator(request)) {
        return FORBIDDEN("Admin access required")
      }

      try {
        const body = (await request.json()) as {
          id?: string
          name: string
          provider?: string | null
          endpoint?: string | null
          hostId?: string | null
          appId?: string | null
          stackId?: string | null
          source?: string | null
        }
        if (!body.name?.trim()) {
          return Response.json(
            { ok: false, error: "Missing model name" },
            { status: 400 }
          )
        }

        const model = createManagedModel(body)
        const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          model: model ? toManagedModelResponse(model, refs) : null,
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create model",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/models/:id"] = {
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const model = getManagedModel(request.params.id)
      if (!model) {
        return Response.json({ ok: false, error: "Model not found" }, { status: 404 })
      }

      const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({ model: toManagedModelResponse(model, refs) })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      if (!ctx.isAdminOperator(request)) {
        return FORBIDDEN("Admin access required")
      }

      try {
        const body = (await request.json()) as {
          name?: string
          provider?: string | null
          endpoint?: string | null
          hostId?: string | null
          appId?: string | null
          stackId?: string | null
          source?: string | null
        }
        const model = updateManagedModel(request.params.id, body)
        if (!model) {
          return Response.json({ ok: false, error: "Model not found" }, { status: 404 })
        }

        const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({ ok: true, model: toManagedModelResponse(model, refs) })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to update model",
          },
          { status: 400 }
        )
      }
    },
    DELETE: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      if (!ctx.isAdminOperator(request)) {
        return FORBIDDEN("Admin access required")
      }

      const deleted = deleteManagedModel(request.params.id)
      if (!deleted) {
        return Response.json({ ok: false, error: "Model not found" }, { status: 404 })
      }

      return Response.json({ ok: true })
    },
  }
}
