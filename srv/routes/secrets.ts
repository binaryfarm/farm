import {
  createSecret,
  deleteSecret,
  getSecret,
  listSecrets,
  updateSecret,
} from "../db/db"
import { json, unauthorized } from "../http/response"
import { ensureOperator } from "../auth/session"
import type { AppContext, RouteMap, RoutedRequest } from "./types"

function secretResponse(secret: {
  id: string
  name: string
  createdAt: number
  updatedAt: number
}) {
  return {
    id: secret.id,
    name: secret.name,
    createdAt: secret.createdAt,
    updatedAt: secret.updatedAt,
  }
}

export function registerSecretsRoutes(app: RouteMap, _ctx: AppContext) {
  app["/api/secrets"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      return json({
        secrets: listSecrets().map(secretResponse),
      })
    },
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      try {
        const body = (await request.json()) as {
          id?: string
          name: string
          value: string
        }
        if (!body.name?.trim() || body.value === undefined) {
          return json(
            { ok: false, error: "Missing secret name or value" },
            { status: 400 }
          )
        }

        const secret = createSecret(body)
        return json({
          ok: true,
          secret: secret ? secretResponse(secret) : null,
        })
      } catch (error) {
        return json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create secret",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/secrets/:id"] = {
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      const secret = getSecret(request.params.id)
      if (!secret) {
        return json({ ok: false, error: "Secret not found" }, { status: 404 })
      }

      return json({ secret: secretResponse(secret) })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      try {
        const body = (await request.json()) as {
          name: string
          value?: string
        }
        const secret = updateSecret(request.params.id, body)
        if (!secret) {
          return json({ ok: false, error: "Secret not found" }, { status: 404 })
        }

        return json({
          ok: true,
          secret: secretResponse(secret),
        })
      } catch (error) {
        return json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to update secret",
          },
          { status: 400 }
        )
      }
    },
    DELETE: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      const deleted = deleteSecret(request.params.id)
      if (!deleted) {
        return json({ ok: false, error: "Secret not found" }, { status: 404 })
      }

      return json({ ok: true })
    },
  }
}
