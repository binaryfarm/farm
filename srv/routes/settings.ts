import { getControlPlaneState, setControlPlaneState, recordActivity } from "../db/db"
import { ensureOperator, operatorUsername } from "../auth/session"
import { forbidden, json, unauthorized } from "../http/response"
import { buildSettingsSnapshot } from "../settings/snapshot"
import type { AppContext, RouteMap } from "./types"

export function registerSettingsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/settings"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      const origin = new URL(request.url).origin
      return json({
        settings: buildSettingsSnapshot(origin, ctx.localHostId),
        generatedAt: Date.now(),
      })
    },
    PATCH: async (request: Request) => {
      if (!ensureOperator(request)) {
        return unauthorized()
      }

      if (!ctx.isAdminOperator(request)) {
        return forbidden("Admin access required")
      }

      const origin = new URL(request.url).origin
      try {
        const body = (await request.json().catch(() => ({}))) as {
          managementPlaneUrl?: string
          clusterName?: string
        }

        const managementPlaneUrl =
          body.managementPlaneUrl === undefined
            ? undefined
            : body.managementPlaneUrl.trim()
        const clusterName =
          body.clusterName === undefined ? undefined : body.clusterName.trim()

        if (managementPlaneUrl === undefined && clusterName === undefined) {
          return json({ ok: false, error: "No settings provided" }, { status: 400 })
        }

        if (managementPlaneUrl !== undefined) {
          if (!managementPlaneUrl) {
            return json(
              { ok: false, error: "managementPlaneUrl cannot be empty" },
              { status: 400 }
            )
          }

          const parsed = new URL(managementPlaneUrl)
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return json(
              { ok: false, error: "managementPlaneUrl must use http or https" },
              { status: 400 }
            )
          }

          if (parsed.username || parsed.password) {
            return json(
              {
                ok: false,
                error: "managementPlaneUrl cannot include credentials",
              },
              { status: 400 }
            )
          }

          setControlPlaneState("management_plane_url", managementPlaneUrl)
        }

        if (clusterName !== undefined) {
          if (!clusterName) {
            return json(
              { ok: false, error: "clusterName cannot be empty" },
              { status: 400 }
            )
          }

          setControlPlaneState("cluster_name", clusterName)
        }

        recordActivity("settings.updated", {
          changedBy: operatorUsername(request),
          managementPlaneUrl:
            managementPlaneUrl ?? getControlPlaneState("management_plane_url"),
          clusterName: clusterName ?? getControlPlaneState("cluster_name"),
        })

        return json({
          ok: true,
          settings: buildSettingsSnapshot(origin, ctx.localHostId),
        })
      } catch (error) {
        return json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to update settings",
          },
          { status: 400 }
        )
      }
    },
  }
}
