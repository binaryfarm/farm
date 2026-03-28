# Binary Farm — Enterprise Readiness Plan

# Epics 1-5 Complete
# Epic 6  deferred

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

### Epic 7 — Silo-aware runner enrollment

> Runner enrolls with a silo ID. The management plane only dispatches workload commands to runners in the matching silo. A runner refuses commands that don't belong to its silo. Enforcement moves from "the API filters what you see" to "the runner refuses what doesn't belong to it" — defense in depth. Silo isolation becomes physical, not just a UI filter.

---

### Epic 8 — Pub/sub runner protocol (Bun WebSocket topics)

> Replace the current request-response runner protocol (pendingCommands map + 15s timeouts) with Bun's native WebSocket pub/sub. Runners subscribe to their silo topic on connect (`silo:${siloId}:commands`). Commands are published to the topic — runners pick up and execute. Results come back as events on a response topic. Telemetry, inventory, and container state are pushed continuously by runners — no more 15-second polling interval. Multiple runners in the same silo subscribe to the same topic, giving natural load distribution across hosts.
>
> **Log streaming:** `docker logs -f` stdout → async-iterate `proc.stdout` (ReadableStream) → `server.publish(`logs:${sessionId}:output`, chunk)`. Same pattern, zero new infrastructure.
>
> **Runner self-update:** Management plane publishes a typed `runner:update` command to the runner's topic. Runner fetches the new binary from the farm (authenticated, same channel), replaces itself, signals systemd to restart. Re-enrollment on reconnect confirms success. No SSH required for routine runner maintenance.
>
> **Host maintenance ops (bounded, not a shell):** Runner detects its package manager at startup by probing for known binaries in order (`apt-get`, `dnf`, `yum`, `pacman`, `pkg`, `apk`, …) and reports the result in telemetry. Management plane sends typed commands — `host:packages:update`, `host:packages:upgrade` — runner maps to the correct local invocation. No command string crosses the wire. Fixed vocabulary only — this is not an escape hatch.
>
> **systemd integration:** Runner installed as a systemd unit by the operator at enrollment time. Crash → systemd restarts. Update → systemd manages lifecycle. The farm tracks runner liveness via WebSocket re-enrollment.
>
> **TTY access: out of scope.** The management plane could be internet-exposed. A compromised management plane must not hand an attacker a shell on every enrolled host. That's not defense in depth — it's a single point of total compromise. The runner's job is workload lifecycle and telemetry, not jump host. For broken hosts: SSH out-of-band or Hetzner rescue console.

---

### Epic 8.5 — Bootstrap installer (`install_farm`)

> Binary Farm's equivalent of `kubeadm init`. A standalone Bun executable — `scp` it to a new host, run it, open the browser. No data center trip required.
>
> **Flow:** `install_farm` starts a minimal HTTP server, serves the installer UI (same Bun stack, same UI controls). Operator configures admin password, URL, org name, titles. Installer writes `farm.env` to disk, fetches the latest `farm` binary from the release endpoint, installs a systemd unit, starts the farm. Farm boots, sees `farm.env` → install is done → installer exits.
>
> **Config-on-disk as the install signal.** Farm checks for `farm.env` at startup. Present = installed. Absent = refuse to serve (or redirect to installer). No flag files, no DB bootstrapping — the config is the signal.
>
> **Runner enrollment = `kubeadm join`.** The runner installer (`install_runner`) runs on each host the farm will manage. It knows the platform at install time — writes `runner.env` with `PKG_MANAGER=apt-get` (or `dnf`, `yum`, `pacman`, `pkg`, `apk`, …). No runtime detection needed. Runner reads its own config on start.

---

### Epic 9 — Distributed compute platform

> The runner network becomes the swarm. Silo = compute pool. Runners in a silo = nodes in the pool. Deploy a workload to a silo = publish to the topic, available runners accept based on capacity. `selectBestFitHost` becomes distributed — runners report live capacity via pub/sub, the management plane schedules against real-time telemetry. Scale-out is enrolling more runners into a silo. Binary Farm's own runner network replaces Docker Swarm as the orchestration layer, with silo boundaries providing the namespace isolation Swarm never had cleanly.

---

## Notes

- RBAC answers "what can this team do" (roles: read, deploy, admin)
- ACL answers "what can this team do to this specific workload" (override at resource level)
- Cascade resolves "what config/secrets does this workload inherit" (climbing silo → org)
- `viewer` role reserved for read-only access (cybersecurity/compliance use case)
- Silo = k8s namespace conceptually — complete isolation, own resource scope
- Only YAML in the product: service definitions and compose stacks (as it should be)
