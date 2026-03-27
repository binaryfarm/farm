import { RiRefreshLine } from "@remixicon/react"
import { useMemo } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
  loadNetworkPageData,
  type NetworkPageData,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

type HostFabricRow = {
  host: string
  networks: number
  attached: number
  custom: number
  defaults: number
}

export function NetworkPage() {
  const { activeSubsection } = useSectionRouteState("network")
  const resource = useSectionData(loadNetworkPageData)
  const data = resource.data

  return (
    <PageShell
      eyebrow="Network"
      title="Network"
      subsections={sectionById.network.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <NetworkLoading /> : null}
      {!data && resource.error ? (
        <LoadError message={resource.error} onRetry={resource.reload} />
      ) : null}
      {data ? (
        <NetworkContent
          activeSubsection={activeSubsection}
          data={data}
          onReload={resource.reload}
        />
      ) : null}
    </PageShell>
  )
}

function NetworkContent({
  activeSubsection,
  data,
  onReload,
}: {
  activeSubsection?: string | null
  data: NetworkPageData
  onReload: () => void
}) {
  const hostRows = useMemo<HostFabricRow[]>(() => {
    const byHost = new Map<string, HostFabricRow>()

    for (const network of data.networks) {
      const current =
        byHost.get(network.host) ??
        ({
          host: network.host,
          networks: 0,
          attached: 0,
          custom: 0,
          defaults: 0,
        } satisfies HostFabricRow)

      current.networks += 1
      if (network.containers > 0) {
        current.attached += 1
      }
      if (network.notes === "custom network") {
        current.custom += 1
      } else {
        current.defaults += 1
      }

      byHost.set(network.host, current)
    }

    return Array.from(byHost.values()).sort((a, b) => {
      if (b.networks !== a.networks) {
        return b.networks - a.networks
      }
      return a.host.localeCompare(b.host)
    })
  }, [data.networks])

  const busiestHost = hostRows[0] ?? null
  const defaultNetworks = data.networks.filter(
    (network) => network.notes !== "custom network"
  ).length
  const showRegistry =
    activeSubsection !== "fabric" && activeSubsection !== "hosts"
  const showFabric = activeSubsection === "fabric"
  const showHosts = activeSubsection === "hosts"

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        {showRegistry ? (
          <div
            id="registry"
            className="overflow-hidden rounded-none border border-border bg-background"
          >
            <div className="border-b border-border px-6 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="text-lg font-semibold text-foreground">
                  Network registry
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
                    <TableHead>Name</TableHead>
                    <TableHead>Host</TableHead>
                    <TableHead>Driver</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Containers</TableHead>
                    <TableHead>State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.networks.map((network) => {
                    const isCustom = network.notes === "custom network"
                    const isAttached = network.containers > 0

                    return (
                      <TableRow key={network.id}>
                        <TableCell>
                          <div className="space-y-1">
                            <div className="font-medium text-foreground">
                              {network.name}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {network.id}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{network.host}</TableCell>
                        <TableCell>{network.driver}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="rounded-none">
                            {network.scope}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={isAttached ? "default" : "outline"}
                            className="rounded-none"
                          >
                            {network.containers}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            <Badge
                              variant={isCustom ? "secondary" : "outline"}
                              className="rounded-none"
                            >
                              {isCustom ? "custom" : "default"}
                            </Badge>
                            <Badge
                              variant={isAttached ? "default" : "outline"}
                              className="rounded-none"
                            >
                              {isAttached ? "attached" : "idle"}
                            </Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null}

        <div className="space-y-4">
          {showFabric ? (
            <Card
              id="fabric"
              className="rounded-none border-border bg-background"
            >
              <CardHeader className="border-b border-border">
                <CardTitle>Fabric posture</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-4 text-sm text-muted-foreground">
                <div className="flex items-center justify-between">
                  <span>Custom networks</span>
                  <span className="text-foreground">{data.summary.custom}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Attached networks</span>
                  <span className="text-foreground">
                    {data.summary.attached}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Default networks</span>
                  <span className="text-foreground">{defaultNetworks}</span>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {showHosts ? (
            <Card
              id="hosts"
              className="rounded-none border-border bg-background"
            >
              <CardHeader className="border-b border-border">
                <CardTitle>Host rollup</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-4 text-sm">
                {hostRows.length ? (
                  hostRows.map((host) => (
                    <div
                      key={host.host}
                      className="rounded-none border border-border bg-background p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-medium text-foreground">
                            {host.host}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {host.networks} network
                            {host.networks === 1 ? "" : "s"} total
                          </div>
                        </div>
                        <Badge variant="outline" className="rounded-none">
                          {host.attached} attached
                        </Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                        <span>{host.custom} custom</span>
                        <span>{host.defaults} default</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No network inventory was reported by the fleet yet.
                  </p>
                )}
              </CardContent>
            </Card>
          ) : null}

          {showRegistry && busiestHost ? (
            <div className="rounded-none border border-border bg-background p-4 text-sm text-muted-foreground">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span>Busiest host</span>
                  <span className="text-foreground">{busiestHost.host}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Networks on host</span>
                  <span className="text-foreground">
                    {busiestHost.networks}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Last sync</span>
                  <span className="text-foreground">
                    {new Date(data.generatedAt).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function NetworkLoading() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="rounded-none border border-border bg-background p-4"
          >
            <div className="border-b border-border">
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="pt-4">
              <Skeleton className="h-8 w-16" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="rounded-none border border-border bg-background p-4">
          <div className="border-b border-border">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-64" />
          </div>
          <div className="space-y-3 pt-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="rounded-none border border-border bg-background p-4"
            >
              <div className="border-b border-border">
                <Skeleton className="h-4 w-28" />
              </div>
              <div className="space-y-3 pt-4">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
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
      <div className="border-b border-border pb-4">
        <div className="text-lg font-semibold text-foreground">
          Could not load networks
        </div>
        <div className="text-sm text-muted-foreground">
          The cluster network inventory is unavailable.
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
