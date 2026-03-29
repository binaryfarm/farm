import {
  managedStackRepository,
} from "../db/stacks"
import { ensureOperator, operatorContext, operatorUsername } from "../auth/session"
import { docker } from "../docker"
import { parseManagedStackPayload } from "../http/parse"

import {
  buildStackDeployCommand,
  flattenRuntimeContainers,
  hostRefMap,
  selectBestFitHost,
  toManagedStackResponse,
} from "../runtime/state"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

function stackRuntime(ctx: AppContext, stack: { hostId: string | null; name: string; id: string }) {
  return flattenRuntimeContainers(ctx.hostRuntime, ctx.localHostId).then((containers) => containers.filter(
    (container) => {
      const namespace =
        container.labels["com.docker.compose.project"] ||
        container.labels["com.docker.stack.namespace"] ||
        container.labels["binary-farm.managed-stack-id"]
      return (
        container.hostId === stack.hostId &&
        (namespace === stack.name || namespace === stack.id)
      )
    }
  ))
}

export function registerStacksRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/stacks"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const auth = await operatorContext(request)
      const isAdmin = auth?.user.role === "admin"
      const silos = (auth?.user.silos ?? []).map((silo) => silo.id)
      const stacks =
        isAdmin || silos.length === 0
          ? await managedStackRepository.list()
          : await managedStackRepository.listBySilos(silos)

      const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        stacks: await Promise.all(stacks.map(async (stack) => ({
          ...toManagedStackResponse(stack, refs),
          runtime: await stackRuntime(ctx, stack),
          history: await managedStackRepository.listHistory(stack.id),
        }))),
        summary: await managedStackRepository.summary(),
        generatedAt: Date.now(),
      })
    },
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const payload = parseManagedStackPayload(await request.json())
        const stack = await managedStackRepository.create({
          id: payload.id ?? undefined,
          name: payload.name ?? "",
          hostId: payload.hostId ?? undefined,
          composeYaml: payload.composeYaml ?? "",
          env: payload.env ?? undefined,
          secretEnv: payload.secretEnv ?? undefined,
          desiredStatus: payload.desiredStatus ?? undefined,
        })

        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          stack: stack ? toManagedStackResponse(stack, refs) : null,
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create stack",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/stacks/:id"] = {
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const stack = await managedStackRepository.get(request.params.id)
      if (!stack) {
        return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
      }

      const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
      return Response.json({
        stack: {
          ...toManagedStackResponse(stack, refs),
          runtime: await stackRuntime(ctx, stack),
          history: await managedStackRepository.listHistory(stack.id),
        },
      })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const payload = parseManagedStackPayload(await request.json(), true)
        const stack = await managedStackRepository.updateStack(request.params.id, {
          id: payload.id ?? undefined,
          name: payload.name ?? undefined,
          hostId: payload.hostId,
          composeYaml: payload.composeYaml ?? undefined,
          env: payload.env ?? undefined,
          secretEnv: payload.secretEnv ?? undefined,
          desiredStatus: payload.desiredStatus ?? undefined,
        })

        if (!stack) {
          return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
        }

        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          stack: {
            ...toManagedStackResponse(stack, refs),
            runtime: await stackRuntime(ctx, stack),
            history: await managedStackRepository.listHistory(stack.id),
          },
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to update stack",
          },
          { status: 400 }
        )
      }
    },
    DELETE: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const stack = await managedStackRepository.get(request.params.id)
      if (!stack) {
        return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
      }

      if (stack.hostId) {
        try {
          await ctx.dispatchCommand(stack.hostId, docker.stacks.remove(stack.name))
        } catch (error) {
          return Response.json(
            {
              ok: false,
              error:
                error instanceof Error ? error.message : "Unable to remove stack",
            },
            { status: 400 }
          )
        }
      }

      await managedStackRepository.remove(request.params.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/stacks/:id/deploy"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      let stack = await managedStackRepository.get(request.params.id)
      if (!stack) {
        return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
      }

      const assignedHostId =
        stack.hostId ??
        (await selectBestFitHost(ctx.hostRuntime, ctx.localHostId))?.id ??
        null
      if (assignedHostId && assignedHostId !== stack.hostId) {
        const updated = await managedStackRepository.updateStack(request.params.id, {
          hostId: assignedHostId,
        })
        if (updated) {
          stack = updated
        }
      }

      const hostId = stack.hostId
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
          await ctx.resolveCommandSecrets(await buildStackDeployCommand(stack))
        )
        const deployed = await managedStackRepository.markDeployment(request.params.id, {
          deployedAt: Date.now(),
          lastDeployError: null,
          lastDeployedBy: username,
          historyReason: "deployed",
        })
        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          result,
          stack: deployed
            ? {
              ...toManagedStackResponse(deployed, refs),
              runtime: await stackRuntime(ctx, deployed),
              history: await managedStackRepository.listHistory(deployed.id),
            }
            : null,
        })
      } catch (error) {
        await managedStackRepository.markDeployment(request.params.id, {
          lastDeployError:
            error instanceof Error ? error.message : "Unable to deploy stack",
          lastDeployedBy: username,
        })
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to deploy stack",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/stacks/:id/save-and-deploy"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) return UNAUTHORIZED()

      let stack = await managedStackRepository.get(request.params.id)
      if (!stack) {
        return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
      }

      try {
        const payload = parseManagedStackPayload(await request.json(), true)
        const saved = await managedStackRepository.updateStack(request.params.id, {
          composeYaml: payload.composeYaml ?? undefined,
          env: payload.env ?? undefined,
          secretEnv: payload.secretEnv ?? undefined,
        })
        if (!saved) {
          return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
        }
        stack = saved
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to save stack",
          },
          { status: 400 }
        )
      }

      const assignedHostId =
        stack.hostId ??
        (await selectBestFitHost(ctx.hostRuntime, ctx.localHostId))?.id ??
        null
      if (assignedHostId && assignedHostId !== stack.hostId) {
        const updated = await managedStackRepository.updateStack(request.params.id, { hostId: assignedHostId })
        if (updated) {
          stack = updated
        }
      }

      if (!stack.hostId) {
        return Response.json(
          { ok: false, error: "No online host available" },
          { status: 400 }
        )
      }

      const username = await operatorUsername(request)
      try {
        const result = await ctx.dispatchCommand(
          stack.hostId,
          await ctx.resolveCommandSecrets(await buildStackDeployCommand(stack))
        )
        const deployed = await managedStackRepository.markDeployment(request.params.id, {
          deployedAt: Date.now(),
          lastDeployError: null,
          lastDeployedBy: username,
          historyReason: "deployed",
        })
        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          result,
          stack: deployed
            ? {
              ...toManagedStackResponse(deployed, refs),
              runtime: await stackRuntime(ctx, deployed),
              history: await managedStackRepository.listHistory(deployed.id),
            }
            : null,
        })
      } catch (error) {
        await managedStackRepository.markDeployment(request.params.id, {
          lastDeployError:
            error instanceof Error ? error.message : "Unable to deploy stack",
          lastDeployedBy: username,
        })
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to deploy stack",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/stacks/:id/history"] = {
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const stack = await managedStackRepository.get(request.params.id)
      if (!stack) {
        return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
      }

      return Response.json({
        stackId: stack.id,
        history: await managedStackRepository.listHistory(stack.id),
      })
    },
  }

  app["/api/stacks/:id/rollback"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const stack = await managedStackRepository.get(request.params.id)
      if (!stack) {
        return Response.json({ ok: false, error: "Stack not found" }, { status: 404 })
      }

      const body = (await request.json().catch(() => ({}))) as {
        historyId?: number
      }
      const username = await operatorUsername(request)
      const restored = await managedStackRepository.rollback(
        stack.id,
        typeof body.historyId === "number" ? body.historyId : undefined,
        username
      )

      if (!restored?.hostId) {
        return Response.json({ ok: false, error: "Unable to restore stack" }, { status: 400 })
      }

      try {
        const result = await ctx.dispatchCommand(
          restored.hostId,
          await ctx.resolveCommandSecrets(await buildStackDeployCommand(restored))
        )
        const deployed = await managedStackRepository.markDeployment(restored.id, {
          deployedAt: Date.now(),
          lastDeployError: null,
          lastDeployedBy: username,
          historyReason: "rollback",
        })
        const refs = await hostRefMap(ctx.hostRuntime, ctx.localHostId)
        return Response.json({
          ok: true,
          result,
          stack: deployed
            ? {
              ...toManagedStackResponse(deployed, refs),
              runtime: await stackRuntime(ctx, deployed),
              history: await managedStackRepository.listHistory(deployed.id),
            }
            : null,
        })
      } catch (error) {
        await managedStackRepository.markDeployment(restored.id, {
          lastDeployError:
            error instanceof Error ? error.message : "Unable to roll back stack",
          lastDeployedBy: username,
        })
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to roll back stack",
          },
          { status: 400 }
        )
      }
    },
  }
}
