import { RiDeleteBinLine, RiMoreLine, RiRefreshLine } from "@remixicon/react"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
          <table className="w-full text-sm">
            <tbody>
              {data.volumes.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                    No volumes in the inventory.
                  </td>
                </tr>
              ) : data.volumes.map((volume) => (
                <tr
                  key={volume.id}
                  className="group cursor-pointer border-b border-border transition-colors hover:bg-muted/30"
                  onClick={(e) => { e.stopPropagation(); onOpen(volume.id) }}
                >
                  <td className="w-1 p-0">
                    <div
                      className="h-full min-h-[2.75rem] w-1 transition-colors"
                      style={{ backgroundColor: volume.attachedContainers > 0 ? "#10b981" : "transparent" }}
                    />
                  </td>
                  <td className="py-2 pl-3 pr-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-foreground">{volume.name}</span>
                      <Badge
                        variant={volume.kind === "nfs" ? "secondary" : "outline"}
                        className="rounded-none px-1.5 py-0 text-xs uppercase"
                      >
                        {volume.kind}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{volume.host}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {volume.attachedNames.length
                        ? volume.attachedNames.join(", ")
                        : "unused by observed containers"}
                    </div>
                  </td>
                  <td className="py-2 pr-4 text-[11px] text-muted-foreground">
                    <div>{volume.driver} · {volume.scope}</div>
                    <div className="text-muted-foreground/60">{volume.mountHint} · {volume.created}</div>
                  </td>
                  <td className="w-10 py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 rounded-none text-muted-foreground hover:text-foreground"
                        >
                          <RiMoreLine className="size-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-36 rounded-none">
                        <DropdownMenuItem onClick={() => onOpen(volume.id)}>
                          Details
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => onRemove(volume)}
                        >
                          <RiDeleteBinLine className="size-3.5" />
                          Remove
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
