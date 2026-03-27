import { createBrowserRouter, redirect } from "react-router-dom"

import {
  resolveCsrfToken,
  resolveOperatorSession,
  restoreOperatorSession,
} from "@/lib/farm-api"
import {
  loadCatalogData,
  loadDashboardData,
  loadHostPageData,
} from "@/lib/section-data"
import { AppLayout } from "@/layouts/app-layout"
import { AgentsPage } from "@/pages/agents/page"
import { AppsPage } from "@/pages/apps/page"
import { AppLogsPage } from "@/pages/apps/logs"
import { AppRegistryPage } from "@/pages/apps/registry"
import { CatalogPage } from "@/pages/catalog/page"
import { HostsPage } from "@/pages/hosts/page"
import { SwarmPage } from "@/pages/hosts/swarm"
import { ImagesPage } from "@/pages/images/page"
import { LoginPage } from "@/pages/login/page"
import { ManagementPage } from "@/pages/management/page"
import { NetworkPage } from "@/pages/network/page"
import { DashboardPage } from "@/pages/overview/page"
import { SecretsPage } from "@/pages/secrets/page"
import { SettingsPage } from "@/pages/settings/page"
import { StacksPage } from "@/pages/stacks/page"
import { VolumesPage } from "@/pages/volumes/page"

async function requireAuth() {
  let session = resolveOperatorSession()
  if (!session && resolveCsrfToken()) {
    session = await restoreOperatorSession().catch(() => null)
  }
  if (!session) {
    throw redirect("/login")
  }
  return { session }
}

export const router = createBrowserRouter([
  {
    path: "/login",
    loader: () => {
      if (resolveOperatorSession()) {
        throw redirect("/")
      }
      return null
    },
    Component: LoginPage,
  },
  {
    path: "/",
    loader: requireAuth,
    Component: AppLayout,
    children: [
      {
        index: true,
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "dashboard/resources",
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "dashboard/top-apps",
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "dashboard/activity",
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "hosts",
        loader: ({ request }) => loadHostPageData(request.signal),
        element: <HostsPage />,
      },
      {
        path: "hosts/runners",
        loader: ({ request }) => loadHostPageData(request.signal),
        element: <HostsPage />,
      },
      {
        path: "hosts/swarm",
        element: <SwarmPage />,
      },
      {
        path: "hosts/add",
        loader: ({ request }) => loadHostPageData(request.signal),
        element: <HostsPage />,
      },
      {
        path: "agents",
        element: <AgentsPage />,
      },
      {
        path: "agents/models",
        element: <AgentsPage />,
      },
      {
        path: "apps",
        element: <AppsPage />,
      },
      {
        path: "apps/add",
        element: <AppsPage />,
      },
      {
        path: "apps/logs",
        loader: () => redirect("/apps"),
      },
      {
        path: "apps/logs/:appId",
        element: <AppLogsPage />,
      },
      {
        path: "apps/registry",
        element: <AppRegistryPage />,
      },
      {
        path: "catalog",
        loader: ({ request }) => loadCatalogData(request.signal),
        element: <CatalogPage />,
      },
      {
        path: "stacks",
        element: <StacksPage />,
      },
      {
        path: "stacks/add",
        element: <StacksPage />,
      },
      {
        path: "stacks/history",
        element: <StacksPage />,
      },
      {
        path: "images",
        element: <ImagesPage />,
      },
      {
        path: "images/pull",
        element: <ImagesPage />,
      },
      {
        path: "secrets",
        element: <SecretsPage />,
      },
      {
        path: "secrets/add",
        element: <SecretsPage />,
      },
      {
        path: "secrets/scopes",
        element: <SecretsPage />,
      },
      {
        path: "network",
        element: <NetworkPage />,
      },
      {
        path: "network/fabric",
        element: <NetworkPage />,
      },
      {
        path: "network/hosts",
        element: <NetworkPage />,
      },
      {
        path: "volumes",
        element: <VolumesPage />,
      },
      {
        path: "volumes/usage",
        element: <VolumesPage />,
      },
      {
        path: "settings",
        element: <SettingsPage />,
      },
      {
        path: "settings/security",
        element: <SettingsPage />,
      },
      {
        path: "management",
        element: <ManagementPage />,
      },
      {
        path: "management/activity",
        element: <ManagementPage />,
      },
    ],
  },
])
