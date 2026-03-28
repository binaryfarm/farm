import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export type StatItem = {
  label: string
  value: ReactNode
  hint?: ReactNode
}

export type StatGridProps = {
  items: StatItem[]
  className?: string
}

export function StatGrid({ items, className }: StatGridProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 xl:grid-cols-3 divide-x divide-y border border-border rounded-lg overflow-hidden",
        className
      )}
    >
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 px-5 py-4">
          <span className="text-xs text-muted-foreground">{item.label}</span>
          <div className="text-xl font-medium tracking-tight tabular-nums">
            {item.value}
          </div>
          {item.hint && (
            <div className="text-xs text-muted-foreground/70">{item.hint}</div>
          )}
        </div>
      ))}
    </div>
  )
}
