import { ensureOperator } from "srv/auth/session"
import type { AppContext, RouteMap, RoutedRequest } from "./types"

import { hostSnapshot } from "srv/runtime/state"
import { managedAppRepository } from "srv/db/apps"
import { managedStackRepository } from "srv/db/stacks"
import { runnerRepository } from "srv/db/hosts"
import { controlPlaneStateRepository } from "srv/db/system"
import { verifySecret } from "srv/security"
import { docker } from "srv/docker"
import { UNAUTHORIZED } from "srv/auth/response"
import { join } from "node:path"

function readRunnerToken(request: Request) {
  const fromHeader = request.headers.get("x-binary-farm-runner-token")?.trim()
  if (fromHeader) {
    return fromHeader
  }

  const header = request.headers.get("authorization")?.trim() || ""
  const [scheme, token] = header.split(/\s+/u)
  if (scheme?.toLowerCase() === "bearer" && token) {
    return token.trim()
  }

  return null
}

async function authenticateRunnerRequest(request: Request) {
  const token = readRunnerToken(request)
  if (!token) {
    return null
  }

  for (const runner of await runnerRepository.list()) {
    if (verifySecret(token, runner.readTokenHash())) {
      return runner
    }
  }

  return null
}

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

    app["/api/system/runner-binary/:target"] = {
        GET: async (request: RoutedRequest) => {
            const runner = await authenticateRunnerRequest(request)
            if (!runner) {
                return Response.json({ ok: false, error: "Runner token is invalid" }, { status: 401 })
            }

            const target = request.params.target?.trim() || ""
            if (target !== "linux-x64") {
                return Response.json({ ok: false, error: "Unsupported runner target" }, { status: 404 })
            }

            const binaryPath =
                process.env.BINARY_FARM_RUNNER_BINARY_PATH ||
                join(process.cwd(), "dist", "runner")
            const file = Bun.file(binaryPath)
            if (!(await file.exists())) {
                return Response.json({ ok: false, error: "Runner binary is not available" }, { status: 404 })
            }

            return new Response(file, {
                headers: {
                    "content-type": "application/octet-stream",
                    "content-disposition": 'attachment; filename="runner"',
                    "cache-control": "no-store",
                    "x-binary-farm-runner-id": runner.id,
                },
            })
        },
    }

    app["/api/hosts/:id/runner/update"] = {
        POST: async (request: RoutedRequest) => {
            if (!(await ensureOperator(request))) {
                return UNAUTHORIZED()
            }

            const runtime = ctx.hostRuntime.get(request.params.id)
            if (!runtime?.socket || !runtime.runnerId) {
                return Response.json({ ok: false, error: "Host runner is offline" }, { status: 400 })
            }

            const configuredBaseUrl =
                (await controlPlaneStateRepository.get("management_plane_url")) ||
                new URL(request.url).origin
            const updateUrl = new URL("/api/system/runner-binary/linux-x64", configuredBaseUrl).toString()

            try {
                const result = await ctx.dispatchCommand(
                    request.params.id,
                    docker.runner.update(updateUrl)
                )
                return Response.json({ ok: true, result, updateUrl })
            } catch (error) {
                return Response.json(
                    {
                        ok: false,
                        error: error instanceof Error ? error.message : "Unable to update runner",
                    },
                    { status: 400 }
                )
            }
        },
    }
}
