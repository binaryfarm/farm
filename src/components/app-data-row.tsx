import {
  RiMoreLine,
  RiPlayLine,
  RiPauseLine,
  RiRestartLine,
  RiEjectLine,
} from "@remixicon/react"
import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { AppRow } from "@/lib/section-data"

// ─── Namespace color swatch ──────────────────────────────────────────────────

const SWATCH_PALETTE = [
  "#06b6d4", // cyan
  "#8b5cf6", // violet
  "#f59e0b", // amber
  "#10b981", // emerald
  "#f43f5e", // rose
  "#3b82f6", // blue
  "#a3e635", // lime
  "#fb923c", // orange
]

function namespaceColor(ns: string): string {
  let hash = 0
  for (let i = 0; i < ns.length; i++) {
    hash = (hash * 31 + ns.charCodeAt(i)) & 0xffffffff
  }
  return SWATCH_PALETTE[Math.abs(hash) % SWATCH_PALETTE.length]
}

// ─── Port deduplication ───────────────────────────────────────────────────────
// Docker emits both 0.0.0.0:HOST->CONTAINER/proto and [::]:HOST->CONTAINER/proto
// for the same binding. Strip the host IP and deduplicate.

function dedupePortMappings(ports: string): string[] {
  const seen = new Set<string>()
  for (const raw of ports.split(",")) {
    const p = raw.trim()
    if (!p) continue
    // e.g. "0.0.0.0:10001->8080/tcp" or "[::]:10001->8080/tcp" → "10001->8080/tcp"
    const arrow = p.indexOf("->")
    if (arrow !== -1) {
      const hostPart = p.slice(0, arrow)
      const colon = hostPart.lastIndexOf(":")
      const hostPort = colon !== -1 ? hostPart.slice(colon + 1) : hostPart
      seen.add(`${hostPort}->${p.slice(arrow + 2)}`)
    } else {
      seen.add(p)
    }
  }
  return Array.from(seen)
}

// ─── Image helpers ────────────────────────────────────────────────────────────

function parseImageTag(image: string): string | null {
  const [namePart] = image.split("@", 1)
  const lastColon = namePart.lastIndexOf(":")
  const lastSlash = namePart.lastIndexOf("/")
  if (lastColon > lastSlash) {
    return namePart.slice(lastColon + 1).trim() || null
  }
  return null
}

function parseImageSha(image: string): string | null {
  const digest = image.split("@sha256:")[1]
  return digest ? digest.slice(0, 12) : null
}

// ─── State pill ──────────────────────────────────────────────────────────────

function StatePill({ app }: { app: AppRow }) {
  if (app.managedByStack) {
    return (
      <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs">
        stack
      </Badge>
    )
  }
  if (!app.managed) {
    return (
      <Badge variant="secondary" className="rounded-none px-1.5 py-0 text-xs">
        unmanaged
      </Badge>
    )
  }
  if (app.deploymentState === "failed") {
    return (
      <Badge variant="destructive" className="rounded-none px-1.5 py-0 text-xs">
        failed
      </Badge>
    )
  }
  if (app.deploymentState === "deployed") {
    return (
      <Badge className="rounded-none bg-emerald-600 px-1.5 py-0 text-xs text-white hover:bg-emerald-600">
        deployed
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs">
      {app.deploymentState || "pending"}
    </Badge>
  )
}

// ─── AppDataRow ───────────────────────────────────────────────────────────────

export type AppRowCallbacks = {
  onOpen: (id: string) => void
  onLogs: (id: string) => void
  onDeploy: (id: string) => void
  onToggle: (id: string) => void
  onRestart: (id: string) => void
  onKill: (id: string) => void
  onDelete: (id: string) => void
}

export function AppDataRow({
  app,
  callbacks,
  namespaceColor: swatchColor,
}: {
  app: AppRow
  callbacks: AppRowCallbacks
  namespaceColor: string | null
}) {
  const parts = app.name.split("/")
  const ns = parts.length > 1 ? parts[0] : null
  const shortName = parts.length > 1 ? parts.slice(1).join("/") : app.name

  const tag = parseImageTag(app.image)
  const sha = parseImageSha(app.image)

  const canPlay =
    app.managed &&
    (app.desiredStatus === "stopped" || app.deploymentState === "pending")
  const canPause = app.managed && app.desiredStatus === "running"
  const hasRuntime = app.runtimeContainerIds.length > 0

  return (
    <tr
      className="group cursor-pointer border-b border-border transition-colors hover:bg-muted/30"
      onClick={(e) => { e.stopPropagation(); callbacks.onOpen(app.id) }}
    >
      {/* Swatch */}
      <td className="w-1 p-0">
        <div
          className="h-full min-h-[2.75rem] w-1"
          style={{
            backgroundColor: app.managed || app.managedByStack
              ? (swatchColor ?? "#06b6d4")
              : "transparent",
          }}
        />
      </td>

      {/* Identity: namespace / name / pills */}
      <td className="py-2 pl-3 pr-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {ns ? (
            <span className="text-xs text-muted-foreground">{ns}/</span>
          ) : null}
          <button
            type="button"
            className="text-sm font-medium text-foreground hover:underline"
            onClick={() => callbacks.onOpen(app.id)}
          >
            {shortName}
          </button>
          <StatePill app={app} />
          <span className="text-xs text-muted-foreground">{app.hostName}</span>
          {app.stackName && app.stackName !== "manual" ? (
            <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs">
              {app.stackName}
            </Badge>
          ) : null}
          {tag ? (
            <Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs">
              {tag}
            </Badge>
          ) : null}
          {sha ? (
            <Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">
              {sha}
            </Badge>
          ) : null}
          {app.ports
            ? dedupePortMappings(app.ports).map((p) => (
                <Badge key={p} variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">
                  {p}
                </Badge>
              ))
            : null}
        </div>
      </td>

      {/* Media controls + ellipsis */}
      <td className="w-44 py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!canPlay}
            title="Deploy / start"
            onClick={() => callbacks.onDeploy(app.id)}
          >
            <RiPlayLine className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!canPause}
            title="Stop"
            onClick={() => callbacks.onToggle(app.id)}
          >
            <RiPauseLine className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!hasRuntime}
            title="Restart container"
            onClick={() => callbacks.onRestart(app.id)}
          >
            <RiRestartLine className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-destructive disabled:opacity-30"
            disabled={!hasRuntime && app.managed}
            title="Kill / eject container"
            onClick={() => callbacks.onKill(app.id)}
          >
            <RiEjectLine className="size-3.5" />
          </Button>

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
            <DropdownMenuContent align="end" className="rounded-none w-44">
              <DropdownMenuItem onClick={() => callbacks.onOpen(app.id)}>
                Details
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => callbacks.onLogs(app.id)}>
                Logs
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {tag ? (
                <DropdownMenuItem disabled className="font-mono text-xs text-muted-foreground">
                  tag: {tag}
                </DropdownMenuItem>
              ) : null}
              {sha ? (
                <DropdownMenuItem disabled className="font-mono text-xs text-muted-foreground">
                  sha: {sha}
                </DropdownMenuItem>
              ) : null}
              {app.lastDeployedBy ? (
                <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                  by: {app.lastDeployedBy}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={app.managedByStack}
                className="text-destructive focus:text-destructive"
                onClick={() => callbacks.onDelete(app.id)}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  )
}

// ─── Namespace group header ───────────────────────────────────────────────────

function NamespaceGroupHeader({
  ns,
  apps,
  collapsed,
  onToggle,
  color,
}: {
  ns: string
  apps: AppRow[]
  collapsed: boolean
  onToggle: () => void
  color: string
}) {
  const running = apps.filter(
    (a) => a.managed && a.desiredStatus === "running"
  ).length
  const stopped = apps.filter(
    (a) => a.managed && a.desiredStatus === "stopped"
  ).length
  const stackManaged = apps.filter((a) => a.managedByStack).length
  const unmanaged = apps.filter((a) => !a.managed && !a.managedByStack).length
  const hosts = Array.from(new Set(apps.map((a) => a.hostName).filter(Boolean)))

  return (
    <tr
      className="cursor-pointer border-b border-border bg-muted/20 hover:bg-muted/40"
      onClick={onToggle}
    >
      <td className="w-1 p-0">
        <div className="min-h-[2rem] w-1" style={{ backgroundColor: color }} />
      </td>
      <td colSpan={2} className="py-1.5 pl-3 pr-3">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-medium text-foreground">{ns}/</span>
          <span className="text-muted-foreground">
            {apps.length} app{apps.length !== 1 ? "s" : ""}
          </span>
          {running > 0 ? (
            <span className="text-emerald-500">{running} running</span>
          ) : null}
          {stopped > 0 ? (
            <span className="text-muted-foreground">{stopped} stopped</span>
          ) : null}
          {unmanaged > 0 ? (
            <span className="text-muted-foreground">{unmanaged} unmanaged</span>
          ) : null}
          {stackManaged > 0 ? (
            <span className="text-muted-foreground">{stackManaged} stack</span>
          ) : null}
          {hosts.length > 0 ? (
            <span className="text-muted-foreground">{hosts.join(", ")}</span>
          ) : null}
          <span className="ml-auto text-muted-foreground">
            {collapsed ? "▶" : "▼"}
          </span>
        </div>
      </td>
    </tr>
  )
}

// ─── AppDataTable ─────────────────────────────────────────────────────────────

export function AppDataTable({
  apps,
  callbacks,
}: {
  apps: AppRow[]
  callbacks: AppRowCallbacks
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  function toggleNs(ns: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(ns)) next.delete(ns)
      else next.add(ns)
      return next
    })
  }

  // Group: keyed namespaces first (sorted), then ungrouped at end
  const groups = new Map<string, AppRow[]>()
  const ungrouped: AppRow[] = []

  for (const app of apps) {
    const slash = app.name.indexOf("/")
    if (slash > 0) {
      const ns = app.name.slice(0, slash)
      if (!groups.has(ns)) groups.set(ns, [])
      groups.get(ns)!.push(app)
    } else {
      ungrouped.push(app)
    }
  }

  const sortedNs = Array.from(groups.keys()).sort()

  if (apps.length === 0) {
    return (
      <table className="w-full text-sm">
        <tbody>
          <tr>
            <td
              colSpan={3}
              className="py-10 text-center text-sm text-muted-foreground"
            >
              No apps match the current filters.
            </td>
          </tr>
        </tbody>
      </table>
    )
  }

  return (
    <table className="w-full text-sm">
      <tbody>
        {sortedNs.map((ns) => {
          const nsApps = groups.get(ns)!
          const color = namespaceColor(ns)
          const isCollapsed = collapsed.has(ns)
          return (
            <>
              <NamespaceGroupHeader
                key={`hdr-${ns}`}
                ns={ns}
                apps={nsApps}
                collapsed={isCollapsed}
                onToggle={() => toggleNs(ns)}
                color={color}
              />
              {!isCollapsed
                ? nsApps.map((app) => (
                    <AppDataRow
                      key={app.id}
                      app={app}
                      callbacks={callbacks}
                      namespaceColor={color}
                    />
                  ))
                : null}
            </>
          )
        })}
        {ungrouped.map((app) => (
          <AppDataRow
            key={app.id}
            app={app}
            callbacks={callbacks}
            namespaceColor={null}
          />
        ))}
      </tbody>
    </table>
  )
}
