# Binary Farm - Stack Overflow Plan

## Goal

Define stack behavior before redesigning the stacks UI.

Stacks are live deployment groups, not static records. The product needs a
clear model for:

- draft state
- deployed state
- save behavior
- deploy behavior
- rollback behavior
- history semantics

This plan intentionally fixes stack behavior first so the next UI pass can be
built around real stack operations instead of guesswork.

---

## Product Model

A stack has two meaningful states:

- Draft state: the currently saved desired configuration that may or may not be deployed yet
- Deployed state: the last successfully deployed snapshot

A stack may also have local unsaved edits in the UI, but those are not part of
the persisted product model.

This gives us three layers of truth:

1. Local unsaved edits
2. Saved draft
3. Last deployed

---

## Required Actions

### Save Draft

Persist the current stack definition as desired state.

- Does not deploy
- Does not create a rollback point
- Leaves runtime untouched
- Makes the stack ready for a later deploy

Use case:
teams stage multiple stack changes and deploy them one by one when ready

### Save And Deploy

Persist the current stack definition and immediately deploy it.

- Saves the draft first
- Deploys the just-saved draft
- Creates a new deployment history entry
- Updates the stack's deployed state if successful

This should become the primary stack action.

### Discard Draft

Throw away local unsaved edits and restore the last saved draft into the editor.

- Does not change deployed state
- Does not touch runtime
- Only affects in-progress edits in the UI

### Rollback And Deploy

Restore a previous deployed snapshot as the current desired state, then deploy it immediately.

- Rollback target must come from deployment history
- Rollback does not target arbitrary drafts
- Rollback always deploys
- Successful rollback creates a new deployment history entry describing the rollback

This keeps rollback operational and explicit.

---

## History Rules

History should represent deployments, not every save.

### History includes

- successful deployments
- failed deployments, if we want visible operational trace
- rollback deployments

### History does not include

- draft-only saves
- unsaved local edits

Rollback targets should always come from previously deployed snapshots.

That keeps history meaningful:

- draft is planning
- history is operational reality

---

## Stack Status Model

The UI should communicate the relationship between draft and live state.

Recommended stack status states:

- Deployed
- Draft saved
- Draft differs from live
- Deploying
- Deploy failed
- Rolled back

The most important comparison is:

- saved draft vs last deployed snapshot

That answers the operator question:
"Is what I saved the same thing that is currently live?"

---

## Behavioral Rules

### Draft save

- Updating YAML or scale settings can be saved without deployment
- Saved draft becomes the new desired state
- Runtime stays as-is

### Deploy

- Deploy always uses the currently saved draft
- If there are unsaved local edits, the UI should not silently deploy them
- The user should explicitly choose:
  - Save and deploy
  - or discard local edits first

### Rollback

- Rollback loads a previously deployed snapshot
- Rollback immediately deploys that snapshot
- Rollback should not land as a passive draft-only operation

### Failure

- If deploy fails, the saved draft may still differ from the last deployed state
- The UI should make that divergence visible

---

## Why This Matters Before UI Work

Without this behavior model, the UI becomes ambiguous:

- Is "Save" a deploy?
- Is history showing edits or deployments?
- Does rollback restore a draft or a live state?
- Is the current YAML what is running, or just what is saved?

By locking the behavior first, the UI can become a true stack control surface.

---

## UI Implications For The Next Epic

Once the above behavior exists, the stacks UI should be redesigned around live
operations.

### The stacks page should emphasize

- current live status
- saved draft vs deployed state
- per-service scale
- deploy and rollback
- provenance context where useful

### The stacks page should stop emphasizing

- narrow side-sheet editing as the primary workflow
- passive metadata over operational state
- record-browsing language like "registry"

### Strong recommendation

Use an inline expanded stack control surface instead of the current narrow
sheet as the primary interaction.

That expanded surface can hold:

- services in the stack
- scale sliders
- desired vs current scale
- deploy state
- last deployment result
- recent deployment history
- save draft / save and deploy / rollback and deploy actions

The sheet can remain only if we still need a secondary deep-edit surface.

---

## Backend / State Work Needed First

Before the stacks UI redesign, implement or verify:

1. Saved draft is distinct from last deployed snapshot
2. Save draft does not deploy
3. Save and deploy does both in one action
4. Deployment history records deployed snapshots
5. Rollback targets only previous deployed snapshots
6. Rollback and deploy creates a new deployment event
7. Stack state can express draft/live divergence

If any of these are not true yet, the UI should not pretend they are.

---

## Suggested Implementation Order

### Phase 1 - Behavior

- Define stack draft vs deployed data model
- Adjust save / deploy / rollback semantics
- Make history deployment-oriented
- Add draft-vs-live status signaling

### Phase 2 - UI

- Replace primary stack sheet workflow with inline expanded control surface
- Add per-service scaling controls
- Surface draft/live divergence clearly
- Keep history tied to deployment actions

### Phase 3 - Provenance polish

- Add lightweight registry provenance link or indicator per service
- Keep provenance secondary to live operational state

---

## Working Principle

Stacks should behave like staged deployment bundles.

The UI should reflect that:

- draft when preparing
- deploy when ready
- rollback when needed

Everything else should support those three truths.
