# Binary Farm — Enterprise Readiness Plan

## Access Model

```
Org (TLD)
├── Users
├── Teams
└── Silos
     └── stacks · apps · agents · hosts · networks · volumes · secrets · images
```

Access chain: **User → Team → Silo → workloads**

- Org owns everything at the top level
- Silos are departments — workloads live inside silos (think: k8s namespaces)
- Teams are assigned to Silos — gives members access to workloads within
- Users are assigned to Teams
- A team can belong to multiple silos (cross-department teams like "dev")
- Admins bypass silo walls — full org visibility and control
- Secret cascade climbs the tree: workload → silo → org (first match wins, references to higher scopes resolved on second pass)

---

## Epics & Sprint Order

---

### Epic 1 — Data Model (backend API)

> **Codex task:** Add org, team, silo tables and join tables to the backend schema. Endpoints: CRUD for orgs, teams, silos, user-team assignments, team-silo assignments.

- `POST /api/orgs` · `GET /api/orgs/:id`
- `POST /api/teams` · `GET /api/teams` · team membership endpoints
- `POST /api/silos` · `GET /api/silos` · team-silo assignment endpoints
- Existing `/api/operators` gets `org_id` + team memberships

---

### Epic 2 — Session enrichment

> **Codex task:** On login, session payload includes operator's teams + silos they have access to. `OperatorSession` gains `orgId`, `teams[]`, `silos[]`.

---

### Epic 3 — Access middleware

> **Codex task:** API routes for workloads (stacks, apps, hosts, etc.) filter by silo membership. Admin bypasses. Non-admin sees only workloads in their silos.

---

### Epic 4 — Management UI

> **Codex task:** Expand management page — Org tab, Teams tab, Silos tab, using the existing compact row pattern. Assign users to teams, teams to silos.

---

### Epic 5 — Silo context in the frontend

> **Codex task:** Add silo selector/context to the session. Workload pages filter to the active silo. Admins see an "All silos" view.

---

### Epic 6 — Secret cascade

> **Deferred** — implement after the org/team/silo model is solid.
>
> Resolution order: workload-scoped → silo-scoped → org-scoped (first match wins).
> Values can reference higher scopes via `$VAR_NAME` — runner resolves in two passes.
> Cycle detection required.

---

## Notes

- RBAC answers "what can this team do" (roles: read, deploy, admin)
- ACL answers "what can this team do to this specific workload" (override at resource level)
- Cascade resolves "what config/secrets does this workload inherit" (climbing silo → org)
- `viewer` role reserved for read-only access (cybersecurity/compliance use case)
- Silo = k8s namespace conceptually — complete isolation, own resource scope
- Only YAML in the product: service definitions and compose stacks (as it should be)
