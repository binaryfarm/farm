import { RiRefreshLine } from "@remixicon/react"
import { useEffect, useMemo, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  loadImagesPageData,
  pullManagedImage,
  removeManagedImage,
  type ImagesPageData,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

export type ImagesPageProps = {
  data?: ImagesPageData
}

type ImageAction = "pull" | "remove" | null

export function ImagesPage({ data }: ImagesPageProps = {}) {
  const { activeSubsection } = useSectionRouteState("images")
  const resource = useSectionData(loadImagesPageData, !data)
  const resolved = data ?? resource.data
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null)
  const [targetHostId, setTargetHostId] = useState("__unassigned__")
  const [reference, setReference] = useState("")
  const [imageAction, setImageAction] = useState<ImageAction>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const showCatalog = activeSubsection !== "pull"
  const showPull = activeSubsection === "pull"

  const selectedImage = useMemo(
    () =>
      resolved?.images.find((image) => image.id === selectedImageId) ?? null,
    [resolved?.images, selectedImageId]
  )

  useEffect(() => {
    if (!selectedImage || !resolved) {
      return
    }

    setTargetHostId(
      selectedImage.hostIds[0] ??
        resolved.hostOptions[0]?.id ??
        "__unassigned__"
    )
    setReference(selectedImage.reference)
    setActionMessage(null)
  }, [resolved, selectedImage])

  async function handlePullImage() {
    if (!reference.trim() || targetHostId === "__unassigned__") {
      setActionMessage("Choose a host and image reference first.")
      return
    }

    setImageAction("pull")
    setActionMessage(null)
    try {
      const response = await pullManagedImage({
        hostId: targetHostId,
        image: reference.trim(),
      })
      setActionMessage(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 3000)
      )
      resource.reload()
    } catch (error) {
      setActionMessage(
        error instanceof Error ? error.message : "Unable to pull image"
      )
    } finally {
      setImageAction(null)
    }
  }

  async function handleRemoveImage() {
    if (!reference.trim() || targetHostId === "__unassigned__") {
      setActionMessage("Choose a host and image reference first.")
      return
    }

    setImageAction("remove")
    setActionMessage(null)
    try {
      const response = await removeManagedImage({
        hostId: targetHostId,
        ref: reference.trim(),
      })
      setActionMessage(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 3000)
      )
      resource.reload()
    } catch (error) {
      setActionMessage(
        error instanceof Error ? error.message : "Unable to remove image"
      )
    } finally {
      setImageAction(null)
    }
  }

  return (
    <PageShell
      eyebrow="Images"
      title="Images"
      subsections={sectionById.images.subsections}
      activeSubsection={activeSubsection}
    >
      {!resolved && resource.loading ? (
        <ImagesLoading />
      ) : !resolved && resource.error ? (
        <ImagesError message={resource.error} onRetry={resource.reload} />
      ) : resolved && showCatalog ? (
        <ImagesContent
          data={resolved}
          onOpen={(id) => setSelectedImageId(id)}
          onReload={resource.reload}
        />
      ) : null}

      {resolved && showPull ? (
        <div
          id="pull"
          className="space-y-4 rounded-none border border-border bg-background p-4"
        >
          <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
            Fleet actions
          </div>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel>Host</FieldLabel>
              <FieldContent>
                <Select value={targetHostId} onValueChange={setTargetHostId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select host" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__unassigned__">Unassigned</SelectItem>
                    {resolved.hostOptions.map((host) => (
                      <SelectItem key={host.id} value={host.id}>
                        {host.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldContent>
            </Field>
            <Field>
              <FieldLabel htmlFor="fleet-image-reference">Reference</FieldLabel>
              <FieldContent>
                <Input
                  id="fleet-image-reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="ghcr.io/acme/edge-api:main"
                />
                <FieldDescription>
                  Pull or remove the exact tag or digest on the selected host.
                </FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>

          <div className="flex flex-wrap gap-2">
            <Button
              className="rounded-none"
              onClick={() => void handlePullImage()}
              disabled={imageAction === "pull"}
            >
              {imageAction === "pull" ? "Pulling..." : "Pull image"}
            </Button>
            <Button
              variant="destructive"
              className="rounded-none"
              onClick={() => void handleRemoveImage()}
              disabled={imageAction === "remove"}
            >
              {imageAction === "remove" ? "Removing..." : "Remove image"}
            </Button>
            <div className="flex items-center text-xs text-muted-foreground">
              {actionMessage
                ? "The result from the last action is visible in the image detail sheet."
                : "Open any image to prefill this form."}
            </div>
          </div>
        </div>
      ) : null}

      <Sheet
        open={Boolean(selectedImage)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedImageId(null)
          }
        }}
      >
        <SheetContent className="w-full sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>
              {selectedImage?.reference ?? "Image details"}
            </SheetTitle>
          </SheetHeader>
          {selectedImage && resolved ? (
            <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary" className="rounded-none">
                  {selectedImage.hostCount} host
                  {selectedImage.hostCount === 1 ? "" : "s"}
                </Badge>
                <Badge
                  variant={selectedImage.dangling ? "outline" : "secondary"}
                  className="rounded-none"
                >
                  {selectedImage.dangling ? "dangling" : "cataloged"}
                </Badge>
                <Badge variant="outline" className="rounded-none">
                  {selectedImage.containers} container
                  {selectedImage.containers === 1 ? "" : "s"}
                </Badge>
              </div>

              <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
                <RowPair label="Image ID" value={selectedImage.id} />
                <RowPair label="Size" value={selectedImage.size} />
                <RowPair label="Created" value={selectedImage.created} />
                <RowPair
                  label="Hosts"
                  value={
                    selectedImage.hostNames.length
                      ? selectedImage.hostNames.join(", ")
                      : "No host recorded"
                  }
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                  Pull or remove
                </div>
                <FieldGroup>
                  <Field>
                    <FieldLabel>Host</FieldLabel>
                    <FieldContent>
                      <Select
                        value={targetHostId}
                        onValueChange={setTargetHostId}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select host" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__unassigned__">
                            Unassigned
                          </SelectItem>
                          {resolved.hostOptions.map((host) => (
                            <SelectItem key={host.id} value={host.id}>
                              {host.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FieldContent>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="image-reference">Reference</FieldLabel>
                    <FieldContent>
                      <Input
                        id="image-reference"
                        value={reference}
                        onChange={(event) => setReference(event.target.value)}
                        placeholder="ghcr.io/acme/edge-api:main"
                      />
                      <FieldDescription>
                        Use the tag or digest you want to pull or remove on the
                        selected host.
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                </FieldGroup>

                <div className="flex flex-wrap gap-2">
                  <Button
                    className="rounded-none"
                    onClick={() => void handlePullImage()}
                    disabled={imageAction === "pull"}
                  >
                    {imageAction === "pull" ? "Pulling..." : "Pull image"}
                  </Button>
                  <Button
                    variant="destructive"
                    className="rounded-none"
                    onClick={() => void handleRemoveImage()}
                    disabled={imageAction === "remove"}
                  >
                    {imageAction === "remove" ? "Removing..." : "Remove image"}
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-none"
                    onClick={() => setSelectedImageId(null)}
                  >
                    Close
                  </Button>
                </div>

                {actionMessage ? (
                  <pre className="max-h-40 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground">
                    <code>{actionMessage}</code>
                  </pre>
                ) : null}
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </PageShell>
  )
}

function ImagesContent({
  data,
  onOpen,
  onReload,
}: {
  data: ImagesPageData
  onOpen: (id: string) => void
  onReload: () => void
}) {
  return (
    <div id="catalog" className="flex flex-col gap-4">
      <div className="rounded-none border border-border bg-background">
        <div className="border-b border-border px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="text-lg font-semibold text-foreground">
              Image table
            </div>
            <Button variant="outline" size="sm" onClick={onReload}>
              <RiRefreshLine className="size-4" />
              Refresh
            </Button>
          </div>
        </div>
        <div className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Host count</TableHead>
                <TableHead>Containers</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-28">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.images.map((image) => (
                <TableRow key={image.id}>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpen(image.id)}
                          className="text-left font-medium text-foreground hover:underline"
                        >
                          {image.reference}
                        </button>
                        {image.dangling ? (
                          <Badge variant="outline" className="rounded-none">
                            dangling
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {image.id}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{image.hostCount}</TableCell>
                  <TableCell>{image.containers}</TableCell>
                  <TableCell>{image.size}</TableCell>
                  <TableCell>{image.created}</TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-none"
                      onClick={() => onOpen(image.id)}
                    >
                      Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

function RowPair({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[120px_1fr] sm:gap-3">
      <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
        {label}
      </div>
      <div className="text-sm break-all text-foreground">{value}</div>
    </div>
  )
}

function ImagesLoading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="rounded-none border border-border bg-background p-4"
          >
            <div className="border-b border-border pb-3">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-7 w-16" />
            </div>
            <div className="pt-3">
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="rounded-none border border-border bg-background p-4">
          <div className="border-b border-border">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-64" />
          </div>
          <div className="space-y-3 py-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-none border border-border bg-background p-4">
            <div className="border-b border-border">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-40" />
            </div>
            <div className="space-y-3 py-4">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function ImagesError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-6">
      <div className="border-b border-border pb-4">
        <div className="text-lg font-semibold text-foreground">
          Could not load images
        </div>
        <div className="text-sm text-muted-foreground">
          The live image catalog could not be assembled from the host data.
        </div>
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
