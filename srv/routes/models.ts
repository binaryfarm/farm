import { ensureOperator } from "../auth/session"
import { mlModelRepository } from "../db/models"
import type { AppContext, RouteMap } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

function methodNotAllowed() {
  return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 })
}

function normalizeText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function normalizeModelString(value: string) {
  return value.trim()
}

export function registerModelsRoutes(app: RouteMap, _ctx: AppContext) {
  app["/api/models"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const storedModels = await mlModelRepository.list()
      return Response.json({
        storedModels: storedModels.map((model) => ({
          id: model.id,
          name: model.name,
          modelString: model.readModelString(),
          quant: model.readQuant(),
          reference: model.readReference(),
          createdAt: model.created_at,
          updatedAt: model.updated_at,
        })),
        summary: {
          stored: storedModels.length,
        },
        generatedAt: Date.now(),
      })
    },
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as Record<string, unknown>
        const rawModelString = normalizeText(body.modelString)
        const quant = normalizeText(body.quant)
        const name = normalizeText(body.name)
        const refetch = body.refetch === true

        if (!name) {
          return Response.json(
            { ok: false, error: "Model name is required" },
            { status: 400 }
          )
        }

        if (!rawModelString) {
          return Response.json(
            { ok: false, error: "Model string is required" },
            { status: 400 }
          )
        }

        const modelString = normalizeModelString(rawModelString)
        const existing = await mlModelRepository.findByName(name)
        const model =
          refetch && existing
            ? await mlModelRepository.updateModel(existing.id, {
                name,
                modelString,
                quant,
              })
            : await mlModelRepository.create({
                name,
                modelString,
                quant,
              })

        return Response.json({
          ok: true,
          model: model
            ? {
                id: model.id,
                name: model.name,
                modelString: model.readModelString(),
                quant: model.readQuant(),
                reference: model.readReference(),
                createdAt: model.created_at,
                updatedAt: model.updated_at,
              }
            : null,
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to create model",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/models/:id"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      return methodNotAllowed()
    },
    PATCH: async () => methodNotAllowed(),
    DELETE: async (request: Request & { params?: { id?: string } }) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const id = request.params?.id?.trim() || ""
      if (!id) {
        return Response.json({ ok: false, error: "Model id is required" }, { status: 400 })
      }

      const deleted = await mlModelRepository.remove(id)
      if (!deleted) {
        return Response.json({ ok: false, error: "Model not found" }, { status: 404 })
      }

      return Response.json({ ok: true })
    },
  }
}
