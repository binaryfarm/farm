import {
  RiMoreLine,
  RiPlayLine,
  RiPauseLine,
  RiRestartLine,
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
import type { StackRow } from "@/lib/section-data"

// ─── State pill ──────────────────────────────────────────────────────────────

function StatePill({ stack }: { stack: StackRow }) {
  if (stack.deploymentState === "failed") {
    return (
      <Badge variant="destructive" className="rounded-none px-1.5 py-0 text-xs">
        failed
      </Badge>
    )
  }
  if (stack.deploymentState === "deployed") {
    return (
      <Badge className="rounded-none bg-emerald-600 px-1.5 py-0 text-xs text-white hover:bg-emerald-600">
        deployed
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs capitalize">
      {stack.deploymentState || "pending"}
    </Badge>
  )
}

// ─── Swatch color ─────────────────────────────────────────────────────────────

function stackSwatchColor(stack: StackRow): string {
  if (stack.deploymentState === "failed") return "oklch(0.64 0.19 27)" // --destructive
  if (stack.desiredStatus === "running" && stack.deploymentState === "deployed") return "#10b981" // emerald
  if (stack.desiredStatus === "stopped") return "transparent"
  return "oklch(0.73 0.14 205)" // --primary
}

// ─── StackDataRow ─────────────────────────────────────────────────────────────

export type StackRowCallbacks = {
  onOpen: (id: string) => void
  onDeploy: (id: string) => void
  onDelete: (id: string) => void
}

export function StackDataRow({
  stack,
  focused,
  callbacks,
}: {
  stack: StackRow
  focused: boolean
  callbacks: StackRowCallbacks
}) {
  const canPlay = stack.desiredStatus === "stopped"
  const canPause = stack.desiredStatus === "running"

  return (
    <tr
      className={`group cursor-pointer border-b border-border transition-colors hover:bg-muted/30 ${focused ? "bg-accent/40" : ""}`}
      onClick={(e) => { e.stopPropagation(); callbacks.onOpen(stack.id) }}
    >
      {/* Swatch */}
      <td className="w-1 p-0">
        <div
          className="h-full min-h-[2.75rem] w-1 transition-colors"
          style={{ backgroundColor: stackSwatchColor(stack) }}
        />
      </td>

      {/* Identity */}
      <td className="py-2 pl-3 pr-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium text-foreground">{stack.name}</span>
          <StatePill stack={stack} />
          <span className="text-xs text-muted-foreground">{stack.hostName || "unassigned"}</span>
          {stack.serviceCount > 0 ? (
            <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs">
              {stack.serviceCount} svc
            </Badge>
          ) : null}
          {stack.lastDeployedBy ? (
            <span className="text-xs text-muted-foreground/60">by {stack.lastDeployedBy}</span>
          ) : null}
        </div>
        {stack.composePreview ? (
          <div className="mt-0.5 max-w-md truncate font-mono text-[11px] text-muted-foreground">
            {stack.composePreview}
          </div>
        ) : null}
      </td>

      {/* Runtime status */}
      <td className="py-2 pr-4 text-[11px] text-muted-foreground">
        <div className="capitalize">{stack.desiredStatus}</div>
        {stack.runtimeStatus ? (
          <div className="text-muted-foreground/60">{stack.runtimeStatus}</div>
        ) : null}
        <div className="text-muted-foreground/60">{stack.updatedText}</div>
      </td>

      {/* Actions */}
      <td className="w-28 py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!canPlay}
            title="Deploy / start"
            onClick={() => callbacks.onDeploy(stack.id)}
          >
            <RiPlayLine className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!canPause}
            title="Deploy (re-apply)"
            onClick={() => callbacks.onDeploy(stack.id)}
          >
            <RiPauseLine className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-none text-muted-foreground hover:text-foreground"
            title="Redeploy"
            onClick={() => callbacks.onDeploy(stack.id)}
          >
            <RiRestartLine className="size-3.5" />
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
              <DropdownMenuItem onClick={() => callbacks.onOpen(stack.id)}>
                Details
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => callbacks.onDeploy(stack.id)}>
                Deploy
              </DropdownMenuItem>
              {stack.lastDeployedBy ? (
                <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                  by: {stack.lastDeployedBy}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => callbacks.onDelete(stack.id)}
              >
                Delete stack
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  )
}

// ─── StackDataTable ───────────────────────────────────────────────────────────

export function StackDataTable({
  stacks,
  focusedId,
  callbacks,
}: {
  stacks: StackRow[]
  focusedId: string | null
  callbacks: StackRowCallbacks
}) {
  if (stacks.length === 0) {
    return (
      <table className="w-full text-sm">
        <tbody>
          <tr>
            <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
              No stacks match the current filters.
            </td>
          </tr>
        </tbody>
      </table>
    )
  }

  return (
    <table className="w-full text-sm">
      <tbody>
        {stacks.map((stack) => (
          <StackDataRow
            key={stack.id}
            stack={stack}
            focused={focusedId === stack.id}
            callbacks={callbacks}
          />
        ))}
      </tbody>
    </table>
  )
}
