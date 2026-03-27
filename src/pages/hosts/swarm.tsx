import { RiFileCopyLine, RiRefreshLine } from "@remixicon/react"
import { useMemo, useState } from "react"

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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { resolveOperatorSession } from "@/lib/farm-api"
import {
  deleteSwarm,
  initSwarm,
  joinSwarm,
  leaveSwarm,
  loadHostPageData,
  loadSwarmPageData,
  type HostRuntimeRow,
  type SwarmPageData,
  useSectionData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

export function SwarmPage() {
  const { activeSubsection } = useSectionRouteState("hosts")
  const swarmResource = useSectionData(loadSwarmPageData)
  const hostResource = useSectionData(loadHostPageData)

  return (
    <PageShell
      eyebrow="Hosts"
      title="Swarm"
      subsections={sectionById.hosts.subsections}
      activeSubsection={activeSubsection ?? "swarm"}
    >
      {!swarmResource.data && swarmResource.loading ? <SwarmLoading /> : null}
      {!swarmResource.data && swarmResource.error ? (
        <LoadError
          title="Could not load swarms"
          message={swarmResource.error}
          onRetry={swarmResource.reload}
        />
      ) : null}
      {swarmResource.data ? (
        <SwarmContent
          data={swarmResource.data}
          hosts={hostResource.data?.hosts ?? []}
          hostsLoading={hostResource.loading}
          hostError={hostResource.error}
          onReload={() => {
            swarmResource.reload()
            hostResource.reload()
          }}
        />
      ) : null}
    </PageShell>
  )
}

function SwarmContent({
  data,
  hosts,
  hostsLoading,
  hostError,
  onReload,
}: {
  data: SwarmPageData
  hosts: HostRuntimeRow[]
  hostsLoading: boolean
  hostError: string | null
  onReload: () => void
}) {
  const session = resolveOperatorSession()
  const isAdmin = session?.role === "admin"
  const hostOptions = useMemo(
    () =>
      [...hosts]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((host) => ({ id: host.id, name: host.name, ip: host.ip })),
    [hosts]
  )
  const [initOpen, setInitOpen] = useState(false)
  const [joinOpen, setJoinOpen] = useState<string | null>(null)
  const [initHostId, setInitHostId] = useState("")
  const [initAdvertiseAddr, setInitAdvertiseAddr] = useState("")
  const [joinHostId, setJoinHostId] = useState("")
  const [saving, setSaving] = useState<"init" | `join:${string}` | `delete:${string}` | `leave:${string}` | null>(null)
  const [result, setResult] = useState<string | null>(null)

  async function handleInit() {
    setSaving("init")
    setResult(null)
    try {
      await initSwarm(initHostId, initAdvertiseAddr || undefined)
      setInitOpen(false)
      setInitHostId("")
      setInitAdvertiseAddr("")
      setResult("Swarm initialized.")
      onReload()
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Unable to initialize swarm")
    } finally {
      setSaving(null)
    }
  }

  async function handleJoin(swarmId: string) {
    setSaving(`join:${swarmId}`)
    setResult(null)
    try {
      await joinSwarm(swarmId, joinHostId)
      setJoinOpen(null)
      setJoinHostId("")
      setResult("Host joined the swarm.")
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Unable to join host")
    } finally {
      setSaving(null)
    }
  }

  async function handleDelete(swarmId: string) {
    setSaving(`delete:${swarmId}`)
    setResult(null)
    try {
      await deleteSwarm(swarmId)
      setResult("Swarm record deleted.")
      onReload()
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Unable to delete swarm")
    } finally {
      setSaving(null)
    }
  }

  async function handleLeave(swarmId: string, hostId: string) {
    setSaving(`leave:${swarmId}`)
    setResult(null)
    try {
      await leaveSwarm(swarmId, hostId, true)
      setResult("Host left the swarm.")
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Unable to leave swarm")
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-border bg-background p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="rounded-none">
            {data.swarms.length} swarms
          </Badge>
          <Badge variant="outline" className="rounded-none">
            {hostOptions.length} hosts
          </Badge>
          {!isAdmin ? (
            <Badge variant="secondary" className="rounded-none">
              operator mode
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="rounded-none" onClick={onReload}>
            <RiRefreshLine className="size-4" />
            Refresh
          </Button>
          <Button
            size="sm"
            className="rounded-none"
            onClick={() => setInitOpen(true)}
            disabled={!isAdmin || hostsLoading || hostOptions.length === 0}
          >
            Init swarm
          </Button>
        </div>
      </div>

      {result ? (
        <div className="rounded-none border border-border bg-background p-4 text-sm text-muted-foreground">
          {result}
        </div>
      ) : null}

      {hostError ? (
        <div className="rounded-none border border-destructive/30 bg-background p-4 text-sm text-destructive">
          {hostError}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-none border border-border bg-background">
        <div className="border-b border-border px-6 py-4 text-lg font-semibold text-foreground">
          Swarm membership
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Manager host</TableHead>
                <TableHead>Swarm ID</TableHead>
                <TableHead>Worker token</TableHead>
                <TableHead>Manager token</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-64">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.swarms.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    No swarms recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                data.swarms.map((swarm) => {
                  const managerHost =
                    hostOptions.find((host) => host.id === swarm.managerHostId)?.name ||
                    swarm.managerHostId

                  return (
                    <TableRow key={swarm.id}>
                      <TableCell className="align-top">
                        <div className="space-y-1">
                          <div className="font-medium">{managerHost}</div>
                          <div className="text-xs text-muted-foreground">
                            {swarm.advertiseAddr || "no advertise addr"}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="align-top text-sm text-muted-foreground">
                        {swarm.swarmId || "unknown"}
                      </TableCell>
                      <TableCell className="align-top">
                        <TokenCell value={swarm.workerToken} />
                      </TableCell>
                      <TableCell className="align-top">
                        <TokenCell value={swarm.managerToken} />
                      </TableCell>
                      <TableCell className="align-top text-sm text-muted-foreground">
                        {new Date(swarm.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-none"
                            onClick={() => setJoinOpen(swarm.id)}
                            disabled={!isAdmin || hostOptions.length === 0}
                          >
                            Join host
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-none"
                            onClick={() => void handleLeave(swarm.id, swarm.managerHostId)}
                            disabled={!isAdmin || saving === `leave:${swarm.id}`}
                          >
                            {saving === `leave:${swarm.id}` ? "Leaving..." : "Leave manager"}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="rounded-none"
                            onClick={() => void handleDelete(swarm.id)}
                            disabled={!isAdmin || saving === `delete:${swarm.id}`}
                          >
                            {saving === `delete:${swarm.id}` ? "Deleting..." : "Delete"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={initOpen} onOpenChange={setInitOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Init swarm</DialogTitle>
            <DialogDescription>
              Choose the manager host and optionally override the advertise address.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="swarm-init-host">Host</Label>
              <Select value={initHostId} onValueChange={setInitHostId}>
                <SelectTrigger id="swarm-init-host" className="w-full rounded-none">
                  <SelectValue placeholder="Select host" />
                </SelectTrigger>
                <SelectContent>
                  {hostOptions.map((host) => (
                    <SelectItem key={host.id} value={host.id}>
                      {host.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="swarm-init-addr">Advertise address</Label>
              <Input
                id="swarm-init-addr"
                value={initAdvertiseAddr}
                onChange={(event) => setInitAdvertiseAddr(event.target.value)}
                placeholder="10.0.0.12"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-none" onClick={() => setInitOpen(false)}>
              Cancel
            </Button>
            <Button
              className="rounded-none"
              onClick={() => void handleInit()}
              disabled={!isAdmin || saving === "init" || !initHostId}
            >
              {saving === "init" ? "Initializing..." : "Init swarm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(joinOpen)} onOpenChange={(open) => !open && setJoinOpen(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Join host</DialogTitle>
            <DialogDescription>
              Select a host to join this swarm with the stored worker token.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="swarm-join-host">Host</Label>
              <Select value={joinHostId} onValueChange={setJoinHostId}>
                <SelectTrigger id="swarm-join-host" className="w-full rounded-none">
                  <SelectValue placeholder="Select host" />
                </SelectTrigger>
                <SelectContent>
                  {hostOptions.map((host) => (
                    <SelectItem key={host.id} value={host.id}>
                      {host.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-none" onClick={() => setJoinOpen(null)}>
              Cancel
            </Button>
            <Button
              className="rounded-none"
              onClick={() => joinOpen && void handleJoin(joinOpen)}
              disabled={!isAdmin || !joinHostId || (joinOpen ? saving === `join:${joinOpen}` : false)}
            >
              {joinOpen && saving === `join:${joinOpen}` ? "Joining..." : "Join host"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function TokenCell({ value }: { value: string | null }) {
  const [copied, setCopied] = useState(false)
  const display = value ? `${value.slice(0, 10)}...${value.slice(-6)}` : "missing"

  async function handleCopy() {
    if (!value) {
      return
    }

    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs text-muted-foreground">{display}</span>
      <Button
        variant="outline"
        size="icon"
        className="size-7 rounded-none"
        onClick={() => void handleCopy()}
        disabled={!value}
      >
        <RiFileCopyLine className="size-4" />
      </Button>
      {copied ? (
        <span className="text-[11px] text-muted-foreground">Copied</span>
      ) : null}
    </div>
  )
}

function SwarmLoading() {
  return <Skeleton className="h-[70vh] rounded-none" />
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
