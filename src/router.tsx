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
  loadManagementPageData,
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
        handle: { subsection: "metrics" },
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "dashboard/resources",
        handle: { subsection: "resources" },
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "dashboard/top-apps",
        handle: { subsection: "top-apps" },
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "dashboard/activity",
        handle: { subsection: "activity" },
        loader: ({ request }) => loadDashboardData(request.signal),
        element: <DashboardPage />,
      },
      {
        path: "hosts",
        handle: { subsection: "inventory" },
        loader: ({ request }) => loadHostPageData(request.signal),
        element: <HostsPage />,
      },
      {
        path: "hosts/runners",
        handle: { subsection: "bootstrap" },
        loader: ({ request }) => loadHostPageData(request.signal),
        element: <HostsPage />,
      },
      {
        path: "hosts/swarm",
        handle: { subsection: "swarm" },
        element: <SwarmPage />,
      },
      {
        path: "hosts/add",
        handle: { subsection: "add" },
        loader: ({ request }) => loadHostPageData(request.signal),
        element: <HostsPage />,
      },
      {
        path: "agents",
        handle: { subsection: "list" },
        element: <AgentsPage />,
      },
      {
        path: "agents/models",
        handle: { subsection: "models" },
        element: <AgentsPage />,
      },
      {
        path: "apps",
        handle: { subsection: "registry" },
        element: <AppsPage />,
      },
      {
        path: "apps/add",
        handle: { subsection: "add" },
        element: <AppsPage />,
      },
      {
        path: "apps/logs",
        loader: () => redirect("/apps"),
      },
      {
        path: "apps/logs/:appId",
        handle: { subsection: "logs" },
        element: <AppLogsPage />,
      },
      {
        path: "apps/registry",
        handle: { subsection: "images" },
        element: <AppRegistryPage />,
      },
      {
        path: "catalog",
        loader: ({ request }) => loadCatalogData(request.signal),
        element: <CatalogPage />,
      },
      {
        path: "stacks",
        handle: { subsection: "registry" },
        element: <StacksPage />,
      },
      {
        path: "stacks/add",
        handle: { subsection: "add" },
        element: <StacksPage />,
      },
      {
        path: "stacks/history",
        handle: { subsection: "history" },
        element: <StacksPage />,
      },
      {
        path: "images",
        handle: { subsection: "catalog" },
        element: <ImagesPage />,
      },
      {
        path: "images/pull",
        handle: { subsection: "pull" },
        element: <ImagesPage />,
      },
      {
        path: "secrets",
        handle: { subsection: "registry" },
        element: <SecretsPage />,
      },
      {
        path: "secrets/add",
        handle: { subsection: "add" },
        element: <SecretsPage />,
      },
      {
        path: "secrets/scopes",
        handle: { subsection: "scopes" },
        element: <SecretsPage />,
      },
      {
        path: "network",
        handle: { subsection: "registry" },
        element: <NetworkPage />,
      },
      {
        path: "network/fabric",
        handle: { subsection: "fabric" },
        element: <NetworkPage />,
      },
      {
        path: "network/hosts",
        handle: { subsection: "hosts" },
        element: <NetworkPage />,
      },
      {
        path: "volumes",
        handle: { subsection: "registry" },
        element: <VolumesPage />,
      },
      {
        path: "volumes/usage",
        handle: { subsection: "usage" },
        element: <VolumesPage />,
      },
      {
        path: "settings",
        handle: { subsection: "general" },
        element: <SettingsPage />,
      },
      {
        path: "settings/security",
        handle: { subsection: "security" },
        element: <SettingsPage />,
      },
      {
        path: "management",
        handle: { subsection: "operators" },
        loader: ({ request }) => loadManagementPageData(request.signal),
        element: <ManagementPage />,
      },
      {
        path: "management/activity",
        handle: { subsection: "activity" },
        loader: ({ request }) => loadManagementPageData(request.signal),
        element: <ManagementPage />,
      },
      {
        path: "management/orgs",
        handle: { subsection: "orgs" },
        loader: ({ request }) => loadManagementPageData(request.signal),
        element: <ManagementPage />,
      },
      {
        path: "management/teams",
        handle: { subsection: "teams" },
        loader: ({ request }) => loadManagementPageData(request.signal),
        element: <ManagementPage />,
      },
      {
        path: "management/silos",
        handle: { subsection: "silos" },
        loader: ({ request }) => loadManagementPageData(request.signal),
        element: <ManagementPage />,
      },
    ],
  },
])
