# Binary Farm — Root CLAUDE.md

This is global law. Local `CLAUDE.md` files in subdirectories narrow it. They do not replace it.

---

## What This Is

Binary Farm is a production Bun + React 19 + SQLite container management control plane.

---

## Absolute Rules

- **Never expose raw Docker or shell access through the API.** The control plane is internet-facing. Runners execute a constrained command set. TTY/shell-in-browser is permanently out of scope.
- **Secrets are always resolved server-side at deploy time.** Never pass plaintext secrets to the frontend or include them in wire responses.
- **All DB access goes through the DAL.** `srv/db/db.ts` is the composition root. Domain logic lives in domain files (`srv/db/orgs.ts`, `srv/db/apps.ts`, etc.). Never write raw SQL in routes.
- **Do not touch `src/` without consulting `shadcn_mcp` first.** Frontend components are shadcn. Verify component APIs and composition before editing.
- **All new features must be silo-aware.** The Org → User/Team/Silo → workload access chain is wired everywhere. Admins bypass silo walls; no one else does.
- **Responses: always `Response.json()`.** Not bare `json()`. This is Bun, not Express.
- **Type check: `bunx tsc --noEmit`.** Not `tsc`, not `bun --check`.

---

## Domain Vocabulary

Get these right. They mean specific things in this codebase.

| Term | Meaning |
|---|---|
| **Runner** | The WebSocket daemon that runs on each host. Compiled to `dist/runner` ELF. Talks to Docker. One per host. Not an LLM agent. |
| **Model** | An LLM inference model from huggingface.co |
| **Agent** | An LLM inference container (llama.cpp / vLLM). The Agents UI section is about these. |
| **Host** | A machine in the cluster. Has one enrolled runner. |
| **Silo** | A department/namespace (k8s namespace equivalent). Workloads live inside silos. |
| **Org** | Top-level tenant. Owns users, teams, silos. |
| **Control plane** | This server. The Binary Farm Bun process itself. |

---

## Architecture

```
src/          React 19 SPA — shadcn + Tailwind + React Router
srv/          Bun HTTP/WebSocket server
  app.ts      Entry point, route registration, WebSocket handlers
  db/         SQLite DAL — composition root + domain repositories
  routes/     API endpoints (all use Response.json, registerXxxRoutes pattern)
  runtime/    local.ts, state.ts, vllm.ts — execution adapters
  ws/         runner.ts, logs.ts — pub/sub WebSocket handlers
  runner.ts   Remote runner daemon source (compiled to ELF binary)
  registry/   Embedded OCI registry backend
  auth/       Session, OIDC, CSRF
catalog/      YAML stack templates
```

---

## Key Patterns

### Backend

- Route registration: `registerXxxRoutes(app: RouteMap, ctx: AppContext)` in `srv/routes/`
- DAL pattern: `Model` + `Repository<TModel>` in `srv/db/common/`. Repositories receive `(sql: SQL, db: Database)` in constructor.
- `logActivity()` lives in `srv/db/activity.ts` — import from there, not from `db.ts`, to avoid circular refs.
- IDs: `prefix-${slugifiedName}-${crypto.randomUUID().slice(0, 8)}`
- Runner pub/sub topics: `bf:runner:{id}:commands`, `:events`, `:telemetry`, `:inventory`, `:logs:{sessionId}`

### Frontend

- All data loaders and API types live in `src/lib/section-data.ts`
- POST requests: use `postJson<T>()`, not `fetchJson` with options
- Compact row pattern: swatch strip + identity cell + meta cell + ghost icon actions + ellipsis DropdownMenu
- Swatch colors: emerald `#10b981` = running/healthy, primary `oklch(0.73 0.14 205)` = managed/active, transparent = stopped/unused
- State in table pages: use two separate vars for expand (`focusedXxxId`) and modal (`selectedXxxId`)
- SiloContext is provided in `src/layouts/app-layout.tsx` — all pages consume it

---

## Key Files

| File | Purpose |
|---|---|
| `srv/app.ts` | Server entry, route + WebSocket registration |
| `srv/db/db.ts` | Composition root — connection, migrations, repository init |
| `srv/db/common/Model.ts` | Base model class |
| `srv/db/common/Repository.ts` | Base repository class |
| `srv/runtime/state.ts` | `toManagedAppResponse`, `toManagedStackResponse` (includes draftStatus + definition) |
| `srv/ws/runner.ts` | Pub/sub runner WebSocket handler |
| `srv/ws/logs.ts` | Log streaming WebSocket handler |
| `srv/runtime/vllm.ts` | vLLM container spec builder |
| `srv/init.sql` | Single schema file — all table definitions |
| `srv/security.ts` | Auth middleware |
| `src/lib/section-data.ts` | All frontend data loaders, types, postJson/fetchJson helpers |
| `src/router.tsx` | React Router config |
| `src/layouts/app-layout.tsx` | SiloContext provider, silo selector |

---

## Auth Model

- Local username/password + signed sessions + CSRF today.
- Roles: `operator`, `admin`. Team-based RBAC is Epic 7+ territory.
- OIDC is optional and added post-install in Settings.
- SAML: out of scope. Point enterprise customers at Keycloak (SAML in, OIDC out).

---

