# Cart Clash — Agent Constitution

Read [TASKS.md](TASKS.md) and `git status -sb` first. Find files via [docs/README.md](docs/README.md); query `docs/ARCHITECTURE.json` by filename only (never load whole).

## MODEL / TOOL ROUTING
- **Wyatt** approves product scope, game feel, major art direction, and releases.
- **Coordinator (Gemini 4 Neon xhigh)** owns recon synthesis, milestone briefs, shared interface files (`src/config.js`, `src/main.js`, `src/gameLoop.js`, `src/orchestration/*`, `shared/*`), merges (`Physics → Netcode → Rendering → UI`), and final QA.
- **Domain Sub-Agents** run in parallel isolated Git worktrees (`branch`/`share`) with exclusive write scopes:
  - `rendering-agent`: `src/scene.js`, `src/graphics/**`, `src/webgpu/**`, `src/levels/**`, `src/carts/**`, `src/effects/**`, `src/camera.js`, `src/frameVisuals.js`, `src/contactShadows.js`, `src/highAmbientOcclusion.js`, `src/utils/quality*.js`, `tests/{levels,effects,carts}/**`
  - `physics-agent`: `src/simulation.js`, `src/entities.js`, `src/physics/**`, `src/input.js`, `src/aiDifficulty.js`, `src/animations.js`, `src/cargoLoad.js`, `src/modes/**`, `src/scoring/**`, `tests/{physics,rapier-live,scoring,modes}/**`
  - `netcode-agent`: `src/netcode.js`, `src/netcode/**`, `party/**`, `tests/netcode/**`
  - `ui-agent`: `index.html`, `training.html`, `src/hud.js`, `src/ui/**`, `src/stores/**`, `src/progression/**`, `src/utils/desktopBridge.js`, `electron/**`, `tests/{ui,progression}/**`

## HOW WORK IS EXECUTED
- **1. Recon (Read-Only):** Inspect git state, target files, and tests in parallel. Record a baseline before editing.
- **2. Scoped Milestone:** Define one brief in [TASKS.md](TASKS.md): `Outcome | Owned files | Invariants | Proof`. No edits outside owned files; return shared-file patches to the Coordinator.
- **3. Parallel Implementation:** One writer per file in isolated worktrees. Stop after 3 failed attempts on the same root cause and escalate evidence.
- **4. Integration & Verification:** Merge in dependency order, run `npm run build` + `npm run typecheck` + `npm run qa` (visual edits: isolated `npm run review:drive` + `scripts/arena-perf-baseline.mjs`; sim/physics: `npm run replay:regression` & `replay:verify`; net: `npm run battery`), then `npm run dashboard` (verify `.diag-captures/health.json` matches HEAD).
- **Git & Release:** Explicit `git add <paths>` only (never `git add -A`). Commit per verified wave (`docs:` or `<TASK-ID>:`). Verify remote with `npm run verify:head`. Report local / committed / pushed / deployed states separately. Deploy ONLY on Wyatt's explicit `"ship it"`.

## ARCHITECTURE INVARIANTS
- **Cart Colliders (Rapier3D):** Always `RAPIER.ColliderDesc.roundCuboid(hx, hyPhys, hz, 0.08)` with `CoefficientCombineRule.Min` and `CART_COLLISION_GROUPS` (`src/entities.js`). Never swap to sharp cuboids or bare visual trimeshes; keep floor seams below 8 cm radius.
- **Suspension & Ground Raycasts:** Every `world.castRay(...)` MUST pass Rapier `Collider` and `RigidBody` **objects** for self-exclusion—never raw `.handle` numbers. Never exclude kinematic bodies (Cart Rave floor is `kinematicVelocityBased`). Keep physics deterministic in `src/simulation.js`; keep visual suspension decoupled in `src/animations.js`.
- **Host-Authoritative Netcode:** Host client Rapier owns all physics, ram, spill, and KO outcomes; predicting guests never decide state. `party/index.ts` (Cloudflare Worker/DO via `partyserver`, NOT legacy PartyKit) handles lobby, signaling, TURN, host selection, and round lifecycle only—never physics.
- **Transport & Round Lifecycle:** Realtime transforms/inputs/spills/kill-feed flow over WebRTC P2P DataChannels (`src/netcode/p2p.js`), never WebSocket relay. Rounds start only via `MSG.gameStart`; duration is `ROUND_DURATION_MS` (`shared/roundConstants.js`, 150 s). Host migration picks oldest connection, clears buffers, and re-inits P2P. Null-guard all cart access.
- **AgX Color Grading:** `THREE.AgXToneMapping` is the default standard. Route renderer tone mapping and per-arena exposure through `applyRendererColorGrading()` (`src/scene.js`) with live WebGPU parity in `src/webgpu/webgpuBackend.js`. No ad-hoc `renderer.toneMapping` overrides on gameplay renderers.
- **Arena Isolation & Art Locks:** Every arena lazy-loads via `LEVEL_IMPORTERS` (`src/levels/index.js`) with isolated exposure, bloom (`HDR_BLOOM_PROFILES`), fog, and lighting (`src/graphics/arenaLighting.js`); `dispose()` MUST release GPU resources and restore mutated `CONFIG`/scene state. `CART_COLORS`/`PALETTE` (`shared/palette.js`) is the single neon source of truth; cart `mesh.traverse()` stays frozen; no flat untextured surfaces and no visible people (`docs/reference/art-direction.md`); `dt`-based camera damping only.
- **Electron Compatibility:** `electron/main.cjs` serves `app://cart-clash/` with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Renderer code MUST use `src/utils/desktopBridge.js` (`window.__cartClashDesktop`) only—never Node APIs, raw `ipcRenderer`, or hardcoded `localhost` fetches. `index.html` is menu markup (never recreate `cart-rave-menu.html`). Verify desktop changes with `npm run desktop:pack` and `scripts/check-desktop-*.mjs`.

## WHAT'S OFF-LIMITS
- Keep agent/tool settings, hooks, and dashboard styling separate from game commits.
- Never hand-edit `docs/BRIEFING.md` or `docs/ARCHITECTURE.json` (generated by tooling/hooks).
- Never edit archived audits/handovers, restore deleted menu/PartyKit files, silence replay mismatches, or break the Worker/DO/`cartRave*` naming freeze (`docs/brand.md`).

# Agent Rules <!-- tessl-managed -->
@.tessl/RULES.md follow the local instructions in `.tessl/RULES.md` (generated by Tessl).
