import { ensureOperator } from "../auth/session"
import { json, unauthorized } from "../http/response"
import { flattenRuntimeNetworks } from "../runtime/state"
import type { AppContext, RouteMap } from "./types"

export function registerNetworksRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/networks"] = (request: Request) => {
    if (!ensureOperator(request)) {
      return unauthorized()
    }

    const networks = flattenRuntimeNetworks(ctx.hostRuntime, ctx.localHostId)
    return json({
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
