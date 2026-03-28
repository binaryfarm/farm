import { ensureOperator } from "srv/auth/session"
import type { AppContext, RouteMap } from "./types"

import { hostSnapshot } from "srv/runtime/state"
import { listManagedAppsSummary, listManagedStacksSummary } from "srv/db/db"
import { UNAUTHORIZED } from "srv/auth/response"

export function registerSystemRoutes(app: RouteMap, ctx: AppContext) {
    app["/api/health"] = (request: Request) => {
        if (!ensureOperator(request)) {
            return UNAUTHORIZED()
        }

        const hosts = hostSnapshot(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
            ok: true,
            hosts: hosts.length,
            runnersOnline: hosts.filter((host) => host.runtime?.online).length,
            managedApps: listManagedAppsSummary().total,
            managedStacks: listManagedStacksSummary().total,
        })
    }
}