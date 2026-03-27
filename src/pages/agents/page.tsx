import {
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiPlayLine,
  RiRefreshLine,
  RiRestartLine,
  RiStopLine,
} from "@remixicon/react"
import { useMemo, useState } from "react"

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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  deployManagedAppRecord,
  loadAgentsPageData,
  runHostCommand,
  updateManagedAppRecord,
  type AgentsPageData,
  type LlamaAgentRow,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

type AgentAction = "start" | "stop" | "restart" | "destroy" | null

export function AgentsPage() {
  const { activeSubsection } = useSectionRouteState("agents")
  const resource = useSectionData(loadAgentsPageData)
  const data = resource.data

  return (
    <PageShell
      eyebrow="Agents"
      title="Agents"
      subsections={sectionById.agents.subsections}
      activeSubsection={activeSubsection}
    >
      {!data && resource.loading ? <AgentsLoading /> : null}
      {!data && resource.error ? (
        <AgentsError message={resource.error} onRetry={resource.reload} />
      ) : null}
      {data ? (
        <AgentsContent
          activeSubsection={activeSubsection}
          data={data}
          onReload={resource.reload}
        />
      ) : null}
    </PageShell>
  )
}

function AgentsContent({
  activeSubsection,
  data,
  onReload,
}: {
  activeSubsection?: string | null
  data: AgentsPageData
  onReload: () => void
}) {
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<
    "__all__" | "running" | "stopped"
  >("__all__")
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [busyAction, setBusyAction] = useState<AgentAction>(null)
  const [result, setResult] = useState<string | null>(null)
  const [destroyTargetIds, setDestroyTargetIds] = useState<string[]>([])
  const [bulkModel, setBulkModel] = useState("")
  const [pendingModels, setPendingModels] = useState<Record<string, string>>({})

  const modelOptions = useMemo(() => {
    const options = new Map<
      string,
      { value: string; provider: string | null; hostName: string | null }
    >()

    for (const model of [
      ...data.models.models,
      ...data.models.inferredModels,
    ]) {
      const value = model.name.trim()
      if (!value || options.has(value)) {
        continue
      }

      options.set(value, {
        value,
        provider: model.provider,
        hostName: model.host?.name ?? null,
      })
    }

    return [...options.values()].sort((a, b) => a.value.localeCompare(b.value))
  }, [data.models.inferredModels, data.models.models])

  const filteredAgents = useMemo(() => {
    const needle = query.trim().toLowerCase()

    return data.agents.filter((agent) => {
      const matchesQuery =
        !needle ||
        [
          agent.name,
          agent.hostName,
          agent.hostId,
          agent.image,
          agent.modelHint,
          agent.endpoint,
          agent.status,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(needle)

      const state =
        agent.status.toLowerCase() === "running" ? "running" : "stopped"
      const matchesStatus = statusFilter === "__all__" || state === statusFilter

      return matchesQuery && matchesStatus
    })
  }, [data.agents, query, statusFilter])

  const allVisibleSelected =
    filteredAgents.length > 0 &&
    filteredAgents.every((agent) => selectedIds.includes(agent.id))
  const selectedAgents = data.agents.filter((agent) =>
    selectedIds.includes(agent.id)
  )
  const selectedManagedAgents = selectedAgents.filter(
    (agent) => agent.managedAppId
  )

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
            new Set([...current, ...filteredAgents.map((agent) => agent.id)])
          )
        : current.filter(
            (id) => !filteredAgents.some((agent) => agent.id === id)
          )
    )
  }

  async function performAgentAction(
    action: Exclude<AgentAction, "destroy" | null>,
    agents: LlamaAgentRow[]
  ) {
    if (agents.length === 0) {
      return
    }

    setBusyAction(action)
    setResult(null)

    const commandFor = (agent: LlamaAgentRow) => {
      switch (action) {
        case "start":
          return { kind: "containers.start", id: agent.id }
        case "stop":
          return { kind: "containers.stop", id: agent.id, timeoutSeconds: 10 }
        case "restart":
          return {
            kind: "containers.restart",
            id: agent.id,
            timeoutSeconds: 10,
          }
      }
    }

    try {
      const outcomes = await Promise.allSettled(
        agents.map(async (agent) => {
          await runHostCommand(agent.hostId, commandFor(agent))
          return agent.name
        })
      )

      const succeeded = outcomes.filter(
        (outcome): outcome is PromiseFulfilledResult<string> =>
          outcome.status === "fulfilled"
      )
      const failed = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult =>
          outcome.status === "rejected"
      )

      if (failed.length === 0) {
        setResult(
          `${labelForAction(action)} queued for ${succeeded.length} agent${succeeded.length === 1 ? "" : "s"}.`
        )
      } else {
        setResult(
          `${labelForAction(action)} queued for ${succeeded.length} agent${succeeded.length === 1 ? "" : "s"}; ${failed.length} failed. ${failed[0]?.reason instanceof Error ? failed[0].reason.message : "Check host connectivity and runtime state."}`
        )
      }

      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : `Unable to ${action} agent`
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDestroyAgents(agents: LlamaAgentRow[]) {
    if (agents.length === 0) {
      return
    }

    setBusyAction("destroy")
    setResult(null)

    try {
      const outcomes = await Promise.allSettled(
        agents.map(async (agent) => {
          await runHostCommand(agent.hostId, {
            kind: "containers.remove",
            id: agent.id,
            force: true,
            volumes: false,
          })
          return agent.name
        })
      )

      const succeeded = outcomes.filter(
        (outcome): outcome is PromiseFulfilledResult<string> =>
          outcome.status === "fulfilled"
      )
      const failed = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult =>
          outcome.status === "rejected"
      )

      if (failed.length === 0) {
        setResult(
          `Destroyed ${succeeded.length} agent${succeeded.length === 1 ? "" : "s"}.`
        )
      } else {
        setResult(
          `Destroyed ${succeeded.length} agent${succeeded.length === 1 ? "" : "s"}; ${failed.length} failed. ${failed[0]?.reason instanceof Error ? failed[0].reason.message : "Check host connectivity and runtime state."}`
        )
      }

      setSelectedIds((current) =>
        current.filter((id) => !agents.some((agent) => agent.id === id))
      )
      setDestroyTargetIds([])
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to destroy agents"
      )
    } finally {
      setBusyAction(null)
    }
  }

  async function applyModelSelection(model: string, agents: LlamaAgentRow[]) {
    const desiredModel = model.trim()
    if (!desiredModel) {
      setResult("Choose a model before applying it.")
      return
    }

    const targetAgents = agents.filter((agent) => agent.managedAppId)
    if (targetAgents.length === 0) {
      setResult("Model selection currently works on managed llama apps only.")
      return
    }

    setBusyAction("restart")
    setResult(null)

    try {
      const outcomes = await Promise.allSettled(
        targetAgents.map(async (agent) => {
          const app = data.managedApps.find(
            (entry) => entry.id === agent.managedAppId
          )
          if (!app) {
            throw new Error(`Managed app not found for ${agent.name}`)
          }

          await updateManagedAppRecord(app.id, {
            name: app.name,
            hostId: app.hostId,
            image: app.image,
            command: applyModelToCommand(app.command, desiredModel),
            env: {
              ...app.env,
              MODEL: desiredModel,
            },
            secretEnv: app.secretEnv,
            ports: app.ports,
            volumes: app.volumes,
            labels: {
              ...app.labels,
              MODEL: desiredModel,
              "binary-farm.agent.model": desiredModel,
              "binary-farm.agent.runtime": "llama.cpp",
            },
            stackId: app.stackId,
            network: app.network,
            restart: app.restart,
            desiredStatus: app.desiredStatus,
          })
          await deployManagedAppRecord(app.id)
          return agent.name
        })
      )

      const succeeded = outcomes.filter(
        (outcome): outcome is PromiseFulfilledResult<string> =>
          outcome.status === "fulfilled"
      )
      const failed = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult =>
          outcome.status === "rejected"
      )

      if (succeeded.length > 0) {
        setPendingModels((current) => {
          const next = { ...current }
          for (const agent of targetAgents) {
            delete next[agent.id]
          }
          return next
        })
      }

      if (failed.length === 0) {
        setResult(
          `Applied ${desiredModel} to ${succeeded.length} managed agent${succeeded.length === 1 ? "" : "s"} and queued redeploy.`
        )
      } else {
        setResult(
          `Applied ${desiredModel} to ${succeeded.length} managed agent${succeeded.length === 1 ? "" : "s"}; ${failed.length} failed. ${failed[0]?.reason instanceof Error ? failed[0].reason.message : "Check managed app wiring and host availability."}`
        )
      }

      setBulkModel("")
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error
          ? error.message
          : "Unable to apply model selection"
      )
    } finally {
      setBusyAction(null)
    }
  }

  const destroyTargets = data.agents.filter((agent) =>
    destroyTargetIds.includes(agent.id)
  )
  const showList = activeSubsection !== "models"
  const showModels = activeSubsection === "models"

  return (
    <div className="flex flex-col gap-4">
      {showList ? (
        <div className="flex flex-col gap-3 rounded-none border border-border bg-background p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search agents, images, hosts, endpoints, models"
                className="sm:max-w-sm"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={statusFilter === "__all__" ? "default" : "outline"}
                  size="sm"
                  className="rounded-none"
                  onClick={() => setStatusFilter("__all__")}
                >
                  All
                </Button>
                <Button
                  variant={statusFilter === "running" ? "default" : "outline"}
                  size="sm"
                  className="rounded-none"
                  onClick={() => setStatusFilter("running")}
                >
                  Running
                </Button>
                <Button
                  variant={statusFilter === "stopped" ? "default" : "outline"}
                  size="sm"
                  className="rounded-none"
                  onClick={() => setStatusFilter("stopped")}
                >
                  Stopped
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="rounded-none">
                {filteredAgents.length} visible
              </Badge>
              <Badge variant="outline" className="rounded-none">
                {selectedAgents.length} selected
              </Badge>
              <Button
                variant="outline"
                size="sm"
                className="rounded-none"
                onClick={onReload}
              >
                <RiRefreshLine className="size-4" />
                Refresh
              </Button>
            </div>
          </div>

          {selectedAgents.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-border bg-background px-4 py-3 text-sm">
              <div className="text-muted-foreground">
                {selectedAgents.length} agent
                {selectedAgents.length === 1 ? "" : "s"} selected
              </div>
              <div className="flex flex-wrap gap-2">
                <Select
                  value={bulkModel || undefined}
                  onValueChange={setBulkModel}
                >
                  <SelectTrigger className="w-[260px] rounded-none">
                    <SelectValue placeholder="Select model for managed agents" />
                  </SelectTrigger>
                  <SelectContent>
                    {modelOptions.map((model) => (
                      <SelectItem key={model.value} value={model.value}>
                        {model.value}
                        {model.provider ? ` (${model.provider})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() =>
                    void applyModelSelection(bulkModel, selectedManagedAgents)
                  }
                  disabled={
                    busyAction !== null ||
                    !bulkModel ||
                    selectedManagedAgents.length === 0
                  }
                >
                  Apply model
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() =>
                    void performAgentAction("start", selectedAgents)
                  }
                  disabled={busyAction !== null}
                >
                  Start selected
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() =>
                    void performAgentAction("restart", selectedAgents)
                  }
                  disabled={busyAction !== null}
                >
                  Restart selected
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() =>
                    void performAgentAction("stop", selectedAgents)
                  }
                  disabled={busyAction !== null}
                >
                  Stop selected
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  className="rounded-none"
                  onClick={() =>
                    setDestroyTargetIds(selectedAgents.map((agent) => agent.id))
                  }
                  disabled={busyAction !== null}
                >
                  Destroy selected
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-none"
                  onClick={() => setSelectedIds([])}
                  disabled={busyAction !== null}
                >
                  Clear selection
                </Button>
              </div>
            </div>
          ) : null}

          {result ? (
            <div className="rounded-none border border-border bg-background px-4 py-3 text-sm">
              {result}
            </div>
          ) : null}
        </div>
      ) : null}

      {showList ? (
        <div
          id="list"
          className="overflow-hidden rounded-none border border-border bg-background"
        >
          <div className="border-b border-border px-6 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="text-lg font-semibold text-foreground">
                Agents
              </div>
              <Button
                variant="outline"
                size="sm"
                className="rounded-none"
                onClick={onReload}
              >
                <RiRefreshLine className="size-4" />
                Refresh
              </Button>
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
                      aria-label="Select all visible agents"
                    />
                  </TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Host</TableHead>
                  <TableHead>Image</TableHead>
                  <TableHead>Endpoint</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="min-w-72">Model</TableHead>
                  <TableHead className="w-56">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAgents.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      No llama.cpp containers found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredAgents.map((agent) => (
                    <TableRow key={agent.id}>
                      <TableCell className="align-top">
                        <Checkbox
                          checked={selectedIds.includes(agent.id)}
                          onCheckedChange={(checked) =>
                            toggleRow(agent.id, Boolean(checked))
                          }
                          aria-label={`Select ${agent.name}`}
                        />
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-col gap-1">
                          <span className="font-medium">{agent.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {agent.modelHint}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-col gap-1">
                          <span>{agent.hostName}</span>
                          <span className="text-xs text-muted-foreground">
                            {agent.hostId}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="align-top font-mono text-xs">
                        {agent.image}
                      </TableCell>
                      <TableCell className="align-top">
                        <EndpointCell endpoint={agent.endpoint} />
                      </TableCell>
                      <TableCell className="align-top">
                        <AgentStatusBadge status={agent.status} />
                      </TableCell>
                      <TableCell className="align-top">
                        {agent.managedAppId ? (
                          <div className="flex flex-col gap-2">
                            <Select
                              value={
                                pendingModels[agent.id] ||
                                agent.selectedModel ||
                                undefined
                              }
                              onValueChange={(value) =>
                                setPendingModels((current) => ({
                                  ...current,
                                  [agent.id]: value,
                                }))
                              }
                            >
                              <SelectTrigger className="w-full rounded-none">
                                <SelectValue placeholder="Select model" />
                              </SelectTrigger>
                              <SelectContent>
                                {modelOptions.map((model) => (
                                  <SelectItem
                                    key={model.value}
                                    value={model.value}
                                  >
                                    {model.value}
                                    {model.provider
                                      ? ` (${model.provider})`
                                      : ""}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span>
                                Managed by{" "}
                                {agent.managedAppName || agent.managedAppId}
                              </span>
                              <Button
                                variant="outline"
                                size="sm"
                                className="rounded-none"
                                onClick={() =>
                                  void applyModelSelection(
                                    pendingModels[agent.id] ||
                                      agent.selectedModel ||
                                      "",
                                    [agent]
                                  )
                                }
                                disabled={
                                  busyAction !== null ||
                                  !(
                                    pendingModels[agent.id] ||
                                    agent.selectedModel
                                  )
                                }
                              >
                                Apply
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                            <span>Unmanaged runtime container</span>
                            <span>
                              Adopt into a managed app to control model
                              selection.
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-none"
                            onClick={() =>
                              void performAgentAction("start", [agent])
                            }
                            disabled={
                              busyAction !== null || agent.status === "running"
                            }
                          >
                            <RiPlayLine className="size-3.5" />
                            Start
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-none"
                            onClick={() =>
                              void performAgentAction("restart", [agent])
                            }
                            disabled={busyAction !== null}
                          >
                            <RiRestartLine className="size-3.5" />
                            Restart
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-none"
                            onClick={() =>
                              void performAgentAction("stop", [agent])
                            }
                            disabled={
                              busyAction !== null || agent.status !== "running"
                            }
                          >
                            <RiStopLine className="size-3.5" />
                            Stop
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            className="rounded-none"
                            onClick={() => setDestroyTargetIds([agent.id])}
                            disabled={busyAction !== null}
                          >
                            <RiDeleteBinLine className="size-3.5" />
                            Destroy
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
      ) : null}

      {showModels ? (
        <div
          id="models"
          className="overflow-hidden rounded-none border border-border bg-background"
        >
          <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
            Models
          </div>
          <div className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Endpoint</TableHead>
                  <TableHead>Host</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.models.models.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      No models.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.models.models.map((model) => (
                    <TableRow key={model.id}>
                      <TableCell className="align-top font-medium">
                        {model.name}
                      </TableCell>
                      <TableCell className="align-top">
                        {model.provider || "n/a"}
                      </TableCell>
                      <TableCell className="align-top">
                        <EndpointCell endpoint={model.endpoint} />
                      </TableCell>
                      <TableCell className="align-top">
                        {model.host?.name || model.hostId || "unassigned"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}

      <Dialog
        open={destroyTargetIds.length > 0}
        onOpenChange={(open) => !open && setDestroyTargetIds([])}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Destroy {destroyTargets.length === 1 ? "agent" : "agents"}
            </DialogTitle>
            <DialogDescription>
              This removes the selected llama container
              {destroyTargets.length === 1 ? "" : "s"} from the runtime.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm text-muted-foreground">
            {destroyTargets.map((agent) => (
              <div
                key={agent.id}
                className="rounded-none border border-border px-3 py-2"
              >
                <div className="text-foreground">{agent.name}</div>
                <div>{agent.image}</div>
                <div>
                  {agent.hostName} - {agent.status}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-none"
              onClick={() => setDestroyTargetIds([])}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="rounded-none"
              onClick={() => void handleDestroyAgents(destroyTargets)}
              disabled={busyAction === "destroy"}
            >
              {busyAction === "destroy" ? "Destroying..." : "Destroy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function labelForAction(action: Exclude<AgentAction, "destroy" | null>) {
  switch (action) {
    case "start":
      return "Start"
    case "stop":
      return "Stop"
    case "restart":
      return "Restart"
  }
}

function isFilesystemModelReference(value: string) {
  const candidate = value.trim().toLowerCase()
  return (
    candidate.endsWith(".gguf") ||
    candidate.startsWith("/") ||
    candidate.startsWith("./") ||
    candidate.startsWith("../") ||
    candidate.includes("\\")
  )
}

function applyModelToCommand(command: string[], model: string) {
  const next: string[] = []

  for (let index = 0; index < command.length; index += 1) {
    const entry = command[index]?.trim() || ""
    if (
      entry === "-dr" ||
      entry === "--docker-repo" ||
      entry === "-m" ||
      entry === "--model"
    ) {
      index += 1
      continue
    }

    next.push(command[index])
  }

  const flag = isFilesystemModelReference(model) ? "-m" : "-dr"
  return [...next, flag, model]
}

function AgentStatusBadge({ status }: { status: LlamaAgentRow["status"] }) {
  if (status === "running") {
    return <Badge className="rounded-none">running</Badge>
  }

  return (
    <Badge variant="outline" className="rounded-none">
      {status}
    </Badge>
  )
}

function EndpointCell({ endpoint }: { endpoint: string | null }) {
  const [copied, setCopied] = useState(false)

  if (!endpoint) {
    return <span className="text-sm text-muted-foreground">n/a</span>
  }

  const resolvedEndpoint = endpoint

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(resolvedEndpoint)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={resolvedEndpoint}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-sm hover:underline"
      >
        <code className="rounded-none bg-muted px-2 py-1 text-xs">
          {resolvedEndpoint}
        </code>
        <RiExternalLinkLine className="size-3.5" />
      </a>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="rounded-none"
        onClick={() => void handleCopy()}
      >
        <RiFileCopyLine className="size-3.5" />
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  )
}

function AgentsLoading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-none border border-border bg-background p-4">
        <div className="border-b border-border">
          <Skeleton className="h-6 w-24" />
        </div>
        <div className="space-y-3 py-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-none" />
          ))}
        </div>
      </div>
      <div className="rounded-none border border-border bg-background p-4">
        <div className="border-b border-border">
          <Skeleton className="h-6 w-24" />
        </div>
        <div className="space-y-3 py-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full rounded-none" />
          ))}
        </div>
      </div>
    </div>
  )
}

function AgentsError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-6">
      <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
        Could not load agents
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
