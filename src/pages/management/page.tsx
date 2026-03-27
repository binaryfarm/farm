import { PageShell } from "@/components/page-shell"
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
  loadManagementPageData,
  type ManagementPageData,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

export function ManagementPage() {
  const { activeSubsection } = useSectionRouteState("management")
  const resource = useSectionData(loadManagementPageData)
  const data = resource.data

  return (
    <PageShell
      eyebrow="Management"
      title="System management"
      subsections={sectionById.management.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <ManagementLoading /> : null}
      {!data && resource.error ? (
        <div className="rounded-none border border-border bg-background p-6">
          <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
            Could not load management data
          </div>
          <div className="pt-4 text-sm text-muted-foreground">
            {resource.error}
          </div>
        </div>
      ) : null}
      {data ? (
        <ManagementContent activeSubsection={activeSubsection} data={data} />
      ) : null}
    </PageShell>
  )
}

function ManagementContent({
  activeSubsection,
  data,
}: {
  activeSubsection?: string | null
  data: ManagementPageData
}) {
  const showOperators = activeSubsection !== "activity"
  const showActivity = activeSubsection === "activity"

  return (
    <div className="flex flex-col gap-4">
      {showOperators ? (
        <div
          id="operators"
          className="overflow-hidden rounded-none border border-border bg-background"
        >
          <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
            Operators
          </div>
          <div className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Username</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Last login</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.operators.length ? (
                  data.operators.map((op) => (
                    <TableRow key={op.id}>
                      <TableCell className="font-medium">
                        {op.username}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(op.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {op.lastLoginAt
                          ? new Date(op.lastLoginAt).toLocaleString()
                          : "Never"}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No operators found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}

      {showActivity ? (
        <div
          id="activity"
          className="overflow-hidden rounded-none border border-border bg-background"
        >
          <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
            Activity log
          </div>
          <div className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead>Host</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.activity.length ? (
                  data.activity.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell className="font-mono text-xs">
                        {event.eventType}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {event.hostId ?? event.runnerId ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(event.createdAt).toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No activity recorded yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ManagementLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-48 w-full rounded-none" />
      <Skeleton className="h-80 w-full rounded-none" />
    </div>
  )
}
