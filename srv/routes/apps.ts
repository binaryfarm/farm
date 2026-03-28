import {
  createManagedApp,
  deleteManagedApp,
  getManagedApp,
  listManagedApps,
  listManagedAppsBySilos,
  listManagedAppsSummary,
  markManagedAppDeployment,
  updateManagedApp,
} from "../db/db"
import { docker } from "../docker"
import { parseManagedAppPayload } from "../http/parse"

import {
  buildAppDeployCommand,
  findManagedAppContainers,
  hostRefMap,
  selectBestFitHost,
  toManagedAppResponse,
} from "../runtime/state"
import { ensureOperator, operatorContext, operatorUsername } from "../auth/session"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

export function registerAppsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/apps"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const auth = operatorContext(request)
      const isAdmin = auth?.user.role === "admin"
      const silos = auth?.user.silos ?? []
      const apps = isAdmin || silos.length === 0
        ? listManagedApps()
        : listManagedAppsBySilos(silos)

      const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        apps: apps.map((managedApp) => ({
          ...toManagedAppResponse(managedApp, refs),
          runtime: findManagedAppContainers(
            ctx.hostRuntime,
            ctx.localHostId,
            managedApp
          ),
        })),
        summary: listManagedAppsSummary(),
        generatedAt: Date.now(),
      })
    },
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const payload = parseManagedAppPayload(await request.json())
        const managedApp = createManagedApp({
          id: payload.id ?? undefined,
          name: payload.name ?? "",
          hostId: payload.hostId ?? undefined,
          image: payload.image ?? "",
          command: payload.command ?? undefined,
          env: payload.env ?? undefined,
          secretEnv: payload.secretEnv ?? undefined,
          ports: payload.ports ?? undefined,
          volumes: payload.volumes ?? undefined,
          labels: payload.labels ?? undefined,
          stackId: payload.stackId ?? undefined,
          network: payload.network ?? undefined,
          restart: payload.restart ?? undefined,
          desiredStatus: payload.desiredStatus ?? undefined,
        })

        const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          app: managedApp ? toManagedAppResponse(managedApp, refs) : null,
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to create app",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/apps/:id"] = {
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      let managedApp = getManagedApp(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        app: {
          ...toManagedAppResponse(managedApp, refs),
          runtime: findManagedAppContainers(
            ctx.hostRuntime,
            ctx.localHostId,
            managedApp
          ),
        },
      })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const payload = parseManagedAppPayload(await request.json(), true)
        const managedApp = updateManagedApp(request.params.id, {
          id: payload.id ?? undefined,
          name: payload.name ?? undefined,
          hostId: payload.hostId,
          image: payload.image ?? undefined,
          command: payload.command ?? undefined,
          env: payload.env ?? undefined,
          secretEnv: payload.secretEnv ?? undefined,
          ports: payload.ports ?? undefined,
          volumes: payload.volumes ?? undefined,
          labels: payload.labels ?? undefined,
          stackId: payload.stackId ?? undefined,
          network: payload.network,
          restart: payload.restart,
          desiredStatus: payload.desiredStatus ?? undefined,
        })

        if (!managedApp) {
          return Response.json({ ok: false, error: "App not found" }, { status: 404 })
        }

        const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          app: {
            ...toManagedAppResponse(managedApp, refs),
            runtime: findManagedAppContainers(
              ctx.hostRuntime,
              ctx.localHostId,
              managedApp
            ),
          },
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to update app",
          },
          { status: 400 }
        )
      }
    },
    DELETE: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      let managedApp = getManagedApp(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      )[0]
      if (match) {
        try {
          await ctx.dispatchCommand(
            match.hostId,
            docker.containers.remove(match.id, {
              force: true,
              volumes: true,
            })
          )
        } catch (error) {
          return Response.json(
            {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Unable to remove app container",
            },
            { status: 400 }
          )
        }
      }

      deleteManagedApp(request.params.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/apps/:id/deploy"] = {
    POST: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      let managedApp = getManagedApp(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const assignedHostId =
        managedApp.hostId ??
        selectBestFitHost(ctx.hostRuntime, ctx.localHostId)?.id ??
        null
      if (assignedHostId && assignedHostId !== managedApp.hostId) {
        const updated = updateManagedApp(request.params.id, {
          hostId: assignedHostId,
        })
        if (updated) {
          managedApp = updated
        }
      }

      const hostId = managedApp.hostId
      if (!hostId) {
        return Response.json(
          { ok: false, error: "No online host is available for deployment" },
          { status: 400 }
        )
      }

      const username = operatorUsername(request)
      try {
        const result = await ctx.dispatchCommand(
          hostId,
          ctx.resolveCommandSecrets(buildAppDeployCommand(managedApp))
        )
        const deployed = markManagedAppDeployment(request.params.id, {
          lastDeployedAt: Date.now(),
          lastDeployError: null,
          lastDeployedBy: username,
        })

        const refs = hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          result,
          app: deployed ? toManagedAppResponse(deployed, refs) : null,
        })
      } catch (error) {
        markManagedAppDeployment(request.params.id, {
          lastDeployedAt: Date.now(),
          lastDeployError:
            error instanceof Error ? error.message : "Unable to deploy app",
          lastDeployedBy: username,
        })
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to deploy app",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/apps/:id/logs"] = {
    GET: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const managedApp = getManagedApp(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const matches = findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      )
      const match = matches[0]
      if (!match) {
        return Response.json(
          { ok: false, error: "No running container found for app" },
          { status: 404 }
        )
      }

      const url = new URL(request.url)
      const tail = Number(url.searchParams.get("tail") || 200)
      const since = url.searchParams.get("since") || undefined
      const timestamps = url.searchParams.get("timestamps") === "true"
      const search = (
        url.searchParams.get("search") ||
        url.searchParams.get("query") ||
        url.searchParams.get("q") ||
        ""
      ).trim()
      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.logs(match.id, {
          tail: Number.isFinite(tail) ? Math.max(1, Math.min(tail, 2000)) : 200,
          since,
          timestamps,
        })
      )

      const rawLogs =
        typeof result === "string" ? result : JSON.stringify(result, null, 2)
      const lines = rawLogs.split(/\r?\n/u)
      const filteredLines = search
        ? lines.filter((line) => line.toLowerCase().includes(search.toLowerCase()))
        : lines

      return Response.json({
        ok: true,
        container: match,
        logs: filteredLines.join("\n"),
        search: search || null,
        totalLines: lines.length,
        matchedLines: filteredLines.length,
      })
    },
  }

  app["/api/apps/:id/stop"] = {
    POST: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const managedApp = getManagedApp(request.params.id)
      if (!managedApp?.hostId) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      )[0]
      if (!match) {
        return Response.json({ ok: false, error: "No container found for app" }, { status: 404 })
      }

      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.stop(match.id)
      )
      updateManagedApp(request.params.id, { desiredStatus: "stopped" })
      return Response.json({ ok: true, result })
    },
  }

  app["/api/apps/:id/restart"] = {
    POST: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const managedApp = getManagedApp(request.params.id)
      if (!managedApp?.hostId) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      )[0]
      if (!match) {
        return Response.json({ ok: false, error: "No container found for app" }, { status: 404 })
      }

      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.restart(match.id)
      )
      updateManagedApp(request.params.id, { desiredStatus: "running" })
      return Response.json({ ok: true, result })
    },
  }

  app["/api/apps/:id/kill"] = {
    POST: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const managedApp = getManagedApp(request.params.id)
      if (!managedApp?.hostId) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      )[0]
      if (!match) {
        return Response.json({ ok: false, error: "No container found for app" }, { status: 404 })
      }

      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.kill(match.id)
      )
      updateManagedApp(request.params.id, { desiredStatus: "stopped" })
      return Response.json({ ok: true, result })
    },
  }
}
