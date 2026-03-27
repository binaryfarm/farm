import { RiRefreshLine } from "@remixicon/react"
import { useEffect, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { changeOperatorPassword, resolveOperatorSession } from "@/lib/farm-api"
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
        <SettingsContent
          activeSubsection={activeSubsection}
          data={data}
          onReload={resource.reload}
        />
      ) : null}
    </PageShell>
  )
}

function SettingsContent({
  activeSubsection,
  data,
  onReload,
}: {
  activeSubsection?: string | null
  data: SettingsPageData
  onReload: () => void
}) {
  const session = resolveOperatorSession()
  const [managementPlaneUrl, setManagementPlaneUrl] = useState(
    data.auth.managementPlaneUrl
  )
  const [clusterName, setClusterName] = useState(data.auth.clusterName)
  const [orgEmailDomain, setOrgEmailDomain] = useState(
    data.auth.orgEmailDomain ?? ""
  )
  const [oidcEnabled, setOidcEnabled] = useState(data.auth.oidc.enabled)
  const [oidcIssuer, setOidcIssuer] = useState(data.auth.oidc.issuer)
  const [oidcClientId, setOidcClientId] = useState(data.auth.oidc.clientId)
  const [oidcClientSecret, setOidcClientSecret] = useState("")
  const [oidcScopes, setOidcScopes] = useState(data.auth.oidc.scopes)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSaved, setPasswordSaved] = useState<string | null>(null)
  const showGeneral = activeSubsection !== "security"
  const showSecurity = activeSubsection === "security"

  useEffect(() => {
    setManagementPlaneUrl(data.auth.managementPlaneUrl)
    setClusterName(data.auth.clusterName)
    setOrgEmailDomain(data.auth.orgEmailDomain ?? "")
    setOidcEnabled(data.auth.oidc.enabled)
    setOidcIssuer(data.auth.oidc.issuer)
    setOidcClientId(data.auth.oidc.clientId)
    setOidcClientSecret("")
    setOidcScopes(data.auth.oidc.scopes)
  }, [data])

  async function handleSave() {
    setSaving(true)
    setSaveError(null)
    try {
      await updatePlaneSettings({
        managementPlaneUrl: managementPlaneUrl.trim(),
        clusterName: clusterName.trim(),
        orgEmailDomain: orgEmailDomain.trim() || null,
        oidc: {
          enabled: oidcEnabled,
          issuer: oidcIssuer.trim(),
          clientId: oidcClientId.trim(),
          clientSecret: oidcClientSecret.trim() || undefined,
          scopes: oidcScopes.trim(),
        },
      })
      setSavedAt(new Date().toLocaleTimeString())
      setOidcClientSecret("")
      onReload()
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Unable to update settings"
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleChangePassword() {
    setPasswordSaving(true)
    setPasswordError(null)
    try {
      await changeOperatorPassword(currentPassword, newPassword)
      setCurrentPassword("")
      setNewPassword("")
      setPasswordSaved(new Date().toLocaleTimeString())
    } catch (error) {
      setPasswordError(
        error instanceof Error ? error.message : "Unable to change password"
      )
    } finally {
      setPasswordSaving(false)
    }
  }

  const managementUrl = data.auth.managementPlaneUrl || "n/a"
  const environment = data.auth.environment
  const localHost = data.auth.localHostId
  const agentSecretKey = data.auth.runnerSecretKeyConfigured
    ? "configured"
    : "missing"

  return (
    <div className="flex flex-col gap-4">
      {showGeneral ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricTile
              label="Management URL"
              value={managementUrl}
              note="Published control-plane origin"
            />
            <MetricTile
              label="Cluster name"
              value={clusterName || "n/a"}
              note={`Environment: ${environment}`}
            />
            <MetricTile
              label="Org domain"
              value={data.auth.orgEmailDomain ?? "unset"}
              note="Company email suffix for operator accounts"
            />
            <MetricTile
              label="OIDC"
              value={data.auth.oidc.enabled ? "enabled" : "disabled"}
              note={data.auth.oidc.issuer || "Federation is not configured"}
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
                  Mutable settings
                </div>
                <div className="space-y-4 pt-4">
                  <Field
                    id="management-plane-url"
                    label="Management URL"
                    value={managementPlaneUrl}
                    onChange={setManagementPlaneUrl}
                    hint="Agents and operators should point here for the control plane."
                  />
                  <Field
                    id="cluster-name"
                    label="Cluster name"
                    value={clusterName}
                    onChange={setClusterName}
                    hint="This is the operator-facing name for the plane."
                  />
                  <Field
                    id="org-email-domain"
                    label="Org email domain"
                    value={orgEmailDomain}
                    onChange={setOrgEmailDomain}
                    hint="Example: company.com. Admin-created operators must match this suffix."
                  />
                  <div className="rounded-none border border-border p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium">OIDC federation</div>
                        <div className="text-xs text-muted-foreground">
                          Keep local admin login enabled while optionally allowing company SSO.
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={oidcEnabled}
                          onChange={(event) => setOidcEnabled(event.target.checked)}
                        />
                        Enabled
                      </label>
                    </div>
                    <div className="mt-4 space-y-3">
                      <Field
                        id="oidc-issuer"
                        label="OIDC issuer"
                        value={oidcIssuer}
                        onChange={setOidcIssuer}
                        hint="Issuer URL used for discovery."
                      />
                      <Field
                        id="oidc-client-id"
                        label="OIDC client ID"
                        value={oidcClientId}
                        onChange={setOidcClientId}
                        hint="Client identifier registered with your identity provider."
                      />
                      <Field
                        id="oidc-client-secret"
                        label="OIDC client secret"
                        type="password"
                        value={oidcClientSecret}
                        onChange={setOidcClientSecret}
                        hint={
                          data.auth.oidc.clientSecretConfigured
                            ? "Leave blank to keep the existing secret."
                            : "Stored encrypted in the control plane state."
                        }
                      />
                      <Field
                        id="oidc-scopes"
                        label="OIDC scopes"
                        value={oidcScopes}
                        onChange={setOidcScopes}
                        hint="Usually openid profile email."
                      />
                    </div>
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
                    disabled={saving || !managementPlaneUrl.trim() || !clusterName.trim()}
                  >
                    {saving ? "Saving..." : "Save settings"}
                  </Button>
                </div>
              </div>

              <div className="rounded-none border border-border bg-background p-4">
                <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
                  Current plane
                </div>
                <div className="space-y-3 pt-4 text-sm text-muted-foreground">
                  <RowPair label="Environment" value={environment} />
                  <RowPair label="Local host" value={localHost} />
                  <RowPair label="Agent key" value={agentSecretKey} />
                  <RowPair
                    label="OIDC secret"
                    value={data.auth.oidc.clientSecretConfigured ? "configured" : "missing"}
                  />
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
                <RowPair label="Login" value="local password + optional OIDC" />
                <RowPair label="Session" value="database-backed" />
                <RowPair label="Agent key" value={agentSecretKey} />
                <RowPair
                  label="Email policy"
                  value={data.auth.orgEmailDomain ? `@${data.auth.orgEmailDomain}` : "unset"}
                />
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
              Recovery and local password
            </div>
            <div className="space-y-4 pt-4">
              <p className="text-sm text-muted-foreground">
                Change your local password here. Admins can also set temporary
                passwords for users from the management page.
              </p>
              <div className="rounded-none border border-border p-4">
                <div className="space-y-2">
                  <Label htmlFor="current-password">Current password</Label>
                  <Input
                    id="current-password"
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </div>
                <div className="mt-4 space-y-2">
                  <Label htmlFor="new-password">New password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </div>
                {passwordError ? (
                  <p className="mt-3 text-sm text-destructive">{passwordError}</p>
                ) : passwordSaved ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Password updated at {passwordSaved}
                  </p>
                ) : session?.mustChangePassword ? (
                  <p className="mt-3 text-xs text-amber-600">
                    Your account is marked to rotate its password on next login.
                  </p>
                ) : null}
                <div className="mt-4">
                  <Button
                    onClick={() => void handleChangePassword()}
                    disabled={
                      passwordSaving || !currentPassword.trim() || !newPassword.trim()
                    }
                  >
                    {passwordSaving ? "Updating..." : "Change password"}
                  </Button>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
  hint,
  type = "text",
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  hint: string
  type?: string
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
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
