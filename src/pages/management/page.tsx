import { useState, type ReactNode } from "react"
import { RiArrowRightSLine, RiDeleteBinLine, RiLockPasswordLine } from "@remixicon/react"
import { useLoaderData, useRevalidator } from "react-router-dom"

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
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  addTeamMemberRecord,
  assignTeamToSiloRecord,
  createOperatorRecord,
  createOrgRecord,
  createSiloRecord,
  createTeamRecord,
  deleteSiloRecord,
  deleteTeamRecord,
  removeTeamFromSiloRecord,
  removeTeamMemberRecord,
  setOperatorPassword,
  type ManagementPageData,
} from "@/lib/section-data"
import { useSectionRouteState } from "@/lib/route-state"
import { sectionById } from "@/lib/sections"

const PRIMARY_SWATCH = "oklch(0.73 0.14 205)"
const PAGE_SIZE = 25

export function ManagementPage() {
  const { activeSubsection } = useSectionRouteState("management")
  const data = useLoaderData<ManagementPageData>()
  const { revalidate } = useRevalidator()

  return (
    <PageShell
      eyebrow="Management"
      title="System management"
      subsections={sectionById.management.subsections}
      activeSubsection={activeSubsection}
    >
      <ManagementContent
        activeSubsection={activeSubsection}
        data={data}
        onReload={revalidate}
      />
    </PageShell>
  )
}

function ManagementContent({ activeSubsection, data, onReload }: { activeSubsection?: string | null; data: ManagementPageData; onReload: () => void }) {
  const showOperators = !activeSubsection || activeSubsection === "operators"
  const showActivity = activeSubsection === "activity"
  const showOrgs = activeSubsection === "orgs"
  const showTeams = activeSubsection === "teams"
  const showSilos = activeSubsection === "silos"
  const adminOrgData = data.orgs !== undefined
  const orgs = data.orgs ?? []
  const teams = data.teams ?? []
  const silos = data.silos ?? []
  const defaultOrgId = orgs[0]?.id ?? ""

  const [createOperatorOpen, setCreateOperatorOpen] = useState(false)
  const [operatorSheetId, setOperatorSheetId] = useState<string | null>(null)
  const [createOrgOpen, setCreateOrgOpen] = useState(false)
  const [createTeamOpen, setCreateTeamOpen] = useState(false)
  const [deleteTeamId, setDeleteTeamId] = useState<string | null>(null)
  const [teamSheetId, setTeamSheetId] = useState<string | null>(null)
  const [createSiloOpen, setCreateSiloOpen] = useState(false)
  const [deleteSiloId, setDeleteSiloId] = useState<string | null>(null)
  const [operatorPage, setOperatorPage] = useState(0)
  const [orgPage, setOrgPage] = useState(0)
  const [teamPage, setTeamPage] = useState(0)
  const [siloPage, setSiloPage] = useState(0)
  const [activityPage, setActivityPage] = useState(0)

  const [operatorUsername, setOperatorUsername] = useState("")
  const [operatorEmail, setOperatorEmail] = useState("")
  const [operatorPasswordValue, setOperatorPasswordValue] = useState("")
  const [operatorRole, setOperatorRole] = useState<"admin" | "operator">("operator")
  const [operatorCreateError, setOperatorCreateError] = useState<string | null>(null)
  const [operatorCreateSaving, setOperatorCreateSaving] = useState(false)

  const [resetPasswordValue, setResetPasswordValue] = useState("")
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null)
  const [resetPasswordSaving, setResetPasswordSaving] = useState(false)

  const [orgName, setOrgName] = useState("")
  const [orgSlug, setOrgSlug] = useState("")
  const [orgError, setOrgError] = useState<string | null>(null)
  const [orgSaving, setOrgSaving] = useState(false)

  const [teamOrgId, setTeamOrgId] = useState("")
  const [teamName, setTeamName] = useState("")
  const [teamSlug, setTeamSlug] = useState("")
  const [teamError, setTeamError] = useState<string | null>(null)
  const [teamSaving, setTeamSaving] = useState(false)
  const [teamDeleteError, setTeamDeleteError] = useState<string | null>(null)
  const [teamDeleting, setTeamDeleting] = useState(false)
  const [teamSheetError, setTeamSheetError] = useState<string | null>(null)
  const [teamMemberUserId, setTeamMemberUserId] = useState("")
  const [teamMemberSaving, setTeamMemberSaving] = useState(false)
  const [teamMemberRemovingId, setTeamMemberRemovingId] = useState<string | null>(null)
  const [teamSiloId, setTeamSiloId] = useState("")
  const [teamSiloSaving, setTeamSiloSaving] = useState(false)
  const [teamSiloRemovingId, setTeamSiloRemovingId] = useState<string | null>(null)

  const [siloOrgId, setSiloOrgId] = useState("")
  const [siloName, setSiloName] = useState("")
  const [siloSlug, setSiloSlug] = useState("")
  const [siloError, setSiloError] = useState<string | null>(null)
  const [siloSaving, setSiloSaving] = useState(false)
  const [siloDeleteError, setSiloDeleteError] = useState<string | null>(null)
  const [siloDeleting, setSiloDeleting] = useState(false)

  const selectedOperator = data.operators.find((operator) => operator.id === operatorSheetId) ?? null
  const selectedTeam = teams.find((team) => team.id === teamSheetId) ?? null
  const deleteTeamTarget = teams.find((team) => team.id === deleteTeamId) ?? null
  const deleteSiloTarget = silos.find((silo) => silo.id === deleteSiloId) ?? null
  const selectedTeamOrg = selectedTeam ? orgs.find((org) => org.id === selectedTeam.orgId) ?? null : null
  const selectedTeamSilos = selectedTeam
    ? silos.filter((silo) => silo.orgId === selectedTeam.orgId && !selectedTeam.silos.some((entry) => entry.siloId === silo.id))
    : []

  async function run<T>(action: () => Promise<T>, onError: (message: string) => void, onFinally?: () => void) {
    try {
      await action()
    } catch (error) {
      onError(error instanceof Error ? error.message : "Request failed")
    } finally {
      onFinally?.()
    }
  }
  async function createOperator() {
    setOperatorCreateSaving(true)
    setOperatorCreateError(null)
    await run(
      async () => {
        await createOperatorRecord({ username: operatorUsername.trim(), email: operatorEmail.trim(), password: operatorPasswordValue, role: operatorRole })
        setOperatorUsername("")
        setOperatorEmail("")
        setOperatorPasswordValue("")
        setOperatorRole("operator")
        setCreateOperatorOpen(false)
        setOperatorPage(0)
        onReload()
      },
      setOperatorCreateError,
      () => setOperatorCreateSaving(false)
    )
  }

  async function resetOperatorPassword() {
    if (!selectedOperator) return
    setResetPasswordSaving(true)
    setResetPasswordError(null)
    await run(
      async () => {
        await setOperatorPassword(selectedOperator.id, { password: resetPasswordValue, mustChangePassword: true })
        setResetPasswordValue("")
        setOperatorPage(0)
        onReload()
      },
      setResetPasswordError,
      () => setResetPasswordSaving(false)
    )
  }

  async function createOrg() {
    setOrgSaving(true)
    setOrgError(null)
    await run(
      async () => {
        await createOrgRecord({ name: orgName.trim(), slug: orgSlug.trim() })
        setOrgName("")
        setOrgSlug("")
        setCreateOrgOpen(false)
        setOrgPage(0)
        onReload()
      },
      setOrgError,
      () => setOrgSaving(false)
    )
  }

  async function createTeam() {
    const orgId = teamOrgId || defaultOrgId
    if (!orgId) {
      setTeamError("Create an org first.")
      return
    }
    setTeamSaving(true)
    setTeamError(null)
    await run(
      async () => {
        await createTeamRecord(orgId, { name: teamName.trim(), slug: teamSlug.trim() })
        setTeamName("")
        setTeamSlug("")
        setTeamOrgId("")
        setCreateTeamOpen(false)
        setTeamPage(0)
        onReload()
      },
      setTeamError,
      () => setTeamSaving(false)
    )
  }

  async function destroyTeam() {
    if (!deleteTeamTarget) return
    setTeamDeleting(true)
    setTeamDeleteError(null)
    await run(
      async () => {
        await deleteTeamRecord(deleteTeamTarget.orgId, deleteTeamTarget.id)
        if (teamSheetId === deleteTeamTarget.id) setTeamSheetId(null)
        setDeleteTeamId(null)
        setTeamPage(0)
        onReload()
      },
      setTeamDeleteError,
      () => setTeamDeleting(false)
    )
  }

  async function addMember() {
    if (!selectedTeam) return
    setTeamMemberSaving(true)
    setTeamSheetError(null)
    await run(
      async () => {
        await addTeamMemberRecord(selectedTeam.orgId, selectedTeam.id, teamMemberUserId.trim())
        setTeamMemberUserId("")
        setTeamPage(0)
        onReload()
      },
      setTeamSheetError,
      () => setTeamMemberSaving(false)
    )
  }

  async function removeMember(userId: string) {
    if (!selectedTeam) return
    setTeamMemberRemovingId(userId)
    setTeamSheetError(null)
    await run(
      async () => {
        await removeTeamMemberRecord(selectedTeam.orgId, selectedTeam.id, userId)
        setTeamPage(0)
        onReload()
      },
      setTeamSheetError,
      () => setTeamMemberRemovingId(null)
    )
  }

  async function assignSilo() {
    if (!selectedTeam || !teamSiloId) return
    setTeamSiloSaving(true)
    setTeamSheetError(null)
    await run(
      async () => {
        await assignTeamToSiloRecord(selectedTeam.orgId, selectedTeam.id, teamSiloId)
        setTeamSiloId("")
        setTeamPage(0)
        onReload()
      },
      setTeamSheetError,
      () => setTeamSiloSaving(false)
    )
  }

  async function removeSilo(siloId: string) {
    if (!selectedTeam) return
    setTeamSiloRemovingId(siloId)
    setTeamSheetError(null)
    await run(
      async () => {
        await removeTeamFromSiloRecord(selectedTeam.orgId, selectedTeam.id, siloId)
        setTeamPage(0)
        onReload()
      },
      setTeamSheetError,
      () => setTeamSiloRemovingId(null)
    )
  }

  async function createSilo() {
    const orgId = siloOrgId || defaultOrgId
    if (!orgId) {
      setSiloError("Create an org first.")
      return
    }
    setSiloSaving(true)
    setSiloError(null)
    await run(
      async () => {
        await createSiloRecord(orgId, { name: siloName.trim(), slug: siloSlug.trim() })
        setSiloName("")
        setSiloSlug("")
        setSiloOrgId("")
        setCreateSiloOpen(false)
        setSiloPage(0)
        onReload()
      },
      setSiloError,
      () => setSiloSaving(false)
    )
  }

  async function destroySilo() {
    if (!deleteSiloTarget) return
    setSiloDeleting(true)
    setSiloDeleteError(null)
    await run(
      async () => {
        await deleteSiloRecord(deleteSiloTarget.orgId, deleteSiloTarget.id)
        setDeleteSiloId(null)
        setSiloPage(0)
        onReload()
      },
      setSiloDeleteError,
      () => setSiloDeleting(false)
    )
  }

  const operatorRows = pageItems(data.operators, operatorPage)
  const activityRows = pageItems(data.activity, activityPage)
  const orgRows = pageItems(orgs, orgPage)
  const teamRows = pageItems(teams, teamPage)
  const siloRows = pageItems(silos, siloPage)

  return (
    <div className="flex flex-col gap-4">
      {showOperators ? (
        <Panel title="Operators" action={<Button size="sm" onClick={() => setCreateOperatorOpen(true)}>Create operator</Button>}>
          <table className="w-full text-sm"><tbody>
            {operatorRows.length ? operatorRows.map((operator) => (
              <tr key={operator.id} className="border-b border-border last:border-b-0">
                <SwatchCell color={operator.role === "admin" ? PRIMARY_SWATCH : "transparent"} />
                <td className="px-3 py-3"><div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-medium text-foreground">{operator.username}</span><Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">{operator.role}</Badge></div><div className="mt-0.5 text-[11px] text-muted-foreground">{operator.email ?? "No email"} � {operator.localAuthEnabled ? "Local password" : "OIDC only"}</div></td>
                <td className="px-3 py-3 text-[11px] text-muted-foreground"><div>created {new Date(operator.createdAt).toLocaleDateString()}</div><div>{operator.lastLoginAt ? `last login ${new Date(operator.lastLoginAt).toLocaleString()}` : "Never signed in"}</div>{operator.mustChangePassword ? <div className="text-muted-foreground/70">Must rotate on next login</div> : null}</td>
                <td className="w-14 px-3 py-3 text-right"><Button variant="ghost" size="icon" className="size-7 rounded-none text-muted-foreground hover:text-foreground" onClick={() => { setOperatorSheetId(operator.id); setResetPasswordValue(""); setResetPasswordError(null) }}><RiArrowRightSLine className="size-4" /></Button></td>
              </tr>
            )) : <EmptyRow colSpan={4} message="No operators found." />}
          </tbody></table>
          <PanelPagination total={data.operators.length} page={operatorPage} onPageChange={setOperatorPage} />
        </Panel>
      ) : null}

      {showActivity ? (
        <Panel title="Activity log">
          <table className="w-full text-sm"><thead className="border-b border-border"><tr className="text-left text-xs font-medium text-muted-foreground"><th className="px-4 py-3">Event</th><th className="px-4 py-3">Host</th><th className="px-4 py-3">When</th></tr></thead><tbody>{activityRows.length ? activityRows.map((event) => <tr key={event.id} className="border-b border-border last:border-b-0"><td className="px-4 py-3 font-mono text-xs">{event.eventType}</td><td className="px-4 py-3 text-muted-foreground">{event.hostId ?? event.runnerId ?? "-"}</td><td className="px-4 py-3 text-muted-foreground">{new Date(event.createdAt).toLocaleString()}</td></tr>) : <EmptyRow colSpan={3} message="No activity recorded yet." />}</tbody></table>
          <PanelPagination total={data.activity.length} page={activityPage} onPageChange={setActivityPage} />
        </Panel>
      ) : null}

      {showOrgs ? (adminOrgData ? (
        <Panel title="Orgs" action={<Button size="sm" onClick={() => setCreateOrgOpen(true)}>Create org</Button>} footer={orgError}>
          <table className="w-full text-sm"><tbody>{orgRows.length ? orgRows.map((org) => { const teamCount = teams.filter((team) => team.orgId === org.id).length; const siloCount = silos.filter((silo) => silo.orgId === org.id).length; return <tr key={org.id} className="border-b border-border last:border-b-0"><SwatchCell color={PRIMARY_SWATCH} /><td className="px-3 py-3"><div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-medium text-foreground">{org.name}</span><Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">{org.slug}</Badge></div><div className="mt-0.5 text-[11px] text-muted-foreground">created {new Date(org.createdAt).toLocaleDateString()}</div></td><td className="px-3 py-3 text-[11px] text-muted-foreground">{teamCount} teams � {siloCount} silos</td></tr> }) : <EmptyRow colSpan={3} message="No orgs created yet." />}</tbody></table>
          <PanelPagination total={orgs.length} page={orgPage} onPageChange={setOrgPage} />
        </Panel>
      ) : <AdminRequiredMessage />) : null}
      {showTeams ? (adminOrgData ? (
        <Panel title="Teams" action={<Button size="sm" onClick={() => setCreateTeamOpen(true)}>Create team</Button>} footer={teamDeleteError}>
          <table className="w-full text-sm"><tbody>{teamRows.length ? teamRows.map((team) => { const org = orgs.find((entry) => entry.id === team.orgId); return <tr key={team.id} className="border-b border-border last:border-b-0"><SwatchCell color={team.members.length > 0 ? PRIMARY_SWATCH : "transparent"} /><td className="px-3 py-3"><div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-medium text-foreground">{team.name}</span><Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">{org?.slug ?? team.orgId}</Badge></div><div className="mt-0.5 text-[11px] text-muted-foreground">created {new Date(team.createdAt).toLocaleDateString()}</div></td><td className="px-3 py-3 text-[11px] text-muted-foreground">{team.members.length} members � {team.silos.length} silos</td><td className="w-24 px-3 py-3 text-right"><div className="flex items-center justify-end gap-1"><Button variant="ghost" size="icon" className="size-7 rounded-none text-muted-foreground hover:text-foreground" onClick={() => { setTeamSheetId(team.id); setTeamSheetError(null); setTeamMemberUserId(""); setTeamSiloId("") }}><RiArrowRightSLine className="size-4" /></Button><Button variant="ghost" size="icon" className="size-7 rounded-none text-muted-foreground hover:text-destructive" onClick={() => { setDeleteTeamId(team.id); setTeamDeleteError(null) }}><RiDeleteBinLine className="size-3.5" /></Button></div></td></tr> }) : <EmptyRow colSpan={4} message="No teams created yet." />}</tbody></table>
          <PanelPagination total={teams.length} page={teamPage} onPageChange={setTeamPage} />
        </Panel>
      ) : <AdminRequiredMessage />) : null}

      {showSilos ? (adminOrgData ? (
        <Panel title="Silos" action={<Button size="sm" onClick={() => setCreateSiloOpen(true)}>Create silo</Button>} footer={siloDeleteError || siloError}>
          <table className="w-full text-sm"><tbody>{siloRows.length ? siloRows.map((silo) => { const org = orgs.find((entry) => entry.id === silo.orgId); const teamCount = teams.filter((team) => team.silos.some((entry) => entry.siloId === silo.id)).length; return <tr key={silo.id} className="border-b border-border last:border-b-0"><SwatchCell color={PRIMARY_SWATCH} /><td className="px-3 py-3"><div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-medium text-foreground">{silo.name}</span><Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">{org?.slug ?? silo.orgId}</Badge></div><div className="mt-0.5 text-[11px] text-muted-foreground">{silo.slug} � created {new Date(silo.createdAt).toLocaleDateString()}</div></td><td className="px-3 py-3 text-[11px] text-muted-foreground">{teamCount} teams</td><td className="w-14 px-3 py-3 text-right"><Button variant="ghost" size="icon" className="size-7 rounded-none text-muted-foreground hover:text-destructive" onClick={() => { setDeleteSiloId(silo.id); setSiloDeleteError(null) }}><RiDeleteBinLine className="size-3.5" /></Button></td></tr> }) : <EmptyRow colSpan={4} message="No silos created yet." />}</tbody></table>
          <PanelPagination total={silos.length} page={siloPage} onPageChange={setSiloPage} />
        </Panel>
      ) : <AdminRequiredMessage />) : null}

      <Dialog open={createOperatorOpen} onOpenChange={(open) => { if (!open) setCreateOperatorOpen(false) }}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>Create operator</DialogTitle><DialogDescription>Add an operator account for the management plane.</DialogDescription></DialogHeader><div className="grid gap-4"><Field label="Username"><Input value={operatorUsername} onChange={(event) => setOperatorUsername(event.target.value)} /></Field><Field label="Email"><Input type="email" value={operatorEmail} onChange={(event) => setOperatorEmail(event.target.value)} /></Field><Field label="Initial password"><Input type="password" value={operatorPasswordValue} onChange={(event) => setOperatorPasswordValue(event.target.value)} /></Field><Field label="Role"><Select value={operatorRole} onValueChange={(value) => setOperatorRole(value === "admin" ? "admin" : "operator")}><SelectTrigger className="w-full rounded-none"><SelectValue placeholder="Select a role" /></SelectTrigger><SelectContent><SelectItem value="operator">Operator</SelectItem><SelectItem value="admin">Admin</SelectItem></SelectContent></Select></Field>{operatorCreateError ? <p className="text-sm text-destructive">{operatorCreateError}</p> : null}</div><DialogFooter><Button variant="outline" onClick={() => setCreateOperatorOpen(false)}>Cancel</Button><Button onClick={() => void createOperator()} disabled={operatorCreateSaving || !operatorUsername.trim() || !operatorEmail.trim() || !operatorPasswordValue.trim()}>{operatorCreateSaving ? "Creating..." : "Create operator"}</Button></DialogFooter></DialogContent>
      </Dialog>

      <Sheet open={Boolean(operatorSheetId)} onOpenChange={(open) => { if (!open) setOperatorSheetId(null) }}>
        <SheetContent className="w-full sm:max-w-lg"><SheetHeader><SheetTitle>{selectedOperator?.username ?? "Operator details"}</SheetTitle></SheetHeader>{selectedOperator ? <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0"><div className="grid gap-3 rounded-none border border-border bg-background p-4 text-sm"><RowPair label="Email" value={selectedOperator.email ?? "No email"} /><RowPair label="Role" value={selectedOperator.role} /><RowPair label="Auth" value={selectedOperator.localAuthEnabled ? "Local password" : "OIDC only"} /><RowPair label="Created" value={new Date(selectedOperator.createdAt).toLocaleString()} /><RowPair label="Last login" value={selectedOperator.lastLoginAt ? new Date(selectedOperator.lastLoginAt).toLocaleString() : "Never signed in"} /></div><div className="space-y-3 rounded-none border border-border bg-background p-4"><div><div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">Password reset</div><div className="text-sm text-foreground">Set a temporary password and require rotation on next login.</div></div><Field label="Temporary password"><Input type="password" value={resetPasswordValue} onChange={(event) => setResetPasswordValue(event.target.value)} /></Field>{resetPasswordError ? <p className="text-sm text-destructive">{resetPasswordError}</p> : null}<Button variant="outline" className="rounded-none" onClick={() => void resetOperatorPassword()} disabled={resetPasswordSaving || !resetPasswordValue.trim()}><RiLockPasswordLine className="size-4" />{resetPasswordSaving ? "Saving..." : "Set password"}</Button></div></div> : null}</SheetContent>
      </Sheet>

      <Dialog open={createOrgOpen} onOpenChange={(open) => { if (!open) setCreateOrgOpen(false) }}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>Create org</DialogTitle><DialogDescription>Add a top-level tenant for teams and silos.</DialogDescription></DialogHeader><div className="grid gap-4"><Field label="Name"><Input value={orgName} onChange={(event) => setOrgName(event.target.value)} /></Field><Field label="Slug"><Input value={orgSlug} onChange={(event) => setOrgSlug(event.target.value)} /></Field>{orgError ? <p className="text-sm text-destructive">{orgError}</p> : null}</div><DialogFooter><Button variant="outline" onClick={() => setCreateOrgOpen(false)}>Cancel</Button><Button onClick={() => void createOrg()} disabled={orgSaving || !orgName.trim() || !orgSlug.trim()}>{orgSaving ? "Creating..." : "Create org"}</Button></DialogFooter></DialogContent>
      </Dialog>

      <Dialog open={createTeamOpen} onOpenChange={(open) => { if (!open) setCreateTeamOpen(false) }}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>Create team</DialogTitle><DialogDescription>Create a cross-cutting group inside an org.</DialogDescription></DialogHeader><div className="grid gap-4"><Field label="Org"><Select value={teamOrgId || defaultOrgId} onValueChange={setTeamOrgId}><SelectTrigger className="w-full rounded-none"><SelectValue placeholder="Select org" /></SelectTrigger><SelectContent>{orgs.map((org) => <SelectItem key={org.id} value={org.id}>{org.name}</SelectItem>)}</SelectContent></Select></Field><Field label="Name"><Input value={teamName} onChange={(event) => setTeamName(event.target.value)} /></Field><Field label="Slug"><Input value={teamSlug} onChange={(event) => setTeamSlug(event.target.value)} /></Field>{teamError ? <p className="text-sm text-destructive">{teamError}</p> : null}</div><DialogFooter><Button variant="outline" onClick={() => setCreateTeamOpen(false)}>Cancel</Button><Button onClick={() => void createTeam()} disabled={teamSaving || !(teamOrgId || defaultOrgId) || !teamName.trim() || !teamSlug.trim()}>{teamSaving ? "Creating..." : "Create team"}</Button></DialogFooter></DialogContent>
      </Dialog>
      <Sheet open={Boolean(teamSheetId)} onOpenChange={(open) => { if (!open) setTeamSheetId(null) }}>
        <SheetContent className="w-full sm:max-w-lg"><SheetHeader><SheetTitle>{selectedTeam?.name ?? "Team details"}</SheetTitle></SheetHeader>{selectedTeam ? <div className="flex h-full flex-col gap-4 overflow-y-auto p-4 pt-0"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="rounded-none">{selectedTeamOrg?.slug ?? selectedTeam.orgId}</Badge><span className="text-sm text-muted-foreground">{selectedTeam.members.length} members � {selectedTeam.silos.length} silos</span></div><div className="space-y-3 rounded-none border border-border bg-background p-4"><div><div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">Members</div><div className="text-sm text-foreground">Team membership</div></div>{selectedTeam.members.length ? selectedTeam.members.map((member) => <InlineItem key={member.userId} label={member.userId} busy={teamMemberRemovingId === member.userId} onRemove={() => void removeMember(member.userId)} />) : <div className="text-sm text-muted-foreground">No members assigned yet.</div>}<div className="grid gap-3 md:grid-cols-[1fr_auto]"><Input placeholder="User ID" value={teamMemberUserId} onChange={(event) => setTeamMemberUserId(event.target.value)} /><Button variant="outline" className="rounded-none" disabled={teamMemberSaving || !teamMemberUserId.trim()} onClick={() => void addMember()}>{teamMemberSaving ? "Adding..." : "Add member"}</Button></div></div><div className="space-y-3 rounded-none border border-border bg-background p-4"><div><div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">Silos</div><div className="text-sm text-foreground">Silo assignments</div></div>{selectedTeam.silos.length ? selectedTeam.silos.map((assignment) => { const silo = silos.find((entry) => entry.id === assignment.siloId); return <InlineItem key={assignment.siloId} label={silo?.name ?? assignment.siloId} badge={silo?.slug ?? assignment.siloId} busy={teamSiloRemovingId === assignment.siloId} onRemove={() => void removeSilo(assignment.siloId)} /> }) : <div className="text-sm text-muted-foreground">No silos assigned yet.</div>}<div className="grid gap-3 md:grid-cols-[1fr_auto]"><Select value={teamSiloId} onValueChange={setTeamSiloId}><SelectTrigger className="w-full rounded-none"><SelectValue placeholder="Assign a silo" /></SelectTrigger><SelectContent>{selectedTeamSilos.map((silo) => <SelectItem key={silo.id} value={silo.id}>{silo.name}</SelectItem>)}</SelectContent></Select><Button variant="outline" className="rounded-none" disabled={teamSiloSaving || !teamSiloId} onClick={() => void assignSilo()}>{teamSiloSaving ? "Assigning..." : "Assign to silo"}</Button></div></div>{teamSheetError ? <p className="text-sm text-destructive">{teamSheetError}</p> : null}</div> : null}</SheetContent>
      </Sheet>

      <Dialog open={Boolean(deleteTeamId)} onOpenChange={(open) => !open && setDeleteTeamId(null)}>
        <DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Delete team</DialogTitle></DialogHeader><div className="text-sm text-muted-foreground"><div className="text-foreground">{deleteTeamTarget?.name ?? "Selected team"}</div><p>This action cannot be undone.</p></div><DialogFooter><Button variant="outline" onClick={() => setDeleteTeamId(null)}>Cancel</Button><Button variant="destructive" onClick={() => void destroyTeam()} disabled={teamDeleting}>{teamDeleting ? "Deleting..." : "Delete"}</Button></DialogFooter></DialogContent>
      </Dialog>

      <Dialog open={createSiloOpen} onOpenChange={(open) => { if (!open) setCreateSiloOpen(false) }}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>Create silo</DialogTitle><DialogDescription>Create a department-scoped silo inside an org.</DialogDescription></DialogHeader><div className="grid gap-4"><Field label="Org"><Select value={siloOrgId || defaultOrgId} onValueChange={setSiloOrgId}><SelectTrigger className="w-full rounded-none"><SelectValue placeholder="Select org" /></SelectTrigger><SelectContent>{orgs.map((org) => <SelectItem key={org.id} value={org.id}>{org.name}</SelectItem>)}</SelectContent></Select></Field><Field label="Name"><Input value={siloName} onChange={(event) => setSiloName(event.target.value)} /></Field><Field label="Slug"><Input value={siloSlug} onChange={(event) => setSiloSlug(event.target.value)} /></Field>{siloError ? <p className="text-sm text-destructive">{siloError}</p> : null}</div><DialogFooter><Button variant="outline" onClick={() => setCreateSiloOpen(false)}>Cancel</Button><Button onClick={() => void createSilo()} disabled={siloSaving || !(siloOrgId || defaultOrgId) || !siloName.trim() || !siloSlug.trim()}>{siloSaving ? "Creating..." : "Create silo"}</Button></DialogFooter></DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteSiloId)} onOpenChange={(open) => !open && setDeleteSiloId(null)}>
        <DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Delete silo</DialogTitle></DialogHeader><div className="text-sm text-muted-foreground"><div className="text-foreground">{deleteSiloTarget?.name ?? "Selected silo"}</div><p>This action cannot be undone.</p></div><DialogFooter><Button variant="outline" onClick={() => setDeleteSiloId(null)}>Cancel</Button><Button variant="destructive" onClick={() => void destroySilo()} disabled={siloDeleting}>{siloDeleting ? "Deleting..." : "Delete"}</Button></DialogFooter></DialogContent>
      </Dialog>
    </div>
  )
}

function pageItems<T>(items: T[], page: number) {
  return items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
}

function Panel({ title, action, footer, children }: { title: string; action?: ReactNode; footer?: string | null; children: ReactNode }) {
  return <section className="overflow-hidden rounded-none border border-border bg-background"><div className="flex items-center justify-between border-b border-border px-6 py-4"><div className="text-lg font-semibold text-foreground">{title}</div>{action}</div>{children}{footer ? <div className="border-t border-border px-4 py-3 text-sm text-destructive">{footer}</div> : null}</section>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>
}

function SwatchCell({ color }: { color: string }) {
  return <td className="w-1 p-0"><div className="h-full min-h-[3.25rem] w-1" style={{ backgroundColor: color }} /></td>
}

function EmptyRow({ colSpan, message }: { colSpan: number; message: string }) {
  return <tr><td colSpan={colSpan} className="py-10 text-center text-sm text-muted-foreground">{message}</td></tr>
}

function InlineItem({ label, badge, busy, onRemove }: { label: string; badge?: string; busy?: boolean; onRemove: () => void }) {
  return <div className="flex items-center justify-between gap-3 rounded-none border border-border bg-background px-3 py-2 text-sm"><div className="flex flex-wrap items-center gap-1.5"><span className="text-foreground">{label}</span>{badge ? <Badge variant="outline" className="rounded-none px-1.5 py-0 font-mono text-xs text-muted-foreground">{badge}</Badge> : null}</div><Button variant="ghost" size="sm" className="rounded-none text-muted-foreground hover:text-destructive" disabled={busy} onClick={onRemove}>Remove</Button></div>
}

function PanelPagination({ total, page, onPageChange }: { total: number; page: number; onPageChange: (page: number) => void }) {
  if (total <= PAGE_SIZE) return null
  const pageCount = Math.ceil(total / PAGE_SIZE)
  return <div className="border-t border-border px-4 py-3"><Pagination><PaginationContent><PaginationItem><PaginationPrevious href="#" onClick={(event) => { event.preventDefault(); if (page > 0) onPageChange(page - 1) }} /></PaginationItem>{Array.from({ length: pageCount }, (_, index) => <PaginationItem key={index}><PaginationLink href="#" isActive={index === page} onClick={(event) => { event.preventDefault(); onPageChange(index) }}>{index + 1}</PaginationLink></PaginationItem>)}<PaginationItem><PaginationNext href="#" onClick={(event) => { event.preventDefault(); if (page < pageCount - 1) onPageChange(page + 1) }} /></PaginationItem></PaginationContent></Pagination></div>
}

function RowPair({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-3"><span>{label}</span><span className="text-right text-foreground">{value}</span></div>
}

function AdminRequiredMessage() {
  return <div className="rounded-none border border-border bg-background p-6 text-sm text-muted-foreground">Admin access required.</div>
}
