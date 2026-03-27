import { useLocation, useNavigate } from "react-router-dom"

import { subsectionFromPathname, type AppSection } from "@/lib/sections"

export function useSectionRouteState(section: AppSection) {
  const location = useLocation()
  const navigate = useNavigate()

  return {
    activeSubsection: subsectionFromPathname(section, location.pathname),
    navigateSubsection: (
      href: string,
      options?: {
        replace?: boolean
      }
    ) => navigate(href, { replace: options?.replace }),
  }
}
