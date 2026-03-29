import { ensureOperator } from "srv/auth/session"
import type { AppContext, RouteMap } from "./types"

import { hostSnapshot } from "srv/runtime/state"
import { managedAppRepository } from "srv/db/apps"
import { managedStackRepository } from "srv/db/stacks"
import { UNAUTHORIZED } from "srv/auth/response"

export function registerSystemRoutes(app: RouteMap, ctx: AppContext) {
    app["/api/health"] = async (request: Request) => {
        if (!(await ensureOperator(request))) {
            return UNAUTHORIZED()
        }

        const hosts = await hostSnapshot(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
            ok: true,
            hosts: hosts.length,
            runnersOnline: hosts.filter((host) => host.runtime?.online).length,
            managedApps: (await managedAppRepository.summary()).total,
            managedStacks: (await managedStackRepository.summary()).total,
        })
    }
}
