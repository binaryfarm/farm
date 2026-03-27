import type { ReactNode } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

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
    <div className={className ?? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"}>
      {items.map((item) => (
        <Card key={item.label} className="border-border bg-card">
          <CardHeader className="border-b border-border/60">
            <CardTitle>{item.label}</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="text-2xl font-semibold tracking-tight">
              {item.value}
            </div>
            {item.hint ? (
              <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
