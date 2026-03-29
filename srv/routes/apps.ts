import {
  ManagedApp,
  managedAppRepository,
  nextManagedAppId,
} from "../db/apps"
import { docker, type RuntimeInventory } from "../docker"
import { parseManagedAppPayload } from "../http/parse"

import {
  buildAppDeployCommand,
  findManagedAppContainers,
  hostRefMap,
  nextRuntimeContainerName,
  selectBestFitHost,
  toManagedAppResponse,
} from "../runtime/state"
import { buildVllmContainerSpec } from "../runtime/vllm"
import { ensureOperator, operatorContext, operatorUsername } from "../auth/session"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

function normalizeAgentLaunchText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function normalizeAgentLaunchPort(value: unknown) {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.trim())
        : NaN

  return Number.isFinite(parsed) && parsed > 0 && parsed <= 65535
    ? Math.trunc(parsed)
    : null
}

function isRuntimeInventory(value: unknown): value is RuntimeInventory {
  if (!value || typeof value !== "object") {
    return false
  }

  const candidate = value as Partial<RuntimeInventory>
  return (
    Array.isArray(candidate.containers) &&
    Array.isArray(candidate.images) &&
    Array.isArray(candidate.volumes) &&
    Array.isArray(candidate.networks) &&
    Array.isArray(candidate.stacks) &&
    typeof candidate.timestamp === "number"
  )
}

function isFilesystemModelReference(value: string) {
  const candidate = value.trim().toLowerCase()
  return (
    candidate.endsWith(".gguf") ||
    candidate.startsWith("/") ||
    candidate.startsWith("./") ||
    candidate.startsWith("../") ||
    candidate.includes("\\")
  )
}

function buildTransientManagedAgent(input: {
  id: string
  name: string
  hostId: string
  engine: "llama.cpp" | "vllm"
  modelReference: string
  port: number
  mountCache: boolean
  cacheMountSource: string | null
  cacheMountTarget: string | null
}) {
  const app = new ManagedApp()
  const now = Date.now()
  const cacheMountTarget =
    normalizeAgentLaunchText(input.cacheMountTarget) || "/root/.cache/huggingface"
  const labels = {
    "binary-farm.agent": "true",
    "binary-farm.agent.runtime": input.engine,
    "binary-farm.agent.model": input.modelReference,
  }

  const vllmSpec =
    input.engine === "vllm"
      ? buildVllmContainerSpec({
        name: input.name,
        model: input.modelReference,
        port: input.port,
        ports: [{ host: String(input.port), container: String(input.port) }],
        volumes:
          input.mountCache && input.cacheMountSource
            ? [
              {
                source: input.cacheMountSource,
                target: cacheMountTarget,
                mode: "rw",
              },
            ]
            : [],
        env: input.mountCache
          ? {
            HF_HOME: cacheMountTarget,
            HUGGINGFACE_HUB_CACHE: cacheMountTarget,
          }
          : {},
        labels,
        restart: "unless-stopped",
      })
      : null

  app.id = input.id
  app.name = input.name
  app.host_id = input.hostId
  app.image =
    input.engine === "vllm"
      ? vllmSpec!.image
      : "ghcr.io/ggml-org/llama.cpp:server"
  app.command_json = JSON.stringify(
    input.engine === "vllm"
      ? vllmSpec!.command ?? []
      : [
        "--host",
        "0.0.0.0",
        "--port",
        String(input.port),
        isFilesystemModelReference(input.modelReference) ? "-m" : "-hf",
        input.modelReference,
      ]
  )
  app.env_json = JSON.stringify(
    input.engine === "vllm"
      ? vllmSpec!.env ?? {}
      : input.mountCache
        ? {
          HF_HOME: cacheMountTarget,
          HUGGINGFACE_HUB_CACHE: cacheMountTarget,
        }
        : {}
  )
  app.secret_env_json = "[]"
  app.ports_json = JSON.stringify([{ host: String(input.port), container: String(input.port) }])
  app.volumes_json = JSON.stringify(
    input.engine === "vllm"
      ? vllmSpec!.volumes ?? []
      : input.mountCache && input.cacheMountSource
        ? [
          {
            source: input.cacheMountSource,
            target: cacheMountTarget,
            mode: "rw",
          },
        ]
        : []
  )
  app.labels_json = JSON.stringify(labels)
  app.network = null
  app.restart = "unless-stopped"
  app.desired_status = "running"
  app.last_deployed_at = null
  app.last_deploy_error = null
  app.last_deployed_by = null
  app.created_at = now
  app.updated_at = now
  return app
}

async function confirmManagedAgentLaunch(
  ctx: AppContext,
  app: ManagedApp,
  hostId: string
) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const snapshot = await ctx.dispatchCommand(hostId, docker.inventory.snapshot())
    if (isRuntimeInventory(snapshot)) {
      const current = ctx.hostRuntime.get(hostId)
      if (current) {
        current.inventory = snapshot
        current.lastSeenAt = Date.now()
      }
    }

    const containers = await findManagedAppContainers(
      ctx.hostRuntime,
      ctx.localHostId,
      app
    )
    const running = containers.find((container) =>
      container.status.toLowerCase().includes("running") ||
      container.status.toLowerCase().includes("up") ||
      container.status.toLowerCase().includes("healthy")
    )
    if (running) {
      return running
    }

    await Bun.sleep(1000)
  }

  return null
}

async function hostHasImage(
  ctx: AppContext,
  hostId: string,
  image: string
) {
  try {
    await ctx.dispatchCommand(hostId, docker.images.inspect(image))
    return true
  } catch {
    return false
  }
}

export function registerAppsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/agents/launch"] = {
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as Record<string, unknown>
        const name = normalizeAgentLaunchText(body.name)
        const engine =
          body.engine === "vllm" ? "vllm" : body.engine === "llama.cpp" ? "llama.cpp" : null
        const modelReference = normalizeAgentLaunchText(body.modelReference)
        const port = normalizeAgentLaunchPort(body.port) ?? 8000
        const mountCache = body.mountCache === true
        const cacheMountSource = normalizeAgentLaunchText(body.cacheMountSource)
        const cacheMountTarget = normalizeAgentLaunchText(body.cacheMountTarget)

        if (!name) {
          return Response.json({ ok: false, error: "Agent name is required" }, { status: 400 })
        }
        if (!engine) {
          return Response.json({ ok: false, error: "Inference engine is required" }, { status: 400 })
        }
        if (!modelReference) {
          return Response.json({ ok: false, error: "Model reference is required" }, { status: 400 })
        }
        if (mountCache && !cacheMountSource) {
          return Response.json(
            { ok: false, error: "Cache mount source is required when cache mounting is enabled" },
            { status: 400 }
          )
        }

        const existingApps = await managedAppRepository.list()
        const existingApp = existingApps.find((entry) => entry.name.trim() === name) ?? null
        if (existingApp) {
          const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
          const runtime = await findManagedAppContainers(
            ctx.hostRuntime,
            ctx.localHostId,
            existingApp
          )
          return Response.json(
            {
              ok: false,
              error: `An app named ${name} already exists`,
              app: {
                ...toManagedAppResponse(existingApp, refs),
                runtime,
              },
            },
            { status: 409 }
          )
        }

        const assignedHostId =
          (await selectBestFitHost(ctx.hostRuntime, ctx.localHostId))?.id ?? null
        if (!assignedHostId) {
          return Response.json(
            { ok: false, error: "No online host is available for deployment" },
            { status: 400 }
          )
        }

        const transientApp = buildTransientManagedAgent({
          id: nextManagedAppId(name),
          name,
          hostId: assignedHostId,
          engine,
          modelReference,
          port,
          mountCache,
          cacheMountSource,
          cacheMountTarget,
        })

        if (!(await hostHasImage(ctx, assignedHostId, transientApp.image))) {
          return Response.json(
            {
              ok: false,
              error: `Image ${transientApp.image} is not present on host ${assignedHostId}. Pull it first before launching this agent.`,
            },
            { status: 400 }
          )
        }

        const username = await operatorUsername(request)
        const result = await ctx.dispatchCommand(
          assignedHostId,
          await ctx.resolveCommandSecrets(
            await buildAppDeployCommand(transientApp, {
              runtimeName: nextRuntimeContainerName(transientApp),
            })
          )
        )

        const confirmed = await confirmManagedAgentLaunch(ctx, transientApp, assignedHostId)
        if (!confirmed) {
          return Response.json(
            {
              ok: false,
              error: "Container launch was dispatched, but no running runtime container was observed",
              result,
            },
            { status: 400 }
          )
        }

        const persisted = await managedAppRepository.create({
          id: transientApp.id,
          name: transientApp.name,
          hostId: transientApp.readHostId(),
          image: transientApp.image,
          command: transientApp.readCommand(),
          env: transientApp.readEnv(),
          secretEnv: transientApp.readSecretEnv(),
          ports: transientApp.readPorts(),
          volumes: transientApp.readVolumes(),
          labels: transientApp.readLabels(),
          network: transientApp.readNetwork(),
          restart: transientApp.readRestart(),
          desiredStatus: transientApp.readDesiredStatus(),
        })

        const deployed = persisted
          ? await managedAppRepository.markDeployment(persisted.id, {
            lastDeployedAt: Date.now(),
            lastDeployError: null,
            lastDeployedBy: username,
          })
          : null

        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          result,
          app: deployed ? toManagedAppResponse(deployed, refs) : null,
          runtime: confirmed,
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to launch agent",
          },
          { status: 400 }
        )
      }
    },
  }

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
        managedApp.readHostId() ??
        (await selectBestFitHost(ctx.hostRuntime, ctx.localHostId))?.id ??
        null
      if (assignedHostId && assignedHostId !== managedApp.readHostId()) {
        const updated = await managedAppRepository.updateApp(request.params.id, {
          hostId: assignedHostId,
        })
        if (updated) {
          managedApp = updated
        }
      }

      const hostId = managedApp.readHostId()
      if (!hostId) {
        return Response.json(
          { ok: false, error: "No online host is available for deployment" },
          { status: 400 }
        )
      }

      if (!(await hostHasImage(ctx, hostId, managedApp.image))) {
        return Response.json(
          {
            ok: false,
            error: `Image ${managedApp.image} is not present on host ${hostId}. Pull it first before deploying this app.`,
          },
          { status: 400 }
        )
      }

      const username = await operatorUsername(request)
      try {
        const result = await ctx.dispatchCommand(
          hostId,
          await ctx.resolveCommandSecrets(
            await buildAppDeployCommand(managedApp, {
              runtimeName: nextRuntimeContainerName(managedApp),
            })
          )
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

  app["/api/apps/:id/logs/stream"] = {
    POST: async (request: RoutedRequest) => {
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

      const runtime = ctx.hostRuntime.get(match.hostId)
      if (!runtime?.runnerId || !runtime.socket) {
        return Response.json(
          { ok: false, error: "Live log streaming requires a connected runner" },
          { status: 400 }
        )
      }

      const body = (await request.json().catch(() => ({}))) as {
        tail?: number
        since?: string
        timestamps?: boolean
      }
      const sessionId = crypto.randomUUID()
      const tail = Number.isFinite(body.tail)
        ? Math.max(1, Math.min(Number(body.tail), 2000))
        : 200
      const since = typeof body.since === "string" && body.since.trim()
        ? body.since.trim()
        : undefined
      const timestamps = body.timestamps === true

      await ctx.dispatchCommand(
        match.hostId,
        docker.containers.followLogs(match.id, sessionId, {
          tail,
          since,
          timestamps,
        })
      )

      return Response.json({
        ok: true,
        sessionId,
        runnerId: runtime.runnerId,
        containerId: match.id,
      })
    },
  }

  app["/api/apps/:id/stop"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const managedApp = await managedAppRepository.get(request.params.id)
      if (!managedApp?.readHostId()) {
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
      if (!managedApp?.readHostId()) {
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
      if (!managedApp?.readHostId()) {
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
