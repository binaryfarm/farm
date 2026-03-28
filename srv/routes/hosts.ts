import {
  createHost,
  deleteHost,
  enrollRunnerForHost,
  getHost,
  getPersistedRunnerByHost,
  recordActivity,
  updateHost,
} from "../db/db"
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

export function registerHostsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/hosts"] = {
    GET: (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      return Response.json({ hosts: hostSnapshot(ctx.hostRuntime, ctx.localHostId) })
    },
    POST: async (request: Request) => {
      if (!ensureOperator(request)) {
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

        const host = createHost(body)
        ctx.publishDashboard({ type: "host-created", id: host?.id })
        return Response.json({ ok: true, host })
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
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const host = hostSnapshot(ctx.hostRuntime, ctx.localHostId).find(
        (entry) => entry.id === request.params.id
      )
      if (!host) {
        return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
      }

      return Response.json({ host })
    },
    PATCH: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as {
          name: string
          ip: string
          sshKey?: string | null
        }
        const host = updateHost(request.params.id, body)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        ctx.publishDashboard({ type: "host-updated", id: host.id })
        return Response.json({ ok: true, host })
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
    DELETE: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      if (request.params.id === ctx.localHostId) {
        return Response.json(
          { ok: false, error: "Local host cannot be deleted" },
          { status: 400 }
        )
      }

      const deleted = deleteHost(request.params.id)
      if (!deleted) {
        return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
      }

      ctx.hostRuntime.delete(request.params.id)
      ctx.publishDashboard({ type: "host-deleted", id: request.params.id })
      return Response.json({ ok: true })
    },
  }

  app["/api/hosts/:id/enroll"] = {
    POST: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const host = getHost(request.params.id)
        if (!host) {
          return Response.json({ ok: false, error: "Host not found" }, { status: 404 })
        }

        const body = (await request.json()) as {
          runnerId?: string
          hostname?: string
        }
        const runnerId = body.runnerId?.trim() || `${request.params.id}-runner`
        const token = generateToken()

        enrollRunnerForHost({
          id: runnerId,
          hostId: request.params.id,
          hostname: body.hostname?.trim() || host.name,
          tokenHash: hashSecret(token),
        })

        const persisted = getPersistedRunnerByHost(request.params.id)
        if (persisted) {
          const previous = ctx.hostRuntime.get(request.params.id)
          ctx.hostRuntime.set(request.params.id, {
            hostId: request.params.id,
            runnerId: persisted.id,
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

        ctx.publishDashboard({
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
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const host = getHost(request.params.id)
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
            recordActivity(
              "host.bootstrap.failed",
              { mode, sshUser, exitCode: result.verify.exitCode },
              host.id
            )
            return Response.json(
              {
                ok: false,
                error: result.verify.stderr || "SSH verification failed",
                verify: result.verify,
              },
              { status: 400 }
            )
          }
          recordActivity(
            "host.bootstrap.verified",
            { sshUser, exitCode: result.verify.exitCode },
            host.id
          )
          return Response.json({ ok: true, mode, host, verify: result.verify })
        }

        const runnerId = body.runnerId?.trim() || `${request.params.id}-runner`
        const hostname = body.hostname?.trim() || host.name
        const token = generateToken()
        enrollRunnerForHost({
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
        recordActivity(
          ok ? "host.bootstrap.completed" : "host.bootstrap.failed",
          {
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
          host.id
        )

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
        recordActivity(
          "host.bootstrap.failed",
          {
            mode: "install",
            error:
              error instanceof Error ? error.message : "Unable to bootstrap host",
          },
          host.id
        )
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
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      try {
        const body = (await request.json()) as { command: DockerCommand }
        const result = await ctx.dispatchCommand(
          request.params.id,
          ctx.resolveCommandSecrets(body.command)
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
