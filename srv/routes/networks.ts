import { UNAUTHORIZED } from "srv/auth/response"
import { ensureOperator } from "../auth/session"

import { flattenRuntimeNetworks } from "../runtime/state"
import type { AppContext, RouteMap } from "./types"

export function registerNetworksRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/networks"] = async (request: Request) => {
    if (!(await ensureOperator(request))) {
      return UNAUTHORIZED()
    }

    const networks = await flattenRuntimeNetworks(ctx.hostRuntime, ctx.localHostId)
    return Response.json({
      networks,
      summary: {
        total: networks.length,
        bridges: networks.filter((network) => network.driver === "bridge").length,
        hosts: new Set(networks.map((network) => network.hostId)).size,
      },
      generatedAt: Date.now(),
    })
  }
}
