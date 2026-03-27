import { RiRefreshLine } from "@remixicon/react"
import { type ReactNode, useEffect, useMemo, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  createManagedAppRecord,
  deleteRegistryImage,
  deployManagedAppRecord,
  fetchRegistryImageDetails,
  loadRegistryPageData,
  type RegistryImageDetails,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

function readCreatedId(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null
  }

  const id = (value as { id?: unknown }).id
  return typeof id === "string" && id.trim() ? id.trim() : null
}

export function AppRegistryPage() {
  const { activeSubsection } = useSectionRouteState("apps")
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const loader = useMemo(
    () => (signal: AbortSignal) => loadRegistryPageData(signal, page, pageSize),
    [page, pageSize]
  )
  const resource = useSectionData(loader)
  const data = resource.data

  return (
    <PageShell
      eyebrow="Apps"
      title="Registry"
      description="Images stored by Binary Farm's internal registry."
      subsections={sectionById.apps.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <RegistryLoading /> : null}
      {!data && resource.error ? (
        <LoadError message={resource.error} onRetry={resource.reload} />
      ) : null}
      {data ? (
        <RegistryContent
          page={page}
          onPageChange={setPage}
          data={data}
          onReload={resource.reload}
        />
      ) : null}
    </PageShell>
  )
}

function RegistryContent({
  data,
  page,
  onPageChange,
  onReload,
}: {
  data: Awaited<ReturnType<typeof loadRegistryPageData>>
  page: number
  onPageChange: (page: number) => void
  onReload: () => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [details, setDetails] = useState<RegistryImageDetails | null>(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState<string | null>(null)
  const [deployImage, setDeployImage] = useState<RegistryImageDetails | null>(null)
  const [appName, setAppName] = useState("")
  const [deploying, setDeploying] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)

  const selectedRow =
    data.images.find((image) => image.id === selectedId) ?? null
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize))

  useEffect(() => {
    if (!selectedRow) {
      setDetails(null)
      setDetailsError(null)
      return
    }

    const controller = new AbortController()
    setDetailsLoading(true)
    setDetailsError(null)

    void fetchRegistryImageDetails(
      selectedRow.repository,
      selectedRow.tag,
      controller.signal
    )
      .then((response) => {
        setDetails(response.image)
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return
        }

        setDetailsError(
          error instanceof Error ? error.message : "Unable to load image details"
        )
      })
      .finally(() => {
        setDetailsLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [selectedRow?.repository, selectedRow?.tag])

  useEffect(() => {
    if (!deployImage) {
      return
    }

    const suggested =
      deployImage.repository.split("/").at(-1)?.replace(/[^a-z0-9-]+/giu, "-") ||
      "registry-app"
    setAppName(suggested)
  }, [deployImage?.repository, deployImage?.reference])

  async function handleCreateDeployment() {
    if (!deployImage) {
      return
    }

    setDeploying(true)
    setResult(null)
    try {
      const imageRef = `${deployImage.domain}/${deployImage.repository}:${deployImage.reference}`
      const response = await createManagedAppRecord({
        name: appName.trim(),
        image: imageRef,
        desiredStatus: "running",
      })
      const createdId = readCreatedId(response.app)
      if (createdId) {
        await deployManagedAppRecord(createdId)
      }
      setDeployImage(null)
      setResult(`Created deployment from ${imageRef}.`)
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to create deployment"
      )
    } finally {
      setDeploying(false)
    }
  }

  async function handleDelete(imageId: string) {
    const row = data.images.find((entry) => entry.id === imageId)
    if (!row) {
      return
    }

    setDeletingId(imageId)
    setResult(null)
    try {
      await deleteRegistryImage(row.repository, row.tag)
      if (selectedId === imageId) {
        setSelectedId(null)
      }
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to delete image"
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-border bg-background p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="rounded-none">
            {data.total} images
          </Badge>
          <Badge variant="outline" className="rounded-none">
            page {data.page} / {totalPages}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onReload}>
            <RiRefreshLine className="size-4" />
            Refresh
          </Button>
        </div>
      </div>

      {result ? (
        <div className="rounded-none border border-border bg-background p-4 text-sm text-muted-foreground">
          {result}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-none border border-border bg-background">
        <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
          Stored images
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="px-4 py-3 font-medium">Repository</th>
                <th className="px-4 py-3 font-medium">Tag</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Pulled</th>
                <th className="px-4 py-3 font-medium">Pushed</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.images.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    No registry images stored yet.
                  </td>
                </tr>
              ) : (
                data.images.map((image) => (
                  <tr key={image.id} className="border-b border-border">
                    <td className="px-4 py-4">
                      <button
                        type="button"
                        className="text-left"
                        onClick={() => setSelectedId(image.id)}
                      >
                        <div className="font-medium">{image.repository}</div>
                        <div className="text-xs text-muted-foreground">
                          {image.digest.slice(0, 24)}
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {image.tag}
                    </td>
                    <td className="px-4 py-4">
                      <Badge variant="outline" className="rounded-none">
                        {image.source}
                      </Badge>
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {image.pullCount}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {new Date(image.pushedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedId(image.id)}
                        >
                          Details
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDeployImage({
                              repository: image.repository,
                              reference: image.tag,
                              digest: image.digest,
                              mediaType: image.mediaType,
                              size: image.size,
                              storageKey: "",
                              configDigest: null,
                              pushedBy: image.pushedBy,
                              source: image.source,
                              pullCount: image.pullCount,
                              createdAt: image.pushedAt,
                              updatedAt: image.pushedAt,
                              tags: [image.tag],
                              domain: window.location.host,
                            })
                          }
                        >
                          Deploy
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleDelete(image.id)}
                          disabled={deletingId === image.id}
                        >
                          {deletingId === image.id ? "Deleting..." : "Delete"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          Previous
        </Button>
        <div className="text-sm text-muted-foreground">
          Showing {(page - 1) * data.pageSize + 1}-
          {Math.min(page * data.pageSize, data.total)} of {data.total}
        </div>
        <Button
          variant="outline"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
        >
          Next
        </Button>
      </div>

      <Sheet open={Boolean(selectedId)} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{selectedRow?.repository ?? "Registry image"}</SheetTitle>
          </SheetHeader>
          <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0">
            {detailsLoading ? <Skeleton className="h-48 rounded-none" /> : null}
            {detailsError ? (
              <div className="rounded-none border border-destructive/30 p-4 text-sm text-destructive">
                {detailsError}
              </div>
            ) : null}
            {details ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="rounded-none">
                    {details.reference}
                  </Badge>
                  <Badge variant="outline" className="rounded-none">
                    {details.source}
                  </Badge>
                  <Badge variant="outline" className="rounded-none">
                    pulls: {details.pullCount}
                  </Badge>
                </div>
                <DetailRow label="Pull ref">
                  {details.domain}/{details.repository}:{details.reference}
                </DetailRow>
                <DetailRow label="Digest">{details.digest}</DetailRow>
                <DetailRow label="Media type">{details.mediaType}</DetailRow>
                <DetailRow label="Size">{formatBytes(details.size)}</DetailRow>
                <DetailRow label="Pushed by">{details.pushedBy || "unknown"}</DetailRow>
                <DetailRow label="Pushed at">
                  {new Date(details.updatedAt).toLocaleString()}
                </DetailRow>
                <DetailRow label="First seen">
                  {new Date(details.createdAt).toLocaleString()}
                </DetailRow>
                <DetailRow label="Storage">{details.storageKey}</DetailRow>
                <DetailRow label="Config digest">
                  {details.configDigest || "none"}
                </DetailRow>
                <DetailRow label="Pull count">
                  {String(details.pullCount)}
                </DetailRow>
                <DetailRow label="Tags">
                  {details.tags.length ? details.tags.join(", ") : "none"}
                </DetailRow>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setDeployImage(details)}
                  >
                    Deploy from image
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void handleDelete(selectedRow?.id || "")}
                    disabled={!selectedRow || deletingId === selectedRow.id}
                  >
                    {selectedRow && deletingId === selectedRow.id
                      ? "Deleting..."
                      : "Delete image"}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={Boolean(deployImage)} onOpenChange={(open) => !open && setDeployImage(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Deploy from registry image</DialogTitle>
            <DialogDescription>
              Create a managed app that pulls directly from the Binary Farm registry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="registry-app-name">App name</Label>
              <Input
                id="registry-app-name"
                value={appName}
                onChange={(event) => setAppName(event.target.value)}
                placeholder="team-api"
              />
            </div>
            {deployImage ? (
              <div className="rounded-none border border-border bg-background p-4 text-sm text-muted-foreground">
                {deployImage.domain}/{deployImage.repository}:{deployImage.reference}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeployImage(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreateDeployment()}
              disabled={deploying || !appName.trim()}
            >
              {deploying ? "Creating..." : "Create deployment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function DetailRow({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="grid gap-1 sm:grid-cols-[110px_1fr] sm:gap-3">
      <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
        {label}
      </div>
      <div className="text-sm break-all text-foreground">{children}</div>
    </div>
  )
}

function formatBytes(value: number) {
  if (value < 1024) {
    return `${value} B`
  }

  const units = ["KB", "MB", "GB", "TB"]
  let current = value / 1024
  let unitIndex = 0

  while (current >= 1024 && unitIndex < units.length - 1) {
    current /= 1024
    unitIndex += 1
  }

  return `${current.toFixed(1)} ${units[unitIndex]}`
}

function RegistryLoading() {
  return <Skeleton className="h-[70vh] rounded-none" />
}

function LoadError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-6">
      <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
        Could not load registry
      </div>
      <div className="flex items-center justify-between gap-3 pt-4">
        <div className="text-sm text-muted-foreground">{message}</div>
        <Button variant="outline" className="rounded-none" onClick={onRetry}>
          <RiRefreshLine className="size-4" />
          Retry
        </Button>
      </div>
    </div>
  )
}
