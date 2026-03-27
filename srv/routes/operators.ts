import {
  listActivity,
  listOperators,
} from "../db/db"
import { ensureOperator } from "../auth/session"
import { json, unauthorized } from "../http/response"
import { runnerSnapshot } from "../runtime/state"
import type { AppContext, RouteMap } from "./types"

export function registerOperatorsRoutes(app: RouteMap, ctx: AppContext) {

  app["/api/runners"] = (request: Request) => {
    if (!ensureOperator(request)) {
      return unauthorized()
    }

    return json({ runners: runnerSnapshot(ctx.hostRuntime, ctx.localHostId) })
  }

  app["/api/operators"] = (request: Request) => {
    if (!ensureOperator(request)) {
      return unauthorized()
    }

    return json({ operators: listOperators() })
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
