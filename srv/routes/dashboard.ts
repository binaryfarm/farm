import { ensureOperator, operatorContext } from "../auth/session"
import { ManagedApp } from "../db/apps"
import { managedAppRepository } from "../db/apps"
import { secretRepository } from "../db/secrets"
import { activityLogRepository } from "../db/system"
import { ManagedStack } from "../db/stacks"
import { managedStackRepository } from "../db/stacks"
import {
  findManagedAppContainers,
  hostRefMap,
  hostSnapshot,
} from "../runtime/state"
import type { AppContext, RouteMap } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

function countComposeServices(composeYaml: string) {
  const match = composeYaml.match(/services:\s*([\s\S]*)/u)
  if (!match) {
    return 0
  }

  return Array.from(match[1].matchAll(/^\s{2}([A-Za-z0-9_-]+):/gmu)).length
}

function formatRelativeTime(timestamp: number | null | undefined, now = Date.now()) {
  if (!timestamp) {
    return "never"
  }

  const delta = Math.max(0, now - timestamp)
  if (delta < 60_000) {
    return "just now"
  }

  const minutes = Math.round(delta / 60_000)
  if (minutes < 60) {
    return `${minutes}m ago`
  }

  const hours = Math.round(minutes / 60)
  if (hours < 24) {
    return `${hours}h ago`
  }

  const days = Math.round(hours / 24)
  if (days < 7) {
    return `${days}d ago`
  }

  const weeks = Math.round(days / 7)
  if (weeks < 5) {
    return `${weeks}w ago`
  }

  const months = Math.round(days / 30)
  if (months < 12) {
    return `${months}mo ago`
  }

  const years = Math.round(days / 365)
  return `${years}y ago`
}

function percent(part?: number | null, total?: number | null) {
  return part !== undefined &&
    part !== null &&
    total !== undefined &&
    total !== null &&
    total > 0
    ? Math.max(0, Math.min(100, Math.round((part / total) * 100)))
    : 0
}

export function registerDashboardRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/dashboard"] = async (request: Request) => {
    if (!(await ensureOperator(request))) {
      return UNAUTHORIZED()
    }

    const auth = await operatorContext(request)
    const isAdmin = auth?.user.role === "admin"
    const silos = (auth?.user.silos ?? []).map((silo) => silo.id)

    const [hosts, refs, visibleApps, visibleStacks, secrets, activity] = await Promise.all([
      hostSnapshot(ctx.hostRuntime, ctx.localHostId),
      hostRefMap(ctx.hostRuntime, ctx.localHostId),
      isAdmin || silos.length === 0
        ? managedAppRepository.list()
        : managedAppRepository.listBySilos(silos),
      isAdmin || silos.length === 0
        ? managedStackRepository.list()
        : managedStackRepository.listBySilos(silos),
      secretRepository.list(),
      activityLogRepository.listRecent(8),
    ])

    const visibleAppsWithRuntime = await Promise.all(
      visibleApps.map(async (managedApp: ManagedApp) => {
        const runtime = await findManagedAppContainers(
          ctx.hostRuntime,
          ctx.localHostId,
          managedApp
        )

        return {
          id: managedApp.id,
          name: managedApp.name,
          hostName: managedApp.readHostId()
            ? (refs.get(managedApp.readHostId()!)?.name ?? managedApp.readHostId()!)
            : "unassigned",
          replicas: runtime.length,
          state: managedApp.last_deploy_error
            ? "failed"
            : managedApp.last_deployed_at
              ? "deployed"
              : "pending",
          secrets: managedApp.readSecretEnv().length,
          hasVolumes: managedApp.readVolumes().length > 0,
        }
      })
    )

    return Response.json({
      metrics: [
        {
          label: "Hosts online",
          value: `${hosts.filter((host: (typeof hosts)[number]) => host.runtime?.online).length}/${hosts.length}`,
          hint: `${hosts.filter((host: (typeof hosts)[number]) => host.runtime?.runnerId && host.runtime?.online).length} runners currently connected`,
        },
        {
          label: "Managed apps",
          value: String(visibleApps.length),
          hint: `${visibleApps.filter((managedApp: ManagedApp) => managedApp.readDesiredStatus() === "running").length} expected to be running`,
        },
        {
          label: "Managed stacks",
          value: String(visibleStacks.length),
          hint: `${visibleStacks.reduce((total: number, stack: ManagedStack) => total + countComposeServices(stack.compose_yaml), 0)} compose services modeled`,
        },
        {
          label: "Secrets",
          value: String(secrets.length),
          hint: "Resolved by runners at runtime",
        },
      ],
      hostResources: hosts.map((host: (typeof hosts)[number]) => ({
        id: host.id,
        name: host.name,
        cpu: Math.max(
          0,
          Math.min(100, Math.round((host.runtime?.telemetry?.cpuUsage ?? 0) * 100))
        ),
        memory: percent(
          host.runtime?.telemetry?.memoryUsed,
          host.runtime?.telemetry?.memoryTotal
        ),
        disk: percent(
          host.runtime?.telemetry?.diskUsed,
          host.runtime?.telemetry?.diskTotal
        ),
        online: Boolean(host.runtime?.online),
      })),
      topApps: visibleAppsWithRuntime
        .map((managedApp: Awaited<typeof visibleAppsWithRuntime>[number]) => ({
          id: managedApp.id,
          name: managedApp.name,
          hostName: managedApp.hostName,
          replicas: managedApp.replicas,
          state: managedApp.state,
          score:
            managedApp.replicas * 3 +
            managedApp.secrets * 2 +
            (managedApp.hasVolumes ? 1 : 0),
          detail: `${managedApp.replicas} replicas, ${managedApp.secrets} secrets, ${managedApp.hasVolumes ? "persistent storage" : "no persistent storage"}`,
        }))
        .sort((a: { score: number; name: string }, b: { score: number; name: string }) => b.score - a.score || a.name.localeCompare(b.name))
        .slice(0, 6),
      activity: activity.map((event: Awaited<typeof activity>[number]) => ({
        id: event.id,
        summary: `${event.eventType.replaceAll(".", " ")}${event.hostId ? ` on ${event.hostId}` : ""}`,
        age: formatRelativeTime(event.createdAt),
      })),
      generatedAt: Date.now(),
    })
  }
}
