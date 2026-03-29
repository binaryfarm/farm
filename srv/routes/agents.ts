import { ensureOperator } from "../auth/session"
import { managedAppRepository } from "../db/apps"
import { flattenRuntimeContainers } from "../runtime/state"
import type { AppContext, RouteMap } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

function inferAgentRuntime(
  image: string,
  labels: Record<string, string>
): "llama.cpp" | "vllm" | null {
  const declaredRuntime =
    labels["binary-farm.agent.runtime"]?.trim().toLowerCase() ||
    labels["binary-farm.agent.provider"]?.trim().toLowerCase() ||
    ""

  if (declaredRuntime === "llama.cpp" || declaredRuntime === "vllm") {
    return declaredRuntime
  }

  const normalizedImage = image.trim().toLowerCase()
  if (normalizedImage.includes("llama.cpp")) {
    return "llama.cpp"
  }

  if (normalizedImage.includes("vllm")) {
    return "vllm"
  }

  return null
}

function isObservedAgentContainer(
  image: string,
  labels: Record<string, string>
) {
  if (labels["binary-farm.agent"] === "true") {
    return true
  }

  return inferAgentRuntime(image, labels) !== null
}

function inferEndpoint(
  ports: string,
  runtime: "llama.cpp" | "vllm" | null
) {
  const match = ports.match(
    /(?<host>(?:\d{1,3}\.){3}\d{1,3}|localhost|0\.0\.0\.0|\[::\]|::):(?<port>\d+)/u
  )
  if (!match?.groups?.host || !match.groups.port) {
    return null
  }

  const host =
    match.groups.host === "0.0.0.0" ||
      match.groups.host === "[::]" ||
      match.groups.host === "::"
      ? "localhost"
      : match.groups.host

  return `http://${host}:${match.groups.port}${runtime === "vllm" ? "/v1" : ""}`
}

function inferModelHint(image: string, labels: Record<string, string>) {
  const imageTag = image.split(":").slice(1).join(":").trim()
  const imageMatch = image.match(/:([a-z0-9][a-z0-9._-]*)$/iu)

  return (
    labels["binary-farm.agent.model"] ||
    labels.MODEL ||
    imageMatch?.[1] ||
    imageTag ||
    image
  )
}

function inferSelectedManagedModel(app: Awaited<ReturnType<typeof managedAppRepository.list>>[number] | null) {
  if (!app) {
    return null
  }

  const command = app.readCommand()
  const readCommandFlagValue = (...flags: string[]) => {
    const index = command.findIndex((entry) => flags.includes(entry.trim()))
    return index >= 0 ? command[index + 1]?.trim() || null : null
  }

  return (
    app.readLabels()["binary-farm.agent.model"] ||
    app.readLabels().MODEL ||
    app.readEnv().MODEL ||
    readCommandFlagValue("-hf") ||
    readCommandFlagValue("-dr", "--docker-repo") ||
    readCommandFlagValue("-m", "--model")
  )
}

export function registerAgentsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/agents"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const [hosts, managedApps] = await Promise.all([
        flattenRuntimeContainers(ctx.hostRuntime, ctx.localHostId),
        managedAppRepository.list(),
      ])
      const managedAppsById = new Map(managedApps.map((entry) => [entry.id, entry] as const))

      const agents = hosts
        .map((container) => {
          if (!isObservedAgentContainer(container.image, container.labels)) {
            return null
          }

          const runtime = inferAgentRuntime(container.image, container.labels)
          const managedAppId =
            container.labels["binary-farm.managed-app-id"] || null
          const managedApp = managedAppId
            ? managedAppsById.get(managedAppId) ?? null
            : null

          return {
            id: container.id,
            name: container.name,
            hostId: container.hostId,
            hostName: container.hostName,
            image: container.image,
            endpoint: inferEndpoint(container.ports, runtime),
            status: container.status,
            modelHint: inferModelHint(container.image, container.labels),
            managedAppId,
            managedAppName: managedApp?.name ?? null,
            selectedModel: inferSelectedManagedModel(managedApp),
            managed: Boolean(managedAppId),
          }
        })
        .filter((agent): agent is NonNullable<typeof agent> => Boolean(agent))
        .sort((a, b) => {
          const aRunning = a.status.toLowerCase().includes("running")
          const bRunning = b.status.toLowerCase().includes("running")
          if (aRunning !== bRunning) {
            return aRunning ? -1 : 1
          }

          if (a.hostName !== b.hostName) {
            return a.hostName.localeCompare(b.hostName)
          }

          return a.name.localeCompare(b.name)
        })

      return Response.json({
        agents,
        generatedAt: Date.now(),
      })
    },
  }
}
