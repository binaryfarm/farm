import { randomUUID } from "node:crypto"

import {
  deleteSessionsForUser,
  getOperatorById,
  insertOperator,
  listActivity,
  listOperators,
  recordActivity,
  updateOperatorPassword,
} from "../db/db"
import { ensureOperator, operatorUsername } from "../auth/session"
import { emailMatchesOrgDomain, getOrgEmailDomain, normalizeOperatorEmail } from "../auth/config"
import { hashSecret } from "../security"
import { forbidden, json, unauthorized } from "../http/response"
import { runnerSnapshot } from "../runtime/state"
import type { AppContext, RouteMap, RoutedRequest } from "./types"

function validatePassword(password: string) {
  return password.trim().length >= 10
}

export function registerOperatorsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/runners"] = (request: Request) => {
    if (!ensureOperator(request)) {
      return unauthorized()
    }

    return json({ runners: runnerSnapshot(ctx.hostRuntime, ctx.localHostId) })
  }

  app["/api/operators"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      return json({ operators: listOperators() })
    },
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      if (!ctx.isAdminOperator(request)) {
        return forbidden("Admin access required")
      }

      try {
        const body = (await request.json()) as {
          username?: string
          email?: string
          password?: string
          role?: string
        }
        const username = body.username?.trim() || ""
        const email = normalizeOperatorEmail(body.email)
        const password = body.password ?? ""
        const role = body.role === "admin" ? "admin" : "operator"
        const orgEmailDomain = getOrgEmailDomain()

        if (!username || !email || !password) {
          return json(
            { ok: false, error: "username, email, and password are required" },
            { status: 400 }
          )
        }

        if (!orgEmailDomain) {
          return json(
            { ok: false, error: "Configure the org email domain first" },
            { status: 400 }
          )
        }

        if (!emailMatchesOrgDomain(email)) {
          return json(
            {
              ok: false,
              error: `Operator email must match @${orgEmailDomain}`,
            },
            { status: 400 }
          )
        }

        if (!validatePassword(password)) {
          return json(
            {
              ok: false,
              error: "Password must be at least 10 characters long",
            },
            { status: 400 }
          )
        }

        const operator = insertOperator({
          id: `operator-${randomUUID()}`,
          username,
          email,
          passwordHash: hashSecret(password),
          role,
          localAuthEnabled: true,
          mustChangePassword: true,
          now: Date.now(),
        })

        recordActivity("operator.created", {
          operatorId: operator?.id ?? null,
          username,
          email,
          role,
          createdBy: operatorUsername(request),
        })

        return json({ ok: true, operator })
      } catch (error) {
        return json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create operator",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/operators/:id/password"] = {
    POST: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      if (!ctx.isAdminOperator(request)) {
        return forbidden("Admin access required")
      }

      const existing = getOperatorById(request.params.id)
      if (!existing) {
        return json({ ok: false, error: "Operator not found" }, { status: 404 })
      }

      try {
        const body = (await request.json()) as {
          password?: string
          mustChangePassword?: boolean
        }
        const password = body.password ?? ""
        const mustChangePassword = body.mustChangePassword !== false

        if (!validatePassword(password)) {
          return json(
            {
              ok: false,
              error: "Password must be at least 10 characters long",
            },
            { status: 400 }
          )
        }

        const operator = updateOperatorPassword(
          existing.id,
          hashSecret(password),
          mustChangePassword,
          Date.now()
        )
        deleteSessionsForUser(existing.id)

        recordActivity("operator.password_set", {
          operatorId: existing.id,
          username: existing.username,
          changedBy: operatorUsername(request),
          mustChangePassword,
        })

        return json({ ok: true, operator })
      } catch (error) {
        return json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to set password",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/activity"] = (request: Request) => {
    if (!ensureOperator(request)) {
      return unauthorized()
    }

    const url = new URL(request.url)
    const limit = Number(url.searchParams.get("limit") || 100)
    return json({
      activity: listActivity(
        Number.isFinite(limit) ? Math.max(1, Math.min(limit, 500)) : 100
      ),
    })
  }
}
