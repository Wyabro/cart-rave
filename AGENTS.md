# AGENTS.md — Cart Clash

**Canonical always-on rules.** If any other doc disagrees about how the stack works,
**this file and the code win**. Depth: [docs/reference/agent-manual.md](docs/reference/agent-manual.md)
(**read when** needed — do not load every session).

**Product:** Cart Clash (legacy host/IDs may still say `cart-rave` — [docs/brand.md](docs/brand.md)).
Player copy / announcer: [docs/style-guide.md](docs/style-guide.md).

## Cold start

1. [docs/BRIEFING.md](docs/BRIEFING.md) — phase, active card, do-nots (generated; never hand-edit)
2. **This file**
3. [docs/STATUS.md](docs/STATUS.md) top — session memory
4. `npm run dashboard` when you can run npm — observed evidence
5. Deeper docs only as needed (manual, ARCHITECTURE.json lookup, control-flow, art-direction)

**ARCHITECTURE.json** (~30k tokens): look up files with
`Select-String -Path docs/ARCHITECTURE.json -Pattern <filename> -Context 4,12` — never read whole.
Cross-module work: [docs/reference/control-flow.md](docs/reference/control-flow.md) first.
History: [docs/archive/](docs/archive/README.md), not STATUS.

**Paste-able opener** (tools that do not auto-read files):

```text
You are working on Cart Clash (repo cart-rave, branch cart-clash). Read docs/BRIEFING.md,
then AGENTS.md, then the top of docs/STATUS.md. Assess and state the work lane before editing:
Routine proceeds after stated intent; Standard and Critical require Wyatt ack. One card at a
time. Do not touch tools/, .claude/hooks/, or .agents/ during a game card. Match gates to the
lane and keep reports terse. Ship only on "ship it"; never git add -A. Never claim "done"
without pulling cart-clash and verifying HEAD.
```

Cart Clash: browser **4-player shopping-cart physics sumo**. Production:
<https://www.cartclash.lol/> (same Worker also serves `cart-rave.wyabro.workers.dev`).
Branch: **`cart-clash`**. Deploy map: [docs/guides/deploy-urls.md](docs/guides/deploy-urls.md).

## WORKING STYLE — MINIMUM CEREMONY

- Optimize for useful changes, not process. Default to the smallest sufficient implementation,
  evidence set and reply.
- State lane/intent once. Standard/Critical plans and their ack request go in that same short
  message. Do not restate the plan or summarize completed steps.
- No play-by-play, tool narration, gate-by-gate narration or metric dumps. For unblocked work
  under 15 minutes, work quietly after the intent. Otherwise send at most one concise progress
  note, plus blockers or scope/risk changes. Finish with only what changed, check result, and
  whether it is local/committed/deployed.
- Use the cheapest decisive proof. Visual polish starts with one representative gameplay view
  on one tier unless the change is tier-specific. Add baselines, angles, tiers or pixel metrics
  only when needed to judge the requested change or diagnose a failure; no capture matrix by
  default.
- For Routine or small visual tasks, stop around 20 minutes with the current result and ask
  before expanding evidence or bookkeeping. Keep mandatory safety approvals, focused tests,
  wave-boundary QA and required playtest seeding, but do not expand them speculatively.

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

## HOW WORK IS EXECUTED

- **Agents assess and state the lane before editing.** Wyatt does not classify work for them.
  Choose by blast radius, not estimated effort; uncertainty selects the higher lane. If scope or
  risk grows, stop and move up before continuing. **ACTIVE CARD names the card, not the lane or
  permission to edit.**
- **Routine:** reversible, localized, non-player-visible work that does not touch an architecture
  invariant, `main.js`, `party/`, `src/netcode*`, or physics and adds no dependency, `CONFIG` key,
  or URL flag. State intent, then proceed without ack. Run focused checks; full `npm run qa` is
  optional unless the focused contract cannot be isolated.
- **Standard:** localized player-visible behavior or a coherent multi-file change without Critical
  risk. Give a brief plan (goal · files · asserts · risks · playtest when applicable), get one Wyatt
  ack, run focused checks while working, then one `npm run qa` at the wave boundary.
- **Critical:** physics, netcode, architecture invariants, shared production infrastructure,
  destructive work, or release execution. Give a full plan plus adversarial review, get Wyatt ack,
  and run broad risk-specific proof in addition to `npm run qa` (build, battery, playtest, or live
  verification as applicable). `ship it` remains separate authorization.
- **Commit coherent changes.** Do not split one behavior into ceremonial levers. Abort the wave if
  an asserted lever fails. One card at a time; ideas → BACKLOG. Game commits use
  `CARD-ID: imperative summary`; documentation commits use `docs:`, and architecture-manifest
  maintenance uses `arch:`.
- **Game-card freeze:** no commits to `tools/`, `.claude/hooks/`, `.agents/`, or Command Center styling.
- **Timebox:** ~45 min or 3 failed approaches → STATUS findings (5 lines) →
  `.agents/skills/systematic-debugging` → hand off / ask Wyatt.
- **Done:** Routine has focused checks green; Standard has focused checks plus `npm run qa` green;
  Critical also has its risk-specific proof. Any committed change must be pushed to
  `origin/cart-clash` with `verify:head`, briefing fresh, and STATUS updated at its wave boundary.
  Behavior change → seed BACKLOG
  `## Playtest owed` and run `npm run playtest:console`. Confirm
  `.diag-captures/playtest-queue.json` lists the id with `steps` before you hand him the console.
  Close / seed format: [BACKLOG.md](docs/planning/BACKLOG.md) header.
- **Post-lever:** no notification-driven follow-ups, no baseline worktrees, no `npm run states` gate
  unless the wave owns that gate. Outside-diff fails = one-line note + stop.

## SHIP PROOF

- Code wins over stale claims. Never "done"/"verified" without the **Done** definition above.
- Ship only on explicit **"ship it"**. Behavior change → production playtest.
- No live URL and no prod playtest until the post-ship poll finds zero 404 responses and the
  expected symbol in the deployed bundle. Poll steps: [docs/guides/deploy-urls.md](docs/guides/deploy-urls.md).
  Do not deploy near a public post.
- No `git add -A`. Report only failing gates by number unless Wyatt asks for details. STATUS at
  wave boundaries only. One `qa` per Standard or Critical wave when possible; Routine uses focused checks.
- Playtest: one issue per card.

**Shared enforcement:** git hooks (`npm run setup`) regenerate BRIEFING/ARCHITECTURE; use
`npm run verify:head`. Claude PreToolUse hooks are optional leftover — process authority is
this file + git hooks, not Claude.

## Gates & commands

- **`npm run qa`** = `check` in package.json (read-only): status:size → typecheck → test → knip →
  briefing:check → arch:check → health:check.
- **Dev:** `npm run dev:local` · **Ship it:** `npm run ship` · **Ship glitch:** `npm run ship:glitch`
  (after prod is good) · **Build:** `npm run build`
- Full catalog: [agent-manual.md § STACK](docs/reference/agent-manual.md)

## MODEL / TOOL ROUTING

- **Routing / skills:** Grok and Codex are equal primaries. Cursor is IDE / backup. Claude is
  demoted. Depth: [agent-manual.md § MODEL / TOOL ROUTING](docs/reference/agent-manual.md).
  Pointers (`GROK.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`) stay thin.
- **`loop:`:** [`.cursor/rules/self-improving-loop.mdc`](.cursor/rules/self-improving-loop.mdc).
  The graph stops at Wyatt's `ack`. `ship it` stays separate.
- **Windows / commits / token budget:** [agent-manual.md § STANDING BEHAVIORAL RULES](docs/reference/agent-manual.md)
  (`Select-String`, single-line `-m`, do not re-emit huge docs, do not `grep -C` BACKLOG/STATUS).

## WHAT'S OFF-LIMITS

- Do not edit `docs/archive/handovers/` or `docs/archive/audits/`.
- Do not hand-edit `docs/BRIEFING.md` (edit STATUS → `npm run briefing`).
- Do not recreate deleted menu/partykit files; no open-world WebGPU engine ports.
- Diff quality: delete old paths in the same commit; no speculative knobs; no stopgaps —
  [agent-manual.md § principles](docs/reference/agent-manual.md).

# Agent Rules <!-- tessl-managed -->

@.tessl/RULES.md follow the [instructions](.tessl/RULES.md)
