import { createContext, useEffect, useState, type CSSProperties } from "react"

import { Outlet, useLocation, useNavigate } from "react-router-dom"

import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import {
  clearOperatorSession,
  getActiveSilo,
  logoutOperator,
  resolveOperatorSession,
  setActiveSilo as persistActiveSilo,
  type OperatorSilo,
} from "@/lib/farm-api"
import { sectionById, sectionFromPathname } from "@/lib/sections"
import { useAnsiWave } from "@/hooks/use-ansi-wave"

type SiloContextValue = {
  activeSilo: string | null
  setActiveSilo: (id: string | null) => void
  availableSilos: OperatorSilo[]
}

export const SiloContext = createContext<SiloContextValue>({
  activeSilo: null,
  setActiveSilo: () => {},
  availableSilos: [],
})

export function AppLayout() {
  useAnsiWave("bg-wave")
  const session = resolveOperatorSession()!
  const [activeSilo, setActiveSiloState] = useState<string | null>(() =>
    getActiveSilo()
  )
  const [adminSilos, setAdminSilos] = useState<OperatorSilo[]>([])
  const navigate = useNavigate()
  const location = useLocation()
  const activeSection = sectionFromPathname(location.pathname)
  const current = sectionById[activeSection]
  const availableSilos =
    session.role === "admin" ? adminSilos : session.silos ?? []

  useEffect(() => {
    if (session.role !== "admin") {
      return
    }

    let cancelled = false

    void fetch("/api/silos")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Unable to load silos")
        }

        return (await response.json()) as { silos?: OperatorSilo[] }
      })
      .then((payload) => {
        if (!cancelled) {
          setAdminSilos(Array.isArray(payload.silos) ? payload.silos : [])
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAdminSilos([])
        }
      })

    return () => {
      cancelled = true
    }
  }, [session.role])

  useEffect(() => {
    if (
      activeSilo &&
      availableSilos.length > 0 &&
      !availableSilos.some((silo) => silo.id === activeSilo)
    ) {
      persistActiveSilo(null)
      setActiveSiloState(null)
    }
  }, [activeSilo, availableSilos])

  function setActiveSiloWrapper(id: string | null) {
    persistActiveSilo(id)
    setActiveSiloState(id)
  }

  async function handleLogout() {
    await logoutOperator()
    clearOperatorSession()
    navigate("/login", { replace: true })
  }

  return (
    <>
      <canvas id="bg-wave" className="absolute inset-0 w-full h-full pointer-events-none" />
      <SiloContext.Provider
        value={{
          activeSilo,
          setActiveSilo: setActiveSiloWrapper,
          availableSilos,
        }}
      >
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
            <SiteHeader
              eyebrow={current.eyebrow}
              title={current.title}
              actions={
                availableSilos.length > 0 ? (
                  <select
                    value={activeSilo ?? ""}
                    onChange={(event) =>
                      setActiveSiloWrapper(event.target.value || null)
                    }
                    className="h-7 rounded-none border border-border bg-background px-2 text-xs text-foreground"
                  >
                    <option value="">All silos</option>
                    {availableSilos.map((silo) => (
                      <option key={silo.id} value={silo.id}>
                        {silo.name}
                      </option>
                    ))}
                  </select>
                ) : null
              }
            />
            <Outlet />
          </SidebarInset>
        </SidebarProvider>
      </SiloContext.Provider>
    </>
  )
}
