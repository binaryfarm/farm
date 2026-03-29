import { randomUUID } from "node:crypto"

import { ensureOperator } from "../auth/session"
import { logActivity } from "../db/db"
import { normalizeOperatorRole } from "../db/users"
import { controlPlaneStateRepository } from "../db/system"
import { registryRepository } from "../db/registry"
import { verifyOperatorCredentials } from "../security"
import type { AppContext, RouteMap } from "../routes/types"
import {
  appendUploadChunk,
  cacheBlobBytes,
  cacheManifestBytes,
  cancelUpload,
  deleteBlobBody,
  deleteManifestBody,
  finalizeBlobUpload,
  getBlobBody,
  getManifestBody,
  hashManifestBody,
  loadRegistryStorageSettings,
  putManifestBody,
  readUploadState,
} from "./storage"
import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"

const REGISTRY_API_VERSION = "registry/2.0"
const DEFAULT_MANIFEST_MEDIA_TYPE = "application/vnd.oci.image.manifest.v1+json"

type RegistryAuth = {
  id: string
  username: string
  email: string | null
  role: "admin" | "operator"
}

type ParsedRegistryRoute =
  | { kind: "base" }
  | { kind: "catalog" }
  | { kind: "tags"; repository: string }
  | { kind: "manifest"; repository: string; reference: string }
  | { kind: "blob"; repository: string; digest: string }
  | { kind: "upload-start"; repository: string }
  | { kind: "upload-status"; repository: string; uuid: string }

function registryHeaders(init?: HeadersInit) {
  const headers = new Headers(init)
  headers.set("Docker-Distribution-API-Version", REGISTRY_API_VERSION)
  headers.set("X-Content-Type-Options", "nosniff")
  return headers
}

function registryJson(data: unknown, init: ResponseInit = {}) {
  const headers = registryHeaders(init.headers)
  headers.set("content-type", "application/json; charset=utf-8")
  return new Response(JSON.stringify(data), {
    ...init,
    headers,
  })
}

function registryError(
  status: number,
  code: string,
  message: string,
  detail: unknown = null
) {
  return registryJson(
    {
      errors: [
        {
          code,
          message,
          detail,
        },
      ],
    },
    { status }
  )
}

function registryAuthChallenge() {
  const response = UNAUTHORIZED("Registry authentication required")
  response.headers.set("WWW-Authenticate", 'Basic realm="Binary Farm Registry"')
  response.headers.set("Docker-Distribution-API-Version", REGISTRY_API_VERSION)
  return response
}

function parseBasicAuth(request: Request) {
  const header = request.headers.get("authorization") || ""
  const [scheme, token] = header.split(/\s+/u)
  if (scheme?.toLowerCase() !== "basic" || !token) {
    return null
  }

  try {
    const decoded = Buffer.from(token, "base64").toString("utf8")
    const separator = decoded.indexOf(":")
    if (separator < 0) {
      return null
    }

    return {
      username: decoded.slice(0, separator),
      password: decoded.slice(separator + 1),
    }
  } catch {
    return null
  }
}

async function authenticateRegistryRequest(
  request: Request
): Promise<RegistryAuth | null> {
  const credentials = parseBasicAuth(request)
  if (!credentials) {
    return null
  }

  const user = await verifyOperatorCredentials(
    credentials.username,
    credentials.password
  )
  if (!user) {
    return null
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: normalizeOperatorRole(user.role),
  }
}

async function requireRegistryAuth(
  request: Request,
  needsWrite = false
): Promise<RegistryAuth | Response> {
  const auth = await authenticateRegistryRequest(request)
  if (!auth) {
    return registryAuthChallenge()
  }

  if (needsWrite && auth.role !== "admin") {
    return FORBIDDEN("Registry write access requires admin role")
  }

  return auth
}

function parseRegistryRoute(pathname: string): ParsedRegistryRoute | null {
  const parts = pathname.split("/").filter(Boolean)
  if (parts[0] !== "v2") {
    return null
  }

  if (parts.length === 1) {
    return { kind: "base" }
  }

  if (parts[1] === "_catalog") {
    return { kind: "catalog" }
  }

  const tagsIndex = parts.indexOf("tags")
  if (tagsIndex > 1 && parts[tagsIndex + 1] === "list") {
    return {
      kind: "tags",
      repository: parts.slice(1, tagsIndex).join("/"),
    }
  }

  const manifestsIndex = parts.indexOf("manifests")
  if (manifestsIndex > 1 && parts[manifestsIndex + 1]) {
    return {
      kind: "manifest",
      repository: parts.slice(1, manifestsIndex).join("/"),
      reference: decodeURIComponent(parts[manifestsIndex + 1]),
    }
  }

  const blobsIndex = parts.indexOf("blobs")
  if (blobsIndex > 1 && parts[blobsIndex + 1] === "uploads") {
    return parts[blobsIndex + 2]
      ? {
        kind: "upload-status",
        repository: parts.slice(1, blobsIndex).join("/"),
        uuid: parts[blobsIndex + 2],
      }
      : {
        kind: "upload-start",
        repository: parts.slice(1, blobsIndex).join("/"),
      }
  }

  if (blobsIndex > 1 && parts[blobsIndex + 1]) {
    return {
      kind: "blob",
      repository: parts.slice(1, blobsIndex).join("/"),
      digest: decodeURIComponent(parts[blobsIndex + 1]),
    }
  }

  return null
}

function readRequestBytes(request: Request) {
  return request.arrayBuffer().then((buffer) => new Uint8Array(buffer))
}

function parseManifestReferences(body: Uint8Array) {
  try {
    const parsed = JSON.parse(Buffer.from(body).toString("utf8")) as {
      config?: { digest?: string }
      layers?: Array<{ digest?: string }>
    }

    const refs: Array<{ digest: string; kind: string }> = []
    if (parsed.config?.digest) {
      refs.push({ digest: parsed.config.digest, kind: "config" })
    }

    for (const layer of parsed.layers ?? []) {
      if (layer.digest) {
        refs.push({ digest: layer.digest, kind: "layer" })
      }
    }

    return refs
  } catch {
    return []
  }
}

function upstreamRepositoryName(repository: string) {
  return repository.includes("/") ? repository : `library/${repository}`
}

function parseBearerChallenge(header: string) {
  if (!header.toLowerCase().startsWith("bearer ")) {
    return null
  }

  const pairs = header
    .slice(7)
    .split(",")
    .map((entry) => entry.trim())
    .map((entry) => {
      const separator = entry.indexOf("=")
      return separator >= 0
        ? [
          entry.slice(0, separator).trim(),
          entry.slice(separator + 1).trim().replace(/^"|"$/gu, ""),
        ]
        : null
    })
    .filter(Boolean) as Array<[string, string]>

  return Object.fromEntries(pairs)
}

async function fetchUpstream(path: string, init: RequestInit = {}) {
  const settings = await loadRegistryStorageSettings()
  const upstreamUrl = new URL(path, settings.upstreamRegistry)
  let response = await fetch(upstreamUrl, init)

  if (response.status === 401) {
    const challenge = response.headers.get("www-authenticate")
    const parsed = challenge ? parseBearerChallenge(challenge) : null
    if (parsed?.realm) {
      const tokenUrl = new URL(parsed.realm)
      if (parsed.service) {
        tokenUrl.searchParams.set("service", parsed.service)
      }
      if (parsed.scope) {
        tokenUrl.searchParams.set("scope", parsed.scope)
      }

      const tokenResponse = await fetch(tokenUrl)
      const payload = (await tokenResponse.json().catch(() => null)) as
        | { token?: string; access_token?: string }
        | null
      const token = payload?.token || payload?.access_token
      if (token) {
        const headers = new Headers(init.headers)
        headers.set("authorization", `Bearer ${token}`)
        response = await fetch(upstreamUrl, {
          ...init,
          headers,
        })
      }
    }
  }

  return response
}

async function tryCacheUpstreamManifest(repository: string, reference: string) {
  const settings = await loadRegistryStorageSettings()
  if (!settings.upstreamEnabled) {
    return null
  }

  const upstreamRepository = upstreamRepositoryName(repository)
  const response = await fetchUpstream(`/v2/${upstreamRepository}/manifests/${reference}`, {
    headers: {
      accept:
        "application/vnd.oci.image.manifest.v1+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.docker.distribution.manifest.list.v2+json",
    },
  })

  if (!response.ok) {
    return null
  }

  const body = new Uint8Array(await response.arrayBuffer())
  const digest =
    response.headers.get("docker-content-digest") || hashManifestBody(body)
  const mediaType =
    response.headers.get("content-type") || DEFAULT_MANIFEST_MEDIA_TYPE
  const stored = await cacheManifestBytes(repository, digest, body, mediaType)
  const refs = parseManifestReferences(body)
  await registryRepository.putManifest({
    repository,
    digest,
    mediaType,
    size: body.length,
    storageKey: stored.storageKey,
    source: "proxy",
    tag: reference.includes(":") ? null : reference,
    blobDigests: refs,
  })
  return await registryRepository.getManifestByReference(repository, reference)
}

async function tryCacheUpstreamBlob(repository: string, digest: string) {
  const settings = await loadRegistryStorageSettings()
  if (!settings.upstreamEnabled) {
    return null
  }

  const upstreamRepository = upstreamRepositoryName(repository)
  const response = await fetchUpstream(`/v2/${upstreamRepository}/blobs/${digest}`)
  if (!response.ok) {
    return null
  }

  const bytes = new Uint8Array(await response.arrayBuffer())
  const stored = await cacheBlobBytes(digest, bytes)
  await registryRepository.putBlob({
    digest,
    mediaType: response.headers.get("content-type"),
    size: bytes.length,
    storageKey: stored.storageKey,
  })
  return await registryRepository.getBlob(digest)
}

async function handleManifestGet(
  request: Request,
  repository: string,
  reference: string
) {
  const cached =
    await registryRepository.getManifestByReference(repository, reference) ||
    (await tryCacheUpstreamManifest(repository, reference))

  if (!cached) {
    return registryError(404, "MANIFEST_UNKNOWN", "Manifest not found", {
      repository,
      reference,
    })
  }

  await registryRepository.incrementManifestPull(cached.repository, cached.digest)
  const stored = await getManifestBody(cached.storageKey, cached.mediaType)
  if (!stored) {
    return registryError(404, "MANIFEST_UNKNOWN", "Manifest storage missing", {
      repository,
      reference,
    })
  }

  const headers = registryHeaders({
    "content-type": cached.mediaType,
    "docker-content-digest": cached.digest,
    "content-length": String(stored.size),
  })

  return new Response(request.method === "HEAD" ? null : stored.body, {
    status: 200,
    headers,
  })
}

async function handleManifestPut(
  request: Request,
  auth: RegistryAuth,
  repository: string,
  reference: string
) {
  const body = await readRequestBytes(request)
  const digest = hashManifestBody(body)
  if (reference.includes(":") && reference !== digest) {
    return registryError(400, "DIGEST_INVALID", "Manifest digest mismatch", {
      reference,
      digest,
    })
  }

  const mediaType =
    request.headers.get("content-type") || DEFAULT_MANIFEST_MEDIA_TYPE
  const refs = parseManifestReferences(body)
  for (const ref of refs) {
    const exists =
      await registryRepository.getBlob(ref.digest) ||
      (await tryCacheUpstreamBlob(repository, ref.digest))
    if (!exists) {
      return registryError(400, "BLOB_UNKNOWN", "Referenced blob not found", {
        repository,
        digest: ref.digest,
      })
    }
  }

  const stored = await putManifestBody(repository, digest, body, mediaType)
  await registryRepository.putManifest({
    repository,
    digest,
    mediaType,
    size: body.length,
    storageKey: stored.storageKey,
    pushedBy: auth.username,
    source: "local",
    tag: reference.includes(":") ? null : reference,
    blobDigests: refs,
  })

  const headers = registryHeaders({
    location: `/v2/${repository}/manifests/${reference.includes(":") ? digest : reference}`,
    "docker-content-digest": digest,
  })

  return new Response(null, { status: 201, headers })
}

async function handleBlobGet(
  request: Request,
  repository: string,
  digest: string
) {
  const cached =
    await registryRepository.getBlob(digest) ||
    (await tryCacheUpstreamBlob(repository, digest))
  if (!cached) {
    return registryError(404, "BLOB_UNKNOWN", "Blob not found", {
      repository,
      digest,
    })
  }

  await registryRepository.incrementBlobPull(digest)
  const stored = await getBlobBody(cached.storageKey, cached.mediaType)
  if (!stored) {
    return registryError(404, "BLOB_UNKNOWN", "Blob storage missing", {
      repository,
      digest,
    })
  }

  const headers = registryHeaders({
    "docker-content-digest": digest,
    "content-length": String(stored.size),
    ...(stored.contentType ? { "content-type": stored.contentType } : {}),
  })
  return new Response(request.method === "HEAD" ? null : stored.body, {
    status: 200,
    headers,
  })
}

async function handleBlobUploadStart(repository: string) {
  const uuid = randomUUID()
  const url = `/v2/${repository}/blobs/uploads/${uuid}`
  await appendUploadChunk(uuid, new Uint8Array())
  return new Response(null, {
    status: 202,
    headers: registryHeaders({
      location: url,
      range: "0-0",
      "docker-upload-uuid": uuid,
    }),
  })
}

async function handleBlobUploadPatch(request: Request, repository: string, uuid: string) {
  const chunk = await readRequestBytes(request)
  const state = await appendUploadChunk(uuid, chunk)
  return new Response(null, {
    status: 202,
    headers: registryHeaders({
      location: `/v2/${repository}/blobs/uploads/${uuid}`,
      range: `0-${Math.max(0, state.size - 1)}`,
      "docker-upload-uuid": uuid,
    }),
  })
}

async function handleBlobUploadStatus(repository: string, uuid: string) {
  const state = await readUploadState(uuid)
  if (!state) {
    return registryError(404, "BLOB_UPLOAD_UNKNOWN", "Upload session not found")
  }

  return new Response(null, {
    status: 204,
    headers: registryHeaders({
      location: `/v2/${repository}/blobs/uploads/${uuid}`,
      range: `0-${Math.max(0, state.size - 1)}`,
      "docker-upload-uuid": uuid,
    }),
  })
}

async function handleBlobUploadPut(request: Request, repository: string, uuid: string) {
  const url = new URL(request.url)
  const digest = url.searchParams.get("digest")
  if (!digest) {
    return registryError(400, "DIGEST_INVALID", "Missing digest query parameter")
  }

  const finalChunk = await readRequestBytes(request)
  if (finalChunk.length > 0) {
    await appendUploadChunk(uuid, finalChunk)
  }

  const stored = await finalizeBlobUpload(uuid, digest)
  await registryRepository.putBlob({
    digest,
    mediaType: request.headers.get("content-type"),
    size: stored.size,
    storageKey: stored.storageKey,
  })

  return new Response(null, {
    status: 201,
    headers: registryHeaders({
      location: `/v2/${repository}/blobs/${digest}`,
      range: `0-${Math.max(0, stored.size - 1)}`,
      "docker-upload-uuid": uuid,
      "docker-content-digest": digest,
    }),
  })
}

function paginateValues(values: string[], request: Request) {
  const url = new URL(request.url)
  const n = Number(url.searchParams.get("n") || values.length)
  const last = url.searchParams.get("last")
  const startIndex = last ? values.findIndex((value) => value === last) + 1 : 0
  const safeN = Number.isFinite(n) ? Math.max(1, Math.min(100, n)) : values.length
  const items = values.slice(startIndex, startIndex + safeN)
  const hasMore = startIndex + safeN < values.length
  return {
    items,
    last: hasMore ? items[items.length - 1] : null,
  }
}

export async function handleRegistryRequest(request: Request) {
  const route = parseRegistryRoute(new URL(request.url).pathname)
  if (!route) {
    return null
  }

  const needsWrite = !["GET", "HEAD"].includes(request.method.toUpperCase())
  const auth = await requireRegistryAuth(request, needsWrite)
  if (auth instanceof Response) {
    return auth
  }

  switch (route.kind) {
    case "base":
      return new Response(null, {
        status: 200,
        headers: registryHeaders(),
      })
    case "catalog": {
      const { repositories } = await registryRepository.listRepositories(500, 0)
      const paged = paginateValues(repositories, request)
      return registryJson({ repositories: paged.items }, {
        headers: paged.last
          ? {
            link: `</v2/_catalog?n=${paged.items.length}&last=${encodeURIComponent(
              paged.last
            )}>; rel="next"`,
          }
          : undefined,
      })
    }
    case "tags": {
      const paged = paginateValues(
        await registryRepository.listTags(route.repository),
        request
      )
      return registryJson({
        name: route.repository,
        tags: paged.items,
      })
    }
    case "manifest":
      if (request.method === "GET" || request.method === "HEAD") {
        return await handleManifestGet(request, route.repository, route.reference)
      }
      if (request.method === "PUT") {
        return await handleManifestPut(request, auth, route.repository, route.reference)
      }
      if (request.method === "DELETE") {
        return await deleteRegistryReference(route.repository, route.reference)
      }
      break
    case "blob":
      if (request.method === "GET" || request.method === "HEAD") {
        return await handleBlobGet(request, route.repository, route.digest)
      }
      break
    case "upload-start":
      if (request.method === "POST") {
        return await handleBlobUploadStart(route.repository)
      }
      break
    case "upload-status":
      if (request.method === "GET" || request.method === "HEAD") {
        return await handleBlobUploadStatus(route.repository, route.uuid)
      }
      if (request.method === "PATCH") {
        return await handleBlobUploadPatch(request, route.repository, route.uuid)
      }
      if (request.method === "PUT") {
        return await handleBlobUploadPut(request, route.repository, route.uuid)
      }
      if (request.method === "DELETE") {
        await cancelUpload(route.uuid)
        return new Response(null, {
          status: 204,
          headers: registryHeaders(),
        })
      }
      break
  }

  return registryError(405, "UNSUPPORTED", "Unsupported registry operation")
}

async function deleteRegistryReference(repository: string, reference: string) {
  const manifest = await registryRepository.getImage(repository, reference)
  if (!manifest) {
    return registryError(404, "MANIFEST_UNKNOWN", "Manifest not found", {
      repository,
      reference,
    })
  }

  if (reference.includes(":")) {
    await registryRepository.deleteManifest(repository, manifest.digest)
  } else {
    await registryRepository.deleteTag(repository, reference)
    if (await registryRepository.countManifestTags(repository, manifest.digest) > 0) {
      return new Response(null, {
        status: 202,
        headers: registryHeaders(),
      })
    }

    await registryRepository.deleteManifest(repository, manifest.digest)
  }

  await deleteManifestBody(manifest.storageKey)
  for (const blob of await registryRepository.listManifestBlobDigests(repository, manifest.digest)) {
    if (await registryRepository.countBlobReferences(blob.digest) > 0) {
      continue
    }

    const record = await registryRepository.getBlob(blob.digest)
    if (!record) {
      continue
    }

    await deleteBlobBody(record.storageKey)
    await registryRepository.deleteBlob(blob.digest)
  }

  await logActivity({
    eventType: "registry.manifest.deleted",
    detail: {
      repository,
      reference,
      digest: manifest.digest,
    },
  })

  return new Response(null, {
    status: 202,
    headers: registryHeaders(),
  })
}

export function registerRegistryRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/registry/images"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const url = new URL(request.url)
      const page = Number(url.searchParams.get("page") || 1)
      const pageSize = Number(url.searchParams.get("pageSize") || 25)
      return registryJson(await registryRepository.listImages(page, pageSize))
    },
  }

  app["/api/registry/image"] = {
    GET: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const url = new URL(request.url)
      const repository = url.searchParams.get("repository")?.trim() || ""
      const reference = url.searchParams.get("reference")?.trim() || ""
      if (!repository || !reference) {
        return registryError(400, "NAME_INVALID", "Missing repository or reference")
      }

      const image = await registryRepository.getImage(repository, reference)
      if (!image) {
        return registryError(404, "MANIFEST_UNKNOWN", "Image not found")
      }

      return registryJson({
        image: {
          ...image,
          repository,
          reference,
          domain:
            (await controlPlaneStateRepository.get("registry_domain")) ||
            new URL(request.url).host,
        },
      })
    },
    DELETE: async (request: Request) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      if (!(await ctx.isAdminOperator(request))) {
        return FORBIDDEN("Admin access required")
      }

      const url = new URL(request.url)
      const repository = url.searchParams.get("repository")?.trim() || ""
      const reference = url.searchParams.get("reference")?.trim() || ""
      if (!repository || !reference) {
        return registryError(400, "NAME_INVALID", "Missing repository or reference")
      }

      return await deleteRegistryReference(repository, reference)
    },
  }
}
