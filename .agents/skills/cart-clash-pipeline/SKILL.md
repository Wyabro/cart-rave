---
name: cart-clash-pipeline
description: >-
  Multi-agent development workflow, 4-domain sub-agent specs (Rendering, Physics,
  Netcode, UI/Electron), and 5-stage arena & asset polish pipeline with isolated
  High/Ultra visual and performance checks across Sundial Station (zanzibar),
  Night Shift (rooftop), and Red Rock Rim (slickrockDivide).
---

# Cart Clash Multi-Agent & Arena Polish Pipeline

Use this skill when orchestrating parallel sub-agents across Rendering, Physics,
Netcode, and UI/Electron, or when polishing arenas and 3D assets.

## 1. Four-Phase Multi-Agent Gate

1. **Recon (Read-Only):** Inspect `git status -sb`, `TASKS.md`, target files, and tests in parallel. Record a baseline before editing.
2. **Scoped Milestone:** Define one brief (`Outcome | Owned files | Invariants | Proof`).
3. **Parallel Implementation:** Run sub-agents in isolated workspaces (`workspace="branch"` or `"share"` for edits; `"inherit"` for read-only audits). One writer per file. Shared files (`src/config.js`, `src/main.js`, `src/gameLoop.js`, `src/orchestration/*`, `shared/*`) stay read-only to sub-agents and are applied by the Coordinator via `shared_file_requests`.
4. **Integration Check:** Merge in dependency order (`Physics -> Netcode -> Rendering -> UI`), run `npm run build && npm run qa`, then `npm run dashboard`. Stop after 3 failed attempts on the same root cause and escalate evidence.

## 2. Shared Sub-Agent Handoff JSON Schema

Every sub-agent returns this JSON object via `finish`:

```json
{
  "type": "object",
  "required": ["agent", "status", "owned_files_changed", "shared_file_requests", "invariants_checked", "verification", "artifacts", "blockers"],
  "properties": {
    "agent": { "type": "string" },
    "status": { "type": "string", "enum": ["ready", "blocked", "needs_coordinator_edit"] },
    "owned_files_changed": { "type": "array", "items": { "type": "string" } },
    "shared_file_requests": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["file", "reason", "exact_change"],
        "properties": {
          "file": { "type": "string" },
          "reason": { "type": "string" },
          "exact_change": { "type": "string" }
        }
      }
    },
    "invariants_checked": { "type": "array", "items": { "type": "string" } },
    "verification": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["command", "passed", "summary"],
        "properties": {
          "command": { "type": "string" },
          "passed": { "type": "boolean" },
          "summary": { "type": "string" }
        }
      }
    },
    "artifacts": { "type": "array", "items": { "type": "string" } },
    "blockers": { "type": "array", "items": { "type": "string" } }
  }
}
```

## 3. Domain Sub-Agent Prompts & Ownership

### `rendering-agent`
- **Owns:** `src/scene.js`, `src/graphics/**`, `src/webgpu/**`, `src/levels/**`, `src/carts/**`, `src/effects/**`, `src/camera.js`, `src/frameVisuals.js`, `src/contactShadows.js`, `src/highAmbientOcclusion.js`, `src/utils/qualityTiers.js`, `src/utils/qualityMode.js`, `src/utils/levelLod.js`, `tests/levels/**`, `tests/effects/**`, `tests/carts/**`.
- **Shared/RO:** `src/config.js`, `shared/palette.js`, `src/orchestration/levelOrchestration.js`.
- **Locks:** `THREE.AgXToneMapping` via `applyRendererColorGrading()` with `src/webgpu/webgpuBackend.js` parity; lazy `LEVEL_IMPORTERS` + clean `dispose()`; authored wear maps (no flat tints, no visible people); frozen cart `mesh.traverse()`; `dt`-based camera damping only.
- **Verification Loop:** `npm run typecheck && npx vitest run tests/levels tests/effects tests/carts && npm run build -- --outDir .diag-captures/<tag>-render/build`, plus isolated `review:drive` (`high` + `ultra`), `blackframes`, and `arena-perf-baseline.mjs`.
- **MCP/Tools:** `blender` MCP (GLB/UV2 audits), `tessl`, Antigravity `browser` subagent.

### `physics-agent`
- **Owns:** `src/simulation.js`, `src/entities.js`, `src/physics/**`, `src/input.js`, `src/aiDifficulty.js`, `src/animations.js`, `src/cargoLoad.js`, `src/modes/**`, `src/scoring/**`, `tests/physics/**`, `tests/rapier-live/**`, `tests/scoring/**`, `tests/modes/**`.
- **Shared/RO:** `src/config.js`, `src/orchestration/cartOrchestration.js`, `shared/roundConstants.js`, `shared/rulesets.js`.
- **Locks:** `RAPIER.ColliderDesc.roundCuboid(hx, hyPhys, hz, 0.08)` + `CoefficientCombineRule.Min` + `CART_COLLISION_GROUPS`; `world.castRay` passes Collider/RigidBody **objects** (never raw `.handle` numbers) and never excludes kinematic floors; deterministic fixed-step host physics; visual suspension decoupled in `src/animations.js`; null-guard all cart/body access.
- **Verification Loop:** `npm run typecheck && npx vitest run tests/physics tests/scoring tests/modes && npm run replay:regression` (+ `npm run replay:verify -- <file.ccr> --ai` when sim/AI changes).

### `netcode-agent`
- **Owns:** `src/netcode.js`, `src/netcode/**`, `party/**`, `tests/netcode/**`.
- **Shared/RO:** `shared/protocol.js`, `shared/arenaPool.js`, `shared/roundConstants.js`, `shared/wsMessageLimits.js`, `src/orchestration/roundLifecycle.js`.
- **Locks:** Host-authoritative client Rapier; `party/index.ts` (Cloudflare Worker/DO via `partyserver`, never legacy PartyKit) does signaling/TURN/host-selection/lifecycle only; realtime via WebRTC P2P DataChannels (`src/netcode/p2p.js`); `MSG.gameStart` / `ROUND_DURATION_MS` (150 s); oldest-connection host migration clears buffers and re-inits P2P; Worker/DO/`cartRave*` naming freeze.
- **Verification Loop:** `npm run typecheck && npm run test:party-do && npx vitest run tests/netcode` (+ `npm run netharness` / `npm run battery` for P2P/migration edits).

### `ui-agent`
- **Owns:** `index.html`, `training.html`, `src/hud.js`, `src/ui/**`, `src/stores/**`, `src/progression/**`, `src/utils/desktopBridge.js`, `electron/**`, `tests/ui/**`, `tests/progression/**`.
- **Shared/RO:** `src/main.js`, `src/orchestration/menuPlayEntry.js`, `shared/palette.js`, `shared/uniform.js`, `src/unlockConfig.js`.
- **Locks:** Electron `app://cart-clash/` with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; all desktop/Steam IPC strictly through `window.__cartClashDesktop` (`src/utils/desktopBridge.js`); relative asset URLs; `index.html` is single menu entry; palette aligned to `shared/palette.js` + `tokens.css`; keyboard + gamepad nav intact.
- **Verification Loop:** `npm run typecheck && npx vitest run tests/ui tests/progression && npm run build -- --outDir .diag-captures/<tag>-ui/build && npm run size:check` (+ `npm run desktop:pack` and `scripts/check-desktop-*.mjs` when Electron changes).

## 4. Arena & Asset Polish Pipeline

Run sequentially per arena/asset:

1. **Blockout:** Playable deck, spawn ring, hazards, `roundCuboid` (<8 cm seams), grounded raycasts (`npm run replay:regression`).
2. **Forms:** Chase-camera silhouettes, landmark framing, zero camera occlusion (`src/camera.js`).
3. **Detail:** Instanced dressing, static prop contact shadows (`rotation.z`, never `rotation.y`), zero visible people.
4. **Paint:** Authored/procedural wear maps (no flat tints), UV2 cart wear, `deckGI.js` lightmaps, AgX exposure + per-arena bloom/haze parity (`docs/reference/art-direction.md`).
5. **Final Pass:** Isolated High (WebGL2) & Ultra (WebGPU) visual + perf gates + `dispose()` leak verification.

### Priority Arenas
- **Sundial Station (`zanzibar`):** Preserve deliberate 9.93° key vs 1.87° sun disc split (`SUN_KEY_DISTANCE`), clear deck over coastal haze, `--horizon` drive check.
- **Night Shift (`rooftop`):** Playable roof brightest/most worn, city neon secondary, ramp `stageContact` clearances, `deckSide.js` shedding.
- **Red Rock Rim / Slickrock Divide (`slickrockDivide`):** Sandstone/sky below HDR bloom threshold (`1.2`), 70% haze, instanced Ultra wheel dust, cactus impacts.

### Isolated High / Ultra Gate Commands
```powershell
$tag = "polish-pass-01"
$out = ".diag-captures/$tag/build"
npm run build -- --outDir $out

foreach ($arena in @("zanzibar", "rooftop", "slickrockDivide")) {
  foreach ($tier in @("high", "ultra")) {
    $extra = if ($arena -eq "zanzibar") { @("--horizon") } else { @() }
    npm run review:drive -- $out $arena $tier 20 @extra
  }
}

node scripts/arena-perf-baseline.mjs `
  --dist $out `
  --arenas zanzibar,rooftop,slickrockDivide `
  --presets high,ultra `
  --duration 15000 `
  --out ".diag-captures/$tag/perf.json"

npm run blackframes -- --shot classic --frames 30
```
