import { DataTable } from "@/components/data-table"
import { PageShell } from "@/components/page-shell"
import { StatGrid } from "@/components/stat-grid"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { sectionById } from "@/lib/sections"
import { useLoaderData } from "react-router-dom"
import { useSectionRouteState } from "@/lib/route-state"
import type { DashboardPageData } from "@/lib/section-data"

export function DashboardPage() {
  const data = useLoaderData<DashboardPageData>()
  const { activeSubsection } = useSectionRouteState("dashboard")

  return (
    <PageShell
      eyebrow="Overview"
      title="Dashboard"
      subsections={sectionById.dashboard.subsections}
      activeSubsection={activeSubsection}
    >
      <DashboardContent data={data} activeSubsection={activeSubsection} />
    </PageShell>
  )
}

function DashboardContent({
  data,
  activeSubsection,
}: {
  data: DashboardPageData
  activeSubsection: string | null
}) {
  const showMetrics = !activeSubsection || activeSubsection === "metrics"
  const showResources = activeSubsection === "resources"
  const showTopApps = activeSubsection === "top-apps"
  const showActivity = activeSubsection === "activity"

  return (
    <div className="flex flex-col gap-4">
      {showMetrics ? (
        <div id="metrics">
          <StatGrid
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
            items={data.metrics.map((metric) => ({
              label: metric.label,
              value: metric.value,
              hint: metric.hint,
            }))}
          />
        </div>
      ) : null}

      {showResources ? (
        <Card id="resources" className="rounded-none border-border bg-card">
          <CardHeader className="border-b border-border">
            <CardTitle>Cluster resource rollup</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {data.hostResources.length === 0 ? (
              <div className="rounded-none border border-dashed border-border p-6 text-sm text-muted-foreground">
                No host telemetry has been reported yet.
              </div>
            ) : (
              data.hostResources.map((host) => (
                <div
                  key={host.id}
                  className="rounded-none border border-border bg-background p-4"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-foreground">
                        {host.name}
                      </div>
                    </div>
                    <Badge
                      variant={host.online ? "default" : "outline"}
                      className="rounded-none capitalize"
                    >
                      {host.online ? "online" : "offline"}
                    </Badge>
                  </div>
                  <div className="space-y-3">
                    <ResourceMeter label="CPU" value={host.cpu} />
                    <ResourceMeter label="Memory" value={host.memory} />
                    <ResourceMeter label="Disk" value={host.disk} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      {showTopApps ? (
        <Card
          id="top-apps"
          className="overflow-hidden rounded-none border-border bg-card"
        >
          <CardHeader className="border-b border-border">
            <CardTitle>Top apps</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              columns={[
                {
                  key: "name",
                  header: "App",
                  cell: (row) => (
                    <div className="space-y-1">
                      <div className="font-medium text-foreground">
                        {row.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {row.detail}
                      </div>
                    </div>
                  ),
                },
                {
                  key: "host",
                  header: "Host",
                  cell: (row) => row.hostName,
                  className: "text-muted-foreground",
                },
                {
                  key: "state",
                  header: "State",
                  cell: (row) => (
                    <Badge
                      variant={row.state === "deployed" ? "default" : "outline"}
                      className="rounded-none capitalize"
                    >
                      {row.state}
                    </Badge>
                  ),
                },
                {
                  key: "replicas",
                  header: "Replicas",
                  cell: (row) => String(row.replicas),
                },
              ]}
              rows={data.topApps}
              rowKey={(row) => row.id}
              emptyTitle="No managed apps yet"
              emptyDescription="Create an app or deploy a stack and the cluster rollup will start ranking workloads here."
            />
          </CardContent>
        </Card>
      ) : null}

      {showActivity ? (
        <div>
          <Card
            id="activity"
            className="overflow-hidden rounded-none border-border bg-card"
          >
            <CardHeader className="border-b border-border">
              <CardTitle>Activity stream</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={[
                  {
                    key: "summary",
                    header: "Event",
                    cell: (row) => row.summary,
                  },
                  {
                    key: "age",
                    header: "When",
                    cell: (row) => row.age,
                    className: "text-muted-foreground",
                  },
                ]}
                rows={data.activity}
                rowKey={(row) => String(row.id)}
                emptyTitle="No control-plane events yet"
                emptyDescription="Host enrollment, deployments, and telemetry will show up here."
              />
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}

function ResourceMeter({ label, value }: { label: string; value: number }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-foreground">{value}%</span>
      </div>
      <Progress value={value} className="h-2 rounded-none bg-muted/70" />
    </div>
  )
}
