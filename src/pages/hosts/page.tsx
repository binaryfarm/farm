import { RiTerminalBoxLine } from "@remixicon/react"
import { useMemo, useState } from "react"

import { PageShell } from "@/components/page-shell"
import { StatGrid } from "@/components/stat-grid"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  buildRunnerInstallCommand,
  createHostRecord,
  deleteHostRecord,
  enrollHostRunner,
  installHostBootstrap,
  runHostCommand,
  verifyHostBootstrap,
  type HostPageData,
  type HostRuntimeRow,
} from "@/lib/section-data"
import { sectionById } from "@/lib/sections"
import { useLoaderData, useLocation, useRevalidator } from "react-router-dom"
import { subsectionFromPathname } from "@/lib/sections"

type EnrollmentState = {
  hostId: string
  command: string
  runnerId: string
}

type HostFilter = "all" | "online" | "offline" | "enrolled" | "inventory"

export function HostsPage() {
  const data = useLoaderData<HostPageData>()
  const { revalidate } = useRevalidator()
  const location = useLocation()
  const activeSubsection = subsectionFromPathname("hosts", location.pathname)
  const [enrollment, setEnrollment] = useState<EnrollmentState | null>(null)
  const [enrollingHostId, setEnrollingHostId] = useState<string | null>(null)
  const [selectedHostId, setSelectedHostId] = useState<string | null>(null)
  const [hostQuery, setHostQuery] = useState("")
  const [hostFilter, setHostFilter] = useState<HostFilter>("all")
  const [hostName, setHostName] = useState("")
  const [hostIp, setHostIp] = useState("")
  const [sshKey, setSshKey] = useState("")
  const [hostSaving, setHostSaving] = useState(false)
  const [hostError, setHostError] = useState<string | null>(null)
  const [commandOutput, setCommandOutput] = useState<string | null>(null)
  const [runningCommandId, setRunningCommandId] = useState<string | null>(null)
  const [bootstrappingHostId, setBootstrappingHostId] = useState<string | null>(
    null
  )
  const [deleteTargetHost, setDeleteTargetHost] =
    useState<HostRuntimeRow | null>(null)

  const selectedHost = useMemo(
    () => data?.hosts.find((host) => host.id === selectedHostId) ?? null,
    [data?.hosts, selectedHostId]
  )
  const visibleHosts = useMemo(() => {
    const query = hostQuery.trim().toLowerCase()

    return (data?.hosts ?? []).filter((host) => {
      const matchesQuery =
        !query ||
        [
          host.name,
          host.ip,
          host.runnerHostname ?? "",
          host.runtime,
          host.platform,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)

      const matchesFilter =
        hostFilter === "all"
          ? true
          : hostFilter === "online"
            ? host.online
            : hostFilter === "offline"
              ? !host.online
              : hostFilter === "enrolled"
                ? Boolean(host.runnerId)
                : host.inventoryCount > 0

      return matchesQuery && matchesFilter
    })
  }, [data?.hosts, hostFilter, hostQuery])

  async function handleEnroll(host: HostRuntimeRow) {
    setEnrollingHostId(host.id)
    setSelectedHostId(host.id)
    try {
      const response = await enrollHostRunner(host.id)
      setEnrollment({
        hostId: host.id,
        runnerId: response.enrollment.runnerId,
        command: buildRunnerInstallCommand(host, response.enrollment.token),
      })
      revalidate()
    } finally {
      setEnrollingHostId(null)
    }
  }

  async function handleCreateHost() {
    setHostSaving(true)
    setHostError(null)

    try {
      await createHostRecord({
        name: hostName.trim(),
        ip: hostIp.trim(),
        sshKey: sshKey.trim() || undefined,
      })
      setHostName("")
      setHostIp("")
      setSshKey("")
      revalidate()
    } catch (error) {
      setHostError(
        error instanceof Error ? error.message : "Unable to create host"
      )
    } finally {
      setHostSaving(false)
    }
  }

  async function handleRunInventorySnapshot(host: HostRuntimeRow) {
    setRunningCommandId(host.id)
    setSelectedHostId(host.id)
    setCommandOutput(null)
    try {
      const response = await runHostCommand(host.id, {
        kind: "inventory.snapshot",
      })
      setCommandOutput(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 4000)
      )
    } catch (error) {
      setCommandOutput(
        error instanceof Error ? error.message : "Unable to run command"
      )
    } finally {
      setRunningCommandId(null)
    }
  }

  async function handleVerifyBootstrap(host: HostRuntimeRow) {
    setBootstrappingHostId(`${host.id}:verify`)
    setSelectedHostId(host.id)
    setCommandOutput(null)
    try {
      const response = await verifyHostBootstrap(host.id)
      setCommandOutput(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 4000)
      )
    } catch (error) {
      setCommandOutput(
        error instanceof Error ? error.message : "Unable to verify bootstrap"
      )
    } finally {
      setBootstrappingHostId(null)
    }
  }

  async function handleInstallBootstrap(host: HostRuntimeRow) {
    setBootstrappingHostId(`${host.id}:install`)
    setSelectedHostId(host.id)
    setCommandOutput(null)
    try {
      const response = await installHostBootstrap(host.id)
      setCommandOutput(
        JSON.stringify(response.result ?? response, null, 2).slice(0, 4000)
      )
      revalidate()
    } catch (error) {
      setCommandOutput(
        error instanceof Error ? error.message : "Unable to bootstrap host"
      )
    } finally {
      setBootstrappingHostId(null)
    }
  }

  async function handleDeleteHost() {
    if (!deleteTargetHost) {
      return
    }

    try {
      await deleteHostRecord(deleteTargetHost.id)
      if (selectedHostId === deleteTargetHost.id) {
        setSelectedHostId(null)
      }
      revalidate()
    } catch (error) {
      setHostError(
        error instanceof Error ? error.message : "Unable to delete host"
      )
    } finally {
      setDeleteTargetHost(null)
    }
  }

  return (
    <PageShell
      eyebrow="Hosts"
      title="Hosts"
      subsections={sectionById.hosts.subsections}
    >
      <HostsContent
        activeSubsection={activeSubsection}
        data={data}
        enrollment={enrollment}
        enrollingHostId={enrollingHostId}
        selectedHost={selectedHost}
        selectedHostId={selectedHostId}
        visibleHosts={visibleHosts}
        hostQuery={hostQuery}
        hostFilter={hostFilter}
        hostName={hostName}
        hostIp={hostIp}
        sshKey={sshKey}
        hostSaving={hostSaving}
        hostError={hostError}
        commandOutput={commandOutput}
        runningCommandId={runningCommandId}
        bootstrappingHostId={bootstrappingHostId}
        onHostNameChange={setHostName}
        onHostIpChange={setHostIp}
        onSshKeyChange={setSshKey}
        onHostQueryChange={setHostQuery}
        onHostFilterChange={setHostFilter}
        onSelectHost={setSelectedHostId}
        onCreateHost={handleCreateHost}
        onEnroll={handleEnroll}
        onVerifyBootstrap={handleVerifyBootstrap}
        onInstallBootstrap={handleInstallBootstrap}
        onRunInventorySnapshot={handleRunInventorySnapshot}
        onDeleteHost={setDeleteTargetHost}
      />
      <AlertDialog
        open={Boolean(deleteTargetHost)}
        onOpenChange={(open) => !open && setDeleteTargetHost(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete host</AlertDialogTitle>
            <AlertDialogDescription>
              Remove {deleteTargetHost?.name ?? "this host"} from the control
              plane. This removes the saved host record and any associated
              runner enrollment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteTargetHost ? (
            <div className="rounded-none border border-border px-3 py-2 text-sm text-muted-foreground">
              <div className="text-foreground">{deleteTargetHost.name}</div>
              <div>{deleteTargetHost.ip}</div>
              <div>
                {deleteTargetHost.platform} {deleteTargetHost.version}
              </div>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-none">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="rounded-none"
              onClick={() => void handleDeleteHost()}
            >
              Delete host
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  )
}

function HostsContent({
  activeSubsection,
  data,
  enrollment,
  enrollingHostId,
  selectedHost,
  selectedHostId,
  visibleHosts,
  hostQuery,
  hostFilter,
  hostName,
  hostIp,
  sshKey,
  hostSaving,
  hostError,
  commandOutput,
  runningCommandId,
  bootstrappingHostId,
  onHostNameChange,
  onHostIpChange,
  onSshKeyChange,
  onHostQueryChange,
  onHostFilterChange,
  onSelectHost,
  onCreateHost,
  onEnroll,
  onVerifyBootstrap,
  onInstallBootstrap,
  onRunInventorySnapshot,
  onDeleteHost,
}: {
  activeSubsection?: string | null
  data: HostPageData
  enrollment: EnrollmentState | null
  enrollingHostId: string | null
  selectedHost: HostRuntimeRow | null
  selectedHostId: string | null
  visibleHosts: HostRuntimeRow[]
  hostQuery: string
  hostFilter: HostFilter
  hostName: string
  hostIp: string
  sshKey: string
  hostSaving: boolean
  hostError: string | null
  commandOutput: string | null
  runningCommandId: string | null
  bootstrappingHostId: string | null
  onHostNameChange: (value: string) => void
  onHostIpChange: (value: string) => void
  onSshKeyChange: (value: string) => void
  onHostQueryChange: (value: string) => void
  onHostFilterChange: (value: HostFilter) => void
  onSelectHost: (value: string | null) => void
  onCreateHost: () => Promise<void>
  onEnroll: (host: HostRuntimeRow) => Promise<void>
  onVerifyBootstrap: (host: HostRuntimeRow) => Promise<void>
  onInstallBootstrap: (host: HostRuntimeRow) => Promise<void>
  onRunInventorySnapshot: (host: HostRuntimeRow) => Promise<void>
  onDeleteHost: (host: HostRuntimeRow) => void
}) {
  const showInventory =
    activeSubsection !== "bootstrap" && activeSubsection !== "add"
  const showBootstrap = activeSubsection === "bootstrap"
  const showAdd = activeSubsection === "add"

  return (
    <div className="flex flex-col gap-4">
      {showInventory ? (
        <StatGrid
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          items={[
            { label: "Total hosts", value: data.summary.total },
            {
              label: "Online",
              value: data.summary.online,
              hint: "Runner reporting telemetry",
            },
            {
              label: "With runner",
              value: data.summary.withRunner,
              hint: "Runner enrolled",
            },
            {
              label: "SSH configured",
              value: data.summary.withSsh,
              hint: "Bootstrap key on record",
            },
          ]}
        />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        {showInventory ? (
          <div
            id="inventory"
            className="overflow-hidden rounded-none border border-border bg-background"
          >
            <div className="border-b border-border px-6 py-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="text-lg font-semibold text-foreground">
                  Enrollment + telemetry
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-[14rem]">
                    <Input
                      value={hostQuery}
                      onChange={(event) =>
                        onHostQueryChange(event.target.value)
                      }
                      placeholder="Search hosts"
                    />
                  </div>
                  <Select
                    value={hostFilter}
                    onValueChange={(value) =>
                      onHostFilterChange(value as HostFilter)
                    }
                  >
                    <SelectTrigger className="w-[11rem]">
                      <SelectValue placeholder="Filter" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All hosts</SelectItem>
                      <SelectItem value="online">Online</SelectItem>
                      <SelectItem value="offline">Offline</SelectItem>
                      <SelectItem value="enrolled">Runner enrolled</SelectItem>
                      <SelectItem value="inventory">
                        Inventory present
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="p-0">
              <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                <div className="text-xs text-muted-foreground">
                  Showing {visibleHosts.length} of {data.hosts.length} hosts
                  {selectedHostId
                    ? ` • focused on ${selectedHost?.name ?? "selected host"}`
                    : ""}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={() => onSelectHost(null)}
                  disabled={!selectedHostId}
                >
                  Clear focus
                </Button>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12" />
                    <TableHead>Host</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Resources</TableHead>
                    <TableHead>Inventory</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleHosts.length ? (
                    visibleHosts.map((host) => (
                      <TableRow
                        key={host.id}
                        className={
                          selectedHostId === host.id
                            ? "bg-accent/40"
                            : undefined
                        }
                      >
                        <TableCell>
                          <Checkbox
                            checked={selectedHostId === host.id}
                            onCheckedChange={(checked) => {
                              onSelectHost(checked === true ? host.id : null)
                            }}
                            aria-label={`Focus ${host.name}`}
                          />
                        </TableCell>
                        <TableCell>
                          <button
                            type="button"
                            onClick={() => onSelectHost(host.id)}
                            className="space-y-1 text-left"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-foreground">
                                {host.name}
                              </span>
                              {host.isLocal ? (
                                <Badge
                                  variant="secondary"
                                  className="rounded-none"
                                >
                                  local
                                </Badge>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {host.ip} /{" "}
                              {host.runnerHostname || "runner not enrolled"}
                            </div>
                          </button>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <Badge
                              variant={host.online ? "default" : "outline"}
                              className="rounded-none capitalize"
                            >
                              {host.online ? "online" : "offline"}
                            </Badge>
                            <div className="text-[11px] text-muted-foreground">
                              seen {host.lastSeenText}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-[11px] text-muted-foreground">
                            <div>{host.cpuText} CPU</div>
                            <div>{host.memoryText} RAM</div>
                            <div>{host.diskText} disk</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-[11px] text-muted-foreground">
                            <div>
                              {host.runningContainers} running containers
                            </div>
                            <div>
                              {host.inventoryCount} total inventory rows
                            </div>
                            <div>{host.runtime}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-none"
                              onClick={() => onSelectHost(host.id)}
                            >
                              Focus
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-none"
                              onClick={() => void onEnroll(host)}
                              disabled={enrollingHostId === host.id}
                            >
                              <RiTerminalBoxLine className="size-4" />
                              {enrollingHostId === host.id
                                ? "Generating..."
                                : "Install runner"}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-none"
                              onClick={() => void onRunInventorySnapshot(host)}
                              disabled={runningCommandId === host.id}
                            >
                              {runningCommandId === host.id
                                ? "Running..."
                                : "Snapshot"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        No hosts match the current filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : (
          <div className="rounded-none border border-border bg-background p-4">
            <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
              Select host
            </div>
            <div className="pt-4">
              <Select
                value={selectedHostId ?? "__none__"}
                onValueChange={(value) =>
                  onSelectHost(value === "__none__" ? null : value)
                }
              >
                <SelectTrigger className="w-full rounded-none">
                  <SelectValue placeholder="Select host" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">No host selected</SelectItem>
                  {data.hosts.map((host) => (
                    <SelectItem key={host.id} value={host.id}>
                      {host.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {showInventory ? (
            <SelectedHostPanel
              selectedHost={selectedHost}
              enrollment={enrollment}
              enrollingHostId={enrollingHostId}
              commandOutput={commandOutput}
              runningCommandId={runningCommandId}
              bootstrappingHostId={bootstrappingHostId}
              onEnroll={onEnroll}
              onVerifyBootstrap={onVerifyBootstrap}
              onInstallBootstrap={onInstallBootstrap}
              onRunInventorySnapshot={onRunInventorySnapshot}
              onDeleteHost={onDeleteHost}
            />
          ) : null}

          {showBootstrap ? (
            <div
              id="bootstrap"
              className="rounded-none border border-border bg-background p-4"
            >
              <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
                Selected host
              </div>
              <div className="space-y-4 pt-4">
                {selectedHost ? (
                  <>
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-foreground">
                        {selectedHost.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {selectedHost.ip} • {selectedHost.platform}{" "}
                        {selectedHost.version}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge
                        variant={selectedHost.online ? "default" : "outline"}
                        className="rounded-none capitalize"
                      >
                        {selectedHost.online ? "online" : "offline"}
                      </Badge>
                      {selectedHost.isLocal ? (
                        <Badge variant="secondary" className="rounded-none">
                          local
                        </Badge>
                      ) : null}
                      <Badge
                        variant="outline"
                        className="rounded-none capitalize"
                      >
                        {selectedHost.sshConfigured
                          ? "ssh configured"
                          : "ssh pending"}
                      </Badge>
                    </div>
                    <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
                      <RowPair
                        label="Runner"
                        value={selectedHost.runnerHostname || "not enrolled"}
                      />
                      <RowPair
                        label="Connected"
                        value={selectedHost.connectedText}
                      />
                      <RowPair
                        label="Last seen"
                        value={selectedHost.lastSeenText}
                      />
                      <RowPair label="CPU" value={selectedHost.cpuText} />
                      <RowPair label="Memory" value={selectedHost.memoryText} />
                      <RowPair label="Disk" value={selectedHost.diskText} />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button
                        variant="outline"
                        className="rounded-none"
                        onClick={() => void onEnroll(selectedHost)}
                        disabled={enrollingHostId === selectedHost.id}
                      >
                        <RiTerminalBoxLine className="size-4" />
                        {enrollingHostId === selectedHost.id
                          ? "Generating..."
                          : "Install runner"}
                      </Button>
                      <Button
                        variant="outline"
                        className="rounded-none"
                        onClick={() => void onVerifyBootstrap(selectedHost)}
                        disabled={
                          bootstrappingHostId === `${selectedHost.id}:verify`
                        }
                      >
                        {bootstrappingHostId === `${selectedHost.id}:verify`
                          ? "Checking..."
                          : "Verify SSH"}
                      </Button>
                      <Button
                        variant="outline"
                        className="rounded-none"
                        onClick={() => void onInstallBootstrap(selectedHost)}
                        disabled={
                          bootstrappingHostId === `${selectedHost.id}:install`
                        }
                      >
                        {bootstrappingHostId === `${selectedHost.id}:install`
                          ? "Bootstrapping..."
                          : "Bootstrap"}
                      </Button>
                      <Button
                        variant="outline"
                        className="rounded-none"
                        onClick={() =>
                          void onRunInventorySnapshot(selectedHost)
                        }
                        disabled={runningCommandId === selectedHost.id}
                      >
                        {runningCommandId === selectedHost.id
                          ? "Running..."
                          : "Snapshot"}
                      </Button>
                      <Button
                        variant="destructive"
                        className="rounded-none sm:col-span-2"
                        onClick={() => onDeleteHost(selectedHost)}
                      >
                        Delete host
                      </Button>
                    </div>
                    {commandOutput ? (
                      <pre className="max-h-44 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground">
                        <code>{commandOutput}</code>
                      </pre>
                    ) : null}
                  </>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    Focus a host from the table to reveal host-level operations.
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {showBootstrap ? (
            <div className="rounded-none border border-border bg-background p-4">
              <div className="border-b border-border pb-4">
                <div className="text-lg font-semibold text-foreground">
                  Runner command
                </div>
                <div className="text-sm text-muted-foreground">
                  Use the generated one-liner over SSH to join a host to the
                  mesh.
                </div>
              </div>
              <div className="space-y-4 pt-4">
                {enrollment ? (
                  <>
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-foreground">
                        Runner {enrollment.runnerId}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Generated for host {enrollment.hostId}
                      </div>
                    </div>
                    <pre className="overflow-x-auto rounded-none border border-border bg-background p-3 text-xs text-foreground">
                      <code>{enrollment.command}</code>
                    </pre>
                  </>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    Generate an install command from any row in the host table.
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {showAdd ? (
            <div
              id="add"
              className="rounded-none border border-border bg-background p-4"
            >
              <div className="border-b border-border pb-4">
                <div className="text-lg font-semibold text-foreground">
                  Create host
                </div>
                <div className="text-sm text-muted-foreground">
                  Register a machine before enrolling its runner.
                </div>
              </div>
              <div className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label htmlFor="host-name">Host name</Label>
                  <Input
                    id="host-name"
                    value={hostName}
                    onChange={(event) => onHostNameChange(event.target.value)}
                    placeholder="db-01"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="host-ip">IP address</Label>
                  <Input
                    id="host-ip"
                    value={hostIp}
                    onChange={(event) => onHostIpChange(event.target.value)}
                    placeholder="10.0.0.12"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="host-ssh-key">SSH private key</Label>
                  <Input
                    id="host-ssh-key"
                    value={sshKey}
                    onChange={(event) => onSshKeyChange(event.target.value)}
                    placeholder="Optional private key for non-interactive bootstrap"
                  />
                </div>
                {hostError ? (
                  <p className="text-sm text-destructive">{hostError}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Create the host record first, then use the enrollment action
                    to generate its runner token.
                  </p>
                )}
                <Button
                  className="w-full rounded-none"
                  onClick={() => void onCreateHost()}
                  disabled={hostSaving || !hostName.trim() || !hostIp.trim()}
                >
                  {hostSaving ? "Creating..." : "Create host"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function RowPair({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  )
}

function SelectedHostPanel({
  selectedHost,
  enrollment,
  enrollingHostId,
  commandOutput,
  runningCommandId,
  bootstrappingHostId,
  onEnroll,
  onVerifyBootstrap,
  onInstallBootstrap,
  onRunInventorySnapshot,
  onDeleteHost,
}: {
  selectedHost: HostRuntimeRow | null
  enrollment: EnrollmentState | null
  enrollingHostId: string | null
  commandOutput: string | null
  runningCommandId: string | null
  bootstrappingHostId: string | null
  onEnroll: (host: HostRuntimeRow) => Promise<void>
  onVerifyBootstrap: (host: HostRuntimeRow) => Promise<void>
  onInstallBootstrap: (host: HostRuntimeRow) => Promise<void>
  onRunInventorySnapshot: (host: HostRuntimeRow) => Promise<void>
  onDeleteHost: (host: HostRuntimeRow) => void
}) {
  return (
    <div className="rounded-none border border-border bg-background p-4">
      <div className="border-b border-border pb-4 text-lg font-semibold text-foreground">
        Focused host
      </div>
      <div className="space-y-4 pt-4">
        {selectedHost ? (
          <>
            <div className="space-y-1">
              <div className="text-sm font-medium text-foreground">
                {selectedHost.name}
              </div>
              <div className="text-xs text-muted-foreground">
                {selectedHost.ip} • {selectedHost.platform}{" "}
                {selectedHost.version}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge
                variant={selectedHost.online ? "default" : "outline"}
                className="rounded-none capitalize"
              >
                {selectedHost.online ? "online" : "offline"}
              </Badge>
              {selectedHost.isLocal ? (
                <Badge variant="secondary" className="rounded-none">
                  local
                </Badge>
              ) : null}
              <Badge variant="outline" className="rounded-none capitalize">
                {selectedHost.sshConfigured ? "ssh configured" : "ssh pending"}
              </Badge>
            </div>
            <div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm">
              <RowPair
                label="Runner"
                value={selectedHost.runnerHostname || "not enrolled"}
              />
              <RowPair label="Connected" value={selectedHost.connectedText} />
              <RowPair label="Last seen" value={selectedHost.lastSeenText} />
              <RowPair label="CPU" value={selectedHost.cpuText} />
              <RowPair label="Memory" value={selectedHost.memoryText} />
              <RowPair label="Disk" value={selectedHost.diskText} />
              <RowPair
                label="Inventory"
                value={`${selectedHost.inventoryCount} rows`}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                variant="outline"
                className="rounded-none"
                onClick={() => void onEnroll(selectedHost)}
                disabled={enrollingHostId === selectedHost.id}
              >
                <RiTerminalBoxLine className="size-4" />
                {enrollingHostId === selectedHost.id
                  ? "Generating..."
                  : "Install runner"}
              </Button>
              <Button
                variant="outline"
                className="rounded-none"
                onClick={() => void onVerifyBootstrap(selectedHost)}
                disabled={bootstrappingHostId === `${selectedHost.id}:verify`}
              >
                {bootstrappingHostId === `${selectedHost.id}:verify`
                  ? "Checking..."
                  : "Verify SSH"}
              </Button>
              <Button
                variant="outline"
                className="rounded-none"
                onClick={() => void onInstallBootstrap(selectedHost)}
                disabled={bootstrappingHostId === `${selectedHost.id}:install`}
              >
                {bootstrappingHostId === `${selectedHost.id}:install`
                  ? "Bootstrapping..."
                  : "Bootstrap"}
              </Button>
              <Button
                variant="outline"
                className="rounded-none"
                onClick={() => void onRunInventorySnapshot(selectedHost)}
                disabled={runningCommandId === selectedHost.id}
              >
                {runningCommandId === selectedHost.id
                  ? "Running..."
                  : "Snapshot"}
              </Button>
              <Button
                variant="destructive"
                className="rounded-none sm:col-span-2"
                onClick={() => onDeleteHost(selectedHost)}
              >
                Delete host
              </Button>
            </div>
            {enrollment && enrollment.hostId === selectedHost.id ? (
              <div className="space-y-2">
                <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                  Runner command
                </div>
                <pre className="overflow-x-auto rounded-none border border-border bg-background p-3 text-xs text-foreground">
                  <code>{enrollment.command}</code>
                </pre>
              </div>
            ) : null}
            {commandOutput ? (
              <pre className="max-h-44 overflow-auto rounded-none border border-border bg-background p-4 text-xs text-foreground">
                <code>{commandOutput}</code>
              </pre>
            ) : null}
          </>
        ) : (
          <div className="text-sm text-muted-foreground">
            Select a host from the table to open its details and actions.
          </div>
        )}
      </div>
    </div>
  )
}
