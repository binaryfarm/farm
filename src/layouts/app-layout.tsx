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

export function AppLayout() {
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
    <SidebarProvider
      style={
        {
          "--sidebar-width": "18rem",
          "--sidebar-width-icon": "3.25rem",
        } as CSSProperties
      }
    >
      <AppSidebar
        session={session}
        onOpenManagement={() => navigate("/management")}
        onOpenSettings={() => navigate("/settings")}
        onLogout={() => void handleLogout()}
      />
      <SidebarInset>
        <SiteHeader eyebrow={current.eyebrow} title={current.title} />
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
