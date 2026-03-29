import type { HostRuntimeState } from "../runtime/state"

type HostRuntimeMap = Map<string, HostRuntimeState>

type ProxyAgentParams = {
  request: Request
  hostRuntime: HostRuntimeMap
  path?: string
}

type LiveAgent = {
  id: string
  name: string
  hostId: string
  endpoint: string
  modelHint: string | null
  score: number
}

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
])

function readText(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function readString(record: Record<string, unknown>, fields: string[]) {
  for (const field of fields) {
    const value = readText(record[field])
    if (value) {
      return value
    }
  }

  return ""
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function inferContainerStatus(record: Record<string, unknown>) {
  const state = readString(record, ["State", "state"]).toLowerCase()
  if (state === "running" || state === "exited") {
    return state
  }

  return readString(record, ["Status", "status"]).toLowerCase()
}

function normalizeEndpointHost(host: string) {
  if (host === "0.0.0.0" || host === "[::]" || host === "::") {
    return "localhost"
  }

  return host
}

function inferEndpoint(ports: string) {
  const match = ports.match(
    /(?<host>(?:\d{1,3}\.){3}\d{1,3}|localhost|0\.0\.0\.0|\[::\]|::):(?<port>\d+)/u
  )
  if (!match?.groups?.host || !match.groups.port) {
    return null
  }

  return `http://${normalizeEndpointHost(match.groups.host)}:${match.groups.port}`
}

function inferModelHint(image: string, labels: Record<string, string>) {
  const imageTag = image.split(":").slice(1).join(":").trim()
  const imageMatch = image.match(/:([a-z0-9][a-z0-9._-]*)$/iu)

  return (
    labels["binary-farm.agent.model"] ||
    labels.MODEL ||
    imageMatch?.[1] ||
    imageTag ||
    null
  )
}

async function readRequestedModel(request: Request) {
  const url = new URL(request.url)
  const queryModel = url.searchParams.get("model")
  if (queryModel) {
    return queryModel.trim() || null
  }

  const contentType = request.headers.get("content-type") || ""
  if (!contentType.toLowerCase().includes("application/json")) {
    return null
  }

  try {
    const body = (await request.clone().json()) as { model?: unknown }
    return typeof body.model === "string" && body.model.trim()
      ? body.model.trim()
      : null
  } catch {
    return null
  }
}

function scoreAgent(agent: Omit<LiveAgent, "score">, requestedModel: string | null) {
  let score = 0

  if (requestedModel && agent.modelHint === requestedModel) {
    score += 100
  } else if (
    requestedModel &&
    agent.modelHint?.toLowerCase() === requestedModel.toLowerCase()
  ) {
    score += 75
  }

  if (agent.endpoint.includes("/v1")) {
    score += 5
  }

  return score
}

function listLiveAgents(
  hostRuntime: HostRuntimeMap,
  requestedModel: string | null
) {
  const agents: LiveAgent[] = []

  for (const runtime of hostRuntime.values()) {
    const online = runtime.transport === "local" || Boolean(runtime.socket)
    if (!online) {
      continue
    }

    const containers = Array.isArray(runtime.inventory?.containers)
      ? runtime.inventory?.containers
      : []

    for (let index = 0; index < containers.length; index += 1) {
      const container = containers[index]
      const record = isRecord(container) ? container : {}
      const image = readString(record, ["Image", "image"])
      const labels = isRecord(record.Labels)
        ? Object.fromEntries(
            Object.entries(record.Labels).flatMap(([key, value]) =>
              typeof value === "string" && value.trim()
                ? [[key, value.trim()]]
                : []
            )
          )
        : {}
      if (!image.toLowerCase().includes("llama.cpp")) {
        continue
      }

      const status = inferContainerStatus(record)
      if (!status.includes("running") && !status.includes("up")) {
        continue
      }

      const ports = readString(record, ["Ports", "ports"])
      const endpoint = inferEndpoint(ports)
      if (!endpoint) {
        continue
      }

      const name =
        readString(record, ["Names", "Name", "name"]) ||
        `${runtime.hostname || runtime.hostId}-llama-${index + 1}`

      const agent = {
        id:
          readString(record, ["ID", "Id", "id"]) ||
          `${runtime.hostId}:${name}:${index}`,
        name,
        hostId: runtime.hostId,
        endpoint,
        modelHint: inferModelHint(image, labels),
      }

      agents.push({
        ...agent,
        score: scoreAgent(agent, requestedModel),
      })
    }
  }

  return agents.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

function buildProxyUrl(endpoint: string, request: Request, path?: string) {
  const incoming = new URL(request.url)
  const upstream = new URL(endpoint)
  const pathname = path?.trim() || incoming.pathname

  upstream.pathname = `${upstream.pathname.replace(/\/+$/u, "")}/${pathname.replace(/^\/+/u, "")}`
  upstream.search = incoming.search
  return upstream
}

function copyRequestHeaders(request: Request, agent: LiveAgent) {
  const headers = new Headers()

  for (const [name, value] of request.headers) {
    if (HOP_BY_HOP_HEADERS.has(name.toLowerCase())) {
      continue
    }

    headers.set(name, value)
  }

  headers.set("x-binary-farm-agent-id", agent.id)
  headers.set("x-binary-farm-agent-name", agent.name)
  headers.set("x-binary-farm-agent-host-id", agent.hostId)

  return headers
}

export async function proxyOpenAICompatibleRequest({
  request,
  hostRuntime,
  path,
}: ProxyAgentParams) {
  const requestedModel = await readRequestedModel(request)
  const agent = listLiveAgents(hostRuntime, requestedModel)[0]

  if (!agent) {
    return Response.json(
      { ok: false, error: "No running llama.cpp agent is available" },
      { status: 503 }
    )
  }

  const upstream = await fetch(buildProxyUrl(agent.endpoint, request, path), {
    method: request.method,
    headers: copyRequestHeaders(request, agent),
    body:
      request.method === "GET" || request.method === "HEAD"
        ? undefined
        : request.body,
    redirect: "manual",
  })

  const headers = new Headers(upstream.headers)
  headers.set("x-binary-farm-agent-id", agent.id)
  headers.set("x-binary-farm-agent-name", agent.name)
  headers.set("x-binary-farm-agent-host-id", agent.hostId)

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  })
}
