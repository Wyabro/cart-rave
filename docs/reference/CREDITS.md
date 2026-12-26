# Credits (Third‑Party)

## Direct npm packages

Run `node scripts/check-credits.mjs` from the repository root. After a dependency change, review the locked licenses and run `node scripts/check-credits.mjs --write`. The command updates only the table between the markers.

<!-- npm-credits:start -->

| Package | Manifest section | Range | Locked version | Declared license |
|---|---|---|---|---|
| [`@dimforge/rapier3d`](https://www.npmjs.com/package/@dimforge/rapier3d/v/0.21.0) | dependencies | `^0.21.0` | `0.21.0` | Apache-2.0 |
| [`@dimforge/rapier3d-simd`](https://www.npmjs.com/package/@dimforge/rapier3d-simd/v/0.21.0) | dependencies | `^0.21.0` | `0.21.0` | Apache-2.0 |
| [`@rive-app/canvas-advanced`](https://www.npmjs.com/package/@rive-app/canvas-advanced/v/2.61.0) | dependencies | `2.61.0` | `2.61.0` | MIT |
| [`animejs`](https://www.npmjs.com/package/animejs/v/5.0.1) | dependencies | `^5.0.1` | `5.0.1` | MIT |
| [`gsap`](https://www.npmjs.com/package/gsap/v/3.15.1) | dependencies | `^3.15.1` | `3.15.1` | Standard 'no charge' license: https://gsap.com/standard-license. |
| [`howler`](https://www.npmjs.com/package/howler/v/2.2.4) | dependencies | `^2.2.4` | `2.2.4` | MIT |
| [`lottie-web`](https://www.npmjs.com/package/lottie-web/v/5.13.0) | dependencies | `^5.13.0` | `5.13.0` | MIT |
| [`nipplejs`](https://www.npmjs.com/package/nipplejs/v/1.0.4) | dependencies | `^1.0.4` | `1.0.4` | MIT |
| [`partyserver`](https://www.npmjs.com/package/partyserver/v/0.5.10) | dependencies | `^0.5.8` | `0.5.10` | ISC |
| [`partysocket`](https://www.npmjs.com/package/partysocket/v/1.3.0) | dependencies | `^1.3.0` | `1.3.0` | MIT |
| [`three`](https://www.npmjs.com/package/three/v/0.188.0) | dependencies | `^0.188.0` | `0.188.0` | MIT |
| [`tweakpane`](https://www.npmjs.com/package/tweakpane/v/4.0.5) | dependencies | `^4.0.5` | `4.0.5` | MIT |
| [`zustand`](https://www.npmjs.com/package/zustand/v/5.1.0) | dependencies | `^5.1.0` | `5.1.0` | MIT |
| [`@cloudflare/vitest-pool-workers`](https://www.npmjs.com/package/@cloudflare/vitest-pool-workers/v/0.21.2) | devDependencies | `^0.21.2` | `0.21.2` | MIT |
| [`@electron/packager`](https://www.npmjs.com/package/@electron/packager/v/20.3.1) | devDependencies | `^20.3.1` | `20.3.1` | BSD-2-Clause |
| [`@types/three`](https://www.npmjs.com/package/@types/three/v/0.188.0) | devDependencies | `^0.188.0` | `0.188.0` | MIT |
| [`electron`](https://www.npmjs.com/package/electron/v/45.7.0) | devDependencies | `^45.7.0` | `45.7.0` | MIT |
| [`happy-dom`](https://www.npmjs.com/package/happy-dom/v/20.11.2) | devDependencies | `^20.10.6` | `20.11.2` | MIT |
| [`knip`](https://www.npmjs.com/package/knip/v/6.53.0) | devDependencies | `^6.53.0` | `6.53.0` | ISC |
| [`meshoptimizer`](https://www.npmjs.com/package/meshoptimizer/v/1.1.1) | devDependencies | `^1.1.1` | `1.1.1` | MIT |
| [`playwright`](https://www.npmjs.com/package/playwright/v/1.65.2) | devDependencies | `^1.65.2` | `1.65.2` | Apache-2.0 |
| [`sharp`](https://www.npmjs.com/package/sharp/v/0.35.6) | devDependencies | `^0.35.6` | `0.35.6` | Apache-2.0 |
| [`three.quarks`](https://www.npmjs.com/package/three.quarks/v/0.18.0) | devDependencies | `0.18.0` | `0.18.0` | MIT |
| [`typescript`](https://www.npmjs.com/package/typescript/v/7.0.2) | devDependencies | `^7.0.2` | `7.0.2` | Apache-2.0 |
| [`vite`](https://www.npmjs.com/package/vite/v/8.4.2) | devDependencies | `^8.4.2` | `8.4.2` | MIT |
| [`vite-plugin-wasm`](https://www.npmjs.com/package/vite-plugin-wasm/v/3.6.0) | devDependencies | `^3.6.0` | `3.6.0` | MIT |
| [`vitest`](https://www.npmjs.com/package/vitest/v/4.1.10) | devDependencies | `^4.1.10` | `4.1.10` | MIT |
| [`wrangler`](https://www.npmjs.com/package/wrangler/v/4.171.1) | devDependencies | `^4.171.1` | `4.171.1` | MIT OR Apache-2.0 |

<!-- npm-credits:end -->

### Distribution notes

- Manifest sections describe how npm installs packages. The client imports `three.quarks` for contact effects from `src/effects/contactPool.js` and knockout experiments from `src/effects/quarksKo.js`. Electron runs the desktop app. Both appear in devDependencies.
- The client uses Three.js, Rapier (SIMD and standard), Zustand, Howler, GSAP, Lottie, anime.js, Tweakpane, nipplejs and partysocket. The Worker uses partyserver. The browser supplies WebRTC. Cloudflare Calls supplies TURN relay credentials.
- The [Windows notice and media review](../planning/store-media.md) covers the portable ZIP, included licenses and unresolved source records. The desktop packager uses upstream notices for nipplejs and Tweakpane.

### Dev-only (not an npm dependency)

| Category | Name | Where used | Version | License | Link |
|---|---|---|---|---|---|
| Debug console | Eruda | Loaded from CDN on localhost / LAN only (`index.html`) | Not pinned | MIT | `https://github.com/liriliri/eruda` |

**Three.js examples** (same MIT license as Three.js): `CSS2DRenderer`, `EffectComposer`, `OutputPass`, `RenderPass`, `ShaderPass`, `UnrealBloomPass`, `FXAAShader`, `RoomEnvironment`, `Reflector`, `BufferGeometryUtils`, `GLTFLoader`, `DRACOLoader`, `GLTFExporter` — imported from `three/examples/jsm/` in `src/`.

**Copied from Three.js 0.187.0** (MIT, `src/graphics/gtao/LICENSE`): `GTAOPass`, `GTAOShader` and `PoissonDenoiseShader` in `src/graphics/gtao/`. Three.js 0.188 [removed them](https://github.com/mrdoob/three.js/pull/36077). High uses them for contact shading.

---

## Fonts

Self-hosted under `public/fonts/` (`fonts.css` + latin woff2). Refresh with `npm run fonts:fetch`.

| Font | Role | License | Link |
|---|---|---|---|
| Road Rage | Display / titles | SIL OFL-1.1 | `https://fonts.google.com/specimen/Road+Rage` |
| Russo One | UI headers | SIL OFL-1.1 | `https://fonts.google.com/specimen/Russo+One` |
| Goldman | Mono / body UI incl. HUD timer (400, 700) | SIL OFL-1.1 | `https://fonts.google.com/specimen/Goldman` |
| Bungee | Boot splash / kill feed | SIL OFL-1.1 | `https://fonts.google.com/specimen/Bungee` |
| Space Mono | Boot mono / debug (400) | SIL OFL-1.1 | `https://fonts.google.com/specimen/Space+Mono` |

Fallbacks only (not shipped): system-ui, Archivo Black (CSS fallback for Bungee).

---

## Services / hosted dependencies

| Name | Purpose | Link |
|---|---|---|
| Cloudflare Workers | Serverless host for assets + partyserver Durable Objects (free tier capable) | `https://workers.cloudflare.com/` |
| Cloudflare Calls | TURN credential minting for WebRTC P2P (env: `CF_ACCOUNT_ID`, `CF_CALLS_KEY_ID`, `CF_API_TOKEN`) | `https://developers.cloudflare.com/calls/` |
| unpkg | CDN fallback for Eruda (local/LAN dev only) | `https://unpkg.com/` |
| jsDelivr | CDN fallback for Eruda (local/LAN dev only) | `https://www.jsdelivr.com/` |

---

## Audio (`public/sounds/`)

Wyatt confirmed that he generated all 14 menu and arena tracks on Suno Pro and personally recorded the 61 English announcer clips, including retakes. He recalls both Freesound CC0 and Suno sources for effects. Only the linked Freesound edits below have confirmed individual Freesound sources. See the [source confirmations](../planning/store-media.md#wyatts-source-confirmations) for private records still needed.

| File | Type | Source | License / notes |
|---|---|---|---|
| `gameplay/*.opus` | Rolling, jump and landing, grocery spill, banana slip, bag pickups, steal, checkout, edge recovery, flyby, cargo motion, braking, respawn, destruction, bot pursuit, toll, lead change and full basket | OpenAI Sound effects, original project synthesis and existing game effects | Twenty-one edited clips. The destruction mix includes layers from the earlier death effects. The cart impacts, charge and boost retain their original recordings. |
| `stamp-*.opus` | Receipt, personal best, ready and chapter cues | Original synthesized stamp impacts and chimes | Rendered audio only. |
| `unlock.opus` | Reward chime | Original Gold Shades preview cue, rendered with Tone.js | Audio file only. No music or Tone.js runtime. |
| `menu.opus` | Music | Created with [Suno](https://suno.com/) | Wyatt confirmed Suno Pro. |
| `menu2.opus` | Music | Created with [Suno](https://suno.com/) | Wyatt confirmed Suno Pro. |
| `music.opus` | Music | Created with Suno | Wyatt confirmed Suno Pro. |
| `song2.opus` | Music | Created with Suno | Wyatt confirmed Suno Pro. |
| `song3.opus` | Music | Created with Suno | Wyatt confirmed Suno Pro. |
| `song4.opus` | Music | Created with Suno | Wyatt confirmed Suno Pro. |
| `cup/VHS_001–003.opus`, `cup/orientation-score.opus`, `cup/orientation-effects.opus` | Another Day at Work | OpenAI Sound | Original generated narration, music and Foley edited for the [opening](../planning/produce-problems-audio.md). |
| Chapter 1 `cup/` dialogue and `orientation-hall.opus` | Gary, Karen, Kevin and Wayne | OpenAI Sound | [31 character lines](../planning/produce-problems-audio.md#chapter-1-voice-and-effects-pass) and a filtered hallway edit of two lines from Personal Expression. |
| `cup/*-effects.opus` for Scenes 2–10 | Chapter 1 Foley | OpenAI Sound | Original prop recordings layered with effects from the opening. Edited in [early-foley.mjs](../../scripts/cine/early-foley.mjs) and [late-foley.mjs](../../scripts/cine/late-foley.mjs). |
| Five unused or fallback `cup/` prototypes and `UB01_*.opus` | Windows timing dialogue | Microsoft Zira, David and Mark (Windows SAPI) | `KAREN_001`, `KAREN_003`, `KAREN_014`, `KEVIN_001`, `WAYNE_001` and [five Chapter 2 opening lines](../planning/unauthorized-break-screenplay.md#audio--temporary-voice-status). Review before release. |
| `cup/PP03-fanfare.opus`, `cup/PP06-ascent.opus`, `cup/UB01-patrol.opus` | Chapter 1 & Chapter 2 scores | Original project synthesis | [Generator sources](../planning/store-media.md) and [`scripts/cine/zero-tolerance-score.mjs`](../../scripts/cine/zero-tolerance-score.mjs) |
| `last-checkout-1.opus`, `last-checkout-2.opus` | Music | Wyatt supplied Checkout.mp3 and Checkout (1).mp3 | Input rights pending |
| `src/effects/drift-caster.wav`, `src/effects/drift-ready.wav` | Drift feedback | GAME-15 | Source records pending |
| `red-rock-rim.opus` | Red Rock Rim music | `Slickrock (4).mp3` | Supplied by project author |
| `red-rock-rim-2.opus` | Red Rock Rim music | `Slickrock (1).mp3` | Supplied by project author |
| `storerooms.opus`, `storerooms2.opus` | Music | Mixcraft exports, 3df86b8e | Track inputs pending |
| `nightshift.opus`, `nightshift2.opus` | Music | 2dab6ac1, artist tag wyabro | Source records pending |
| `clang.opus`, `vent-whoosh.opus`, `explosion-add.opus` | Effects | See media review | Source records pending |
| `cactus-bounce.opus` | SFX | [Cartoon_boing.aif by vrodge](https://freesound.org/people/vrodge/sounds/119518/) | CC0, trimmed and leveled |
| `ambience/slickrock_bed.opus` | Ambient bed | [Wind light desert day steady eerie with crickets by kyles](https://freesound.org/people/kyles/sounds/454361/) | CC0, excerpted and crossfaded |
| `cart-crash`, `cart-crash-2`, `cart-crash-3`, `kill-confirm`, `water-splash`, `Boost`, `Death`, `Hop`, `Floor`, `Charge_up`, `countdown_1/2/3`, `countdown_go` | SFX | Project / recorded | Shipped as `.opus`; source not individually recorded in repo |

Per-arena ambient beds and announcer stings live under `public/sounds/ambience/` and `public/sounds/announcer/` — see [ambience.md](./ambience.md) and [announcer.md](./announcer.md).

Audio under `public/sounds/` ships as Opus. Two drift effects ship as WAV files. Some additional in-game feedback is **procedural** (Web Audio API oscillators in `src/sfxSynth.js` / `src/announcer/announcerStings.js`).

---

## 3D models & geometry

**Cart body.** Wyatt generated the original model on a paid Tripo account. Codex rebuilt the playable cart from that model. The game files include `cartrave4-draco.glb` and `cart-clash-base-draco.glb` under `public/models/`, with masters under `art/models/`. Props include `groceries/` and `sunglasses-visor.glb`. Pattern masks sample a second UV channel — see [cart-pattern-reuv.md](../guides/cart-pattern-reuv.md). Compress with `npm run compress:rave-gltf`.

Wyatt reports that the project also uses models and artwork generated with tools from Anthropic, OpenAI, Google and others, including Grok and Cursor. The [media inventory](../planning/store-media.md) distinguishes project-wide tool use from file-specific evidence.

**Arenas and most scene dressing** are **procedurally built in code** (`src/levels/arena.js`, `src/levels/`, `src/sceneExtras.js`, etc.) from Three.js primitives and custom mesh builders — not third-party marketplace packs.

> **Note (July 2026):** Arena floor colliders use `convexHull` + primitive colliders (cuboids) rather than trimesh for stability and performance.

### NVIDIA SimReady Assets

Record each model use on one line with the model name, source, license, scene and changes. The shipping bay and two-parcel scenes are local acceptance tests.

<!-- simready-credits:start -->
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Storerooms shipping bay · converted USD to GLB with PBR materials, reduced textures to 1024 px maximum, scaled to 0.7721×, placed 5 instances, adjusted rotation, added 5 fixed box colliders.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Storerooms shipping bay · converted USD to GLB with PBR materials, reduced textures to 1024 px maximum, placed one instance.
- [`pallet_wood_recycled_a05`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/pallet_wood_recycled_a05) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Storerooms shipping bay · converted USD to GLB with PBR materials, reduced textures to 1024 px maximum, scaled to 1.072×, placed one instance, added a fixed box collider.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Two parcels with safety cone · converted USD to GLB with PBR materials, reduced textures to 1024 px maximum, scaled to 0.7721×, placed 2 instances, adjusted rotation, added 2 fixed box colliders.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Two parcels with safety cone · converted USD to GLB with PBR materials, reduced textures to 1024 px maximum, placed one instance, adjusted rotation.
<!-- simready-credits:end -->

The following adaptations appear in Cart Clash. The [shipped notices](../../public/models/simready/ATTRIBUTION.txt) accompany the [original license](../../public/models/simready/LICENSE.txt).

<!-- simready-game:start -->
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Storerooms · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated and instanced shipping boxes on the booths, racks and pit shelves, tinted stock and reapplied department markings and barcodes.
- [`pallet_wood_recycled_a05`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/pallet_wood_recycled_a05) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Storerooms · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, fitted and instanced wooden pallets beneath booth, shelf and pit loads.
- [`vehicle_forklift_red_c01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/vehicle_forklift_red_c01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Another Day at Work (standard tape) · converted USD to GLB, split tiled materials, simplified geometry, resized maps to 512 px WebP, repainted gold, fitted wheelbase, extended forks, added CR-97 sign and beacon, rigged wheels and mast and rendered the transfer shot.
- [`vehicle_forklift_red_c01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/vehicle_forklift_red_c01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Another Day at Work (no-flashes tape) · converted USD to GLB, split tiled materials, simplified geometry, resized maps to 512 px WebP, repainted gold, fitted wheelbase, extended forks, added CR-97 sign and beacon, rigged wheels and mast and rendered the transfer shot.
- [`vehicle_forklift_red_c01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/vehicle_forklift_red_c01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Another Day at Work (reduced-motion still) · converted USD to GLB, split tiled materials, simplified geometry, resized maps to 512 px WebP, repainted gold, fitted wheelbase, extended forks, added CR-97 sign and beacon, rigged wheels and mast and rendered the transfer shot.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Third Principle · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Employee of the Month · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 108 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Staff Refreshments · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Where’s Dennis? · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Gary retry · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Refrigeration · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Dismissal (inspection) · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Dismissal (checklist) · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Dismissal (shutter) · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Dismissal (closing) · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · That Was Organic · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated, tinted and instanced 60 rack cartons and added shipping barcodes.
- [`bucket_mop_yellow_b01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/bucket_mop_yellow_b01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Freight Elevator · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled and rotated the empty bucket beside the mop and fitted a contact shadow.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Do Not Move · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled, rotated and stacked three cartons and added the MOTION SENSORS labels.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Zero Tolerance · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s animated sliding prop.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Enhance · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Binder · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Do Not Move · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Stakeout · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Lockdown · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Active Investigation · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Active Investigation (retry) · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Code Brown · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Escorted Out · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Asked to Leave · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Exit Footage · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`construction_trafficCone_18inch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/construction_trafficCone_18inch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Chapter 2 travel · converted USD to GLB, simplified geometry, compressed with Draco, resized PBR maps to 512 px WebP, scaled the cone and aligned its base to Greg’s stage mark.
- [`misc_speaker_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/misc_speaker_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Cart Rave · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, removed the perforated grille to expose the cones, rebuilt hard edges, baked a single 512 px atlas material, lowered metalness, added violet fill and instanced four tilted stage monitors.
- [`case_c02`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/case_c02) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Cart Rave · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt hard edges, baked one 512 px atlas material, lowered metalness, added violet fill and scaled and stacked four touring cases in pairs.
- [`misc_headphones_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/misc_headphones_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Cart Rave · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, consolidated maps into one 256 px material, lowered metalness, added violet fill, fitted to the mixer and added pulsing cyan rings.
- [`chair_office_fabric_manager_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/chair_office_fabric_manager_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Storerooms · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, fitted and instanced 16 office chairs with a warm upholstery tint at the pile’s original angles.
- [`furniture_couch_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/furniture_couch_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Storerooms · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, scaled and tilted four instanced couches and warmed the fabric finish in the central pile.
- [`desk_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/desk_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Storerooms · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, added an oak tint and scaled and tilted ten desks as instances in the central pile.
- [`cabinet_file_d01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/cabinet_file_d01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Storerooms · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt normals, tinted steel, fitted and angled ten instanced filing cabinets in the pile and added HOLD labels.
- [`warehouse_VentilationFan_wallMounted_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/warehouse_VentilationFan_wallMounted_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Sundial Station · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, reoriented and scaled six wall fans to fit the under-deck air returns and instanced them in groups of three.
- [`warehouse_EF_electricPanel_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/warehouse_EF_electricPanel_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Sundial Station · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rotated and scaled twelve electrical cabinets to the original recesses and instanced them on orange mounting plates.
- [`warehouse_VentilationFan_wallMounted_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/warehouse_VentilationFan_wallMounted_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Night Shift · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, isolated the rotor, rotated and flattened it to clear the grilles, added a blue zinc tint and 256 px steel normal map and animated three instances in the roof launchers.
- [`warehouse_VentilationFan_wallMounted_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/warehouse_VentilationFan_wallMounted_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Freight Elevator · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, isolated the rotor, rotated and flattened it to clear the grilles, added a blue zinc tint and 256 px steel normal map and animated three instances in the roof launchers.
- [`food_produce_strawberry_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/food_produce_strawberry_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Last Checkout · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rotated the fruit upright, brightened the skin and leaves and enlarged it to fit the moving train wagon.
- [`box_cardboard_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/box_cardboard_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Last Checkout · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, reduced maps to 512 px, scaled, tinted and instanced nine cartons on depot loading platforms and added tape and shipping labels.
- [`machine_vending_snacksDrinks_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/machine_vending_snacksDrinks_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Break Room · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt hard edges, rotated and scaled to the old cabinet, tinted housing red, adjusted glass transparency and added FRESH-ISH artwork, coils, stock, sandwich, price display, keypad and change flap.
- [`machine_vending_snacksDrinks_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/machine_vending_snacksDrinks_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · One Minute Late · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt hard edges, rotated and scaled to the old cabinet, tinted housing red, adjusted glass transparency and added FRESH-ISH artwork, coils, stock, sandwich, price display, keypad and change flap.
- [`machine_coffee_vending_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/machine_coffee_vending_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Break Room · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt hard edges, set the LCD’s unconnected metallic input to zero, lit the display, rotated and resized to fit the counter, tinted housing burgundy and added COFFEE and DECAF IS BROKEN decals.
- [`water_cooler_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/water_cooler_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Break Room · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt hard edges, resized for the arcade corner, tinted translucent plastic, brightened tap markers and fitted the bottle seat.
- [`computer_monitor_office_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/computer_monitor_office_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Enhance · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, scaled and paired the side monitors, added green standby rasters, support shelves and animated status lamps.
- [`computer_monitor_office_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/computer_monitor_office_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · The Binder · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, scaled and paired the side monitors, added green standby rasters, support shelves and animated status lamps.
- [`computer_monitor_office_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/computer_monitor_office_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Exit Footage · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, scaled and paired the side monitors, added green standby rasters, support shelves and animated status lamps.
- [`decor_plant_big_potted_c01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/decor_plant_big_potted_c01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Stakeout · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, scaled and mounted the plant on the existing sway animation.
- [`vehicle_forklift_red_c01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/vehicle_forklift_red_c01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Stakeout · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, removed mast, forks and controls, reshaped the cab and wheelbase into a tow tractor, baked 704 px PBR atlases, animated four wheels and added lamps, beacon, bumper, hitch and recycling trailer.
- [`vehicle_forklift_red_c01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/vehicle_forklift_red_c01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Exit Footage · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, removed mast, forks and controls, reshaped the cab and wheelbase into a tow tractor, baked 704 px PBR atlases, animated four wheels and added lamps, beacon, bumper, hitch and recycling trailer.
- [`computer_printer_office_a01`](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/computer_printer_office_a01) by NVIDIA · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Exit Footage · converted USD to GLB, simplified geometry, compressed with Draco, adapted maps to WebP, rebuilt hard edges, reduced maps to 512 px, tuned the plastic finish and fitted to the moving scanner lid, paper and output tray.
<!-- simready-game:end -->

---

## Textures / images

| Asset | Source | Notes |
|---|---|---|
| `public/favicon.ico`, `favicon-*.png`, `apple-touch-icon.png`, `android-chrome-*.png` | Project / generated | App icons |
| In-game textures | Procedural or code-generated | No external texture packs documented |

---

**Asset notes last updated:** December 26, 2026
