# GFX-2 · First-use effects on Cart Rave

High and Ultra now prepare debris in the existing play-entry render. A temporary group uses the shared can, wire and shard geometry and the same material settings as the live pool. It stays out of the particle update loop. The main camera and floor mirror both submit these three meshes. The renderer keeps the materials until the pool is replaced.

The group is removed in a finally block. The change adds no render pass and does not change the viewport, render target, reflection settings, shadows or post-processing. Existing anchors already cover nitro streaks, explosions, smoke, sparks, scrap, points and the shaft flare. Direct WebGPU compile calls remain disabled.

## Reproduction and checks

An early forced knockout linked a transparent double-sided basic material during play. WebGPU reported front and back faces. The first attempt placed the group in front of the camera. A WebGL trace showed six draws into the composer but none into the mirror. The first live spill then linked a back face from below the floor. Disabling frustum culling only for the three temporary meshes covered the mirror.

Local Chrome, RTX 4090, 1920 × 1080, solo Classic, three parked bots. The two builds use a42b5716 game sources with concurrent gameplay edits excluded. The second includes the two warm-up source changes. The diagnostic waited for a running round, charged and released nitro, placed the cart in the pit, confirmed shatter and checked the return to spawn. The table reports navigation to the running flag, then the longest browser frame interval in each phase. The knockout column includes the explosion. Startup does not measure first accepted input.

| Build | Renderer | Running (s) | Nitro (ms) | KO (ms) | Respawn (ms) | New requests during nitro / KO / respawn |
|---|---|---:|---:|---:|---:|---|
| index-Bpxe4LlA | WebGL High | 27.15 | 14.8 | 87.9 | 22.5 | 1 / 0 / 0 |
| index-BRXCaWiN | WebGL High | 21.44 | 8.4 | 49.6 | 12.2 | 0 / 0 / 0 |
| index-Bpxe4LlA | WebGPU Ultra | 22.95 | 15.4 | 62.9 | 53.7 | 4 / 0 / 0 |
| index-BRXCaWiN | WebGPU Ultra | 27.10 | 20.3 | 68.5 | 74.7 | 1 / 0 / 0 |

The baseline created debris programs during nitro in the matched comparison and during knockout in earlier runs. The updated run made no late debris requests. One Ultra cart material requested a reflection pipeline during nitro. Eight more Ultra requests occurred between the running flag and nitro. Frame stalls remain even without new requests. Repeat before drawing conclusions about speed. The Ultra running flag came 4.15 seconds later in this pair. Earlier baseline starts varied by more than that. Test midrange hardware and profile the remaining cart material before adding more warm-up work.

Local evidence in `.diag-captures/gfx1b/` includes confirm.mjs, fxreport.cjs, auto-fxpre3 (High), auto-fxpre2 (Ultra), auto-fxmirror (both), and auto-glcheck (initial mirror miss). The integrated workspace client also built as index-CmrxkmH-.

## Self-review

Reviewed the changes in src/effects/ambientParticles.js and src/orchestration/levelOrchestration.js. The new tests in tests/effects/debrisWarmup.test.js check material settings, visibility, reuse, disposal and cleanup after a failed render. All six focused warm-up tests passed. Independent review and midrange measurements remain open.
