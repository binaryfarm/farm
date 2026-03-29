import type { SQL } from "bun"

import { hydrateModel, hydrateModels, Model, persistedPayload, Repository } from "./common"

export class Org extends Model {
  id: string
  name: string
  slug: string
  created_at: number
  updated_at: number

  constructor() {
    super("orgs")
    this.id = ""
    this.name = ""
    this.slug = ""
    this.created_at = 0
    this.updated_at = 0
  }
}

export class Team extends Model {
  id: string
  org_id: string
  name: string
  slug: string
  created_at: number
  updated_at: number

  constructor() {
    super("teams")
    this.id = ""
    this.org_id = ""
    this.name = ""
    this.slug = ""
    this.created_at = 0
    this.updated_at = 0
  }
}

export class Silo extends Model {
  id: string
  org_id: string
  name: string
  slug: string
  created_at: number
  updated_at: number

  constructor() {
    super("silos")
    this.id = ""
    this.org_id = ""
    this.name = ""
    this.slug = ""
    this.created_at = 0
    this.updated_at = 0
  }
}

function nextOrgId(name: string) {
  return `org-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function nextSiloId(name: string) {
  return `silo-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function nextTeamId(name: string) {
  return `team-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "item"}-${crypto.randomUUID().slice(0, 8)}`
}

function toPersistedOrg(input: {
  id: string
  name: string
  slug: string
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    name: input.name,
    slug: input.slug,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toPersistedTeam(input: {
  id: string
  orgId: string
  name: string
  slug: string
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    org_id: input.orgId,
    name: input.name,
    slug: input.slug,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

function toPersistedSilo(input: {
  id: string
  orgId: string
  name: string
  slug: string
  createdAt?: number
  updatedAt: number
}) {
  return persistedPayload.from({
    id: input.id,
    org_id: input.orgId,
    name: input.name,
    slug: input.slug,
    created_at: input.createdAt,
    updated_at: input.updatedAt,
  })
}

export class OrgRepository extends Repository<Org> {
  constructor(sql: SQL) {
    super(sql, new Org())
  }

  async list() {
    return hydrateModels(this.model, await this.sql<Org[]>`
      SELECT id, name, slug, created_at, updated_at
      FROM orgs
      ORDER BY name, id
    `)
  }

  async get(id: string) {
    const [row] = await this.sql<Org[]>`
      SELECT id, name, slug, created_at, updated_at
      FROM orgs
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async create(input: { name: string; slug: string }) {
    const now = Date.now()
    const name = input.name.trim()
    const slug = input.slug.trim()
    const id = nextOrgId(name)
    const row = toPersistedOrg({
      id,
      name,
      slug,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO orgs ${this.sql(row)}
    `
    return await this.get(id)
  }

  async findBySlug(slug: string) {
    const [row] = await this.sql<Org[]>`
      SELECT id, name, slug, created_at, updated_at
      FROM orgs
      WHERE slug = ${slug.trim()}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async findWithTeams(id: string) {
    const org = await this.get(id)
    if (!org) {
      return null
    }

    const teams = hydrateModels(new Team(), await this.sql<Team[]>`
      SELECT id, org_id, name, slug, created_at, updated_at
      FROM teams
      WHERE org_id = ${id}
      ORDER BY name, id
    `)

    return {
      ...org,
      teams,
    }
  }
}

export class TeamRepository extends Repository<Team> {
  constructor(sql: SQL) {
    super(sql, new Team())
  }

  async listByOrg(orgId: string) {
    return hydrateModels(this.model, await this.sql<Team[]>`
      SELECT id, org_id, name, slug, created_at, updated_at
      FROM teams
      WHERE org_id = ${orgId}
      ORDER BY name, id
    `)
  }

  async get(id: string) {
    const [row] = await this.sql<Team[]>`
      SELECT id, org_id, name, slug, created_at, updated_at
      FROM teams
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async create(input: { orgId: string; name: string; slug: string }) {
    const now = Date.now()
    const name = input.name.trim()
    const slug = input.slug.trim()
    const id = nextTeamId(name)
    const row = toPersistedTeam({
      id,
      orgId: input.orgId,
      name,
      slug,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO teams ${this.sql(row)}
    `
    return await this.get(id)
  }

  async remove(id: string) {
    await this.sql`
      DELETE FROM teams
      WHERE id = ${id}
    `
  }

  async findBySilo(siloId: string) {
    return hydrateModels(this.model, await this.sql<Team[]>`
      SELECT teams.id, teams.org_id, teams.name, teams.slug, teams.created_at, teams.updated_at
      FROM teams
      INNER JOIN team_silos ON team_silos.team_id = teams.id
      WHERE team_silos.silo_id = ${siloId}
      ORDER BY teams.name, teams.id
    `)
  }

  async findByOperator(userId: string) {
    return hydrateModels(this.model, await this.sql<Team[]>`
      SELECT teams.id, teams.org_id, teams.name, teams.slug, teams.created_at, teams.updated_at
      FROM teams
      INNER JOIN team_members ON team_members.team_id = teams.id
      WHERE team_members.user_id = ${userId}
      ORDER BY teams.name, teams.id
    `)
  }

  async addMember(teamId: string, userId: string) {
    await this.sql`
      INSERT OR IGNORE INTO team_members (team_id, user_id, joined_at)
      VALUES (${teamId}, ${userId}, ${Date.now()})
    `
  }

  async removeMember(teamId: string, userId: string) {
    await this.sql`
      DELETE FROM team_members
      WHERE team_id = ${teamId} AND user_id = ${userId}
    `
  }

  async listMembers(teamId: string) {
    const rows = await this.sql<Array<{ user_id: string }>>`
      SELECT user_id
      FROM team_members
      WHERE team_id = ${teamId}
      ORDER BY user_id
    `
    return rows.map((row) => row.user_id)
  }

  async assignToSilo(teamId: string, siloId: string) {
    await this.sql`
      INSERT OR IGNORE INTO team_silos (team_id, silo_id, assigned_at)
      VALUES (${teamId}, ${siloId}, ${Date.now()})
    `
  }

  async removeFromSilo(teamId: string, siloId: string) {
    await this.sql`
      DELETE FROM team_silos
      WHERE team_id = ${teamId} AND silo_id = ${siloId}
    `
  }

  async listSilos(teamId: string) {
    const rows = await this.sql<Array<{ silo_id: string }>>`
      SELECT silo_id
      FROM team_silos
      WHERE team_id = ${teamId}
      ORDER BY silo_id
    `
    return rows.map((row) => row.silo_id)
  }

  async listOperatorTeams(userId: string) {
    const rows = await this.sql<Array<{ team_id: string }>>`
      SELECT team_id
      FROM team_members
      WHERE user_id = ${userId}
    `
    return rows.map((row) => row.team_id)
  }
}

export class SiloRepository extends Repository<Silo> {
  constructor(sql: SQL) {
    super(sql, new Silo())
  }

  async findByOrg(orgId: string) {
    return hydrateModels(this.model, await this.sql<Silo[]>`
      SELECT id, org_id, name, slug, created_at, updated_at
      FROM silos
      WHERE org_id = ${orgId}
      ORDER BY name, id
    `)
  }

  async get(id: string) {
    const [row] = await this.sql<Silo[]>`
      SELECT id, org_id, name, slug, created_at, updated_at
      FROM silos
      WHERE id = ${id}
      LIMIT 1
    `
    return hydrateModel(this.model, row ?? null)
  }

  async create(input: { orgId: string; name: string; slug: string }) {
    const now = Date.now()
    const name = input.name.trim()
    const slug = input.slug.trim()
    const id = nextSiloId(name)
    const row = toPersistedSilo({
      id,
      orgId: input.orgId,
      name,
      slug,
      createdAt: now,
      updatedAt: now,
    })
    await this.sql`
      INSERT INTO silos ${this.sql(row)}
    `
    return await this.get(id)
  }

  async remove(id: string) {
    await this.sql`
      DELETE FROM silos
      WHERE id = ${id}
    `
  }

  async findByTeam(teamId: string) {
    return hydrateModels(this.model, await this.sql<Silo[]>`
      SELECT silos.id, silos.org_id, silos.name, silos.slug, silos.created_at, silos.updated_at
      FROM silos
      INNER JOIN team_silos ON team_silos.silo_id = silos.id
      WHERE team_silos.team_id = ${teamId}
      ORDER BY silos.name, silos.id
    `)
  }

  async findByUser(userId: string) {
    return await this.sql<Array<{ id: string; name: string; slug: string }>>`
      SELECT DISTINCT silos.id, silos.name, silos.slug
      FROM team_members
      INNER JOIN team_silos ON team_silos.team_id = team_members.team_id
      INNER JOIN silos ON silos.id = team_silos.silo_id
      WHERE team_members.user_id = ${userId}
      ORDER BY silos.name
    `
  }
}

export let orgRepository: OrgRepository
export let teamRepository: TeamRepository
export let siloRepository: SiloRepository

export function initializeOrgRepositories(sql: SQL) {
  orgRepository = new OrgRepository(sql)
  teamRepository = new TeamRepository(sql)
  siloRepository = new SiloRepository(sql)
}
