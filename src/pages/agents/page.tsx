import {
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiFileTextLine,
  RiPlayLine,
  RiRefreshLine,
  RiRestartLine,
  RiStopLine,
} from "@remixicon/react"
import { Fragment, useMemo, useState } from "react"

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
import { Switch } from "@/components/ui/switch"
import {
  createStoredModelRecord,
  deleteManagedAppRecord,
  deleteStoredModelRecord,
  deployManagedAppRecord,
  loadAgentsPageData,
  launchManagedAgentRecord,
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
  const { activeSubsection, navigateSubsection } = useSectionRouteState("agents")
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
          onOpenLogs={(id) =>
            navigateSubsection(`/apps/logs/${encodeURIComponent(id)}`)
          }
        />
      ) : null}
    </PageShell>
  )
}

function AgentsContent({
  activeSubsection,
  data,
  onReload,
  onOpenLogs,
}: {
  activeSubsection?: string | null
  data: AgentsPageData
  onReload: () => void
  onOpenLogs: (id: string) => void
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
  const [newModelName, setNewModelName] = useState("")
  const [newModelString, setNewModelString] = useState("")
  const [newModelQuant, setNewModelQuant] = useState("")
  const [creatingModel, setCreatingModel] = useState(false)
  const [newAgentName, setNewAgentName] = useState("")
  const [newAgentEngine, setNewAgentEngine] = useState<"llama.cpp" | "vllm">(
    "llama.cpp"
  )
  const [newAgentModelId, setNewAgentModelId] = useState("")
  const [newAgentPort, setNewAgentPort] = useState("8000")
  const [useCacheMount, setUseCacheMount] = useState(false)
  const [cacheMountSource, setCacheMountSource] = useState("")
  const [cacheMountTarget, setCacheMountTarget] = useState("/root/.cache/huggingface")
  const [creatingAgent, setCreatingAgent] = useState(false)
  const [expandedModelId, setExpandedModelId] = useState<string | null>(null)
  const [modelActionId, setModelActionId] = useState<string | null>(null)
  const [launchModelId, setLaunchModelId] = useState<string | null>(null)

  const modelOptions = useMemo(() => {
    const options = new Map<
      string,
      { value: string; provider: string | null; hostName: string | null }
    >()

    for (const model of data.storedModels) {
      const value = model.reference.trim()
      if (!value || options.has(value)) {
        continue
      }

      options.set(value, {
        value,
        provider: null,
        hostName: null,
      })
    }

    return [...options.values()].sort((a, b) => a.value.localeCompare(b.value))
  }, [data.storedModels])

  async function handleCreateStoredModel() {
    const modelString = newModelString.trim()
    const quant = newModelQuant.trim()
    const name = newModelName.trim()
    if (!name) {
      setResult("Enter a model name before adding it.")
      return
    }
    if (!modelString) {
      setResult("Enter a model string before adding it.")
      return
    }

    setCreatingModel(true)
    setResult(null)

    try {
      await createStoredModelRecord({
        name,
        modelString,
        quant: quant || undefined,
      })
      setNewModelName("")
      setNewModelString("")
      setNewModelQuant("")
      setResult("Stored model added and ready for selection.")
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to add stored model"
      )
    } finally {
      setCreatingModel(false)
    }
  }

  async function launchManagedAgent(input: {
    name: string
    engine: "llama.cpp" | "vllm"
    modelId: string
    port: string
    mountCache: boolean
    cacheMountSource: string
    cacheMountTarget: string
  }) {
    const validationError = validateManagedAgentLaunch(input)
    if (validationError) {
      setResult(validationError)
      return
    }

    const name = input.name.trim()
    const storedModel = data.storedModels.find((model) => model.id === input.modelId)
    if (!storedModel) {
      setResult("Choose a stored model before launching the agent.")
      return
    }

    setCreatingAgent(true)
    setResult(null)

    try {
      await launchManagedAgentRecord({
        name,
        engine: input.engine,
        modelReference: storedModel.reference,
        port: Number(input.port.trim() || "8000"),
        mountCache: input.mountCache,
        cacheMountSource: input.cacheMountSource.trim() || undefined,
        cacheMountTarget:
          input.cacheMountTarget.trim() || "/root/.cache/huggingface",
      })
      setNewAgentName("")
      setNewAgentModelId("")
      setNewAgentPort("8000")
      setUseCacheMount(false)
      setCacheMountSource("")
      setCacheMountTarget("/root/.cache/huggingface")
      setLaunchModelId(null)
      setResult(`Created ${name} and queued deployment.`)
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to launch managed agent"
      )
    } finally {
      setCreatingAgent(false)
    }
  }

  async function handleCreateManagedAgent() {
    await launchManagedAgent({
      name: newAgentName,
      engine: newAgentEngine,
      modelId: newAgentModelId,
      port: newAgentPort,
      mountCache: useCacheMount,
      cacheMountSource,
      cacheMountTarget,
    })
  }

  function validateManagedAgentLaunch(input: {
    name: string
    modelId: string
    port: string
    mountCache: boolean
    cacheMountSource: string
  }) {
    const name = input.name.trim()
    if (!name) {
      return "Give the agent a name before launching it."
    }

    const storedModel = data.storedModels.find((model) => model.id === input.modelId)
    if (!storedModel) {
      return "Choose a stored model before launching the agent."
    }

    const port = Number(input.port.trim() || "8000")
    if (!Number.isFinite(port) || port <= 0 || port > 65535) {
      return "Choose a valid port between 1 and 65535."
    }

    if (input.mountCache && !input.cacheMountSource.trim()) {
      return "Choose a cache mount source or turn off cache mounting."
    }

    const existingApp =
      data.managedApps.find((app) => app.name.trim() === name) ?? null
    if (!existingApp) {
      return null
    }

    const runtimeState = existingApp.lastDeployError
      ? `not running (${existingApp.lastDeployError})`
      : existingApp.desiredStatus === "running"
        ? "already configured to run"
        : "currently stopped"

    return `An app named ${name} already exists. It is ${runtimeState}. Choose a different name or inspect the existing app first.`
  }

  async function handleLaunchDialogSubmit() {
    if (!launchModelId) {
      return
    }

    const validationError = validateManagedAgentLaunch({
      name: newAgentName,
      modelId: launchModelId,
      port: newAgentPort,
      mountCache: useCacheMount,
      cacheMountSource,
    })
    if (validationError) {
      setResult(validationError)
      return
    }

    const nextName = newAgentName
    const nextEngine = newAgentEngine
    const nextModelId = launchModelId
    const nextPort = newAgentPort
    const nextUseCacheMount = useCacheMount
    const nextCacheMountSource = cacheMountSource
    const nextCacheMountTarget = cacheMountTarget

    setLaunchModelId(null)

    await launchManagedAgent({
      name: nextName,
      engine: nextEngine,
      modelId: nextModelId,
      port: nextPort,
      mountCache: nextUseCacheMount,
      cacheMountSource: nextCacheMountSource,
      cacheMountTarget: nextCacheMountTarget,
    })
  }

  function handleOpenLaunchDialog(modelId: string) {
    const model = data.storedModels.find((entry) => entry.id === modelId)
    if (!model) {
      return
    }

    setNewAgentModelId(model.id)
    setNewAgentEngine(inferEngineForModelReference(model.reference))
    setNewAgentPort("8000")
    if (!newAgentName.trim()) {
      setNewAgentName(`${model.name}-agent`)
    }
    setLaunchModelId(model.id)
    setResult(null)
  }

  async function handleRefreshStoredModel(modelId: string) {
    const model = data.storedModels.find((entry) => entry.id === modelId)
    if (!model) {
      return
    }

    setModelActionId(modelId)
    setResult(null)

    try {
      await createStoredModelRecord({
        name: model.name,
        modelString: model.modelString,
        quant: model.quant ?? undefined,
        refetch: true,
      })
      setResult(`Refetched ${model.name}.`)
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to refetch model"
      )
    } finally {
      setModelActionId(null)
    }
  }

  async function handleDeleteStoredModel(modelId: string) {
    setModelActionId(modelId)
    setResult(null)

    try {
      await deleteStoredModelRecord(modelId)
      setExpandedModelId((current) => (current === modelId ? null : current))
      setResult("Deleted model.")
      onReload()
    } catch (error) {
      setResult(
        error instanceof Error ? error.message : "Unable to delete model"
      )
    } finally {
      setModelActionId(null)
    }
  }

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
          if (agent.managedAppId) {
            await deleteManagedAppRecord(agent.managedAppId)
          } else {
            await runHostCommand(agent.hostId, {
              kind: "containers.remove",
              id: agent.id,
              force: true,
              volumes: false,
            })
          }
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
      setResult("Model selection currently works on managed agents only.")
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
            command: applyModelToCommand(
              app.command,
              desiredModel,
              app.labels["binary-farm.agent.runtime"] || null
            ),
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
              "binary-farm.agent.runtime":
                app.labels["binary-farm.agent.runtime"] || "llama.cpp",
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
      {result ? (
        <div className="rounded-none border border-border bg-background px-4 py-3 text-sm">
          {result}
        </div>
      ) : null}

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
                  <SelectContent className="font-xs">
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

          <div className="px-4 py-4">
            <div className="mb-3 text-sm font-medium text-foreground">
              Launch Agent
            </div>
            <div className="gap-4 flex flex-row flex-nowrap">
              <Input
                className="max-w-[250px]"
                value={newAgentName}
                onChange={(event) => setNewAgentName(event.target.value)}
                placeholder="Agent name"
              />
              <Select
                value={newAgentEngine}
                onValueChange={(value) =>
                  setNewAgentEngine(value as "llama.cpp" | "vllm")
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Engine" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="llama.cpp">llama.cpp</SelectItem>
                  <SelectItem value="vllm">vLLM</SelectItem>
                </SelectContent>
              </Select>
              <Select value={newAgentModelId} onValueChange={setNewAgentModelId}>
                <SelectTrigger>
                  <SelectValue placeholder="Stored model" />
                </SelectTrigger>
                <SelectContent>
                  {data.storedModels.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      {model.reference}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={newAgentPort}
                onChange={(event) => setNewAgentPort(event.target.value)}
                placeholder="Port"
                className="align-left lg:max-w-[140px]"
              />
              <Button
                className="max-w-[140px]"
                onClick={() => void handleCreateManagedAgent()}
                disabled={creatingAgent || !newAgentName.trim() || !newAgentModelId}
              >
                {creatingAgent ? "Launching..." : "Launch agent"}
              </Button>
            </div>
            <div className="mt-3 flex flex-col gap-3 rounded-none border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-foreground">
                    Mount Hugging Face cache
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Optional. Use this when the host already has shared model cache storage available.
                  </div>
                </div>
                <Switch checked={useCacheMount} onCheckedChange={setUseCacheMount} />
              </div>
              {useCacheMount ? (
                <div className="grid gap-3 xl:grid-cols-2">
                  <Input
                    value={cacheMountSource}
                    onChange={(event) => setCacheMountSource(event.target.value)}
                    placeholder="Host path or volume name"
                  />
                  <Input
                    value={cacheMountTarget}
                    onChange={(event) => setCacheMountTarget(event.target.value)}
                    placeholder="/root/.cache/huggingface"
                  />
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  No Mount Points Available
                </div>
              )}
            </div>
          </div>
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
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="w-1 p-0" />
                  <th className="w-10 py-2 pl-3 pr-2 text-left">
                    <Checkbox
                      checked={allVisibleSelected}
                      onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                      aria-label="Select all visible agents"
                    />
                  </th>
                  <th className="py-2 pr-2 text-left text-xs font-medium text-muted-foreground">Agent</th>
                  <th className="py-2 pr-2 text-left text-xs font-medium text-muted-foreground">Endpoint</th>
                  <th className="min-w-72 py-2 pr-2 text-left text-xs font-medium text-muted-foreground">Model</th>
                  <th className="w-44 py-2 pr-3 text-right text-xs font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAgents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      No compatible agent containers found.
                    </td>
                  </tr>
                ) : (
                  filteredAgents.map((agent) => {
                    const isRunning = agent.status === "running"
                    const isSelected = selectedIds.includes(agent.id)
                    return (
                      <tr
                        key={agent.id}
                        className={`border-b border-border transition-colors hover:bg-muted/30 ${isSelected ? "bg-accent/40" : ""}`}
                      >
                        <td className="w-1 p-0">
                          <div
                            className="h-full min-h-[2.75rem] w-1 transition-colors"
                            style={{ backgroundColor: isRunning ? "#10b981" : "transparent" }}
                          />
                        </td>
                        <td className="py-2 pl-3 pr-2" onClick={(e) => { e.stopPropagation(); toggleRow(agent.id, !isSelected) }}>
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) => toggleRow(agent.id, Boolean(checked))}
                            aria-label={`Select ${agent.name}`}
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {agent.managedAppId ? (
                              <button
                                type="button"
                                className="text-sm font-medium text-foreground hover:underline"
                                onClick={() => onOpenLogs(agent.managedAppId!)}
                              >
                                {agent.name}
                              </button>
                            ) : (
                              <span className="text-sm font-medium text-foreground">{agent.name}</span>
                            )}
                            <AgentStatusBadge status={agent.status} />
                            <span className="text-xs text-muted-foreground">{agent.hostName}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground truncate max-w-xs">{agent.image}</div>
                          {agent.modelHint ? (
                            <div className="text-[11px] text-muted-foreground/60">{agent.modelHint}</div>
                          ) : null}
                        </td>
                        <td className="py-2 pr-2">
                          <EndpointCell endpoint={agent.endpoint} />
                        </td>
                        <td className="py-2 pr-2">
                          {agent.managedAppId ? (
                            <div className="flex flex-w items-baseline gap-2">
                              <div className="flex flex-col gap-2 mr-4">
                                <Select
                                  value={pendingModels[agent.id] || agent.selectedModel || undefined}
                                  onValueChange={(value) =>
                                    setPendingModels((current) => ({ ...current, [agent.id]: value }))
                                  }
                                >
                                  <SelectTrigger className="w-full rounded-none">
                                    <SelectValue placeholder="Select model" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {modelOptions.map((model) => (
                                      <SelectItem key={model.value} value={model.value}>
                                        {model.value}{model.provider ? ` (${model.provider})` : ""}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="rounded-none"
                                  onClick={() => void applyModelSelection(pendingModels[agent.id] || agent.selectedModel || "", [agent])}
                                  disabled={busyAction !== null || !(pendingModels[agent.id] || agent.selectedModel)}
                                >
                                  Apply
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">unmanaged</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
                              disabled={busyAction !== null || !agent.managedAppId}
                              title="Logs"
                              onClick={() => agent.managedAppId && onOpenLogs(agent.managedAppId)}
                            >
                              <RiFileTextLine className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
                              disabled={busyAction !== null || isRunning}
                              title="Start"
                              onClick={() => void performAgentAction("start", [agent])}
                            >
                              <RiPlayLine className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
                              disabled={busyAction !== null || !isRunning}
                              title="Stop"
                              onClick={() => void performAgentAction("stop", [agent])}
                            >
                              <RiStopLine className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 rounded-none text-muted-foreground hover:text-foreground disabled:opacity-30"
                              disabled={busyAction !== null}
                              title="Restart"
                              onClick={() => void performAgentAction("restart", [agent])}
                            >
                              <RiRestartLine className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 rounded-none text-destructive hover:text-destructive disabled:opacity-30"
                              disabled={busyAction !== null}
                              title="Destroy"
                              onClick={() => setDestroyTargetIds([agent.id])}
                            >
                              <RiDeleteBinLine className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {showModels ? (
        <div className="flex flex-col gap-4">
          <div
            id="models"
            className="overflow-hidden rounded-none border border-border bg-background"
          >
            <div className="border-b border-border px-6 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-semibold text-foreground">
                    Stored models
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Add a Hugging Face model once and it becomes selectable for managed agents.
                  </div>
                </div>
                <Badge variant="outline" className="rounded-none">
                  {data.storedModels.length} stored
                </Badge>
              </div>
            </div>
            <div className="border-b border-border px-6 py-4">
              <div className="flex flex-col gap-3 lg:flex-row">
                <Input
                  value={newModelName}
                  onChange={(event) => setNewModelName(event.target.value)}
                  placeholder="Name"
                  className="lg:max-w-xs"
                />
                <Input
                  value={newModelString}
                  onChange={(event) => setNewModelString(event.target.value)}
                  placeholder="Model (eg: unsloth/Qwen3.5-9B-GGUF)"
                  className="lg:flex-1"
                />
                <Input
                  value={newModelQuant}
                  onChange={(event) => setNewModelQuant(event.target.value)}
                  placeholder="Optional Quant (eg:UD-Q4_K_XL)"
                  className="lg:max-w-sm"
                />
                <Button
                  className="rounded-none"
                  onClick={() => void handleCreateStoredModel()}
                  disabled={creatingModel || !newModelName.trim() || !newModelString.trim()}
                >
                  {creatingModel ? "Adding..." : "Add model"}
                </Button>
              </div>
            </div>
            <div className="p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="py-2 pl-3 pr-2 text-left text-xs font-medium text-muted-foreground">Name</th>
                    <th className="py-2 pr-2 text-left text-xs font-medium text-muted-foreground">Model</th>
                    <th className="py-2 pr-4 text-left text-xs font-medium text-muted-foreground">Quant</th>
                    <th className="w-28 py-2 pr-3 text-right text-xs font-medium text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.storedModels.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                        No stored models yet.
                      </td>
                    </tr>
                  ) : (
                    data.storedModels.map((model) => {
                      const expanded = expandedModelId === model.id

                      return (
                        <Fragment key={model.id}>
                          <tr
                            className="border-b border-border transition-colors hover:bg-muted/30"
                          >
                            <td
                              className="py-2 pl-3 pr-2"
                              onClick={() =>
                                setExpandedModelId((current) =>
                                  current === model.id ? null : model.id
                                )
                              }
                            >
                              <div className="font-medium text-foreground">{model.name}</div>
                              <div className="text-xs text-muted-foreground">
                                Updated {model.updatedText}
                              </div>
                            </td>
                            <td
                              className="py-2 pr-2 font-mono text-[11px] text-muted-foreground break-all"
                              onClick={() =>
                                setExpandedModelId((current) =>
                                  current === model.id ? null : model.id
                                )
                              }
                            >
                              {model.modelString}
                            </td>
                            <td
                              className="py-2 pr-4 font-mono text-[11px] text-muted-foreground break-all"
                              onClick={() =>
                                setExpandedModelId((current) =>
                                  current === model.id ? null : model.id
                                )
                              }
                            >
                              {model.quant || "none"}
                            </td>
                            <td
                              className="py-2 pr-3 text-right"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 rounded-none text-muted-foreground hover:text-foreground"
                                  onClick={() => handleOpenLaunchDialog(model.id)}
                                  disabled={modelActionId === model.id}
                                  aria-label={`Deploy ${model.name}`}
                                  title="Deploy model as agent"
                                >
                                  <RiPlayLine className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 rounded-none text-muted-foreground hover:text-foreground"
                                  onClick={() => void handleRefreshStoredModel(model.id)}
                                  disabled={modelActionId === model.id}
                                  aria-label={`Re-fetch ${model.name}`}
                                  title="Re-fetch model"
                                >
                                  <RiRefreshLine className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 rounded-none text-muted-foreground hover:text-destructive"
                                  onClick={() => void handleDeleteStoredModel(model.id)}
                                  disabled={modelActionId === model.id}
                                  aria-label={`Delete ${model.name}`}
                                  title="Delete model"
                                >
                                  <RiDeleteBinLine className="size-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                          {expanded ? (
                            <tr className="border-b border-border bg-muted/20">
                              <td colSpan={4} className="px-4 py-3">
                                <div className="grid gap-2 text-sm">
                                  <div>
                                    <span className="text-muted-foreground">Reference: </span>
                                    <code className="rounded-none bg-muted px-2 py-1 text-xs">
                                      {model.reference}
                                    </code>
                                  </div>
                                  <div>
                                    <span className="text-muted-foreground">Model string: </span>
                                    <code className="rounded-none bg-muted px-2 py-1 text-xs">
                                      {model.modelString}
                                    </code>
                                  </div>
                                  <div>
                                    <span className="text-muted-foreground">Quant: </span>
                                    <span>{model.quant || "none"}</span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      <Dialog
        open={Boolean(launchModelId)}
        onOpenChange={(open) => {
          if (!open) {
            setLaunchModelId(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Launch managed agent</DialogTitle>
            <DialogDescription>
              Create the app record and send the runtime launch to the runner
              using the selected stored model.
            </DialogDescription>
          </DialogHeader>
          {launchModelId ? (
            <div className="grid gap-4 py-2">
              <div className="grid gap-2">
                <div className="text-xs tracking-[0.16em] text-muted-foreground uppercase">
                  Model
                </div>
                <div className="rounded-none border border-border bg-background px-3 py-2">
                  <div className="font-medium text-foreground">
                    {data.storedModels.find((model) => model.id === launchModelId)?.name || "Stored model"}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground break-all">
                    {data.storedModels.find((model) => model.id === launchModelId)?.reference || ""}
                  </div>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_220px_120px]">
                <Input
                  value={newAgentName}
                  onChange={(event) => setNewAgentName(event.target.value)}
                  placeholder="Agent name"
                />
                <Select
                  value={newAgentEngine}
                  onValueChange={(value) =>
                    setNewAgentEngine(value as "llama.cpp" | "vllm")
                  }
                >
                  <SelectTrigger className="rounded-none">
                    <SelectValue placeholder="Engine" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="llama.cpp">llama.cpp</SelectItem>
                    <SelectItem value="vllm">vLLM</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  value={newAgentPort}
                  onChange={(event) => setNewAgentPort(event.target.value)}
                  placeholder="Port"
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-none border border-border p-3">
                <div>
                  <div className="text-sm font-medium text-foreground">
                    Mount Hugging Face cache
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Optional. Pass a host path or volume through to the launched runtime.
                  </div>
                </div>
                <Switch checked={useCacheMount} onCheckedChange={setUseCacheMount} />
              </div>
              {useCacheMount ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    value={cacheMountSource}
                    onChange={(event) => setCacheMountSource(event.target.value)}
                    placeholder="Host path or volume name"
                  />
                  <Input
                    value={cacheMountTarget}
                    onChange={(event) => setCacheMountTarget(event.target.value)}
                    placeholder="/root/.cache/huggingface"
                  />
                </div>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              className="rounded-none"
              onClick={() => setLaunchModelId(null)}
              disabled={creatingAgent}
            >
              Cancel
            </Button>
            <Button
              className="rounded-none"
              onClick={() => void handleLaunchDialogSubmit()}
              disabled={creatingAgent || !newAgentName.trim() || !launchModelId}
            >
              {creatingAgent ? "Launching..." : "Launch agent"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
              This removes the selected agent container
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

function inferEngineForModelReference(reference: string): "llama.cpp" | "vllm" {
  const candidate = reference.trim().toLowerCase()
  if (
    candidate.endsWith(".gguf") ||
    candidate.includes("gguf") ||
    candidate.includes(":q") ||
    candidate.includes(":ud-") ||
    candidate.includes(":iq") ||
    candidate.includes(":bf16")
  ) {
    return "llama.cpp"
  }

  return "vllm"
}

function applyModelToCommand(
  command: string[],
  model: string,
  runtime: string | null
) {
  const next: string[] = []
  let removedVllmModel = false

  for (let index = 0; index < command.length; index += 1) {
    const entry = command[index]?.trim() || ""
    if (
      entry === "-hf" ||
      entry === "-dr" ||
      entry === "--docker-repo" ||
      entry === "-m" ||
      entry === "--model"
    ) {
      index += 1
      continue
    }

    if (
      (runtime?.trim().toLowerCase() || "llama.cpp") === "vllm" &&
      !removedVllmModel &&
      entry &&
      !entry.startsWith("-")
    ) {
      removedVllmModel = true
      continue
    }

    next.push(command[index])
  }

  const normalizedRuntime = runtime?.trim().toLowerCase() || "llama.cpp"
  if (normalizedRuntime === "vllm") {
    return [model, ...next]
  }

  const flag = isFilesystemModelReference(model) ? "-m" : "-hf"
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
