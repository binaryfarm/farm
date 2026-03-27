import { RiRefreshLine } from "@remixicon/react"
import { useEffect, useMemo, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  fetchManagedAppLogs,
  loadAppsPageData,
  runHostCommand,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

export function AppLogsPage() {
  const { activeSubsection } = useSectionRouteState("apps")
  const { appId } = useParams<{ appId: string }>()
  const navigate = useNavigate()
  const resource = useSectionData(loadAppsPageData)
  const app = useMemo(
    () => resource.data?.apps.find((entry) => entry.id === appId) ?? null,
    [appId, resource.data?.apps]
  )
  const [logSearch, setLogSearch] = useState("")
  const [logTail, setLogTail] = useState("200")
  const [logSince, setLogSince] = useState("")
  const [logLoading, setLogLoading] = useState(false)
  const [logError, setLogError] = useState<string | null>(null)
  const [logOutput, setLogOutput] = useState("")
  const [logNonce, setLogNonce] = useState(0)

  useEffect(() => {
    if (!app) {
      return
    }

    if (!app.hostId || !app.runtimeContainerIds[0]) {
      setLogOutput("No observed runtime container is available for this app.")
      setLogError(null)
      setLogLoading(false)
      return
    }

    setLogLoading(true)
    setLogError(null)

    if (app.managed) {
      const controller = new AbortController()
      const tail = Number.parseInt(logTail, 10)

      void fetchManagedAppLogs(
        app.id,
        {
          tail: Number.isFinite(tail) ? tail : 200,
          since: logSince.trim() || undefined,
          timestamps: true,
        },
        controller.signal
      )
        .then((response) => {
          setLogOutput(response.logs || "")
        })
        .catch((error) => {
          if (error instanceof DOMException && error.name === "AbortError") {
            return
          }

          setLogError(
            error instanceof Error ? error.message : "Unable to load logs"
          )
        })
        .finally(() => {
          setLogLoading(false)
        })

      return () => {
        controller.abort()
      }
    }

    void runHostCommand(app.hostId, {
      kind: "containers.logs",
      id: app.runtimeContainerIds[0],
      tail: Number.parseInt(logTail, 10) || 200,
      since: logSince.trim() || undefined,
      timestamps: true,
    })
      .then((response) => {
        const output =
          typeof response.result === "string"
            ? response.result
            : JSON.stringify(response.result ?? response, null, 2)
        setLogOutput(output || "")
      })
      .catch((error) => {
        setLogError(
          error instanceof Error ? error.message : "Unable to load logs"
        )
      })
      .finally(() => {
        setLogLoading(false)
      })
  }, [app, logTail, logSince, logNonce])

  return (
    <PageShell
      eyebrow="Apps"
      title={app ? `${app.name} logs` : "Logs"}
      subsections={sectionById.apps.subsections}
      activeSubsection={activeSubsection}
    >
      {!resource.data && resource.loading ? <LogsLoading /> : null}
      {!resource.data && resource.error ? (
        <LoadError message={resource.error} onRetry={resource.reload} />
      ) : null}

      {resource.data ? (
        app ? (
          <div className="flex flex-col gap-2 max-w-[75vw] max-h-[80vh]">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-none border border-border bg-background p-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-semibold text-foreground">
                    {app.name}
                  </span>
                  <Badge
                    variant={app.managed ? "outline" : "secondary"}
                    className="rounded-none"
                  >
                    {app.managed ? "managed" : "unmanaged"}
                  </Badge>
                  <Badge variant="outline" className="rounded-none">
                    {app.hostName}
                  </Badge>
                </div>
                <div className="text-sm text-muted-foreground">{app.image}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLogNonce((value) => value + 1)}
                  disabled={logLoading}
                >
                  <RiRefreshLine className="size-4" />
                  Refresh
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/apps")}
                >
                  Back to apps
                </Button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="logs-search">Search</Label>
                <Input
                  id="logs-search"
                  value={logSearch}
                  onChange={(event) => setLogSearch(event.target.value)}
                  placeholder="error, timeout, request id"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="logs-tail">Tail</Label>
                <Input
                  id="logs-tail"
                  value={logTail}
                  onChange={(event) => setLogTail(event.target.value)}
                  placeholder="200"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="logs-since">Since</Label>
                <Input
                  id="logs-since"
                  value={logSince}
                  onChange={(event) => setLogSince(event.target.value)}
                  placeholder="2026-03-26T18:00:00Z"
                />
              </div>
            </div>

            {logError ? (
              <div className="rounded-none border border-destructive/30 bg-background p-4 text-sm text-destructive">
                {logError}
              </div>
            ) : null}

            <FilteredLogView
              query={logSearch}
              logs={logOutput}
              loading={logLoading}
            />
          </div>
        ) : (
          <LoadError
            message="The selected app could not be found in the current app list."
            onRetry={resource.reload}
          />
        )
      ) : null}
    </PageShell>
  )
}

function FilteredLogView({
  query,
  logs,
  loading,
}: {
  query: string
  logs: string
  loading: boolean
}) {
  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? logs
      .split("\n")
      .filter((line) => line.toLowerCase().includes(needle))
      .join("\n")
    : logs

  return (
    <pre className="min-h-[40vh] overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground scrollbar-transparent">
      <code>
        {loading
          ? "Loading logs..."
          : filtered || "No logs match the current filter."}
      </code>
    </pre>
  )
}

function LogsLoading() {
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
        Could not load logs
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
