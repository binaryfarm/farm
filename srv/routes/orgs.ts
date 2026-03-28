import {
  addTeamMember,
  assignTeamToSilo,
  createOrg,
  createSilo,
  createTeam,
  deleteSilo,
  deleteTeam,
  getOrg,
  getSilo,
  getTeam,
  listOrgs,
  listSilos,
  listTeamMembers,
  listTeams,
  listTeamSilos,
  removeTeamFromSilo,
  removeTeamMember,
} from "../db/db"
import { ensureOperator } from "../auth/session"
import type { AppContext, RouteMap, RoutedRequest } from "./types"
import { FORBIDDEN, UNAUTHORIZED } from "srv/auth/response"

function orgNotFound() {
  return Response.json({ ok: false, error: "Org not found" }, { status: 404 })
}

function siloNotFound() {
  return Response.json({ ok: false, error: "Silo not found" }, { status: 404 })
}

function teamNotFound() {
  return Response.json({ ok: false, error: "Team not found" }, { status: 404 })
}

function requireAdmin(request: Request, ctx: AppContext) {
  if (!ensureOperator(request)) {
    return UNAUTHORIZED()
  }

  if (!ctx.isAdminOperator(request)) {
    return FORBIDDEN("Admin access required")
  }

  return null
}

function orgMatchesPath(orgId: string) {
  const org = getOrg(orgId)
  return org ?? null
}

function siloMatchesOrg(orgId: string, siloId: string) {
  const silo = getSilo(siloId)
  if (!silo || silo.org_id !== orgId) {
    return null
  }
  return silo
}

function teamMatchesOrg(orgId: string, teamId: string) {
  const team = getTeam(teamId)
  if (!team || team.org_id !== orgId) {
    return null
  }
  return team
}

export function registerOrgsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/silos"] = {
    GET: (request: Request) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const silos = listOrgs().flatMap((org) => listSilos(org.id))
      return Response.json({ silos })
    },
  }

  app["/api/orgs"] = {
    GET: (request: Request) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      return Response.json({ orgs: listOrgs() })
    },
    POST: async (request: Request) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      try {
        const body = (await request.json()) as {
          name?: string
          slug?: string
        }
        const name = body.name?.trim() || ""
        const slug = body.slug?.trim() || ""

        if (!name || !slug) {
          return Response.json(
            { ok: false, error: "name and slug are required" },
            { status: 400 }
          )
        }

        const org = createOrg({ name, slug })
        return Response.json({ ok: true, org })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create org",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/orgs/:orgId/silos"] = {
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      return Response.json({ silos: listSilos(org.id) })
    },
    POST: async (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      try {
        const body = (await request.json()) as {
          name?: string
          slug?: string
        }
        const name = body.name?.trim() || ""
        const slug = body.slug?.trim() || ""

        if (!name || !slug) {
          return Response.json(
            { ok: false, error: "name and slug are required" },
            { status: 400 }
          )
        }

        const silo = createSilo({ orgId: org.id, name, slug })
        return Response.json({ ok: true, silo })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create silo",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/orgs/:orgId/silos/:siloId"] = {
    DELETE: (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const silo = siloMatchesOrg(org.id, request.params.siloId)
      if (!silo) {
        return siloNotFound()
      }

      deleteSilo(silo.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/orgs/:orgId/teams"] = {
    GET: (request: RoutedRequest) => {
      if (!ensureOperator(request)) {
        return UNAUTHORIZED()
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      return Response.json({
        teams: listTeams(org.id).map((team) => ({
          ...team,
          members: listTeamMembers(team.id),
          silos: listTeamSilos(team.id),
        })),
      })
    },
    POST: async (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      try {
        const body = (await request.json()) as {
          name?: string
          slug?: string
        }
        const name = body.name?.trim() || ""
        const slug = body.slug?.trim() || ""

        if (!name || !slug) {
          return Response.json(
            { ok: false, error: "name and slug are required" },
            { status: 400 }
          )
        }

        const team = createTeam({ orgId: org.id, name, slug })
        return Response.json({ ok: true, team })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to create team",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/orgs/:orgId/teams/:teamId"] = {
    DELETE: (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      deleteTeam(team.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/orgs/:orgId/teams/:teamId/members"] = {
    POST: async (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      try {
        const body = (await request.json()) as {
          userId?: string
        }
        const userId = body.userId?.trim() || ""

        if (!userId) {
          return Response.json(
            { ok: false, error: "userId is required" },
            { status: 400 }
          )
        }

        addTeamMember(team.id, userId)
        return Response.json({ ok: true })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error ? error.message : "Unable to add member",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/orgs/:orgId/teams/:teamId/members/:userId"] = {
    DELETE: (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      removeTeamMember(team.id, request.params.userId)
      return Response.json({ ok: true })
    },
  }

  app["/api/orgs/:orgId/teams/:teamId/silos"] = {
    POST: async (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      try {
        const body = (await request.json()) as {
          siloId?: string
        }
        const siloId = body.siloId?.trim() || ""

        if (!siloId) {
          return Response.json(
            { ok: false, error: "siloId is required" },
            { status: 400 }
          )
        }

        const silo = siloMatchesOrg(org.id, siloId)
        if (!silo) {
          return siloNotFound()
        }

        assignTeamToSilo(team.id, silo.id)
        return Response.json({ ok: true })
      } catch (error) {
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Unable to assign team to silo",
          },
          { status: 400 }
        )
      }
    },
  }

  app["/api/orgs/:orgId/teams/:teamId/silos/:siloId"] = {
    DELETE: (request: RoutedRequest) => {
      const auth = requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      const silo = siloMatchesOrg(org.id, request.params.siloId)
      if (!silo) {
        return siloNotFound()
      }

      removeTeamFromSilo(team.id, silo.id)
      return Response.json({ ok: true })
    },
  }
}
