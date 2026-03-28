import type { CSSProperties } from "react"

import { Outlet, useLocation, useNavigate } from "react-router-dom"

import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import {
  clearOperatorSession,
  logoutOperator,
  resolveOperatorSession,
} from "@/lib/farm-api"
import { sectionById, sectionFromPathname } from "@/lib/sections"
import { useAnsiWave } from "@/hooks/use-ansi-wave"

export function AppLayout() {
  useAnsiWave("bg-wave")
  const session = resolveOperatorSession()!
  const navigate = useNavigate()
  const location = useLocation()
  const activeSection = sectionFromPathname(location.pathname)
  const current = sectionById[activeSection]

  async function handleLogout() {
    await logoutOperator()
    clearOperatorSession()
    navigate("/login", { replace: true })
  }

  return (
    <>
      <canvas id="bg-wave" className="absolute inset-0 w-full h-full pointer-events-none" />
      <SidebarProvider
        style={
          {
            "--sidebar-width": "15rem",
            "--sidebar-width-icon": "3.0rem",
          } as CSSProperties
        }
      >
        <AppSidebar
          session={session}
          onOpenManagement={() => navigate("/management")}
          onOpenSettings={() => navigate("/settings")}
          onLogout={() => void handleLogout()}
        />
        <SidebarInset className="overflow-hidden">
          <SiteHeader eyebrow={current.eyebrow} title={current.title} />
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
    </>
  )
}
