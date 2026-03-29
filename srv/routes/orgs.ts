import {
  orgRepository,
  siloRepository,
  teamRepository,
} from "../db/orgs"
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

async function requireAdmin(request: Request, ctx: AppContext) {
  if (!(await ensureOperator(request))) {
    return UNAUTHORIZED()
  }

  if (!(await ctx.isAdminOperator(request))) {
    return FORBIDDEN("Admin access required")
  }

  return null
}

async function orgMatchesPath(orgId: string) {
  const org = await orgRepository.get(orgId)
  return org ?? null
}

async function siloMatchesOrg(orgId: string, siloId: string) {
  const silo = await siloRepository.get(siloId)
  if (!silo || silo.org_id !== orgId) {
    return null
  }
  return silo
}

async function teamMatchesOrg(orgId: string, teamId: string) {
  const team = await teamRepository.get(teamId)
  if (!team || team.org_id !== orgId) {
    return null
  }
  return team
}

export function registerOrgsRoutes(app: RouteMap, ctx: AppContext) {
  app["/api/silos"] = {
    GET: async (request: Request) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const orgs = await orgRepository.list()
      const silos = (await Promise.all(orgs.map((org: (typeof orgs)[number]) => siloRepository.findByOrg(org.id)))).flat()
      return Response.json({ silos })
    },
  }

  app["/api/orgs"] = {
    GET: async (request: Request) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      return Response.json({ orgs: await orgRepository.list() })
    },
    POST: async (request: Request) => {
      const auth = await requireAdmin(request, ctx)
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

        const org = await orgRepository.create({ name, slug })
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
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      return Response.json({ silos: await siloRepository.findByOrg(org.id) })
    },
    POST: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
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

        const silo = await siloRepository.create({ orgId: org.id, name, slug })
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
    DELETE: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const silo = await siloMatchesOrg(org.id, request.params.siloId)
      if (!silo) {
        return siloNotFound()
      }

      await siloRepository.remove(silo.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/orgs/:orgId/teams"] = {
    GET: async (request: RoutedRequest) => {
      if (!(await ensureOperator(request))) {
        return UNAUTHORIZED()
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const teams = await teamRepository.listByOrg(org.id)
      return Response.json({
        teams: await Promise.all(teams.map(async (team: (typeof teams)[number]) => ({
          ...team,
          members: await teamRepository.listMembers(team.id),
          silos: await teamRepository.listSilos(team.id),
        }))),
      })
    },
    POST: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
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

        const team = await teamRepository.create({ orgId: org.id, name, slug })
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
    DELETE: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = await teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      await teamRepository.remove(team.id)
      return Response.json({ ok: true })
    },
  }

  app["/api/orgs/:orgId/teams/:teamId/members"] = {
    POST: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = await teamMatchesOrg(org.id, request.params.teamId)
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

        await teamRepository.addMember(team.id, userId)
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
    DELETE: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = await teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      await teamRepository.removeMember(team.id, request.params.userId)
      return Response.json({ ok: true })
    },
  }

  app["/api/orgs/:orgId/teams/:teamId/silos"] = {
    POST: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = await teamMatchesOrg(org.id, request.params.teamId)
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

        const silo = await siloMatchesOrg(org.id, siloId)
        if (!silo) {
          return siloNotFound()
        }

        await teamRepository.assignToSilo(team.id, silo.id)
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
    DELETE: async (request: RoutedRequest) => {
      const auth = await requireAdmin(request, ctx)
      if (auth) {
        return auth
      }

      const org = await orgMatchesPath(request.params.orgId)
      if (!org) {
        return orgNotFound()
      }

      const team = await teamMatchesOrg(org.id, request.params.teamId)
      if (!team) {
        return teamNotFound()
      }

      const silo = await siloMatchesOrg(org.id, request.params.siloId)
      if (!silo) {
        return siloNotFound()
      }

      await teamRepository.removeFromSilo(team.id, silo.id)
      return Response.json({ ok: true })
    },
  }
}
