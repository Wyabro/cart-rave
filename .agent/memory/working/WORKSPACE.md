# Workspace (live task state)

> Replace this template on your first real task. The dream cycle auto-archives
> this file after 2 days of inactivity — don't keep long-lived notes here.

## Current task
RAVE-PERF-02 stock KO harness correction is checkpointed locally as `617ae264fc`. Live browser recorder and matched performance verification remain open in Beads `cc-8e3e53cdecbf379f`. No game source changed; no push or deploy.

## Open files
- `TASKS.md` — RAVE-PERF-02 evidence row is local/uncommitted; selective drafts misplaced it, so it was not committed
- `.diag-captures/health.json` — refreshed at `617ae264` on `cart-clash`
- Beads `cc-1e634f7b14661b9d` — separate duplicate GFX-ROOM branch-ID QA blocker

## Active hypotheses
- The accepted local GFX-13 harness already computed real return peaks correctly. The stock reproduction path was the defect; historical evidence was not rewritten.

## Checkpoints
- [x] Focused tests 11/11; syntax, typecheck, knip, briefing, architecture and health passed
- [x] Replays passed: 200 Classic steps, 600 host steps and 9,000 Blue Light steps
- [x] Full QA: 3,232 passed, 1 failed on pre-existing duplicate GFX-ROOM branch-evidence IDs
- [x] Committed `617ae264fc`; dashboard health verifies `cart-clash` at `617ae264`, ahead 123/behind 0
- [ ] Live browser recorder and matched performance runs remain unrun because other GPU workloads stayed active

## Next step
Run the live recorder and an accepted cohort when the GPU is idle. Resolve the duplicate branch IDs separately with Wyatt; do not suppress the tracking warning.
