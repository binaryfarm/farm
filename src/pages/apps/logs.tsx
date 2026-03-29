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
  startManagedAppLogStream,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

// ─── ANSI color rendering ────────────────────────────────────────────────────

const ANSI_ESCAPE_RE = /\x1b\[([0-9;]*)m/g

const ANSI_FG: Record<number, string> = {
  30: "#4b5563",
  31: "#ef4444",
  32: "#22c55e",
  33: "#eab308",
  34: "#60a5fa",
  35: "#c084fc",
  36: "#22d3ee",
  37: "#d1d5db",
  90: "#9ca3af",
  91: "#f87171",
  92: "#4ade80",
  93: "#fde047",
  94: "#93c5fd",
  95: "#d8b4fe",
  96: "#67e8f9",
  97: "#f9fafb",
}

interface AnsiSegment {
  text: string
  fg?: string
  bold?: boolean
  dim?: boolean
}

function parseAnsiLine(line: string): AnsiSegment[] {
  const segments: AnsiSegment[] = []
  let style: { fg?: string; bold?: boolean; dim?: boolean } = {}
  let lastIndex = 0

  for (const match of line.matchAll(ANSI_ESCAPE_RE)) {
    const idx = match.index ?? 0
    if (idx > lastIndex) {
      segments.push({ text: line.slice(lastIndex, idx), ...style })
    }
    lastIndex = idx + match[0].length

    const codes = match[1] ? match[1].split(";").map(Number) : [0]
    for (let i = 0; i < codes.length; i++) {
      const code = codes[i]
      if (code === 0) {
        style = {}
      } else if (code === 1) {
        style = { ...style, bold: true }
      } else if (code === 2) {
        style = { ...style, dim: true }
      } else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) {
        style = { ...style, fg: ANSI_FG[code] }
      } else if (code === 39) {
        const { fg: _fg, ...rest } = style
        style = rest
      } else if (code === 38 && codes[i + 1] === 5) {
        i += 2 // 256-color — skip
      } else if (code === 38 && codes[i + 1] === 2) {
        i += 4 // truecolor — skip
      }
    }
  }

  if (lastIndex < line.length) {
    segments.push({ text: line.slice(lastIndex), ...style })
  }

  return segments.length > 0 ? segments : [{ text: line }]
}

// ─── Page ────────────────────────────────────────────────────────────────────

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

  useEffect(() => {
    if (!app?.managed || !app.hostId || !app.runtimeContainerIds[0]) {
      return
    }

    let closed = false
    let socket: WebSocket | null = null

    const tail = Number.parseInt(logTail, 10)
    void startManagedAppLogStream(app.id, {
      tail: Number.isFinite(tail) ? tail : 200,
      since: logSince.trim() || undefined,
      timestamps: true,
    })
      .then((stream) => {
        if (closed) {
          return
        }

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
        const url = new URL("/ws/logs", window.location.origin)
        url.protocol = protocol
        url.searchParams.set("runnerId", stream.runnerId)
        url.searchParams.set("sessionId", stream.sessionId)
        socket = new WebSocket(url.toString())

        socket.addEventListener("message", (event) => {
          try {
            const parsed = JSON.parse(String(event.data)) as {
              type?: string
              payload?: { chunk?: string }
            }
            if (parsed.type === "log-chunk" && parsed.payload?.chunk) {
              setLogOutput((current) => `${current}${parsed.payload?.chunk ?? ""}`)
            }
          } catch {
            // ignore malformed log frames
          }
        })

        socket.addEventListener("error", () => {
          setLogError((current) => current ?? "Live log stream disconnected")
        })
      })
      .catch((error) => {
        if (!closed) {
          setLogError(
            error instanceof Error
              ? error.message
              : "Unable to start live log stream"
          )
        }
      })

    return () => {
      closed = true
      socket?.close()
    }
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
          <div className="flex min-h-0 flex-1 flex-col gap-2">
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

// ─── Log view ────────────────────────────────────────────────────────────────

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
  const lines = logs.split("\n")
  const filtered = needle
    ? lines.filter((line) => line.toLowerCase().includes(needle))
    : lines

  return (
    <pre className="min-h-0 flex-1 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground scrollbar-transparent">
      {loading && !logs ? (
        <span className="text-muted-foreground">Loading logs...</span>
      ) : filtered.length === 0 || (filtered.length === 1 && !filtered[0]) ? (
        <span className="text-muted-foreground">
          No logs match the current filter.
        </span>
      ) : (
        filtered.map((line, i) => (
          <div key={i}>
            <AnsiLine text={line} />
          </div>
        ))
      )}
    </pre>
  )
}

function AnsiLine({ text }: { text: string }) {
  const segments = parseAnsiLine(text)

  if (segments.length === 1 && !segments[0].fg && !segments[0].bold && !segments[0].dim) {
    return <>{segments[0].text}</>
  }

  return (
    <>
      {segments.map((seg, i) => (
        <span
          key={i}
          style={{
            color: seg.fg,
            fontWeight: seg.bold ? 600 : undefined,
            opacity: seg.dim ? 0.5 : undefined,
          }}
        >
          {seg.text}
        </span>
      ))}
    </>
  )
}

// ─── Scaffolding ─────────────────────────────────────────────────────────────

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
