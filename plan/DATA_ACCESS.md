# Data Access Plan

Binary Farm has now crossed the first major DAL migration threshold.

What started as a plan to stop growing `srv/db/db.ts` into a procedural warehouse has been carried through into a working domain-oriented data access layer built on Bun SQL.

This document now serves two purposes:

- record the architecture we have already landed
- capture the next refinement pass needed to make the DAL both performant and low-context

## Why We Changed Direction

The old `srv/db/db.ts` shape was doing too many jobs at once:

- database bootstrap
- migrations
- startup repair / backfill logic
- row typing
- prepared statements
- CRUD operations
- domain-specific query logic
- history / reconciliation helpers

That was workable early on, but it created slop:

- one file owned too much unrelated behavior
- domain boundaries were blurry
- simple CRUD required repetitive boilerplate
- domain-specific logic got buried next to unrelated SQL
- refactors had too much blast radius

## What We Have Now

The new direction is a lightweight Bun-native DAL based on:

- `Model`
- `Repository<TModel>`

This is intentionally a poor man’s ActiveRecord pattern, not a full ORM.

It gives us:

- explicit model contracts
- explicit table names
- shared CRUD behavior
- domain repositories for custom query logic
- a realistic path across Bun-supported SQL runtimes

## Completed Work

The migration is no longer hypothetical. We have completed the structural migration.

### Common Layer

Implemented:

- `srv/db/common/Model.ts`
- `srv/db/common/Repository.ts`
- `srv/db/common/index.ts`

Current common-layer behavior:

- model-driven table name via `__tablename__`
- generic CRUD base
- Bun SQL-backed exact-match filtering
- `sql` fragment-based dynamic query composition

### Domain Repositories

The following domains have been migrated out of the old monolithic `db.ts` shape:

- `srv/db/orgs.ts`
- `srv/db/users.ts`
- `srv/db/apps.ts`
- `srv/db/stacks.ts`
- `srv/db/system.ts`
- `srv/db/hosts.ts`
- `srv/db/models.ts`
- `srv/db/secrets.ts`
- `srv/db/activity.ts`

That means the domain-oriented DAL now covers:

- orgs
- teams
- silos
- operators
- sessions
- managed apps
- managed stacks
- stack definitions
- stack history
- hosts
- runners
- managed models
- secrets
- control plane state
- activity reads

### `db.ts` Responsibility Split

`srv/db/db.ts` has been reduced back toward its intended role.

It now primarily owns:

- database connection initialization
- migrations
- bootstrap / repair logic
- repository initialization wiring
- activity write sink re-export
- a small number of remaining shared helpers like `computeStackDraftStatus`

It is no longer the place where all domain SQL lives.

### Route Integration

Routes have been updated to call domain repositories directly rather than routing most access through `db.ts`.

The delegating wrapper phase was useful during migration, but routes now mostly bypass it.

### Async Boundary Migration

We also completed the larger async migration from old `bun:sqlite` prepared-statement style access to async Bun SQL usage.

This required propagating `await` through:

- repositories
- auth/session/security
- route handlers
- runtime/state helpers
- app startup wiring
- registry/storage code
- websocket runner handling

`bunx tsc --noEmit` now passes cleanly with that async boundary fully crossed.

## Core Pattern

### Model

All persisted models inherit from `srv/db/common/Model.ts`.

Current responsibilities:

- declare `id`
- optionally carry `created_at`
- optionally carry `updated_at`
- declare `__tablename__`

The model owns table identity so we never depend on pluralization or naming guesses.

Example direction:

```ts
class Org extends Model {
  __tablename__ = "orgs"
  name: string
  slug: string
}
```

### Repository

All repositories build on `srv/db/common/Repository.ts`.

Current responsibilities:

- derive table name from the model’s `__tablename__`
- strip `__tablename__` before SQL operations
- provide generic:
  - `findMany`
  - `findOne`
  - `insert`
  - `update`
  - `delete`
  - `count`
  - `exists`

Internally it follows Bun SQL patterns:

- `sql(object)` for inserts
- `sql(object)` for updates
- SQL fragments for conditional `WHERE`
- `IN ${sql(array)}` for list filters

## Important Lessons We Now Know

### Base `Model` must stay dumb

This was confirmed during the migration:

- the base `Model` does not know a domain model’s full persisted property set
- it does not know which fields are virtual
- it does not know which fields need normalization
- it does not know which fields need JSON serialization

So the base model should not try to become smart persistence logic.

That means:

- no “magic persist self” behavior on `Model`
- no hidden field inference in the base class
- no pretending the base type can safely generate SQL payloads by itself

### Repositories own persistence mapping

The safe rule is:

- models define shape
- repositories define persisted row mapping
- shared utilities may help clean payloads
- domain repositories stay responsible for knowing what is actually written

This matters especially for:

- JSON fields
- encrypted fields
- derived values
- nullable foreign keys
- timestamps
- history snapshots

### Utility singleton, not clever base model

If we add more Bun SQL object-helper ergonomics, it should come from a typed utility singleton or helper, not from magical behavior pushed into the base model.

Good direction:

- repo builds a typed persisted object
- helper strips meta fields like `__tablename__`
- helper returns SQL-safe object payload
- repository decides which keys are valid for insert or update

Bad direction:

- base `Model` trying to auto-discover full persistence behavior

## Why Bun SQL Still Matters More

The migration was necessary, but we are not yet fully taking advantage of Bun SQL’s best ergonomics.

Bun gives us useful patterns like:

### Object insert helpers

```ts
const [row] = await sql`
  INSERT INTO users ${sql(userData)}
  RETURNING *
`
```

### Bulk insert helpers

```ts
await sql`INSERT INTO users ${sql(users)}`
```

### Object update helpers

```ts
await sql`UPDATE users SET ${sql(user, "name", "email")} WHERE id = ${user.id}`
await sql`UPDATE users SET ${sql(user)} WHERE id = ${user.id}`
```

These patterns are the next major improvement opportunity.

## What Still Needs Work

The DAL migration is complete, but the refinement pass is not.

### 1. Reduce manual update boilerplate

Many repositories still have “ported from prepared statements” energy:

- explicit full-column `UPDATE` statements
- repetitive re-stating of all persisted fields
- manual rehydration of full rows just to write a patch

This works, but it is higher context than it needs to be.

The next pass should aggressively simplify:

- inserts via `sql(object)`
- updates via `sql(patch)` or `sql(patch, ...keys)`
- bulk inserts via `sql(array)`

### 2. Introduce explicit persistence payload builders

We should add a shared utility pattern for:

- stripping `__tablename__`
- avoiding accidental meta-field writes
- selecting explicit persisted keys

But keep mapping explicit per repository.

Likely direction:

- repository builds a plain persisted payload
- utility returns SQL-safe object payload
- repository still owns normalization and serialization

### 3. Normalize JSON and encrypted field handling

Repositories with JSON or encrypted fields still contain a lot of repetitive persistence code.

That is expected, but now we can standardize the approach.

Main areas:

- `srv/db/apps.ts`
- `srv/db/stacks.ts`
- `srv/db/hosts.ts`
- `srv/db/secrets.ts`
- `srv/db/models.ts`

The goal is not to hide complexity, but to make it more consistent and easier to scan.

### 4. Lower repository context cost

A good DAL should be readable in small slices.

Right now some repositories still require too much local context because:

- SQL statements are verbose
- normalization is mixed tightly with mutation code
- updates repeat the entire persisted record shape

The next pass should aim for:

- smaller persistence helpers
- clearer “build payload, then persist” flow
- less duplication between create/update/deploy-style mutations

### 5. Keep performance honest

Low-context does not mean abstraction-heavy.

We still want:

- explicit SQL
- clear ownership
- no full ORM
- no relation-magic
- no hidden query generation

Performance-minded goals:

- keep Bun SQL direct
- avoid unnecessary re-reads when a lightweight mutation payload is enough
- use bulk insert helpers where appropriate
- preserve explicit query paths for joins, histories, and reconciliation work

## `db.ts` End State

`srv/db/db.ts` should remain the composition root for data access.

Its intended responsibilities:

- initialize the database connection
- run migrations
- run bootstrap / repair / backfill logic
- initialize domain repositories
- export a minimal shared surface where needed

It should not drift back into being the place where all domain SQL lives.

## Domain Layout

Current structure:

- `srv/db/common/`
  - `Model.ts`
  - `Repository.ts`
  - `index.ts`
- `srv/db/activity.ts`
- `srv/db/apps.ts`
- `srv/db/hosts.ts`
- `srv/db/models.ts`
- `srv/db/orgs.ts`
- `srv/db/secrets.ts`
- `srv/db/stacks.ts`
- `srv/db/system.ts`
- `srv/db/users.ts`

This structure is now real, not aspirational.

## Migration Rules Going Forward

### Keep generic CRUD generic

Use `Repository<TModel>` for:

- insert a record
- update a record by exact-match filter
- delete by exact-match filter
- fetch by exact-match filter
- count / existence checks

### Keep complex SQL explicit

Do not force rich domain behavior through the generic repository.

These should remain custom repository methods:

- joins
- silo filters
- stack history queries
- deployment snapshot logic
- reconciliation helpers
- timeline / audit queries
- cross-domain summary queries

The rule is still simple:

- boring CRUD goes into the base repository
- real business queries stay explicit in domain repositories

## Non-Goals

This is still not a plan to introduce:

- a full ORM
- automatic relation loading
- decorators
- schema inference magic
- naming convention magic
- hidden query generation

The point is not abstraction for its own sake.

The point is:

- explicit models
- explicit repositories
- shared CRUD where it helps
- clear domain ownership
- Bun-native SQL ergonomics where they genuinely reduce context

## Success Criteria

This plan is successful when:

- `db.ts` stays mostly bootstrap and wiring
- domains own their own repositories
- simple CRUD stops requiring repetitive statement boilerplate
- Bun SQL object helpers are used where they clearly reduce noise
- persistence mapping stays explicit at the repository layer
- complex domain queries remain readable and local
- swapping Bun SQL backends stays realistic without rewriting domain contracts
- the DAL becomes both lower-context and easier to optimize

## Current Status

Current status:

- structural DAL migration complete
- async Bun SQL migration complete
- route integration complete
- typecheck clean

Next refinement pass:

- reduce manual insert/update repetition
- introduce typed persistence payload utilities
- standardize JSON/encrypted field persistence patterns
- adopt Bun SQL object and array helpers more aggressively
- keep the base `Model` intentionally dumb
