import type { ReactNode } from "react"
import { NavLink } from "react-router-dom"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { BootText } from "./boot-text"

type PageShellProps = {
  eyebrow: string
  title: string
  description?: string
  subsections?: Array<{ id: string; label: string; href: string }>
  activeSubsection?: string | null
  children: ReactNode
}

export function PageShell({
  eyebrow,
  title,
  description,
  subsections,
  activeSubsection,
  children,
}: PageShellProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-4 border-b border-border pb-5">
        <Badge
          variant="outline"
          className="w-fit px-2 py-1 text-[10px] tracking-[0.16em] uppercase"
        >
          <BootText>{eyebrow}</BootText>
        </Badge>
        <div className="max-w-3xl">
          <h1 className="text-3xl font-semibold tracking-tight">
            <BootText duration={title.length * 200}>{title}</BootText>
          </h1>
          {description ? (
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {subsections && subsections.length > 0 ? (
          <div className="overflow-x-auto">
            <nav
              aria-label={`${title} sections`}
              className="flex min-w-max items-center gap-2"
            >
              {subsections.map((subsection) => (
                <NavLink
                  key={subsection.id}
                  to={subsection.href}
                  end
                  className={({ isActive }) =>
                    cn(
                      "rounded-none border px-3 py-1.5 text-sm transition-colors",
                      isActive || activeSubsection === subsection.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    )
                  }
                >
                  {subsection.label}
                </NavLink>
              ))}
            </nav>
          </div>
        ) : null}
      </div>

      {children}
    </div>
  )
}
