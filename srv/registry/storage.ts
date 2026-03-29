import { createHash } from "node:crypto"
import { mkdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"

import { controlPlaneStateRepository } from "../db/system"

export type RegistryStorageSettings = {
  driver: "filesystem" | "s3"
  rootDir: string
  upstreamEnabled: boolean
  upstreamRegistry: string
  s3:
    | null
    | {
      bucket: string
      endpoint?: string
      region?: string
      accessKeyId?: string
      secretAccessKey?: string
      sessionToken?: string
      prefix: string
    }
}

type StoredBody = {
  body: BodyInit
  size: number
  contentType: string | null
}

type WritableBody = Uint8Array | ArrayBuffer | string | Blob

function toBlob(body: WritableBody, contentType?: string | null) {
  if (body instanceof Blob) {
    return body
  }

  if (body instanceof Uint8Array) {
    return new Blob([new Uint8Array(body)], {
      type: contentType ?? undefined,
    })
  }

  return new Blob([body], {
    type: contentType ?? undefined,
  })
}

async function readSetting(key: string, envKey?: string) {
  return (
    (await controlPlaneStateRepository.get(key)) ||
    (envKey ? process.env[envKey] || null : null)
  )
}

function normalizePrefix(prefix: string | null | undefined) {
  const normalized = prefix?.trim().replace(/^\/+|\/+$/gu, "") || ""
  return normalized
}

export async function loadRegistryStorageSettings(): Promise<RegistryStorageSettings> {
  const driverValue =
    (await readSetting(
      "registry_storage_driver",
      "BINARY_FARM_REGISTRY_STORAGE_DRIVER"
    )) ||
    "filesystem"
  const driver = driverValue === "s3" ? "s3" : "filesystem"
  const rootDir =
    (await readSetting("registry_storage_root", "BINARY_FARM_REGISTRY_STORAGE_ROOT")) ||
    join(process.cwd(), "data", "registry")
  const upstreamRegistry =
    (await readSetting("registry_upstream_registry", "BINARY_FARM_REGISTRY_UPSTREAM")) ||
    "https://registry-1.docker.io"
  const upstreamEnabled =
    ((await readSetting(
      "registry_upstream_enabled",
      "BINARY_FARM_REGISTRY_UPSTREAM_ENABLED"
    )) ||
      "true") !== "false"

  const bucket =
    (await readSetting("registry_s3_bucket", "BINARY_FARM_REGISTRY_S3_BUCKET")) || ""
  const s3 =
    driver === "s3" && bucket
      ? {
        bucket,
        endpoint:
          (await readSetting("registry_s3_endpoint", "BINARY_FARM_REGISTRY_S3_ENDPOINT")) ||
          undefined,
        region:
          (await readSetting("registry_s3_region", "BINARY_FARM_REGISTRY_S3_REGION")) ||
          undefined,
        accessKeyId:
          (await readSetting(
            "registry_s3_access_key_id",
            "BINARY_FARM_REGISTRY_S3_ACCESS_KEY_ID"
          )) || undefined,
        secretAccessKey:
          (await readSetting(
            "registry_s3_secret_access_key",
            "BINARY_FARM_REGISTRY_S3_SECRET_ACCESS_KEY"
          )) || undefined,
        sessionToken:
          (await readSetting(
            "registry_s3_session_token",
            "BINARY_FARM_REGISTRY_S3_SESSION_TOKEN"
          )) || undefined,
        prefix: normalizePrefix(
          await readSetting("registry_s3_prefix", "BINARY_FARM_REGISTRY_S3_PREFIX")
        ),
      }
      : null

  return {
    driver,
    rootDir,
    upstreamEnabled,
    upstreamRegistry,
    s3,
  }
}

function blobRelativePath(digest: string) {
  const [algorithm, hex] = digest.split(":")
  if (!algorithm || !hex) {
    throw new Error("Invalid digest")
  }

  return join("blobs", algorithm, hex.slice(0, 2), hex)
}

function manifestRelativePath(repository: string, digest: string) {
  const [algorithm, hex] = digest.split(":")
  if (!algorithm || !hex) {
    throw new Error("Invalid digest")
  }

  return join(
    "manifests",
    ...repository.split("/"),
    algorithm,
    `${hex}.json`
  )
}

function uploadRelativePath(uuid: string) {
  return join("uploads", `${uuid}.upload`)
}

function toS3Key(settings: RegistryStorageSettings, relativePath: string) {
  if (!settings.s3) {
    throw new Error("S3 storage is not configured")
  }

  return settings.s3.prefix
    ? `${settings.s3.prefix}/${relativePath.replace(/\\/gu, "/")}`
    : relativePath.replace(/\\/gu, "/")
}

function createS3Client(settings: RegistryStorageSettings) {
  if (!settings.s3) {
    throw new Error("S3 storage is not configured")
  }

  return new Bun.S3Client({
    bucket: settings.s3.bucket,
    endpoint: settings.s3.endpoint,
    region: settings.s3.region,
    accessKeyId: settings.s3.accessKeyId,
    secretAccessKey: settings.s3.secretAccessKey,
    sessionToken: settings.s3.sessionToken,
  })
}

async function ensureParentDir(path: string) {
  await mkdir(dirname(path), { recursive: true })
}

async function ensureRegistryDirs(settings: RegistryStorageSettings) {
  await mkdir(join(settings.rootDir, "uploads"), { recursive: true })
  if (settings.driver === "filesystem") {
    await mkdir(join(settings.rootDir, "blobs"), { recursive: true })
    await mkdir(join(settings.rootDir, "manifests"), { recursive: true })
  }
}

async function fileExists(path: string) {
  return await Bun.file(path).exists()
}

export async function appendUploadChunk(uuid: string, chunk: Uint8Array) {
  const settings = await loadRegistryStorageSettings()
  await ensureRegistryDirs(settings)
  const uploadPath = join(settings.rootDir, uploadRelativePath(uuid))
  await ensureParentDir(uploadPath)
  const file = Bun.file(uploadPath)
  const existing = (await file.exists()) ? new Uint8Array(await file.bytes()) : new Uint8Array()
  const combined = new Uint8Array(existing.length + chunk.length)
  combined.set(existing)
  combined.set(chunk, existing.length)
  await Bun.write(uploadPath, combined)
  return {
    path: uploadPath,
    size: combined.length,
  }
}

export async function readUploadState(uuid: string) {
  const settings = await loadRegistryStorageSettings()
  const uploadPath = join(settings.rootDir, uploadRelativePath(uuid))
  const file = Bun.file(uploadPath)
  if (!(await file.exists())) {
    return null
  }

  return {
    path: uploadPath,
    size: file.size,
  }
}

export async function cancelUpload(uuid: string) {
  const settings = await loadRegistryStorageSettings()
  const uploadPath = join(settings.rootDir, uploadRelativePath(uuid))
  await rm(uploadPath, { force: true })
}

async function writeBodyToStorage(
  relativePath: string,
  body: WritableBody,
  contentType?: string | null
) {
  const settings = await loadRegistryStorageSettings()
  await ensureRegistryDirs(settings)

  if (settings.driver === "filesystem") {
    const targetPath = join(settings.rootDir, relativePath)
    await ensureParentDir(targetPath)
    await Bun.write(targetPath, toBlob(body, contentType))
    return {
      storageKey: relativePath.replace(/\\/gu, "/"),
      path: targetPath,
    }
  }

  const client = createS3Client(settings)
  const key = toS3Key(settings, relativePath)
  await client.write(
    key,
    new Response(toBlob(body, contentType), {
      headers: contentType ? { "content-type": contentType } : undefined,
    })
  )
  return {
    storageKey: key,
    path: key,
  }
}

async function readBodyFromStorage(
  relativePathOrKey: string,
  contentType?: string | null
): Promise<StoredBody | null> {
  const settings = await loadRegistryStorageSettings()

  if (settings.driver === "filesystem") {
    const path = join(settings.rootDir, relativePathOrKey)
    const file = Bun.file(path)
    if (!(await file.exists())) {
      return null
    }

    return {
      body: file,
      size: file.size,
      contentType: contentType || file.type || null,
    }
  }

  const client = createS3Client(settings)
  const file = client.file(relativePathOrKey)
  if (!(await file.exists())) {
    return null
  }

  return {
    body: file,
    size: file.size,
    contentType: contentType || file.type || null,
  }
}

async function deleteStoredPath(relativePathOrKey: string) {
  const settings = await loadRegistryStorageSettings()

  if (settings.driver === "filesystem") {
    await rm(join(settings.rootDir, relativePathOrKey), { force: true })
    return
  }

  const client = createS3Client(settings)
  await client.delete(relativePathOrKey)
}

export async function finalizeBlobUpload(uuid: string, digest: string) {
  const upload = await readUploadState(uuid)
  if (!upload) {
    throw new Error("Upload session not found")
  }

  const bytes = await Bun.file(upload.path).bytes()
  const computed = `sha256:${createHash("sha256").update(bytes).digest("hex")}`
  if (computed !== digest) {
    throw new Error("Blob digest mismatch")
  }

  const relativePath = blobRelativePath(digest)
  const stored = await writeBodyToStorage(relativePath, bytes)
  await rm(upload.path, { force: true })
  return {
    digest,
    size: bytes.length,
    storageKey: stored.storageKey,
  }
}

export async function putBlobBytes(digest: string, bytes: Uint8Array) {
  const computed = `sha256:${createHash("sha256").update(bytes).digest("hex")}`
  if (computed !== digest) {
    throw new Error("Blob digest mismatch")
  }

  const relativePath = blobRelativePath(digest)
  const stored = await writeBodyToStorage(relativePath, bytes)
  return {
    digest,
    size: bytes.length,
    storageKey: stored.storageKey,
  }
}

export async function getBlobBody(storageKey: string, contentType?: string | null) {
  return await readBodyFromStorage(storageKey, contentType)
}

export async function deleteBlobBody(storageKey: string) {
  await deleteStoredPath(storageKey)
}

export async function putManifestBody(
  repository: string,
  digest: string,
  body: Uint8Array,
  mediaType: string
) {
  const relativePath = manifestRelativePath(repository, digest)
  const stored = await writeBodyToStorage(relativePath, body, mediaType)
  return {
    size: body.length,
    storageKey: stored.storageKey,
  }
}

export async function getManifestBody(storageKey: string, mediaType: string) {
  return await readBodyFromStorage(storageKey, mediaType)
}

export async function deleteManifestBody(storageKey: string) {
  await deleteStoredPath(storageKey)
}

export function hashManifestBody(body: Uint8Array) {
  return `sha256:${createHash("sha256").update(body).digest("hex")}`
}

export function parseDigestFromBody(body: Uint8Array) {
  return `sha256:${createHash("sha256").update(body).digest("hex")}`
}

export async function blobExistsByDigest(digest: string) {
  const settings = await loadRegistryStorageSettings()
  const relativePath = blobRelativePath(digest)

  if (settings.driver === "filesystem") {
    return await fileExists(join(settings.rootDir, relativePath))
  }

  const client = createS3Client(settings)
  return await client.exists(toS3Key(settings, relativePath))
}

export async function cacheBlobBytes(digest: string, bytes: Uint8Array) {
  return await putBlobBytes(digest, bytes)
}

export async function cacheManifestBytes(
  repository: string,
  digest: string,
  body: Uint8Array,
  mediaType: string
) {
  return await putManifestBody(repository, digest, body, mediaType)
}
