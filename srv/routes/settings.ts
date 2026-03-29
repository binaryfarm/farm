import { logActivity } from "../db/db"
import { controlPlaneStateRepository } from "../db/system"
import { ensureOperator, operatorUsername } from "../auth/session"
import { getOrgEmailDomain, normalizeEmailDomain, setOidcSettings, setOrgEmailDomain } from "../auth/config"

import { buildSettingsSnapshot } from "../settings/snapshot"
import type { AppContext, RouteMap } from "./types"
import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"

export function registerSettingsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/settings"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const origin = new URL(request.url).origin
      return Response.json({
        settings: buildSettingsSnapshot(origin, ctx.localHostId),
        generatedAt: Date.now(),
      })
    },
    PATCH: async (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      if (!ctx.isAdminOperator(request)) {
        return FORBIDDEN("Admin access required")
      }

      const origin = new URL(request.url).origin
      try {
        const body = (await request.json().catch(() => ({}))) as {
          managementPlaneUrl?: string
          clusterName?: string
          orgEmailDomain?: string | null
          oidc?: {
            enabled?: boolean
            issuer?: string
            clientId?: string
            clientSecret?: string | null
            scopes?: string
          }
        }

        const managementPlaneUrl =
          body.managementPlaneUrl === undefined
            ? undefined
            : body.managementPlaneUrl.trim()
        const clusterName =
          body.clusterName === undefined ? undefined : body.clusterName.trim()
        const orgEmailDomain =
          body.orgEmailDomain === undefined
            ? undefined
            : normalizeEmailDomain(body.orgEmailDomain)
        const oidc = body.oidc

        if (
          managementPlaneUrl === undefined &&
          clusterName === undefined &&
          orgEmailDomain === undefined &&
          oidc === undefined
        ) {
          return Response.json({ ok: false, error: "No settings provided" }, { status: 400 })
        }

        if (managementPlaneUrl !== undefined) {
          if (!managementPlaneUrl) {
            return Response.json(
              { ok: false, error: "managementPlaneUrl cannot be empty" },
              { status: 400 }
            )
          }

          const parsed = new URL(managementPlaneUrl)
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return Response.json(
              { ok: false, error: "managementPlaneUrl must use http or https" },
              { status: 400 }
            )
          }

          if (parsed.username || parsed.password) {
            return Response.json(
              {
                ok: false,
                error: "managementPlaneUrl cannot include credentials",
              },
              { status: 400 }
            )
          }

          controlPlaneStateRepository.set("management_plane_url", managementPlaneUrl)
        }

        if (clusterName !== undefined) {
          if (!clusterName) {
            return Response.json(
              { ok: false, error: "clusterName cannot be empty" },
              { status: 400 }
            )
          }

          controlPlaneStateRepository.set("cluster_name", clusterName)
        }

        if (orgEmailDomain !== undefined) {
          setOrgEmailDomain(orgEmailDomain)
        }

        if (oidc !== undefined) {
          if (oidc.issuer !== undefined && oidc.issuer.trim()) {
            const parsedIssuer = new URL(oidc.issuer)
            if (parsedIssuer.protocol !== "http:" && parsedIssuer.protocol !== "https:") {
              return Response.json(
                { ok: false, error: "OIDC issuer must use http or https" },
                { status: 400 }
              )
            }
          }

          setOidcSettings({
            enabled: oidc.enabled,
            issuer: oidc.issuer,
            clientId: oidc.clientId,
            clientSecret: oidc.clientSecret,
            scopes: oidc.scopes,
          })
        }

        logActivity({
          eventType: "settings.updated",
          detail: {
            changedBy: operatorUsername(request),
            managementPlaneUrl:
              managementPlaneUrl ?? controlPlaneStateRepository.get("management_plane_url"),
            clusterName: clusterName ?? controlPlaneStateRepository.get("cluster_name"),
            orgEmailDomain:
              orgEmailDomain === undefined ? getOrgEmailDomain() : orgEmailDomain,
            oidcEnabled: oidc?.enabled,
            oidcIssuer: oidc?.issuer,
            oidcClientId: oidc?.clientId,
          },
        })

        return Response.json({
          ok: true,
          settings: buildSettingsSnapshot(origin, ctx.localHostId),
        })
      } catch (error) {
        return Response.json(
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
