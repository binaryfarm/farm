import {
  managedAppRepository,
} from "../db/apps"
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
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const auth = await operatorContext(request)
      const isAdmin = auth?.user.role === "admin"
      const silos = (auth?.user.silos ?? []).map((silo) => silo.id)
      const apps =
        isAdmin || silos.length === 0
          ? await managedAppRepository.list()
          : await managedAppRepository.listBySilos(silos)

      const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        apps: await Promise.all(apps.map(async (managedApp) => ({
          ...toManagedAppResponse(managedApp, refs),
          runtime: await findManagedAppContainers(
            ctx.hostRuntime,
            ctx.localHostId,
            managedApp
          ),
        }))),
        summary: await managedAppRepository.summary(),
        generatedAt: Date.now(),
      })
    },
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const payload = parseManagedAppPayload(await request.json())
        const managedApp = await managedAppRepository.create({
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

        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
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
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        app: {
          ...toManagedAppResponse(managedApp, refs),
          runtime: await findManagedAppContainers(
            ctx.hostRuntime,
            ctx.localHostId,
            managedApp
          ),
        },
      })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const payload = parseManagedAppPayload(await request.json(), true)
        const managedApp = await managedAppRepository.updateApp(request.params.id, {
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

        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          app: {
            ...toManagedAppResponse(managedApp, refs),
            runtime: await findManagedAppContainers(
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
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = (await findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      ))[0]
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

      await managedAppRepository.remove(request.params.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/apps/:id/deploy"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      let managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const assignedHostId =
        managedApp.hostId ??
        (await selectBestFitHost(ctx.hostRuntime, ctx.localHostId))?.id ??
        null
      if (assignedHostId && assignedHostId !== managedApp.hostId) {
        const updated = await managedAppRepository.updateApp(request.params.id, {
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

      const username = await operatorUsername(request)
      try {
        const result = await ctx.dispatchCommand(
          hostId,
          await ctx.resolveCommandSecrets(await buildAppDeployCommand(managedApp))
        )
        const deployed = await managedAppRepository.markDeployment(request.params.id, {
          lastDeployedAt: Date.now(),
          lastDeployError: null,
          lastDeployedBy: username,
        })

        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          result,
          app: deployed ? toManagedAppResponse(deployed, refs) : null,
        })
      } catch (error) {
        await managedAppRepository.markDeployment(request.params.id, {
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
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const matches = await findManagedAppContainers(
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
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp?.hostId) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = (await findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      ))[0]
      if (!match) {
        return Response.json({ ok: false, error: "No container found for app" }, { status: 404 })
      }

      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.stop(match.id)
      )
      await managedAppRepository.updateApp(request.params.id, { desiredStatus: "stopped" })
      return Response.json({ ok: true, result })
    },
  }

  app["/api/apps/:id/restart"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp?.hostId) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = (await findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      ))[0]
      if (!match) {
        return Response.json({ ok: false, error: "No container found for app" }, { status: 404 })
      }

      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.restart(match.id)
      )
      await managedAppRepository.updateApp(request.params.id, { desiredStatus: "running" })
      return Response.json({ ok: true, result })
    },
  }

  app["/api/apps/:id/kill"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp?.hostId) {
        return Response.json({ ok: false, error: "App not found" }, { status: 404 })
      }

      const match = (await findManagedAppContainers(
        ctx.hostRuntime,
        ctx.localHostId,
        managedApp
      ))[0]
      if (!match) {
        return Response.json({ ok: false, error: "No container found for app" }, { status: 404 })
      }

      const result = await ctx.dispatchCommand(
        match.hostId,
        docker.containers.kill(match.id)
      )
      await managedAppRepository.updateApp(request.params.id, { desiredStatus: "stopped" })
      return Response.json({ ok: true, result })
    },
  }
}
