import { RiAddLine, RiRefreshLine } from "@remixicon/react"
import { useEffect, useMemo, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  createManagedAppRecord,
  deleteManagedAppRecord,
  deployManagedAppRecord,
  deployManagedStackRecord,
  loadAppsPageData,
  fetchManagedAppLogs,
  runHostCommand,
  type AppsPageData,
  type AppRow,
  createManagedStackRecord,
  updateManagedAppRecord,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

type BusyAction =
  | "toggle"
  | "deploy"
  | "logs"
  | "restart"
  | "kill"
  | "delete"
  | null
type CreateMode = "app" | "compose"
type EnvDraftRow = { key: string; value: string }
type SecretEnvDraftRow = { secretId: string; env: string }

function readCreatedId(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null
  }

  const id = (value as { id?: unknown }).id
  return typeof id === "string" && id.trim() ? id.trim() : null
}

export function AppsPage() {
  const { activeSubsection, navigateSubsection } = useSectionRouteState("apps")
  const resource = useSectionData(loadAppsPageData)
  const data = resource.data
  const [dialogOpen, setDialogOpen] = useState(false)
  const [createMode, setCreateMode] = useState<CreateMode>("app")
  const [name, setName] = useState("")
  const [image, setImage] = useState("")
  const [desiredStatus, setDesiredStatus] = useState<"running" | "stopped">(
    "running"
  )
  const [envRows, setEnvRows] = useState<EnvDraftRow[]>([])
  const [secretEnvRows, setSecretEnvRows] = useState<SecretEnvDraftRow[]>([])
  const [composeName, setComposeName] = useState("")
  const [composeDesiredStatus, setComposeDesiredStatus] = useState<
    "running" | "stopped"
  >("running")
  const [composeYaml, setComposeYaml] = useState(
    "services:\n  app:\n    image: nginx:alpine"
  )
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<BusyAction>(null)
  const [result, setResult] = useState<string | null>(null)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const [logSearch, setLogSearch] = useState("")
  const [logTail, setLogTail] = useState("200")
  const [logSince, setLogSince] = useState("")
  const [logLoading, setLogLoading] = useState(false)
  const [logError, setLogError] = useState<string | null>(null)
  const [logOutput, setLogOutput] = useState("")
  const [logNonce, setLogNonce] = useState(0)

  const selectedApp = useMemo(
    () => data?.apps.find((app) => app.id === selectedAppId) ?? null,
    [data?.apps, selectedAppId]
  )

  useEffect(() => {
    setDialogOpen(activeSubsection === "add")
  }, [activeSubsection])

  useEffect(() => {
    if (!selectedApp) {
      setResult(null)
      setLogOutput("")
      setLogError(null)
      setLogSearch("")
    }
  }, [selectedApp])

  useEffect(() => {
    if (!selectedApp) {
      return
    }

    const controller = new AbortController()
    setLogLoading(true)
    setLogError(null)

    const tail = Number.parseInt(logTail, 10)

    fetchManagedAppLogs(
      selectedApp.id,
      {
        tail: Number.isFinite(tail) ? tail : 200,
        since: logSince.trim() || undefined,
        timestamps: true,
      },
      controller.signal
    )
      .then((response) => {
        setLogOutput(response.logs || "")
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return
        }

        setLogError(
          error instanceof Error ? error.message : "Unable to load logs"
        )
      })
      .finally(() => {
        setLogLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [selectedApp?.id, logTail, logSince, logNonce])

  async function handleCreate() {
    setSubmitting(true)
    setSubmitError(null)
    try {
      let createdId: string | null = null
      let deployMessage: string | null = null

      if (createMode === "app") {
        const env = Object.fromEntries(
          envRows
            .map((row) => [row.key.trim(), row.value] as const)
            .filter(([key]) => key)
        )
        const secretEnv = secretEnvRows
          .map((row) => ({
            secretId: row.secretId.trim(),
            env: row.env.trim(),
          }))
          .filter((row) => row.secretId && row.env)

        const response = await createManagedAppRecord({
          name,
          image,
          env,
          secretEnv,
          desiredStatus,
        })
        createdId = readCreatedId(response.app)

        if (createdId && desiredStatus === "running") {
          try {
            await deployManagedAppRecord(createdId)
            deployMessage = `Created ${name.trim() || "app"} and queued best-fit deployment.`
          } catch (error) {
            deployMessage = `Created ${name.trim() || "app"}, but deploy failed: ${error instanceof Error ? error.message : "Unable to deploy app"}`
          }
        } else {
          deployMessage =
            desiredStatus === "stopped"
              ? `Created ${name.trim() || "app"} in stopped state.`
              : `Created ${name.trim() || "app"}.`
        }
      } else {
        const response = await createManagedStackRecord({
          name: composeName,
          desiredStatus: composeDesiredStatus,
          composeYaml,
        })
        createdId = readCreatedId(response.stack)

        if (createdId && composeDesiredStatus === "running") {
          try {
            await deployManagedStackRecord(createdId)
            deployMessage = `Created ${composeName.trim() || "stack"} and queued best-fit deployment.`
          } catch (error) {
            deployMessage = `Created ${composeName.trim() || "stack"}, but deploy failed: ${error instanceof Error ? error.message : "Unable to deploy stack"}`
          }
        } else {
          deployMessage =
            composeDesiredStatus === "stopped"
              ? `Created ${composeName.trim() || "stack"} in stopped state.`
              : `Created ${composeName.trim() || "stack"}.`
        }
      }

      setResult(deployMessage)
      setDialogOpen(false)
      navigateSubsection("/apps", { replace: true })
      setCreateMode("app")
      setName("")
      setImage("")
      setDesiredStatus("running")
      setEnvRows([])
      setSecretEnvRows([])
      setComposeName("")
      setComposeDesiredStatus("running")
      setComposeYaml("services:\n  app:\n    image: nginx:alpine")
      if (createMode === "app" && createdId) {
        setSelectedAppId(createdId)
      }
      resource.reload()
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : createMode === "app"
            ? "Unable to create app"
            : "Unable to create stack"
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleToggleApp(app: AppRow) {
    setBusyAction("toggle")
    setResult(null)
    try {
      await updateManagedAppRecord(app.id, {
        name: app.name,
        image: app.image,
        hostId: app.hostId,
        desiredStatus: app.desiredStatus === "running" ? "stopped" : "running",
      })
      resource.reload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to change app state"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeployApp(app: AppRow) {
    setBusyAction("deploy")
    setResult(null)
    try {
      await deployManagedAppRecord(app.id)
      resource.reload()
      if (selectedApp?.id === app.id) {
        setLogNonce((value) => value + 1)
      }
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Unable to deploy app")
    } finally {
      setBusyAction(null)
    }
  }

  async function handleAppCommand(
    kind: "logs" | "restart" | "kill",
    app: AppRow
  ) {
    if (!app.hostId || !app.runtimeContainerIds[0]) {
      setResult("No observed runtime container is available for this app.")
      return
    }

    const containerId = app.runtimeContainerIds[0]
    const command =
      kind === "logs"
        ? {
            kind: "containers.logs",
            id: containerId,
            tail: 200,
            timestamps: true,
          }
        : kind === "restart"
          ? { kind: "containers.restart", id: containerId, timeoutSeconds: 10 }
          : {
              kind: "containers.remove",
              id: containerId,
              force: true,
              volumes: false,
            }

    setBusyAction(kind)
    setResult(null)
    try {
      const response = await runHostCommand(app.hostId, command)
      setResult(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 4000)
      )
      resource.reload()
      if (kind === "logs" && selectedApp?.id === app.id) {
        setLogNonce((value) => value + 1)
      }
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to run command"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDeleteApp() {
    if (!deleteTargetId) return
    setBusyAction("delete")
    setResult(null)
    try {
      await deleteManagedAppRecord(deleteTargetId)
      if (selectedApp?.id === deleteTargetId) {
        setSelectedAppId(null)
      }
      setDeleteTargetId(null)
      resource.reload()
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Unable to delete app")
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <PageShell
      eyebrow="Apps"
      title="Apps"
      subsections={sectionById.apps.subsections}
      activeSubsection={activeSubsection}
    >
      <div className="flex items-center justify-end">
        <Button
          className="rounded-none"
          onClick={() => navigateSubsection("/apps/add")}
        >
          <RiAddLine className="size-4" />
          New app
        </Button>
      </div>

      {!data && resource.loading ? <AppsLoading /> : null}
      {!data && resource.error ? (
        <LoadError
          title="Could not load apps"
          message={resource.error}
          onRetry={resource.reload}
        />
      ) : null}
      {data && activeSubsection !== "add" ? (
        <AppsContent
          data={data}
          onReload={resource.reload}
          onOpen={(id) => setSelectedAppId(id)}
          onDeploy={(id) => {
            const app = data.apps.find((item) => item.id === id)
            if (app) {
              void handleDeployApp(app)
            }
          }}
          onToggle={(id) => {
            const app = data.apps.find((item) => item.id === id)
            if (app) {
              void handleToggleApp(app)
            }
          }}
          onDelete={(id) => setDeleteTargetId(id)}
        />
      ) : null}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && activeSubsection === "add") {
            navigateSubsection("/apps", { replace: true })
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Create app</DialogTitle>
            <DialogDescription>
              Register a desired workload in the management plane, or paste raw
              compose YAML to create a managed stack.
            </DialogDescription>
          </DialogHeader>

          <Tabs
            value={createMode}
            onValueChange={(value) => setCreateMode(value as CreateMode)}
          >
            <TabsList className="grid w-full grid-cols-2 rounded-none">
              <TabsTrigger value="app">App form</TabsTrigger>
              <TabsTrigger value="compose">Compose YAML</TabsTrigger>
            </TabsList>

            <TabsContent value="app" className="mt-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="app-name">App name</FieldLabel>
                  <FieldContent>
                    <Input
                      id="app-name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="edge/api"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="app-image">Container image</FieldLabel>
                  <FieldContent>
                    <Input
                      id="app-image"
                      value={image}
                      onChange={(event) => setImage(event.target.value)}
                      placeholder="ghcr.io/acme/edge-api:main"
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
                <Field className="gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <FieldLabel>Environment variables</FieldLabel>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-none"
                      onClick={() =>
                        setEnvRows((rows) => [...rows, { key: "", value: "" }])
                      }
                    >
                      Add variable
                    </Button>
                  </div>
                  <FieldContent className="gap-3">
                    {envRows.length > 0 ? (
                      envRows.map((row, index) => (
                        <div
                          key={`env-${index}`}
                          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                        >
                          <Input
                            value={row.key}
                            onChange={(event) =>
                              setEnvRows((rows) =>
                                rows.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, key: event.target.value }
                                    : item
                                )
                              )
                            }
                            placeholder="POSTGRES_PASSWORD"
                          />
                          <Input
                            value={row.value}
                            onChange={(event) =>
                              setEnvRows((rows) =>
                                rows.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, value: event.target.value }
                                    : item
                                )
                              )
                            }
                            placeholder="password"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            className="rounded-none"
                            onClick={() =>
                              setEnvRows((rows) =>
                                rows.filter((_, itemIndex) => itemIndex !== index)
                              )
                            }
                          >
                            Remove
                          </Button>
                        </div>
                      ))
                    ) : (
                      <FieldDescription>
                        Add key/value pairs for images that require runtime
                        configuration.
                      </FieldDescription>
                    )}
                  </FieldContent>
                </Field>
                <Field className="gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <FieldLabel>Secret bindings</FieldLabel>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-none"
                      onClick={() =>
                        setSecretEnvRows((rows) => [
                          ...rows,
                          { secretId: data?.secrets[0]?.id ?? "", env: "" },
                        ])
                      }
                      disabled={!data?.secrets.length}
                    >
                      Add secret
                    </Button>
                  </div>
                  <FieldContent className="gap-3">
                    {secretEnvRows.length > 0 ? (
                      secretEnvRows.map((row, index) => (
                        <div
                          key={`secret-${index}`}
                          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                        >
                          <Select
                            value={row.secretId}
                            onValueChange={(value) =>
                              setSecretEnvRows((rows) =>
                                rows.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, secretId: value }
                                    : item
                                )
                              )
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Select secret" />
                            </SelectTrigger>
                            <SelectContent>
                              {(data?.secrets ?? []).map((secret) => (
                                <SelectItem key={secret.id} value={secret.id}>
                                  {secret.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Input
                            value={row.env}
                            onChange={(event) =>
                              setSecretEnvRows((rows) =>
                                rows.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, env: event.target.value }
                                    : item
                                )
                              )
                            }
                            placeholder="POSTGRES_PASSWORD"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            className="rounded-none"
                            onClick={() =>
                              setSecretEnvRows((rows) =>
                                rows.filter((_, itemIndex) => itemIndex !== index)
                              )
                            }
                          >
                            Remove
                          </Button>
                        </div>
                      ))
                    ) : data?.secrets.length ? (
                      <FieldDescription>
                        Bind an existing secret to an environment variable
                        without typing the value here.
                      </FieldDescription>
                    ) : (
                      <FieldDescription>
                        No secrets exist yet. Add one on the Secrets page, then
                        bind it here.
                      </FieldDescription>
                    )}
                  </FieldContent>
                </Field>
                <Field>
                  <FieldContent>
                    <FieldDescription>
                      This creates a desired app record first. On deploy, Binary
                      Farm places it on the best-fit online host.
                    </FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>
            </TabsContent>

            <TabsContent value="compose" className="mt-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="compose-name">Stack name</FieldLabel>
                  <FieldContent>
                    <Input
                      id="compose-name"
                      value={composeName}
                      onChange={(event) => setComposeName(event.target.value)}
                      placeholder="edge-stack"
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel>Desired state</FieldLabel>
                  <FieldContent>
                    <Select
                      value={composeDesiredStatus}
                      onValueChange={(value) =>
                        setComposeDesiredStatus(
                          value as "running" | "stopped"
                        )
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
                  <FieldLabel htmlFor="compose-yaml">
                    Raw docker-compose.yml
                  </FieldLabel>
                  <FieldContent>
                    <Textarea
                      id="compose-yaml"
                      className="min-h-60 font-mono"
                      value={composeYaml}
                      onChange={(event) => setComposeYaml(event.target.value)}
                    />
                    <FieldDescription>
                      Compose mode creates a managed stack from the pasted YAML.
                      Deployment placement is chosen automatically.
                    </FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>
            </TabsContent>
          </Tabs>

          {submitError ? (
            <p className="text-sm text-destructive">{submitError}</p>
          ) : null}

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
              disabled={
                submitting ||
                (createMode === "app"
                  ? !name.trim() || !image.trim()
                  : !composeName.trim() || !composeYaml.trim())
              }
            >
              {submitting
                ? "Creating..."
                : createMode === "app"
                  ? "Create app"
                  : "Create stack"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet
        open={Boolean(selectedApp)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedAppId(null)
          }
        }}
      >
        <SheetContent className="w-full sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{selectedApp?.name ?? "App details"}</SheetTitle>
          </SheetHeader>
          {selectedApp ? (
            <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary" className="rounded-none">
                  {selectedApp.deploymentState}
                </Badge>
                <Badge variant="outline" className="rounded-none capitalize">
                  {selectedApp.desiredStatus}
                </Badge>
                <Badge variant="outline" className="rounded-none">
                  {selectedApp.hostName || "unassigned"}
                </Badge>
                {selectedApp.stackName !== "manual" ? (
                  <Badge variant="outline" className="rounded-none">
                    stack: {selectedApp.stackName}
                  </Badge>
                ) : null}
                {selectedApp.labels.DOMAIN || selectedApp.labels.domain ? (
                  <Badge variant="outline" className="rounded-none">
                    DOMAIN:{" "}
                    {selectedApp.labels.DOMAIN || selectedApp.labels.domain}
                  </Badge>
                ) : null}
                {parseAppImageTag(selectedApp.image) ? (
                  <Badge variant="outline" className="rounded-none">
                    tag: {parseAppImageTag(selectedApp.image)}
                  </Badge>
                ) : null}
                {parseAppImageSha(selectedApp.image) ? (
                  <Badge variant="outline" className="rounded-none">
                    sha: {parseAppImageSha(selectedApp.image)}
                  </Badge>
                ) : null}
              </div>

              <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
                <RowPair label="Image" value={selectedApp.image} />
                <RowPair label="Command" value={selectedApp.commandPreview} />
                <RowPair
                  label="Network"
                  value={selectedApp.network || "default"}
                />
                <RowPair
                  label="Restart"
                  value={selectedApp.restart || "default"}
                />
                <RowPair
                  label="Last deployed by"
                  value={selectedApp.lastDeployedBy || "n/a"}
                />
                <RowPair
                  label="Last deployed"
                  value={selectedApp.lastDeployedText}
                />
                <RowPair
                  label="Last error"
                  value={selectedApp.lastDeployError || "none"}
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                  Labels
                </div>
                <div className="flex flex-wrap gap-1">
                  {Object.keys(selectedApp.labels).length ? (
                    Object.entries(selectedApp.labels).map(([key, value]) => (
                      <Badge
                        key={key}
                        variant="outline"
                        className="rounded-none"
                      >
                        {key}={value}
                      </Badge>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No labels recorded.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                  Runtime
                </div>
                <div className="rounded-none border border-border bg-background p-4 text-sm text-muted-foreground">
                  {selectedApp.runtimeContainerNames.length ? (
                    <div className="space-y-1">
                      {selectedApp.runtimeContainerNames.map((name, index) => (
                        <div
                          key={`${name}:${index}`}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="text-foreground">{name}</span>
                          <span>{selectedApp.runtimeContainerIds[index]}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    "No observed runtime container yet."
                  )}
                </div>
              </div>

              {result ? (
                <pre className="max-h-48 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground">
                  <code>{result}</code>
                </pre>
              ) : null}

              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleDeployApp(selectedApp)}
                  disabled={busyAction === "deploy"}
                >
                  {busyAction === "deploy" ? "Deploying..." : "Deploy"}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleToggleApp(selectedApp)}
                  disabled={busyAction === "toggle"}
                >
                  {busyAction === "toggle"
                    ? "Updating..."
                    : selectedApp.desiredStatus === "running"
                      ? "Stop app"
                      : "Start app"}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleAppCommand("logs", selectedApp)}
                  disabled={
                    busyAction === "logs" ||
                    !selectedApp.runtimeContainerIds.length
                  }
                >
                  {busyAction === "logs" ? "Loading logs..." : "Logs"}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleAppCommand("restart", selectedApp)}
                  disabled={
                    busyAction === "restart" ||
                    !selectedApp.runtimeContainerIds.length
                  }
                >
                  {busyAction === "restart" ? "Restarting..." : "Restart"}
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => void handleAppCommand("kill", selectedApp)}
                  disabled={
                    busyAction === "kill" ||
                    !selectedApp.runtimeContainerIds.length
                  }
                >
                  {busyAction === "kill" ? "Stopping..." : "Kill"}
                </Button>
                <Button
                  variant="destructive"
                  className="rounded-none"
                  onClick={() => setDeleteTargetId(selectedApp.id)}
                >
                  Delete
                </Button>
                <Button
                  variant="outline"
                  className="rounded-none"
                  onClick={() => setSelectedAppId(null)}
                >
                  Close
                </Button>
              </div>

              <div className="space-y-3 rounded-none border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                      Logs
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Searchable runtime logs for the selected app.
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLogNonce((value) => value + 1)}
                    disabled={logLoading}
                  >
                    <RiRefreshLine className="size-4" />
                    Refresh
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="log-search">Search</Label>
                    <Input
                      id="log-search"
                      value={logSearch}
                      onChange={(event) => setLogSearch(event.target.value)}
                      placeholder="error, timeout, request id"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="log-tail">Tail</Label>
                    <Input
                      id="log-tail"
                      value={logTail}
                      onChange={(event) => setLogTail(event.target.value)}
                      placeholder="200"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="log-since">Since</Label>
                    <Input
                      id="log-since"
                      value={logSince}
                      onChange={(event) => setLogSince(event.target.value)}
                      placeholder="2026-03-26T18:00:00Z"
                    />
                  </div>
                </div>

                {logError ? (
                  <p className="text-sm text-destructive">{logError}</p>
                ) : null}

                <FilteredLogView
                  query={logSearch}
                  logs={logOutput}
                  loading={logLoading}
                />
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
            <DialogTitle>Delete app</DialogTitle>
            <DialogDescription>
              This removes the desired-state record. Any live container must be
              handled separately.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 text-sm text-muted-foreground">
            <div className="text-foreground">
              {data?.apps.find((app) => app.id === deleteTargetId)?.name ??
                "Selected app"}
            </div>
            <p>
              {data?.apps.find((app) => app.id === deleteTargetId)?.image ??
                "No app selected."}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTargetId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleDeleteApp()}
            >
              {busyAction === "delete" ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}

function AppsContent({
  data,
  onReload,
  onOpen,
  onDeploy,
  onToggle,
  onDelete,
}: {
  data: AppsPageData
  onReload: () => void
  onOpen: (id: string) => void
  onDeploy: (id: string) => void
  onToggle: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [query, setQuery] = useState("")
  const [hostFilter, setHostFilter] = useState("__all__")
  const [stateFilter, setStateFilter] = useState("__all__")
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const filteredApps = useMemo(() => {
    const needle = query.trim().toLowerCase()

    return data.apps.filter((app) => {
      const matchesQuery =
        !needle ||
        [
          app.name,
          app.image,
          app.hostName,
          app.stackName,
          app.runtimeStatus,
          app.ports,
          app.volumes,
          Object.keys(app.labels).join(" "),
          Object.values(app.labels).join(" "),
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle)

      const matchesHost = hostFilter === "__all__" || app.hostId === hostFilter

      const matchesState =
        stateFilter === "__all__" ||
        app.desiredStatus === stateFilter ||
        app.deploymentState === stateFilter

      return matchesQuery && matchesHost && matchesState
    })
  }, [data.apps, hostFilter, query, stateFilter])

  const allVisibleSelected =
    filteredApps.length > 0 &&
    filteredApps.every((app) => selectedIds.includes(app.id))
  const selectedApps = data.apps.filter((app) => selectedIds.includes(app.id))

  function toggleRow(id: string, checked: boolean) {
    setSelectedIds((current) =>
      checked
        ? Array.from(new Set([...current, id]))
        : current.filter((value) => value !== id)
    )
  }

  function toggleAll(checked: boolean) {
    setSelectedIds((current) =>
      checked
        ? Array.from(
            new Set([...current, ...filteredApps.map((app) => app.id)])
          )
        : current.filter((id) => !filteredApps.some((app) => app.id === id))
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-none border border-border bg-background p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search apps, images, domains, ports, storage"
              className="sm:max-w-sm"
            />
            <Select value={hostFilter} onValueChange={setHostFilter}>
              <SelectTrigger className="sm:max-w-52">
                <SelectValue placeholder="All hosts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All hosts</SelectItem>
                {data.hostOptions.map((host) => (
                  <SelectItem key={host.id} value={host.id}>
                    {host.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger className="sm:max-w-52">
                <SelectValue placeholder="All states" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All states</SelectItem>
                <SelectItem value="running">Desired: running</SelectItem>
                <SelectItem value="stopped">Desired: stopped</SelectItem>
                <SelectItem value="deployed">Deploy: deployed</SelectItem>
                <SelectItem value="failed">Deploy: failed</SelectItem>
                <SelectItem value="pending">Deploy: pending</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="rounded-none">
              {filteredApps.length} visible
            </Badge>
            <Badge variant="outline" className="rounded-none">
              {selectedApps.length} selected
            </Badge>
            <Button variant="outline" size="sm" onClick={onReload}>
              <RiRefreshLine className="size-4" />
              Refresh
            </Button>
          </div>
        </div>

        {selectedApps.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-border bg-background px-4 py-3 text-sm">
            <div className="text-muted-foreground">
              {selectedApps.length} app{selectedApps.length === 1 ? "" : "s"}{" "}
              selected
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-none"
                onClick={() => selectedApps.forEach((app) => onDeploy(app.id))}
              >
                Deploy selected
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-none"
                onClick={() => selectedApps.forEach((app) => onToggle(app.id))}
              >
                Toggle desired state
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-none"
                onClick={() => setSelectedIds([])}
              >
                Clear selection
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <div
        id="registry"
        className="overflow-hidden rounded-none border border-border bg-background"
      >
        <div className="border-b border-border px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="text-lg font-semibold text-foreground">
              Application registry
            </div>
          </div>
        </div>
        <div className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allVisibleSelected}
                    onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                    aria-label="Select all visible apps"
                  />
                </TableHead>
                <TableHead>App</TableHead>
                <TableHead>Host</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Runtime</TableHead>
                <TableHead>Ports</TableHead>
                <TableHead>Storage</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="w-48">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredApps.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    No apps match the current filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredApps.map((app) => (
                  <TableRow key={app.id}>
                    <TableCell className="align-top">
                      <Checkbox
                        checked={selectedIds.includes(app.id)}
                        onCheckedChange={(checked) =>
                          toggleRow(app.id, Boolean(checked))
                        }
                        aria-label={`Select ${app.name}`}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      <button
                        type="button"
                        onClick={() => onOpen(app.id)}
                        className="flex w-full flex-col gap-2 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{app.name}</span>
                          {app.name.includes("/") ? (
                            <Badge variant="outline" className="rounded-none">
                              {app.name.split("/")[0]}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {app.image}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Badge variant="secondary" className="rounded-none">
                            {app.stackName}
                          </Badge>
                          <Badge variant="outline" className="rounded-none">
                            {app.desiredStatus}
                          </Badge>
                          {app.network ? (
                            <Badge variant="outline" className="rounded-none">
                              {app.network}
                            </Badge>
                          ) : null}
                          <Badge variant="outline" className="rounded-none">
                            {app.hostName}
                          </Badge>
                          {parseAppImageTag(app.image) ? (
                            <Badge variant="outline" className="rounded-none">
                              tag: {parseAppImageTag(app.image)}
                            </Badge>
                          ) : null}
                          {parseAppImageSha(app.image) ? (
                            <Badge variant="outline" className="rounded-none">
                              sha: {parseAppImageSha(app.image)}
                            </Badge>
                          ) : null}
                          {app.labels.DOMAIN || app.labels.domain ? (
                            <Badge variant="outline" className="rounded-none">
                              DOMAIN: {app.labels.DOMAIN || app.labels.domain}
                            </Badge>
                          ) : null}
                          <Badge variant="outline" className="rounded-none">
                            {app.secrets} secret
                            {app.secrets === 1 ? "" : "s"}
                          </Badge>
                        </div>
                      </button>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="space-y-1">
                        <div>{app.hostName || "Unassigned"}</div>
                        <div className="text-xs text-muted-foreground">
                          {app.commandPreview}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="space-y-2">
                        <DeploymentBadge state={app.deploymentState} />
                        <Badge
                          variant="outline"
                          className="rounded-none capitalize"
                        >
                          desired {app.desiredStatus}
                        </Badge>
                        {app.lastDeployError ? (
                          <p className="max-w-xs text-xs text-destructive">
                            {app.lastDeployError}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Last deploy {app.lastDeployedText}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-sm text-muted-foreground">
                      {app.runtimeStatus}
                    </TableCell>
                    <TableCell className="align-top text-sm text-muted-foreground">
                      {app.ports}
                    </TableCell>
                    <TableCell className="align-top text-sm text-muted-foreground">
                      {app.volumes}
                    </TableCell>
                    <TableCell className="align-top text-sm text-muted-foreground">
                      {app.updatedText}
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onOpen(app.id)}
                        >
                          Open
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onDeploy(app.id)}
                        >
                          Deploy
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onToggle(app.id)}
                        >
                          {app.desiredStatus === "running" ? "Stop" : "Start"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onDelete(app.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

function DeploymentBadge({ state }: { state: string }) {
  if (state === "failed") {
    return <Badge variant="destructive">Failed</Badge>
  }

  if (state === "deployed") {
    return <Badge className="rounded-none">Deployed</Badge>
  }

  return <Badge variant="outline">Pending</Badge>
}

function RowPair({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[120px_1fr] sm:gap-3">
      <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
        {label}
      </div>
      <div className="text-sm break-all text-foreground">{value}</div>
    </div>
  )
}

function parseAppImageTag(image: string) {
  const [namePart] = image.split("@", 1)
  const lastColon = namePart.lastIndexOf(":")
  const lastSlash = namePart.lastIndexOf("/")
  if (lastColon > lastSlash) {
    return namePart.slice(lastColon + 1).trim() || null
  }

  return null
}

function parseAppImageSha(image: string) {
  const digest = image.split("@sha256:")[1]
  if (!digest) {
    return null
  }

  return digest.slice(0, 12)
}

function FilteredLogView({
  query,
  logs,
  loading,
}: {
  query: string
  logs: string
  loading: boolean
}) {
  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? logs
        .split("\n")
        .filter((line) => line.toLowerCase().includes(needle))
        .join("\n")
    : logs

  return (
    <pre className="max-h-72 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground">
      <code>
        {loading
          ? "Loading logs..."
          : filtered || "No logs match the current filter."}
      </code>
    </pre>
  )
}

function AppsLoading() {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-32 rounded-none" />
        ))}
      </div>
      <Skeleton className="h-[420px] rounded-none" />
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
    <div className="rounded-none border border-destructive/30 bg-background p-6">
      <div className="space-y-1">
        <div className="text-lg font-semibold text-foreground">{title}</div>
        <div className="text-sm text-muted-foreground">{message}</div>
      </div>
      <div className="pt-4">
        <Button variant="outline" onClick={onRetry}>
          <RiRefreshLine className="size-4" />
          Try again
        </Button>
      </div>
    </div>
  )
}
