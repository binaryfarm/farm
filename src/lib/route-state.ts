import { useMatches, useNavigate } from "react-router-dom"

import type { AppSection } from "@/lib/sections"

interface RouteHandle {
  subsection?: string
}

export function useSectionRouteState(_section: AppSection) {
  const matches = useMatches()
  const navigate = useNavigate()
  const handle = matches.at(-1)?.handle as RouteHandle | undefined

  return {
    activeSubsection: handle?.subsection ?? null,
    navigateSubsection: (href: string, options?: { replace?: boolean }) =>
      navigate(href, { replace: options?.replace }),
  }
}
