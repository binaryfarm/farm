import {
  RiArrowDownSLine,
  RiLogoutBoxRLine,
  RiSettings3Line,
  RiShieldUserLine,
} from "@remixicon/react"

import type { OperatorSession } from "@/lib/farm-api"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

function initialsForUser(username: string) {
  return (
    username
      .trim()
      .split(/[\s._-]+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "BF"
  )
}

function roleLabel(role?: OperatorSession["role"]) {
  return role === "admin" ? "Administrator" : "Operator"
}

export function SidebarUserMenu({
  session,
  onOpenManagement,
  onOpenSettings,
  onLogout,
}: {
  session: OperatorSession
  onOpenManagement: () => void
  onOpenSettings: () => void
  onLogout: () => void
}) {
  const { isMobile } = useSidebar()

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="border border-sidebar-border bg-sidebar data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              tooltip={session.username}
            >
              <Avatar className="size-8 rounded-full">
                <AvatarFallback className="rounded-full bg-sidebar-accent text-sidebar-accent-foreground">
                  {initialsForUser(session.username)}
                </AvatarFallback>
              </Avatar>
              <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate font-medium">{session.username}</span>
                <span className="truncate text-xs text-sidebar-foreground/60">
                  {roleLabel(session.role)}
                </span>
              </div>
              <RiArrowDownSLine className="ml-auto size-4 group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={6}
            className="min-w-56 rounded-none"
          >
            <DropdownMenuLabel className="px-2 py-2">
              <div className="flex items-center gap-3">
                <Avatar className="size-9 rounded-full">
                  <AvatarFallback className="rounded-full">
                    {initialsForUser(session.username)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">
                    {session.username}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {roleLabel(session.role)}
                  </div>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenManagement}>
              <RiShieldUserLine className="size-4" />
              Management
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onOpenSettings}>
              <RiSettings3Line className="size-4" />
              Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onLogout}>
              <RiLogoutBoxRLine className="size-4" />
              Logout
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
