import { useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  createOperatorRecord,
  loadManagementPageData,
  setOperatorPassword,
  type ManagementPageData,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

export function ManagementPage() {
  const { activeSubsection } = useSectionRouteState("management")
  const resource = useSectionData(loadManagementPageData)
  const data = resource.data

  return (
    <PageShell
      eyebrow="Management"
      title="System management"
      subsections={sectionById.management.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <ManagementLoading /> : null}
      {!data && resource.error ? (
        <div className="rounded-none border border-border bg-background p-6">
          <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
            Could not load management data
          </div>
          <div className="pt-4 text-sm text-muted-foreground">
            {resource.error}
          </div>
        </div>
      ) : null}
      {data ? (
        <ManagementContent
          activeSubsection={activeSubsection}
          data={data}
          onReload={resource.reload}
        />
      ) : null}
    </PageShell>
  )
}

function ManagementContent({
  activeSubsection,
  data,
  onReload,
}: {
  activeSubsection?: string | null
  data: ManagementPageData
  onReload: () => void
}) {
  const showOperators = activeSubsection !== "activity"
  const showActivity = activeSubsection === "activity"
  const [username, setUsername] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<"admin" | "operator">("operator")
  const [formError, setFormError] = useState<string | null>(null)
  const [formSaving, setFormSaving] = useState(false)
  const [passwordsById, setPasswordsById] = useState<Record<string, string>>({})
  const [resetError, setResetError] = useState<string | null>(null)
  const [resetSavingId, setResetSavingId] = useState<string | null>(null)

  async function handleCreateOperator() {
    setFormSaving(true)
    setFormError(null)
    try {
      await createOperatorRecord({
        username: username.trim(),
        email: email.trim(),
        password,
        role,
      })
      setUsername("")
      setEmail("")
      setPassword("")
      setRole("operator")
      onReload()
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to create operator"
      )
    } finally {
      setFormSaving(false)
    }
  }

  async function handleSetPassword(operatorId: string) {
    const nextPassword = passwordsById[operatorId] ?? ""
    setResetSavingId(operatorId)
    setResetError(null)
    try {
      await setOperatorPassword(operatorId, {
        password: nextPassword,
        mustChangePassword: true,
      })
      setPasswordsById((current) => ({ ...current, [operatorId]: "" }))
      onReload()
    } catch (error) {
      setResetError(
        error instanceof Error ? error.message : "Unable to set password"
      )
    } finally {
      setResetSavingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {showOperators ? (
        <>
          <section className="rounded-none border border-border bg-background p-4">
            <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
              Create operator
            </div>
            <div className="grid gap-4 pt-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="operator-username">Username</Label>
                <Input
                  id="operator-username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="operator-email">Email</Label>
                <Input
                  id="operator-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="operator-password">Initial password</Label>
                <Input
                  id="operator-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="operator-role">Role</Label>
                <select
                  id="operator-role"
                  className="flex h-10 w-full rounded-none border border-input bg-background px-3 py-2 text-sm"
                  value={role}
                  onChange={(event) =>
                    setRole(event.target.value === "admin" ? "admin" : "operator")
                  }
                >
                  <option value="operator">Operator</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>
            {formError ? (
              <p className="pt-3 text-sm text-destructive">{formError}</p>
            ) : (
              <p className="pt-3 text-xs text-muted-foreground">
                New operators must match the org email domain configured in
                settings and will be prompted to change this password.
              </p>
            )}
            <div className="pt-4">
              <Button
                onClick={() => void handleCreateOperator()}
                disabled={
                  formSaving || !username.trim() || !email.trim() || !password.trim()
                }
              >
                {formSaving ? "Creating..." : "Create operator"}
              </Button>
            </div>
          </section>

          <div
            id="operators"
            className="overflow-hidden rounded-none border border-border bg-background"
          >
            <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
              Operators
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Auth</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-4 py-3 font-medium">Last login</th>
                    <th className="px-4 py-3 font-medium">Recovery</th>
                  </tr>
                </thead>
                <tbody>
                  {data.operators.length ? (
                    data.operators.map((op) => (
                      <tr key={op.id} className="border-b border-border align-top">
                        <td className="px-4 py-4">
                          <div className="font-medium">{op.username}</div>
                          <div className="text-xs text-muted-foreground">
                            {op.email ?? "No email"}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <Badge variant="outline" className="rounded-none">
                            {op.role}
                          </Badge>
                        </td>
                        <td className="px-4 py-4 text-muted-foreground">
                          {op.localAuthEnabled ? "Local password" : "OIDC only"}
                        </td>
                        <td className="px-4 py-4 text-muted-foreground">
                          {new Date(op.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-4 text-muted-foreground">
                          {op.lastLoginAt
                            ? new Date(op.lastLoginAt).toLocaleString()
                            : "Never"}
                        </td>
                        <td className="px-4 py-4">
                          <div className="space-y-2">
                            <Input
                              type="password"
                              placeholder="Set a temporary password"
                              value={passwordsById[op.id] ?? ""}
                              onChange={(event) =>
                                setPasswordsById((current) => ({
                                  ...current,
                                  [op.id]: event.target.value,
                                }))
                              }
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                onClick={() => void handleSetPassword(op.id)}
                                disabled={
                                  resetSavingId === op.id ||
                                  !(passwordsById[op.id] ?? "").trim()
                                }
                              >
                                {resetSavingId === op.id
                                  ? "Saving..."
                                  : "Set password"}
                              </Button>
                              {op.mustChangePassword ? (
                                <span className="text-xs text-muted-foreground">
                                  Must rotate on next login
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 text-center text-sm text-muted-foreground"
                      >
                        No operators found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {resetError ? (
              <div className="border-t border-border px-4 py-3 text-sm text-destructive">
                {resetError}
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {showActivity ? (
        <div
          id="activity"
          className="overflow-hidden rounded-none border border-border bg-background"
        >
          <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
            Activity log
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-3 font-medium">Event</th>
                  <th className="px-4 py-3 font-medium">Host</th>
                  <th className="px-4 py-3 font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {data.activity.length ? (
                  data.activity.map((event) => (
                    <tr key={event.id} className="border-b border-border">
                      <td className="px-4 py-4 font-mono text-xs">
                        {event.eventType}
                      </td>
                      <td className="px-4 py-4 text-muted-foreground">
                        {event.hostId ?? event.runnerId ?? "-"}
                      </td>
                      <td className="px-4 py-4 text-muted-foreground">
                        {new Date(event.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No activity recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ManagementLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-48 w-full rounded-none" />
      <Skeleton className="h-80 w-full rounded-none" />
    </div>
  )
}
