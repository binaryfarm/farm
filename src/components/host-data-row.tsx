import {
  RiMoreLine,
  RiTerminalBoxLine,
  RiPulseLine,
} from "@remixicon/react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { HostRuntimeRow } from "@/lib/section-data"

// ─── Swatch color ─────────────────────────────────────────────────────────────

function hostSwatchColor(host: HostRuntimeRow): string {
  if (!host.online) return "transparent"
  if (host.isLocal) return "oklch(0.73 0.14 205)" // --primary
  return "#10b981" // emerald-500
}

// ─── HostDataRow ──────────────────────────────────────────────────────────────

export type HostRowCallbacks = {
  onFocus: (id: string) => void
  onEnroll: (host: HostRuntimeRow) => void
  onSnapshot: (host: HostRuntimeRow) => void
  onVerifyBootstrap: (host: HostRuntimeRow) => void
  onInstallBootstrap: (host: HostRuntimeRow) => void
  onDelete: (host: HostRuntimeRow) => void
}

export function HostDataRow({
  host,
  focused,
  enrollingId,
  snapshotId,
  callbacks,
}: {
  host: HostRuntimeRow
  focused: boolean
  enrollingId: string | null
  snapshotId: string | null
  callbacks: HostRowCallbacks
}) {
  const enrolling = enrollingId === host.id
  const snapshotting = snapshotId === host.id

  return (
    <tr
      className={`group cursor-pointer border-b border-border transition-colors hover:bg-muted/30 ${focused ? "bg-accent/40" : ""}`}
      onClick={(e) => { e.stopPropagation(); callbacks.onFocus(host.id) }}
    >
      {/* Swatch */}
      <td className="w-1 p-0">
        <div
          className="h-full min-h-[2.75rem] w-1 transition-colors"
          style={{ backgroundColor: hostSwatchColor(host) }}
        />
      </td>

      {/* Identity */}
      <td className="py-2 pl-3 pr-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium text-foreground">
            {host.name}
          </span>
          <Badge
            variant={host.online ? "default" : "outline"}
            className="rounded-none px-1.5 py-0 text-xs capitalize"
          >
            {host.online ? "online" : "offline"}
          </Badge>
          {host.isLocal ? (
            <Badge variant="secondary" className="rounded-none px-1.5 py-0 text-xs">
              local
            </Badge>
          ) : null}
          {host.platform ? (
            <Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">
              {host.platform}
            </Badge>
          ) : null}
        </div>
        <div className="mt-0.5 text-[11px] text-muted-foreground">
          {host.ip}
          {host.runnerHostname ? ` · ${host.runnerHostname}` : " · runner not enrolled"}
        </div>
      </td>

      {/* Resources */}
      <td className="py-2 pr-4 text-[11px] text-muted-foreground">
        <div>{host.cpuText} CPU</div>
        <div>{host.memoryText} RAM</div>
        <div>{host.diskText} disk</div>
      </td>

      {/* Runtime */}
      <td className="py-2 pr-4 text-[11px] text-muted-foreground">
        <div>{host.runningContainers} running</div>
        <div>{host.inventoryCount} inventory</div>
        {host.lastSeenText ? (
          <div className="text-muted-foreground/60">seen {host.lastSeenText}</div>
        ) : null}
      </td>

      {/* Actions */}
      <td className="w-28 py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={enrolling}
            title="Install runner"
            onClick={() => callbacks.onEnroll(host)}
          >
            <RiTerminalBoxLine className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={snapshotting}
            title="Inventory snapshot"
            onClick={() => callbacks.onSnapshot(host)}
          >
            <RiPulseLine className="size-3.5" />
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
            <DropdownMenuContent align="end" className="w-44 rounded-none">
              <DropdownMenuItem onClick={() => callbacks.onFocus(host.id)}>
                Focus
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => callbacks.onEnroll(host)}>
                Install runner
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => callbacks.onVerifyBootstrap(host)}>
                Verify SSH
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => callbacks.onInstallBootstrap(host)}>
                Bootstrap
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => callbacks.onSnapshot(host)}>
                Snapshot
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => callbacks.onDelete(host)}
              >
                Delete host
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  )
}

// ─── HostDataTable ────────────────────────────────────────────────────────────

export function HostDataTable({
  hosts,
  focusedId,
  enrollingId,
  snapshotId,
  callbacks,
  onClearFocus,
}: {
  hosts: HostRuntimeRow[]
  focusedId: string | null
  enrollingId: string | null
  snapshotId: string | null
  callbacks: HostRowCallbacks
  onClearFocus?: () => void
}) {
  if (hosts.length === 0) {
    return (
      <table className="w-full text-sm">
        <tbody>
          <tr>
            <td
              colSpan={5}
              className="py-10 text-center text-sm text-muted-foreground"
            >
              No hosts match the current filters.
            </td>
          </tr>
        </tbody>
      </table>
    )
  }

  return (
    <table className="w-full text-sm">
      <tbody>
        {hosts.map((host) => (
          <HostDataRow
            key={host.id}
            host={host}
            focused={focusedId === host.id}
            enrollingId={enrollingId}
            snapshotId={snapshotId}
            callbacks={callbacks}
          />
        ))}
      </tbody>
    </table>
  )
}
