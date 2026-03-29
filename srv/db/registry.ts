import type { SQL } from "bun"

import { logActivity } from "./activity"
import { hydrateModel, hydrateModels, Model, persistedPayload, Repository } from "./common"

export class RegistryRepositoryRecord extends Model {
  name: string
  created_at: number
  updated_at: number

  constructor() {
    super("registry_repositories")
    this.name = ""
    this.created_at = 0
    this.updated_at = 0
  }
}

export class RegistryBlob extends Model {
  digest: string
  media_type: string | null
  size: number
  storage_key: string
  pull_count: number
  created_at: number
  updated_at: number

  constructor() {
    super("registry_blobs")
    this.digest = ""
    this.media_type = null
    this.size = 0
    this.storage_key = ""
    this.pull_count = 0
    this.created_at = 0
    this.updated_at = 0
  }

  get mediaType() {
    return this.media_type
  }

  get storageKey() {
    return this.storage_key
  }

  get pullCount() {
    return this.pull_count
  }

  get createdAt() {
    return this.created_at
  }

  get updatedAt() {
    return this.updated_at
  }
}

export class RegistryManifest extends Model {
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

  constructor() {
    super("registry_manifests")
    this.repository = ""
    this.digest = ""
    this.media_type = ""
    this.size = 0
    this.storage_key = ""
    this.config_digest = null
    this.pushed_by = null
    this.source = "local"
    this.pull_count = 0
    this.created_at = 0
    this.updated_at = 0
  }

  get mediaType() {
    return this.media_type
  }

  get storageKey() {
    return this.storage_key
  }

  get configDigest() {
    return this.config_digest
  }

  get pushedBy() {
    return this.pushed_by
  }

  get pullCount() {
    return this.pull_count
  }

  get createdAt() {
    return this.created_at
  }

  get updatedAt() {
    return this.updated_at
  }
}

export class RegistryManifestBlob extends Model {
  repository: string
  manifest_digest: string
  blob_digest: string
  kind: string
  created_at: number

  constructor() {
    super("registry_manifest_blobs")
    this.repository = ""
    this.manifest_digest = ""
    this.blob_digest = ""
    this.kind = ""
    this.created_at = 0
  }

  get manifestDigest() {
    return this.manifest_digest
  }

  get blobDigest() {
    return this.blob_digest
  }

  get createdAt() {
    return this.created_at
  }
}

export class RegistryTag extends Model {
  repository: string
  tag: string
  manifest_digest: string
  created_at: number
  updated_at: number

  constructor() {
    super("registry_tags")
    this.repository = ""
    this.tag = ""
    this.manifest_digest = ""
    this.created_at = 0
    this.updated_at = 0
  }

  get manifestDigest() {
    return this.manifest_digest
  }

  get createdAt() {
    return this.created_at
  }

  get updatedAt() {
    return this.updated_at
  }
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

type RegistryImageListRecord = RegistryManifest & Pick<RegistryTag, "tag">

function toPersistedRegistryRepository(input: {
  name: string
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    name: input.name,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toPersistedRegistryBlob(input: {
  digest: string
  mediaType: string | null
  size: number
  storageKey: string
  pullCount?: number
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    digest: input.digest,
    media_type: input.mediaType,
    size: input.size,
    storage_key: input.storageKey,
    pull_count: input.pullCount ?? 0,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toPersistedRegistryManifest(input: {
  repository: string
  digest: string
  mediaType: string
  size: number
  storageKey: string
  configDigest: string | null
  pushedBy: string | null
  source: string
  pullCount?: number
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    repository: input.repository,
    digest: input.digest,
    media_type: input.mediaType,
    size: input.size,
    storage_key: input.storageKey,
    config_digest: input.configDigest,
    pushed_by: input.pushedBy,
    source: input.source,
    pull_count: input.pullCount ?? 0,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toPersistedRegistryManifestBlob(input: {
  repository: string
  manifestDigest: string
  blobDigest: string
  kind: string
  createdAt: number
}) {
  return persistedPayload.from({
    repository: input.repository,
    manifest_digest: input.manifestDigest,
    blob_digest: input.blobDigest,
    kind: input.kind,
    created_at: input.createdAt,
  })
}

function toPersistedRegistryTag(input: {
  repository: string
  tag: string
  manifestDigest: string
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    repository: input.repository,
    tag: input.tag,
    manifest_digest: input.manifestDigest,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toBlobRecord(row: RegistryBlob): RegistryBlobRecord {
  return {
    digest: row.digest,
    mediaType: row.mediaType,
    size: row.size,
    storageKey: row.storageKey,
    pullCount: row.pullCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function toManifestRecord(
  row: RegistryManifest,
  tags: string[]
): RegistryManifestRecord {
  return {
    repository: row.repository,
    digest: row.digest,
    mediaType: row.mediaType,
    size: row.size,
    storageKey: row.storageKey,
    configDigest: row.configDigest,
    pushedBy: row.pushedBy,
    source: row.source,
    pullCount: row.pullCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags,
  }
}

export class RegistryRepositoryRepository extends Repository<RegistryRepositoryRecord> {
  constructor(sql: SQL) {
    super(sql, new RegistryRepositoryRecord())
  }

  async ensureRepo(name: string) {
    const normalized = name.trim()
    if (!normalized) {
      throw new Error("Repository name is required")
    }

    const now = Date.now()
    const row = toPersistedRegistryRepository({
      name: normalized,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO registry_repositories ${this.sql(row)}
      ON CONFLICT(name) DO UPDATE SET
        updated_at = excluded.updated_at
    `
  }

  async list(limit = 100, offset = 0) {
    const rows = await this.sql<RegistryRepositoryRecord[]>`
      SELECT name, created_at, updated_at
      FROM registry_repositories
      ORDER BY name
      LIMIT ${limit} OFFSET ${offset}
    `
    return hydrateModels(this.model, rows)
  }

  async count() {
    const [row] = await this.sql<Array<{ count: number | string | bigint }>>`
      SELECT COUNT(*) AS count
      FROM registry_repositories
    `
    return row ? Number(row.count) : 0
  }
}

export class RegistryBlobRepository extends Repository<RegistryBlob> {
  constructor(sql: SQL) {
    super(sql, new RegistryBlob())
  }

  async putBlob(input: {
    digest: string
    mediaType?: string | null
    size: number
    storageKey: string
  }) {
    const now = Date.now()
    const row = toPersistedRegistryBlob({
      digest: input.digest,
      mediaType: input.mediaType ?? null,
      size: input.size,
      storageKey: input.storageKey,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO registry_blobs ${this.sql(row)}
      ON CONFLICT(digest) DO UPDATE SET
        media_type = excluded.media_type,
        size = excluded.size,
        storage_key = excluded.storage_key,
        updated_at = excluded.updated_at
    `
    return await this.get(input.digest)
  }

  async get(digest: string) {
    const [row] = await this.sql<RegistryBlob[]>`
      SELECT digest, media_type, size, storage_key, pull_count, created_at, updated_at
      FROM registry_blobs
      WHERE digest = ${digest}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async incrementPull(digest: string) {
    await this.sql`
      UPDATE registry_blobs
      SET pull_count = pull_count + 1,
          updated_at = ${Date.now()}
      WHERE digest = ${digest}
    `
  }

  async remove(digest: string) {
    await this.sql`
      DELETE FROM registry_blobs
      WHERE digest = ${digest}
    `
  }
}

export class RegistryManifestRepository extends Repository<RegistryManifest> {
  constructor(sql: SQL) {
    super(sql, new RegistryManifest())
  }

  async putManifest(input: {
    repository: string
    digest: string
    mediaType: string
    size: number
    storageKey: string
    configDigest?: string | null
    pushedBy?: string | null
    source?: string
  }) {
    const now = Date.now()
    const row = toPersistedRegistryManifest({
      repository: input.repository,
      digest: input.digest,
      mediaType: input.mediaType,
      size: input.size,
      storageKey: input.storageKey,
      configDigest: input.configDigest ?? null,
      pushedBy: input.pushedBy ?? null,
      source: input.source ?? "local",
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO registry_manifests ${this.sql(row)}
      ON CONFLICT(repository, digest) DO UPDATE SET
        media_type = excluded.media_type,
        size = excluded.size,
        storage_key = excluded.storage_key,
        config_digest = excluded.config_digest,
        pushed_by = excluded.pushed_by,
        source = excluded.source,
        updated_at = excluded.updated_at
    `
    return await this.getByDigest(input.repository, input.digest)
  }

  async getByDigest(repository: string, digest: string) {
    const [row] = await this.sql<RegistryManifest[]>`
      SELECT repository, digest, media_type, size, storage_key, config_digest, pushed_by, source, pull_count, created_at, updated_at
      FROM registry_manifests
      WHERE repository = ${repository} AND digest = ${digest}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async getByTag(repository: string, tag: string) {
    const [row] = await this.sql<RegistryManifest[]>`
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
        m.updated_at
      FROM registry_tags t
      JOIN registry_manifests m
        ON m.repository = t.repository
       AND m.digest = t.manifest_digest
      WHERE t.repository = ${repository} AND t.tag = ${tag}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async incrementPull(repository: string, digest: string) {
    await this.sql`
      UPDATE registry_manifests
      SET pull_count = pull_count + 1,
          updated_at = ${Date.now()}
      WHERE repository = ${repository} AND digest = ${digest}
    `
  }

  async remove(repository: string, digest: string) {
    await this.sql`
      DELETE FROM registry_manifests
      WHERE repository = ${repository} AND digest = ${digest}
    `
  }

  async listImages(page = 1, pageSize = 25) {
    const safePage = Math.max(1, Math.floor(page))
    const safePageSize = Math.max(1, Math.min(100, Math.floor(pageSize)))
    const offset = (safePage - 1) * safePageSize
    const rows = await this.sql<RegistryImageListRecord[]>`
      SELECT
        t.repository,
        t.tag,
        m.digest,
        m.media_type,
        m.size,
        m.pushed_by,
        m.source,
        m.pull_count,
        m.updated_at,
        m.storage_key,
        m.config_digest,
        m.created_at
      FROM registry_tags t
      JOIN registry_manifests m
        ON m.repository = t.repository
       AND m.digest = t.manifest_digest
      ORDER BY m.updated_at DESC, t.repository, t.tag
      LIMIT ${safePageSize} OFFSET ${offset}
    `
    const images = rows.map((row) => ({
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
    })) satisfies RegistryImageListItem[]

    const [countRow] = await this.sql<Array<{ count: number | string | bigint }>>`
      SELECT COUNT(*) AS count
      FROM registry_tags
    `

    return {
      images,
      page: safePage,
      pageSize: safePageSize,
      total: countRow ? Number(countRow.count) : 0,
    }
  }
}

export class RegistryManifestBlobRepository extends Repository<RegistryManifestBlob> {
  constructor(sql: SQL) {
    super(sql, new RegistryManifestBlob())
  }

  async replaceLinks(
    repository: string,
    manifestDigest: string,
    entries: Array<{ digest: string; kind: string }>
  ) {
    await this.sql`
      DELETE FROM registry_manifest_blobs
      WHERE repository = ${repository} AND manifest_digest = ${manifestDigest}
    `

    const now = Date.now()
    for (const entry of entries) {
      const row = toPersistedRegistryManifestBlob({
        repository,
        manifestDigest,
        blobDigest: entry.digest,
        kind: entry.kind,
        createdAt: now,
      })
      await this.sql`
        INSERT OR REPLACE INTO registry_manifest_blobs ${this.sql(row)}
      `
    }
  }

  async listByManifest(repository: string, manifestDigest: string) {
    const rows = await this.sql<RegistryManifestBlob[]>`
      SELECT repository, manifest_digest, blob_digest, kind, created_at
      FROM registry_manifest_blobs
      WHERE repository = ${repository} AND manifest_digest = ${manifestDigest}
      ORDER BY created_at
    `
    return hydrateModels(this.model, rows)
  }

  async countBlobReferences(digest: string) {
    const [row] = await this.sql<Array<{ count: number | string | bigint }>>`
      SELECT COUNT(*) AS count
      FROM registry_manifest_blobs
      WHERE blob_digest = ${digest}
    `
    return row ? Number(row.count) : 0
  }

  async removeByManifest(repository: string, manifestDigest: string) {
    await this.sql`
      DELETE FROM registry_manifest_blobs
      WHERE repository = ${repository} AND manifest_digest = ${manifestDigest}
    `
  }
}

export class RegistryTagRepository extends Repository<RegistryTag> {
  constructor(sql: SQL) {
    super(sql, new RegistryTag())
  }

  async putTag(repository: string, tag: string, manifestDigest: string) {
    const now = Date.now()
    const row = toPersistedRegistryTag({
      repository,
      tag,
      manifestDigest,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO registry_tags ${this.sql(row)}
      ON CONFLICT(repository, tag) DO UPDATE SET
        manifest_digest = excluded.manifest_digest,
        updated_at = excluded.updated_at
    `
  }

  async listTags(repository: string) {
    const rows = await this.sql<RegistryTag[]>`
      SELECT repository, tag, manifest_digest, created_at, updated_at
      FROM registry_tags
      WHERE repository = ${repository}
      ORDER BY tag
    `
    return hydrateModels(this.model, rows)
  }

  async listManifestTags(repository: string, manifestDigest: string) {
    const rows = await this.sql<RegistryTag[]>`
      SELECT repository, tag, manifest_digest, created_at, updated_at
      FROM registry_tags
      WHERE repository = ${repository} AND manifest_digest = ${manifestDigest}
      ORDER BY tag
    `
    return hydrateModels(this.model, rows)
  }

  async countManifestTags(repository: string, manifestDigest: string) {
    const [row] = await this.sql<Array<{ count: number | string | bigint }>>`
      SELECT COUNT(*) AS count
      FROM registry_tags
      WHERE repository = ${repository} AND manifest_digest = ${manifestDigest}
    `
    return row ? Number(row.count) : 0
  }

  async remove(repository: string, tag: string) {
    await this.sql`
      DELETE FROM registry_tags
      WHERE repository = ${repository} AND tag = ${tag}
    `
  }
}

export class RegistryRepository {
  private readonly repositories: RegistryRepositoryRepository
  private readonly blobs: RegistryBlobRepository
  private readonly manifests: RegistryManifestRepository
  private readonly manifestBlobs: RegistryManifestBlobRepository
  private readonly tags: RegistryTagRepository

  constructor(
    repositories: RegistryRepositoryRepository,
    blobs: RegistryBlobRepository,
    manifests: RegistryManifestRepository,
    manifestBlobs: RegistryManifestBlobRepository,
    tags: RegistryTagRepository
  ) {
    this.repositories = repositories
    this.blobs = blobs
    this.manifests = manifests
    this.manifestBlobs = manifestBlobs
    this.tags = tags
  }

  async ensureRepo(name: string) {
    await this.repositories.ensureRepo(name)
  }

  async putBlob(input: {
    digest: string
    mediaType?: string | null
    size: number
    storageKey: string
  }) {
    return await this.blobs.putBlob(input)
  }

  async getBlob(digest: string) {
    const row = await this.blobs.get(digest)
    return row ? toBlobRecord(row) : null
  }

  async incrementBlobPull(digest: string) {
    await this.blobs.incrementPull(digest)
  }

  async putManifest(input: {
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
    await this.ensureRepo(input.repository)
    const manifest = await this.manifests.putManifest(input)
    await this.manifestBlobs.replaceLinks(
      input.repository,
      input.digest,
      input.blobDigests ?? []
    )
    if (input.tag?.trim()) {
      await this.tags.putTag(input.repository, input.tag.trim(), input.digest)
    }

    await logActivity({
      eventType: "registry.manifest.put",
      detail: {
        repository: input.repository,
        digest: input.digest,
        tag: input.tag ?? null,
        source: input.source ?? "local",
      },
    })

    if (!manifest) {
      return null
    }

    const tags = (await this.tags.listManifestTags(manifest.repository, manifest.digest)).map(
      (entry) => entry.tag
    )
    return toManifestRecord(manifest, tags)
  }

  async getManifestByDigest(repository: string, digest: string) {
    const row = await this.manifests.getByDigest(repository, digest)
    if (!row) {
      return null
    }
    const tags = (await this.tags.listManifestTags(row.repository, row.digest)).map(
      (entry) => entry.tag
    )
    return toManifestRecord(row, tags)
  }

  async getManifestByReference(repository: string, reference: string) {
    const row = reference.includes(":")
      ? await this.manifests.getByDigest(repository, reference)
      : await this.manifests.getByTag(repository, reference)

    if (!row) {
      return null
    }

    const tags = (await this.tags.listManifestTags(row.repository, row.digest)).map(
      (entry) => entry.tag
    )
    return toManifestRecord(row, tags)
  }

  async incrementManifestPull(repository: string, digest: string) {
    await this.manifests.incrementPull(repository, digest)
  }

  async listTags(repository: string) {
    return (await this.tags.listTags(repository)).map((row) => row.tag)
  }

  async listRepositories(limit = 100, offset = 0) {
    return {
      repositories: (await this.repositories.list(limit, offset)).map((row) => row.name),
      total: await this.repositories.count(),
    }
  }

  async listImages(page = 1, pageSize = 25) {
    return await this.manifests.listImages(page, pageSize)
  }

  async getImage(repository: string, reference: string) {
    return await this.getManifestByReference(repository, reference)
  }

  async listManifestBlobDigests(repository: string, digest: string) {
    return (await this.manifestBlobs.listByManifest(repository, digest)).map((row) => ({
      digest: row.blobDigest,
      kind: row.kind,
    }))
  }

  async deleteTag(repository: string, tag: string) {
    await this.tags.remove(repository, tag)
  }

  async deleteManifest(repository: string, digest: string) {
    await this.manifestBlobs.removeByManifest(repository, digest)
    await this.manifests.remove(repository, digest)
  }

  async deleteBlob(digest: string) {
    await this.blobs.remove(digest)
  }

  async countManifestTags(repository: string, digest: string) {
    return await this.tags.countManifestTags(repository, digest)
  }

  async countBlobReferences(digest: string) {
    return await this.manifestBlobs.countBlobReferences(digest)
  }
}

export let registryRepositoryRecordRepository: RegistryRepositoryRepository
export let registryBlobRepository: RegistryBlobRepository
export let registryManifestRepository: RegistryManifestRepository
export let registryManifestBlobRepository: RegistryManifestBlobRepository
export let registryTagRepository: RegistryTagRepository
export let registryRepository: RegistryRepository

export function initializeRegistryRepositories(sql: SQL) {
  registryRepositoryRecordRepository = new RegistryRepositoryRepository(sql)
  registryBlobRepository = new RegistryBlobRepository(sql)
  registryManifestRepository = new RegistryManifestRepository(sql)
  registryManifestBlobRepository = new RegistryManifestBlobRepository(sql)
  registryTagRepository = new RegistryTagRepository(sql)
  registryRepository = new RegistryRepository(
    registryRepositoryRecordRepository,
    registryBlobRepository,
    registryManifestRepository,
    registryManifestBlobRepository,
    registryTagRepository
  )
}
