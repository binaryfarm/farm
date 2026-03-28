export type AppSection =
  | "dashboard"
  | "management"
  | "hosts"
  | "agents"
  | "apps"
  | "catalog"
  | "stacks"
  | "images"
  | "secrets"
  | "network"
  | "volumes"
  | "settings"

export type SectionSubsection = {
  id: string
  label: string
  href: string
}

export type SectionMeta = {
  id: AppSection
  href: string
  group: "Overview" | "Fleet" | "Workloads" | "Inventory" | "Control"
  eyebrow: string
  title: string
  subsections: SectionSubsection[]
}

export const sections: SectionMeta[] = [
  {
    id: "dashboard",
    href: "/",
    group: "Overview",
    eyebrow: "Overview",
    title: "Dashboard",
    subsections: [
      { id: "metrics", label: "Metrics", href: "/" },
      {
        id: "resources",
        label: "Resources",
        href: "/dashboard/resources",
      },
      {
        id: "top-apps",
        label: "Top apps",
        href: "/dashboard/top-apps",
      },
      { id: "activity", label: "Activity", href: "/dashboard/activity" },
    ],
  },
  {
    id: "management",
    href: "/management",
    group: "Control",
    eyebrow: "Management",
    title: "System management",
    subsections: [
      { id: "operators", label: "Operators", href: "/management" },
      { id: "activity", label: "Activity", href: "/management/activity" },
      { id: "orgs", label: "Orgs", href: "/management/orgs" },
      { id: "teams", label: "Teams", href: "/management/teams" },
      { id: "silos", label: "Silos", href: "/management/silos" },
    ],
  },
  {
    id: "hosts",
    href: "/hosts",
    group: "Fleet",
    eyebrow: "Hosts",
    title: "Hosts",
    subsections: [
      { id: "inventory", label: "List", href: "/hosts" },
      { id: "bootstrap", label: "Runners", href: "/hosts/runners" },
      { id: "swarm", label: "Swarm", href: "/hosts/swarm" },
      { id: "add", label: "Add", href: "/hosts/add" },
    ],
  },
  {
    id: "agents",
    href: "/agents",
    group: "Fleet",
    eyebrow: "Agents",
    title: "Agents",
    subsections: [
      { id: "list", label: "Agents", href: "/agents" },
      { id: "models", label: "Models", href: "/agents/models" },
    ],
  },
  {
    id: "apps",
    href: "/apps",
    group: "Workloads",
    eyebrow: "Apps",
    title: "Apps",
    subsections: [
      { id: "registry", label: "List", href: "/apps" },
      { id: "add", label: "Add", href: "/apps/add" },
      { id: "logs", label: "Logs", href: "/apps/logs" },
      { id: "images", label: "Registry", href: "/apps/registry" },
    ],
  },
  {
    id: "stacks",
    href: "/stacks",
    group: "Workloads",
    eyebrow: "Stacks",
    title: "Stacks",
    subsections: [
      { id: "registry", label: "List", href: "/stacks" },
      { id: "add", label: "Add", href: "/stacks/add" },
      { id: "history", label: "History", href: "/stacks/history" },
    ],
  },
  {
    id: "catalog",
    href: "/catalog",
    group: "Workloads",
    eyebrow: "Catalog",
    title: "Catalog",
    subsections: [],
  },
  {
    id: "images",
    href: "/images",
    group: "Inventory",
    eyebrow: "Images",
    title: "Images",
    subsections: [
      { id: "catalog", label: "List", href: "/images" },
      { id: "pull", label: "Pull", href: "/images/pull" },
    ],
  },
  {
    id: "secrets",
    href: "/secrets",
    group: "Control",
    eyebrow: "Secrets",
    title: "Secrets",
    subsections: [
      { id: "registry", label: "List", href: "/secrets" },
      { id: "add", label: "Add", href: "/secrets/add" },
      { id: "scopes", label: "Details", href: "/secrets/scopes" },
    ],
  },
  {
    id: "network",
    href: "/network",
    group: "Inventory",
    eyebrow: "Network",
    title: "Network",
    subsections: [
      { id: "registry", label: "List", href: "/network" },
      { id: "fabric", label: "Fabric", href: "/network/fabric" },
      { id: "hosts", label: "Hosts", href: "/network/hosts" },
    ],
  },
  {
    id: "volumes",
    href: "/volumes",
    group: "Inventory",
    eyebrow: "Volumes",
    title: "Volumes",
    subsections: [
      { id: "registry", label: "List", href: "/volumes" },
      { id: "usage", label: "Details", href: "/volumes/usage" },
    ],
  },
  {
    id: "settings",
    href: "/settings",
    group: "Control",
    eyebrow: "Settings",
    title: "Settings",
    subsections: [
      { id: "general", label: "General", href: "/settings" },
      { id: "security", label: "Security", href: "/settings/security" },
    ],
  },
]

export const sectionById = Object.fromEntries(
  sections.map((section) => [section.id, section])
) as Record<AppSection, SectionMeta>

export const sectionGroups = [
  "Overview",
  "Fleet",
  "Workloads",
  "Inventory",
  "Control",
] as const

export function sectionFromPathname(pathname: string): AppSection {
  const normalized = pathname.replace(/\/+$/, "") || "/"
  if (normalized === "/" || normalized.startsWith("/dashboard/")) {
    return "dashboard"
  }

  const match = sections.find(
    (section) =>
      section.id !== "dashboard" &&
      (section.href === normalized || normalized.startsWith(`${section.href}/`))
  )
  return match?.id ?? "dashboard"
}

export function subsectionFromPathname(
  section: AppSection,
  pathname: string
): string | null {
  const normalized = pathname.replace(/\/+$/, "") || "/"
  const current = sectionById[section]
  const match = current.subsections
    .filter(
      (subsection) =>
        subsection.href === normalized ||
        (subsection.href !== "/" &&
          normalized.startsWith(`${subsection.href}/`))
    )
    .sort((a, b) => b.href.length - a.href.length)[0]

  return (
    match?.id ??
    current.subsections[0]?.id ??
    null
  )
}
