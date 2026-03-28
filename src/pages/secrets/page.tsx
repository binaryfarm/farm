import { RiAddLine, RiDeleteBinLine, RiMoreLine, RiRefreshLine } from "@remixicon/react"
import { useEffect, useMemo, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  createSecretRecord,
  deleteSecretRecord,
  loadSecretsPageData,
  type SecretsPageData,
  updateSecretRecord,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

type SecretDraft = {
  name: string
  value: string
}

type BusyAction = "save" | "delete" | null

export function SecretsPage() {
  const { activeSubsection, navigateSubsection } =
    useSectionRouteState("secrets")
  const resource = useSectionData(loadSecretsPageData)
  const data = resource.data
  const [name, setName] = useState("")
  const [value, setValue] = useState("")
  const [createOpen, setCreateOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedSecretId, setSelectedSecretId] = useState<string | null>(null)
  const [draft, setDraft] = useState<SecretDraft | null>(null)
  const [busyAction, setBusyAction] = useState<BusyAction>(null)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)

  const selectedSecret = useMemo(
    () =>
      data?.secrets.find((secret) => secret.id === selectedSecretId) ?? null,
    [data?.secrets, selectedSecretId]
  )

  useEffect(() => {
    setCreateOpen(activeSubsection === "add")
  }, [activeSubsection])

  useEffect(() => {
    if (!selectedSecret) {
      setDraft(null)
      return
    }

    setDraft({
      name: selectedSecret.name,
      value: "",
    })
  }, [selectedSecret])

  async function handleCreateSecret() {
    setSaving(true)
    setError(null)

    try {
      await createSecretRecord({
        name: name.trim(),
        value,
      })
      setName("")
      setValue("")
      resource.reload()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create secret")
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleSave() {
    if (!selectedSecret || !draft) return
    setBusyAction("save")
    try {
      await updateSecretRecord(selectedSecret.id, {
        name: draft.name.trim(),
        value: draft.value.trim() || undefined,
      })
      resource.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update secret")
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDelete() {
    if (!deleteTargetId) return
    setBusyAction("delete")
    try {
      await deleteSecretRecord(deleteTargetId)
      if (selectedSecret?.id === deleteTargetId) {
        setSelectedSecretId(null)
      }
      setDeleteTargetId(null)
      resource.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete secret")
    } finally {
      setBusyAction(null)
    }
  }

  const showRegistry =
    activeSubsection !== "scopes" && activeSubsection !== "add"
  const showScopes = activeSubsection === "scopes"
  const showAddState = activeSubsection === "add"

  return (
    <PageShell
      eyebrow="Secrets"
      title="Secrets"
      subsections={sectionById.secrets.subsections}
      activeSubsection={activeSubsection}
    >
      <div className="flex items-center justify-end">
        <Button
          className="rounded-none"
          onClick={() => navigateSubsection("/secrets/add")}
        >
          <RiAddLine className="size-4" />
          New secret
        </Button>
      </div>

      {!data && resource.loading ? <SecretsLoading /> : null}
      {!data && resource.error ? (
        <LoadError
          title="Could not load secrets"
          message={resource.error}
          onRetry={resource.reload}
        />
      ) : null}
      {data ? (
        <SecretsContent
          data={data}
          showRegistry={showRegistry}
          showScopes={showScopes}
          showAddState={showAddState}
          onOpen={(id) => setSelectedSecretId(id)}
          onDelete={(id) => setDeleteTargetId(id)}
        />
      ) : null}

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!open && activeSubsection === "add") {
            navigateSubsection("/secrets", { replace: true })
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create secret</DialogTitle>
            <DialogDescription>
              Add a secret now, then bind it to an app or stack during deploy.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="secret-name">Secret name</FieldLabel>
              <FieldContent>
                <Input
                  id="secret-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="DATABASE_URL"
                />
              </FieldContent>
            </Field>
            <Field>
              <FieldLabel htmlFor="secret-value">Secret value</FieldLabel>
              <FieldContent>
                <Textarea
                  id="secret-value"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  placeholder="Connection string or token"
                  className="min-h-36"
                />
                <FieldDescription>
                  The plane stores the encrypted payload and only resolves it
                  for the agent at deploy time.
                </FieldDescription>
              </FieldContent>
            </Field>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (await handleCreateSecret()) {
                  setCreateOpen(false)
                }
              }}
              disabled={saving || !name.trim() || !value.trim()}
            >
              {saving ? "Creating..." : "Create secret"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet
        open={Boolean(selectedSecret)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedSecretId(null)
          }
        }}
      >
        <SheetContent className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{selectedSecret?.name ?? "Secret details"}</SheetTitle>
          </SheetHeader>
          {selectedSecret && draft ? (
            <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary" className="rounded-none capitalize">
                  {selectedSecret.scope}
                </Badge>
                <Badge variant="outline" className="rounded-none">
                  encrypted
                </Badge>
                {selectedSecret.targets.length > 0 ? (
                  <Badge variant="outline" className="rounded-none">
                    {selectedSecret.targets.length} target
                    {selectedSecret.targets.length === 1 ? "" : "s"}
                  </Badge>
                ) : null}
              </div>

              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="edit-secret-name">Name</FieldLabel>
                  <FieldContent>
                    <Input
                      id="edit-secret-name"
                      value={draft.name}
                      onChange={(event) =>
                        setDraft({ ...draft, name: event.target.value })
                      }
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="edit-secret-value">
                    Replace value
                  </FieldLabel>
                  <FieldContent>
                    <Textarea
                      id="edit-secret-value"
                      value={draft.value}
                      onChange={(event) =>
                        setDraft({ ...draft, value: event.target.value })
                      }
                      className="min-h-40"
                    />
                    <FieldDescription>
                      Leave blank to keep the current encrypted payload.
                    </FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>

              <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
                <RowPair label="Created" value={selectedSecret.createdText} />
                <RowPair label="Updated" value={selectedSecret.updatedText} />
                <RowPair label="Age" value={selectedSecret.ageText} />
                <RowPair label="Scope" value={selectedSecret.scope} />
              </div>

              <div className="rounded-none border border-border bg-background p-4">
                <div className="mb-3 text-sm font-medium text-foreground">
                  Bound targets
                </div>
                {selectedSecret.targets.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedSecret.targets.map((target) => (
                      <Badge
                        key={target}
                        variant="outline"
                        className="rounded-none"
                      >
                        {target}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    This secret is currently cluster-scoped and not attached to
                    a specific app or stack.
                  </p>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleSave()}
                  disabled={busyAction === "save" || !draft.name.trim()}
                >
                  {busyAction === "save" ? "Saving..." : "Save changes"}
                </Button>
                <Button
                  variant="destructive"
                  className="rounded-none"
                  onClick={() => setDeleteTargetId(selectedSecret.id)}
                  disabled={busyAction === "delete"}
                >
                  Delete
                </Button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(open) => !open && setDeleteTargetId(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete secret</DialogTitle>
            <DialogDescription>
              This removes the secret record and the encrypted payload from the
              control plane.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 text-sm text-muted-foreground">
            <div className="text-foreground">
              {data?.secrets.find((secret) => secret.id === deleteTargetId)
                ?.name ?? "Selected secret"}
            </div>
            <p>The payload cannot be recovered after deletion.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTargetId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()}>
              {busyAction === "delete" ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}

function SecretsContent({
  data,
  showRegistry,
  showScopes,
  showAddState,
  onOpen,
  onDelete,
}: {
  data: SecretsPageData
  showRegistry: boolean
  showScopes: boolean
  showAddState: boolean
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-4">
      {showRegistry ? (
        <div
          id="registry"
          className="overflow-hidden rounded-none border border-border bg-background"
        >
          <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
            Secret registry
          </div>
          <table className="w-full text-sm">
            <tbody>
              {data.secrets.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                    No secrets in the registry.
                  </td>
                </tr>
              ) : data.secrets.map((secret) => (
                <tr
                  key={secret.id}
                  className="group cursor-pointer border-b border-border transition-colors hover:bg-muted/30"
                  onClick={(e) => { e.stopPropagation(); onOpen(secret.id) }}
                >
                  <td className="w-1 p-0">
                    <div
                      className="h-full min-h-[2.75rem] w-1 transition-colors"
                      style={{ backgroundColor: secret.targets.length > 0 ? "oklch(0.73 0.14 205)" : "transparent" }}
                    />
                  </td>
                  <td className="py-2 pl-3 pr-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-foreground">{secret.name}</span>
                      <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs capitalize">
                        {secret.scope}
                      </Badge>
                      {secret.targets.slice(0, 2).map((target) => (
                        <Badge key={target} variant="secondary" className="rounded-none px-1.5 py-0 text-xs">
                          {target}
                        </Badge>
                      ))}
                      {secret.targets.length > 2 ? (
                        <Badge variant="outline" className="rounded-none px-1.5 py-0 text-xs">
                          +{secret.targets.length - 2}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">{secret.id}</div>
                  </td>
                  <td className="py-2 pr-4 text-[11px] text-muted-foreground">
                    <div>updated {secret.updatedText}</div>
                    <div className="text-muted-foreground/60">created {secret.createdText} · encrypted</div>
                  </td>
                  <td className="w-10 py-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 rounded-none text-muted-foreground hover:text-foreground"
                        >
                          <RiMoreLine className="size-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-36 rounded-none">
                        <DropdownMenuItem onClick={() => onOpen(secret.id)}>
                          Details
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => onDelete(secret.id)}
                        >
                          <RiDeleteBinLine className="size-3.5" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {showScopes ? (
        <div className="grid gap-4 xl:grid-cols-[0.8fr_1.2fr]">
          <section
            id="scopes"
            className="rounded-none border border-border bg-background p-4"
          >
            <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
              Scope rollup
            </div>
            <div className="space-y-3 pt-4 text-sm text-muted-foreground">
              <RowPair label="Cluster" value={String(data.summary.cluster)} />
              <RowPair label="App" value={String(data.summary.app)} />
              <RowPair label="Stack" value={String(data.summary.stack)} />
              <RowPair label="Mixed" value={String(data.summary.mixed)} />
              <RowPair
                label="Updated this week"
                value={String(data.summary.recentlyUpdated)}
              />
            </div>
          </section>

          <section className="rounded-none border border-border bg-background p-4">
            <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
              Injection model
            </div>
            <div className="space-y-3 pt-4 text-sm text-muted-foreground">
              <RowPair label="Visible in UI" value="name only" />
              <RowPair label="Stored at rest" value="encrypted" />
              <RowPair label="Resolved by" value="host agents" />
              <RowPair
                label="Synced"
                value={new Date(data.generatedAt).toLocaleTimeString()}
              />
            </div>
          </section>
        </div>
      ) : null}

      {showAddState ? (
        <div className="rounded-none border border-border bg-background p-6 text-sm text-muted-foreground">
          <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
            Create secret
          </div>
          <div className="pt-4">
            The add flow is open in the modal. Store the encrypted payload now,
            then bind it to an app or stack during deploy.
          </div>
        </div>
      ) : null}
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

function SecretsLoading() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="rounded-none border border-border bg-background p-4"
          >
            <div className="border-b border-border pb-4">
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="pt-4">
              <Skeleton className="h-8 w-16" />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-none border border-border bg-background p-4">
        <div className="border-b border-border pb-4">
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="space-y-3 pt-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-9 w-full" />
          ))}
        </div>
      </div>
    </div>
  )
}

function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry: () => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-6">
      <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
        {title}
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
