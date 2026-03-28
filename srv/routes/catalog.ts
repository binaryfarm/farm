import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { ensureOperator } from "../auth/session"

import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { UNAUTHORIZED } from "srv/auth/response"

type CatalogMetadata = {
  name: string | null
  description: string | null
  image: string | null
  version: string | null
  stack: string | boolean | null
  tags: string[],
  file: string | null
}

const catalogDir = join(import.meta.dir, "..", "..", "catalog")
const safeCatalogName = /^[A-Za-z0-9_-]+$/

function parseCatalogMetadata(text: string, filename: string): CatalogMetadata {
  const parsed = Bun.YAML.parse(text) as unknown
  const document = Array.isArray(parsed) ? parsed[0] : parsed
  const record =
    document && typeof document === "object" && !Array.isArray(document)
      ? (document as Record<string, unknown>)
      : {}

  return {
    name:
      typeof record.name === "string" && record.name.trim()
        ? record.name.trim()
        : null,
    description:
      typeof record.description === "string" && record.description.trim()
        ? record.description.trim()
        : null,
    image:
      typeof record.image === "string" && record.image.trim()
        ? record.image.trim()
        : null,
    version:
      typeof record.version === "string" && record.version.trim()
        ? record.version.trim()
        : null,
    stack:
      typeof record.stack === "boolean"
        ? record.stack
        : typeof record.stack === "string" && record.stack.trim()
          ? record.stack.trim()
          : null,
    tags: Array.isArray(record.tags)
      ? record.tags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim())
        .filter(Boolean)
      : [],
    file: filename,
  }
}

async function listCatalogMetadata() {
  let entries
  try {
    entries = await readdir(catalogDir, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return []
    }

    throw error
  }

  const files = entries
    .map((entry) => ({
      entry,
      name: String(entry.name),
    }))
    .filter(({ entry, name }) => entry.isFile() && name.endsWith(".yaml"))
    .sort((a, b) => a.name.localeCompare(b.name))

  const metadata = await Promise.all(
    files.map(async ({ name }) => {
      const file = Bun.file(join(catalogDir, name))
      const text = await file.text()
      return parseCatalogMetadata(text, name)
    })
  )

  return metadata
}

export function registerCatalogRoutes(app: RouteMap, _ctx: AppContext) {
  app["/api/catalog"] = {
    GET: async (request: Request) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const catalog = await listCatalogMetadata()
      return Response.json({ catalog })
    },
  }

  app["/api/catalog/:name"] = {
    GET: async (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const name = request.params.name?.trim() || ""
      if (!safeCatalogName.test(name)) {
        return Response.json({ ok: false, error: "Invalid catalog name" }, { status: 400 })
      }

      const file = Bun.file(join(catalogDir, `${name}`))
      if (!(await file.exists())) {
        return Response.json({ ok: false, error: "Catalog entry not found" }, { status: 404 })
      }

      return new Response(file, {
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store, private",
          pragma: "no-cache",
          "x-content-type-options": "nosniff",
        },
      })
    },
  }
}
