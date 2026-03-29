import { randomUUID } from "node:crypto"

import { logActivity } from "../db/db"
import { activityLogRepository } from "../db/system"
import { normalizeOperatorRole, operatorRepository, sessionRepository } from "../db/users"
import { ensureOperator, operatorUsername } from "../auth/session"
import { emailMatchesOrgDomain, getOrgEmailDomain, normalizeOperatorEmail } from "../auth/config"
import { hashSecret } from "../security"
import { runnerSnapshot } from "../runtime/state"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"

function validatePassword(password: string) {
  return password.trim().length >= 10
}

function operatorResponse(operator: {
  id: string
  username: string
  email: string | null
  orgId: string | null
  role: string
  localAuthEnabled: boolean
  mustChangePassword: boolean
  createdAt: number
  lastLoginAt: number | null
}) {
  return {
    id: operator.id,
    username: operator.username,
    email: operator.email,
    orgId: operator.orgId,
    role: normalizeOperatorRole(operator.role),
    localAuthEnabled: operator.localAuthEnabled,
    mustChangePassword: operator.mustChangePassword,
    createdAt: operator.createdAt,
    lastLoginAt: operator.lastLoginAt,
  }
}

export function registerOperatorsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/runners"] = async (request: Request) => {
    if (!(await ensureOperator(request))) {
      return UNAUTHORIZED()
    }

    return Response.json({ runners: await runnerSnapshot(ctx.hostRuntime, ctx.localHostId) })
  }

  app["/api/operators"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      return Response.json({
        operators: (await operatorRepository.list()).map(operatorResponse),
      })
    },
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN("Admin access required")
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
        const orgEmailDomain = await getOrgEmailDomain()

        if (!username || !email || !password) {
          return Response.json(
            { ok: false, error: "username, email, and password are required" },
            { status: 400 }
          )
        }

        if (!orgEmailDomain) {
          return Response.json(
            { ok: false, error: "Configure the org email domain first" },
            { status: 400 }
          )
        }

        if (!(await emailMatchesOrgDomain(email))) {
          return Response.json(
            {
              ok: false,
              error: `Operator email must match @${orgEmailDomain}`,
            },
            { status: 400 }
          )
        }

        if (!validatePassword(password)) {
          return Response.json(
            {
              ok: false,
              error: "Password must be at least 10 characters long",
            },
            { status: 400 }
          )
        }

        const operator = await operatorRepository.create({
          id: `operator-${randomUUID()}`,
          username,
          email,
          passwordHash: hashSecret(password),
          role,
          localAuthEnabled: true,
          mustChangePassword: true,
          now: Date.now(),
        })

        await logActivity({
          eventType: "operator.created",
          detail: {
            operatorId: operator?.id ?? null,
            username,
            email,
            role,
            createdBy: await operatorUsername(request),
          },
        })

        return Response.json({
          ok: true,
          operator: operator ? operatorResponse(operator) : null,
        })
      } catch (error) {
        return Response.json(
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
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN("Admin access required")
      }

      const existing = await operatorRepository.get(request.params.id)
      if (!existing) {
        return Response.json({ ok: false, error: "Operator not found" }, { status: 404 })
      }

      try {
        const body = (await request.json()) as {
          password?: string
          mustChangePassword?: boolean
        }
        const password = body.password ?? ""
        const mustChangePassword = body.mustChangePassword !== false

        if (!validatePassword(password)) {
          return Response.json(
            {
              ok: false,
              error: "Password must be at least 10 characters long",
            },
            { status: 400 }
          )
        }

        const operator = await operatorRepository.updatePassword(
          existing.id,
          hashSecret(password),
          mustChangePassword,
          Date.now()
        )
        await sessionRepository.deleteByUser(existing.id)

        await logActivity({
          eventType: "operator.password_set",
          detail: {
            operatorId: existing.id,
            username: existing.username,
            changedBy: await operatorUsername(request),
            mustChangePassword,
          },
        })

        return Response.json({
          ok: true,
          operator: operator ? operatorResponse(operator) : null,
        })
      } catch (error) {
        return Response.json(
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

  app["/api/activity"] = async (request: Request) => {
    if (!(await ensureOperator(request))) {
      return UNAUTHORIZED()
    }

    const url = new URL(request.url)
    const limit = Number(url.searchParams.get("limit") || 100)
    return Response.json({
      activity: await activityLogRepository.listRecent(
        Number.isFinite(limit) ? Math.max(1, Math.min(limit, 500)) : 100
      ),
    })
  }
}
