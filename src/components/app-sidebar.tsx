import type { ComponentType } from "react"

import {
  RiApps2Line,
  RiBookOpenLine,
  RiDashboardLine,
  RiFolderShield2Line,
  RiFolderChartLine,
  RiFolderSharedLine,
  RiCpuLine,
  RiHardDriveLine,
  RiImageLine,
  RiKey2Line,
  RiRouterLine,
  RiServerLine,
  RiSettings3Line,
  RiArrowDropDownLine,
  RiArrowDropRightLine,
  RiBrainAi3Line,
} from "@remixicon/react"
import { NavLink, useLocation } from "react-router-dom"

import type { OperatorSession } from "@/lib/farm-api"
import { SidebarUserMenu } from "@/components/sidebar-user-menu"
import {
  sectionGroups,
  sections,
  sectionFromPathname,
  type AppSection,
} from "@/lib/sections"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar"
import { BootText } from "./boot-text"

const navigationIcons: Record<
  AppSection,
  ComponentType<{ className?: string }>
> = {
  dashboard: RiDashboardLine,
  management: RiFolderShield2Line,
  hosts: RiServerLine,
  agents: RiCpuLine,
  apps: RiApps2Line,
  stacks: RiFolderSharedLine,
  catalog: RiBookOpenLine,
  images: RiImageLine,
  secrets: RiKey2Line,
  network: RiRouterLine,
  volumes: RiHardDriveLine,
  settings: RiSettings3Line,
}

export function AppSidebar({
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
  const location = useLocation()
  const activeSection = sectionFromPathname(location.pathname)

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="gap-0 border-b border-sidebar-border px-2 py-3">
        <div className="flex items-center gap-3 px-2">
          <div className="flex size-9 items-center justify-center bg-sidebar text-sidebar-primary">
            <RiBrainAi3Line className="size-6" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-semibold">
              <BootText duration={2000}>
                Binary Farm
              </BootText>
            </div>
            <div className="truncate text-xs text-sidebar-foreground/60">
              AI Orchestration
            </div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        {sectionGroups.map((group) => (
          <SidebarGroup key={group}>
            <SidebarGroupLabel>{group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {sections
                  .filter((item) => item.group === group)
                  .map((item) => {
                    const Icon = navigationIcons[item.id]
                    const isActive = activeSection === item.id
                    return (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={item.title}
                        >
                          <NavLink to={item.href} end={false}>
                            <Icon className="size-4" />
                            <span>{item.eyebrow}</span>
                            {isActive ? <RiArrowDropDownLine className="ml-auto" /> : <RiArrowDropRightLine className="ml-auto" />}
                          </NavLink>
                        </SidebarMenuButton>
                        {isActive && item.subsections.length > 0 ? (
                          <SidebarMenuSub>
                            {item.subsections.map((subsection) => (
                              <SidebarMenuSubItem key={subsection.id}>
                                <SidebarMenuSubButton asChild>
                                  <NavLink to={subsection.href} end={true}>
                                    {({ isActive: subIsActive }) => (
                                      <span
                                        data-active={subIsActive || undefined}
                                      >
                                        {subsection.label}
                                      </span>
                                    )}
                                  </NavLink>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            ))}
                          </SidebarMenuSub>
                        ) : null}
                      </SidebarMenuItem>
                    )
                  })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-2 py-3">
        <SidebarUserMenu
          session={session}
          onOpenManagement={onOpenManagement}
          onOpenSettings={onOpenSettings}
          onLogout={onLogout}
        />
      </SidebarFooter>
    </Sidebar>
  )
}
