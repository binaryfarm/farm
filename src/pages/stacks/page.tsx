import Editor from "@monaco-editor/react"
import { RiAddLine, RiRefreshLine } from "@remixicon/react"
import { useContext, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"

import { StackDataTable } from "@/components/stack-data-row"
import { SiloContext } from "@/layouts/app-layout"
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
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  createManagedStackRecord,
  deleteManagedStackRecord,
  deployManagedStackRecord,
  fetchManagedStackHistory,
  loadStacksPageData,
  rollbackManagedStackRecord,
  saveAndDeployManagedStackRecord,
  type StacksPageData,
  type StackHistoryRow,
  updateManagedStackRecord,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

type StackDraft = {
  name: string
  composeYaml: string
  desiredStatus: "running" | "stopped"
}

type BusyAction = "save" | "deploy" | "toggle" | "delete" | null

export function StacksPage() {
  const navigate = useNavigate()
  const { activeSilo } = useContext(SiloContext)
  const { activeSubsection, navigateSubsection } =
    useSectionRouteState("stacks")
  const resource = useSectionData(loadStacksPageData)
  const data = resource.data
  const [dialogOpen, setDialogOpen] = useState(false)
  const [stackQuery, setStackQuery] = useState("")
  const [stackStatusFilter, setStackStatusFilter] = useState<
    "all" | "running" | "stopped"
  >("all")
  const [stackHostFilter, setStackHostFilter] = useState<string>("all")
  const [name, setName] = useState("")
  const [composeYaml, setComposeYaml] = useState(
    "services:\n  app:\n    image: nginx:alpine"
  )
  const [desiredStatus, setDesiredStatus] = useState<"running" | "stopped">(
    "running"
  )
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [focusedStackId, setFocusedStackId] = useState<string | null>(null)
  const [selectedStackId, setSelectedStackId] = useState<string | null>(null)
  const [draft, setDraft] = useState<StackDraft | null>(null)
  const [busyAction, setBusyAction] = useState<BusyAction>(null)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const [history, setHistory] = useState<StackHistoryRow[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyNonce, setHistoryNonce] = useState(0)

  const selectedStack = useMemo(
    () => data?.stacks.find((stack) => stack.id === selectedStackId) ?? null,
    [data?.stacks, selectedStackId]
  )
  const visibleStacks = useMemo(() => {
    const query = stackQuery.trim().toLowerCase()

    return (data?.stacks ?? []).filter((stack) => {
      const matchesSilo = activeSilo ? stack.siloId === activeSilo : true
      const matchesQuery =
        !query ||
        [stack.name, stack.hostName, stack.composePreview, stack.runtimeStatus]
          .join(" ")
          .toLowerCase()
          .includes(query)

      const matchesStatus =
        stackStatusFilter === "all"
          ? true
          : stack.desiredStatus === stackStatusFilter

      const matchesHost =
        stackHostFilter === "all"
          ? true
          : stackHostFilter === "__unassigned__"
            ? !stack.hostId
            : stack.hostId === stackHostFilter

      return matchesSilo && matchesQuery && matchesStatus && matchesHost
    })
  }, [activeSilo, data?.stacks, stackHostFilter, stackQuery, stackStatusFilter])

  useEffect(() => {
    setDialogOpen(activeSubsection === "add")
  }, [activeSubsection])

  useEffect(() => {
    if (
      activeSubsection === "history" &&
      !selectedStackId &&
      data?.stacks.length
    ) {
      setSelectedStackId(data.stacks[0].id)
    }
  }, [activeSubsection, data?.stacks, selectedStackId])

  useEffect(() => {
    if (!selectedStack) {
      setDraft(null)
      return
    }

    setDraft({
      name: typeof selectedStack.name === "string" ? selectedStack.name : "",
      composeYaml:
        typeof selectedStack.composeYaml === "string"
          ? selectedStack.composeYaml
          : "",
      desiredStatus: selectedStack.desiredStatus,
    })
  }, [selectedStack])

  useEffect(() => {
    if (!selectedStack) {
      setHistory([])
      setHistoryError(null)
      return
    }

    const controller = new AbortController()
    setHistoryLoading(true)
    setHistoryError(null)

    fetchManagedStackHistory(selectedStack.id, controller.signal)
      .then((response) => {
        setHistory(response.history)
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return
        }

        setHistoryError(
          error instanceof Error
            ? error.message
            : "Unable to load stack history"
        )
      })
      .finally(() => {
        setHistoryLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [historyNonce, selectedStack?.id])

  async function handleCreate() {
    setSubmitting(true)
    setSubmitError(null)
    try {
      const created = await createManagedStackRecord({
        name,
        composeYaml,
        desiredStatus,
      })
      const stackId =
        created.stack &&
        typeof created.stack === "object" &&
        "id" in created.stack &&
        typeof created.stack.id === "string"
          ? created.stack.id
          : null

      if (stackId && desiredStatus === "running") {
        await deployManagedStackRecord(stackId)
      }

      setDialogOpen(false)
      navigateSubsection("/stacks", { replace: true })
      setName("")
      setComposeYaml("services:\n  app:\n    image: nginx:alpine")
      setDesiredStatus("running")
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to create stack"
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSave() {
    if (!selectedStack || !draft) return
    setBusyAction("save")
    try {
      await updateManagedStackRecord(selectedStack.id, {
        name: draft.name.trim(),
        composeYaml: draft.composeYaml.trim(),
        desiredStatus: draft.desiredStatus,
      })
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to update stack"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggle() {
    if (!selectedStack || !draft) return
    const nextStatus = draft.desiredStatus === "running" ? "stopped" : "running"
    setBusyAction("toggle")
    try {
      await updateManagedStackRecord(selectedStack.id, {
        name: draft.name.trim(),
        composeYaml: draft.composeYaml.trim(),
        desiredStatus: nextStatus,
      })
      setDraft((current) =>
        current ? { ...current, desiredStatus: nextStatus } : current
      )
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to change stack state"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDelete() {
    if (!deleteTargetId) return
    setBusyAction("delete")
    try {
      await deleteManagedStackRecord(deleteTargetId)
      if (selectedStack?.id === deleteTargetId) {
        setSelectedStackId(null)
      }
      setDeleteTargetId(null)
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to delete stack"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeploySelected() {
    if (!selectedStack) return
    setBusyAction("deploy")
    try {
      await deployManagedStackRecord(selectedStack.id)
      setHistoryNonce((value) => value + 1)
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to deploy stack"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeployStack(id: string) {
    setBusyAction("deploy")
    try {
      await deployManagedStackRecord(id)
      if (selectedStack?.id === id) {
        setHistoryNonce((value) => value + 1)
      }
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to deploy stack"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleSaveAndDeploy(id: string) {
    const stack = data?.stacks.find((entry) => entry.id === id)
    if (!stack) return

    setBusyAction("deploy")
    try {
      await saveAndDeployManagedStackRecord(id, {
        composeYaml:
          selectedStack?.id === id && draft
            ? draft.composeYaml
            : stack.composeYaml,
      })
      if (selectedStack?.id === id) {
        setHistoryNonce((value) => value + 1)
        setSelectedStackId(null)
      }
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to save and deploy stack"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleToggleStack(id: string) {
    const stack = data?.stacks.find((entry) => entry.id === id)
    if (!stack) return

    const nextStatus = stack.desiredStatus === "running" ? "stopped" : "running"
    setBusyAction("toggle")
    try {
      await updateManagedStackRecord(id, {
        name: stack.name,
        hostId: stack.hostId,
        composeYaml: stack.composeYaml,
        desiredStatus: nextStatus,
      })
      if (selectedStack?.id === id) {
        setDraft((current) =>
          current ? { ...current, desiredStatus: nextStatus } : current
        )
      }
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to change stack state"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleRollback(historyId?: number) {
    if (!selectedStack) return
    setBusyAction("toggle")
    try {
      await rollbackManagedStackRecord(selectedStack.id, historyId)
      setHistoryNonce((value) => value + 1)
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Unable to roll back stack"
      )
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <PageShell
      eyebrow="Stacks"
      title="Stacks"
      subsections={sectionById.stacks.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <StacksLoading /> : null}
      {!data && resource.error ? (
        <LoadError
          title="Could not load stacks"
          message={resource.error}
          onRetry={resource.reload}
        />
      ) : null}
      {data && activeSubsection !== "history" && activeSubsection !== "add" ? (
        <StacksContent
          data={data}
          visibleStacks={visibleStacks}
          focusedStackId={focusedStackId}
          stackQuery={stackQuery}
          stackStatusFilter={stackStatusFilter}
          stackHostFilter={stackHostFilter}
          onOpen={(id) => setFocusedStackId(id)}
          onOpenApp={(id) => navigate(`/apps?appId=${encodeURIComponent(id)}`)}
          onSaveAndDeploy={(id) => void handleSaveAndDeploy(id)}
          onEdit={(id) => setSelectedStackId(id)}
          onDeploy={(id) => void handleDeployStack(id)}
          onToggle={(id) => void handleToggleStack(id)}
          onDelete={(id) => setDeleteTargetId(id)}
          onQueryChange={setStackQuery}
          onStatusFilterChange={setStackStatusFilter}
          onHostFilterChange={setStackHostFilter}
          onCreateClick={() => navigateSubsection("/stacks/add")}
          activeSilo={activeSilo}
        />
      ) : null}
      {data && activeSubsection === "history" ? (
        <StackHistoryView
          data={data}
          history={history}
          historyError={historyError}
          historyLoading={historyLoading}
          selectedStackId={selectedStackId}
          selectedStackName={selectedStack?.name ?? null}
          busyAction={busyAction}
          onRefresh={() => setHistoryNonce((value) => value + 1)}
          onRollback={(historyId) => void handleRollback(historyId)}
          onSelectStack={setSelectedStackId}
        />
      ) : null}
      {data && activeSubsection === "add" ? (
        <div className="rounded-none border border-border bg-background p-6 text-sm text-muted-foreground">
          <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
            Create stack
          </div>
          <div className="pt-4">
            The create flow is open in the modal. Store the compose spec as
            desired state, then deploy it to the selected host.
          </div>
        </div>
      ) : null}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && activeSubsection === "add") {
            navigateSubsection("/stacks", { replace: true })
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create stack</DialogTitle>
            <DialogDescription>
              Store a compose group as desired state inside the plane.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="stack-name">Stack name</FieldLabel>
              <FieldContent>
                <Input
                  id="stack-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="edge-api"
                />
              </FieldContent>
            </Field>
            <Field>
              <FieldLabel>Desired state</FieldLabel>
              <FieldContent>
                <Select
                  value={desiredStatus}
                  onValueChange={(value) =>
                    setDesiredStatus(value as "running" | "stopped")
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="running">Running</SelectItem>
                    <SelectItem value="stopped">Stopped</SelectItem>
                  </SelectContent>
                </Select>
              </FieldContent>
            </Field>
            <Field>
              <FieldLabel htmlFor="stack-compose">Compose YAML</FieldLabel>
              <FieldContent>
                <div className="overflow-hidden rounded-none border border-border">
                  <Editor
                    height="240px"
                    language="yaml"
                    theme="vs-dark"
                    value={composeYaml}
                    onChange={(value) => setComposeYaml(value ?? "")}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 12,
                      lineNumbers: "off",
                      scrollBeyondLastLine: false,
                      wordWrap: "on",
                      tabSize: 2,
                    }}
                  />
                </div>
                <FieldDescription>
                  Model the full compose group here. On deploy, Binary Farm
                  picks the best-fit online host.
                </FieldDescription>
              </FieldContent>
            </Field>
            {submitError ? (
              <p className="text-sm text-destructive">{submitError}</p>
            ) : null}
          </FieldGroup>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreate()}
              disabled={submitting || !name.trim() || !composeYaml.trim()}
            >
              {submitting ? "Creating..." : "Create stack"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(selectedStack)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedStackId(null)
          }
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{selectedStack?.name ?? "Edit stack"}</DialogTitle>
            <DialogDescription>
              Edit the saved draft, review deployment history, and ship when the
              stack is ready.
            </DialogDescription>
          </DialogHeader>
          {selectedStack && draft ? (
            <div className="grid gap-6 py-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(22rem,0.85fr)]">
              <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary" className="rounded-none">
                  {selectedStack.draftStatus}
                </Badge>
                <Badge variant="outline" className="rounded-none capitalize">
                  {draft.desiredStatus}
                </Badge>
                <Badge variant="outline" className="rounded-none">
                  {selectedStack.hostName || "unassigned"}
                </Badge>
              </div>

              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="edit-stack-name">Name</FieldLabel>
                  <FieldContent>
                    <Input
                      id="edit-stack-name"
                      value={draft.name}
                      onChange={(event) =>
                        setDraft({ ...draft, name: event.target.value })
                      }
                    />
                  </FieldContent>
                </Field>
                <FieldGroup className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Placement</FieldLabel>
                    <FieldContent>
                      <div className="rounded-none border border-border px-3 py-2 text-sm text-muted-foreground">
                        {selectedStack.hostName || "best-fit on deploy"}
                      </div>
                    </FieldContent>
                  </Field>
                  <Field>
                    <FieldLabel>Desired state</FieldLabel>
                    <FieldContent>
                      <Select
                        value={draft.desiredStatus}
                        onValueChange={(value) =>
                          setDraft({
                            ...draft,
                            desiredStatus: value as "running" | "stopped",
                          })
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="running">Running</SelectItem>
                          <SelectItem value="stopped">Stopped</SelectItem>
                        </SelectContent>
                      </Select>
                    </FieldContent>
                  </Field>
                </FieldGroup>
                <Field>
                  <FieldLabel htmlFor="edit-stack-compose">
                    Compose YAML
                  </FieldLabel>
                  <FieldContent>
                    <div className="overflow-hidden rounded-none border border-border">
                      <Editor
                        height="448px"
                        language="yaml"
                        theme="vs-dark"
                        value={draft.composeYaml}
                        onChange={(value) =>
                          setDraft({ ...draft, composeYaml: value ?? "" })
                        }
                        options={{
                          minimap: { enabled: false },
                          fontSize: 12,
                          lineNumbers: "off",
                          scrollBeyondLastLine: false,
                          wordWrap: "on",
                          tabSize: 2,
                        }}
                      />
                    </div>
                    <FieldDescription>
                      Edit the saved draft directly. Use Save draft to stage it,
                      Save & Deploy to commit and ship it, or Rollback to abort
                      to a previous deployed state.
                    </FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>

              <DialogFooter className="gap-2 sm:justify-start">
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => setSelectedStackId(null)}
                >
                  Close
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleSave()}
                  disabled={
                    busyAction === "save" ||
                    !draft.name.trim() ||
                    !draft.composeYaml.trim()
                  }
                >
                  {busyAction === "save" ? "Saving..." : "Save draft"}
                </Button>
                <Button
                  className="rounded-none"
                  onClick={() => void handleSaveAndDeploy(selectedStack.id)}
                  disabled={busyAction === "deploy" || !draft.composeYaml.trim()}
                >
                  {busyAction === "deploy" ? "Deploying..." : "Save & Deploy"}
                </Button>
              </DialogFooter>
              </div>

              <div className="space-y-4">
              <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
                <RowPair
                  label="Services"
                  value={String(selectedStack.serviceCount)}
                />
                <RowPair
                  label="Secrets"
                  value={String(selectedStack.secretCount)}
                />
                <RowPair label="Runtime" value={selectedStack.runtimeStatus} />
                <RowPair
                  label="Last deployed by"
                  value={selectedStack.lastDeployedBy || "n/a"}
                />
                <RowPair
                  label="Last deployed"
                  value={selectedStack.lastDeployedText}
                />
                <RowPair
                  label="Last error"
                  value={selectedStack.lastDeployError || "none"}
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleDeploySelected()}
                  disabled={busyAction === "deploy"}
                >
                  {busyAction === "deploy" ? "Deploying..." : "Deploy"}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleToggle()}
                  disabled={busyAction === "toggle"}
                >
                  {busyAction === "toggle"
                    ? "Updating..."
                    : draft.desiredStatus === "running"
                      ? "Stop stack"
                      : "Start stack"}
                </Button>
                <Button
                  variant="destructive"
                  className="rounded-none"
                  onClick={() => {
                    if (selectedStack) setDeleteTargetId(selectedStack.id)
                  }}
                  disabled={busyAction === "delete"}
                >
                  Delete
                </Button>
              </div>

              <div className="space-y-2 rounded-none border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                      History
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Recent deploys and rollback points for this stack.
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setHistoryNonce((value) => value + 1)}
                    disabled={historyLoading}
                  >
                    <RiRefreshLine className="size-4" />
                    Refresh
                  </Button>
                </div>

                {historyError ? (
                  <p className="text-sm text-destructive">{historyError}</p>
                ) : historyLoading ? (
                  <p className="text-sm text-muted-foreground">
                    Loading history...
                  </p>
                ) : history.length ? (
                  <div className="space-y-2">
                    {history.map((entry, index) => (
                      <div
                        key={entry.id}
                        id={index === 0 ? "history" : undefined}
                        className="flex items-start justify-between gap-3 rounded-none border border-border bg-background p-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-foreground">
                            {entry.reason}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            #{entry.id} |{" "}
                            {new Date(entry.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-none"
                          onClick={() => void handleRollback(entry.id)}
                          disabled={busyAction === "toggle"}
                        >
                          Rollback
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No history recorded yet.
                  </p>
                )}
              </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(open) => !open && setDeleteTargetId(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete stack</DialogTitle>
            <DialogDescription>
              This removes the desired-state record. Rollback history is not yet
              persisted.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 text-sm text-muted-foreground">
            <div className="text-foreground">
              {data?.stacks.find((stack) => stack.id === deleteTargetId)
                ?.name ?? "Selected stack"}
            </div>
            <p>
              {data?.stacks.find((stack) => stack.id === deleteTargetId)
                ?.composePreview ?? "No stack selected."}
            </p>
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

function StacksContent({
  data,
  visibleStacks,
  focusedStackId,
  stackQuery,
  stackStatusFilter,
  stackHostFilter,
  onOpen,
  onOpenApp,
  onSaveAndDeploy,
  onEdit,
  onDeploy,
  onToggle,
  onDelete,
  onQueryChange,
  onStatusFilterChange,
  onHostFilterChange,
  onCreateClick,
  activeSilo,

}: {
  data: StacksPageData
  visibleStacks: StacksPageData["stacks"]
  focusedStackId: string | null
  stackQuery: string
  stackStatusFilter: "all" | "running" | "stopped"
  stackHostFilter: string
  onOpen: (id: string | null) => void
  onOpenApp: (id: string) => void
  onSaveAndDeploy: (id: string) => void
  onEdit: (id: string) => void
  onDeploy: (id: string) => void
  onToggle: (id: string) => void
  onDelete: (id: string) => void
  onQueryChange: (value: string) => void
  onStatusFilterChange: (value: "all" | "running" | "stopped") => void
  onHostFilterChange: (value: string) => void
  onCreateClick: () => void
  activeSilo: string | null

}) {
  const focusedStack =
    data.stacks.find((stack) => stack.id === focusedStackId) ?? null

  return (
    <div className="flex flex-col gap-4">
      <div
        id="registry"
        className="overflow-hidden rounded-none border border-border bg-background"
        onClick={() => onOpen(null)}
      >
        <div className="border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="text-lg font-semibold text-foreground">
              Stack registry
            </div>
            <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <div className="w-[14rem]">
                <Input
                  value={stackQuery}
                  onChange={(event) => onQueryChange(event.target.value)}
                  placeholder="Search stacks"
                />
              </div>
              <Select
                value={stackStatusFilter}
                onValueChange={(value) =>
                  onStatusFilterChange(value as "all" | "running" | "stopped")
                }
              >
                <SelectTrigger className="w-[10rem]">
                  <SelectValue placeholder="Desired" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All states</SelectItem>
                  <SelectItem value="running">Running</SelectItem>
                  <SelectItem value="stopped">Stopped</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={stackHostFilter}
                onValueChange={onHostFilterChange}
              >
                <SelectTrigger className="w-[11rem]">
                  <SelectValue placeholder="Host" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All hosts</SelectItem>
                  <SelectItem value="__unassigned__">Unassigned</SelectItem>
                  {(data.hostOptions ?? []).map((host) => (
                    <SelectItem key={host.id} value={host.id}>
                      {host.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <div className="p-0">
          <div className="flex items-center border-b border-border px-4 py-3">
            <div className="flex-1 text-xs text-muted-foreground">
              Showing {visibleStacks.length} of {data.stacks.length} stacks
              {focusedStack ? ` • focused on ${focusedStack.name}` : ""}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="rounded-none"
              onClick={(e) => { e.stopPropagation(); onCreateClick() }}
            >
              <RiAddLine className="size-4" />
              New stack
            </Button>
          </div>
          {activeSilo && visibleStacks.length === 0 ? (
            <div className="px-6 py-8 text-sm text-muted-foreground">
              No stacks in this silo.
            </div>
          ) : (
            <StackDataTable
              stacks={visibleStacks}
              focusedId={focusedStackId}
              callbacks={{
                onOpen,
                onOpenApp,
                onSaveAndDeploy,
                onEdit,
                onDeploy,
                onToggle,
                onDelete,
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function StackHistoryView({
  data,
  history,
  historyError,
  historyLoading,
  selectedStackId,
  selectedStackName,
  busyAction,
  onRefresh,
  onRollback,
  onSelectStack,
}: {
  data: StacksPageData
  history: StackHistoryRow[]
  historyError: string | null
  historyLoading: boolean
  selectedStackId: string | null
  selectedStackName: string | null
  busyAction: BusyAction
  onRefresh: () => void
  onRollback: (historyId?: number) => void
  onSelectStack: (id: string) => void
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
      <section className="rounded-none border border-border bg-background p-4">
        <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
          Stack history
        </div>
        <div className="space-y-4 pt-4">
          <div className="space-y-2">
            <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
              Stack
            </div>
            <Select
              value={selectedStackId ?? ""}
              onValueChange={(value) => onSelectStack(value)}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select stack" />
              </SelectTrigger>
              <SelectContent>
                {data.stacks.map((stack) => (
                  <SelectItem key={stack.id} value={stack.id}>
                    {stack.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-3 text-sm text-muted-foreground">
            <RowPair
              label="Focused stack"
              value={selectedStackName ?? "No stack selected"}
            />
            <RowPair label="Entries" value={String(history.length)} />
          </div>
          <Button
            variant="outline"
            className="rounded-none"
            onClick={onRefresh}
          >
            <RiRefreshLine className="size-4" />
            Refresh history
          </Button>
        </div>
      </section>

      <section
        id="history"
        className="rounded-none border border-border bg-background p-4"
      >
        <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
          Deploy timeline
        </div>
        <div className="space-y-3 pt-4">
          {historyError ? (
            <p className="text-sm text-destructive">{historyError}</p>
          ) : historyLoading ? (
            <p className="text-sm text-muted-foreground">Loading history...</p>
          ) : history.length ? (
            history.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 rounded-none border border-border bg-background p-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium text-foreground">
                    {entry.reason}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    #{entry.id} | {new Date(entry.createdAt).toLocaleString()}
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() => onRollback(entry.id)}
                  disabled={busyAction === "toggle"}
                >
                  Rollback
                </Button>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No history recorded yet for the selected stack.
            </p>
          )}
        </div>
      </section>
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

function StacksLoading() {
  return (
    <div className="rounded-none border border-border bg-background p-4">
      <div className="border-b border-border">
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="space-y-3 pt-4">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-9 w-full" />
        ))}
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
      <div className="border-b border-border pb-4">
        <div className="text-lg font-semibold text-foreground">{title}</div>
        <div className="text-sm text-muted-foreground">
          The compose management API is unavailable.
        </div>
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
