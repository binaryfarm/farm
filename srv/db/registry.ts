import { logActivity } from "./activity"
import { db } from "./db"

export type RegistryRepositoryRow = {
  name: string
  created_at: number
  updated_at: number
}

export type RegistryBlobRow = {
  digest: string
  media_type: string | null
  size: number
  storage_key: string
  pull_count: number
  created_at: number
  updated_at: number
}

export type RegistryManifestRow = {
  repository: string
  digest: string
  media_type: string
  size: number
  storage_key: string
  config_digest: string | null
  pushed_by: string | null
  source: string
  pull_count: number
  created_at: number
  updated_at: number
}

export type RegistryManifestBlobRow = {
  repository: string
  manifest_digest: string
  blob_digest: string
  kind: string
  created_at: number
}

export type RegistryTagRow = {
  repository: string
  tag: string
  manifest_digest: string
  created_at: number
  updated_at: number
}

export type RegistryManifestRecord = {
  repository: string
  digest: string
  mediaType: string
  size: number
  storageKey: string
  configDigest: string | null
  pushedBy: string | null
  source: string
  pullCount: number
  createdAt: number
  updatedAt: number
  tags: string[]
}

export type RegistryBlobRecord = {
  digest: string
  mediaType: string | null
  size: number
  storageKey: string
  pullCount: number
  createdAt: number
  updatedAt: number
}

export type RegistryImageListItem = {
  id: string
  repository: string
  tag: string
  digest: string
  mediaType: string
  size: number
  pushedAt: number
  pushedBy: string | null
  source: string
  pullCount: number
}

type RegistryListRow = {
  repository: string
  tag: string
  digest: string
  media_type: string
  size: number
  pushed_by: string | null
  source: string
  pull_count: number
  updated_at: number
}

const upsertRepositoryStmt = db.query(`
  INSERT INTO registry_repositories (name, created_at, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT(name) DO UPDATE SET
    updated_at = excluded.updated_at
`)

const upsertBlobStmt = db.query(`
  INSERT INTO registry_blobs (digest, media_type, size, storage_key, pull_count, created_at, updated_at)
  VALUES (?, ?, ?, ?, 0, ?, ?)
  ON CONFLICT(digest) DO UPDATE SET
    media_type = excluded.media_type,
    size = excluded.size,
    storage_key = excluded.storage_key,
    updated_at = excluded.updated_at
`)

const getBlobStmt = db.query<RegistryBlobRow, [string]>(`
  SELECT digest, media_type, size, storage_key, pull_count, created_at, updated_at
  FROM registry_blobs
  WHERE digest = ?
`)

const incrementBlobPullStmt = db.query(`
  UPDATE registry_blobs
  SET pull_count = pull_count + 1,
      updated_at = ?
  WHERE digest = ?
`)

const deleteBlobStmt = db.query(`
  DELETE FROM registry_blobs
  WHERE digest = ?
`)

const upsertManifestStmt = db.query(`
  INSERT INTO registry_manifests (
    repository,
    digest,
    media_type,
    size,
    storage_key,
    config_digest,
    pushed_by,
    source,
    pull_count,
    created_at,
    updated_at
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  ON CONFLICT(repository, digest) DO UPDATE SET
    media_type = excluded.media_type,
    size = excluded.size,
    storage_key = excluded.storage_key,
    config_digest = excluded.config_digest,
    pushed_by = excluded.pushed_by,
    source = excluded.source,
    updated_at = excluded.updated_at
`)

const getManifestByDigestStmt = db.query<RegistryManifestRow, [string, string]>(`
  SELECT repository, digest, media_type, size, storage_key, config_digest, pushed_by, source, pull_count, created_at, updated_at
  FROM registry_manifests
  WHERE repository = ? AND digest = ?
`)

const getManifestByTagStmt = db.query<
  RegistryManifestRow & Pick<RegistryTagRow, "tag">,
  [string, string]
>(`
  SELECT
    m.repository,
    m.digest,
    m.media_type,
    m.size,
    m.storage_key,
    m.config_digest,
    m.pushed_by,
    m.source,
    m.pull_count,
    m.created_at,
    m.updated_at,
    t.tag
  FROM registry_tags t
  JOIN registry_manifests m
    ON m.repository = t.repository
   AND m.digest = t.manifest_digest
  WHERE t.repository = ? AND t.tag = ?
`)

const incrementManifestPullStmt = db.query(`
  UPDATE registry_manifests
  SET pull_count = pull_count + 1,
      updated_at = ?
  WHERE repository = ? AND digest = ?
`)

const deleteManifestStmt = db.query(`
  DELETE FROM registry_manifests
  WHERE repository = ? AND digest = ?
`)

const deleteManifestBlobLinksStmt = db.query(`
  DELETE FROM registry_manifest_blobs
  WHERE repository = ? AND manifest_digest = ?
`)

const insertManifestBlobLinkStmt = db.query(`
  INSERT OR REPLACE INTO registry_manifest_blobs (
    repository,
    manifest_digest,
    blob_digest,
    kind,
    created_at
  )
  VALUES (?, ?, ?, ?, ?)
`)

const listManifestBlobDigestsStmt = db.query<RegistryManifestBlobRow, [string, string]>(`
  SELECT repository, manifest_digest, blob_digest, kind, created_at
  FROM registry_manifest_blobs
  WHERE repository = ? AND manifest_digest = ?
`)

const countBlobReferencesStmt = db.query<{ count: number }, [string]>(`
  SELECT COUNT(*) AS count
  FROM registry_manifest_blobs
  WHERE blob_digest = ?
`)

const upsertTagStmt = db.query(`
  INSERT INTO registry_tags (repository, tag, manifest_digest, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(repository, tag) DO UPDATE SET
    manifest_digest = excluded.manifest_digest,
    updated_at = excluded.updated_at
`)

const listTagsStmt = db.query<Pick<RegistryTagRow, "tag">, [string]>(`
  SELECT tag
  FROM registry_tags
  WHERE repository = ?
  ORDER BY tag
`)

const deleteTagStmt = db.query(`
  DELETE FROM registry_tags
  WHERE repository = ? AND tag = ?
`)

const listRepositoriesStmt = db.query<Pick<RegistryRepositoryRow, "name">, [number, number]>(`
  SELECT name
  FROM registry_repositories
  ORDER BY name
  LIMIT ? OFFSET ?
`)

const countRepositoriesStmt = db.query<{ count: number }, []>(`
  SELECT COUNT(*) AS count
  FROM registry_repositories
`)

const listImagesStmt = db.query<RegistryListRow, [number, number]>(`
  SELECT
    t.repository,
    t.tag,
    m.digest,
    m.media_type,
    m.size,
    m.pushed_by,
    m.source,
    m.pull_count,
    m.updated_at
  FROM registry_tags t
  JOIN registry_manifests m
    ON m.repository = t.repository
   AND m.digest = t.manifest_digest
  ORDER BY m.updated_at DESC, t.repository, t.tag
  LIMIT ? OFFSET ?
`)

const countImagesStmt = db.query<{ count: number }, []>(`
  SELECT COUNT(*) AS count
  FROM registry_tags
`)

const listManifestTagsStmt = db.query<Pick<RegistryTagRow, "tag">, [string, string]>(`
  SELECT tag
  FROM registry_tags
  WHERE repository = ? AND manifest_digest = ?
  ORDER BY tag
`)

const countManifestTagsStmt = db.query<{ count: number }, [string, string]>(`
  SELECT COUNT(*) AS count
  FROM registry_tags
  WHERE repository = ? AND manifest_digest = ?
`)

function mapBlob(row: RegistryBlobRow): RegistryBlobRecord {
  return {
    digest: row.digest,
    mediaType: row.media_type,
    size: row.size,
    storageKey: row.storage_key,
    pullCount: row.pull_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapManifest(row: RegistryManifestRow): RegistryManifestRecord {
  return {
    repository: row.repository,
    digest: row.digest,
    mediaType: row.media_type,
    size: row.size,
    storageKey: row.storage_key,
    configDigest: row.config_digest,
    pushedBy: row.pushed_by,
    source: row.source,
    pullCount: row.pull_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tags: listManifestTagsStmt
      .all(row.repository, row.digest)
      .map((entry) => entry.tag),
  }
}

export function ensureRepository(name: string) {
  const now = Date.now()
  upsertRepositoryStmt.run(name, now, now)
}

export function putRegistryBlob(input: {
  digest: string
  mediaType?: string | null
  size: number
  storageKey: string
}) {
  const now = Date.now()
  upsertBlobStmt.run(
    input.digest,
    input.mediaType ?? null,
    input.size,
    input.storageKey,
    now,
    now
  )
  return getRegistryBlob(input.digest)
}

export function getRegistryBlob(digest: string) {
  const row = getBlobStmt.get(digest)
  return row ? mapBlob(row) : null
}

export function incrementRegistryBlobPull(digest: string) {
  incrementBlobPullStmt.run(Date.now(), digest)
}

export function putRegistryManifest(input: {
  repository: string
  digest: string
  mediaType: string
  size: number
  storageKey: string
  configDigest?: string | null
  pushedBy?: string | null
  source?: string
  tag?: string | null
  blobDigests?: Array<{ digest: string; kind: string }>
}) {
  const now = Date.now()
  ensureRepository(input.repository)
  upsertManifestStmt.run(
    input.repository,
    input.digest,
    input.mediaType,
    input.size,
    input.storageKey,
    input.configDigest ?? null,
    input.pushedBy ?? null,
    input.source ?? "local",
    now,
    now
  )

  deleteManifestBlobLinksStmt.run(input.repository, input.digest)
  for (const entry of input.blobDigests ?? []) {
    insertManifestBlobLinkStmt.run(
      input.repository,
      input.digest,
      entry.digest,
      entry.kind,
      now
    )
  }

  if (input.tag?.trim()) {
    upsertTagStmt.run(input.repository, input.tag.trim(), input.digest, now, now)
  }

  logActivity({
    eventType: "registry.manifest.put",
    detail: {
      repository: input.repository,
      digest: input.digest,
      tag: input.tag ?? null,
      source: input.source ?? "local",
    },
  })

  return getRegistryManifestByDigest(input.repository, input.digest)
}

export function getRegistryManifestByDigest(repository: string, digest: string) {
  const row = getManifestByDigestStmt.get(repository, digest)
  return row ? mapManifest(row) : null
}

export function getRegistryManifestByReference(repository: string, reference: string) {
  if (reference.includes(":")) {
    return getRegistryManifestByDigest(repository, reference)
  }

  const row = getManifestByTagStmt.get(repository, reference)
  return row ? mapManifest(row) : null
}

export function incrementRegistryManifestPull(repository: string, digest: string) {
  incrementManifestPullStmt.run(Date.now(), repository, digest)
}

export function listRegistryTags(repository: string) {
  return listTagsStmt.all(repository).map((row) => row.tag)
}

export function listRegistryRepositories(limit = 100, offset = 0) {
  const rows = listRepositoriesStmt.all(limit, offset).map((row) => row.name)
  return {
    repositories: rows,
    total: countRepositoriesStmt.get()?.count ?? 0,
  }
}

export function listRegistryImages(page = 1, pageSize = 25) {
  const safePage = Math.max(1, Math.floor(page))
  const safePageSize = Math.max(1, Math.min(100, Math.floor(pageSize)))
  const offset = (safePage - 1) * safePageSize
  const rows = listImagesStmt.all(safePageSize, offset).map((row) => ({
    id: `${row.repository}:${row.tag}`,
    repository: row.repository,
    tag: row.tag,
    digest: row.digest,
    mediaType: row.media_type,
    size: row.size,
    pushedAt: row.updated_at,
    pushedBy: row.pushed_by,
    source: row.source,
    pullCount: row.pull_count,
  }))

  return {
    images: rows satisfies RegistryImageListItem[],
    page: safePage,
    pageSize: safePageSize,
    total: countImagesStmt.get()?.count ?? 0,
  }
}

export function getRegistryImage(repository: string, reference: string) {
  return getRegistryManifestByReference(repository, reference)
}

export function listManifestBlobDigests(repository: string, digest: string) {
  return listManifestBlobDigestsStmt
    .all(repository, digest)
    .map((row) => ({ digest: row.blob_digest, kind: row.kind }))
}

export function deleteRegistryTag(repository: string, tag: string) {
  deleteTagStmt.run(repository, tag)
}

export function deleteRegistryManifest(repository: string, digest: string) {
  deleteManifestBlobLinksStmt.run(repository, digest)
  deleteManifestStmt.run(repository, digest)
}

export function deleteRegistryBlob(digest: string) {
  deleteBlobStmt.run(digest)
}

export function countManifestTags(repository: string, digest: string) {
  return countManifestTagsStmt.get(repository, digest)?.count ?? 0
}

export function countBlobReferences(digest: string) {
  return countBlobReferencesStmt.get(digest)?.count ?? 0
}
