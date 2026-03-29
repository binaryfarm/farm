import {
  hostRepository,
  runnerRepository,
} from "../db/hosts"
import { logActivity } from "../db/db"
import { ensureOperator } from "../auth/session"
import type { DockerCommand } from "../docker"
import { hostSnapshot } from "../runtime/state"
import {
  assertBootstrapKeyMaterial,
  bootstrapHostRunner,
  verifySshConnectivity,
} from "../ssh-bootstrap"
import { summarizeBootstrapFailure } from "../settings/snapshot"
import { generateToken, hashSecret } from "../security"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

function hostResponse(host: {
  id: string
  name: string
  ip: string
  sshKey: string | null
  createdAt: number
  updatedAt: number
}) {
  return {
    id: host.id,
    name: host.name,
    ip: host.ip,
    sshKey: host.sshKey,
    createdAt: host.createdAt,
    updatedAt: host.updatedAt,
  }
}

export function registerHostsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/hosts"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      return Response.json({ hosts: await hostSnapshot(ctx.hostRuntime, ctx.localHostId) })
    },
    POST: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          id?: string
          name: string
          ip: string
          sshKey?: string | null
        }
        if (!body.name?.trim() || !body.ip?.trim()) {
          return Response.json(
            { ok: false, error: "Missing host name or ip" },
            { status: 400 }
          )
        }

        const host = await hostRepository.create(body)
        await ctx.publishDashboard({ type: "host-created", id: host?.id })
        return Response.json({ ok: true, host: host ? hostResponse(host) : null })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to create host",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/hosts/:id"] = {
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const host = (await hostSnapshot(ctx.hostRuntime, ctx.localHostId)).find(
        (entry) => entry.id === request.params.id
      )
      if (!host) {
        return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
      }

      return Response.json({ host })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          name: string
          ip: string
          sshKey?: string | null
        }
        const host = await hostRepository.updateHost(request.params.id, body)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        await ctx.publishDashboard({ type: "host-updated", id: host.id })
        return Response.json({ ok: true, host: host ? hostResponse(host) : null })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unable to update host",
          },
          { status: 400 }
        )
      }
    },
    DELETE: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (request.params.id === ctx.localHostId) {
        return Response.json(
          { ok: false, error: "Local host cannot be deleted" },
          { status: 400 }
        )
      }

      const deleted = await hostRepository.remove(request.params.id)
      if (!deleted) {
        return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
      }

      ctx.hostRuntime.delete(request.params.id)
      await ctx.publishDashboard({ type: "host-deleted", id: request.params.id })
      return Response.json({ ok: true })
    },
  }

  app["/api/hosts/:id/enroll"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const host = await hostRepository.get(request.params.id)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const body = (await request.json()) as {
          runnerId?: string
          hostname?: string
        }
        const runnerId = body.runnerId?.trim() || `${request.params.id}-runner`
        const token = generateToken()

        await runnerRepository.enrollForHost({
          id: runnerId,
          hostId: request.params.id,
          hostname: body.hostname?.trim() || host.name,
          tokenHash: hashSecret(token),
        })

        const persisted = await runnerRepository.findByHost(request.params.id)
        if (persisted) {
          const previous = ctx.hostRuntime.get(request.params.id)
          ctx.hostRuntime.set(request.params.id, {
            hostId: request.params.id,
            runnerId: persisted.id,
            swarmId: previous?.swarmId ?? null,
            swarmRole: previous?.swarmRole ?? null,
            hostname: persisted.hostname,
            platform: persisted.platform,
            version: persisted.version,
            connectedAt: persisted.connectedAt ?? persisted.enrolledAt,
            lastSeenAt: persisted.lastSeenAt ?? persisted.enrolledAt,
            telemetry: previous?.telemetry ?? persisted.telemetry,
            inventory: previous?.inventory ?? persisted.inventory,
            socket: previous?.socket ?? null,
            transport:
              previous?.socket || request.params.id !== ctx.localHostId
                ? "runner"
                : "local",
          })
        }

        await ctx.publishDashboard({
          type: "runner-enrolled",
          hostId: request.params.id,
          runnerId,
        })
        return Response.json({
          ok: true,
          enrollment: { hostId: request.params.id, runnerId, token },
        })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Unable to enroll host runner",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/hosts/:id/bootstrap"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const host = await hostRepository.get(request.params.id)
      if (!host) {
        return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
      }

      if (!host.sshKey) {
        return Response.json(
          { ok: false, error: "Host SSH key material is required" },
          { status: 400 }
        )
      }

      try {
        assertBootstrapKeyMaterial(host.sshKey)
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Invalid SSH key material",
          },
          { status: 400 }
        )
      }

      try {
        const body = (await request.json().catch(() => ({}))) as {
          mode?: string
          sshUser?: string
          runnerId?: string
          hostname?: string
          installDir?: string
        }
        const mode = body.mode?.trim() === "verify" ? "verify" : "install"
        const sshUser = body.sshUser?.trim() || "root"
        const installDir = body.installDir?.trim()

        if (installDir && !installDir.startsWith("/")) {
          return Response.json(
            { ok: false, error: "installDir must be an absolute path" },
            { status: 400 }
          )
        }

        const controlUrl = new URL(request.url)
        controlUrl.protocol = controlUrl.protocol === "https:" ? "wss:" : "ws:"
        controlUrl.pathname = "/ws/runners"
        controlUrl.search = ""
        controlUrl.hash = ""

        if (mode === "verify") {
          const result = await verifySshConnectivity({
            host,
            user: sshUser,
            timeoutMs: 20_000,
          })
          if (result.verify.exitCode !== 0) {
            logActivity({
              eventType: "host.bootstrap.failed",
              detail: { mode, sshUser, exitCode: result.verify.exitCode },
              hostId: host.id,
            })
            return Response.json(
              {
                ok: false,
                error: result.verify.stderr || "SSH verification failed",
                verify: result.verify,
              },
              { status: 400 }
            )
          }
          logActivity({
            eventType: "host.bootstrap.verified",
            detail: { sshUser, exitCode: result.verify.exitCode },
            hostId: host.id,
          })
          return Response.json({ ok: true, mode, host, verify: result.verify })
        }

        const runnerId = body.runnerId?.trim() || `${request.params.id}-runner`
        const hostname = body.hostname?.trim() || host.name
        const token = generateToken()
        runnerRepository.enrollForHost({
          id: runnerId,
          hostId: request.params.id,
          hostname,
          tokenHash: hashSecret(token),
        })

        const result = await bootstrapHostRunner({
          host,
          user: sshUser,
          controlUrl: controlUrl.toString(),
          runnerToken: token,
          installDir: installDir || undefined,
          timeoutMs: 45_000,
        })

        const ok = Boolean(result.launch && result.launch.exitCode === 0)
        logActivity({
          eventType: ok ? "host.bootstrap.completed" : "host.bootstrap.failed",
          detail: {
            mode,
            sshUser,
            runnerId,
            hostname,
            installDir: installDir || "/opt/binary-farm",
            verifyExitCode: result.verify.exitCode,
            prepareExitCode: result.prepare?.exitCode ?? null,
            copyExitCode: result.copy?.exitCode ?? null,
            scriptExitCode: result.script?.exitCode ?? null,
            launchExitCode: result.launch?.exitCode ?? null,
          },
          hostId: host.id,
        })

        if (!ok) {
          return Response.json(
            {
              ok: false,
              error: summarizeBootstrapFailure(result),
              bootstrap: result,
            },
            { status: 400 }
          )
        }

        return Response.json({
          ok: true,
          mode,
          host,
          enrollment: {
            hostId: request.params.id,
            runnerId,
            hostname,
          },
          bootstrap: result,
        })
      } catch (error) {
        logActivity({
          eventType: "host.bootstrap.failed",
          detail: {
            mode: "install",
            error:
              error instanceof Error ? error.message : "Unable to bootstrap host",
          },
          hostId: host.id,
        })
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to bootstrap host",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/hosts/:id/commands"] = {
    POST: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as { command: DockerCommand }
        const result = await ctx.dispatchCommand(
          request.params.id,
          await ctx.resolveCommandSecrets(body.command)
        )
        return Response.json({ ok: true, result })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Unknown error",
          },
          { status: 400 }
        )
      }
    },
  }
}
