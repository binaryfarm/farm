import type { CSSProperties } from "react"

import {
  RiArrowDownSLine,
  RiLogoutBoxRLine,
  RiSettings3Line,
  RiUser3Line,
} from "@remixicon/react"
import { Outlet, useLocation, useNavigate } from "react-router-dom"

import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { clearOperatorSession, logoutOperator, resolveOperatorSession } from "@/lib/farm-api"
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
      <AppSidebar />
      <SidebarInset>
        <SiteHeader
          eyebrow={current.eyebrow}
          title={current.title}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="rounded-none">
                  {session.username}
                  <RiArrowDownSLine className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-none">
                <DropdownMenuLabel>{session.username}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => navigate("/management")}>
                  <RiUser3Line className="size-4" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate("/settings")}>
                  <RiSettings3Line className="size-4" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => void handleLogout()}
                >
                  <RiLogoutBoxRLine className="size-4" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
