# Data Access Plan

Binary Farm is outgrowing the current `srv/db/db.ts` pattern.

Right now, `db.ts` is doing too many jobs at once:

- database bootstrap
- migrations
- startup repair / backfill logic
- row typing
- prepared statements
- CRUD operations
- domain-specific query logic
- history / reconciliation helpers

That was workable early on, but it is now creating slop:

- one file owns too much unrelated behavior
- domain boundaries are blurry
- simple CRUD requires repetitive boilerplate
- richer domain behavior gets buried next to unrelated SQL
- refactors are harder than they need to be

The new direction is a lightweight Bun-native data access layer based on:

- `Model`
- `Repository<TModel>`

This is intentionally a poor man’s ActiveRecord pattern, not a full ORM.

It gives us:

- explicit model contracts
- explicit table names
- shared CRUD behavior
- domain repositories for custom query logic
- portability across Bun-supported SQL runtimes

## Goals

- keep Bun SQL as the underlying execution model
- stop growing `srv/db/db.ts` as a procedural warehouse
- split data access by domain
- keep simple CRUD cheap
- keep complex domain queries explicit
- preserve a clean path to SQLite, PostgreSQL, or MySQL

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

All repositories can build on `srv/db/common/Repository.ts`.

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

## `db.ts` End State

`srv/db/db.ts` should become the composition root for data access.

Its long-term responsibilities should be:

- initialize the database connection
- run migrations
- run bootstrap / repair / backfill logic
- instantiate repositories and models
- export those repositories for the rest of `/srv`

It should no longer be the place where all domain SQL lives.

## Domain Layout

Target structure:

- `srv/db/common/`
  - `Model.ts`
  - `Repository.ts`
  - `index.ts`
- `srv/db/apps.ts`
- `srv/db/stacks.ts`
- `srv/db/operators.ts`
- `srv/db/orgs.ts`
- `srv/db/activity.ts`
- `srv/db/registry.ts`
- `srv/db/system.ts`

Each domain file should eventually own:

- its model class or row/model contract
- its repository instance
- domain-specific query helpers
- domain-specific mutations

## Migration Rules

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

The rule is simple:

- boring CRUD goes into the base repository
- real business queries stay explicit in domain repositories

## Why Bun SQL

This pattern works especially well with Bun because `Bun.sql` gives us:

- object-based insert helpers
- object-based update helpers
- SQL fragments for safe dynamic query building
- one SQL API across SQLite, PostgreSQL, and MySQL

That means the repository layer can stay:

- lightweight
- readable
- close to raw SQL
- portable across Bun-supported backends

## Compatibility Strategy

We should migrate incrementally instead of rewriting the whole DB layer at once.

Recommended approach:

1. keep existing exports from `db.ts`
2. introduce domain repositories behind the scenes
3. delegate old functions to new repositories
4. move one domain at a time
5. shrink `db.ts` steadily

This keeps the rest of `/srv` stable while the DAL evolves.

## Suggested Migration Order

1. `orgs`
2. `teams` / `silos`
3. `operators`
4. `apps`
5. `stacks`
6. activity / summary / reconciliation helpers

The early domains should be the simplest ones, so we validate the pattern before moving the heavy stack/app logic.

## Non-Goals

This is not a plan to introduce:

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

## Success Criteria

This plan is successful when:

- `db.ts` is mostly bootstrap and wiring
- domains own their own repositories
- simple CRUD stops requiring repetitive statement boilerplate
- table names stay explicit on the models
- complex domain queries remain readable and local
- swapping Bun SQL backends stays realistic without rewriting domain contracts

## Current Status

Implemented:

- `srv/db/common/Model.ts`
- `srv/db/common/Repository.ts`
- `srv/db/common/index.ts`

Current repository behavior:

- model-driven table name via `__tablename__`
- tuple helper that strips `__tablename__`
- Bun SQL-backed CRUD methods
- exact-match `WHERE` construction using SQL fragments

Next step after this document:

- start moving one real domain onto the new repository pattern
- keep `db.ts` as the temporary facade while we migrate
