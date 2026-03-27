import { RiRefreshLine } from "@remixicon/react"
import { useEffect, useMemo, useState } from "react"

import { PageShell } from "@/components/page-shell"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
} from "@/components/ui/field"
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
  loadVolumesPageData,
  removeManagedVolume,
  type VolumeRow,
  type VolumesPageData,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

type BusyAction = "remove" | null

export function VolumesPage() {
  const { activeSubsection } = useSectionRouteState("volumes")
  const resource = useSectionData(loadVolumesPageData)
  const data = resource.data
  const [selectedVolumeId, setSelectedVolumeId] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<BusyAction>(null)
  const [result, setResult] = useState<string | null>(null)
  const [removeTargetVolume, setRemoveTargetVolume] =
    useState<VolumeRow | null>(null)

  const selectedVolume = useMemo(
    () =>
      data?.volumes.find((volume) => volume.id === selectedVolumeId) ?? null,
    [data?.volumes, selectedVolumeId]
  )

  useEffect(() => {
    setResult(null)
  }, [selectedVolume])

  async function handleRemoveVolume() {
    if (!removeTargetVolume) {
      return
    }

    setBusyAction("remove")
    setResult(null)
    try {
      const response = await removeManagedVolume({
        hostId: removeTargetVolume.hostId,
        name: removeTargetVolume.name,
      })
      setResult(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 3000)
      )
      resource.reload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to remove volume"
      )
    } finally {
      setBusyAction(null)
      setRemoveTargetVolume(null)
    }
  }

  return (
    <PageShell
      eyebrow="Volumes"
      title="Volumes"
      subsections={sectionById.volumes.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <VolumesLoading /> : null}
      {!data && resource.error ? (
        <LoadError
          title="Could not load volumes"
          message={resource.error}
          onRetry={resource.reload}
        />
      ) : null}
      {data ? (
        <VolumesContent
          data={data}
          onOpen={(id) => setSelectedVolumeId(id)}
          onRemove={setRemoveTargetVolume}
          onReload={resource.reload}
        />
      ) : null}

      <Sheet
        open={Boolean(selectedVolume)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedVolumeId(null)
          }
        }}
      >
        <SheetContent className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{selectedVolume?.name ?? "Volume details"}</SheetTitle>
          </SheetHeader>
          {selectedVolume ? (
            <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary" className="rounded-none">
                  {selectedVolume.kind}
                </Badge>
                <Badge
                  variant={
                    selectedVolume.attachedContainers > 0
                      ? "default"
                      : "outline"
                  }
                  className="rounded-none"
                >
                  {selectedVolume.attachedContainers} mount
                  {selectedVolume.attachedContainers === 1 ? "" : "s"}
                </Badge>
                <Badge variant="outline" className="rounded-none">
                  {selectedVolume.scope}
                </Badge>
              </div>

              <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
                <RowPair label="Host" value={selectedVolume.host} />
                <RowPair label="Driver" value={selectedVolume.driver} />
                <RowPair label="Mount hint" value={selectedVolume.mountHint} />
                <RowPair
                  label="Attached containers"
                  value={
                    selectedVolume.attachedNames.length
                      ? selectedVolume.attachedNames.join(", ")
                      : "unused"
                  }
                />
                <RowPair label="Created" value={selectedVolume.created} />
              </div>

              {result ? (
                <pre className="max-h-40 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground">
                  <code>{result}</code>
                </pre>
              ) : null}

              <div className="space-y-2">
                <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                  Actions
                </div>
                <FieldGroup>
                  <Field>
                    <FieldContent>
                      <FieldDescription>
                        Removing a volume sends the action to the selected host.
                        Use this only after you&apos;ve confirmed the data is no
                        longer needed.
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                </FieldGroup>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    className="rounded-none"
                    onClick={() => setRemoveTargetVolume(selectedVolume)}
                    disabled={busyAction === "remove"}
                  >
                    {busyAction === "remove" ? "Removing..." : "Remove volume"}
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-none"
                    onClick={() => setSelectedVolumeId(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
      <AlertDialog
        open={Boolean(removeTargetVolume)}
        onOpenChange={(open) => !open && setRemoveTargetVolume(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove volume</AlertDialogTitle>
            <AlertDialogDescription>
              Remove {removeTargetVolume?.name ?? "this volume"} from{" "}
              {removeTargetVolume?.host ?? "the selected host"}. Confirm this
              only after verifying the data is no longer needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeTargetVolume ? (
            <div className="rounded-none border border-border px-3 py-2 text-sm text-muted-foreground">
              <div className="text-foreground">{removeTargetVolume.name}</div>
              <div>{removeTargetVolume.host}</div>
              <div>{removeTargetVolume.mountHint}</div>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="rounded-none"
              onClick={() => void handleRemoveVolume()}
            >
              {busyAction === "remove" ? "Removing..." : "Remove volume"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  )
}

function VolumesContent({
  data,
  onOpen,
  onRemove,
  onReload,
}: {
  data: VolumesPageData
  onOpen: (id: string) => void
  onRemove: (volume: VolumeRow) => void
  onReload: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Volumes"
          value={String(data.summary.total)}
          note="Across all hosts"
        />
        <MetricCard
          label="Attached"
          value={String(data.summary.attached)}
          note="Observed in container mounts"
        />
        <MetricCard
          label="Unused"
          value={String(data.summary.unused)}
          note="Potential cleanup candidates"
        />
        <MetricCard
          label="NFS"
          value={String(data.summary.nfs)}
          note="Detected NFS-ish drivers/options"
        />
        <MetricCard
          label="Hosts"
          value={String(data.summary.hosts)}
          note="Machines contributing volume rows"
        />
      </div>

      <div className="overflow-hidden rounded-none border border-border bg-background">
        <div className="border-b border-border px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="text-lg font-semibold text-foreground">
              Volume registry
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
                <TableHead>Volume</TableHead>
                <TableHead>Host</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Driver</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead>Mount usage</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-28">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.volumes.map((volume) => (
                <TableRow key={volume.id}>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => onOpen(volume.id)}
                      className="space-y-1 text-left"
                    >
                      <div className="font-medium text-foreground">
                        {volume.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {volume.attachedNames.length
                          ? volume.attachedNames.join(", ")
                          : "unused by observed containers"}
                      </div>
                    </button>
                  </TableCell>
                  <TableCell>{volume.host}</TableCell>
                  <TableCell>
                    <Badge
                      variant={volume.kind === "nfs" ? "secondary" : "outline"}
                      className="rounded-none uppercase"
                    >
                      {volume.kind}
                    </Badge>
                  </TableCell>
                  <TableCell>{volume.driver}</TableCell>
                  <TableCell>{volume.scope}</TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <Badge
                        variant={
                          volume.attachedContainers > 0 ? "default" : "outline"
                        }
                        className="rounded-none"
                      >
                        {volume.attachedContainers}
                      </Badge>
                      <div className="text-[11px] text-muted-foreground">
                        {volume.mountHint}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{volume.created}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-none"
                        onClick={() => onOpen(volume.id)}
                      >
                        Open
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="rounded-none"
                        onClick={() => onRemove(volume)}
                      >
                        Remove
                      </Button>
                    </div>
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
    <div className="grid gap-1 sm:grid-cols-[140px_1fr] sm:gap-3">
      <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
        {label}
      </div>
      <div className="text-sm break-all text-foreground">{value}</div>
    </div>
  )
}

function MetricCard({
  label,
  value,
  note,
}: {
  label: string
  value: string
  note: string
}) {
  return (
    <Card className="rounded-none bg-background">
      <CardHeader className="border-b border-border">
        <div className="text-xs tracking-[0.18em] text-muted-foreground uppercase">
          {label}
        </div>
        <CardTitle className="text-2xl tracking-tight text-foreground">
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-3 text-xs text-muted-foreground">
        {note}
      </CardContent>
    </Card>
  )
}

function VolumesLoading() {
  return (
    <div className="rounded-none border border-border bg-background p-4">
      <div className="border-b border-border">
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="space-y-3 pt-4">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-9 w-full" />
        ))}
      </div>
    </div>
  )
}

function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry: () => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-6">
      <div className="border-b border-border pb-4">
        <div className="text-lg font-semibold text-foreground">{title}</div>
        <div className="text-sm text-muted-foreground">
          The fleet storage inventory is unavailable.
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
