# Cart Clash

Read [TASKS.md](TASKS.md) for assignments. This file governs work in this repo.
Use the [file map](docs/README.md) to find code and tests. Update the relevant row when an entry point moves.
Use the code for current behavior. Older process notes are historical.
Use [GAME.md](GAME.md) for playtest and design guidance within these rules.

## MODEL / TOOL ROUTING

- Wyatt decides product scope, game feel, major art changes and releases.
- Codex owns coordination, art, UI, game code, desktop, networking, performance,
  reproduction and verification. Kimi is retired. Gemini is paused until Wyatt
  restores availability. No work depends on either service.
- Codex reviews its own changes in a separate pass. Identify self-review clearly.
  Keep independent checks open until a separate reviewer performs them.
- Use other agents only when Wyatt requests them.

## HOW WORK IS EXECUTED

- Read git status and the active rows first. Take one assigned task per session.
  Mark it Active. Record the outcome, owned files, constraints and proof in its
  row or linked brief. Use [the work guide](docs/guides/work-cycle.md).
- Keep unrelated edits intact. For concurrent implementation use separate Git
  worktrees and one editor per shared file. Agree on interfaces before overlap.
- Proceed with reversible work in scope. Ask Wyatt before major design or architecture
   changes, destructive actions, spending, publishing or changing the release phase.
- Fix in-scope failures and repeat the checks. Record the result, remaining risk and next owner in your row.
   If blocked, name the missing decision or dependency. Leave unrelated edits intact.
- Commit related work together in checkpoint commits per verified wave (do not stack
   unrelated completed milestones in one dirty working tree). Stage explicit paths only.
   Never use git add -A. Use docs: for documentation and the task ID for implementation
   commits. Push approved batches to origin/cart-clash. Use npm run verify:head to
   confirm remote state. Report local, committed, pushed and deployed states separately.
- Keep [TASKS.md](TASKS.md) concise: when checkpointing a completed wave, archive
   `Passed` and superseded rows into [docs/planning/tasks-archive.md](docs/planning/tasks-archive.md)
   and keep `## Next` current.
- At the end of each task, record the result and evidence in [TASKS.md](TASKS.md).
  Update [ROADMAP.md](ROADMAP.md) and [PLAYTEST.md](PLAYTEST.md) when their checks change.
  After the final edit or commit, run `npm run dashboard` in your worktree.
  Verify that `.diag-captures/health.json` shows the current branch and commit.
  Report any refresh failure. Skip these writes for read-only tasks.

## Checks

- Run npm run qa when combining changes or preparing a release. Build client changes
  with npm run build. Test physics, network and migration changes under realistic load
  (`npm run battery`).
- Check visual changes from the driving camera (`npm run review:drive`, see the work guide).
  Add views or tiers when needed.
- Group human checks in [PLAYTEST.md](PLAYTEST.md). Automate repeatable checks.
  Opening the dashboard and playtest console is optional. Check build IDs and dates.
- Deploy only on Wyatt's explicit "ship it". Avoid public post windows.
  Follow [deployment checks](docs/guides/deploy-urls.md). Confirm zero 404s and the
  expected bundle symbol before sharing a live URL or running production playtests.
  Check changed behavior on production after deployment.

## Replay checks

- Read [the replay guide](docs/guides/replays.md) for simulation, AI, physics,
  collision, scoring, host input and performance work.
- Save a failing recording before a fix when the scenario is reproducible.
  Run `npm run replay:verify -- file.ccr` before and after the change.
  Add `--ai` for NPC decisions. Use the same file for timing comparisons.
- Report the build, arena, mode, step count and first difference. Explain
  intentional changes before replacing any baseline. Never silence a mismatch.
- Run `npm run replay:regression` for shared simulation changes. Keep direct
  scoring tests and live network, latency and host migration checks. Replay
  consumes external scores and accepted inputs and cannot verify their origin.

## ARCHITECTURE INVARIANTS

- **Host-authoritative** client Rapier; predicting clients never own the outcome.
- **Server never simulates physics** (`party/index.ts`: lobby, signaling, TURN, host selection, lifecycle only).
- **Realtime is P2P DataChannels** (`src/netcode/p2p.js`) — not WebSocket relay for transforms/input/spills/kill-feed.
- **`CART_COLORS` / `PALETTE`** in `shared/palette.js` (re-exported from `src/config.js`, imported by `party/index.ts`) are the single source of truth for cart neon; keep them brand-aligned to the 2D roster — [art-direction palette rule](docs/reference/art-direction.md).
- **The cart material traverse stays frozen.**
- **Rounds start only via `MSG.gameStart`.** Round length: `ROUND_DURATION_MS` in
  `shared/roundConstants.js` only (150s).
- **No fixed-alpha per-frame camera lerp/slerp; dt-based damping is allowed.** **`index.html`** is menu markup (do not recreate `cart-rave-menu.html`).
- **Null-guard all cart access.** Host migration: oldest connection; clear buffers / re-init P2P.
- **Naming freeze** for Worker / DO / `cartRave*` keys — [docs/brand.md](docs/brand.md).

## References

- [Steam scope](ROADMAP.md) and [art direction](docs/reference/art-direction.md).
  Use [style guide](docs/style-guide.md) for player text.
- Read [control flow](docs/reference/control-flow.md) for cross-module changes.
  Search docs/ARCHITECTURE.json by filename. Never load the whole manifest.
## WHAT'S OFF-LIMITS

- Keep tools, hooks, agent settings and dashboard styling separate from game changes.
  Do not edit archived handovers or audits. Do not restore deleted menu or PartyKit files.
  No open-world WebGPU engine ports.
- Git hooks generate docs/BRIEFING.md and docs/ARCHITECTURE.json. Never edit them by hand.
  STATUS and BRIEFING describe browser stabilization. Use TASKS.md for current work.

# Agent Rules <!-- tessl-managed -->

@.tessl/RULES.md follow the local instructions in `.tessl/RULES.md` (generated by Tessl).
