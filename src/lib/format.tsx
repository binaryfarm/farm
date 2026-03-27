import { Badge } from "@/components/ui/badge"
import type { ActivityRecord } from "@/lib/app-types"

import { readNumber, readString } from "@/lib/record"

export function formatPercent(value: number | null | undefined) {
  if (typeof value !== "number") {
    return "-"
  }

  return `${Math.round(value)}%`
}

export function formatBytes(value: number | null | undefined) {
  if (typeof value !== "number" || Number.isNaN(value) || value <= 0) {
    return "-"
  }

  const units = ["B", "KB", "MB", "GB", "TB"]
  let current = value
  let unit = 0
  while (current >= 1024 && unit < units.length - 1) {
    current /= 1024
    unit += 1
  }

  const precision = current >= 100 ? 0 : current >= 10 ? 1 : 2
  return `${current.toFixed(precision)} ${units[unit]}`
}

export function formatUsage(
  used: number | null | undefined,
  total: number | null | undefined
) {
  const usedText = formatBytes(used)
  const totalText = formatBytes(total)
  if (usedText === "-" && totalText === "-") {
    return "-"
  }

  return `${usedText} / ${totalText}`
}

export function formatRelativeTime(timestamp: number | null | undefined) {
  if (!timestamp) {
    return "-"
  }

  const diff = Math.max(Date.now() - timestamp, 0)
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) {
    return "just now"
  }
  if (minutes < 60) {
    return `${minutes}m ago`
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return `${hours}h ago`
  }
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export function formatEvent(event: ActivityRecord) {
  const detail =
    typeof event.detail === "object" && event.detail !== null
      ? (event.detail as Record<string, unknown>)
      : null

  switch (event.eventType) {
    case "runner.connected":
      return `${event.hostId ?? "host"} connected`
    case "runner.disconnected":
      return `${event.hostId ?? "host"} disconnected`
    case "runner.enrolled":
      return `${event.hostId ?? "host"} enrolled a runner`
    case "host.created":
      return `${String(detail?.name ?? event.hostId ?? "Host")} was added`
    case "secret.created":
      return `Secret ${String(detail?.name ?? "secret")} was created`
    case "secret.updated":
      return `Secret ${String(detail?.name ?? "secret")} was updated`
    default:
      return event.eventType.replaceAll(".", " ")
  }
}

export function normalizeStatus(status: string) {
  const value = status.toLowerCase()
  if (value.includes("up") || value.includes("running")) {
    return "running"
  }
  if (value.includes("restart")) {
    return "restarting"
  }
  if (value.includes("pause")) {
    return "paused"
  }
  return "stopped"
}

export function statusBadge(status: string) {
  const variant =
    status === "online" || status === "running" || status === "healthy"
      ? "default"
      : status === "degraded" || status === "restarting"
        ? "secondary"
        : "outline"

  return (
    <Badge variant={variant} className="rounded-none capitalize">
      {status}
    </Badge>
  )
}

export { readNumber, readString }
