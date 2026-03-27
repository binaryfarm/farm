import { RiRefreshLine } from "@remixicon/react"
import { useEffect, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  loadSettingsPageData,
  type SettingsPageData,
  updatePlaneSettings,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

export function SettingsPage() {
  const { activeSubsection } = useSectionRouteState("settings")
  const resource = useSectionData(loadSettingsPageData)
  const data = resource.data

  return (
    <PageShell
      eyebrow="Settings"
      title="Settings"
      subsections={sectionById.settings.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <SettingsLoading /> : null}
      {!data && resource.error ? (
        <LoadError message={resource.error} onRetry={resource.reload} />
      ) : null}
      {data ? (
        <SettingsContent activeSubsection={activeSubsection} data={data} />
      ) : null}
    </PageShell>
  )
}

function SettingsContent({
  activeSubsection,
  data,
}: {
  activeSubsection?: string | null
  data: SettingsPageData
}) {
  const getItem = (label: string) =>
    data.items.find((item) => item.label === label)
  const [managementPlaneUrl, setManagementPlaneUrl] = useState(
    getItem("Management URL")?.value ?? ""
  )
  const [clusterName, setClusterName] = useState(
    getItem("Cluster name")?.value ?? ""
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const showGeneral = activeSubsection !== "security"
  const showSecurity = activeSubsection === "security"

  useEffect(() => {
    setManagementPlaneUrl(getItem("Management URL")?.value ?? "")
    setClusterName(getItem("Cluster name")?.value ?? "")
  }, [data])

  async function handleSave() {
    setSaving(true)
    setSaveError(null)
    try {
      await updatePlaneSettings({
        managementPlaneUrl: managementPlaneUrl.trim(),
        clusterName: clusterName.trim(),
      })
      setSavedAt(new Date().toLocaleTimeString())
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Unable to update settings"
      )
    } finally {
      setSaving(false)
    }
  }

  const managementUrl = getItem("Management URL")?.value ?? ""
  const clusterHosts = getItem("Cluster hosts")?.value ?? "0"
  const managedApps = getItem("Managed apps")?.value ?? "0"
  const managedStacks = getItem("Managed stacks")?.value ?? "0"
  const localHost = getItem("Local host")?.value ?? "n/a"
  const agentSecretKey = getItem("Agent secret key")?.value ?? "unknown"
  const environment =
    getItem("Cluster name")?.hint?.replace("Environment: ", "") ?? "n/a"

  return (
    <div className="flex flex-col gap-4">
      {showGeneral ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricTile
              label="Management URL"
              value={managementUrl || "n/a"}
              note="Published control-plane origin"
            />
            <MetricTile
              label="Cluster name"
              value={clusterName || "n/a"}
              note={`Environment: ${environment}`}
            />
            <MetricTile
              label="Local host"
              value={localHost}
              note="Host record running the plane"
            />
            <MetricTile
              label="Last sync"
              value={new Date(data.generatedAt).toLocaleTimeString()}
              note="Latest settings snapshot"
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
            <section className="overflow-hidden rounded-none border border-border bg-background">
              <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
                Administration snapshot
              </div>
              <div className="grid gap-4 p-4 md:grid-cols-2">
                {data.items.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-none border border-border bg-background p-4"
                  >
                    <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                      {item.label}
                    </div>
                    <div className="mt-1 text-sm text-foreground">
                      {item.value}
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {item.hint}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-4">
              <div className="rounded-none border border-border bg-background p-4">
                <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
                  Management-plane scope
                </div>
                <div className="space-y-3 pt-4 text-sm text-muted-foreground">
                  <RowPair label="Hosts" value={clusterHosts} />
                  <RowPair label="Managed apps" value={managedApps} />
                  <RowPair label="Managed stacks" value={managedStacks} />
                  <RowPair label="Environment" value={environment} />
                </div>
              </div>

              <div className="rounded-none border border-border bg-background p-4">
                <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
                  Mutable settings
                </div>
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <Label htmlFor="management-plane-url">Management URL</Label>
                    <Input
                      id="management-plane-url"
                      value={managementPlaneUrl}
                      onChange={(event) =>
                        setManagementPlaneUrl(event.target.value)
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Agents and operators should point here for the control
                      plane.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cluster-name">Cluster name</Label>
                    <Input
                      id="cluster-name"
                      value={clusterName}
                      onChange={(event) => setClusterName(event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      This is the operator-facing name for the plane.
                    </p>
                  </div>
                  {saveError ? (
                    <p className="text-sm text-destructive">{saveError}</p>
                  ) : savedAt ? (
                    <p className="text-xs text-muted-foreground">
                      Saved at {savedAt}
                    </p>
                  ) : null}
                  <Button
                    className="w-full rounded-none"
                    onClick={() => void handleSave()}
                    disabled={
                      saving ||
                      !managementPlaneUrl.trim() ||
                      !clusterName.trim()
                    }
                  >
                    {saving ? "Saving..." : "Save settings"}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        </>
      ) : null}

      {showSecurity ? (
        <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
          <section className="space-y-4">
            <div className="rounded-none border border-border bg-background p-4">
              <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
                Access posture
              </div>
              <div className="space-y-3 pt-4 text-sm text-muted-foreground">
                <RowPair label="Login" value="username + password" />
                <RowPair label="Session" value="database-backed" />
                <RowPair label="Agent key" value={agentSecretKey} />
                <RowPair label="Cookie restore" value="enabled" />
              </div>
            </div>

            <div className="rounded-none border border-border bg-background p-4">
              <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
                Operator path
              </div>
              <div className="flex flex-wrap gap-2 pt-4">
                {[
                  "dashboard",
                  "hosts",
                  "agents",
                  "apps",
                  "stacks",
                  "secrets",
                  "network",
                  "images",
                  "volumes",
                ].map((item) => (
                  <Badge
                    key={item}
                    variant="outline"
                    className="rounded-none capitalize"
                  >
                    {item}
                  </Badge>
                ))}
              </div>
            </div>
          </section>

          <section className="rounded-none border border-border bg-background p-4">
            <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
              Security notes
            </div>
            <div className="space-y-4 pt-4 text-sm text-muted-foreground">
              <p>
                Operator authentication is local to the control plane and backed
                by persisted operator records and sessions.
              </p>
              <p>
                Runner-linked secret delivery depends on the agent secret key
                and the bootstrap trust path between the host and the plane.
              </p>
              <p>
                If the management URL changes, make sure runner install flows
                and operator bookmarks follow it.
              </p>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

function SettingsLoading() {
  return (
    <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
      <div className="rounded-none border border-border bg-background p-4">
        <div className="border-b border-border pb-4">
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="space-y-3 pt-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      </div>
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="rounded-none border border-border bg-background p-4"
          >
            <div className="border-b border-border pb-4">
              <Skeleton className="h-4 w-28" />
            </div>
            <div className="pt-4">
              <Skeleton className="h-8 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function LoadError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-6">
      <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
        Could not load settings
      </div>
      <div className="flex items-center justify-between gap-3 pt-4">
        <div className="text-sm text-muted-foreground">{message}</div>
        <Button variant="outline" className="rounded-none" onClick={onRetry}>
          <RiRefreshLine className="size-4" />
          Retry
        </Button>
      </div>
    </div>
  )
}

function MetricTile({
  label,
  value,
  note,
}: {
  label: string
  value: string
  note: string
}) {
  return (
    <div className="rounded-none border border-border bg-background p-4">
      <div className="text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
        {label}
      </div>
      <div className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
        {value}
      </div>
      <div className="mt-2 text-xs text-muted-foreground">{note}</div>
    </div>
  )
}

function RowPair({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  )
}
