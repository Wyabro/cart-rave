# Camera and arena review

19 December 2026. Codex self-review. The comparison point on `cart-clash` was `479fe683` with pending arena edits. All builds and tests below ran in separate local worktrees. The original comparison left `cart-clash` unchanged. The [Windows checkpoint](windows-playtest.md) now includes the spectator fix, cinematic camera, rival visibility, Red Rock shimmer and Sundial ocean changes. The combined arena experiment stays out.

## CAM-01

20 December 2026. Local retest on `d1104f0b`. All 98 tests passed across seven camera, spectator and guest impact suites. The live Rapier clearance test passed at 30, 60 and 120 Hz. Windows controller comfort and the two-PC host and guest comparison remain open.

**Integrated for CINE-10.** `cart-clash` includes `056660eb`, the later cinematic work and the new cart faces. See [the verification record](camera-feel.md#cine-10--replay-faces-victory-hop-and-finish-music). Two-PC controller comfort remains open.

1. On Sundial Station, the Friends host and two bots tied. The guest sat out. After the host fell, the bots continued. The old guest camera followed the parked cart under the arena. The host camera stayed in the death view for all 206 sampled frames after the effect.
2. Now the guest reads the latest spectator list from the host. Both cameras use the surviving driver's displayed position and rotation. The host switched 6 ms after the explosion. Both followed the same bot with zero target position error over 141 host and 143 guest frames after the fall.
3. Guest wall and floor hits now pass their existing impact type to the camera. The guest still estimates wall direction from velocity. Tests covered the message and camera response. Verify feel in [session G](../../PLAYTEST.md#g--camera-and-graphics-review).

The local comparison used two Chrome clients, High WebGL at 1280 × 720, and direct peer connections. Host diagnostic controls set the scores, advanced the timer and moved the host over the edge. The old build `index-Dt5EiYRf.js` failed four checks. The corrected build `index-SxX8Kcvp.js` passed all 13. See `.diag-captures/cam01-check/.diag-captures/{review-spectator,fixed-spectator}` for the images and reports. No physical controllers, separate PCs or relay were tested.

The candidate passed the build, type check and full QA with 3,219 tests. Both Classic fixtures matched at 200 and 600 steps. Blue Light completed 9,000 steps. Real Rapier clearance passed at 30, 60 and 120 Hz on the original candidate. The follow-up changes spectator selection and guest camera feedback. Physics and network messages stay unchanged.

## GFX-REG

**Hold the combined patch `22e61858`.** Its baseline `84cce094` included arena edits that were still pending on the main branch. The candidate built, passed type checking and passed 32 focused tests.

| Arena | Decision |
|---|---|
| Cart Rave | Keep the existing crowd. The revised effects code imports `crowdSectors` from the replacement crowd. Keep both out. Check fewer stage lights with the retained crowd before any lighting change. |
| Night Shift | Keep the current blinds and beat settings. The patch removes the lower blind detail on both renderers. The Low view showed the roof wall and skyline. It did not test the High window treatment. |
| Red Rock Rim | Consider the slower heat effect separately. The WebGL and WebGPU versions use rock coordinates. The Ultra drive kept the crest visible. Review motion through turns. |
| Sundial Station | Consider the ocean depth repair separately. Keep the wave changes in review. The new water samples rely on the matching texture data. Check glare and the two Medium pauses. |

### Driving measurements

Chrome 159 on a Ryzen 9 9900X and RTX 4090. Each row compares six seconds of Solo driving on the original and revised builds, in that order. Both used the same steering schedule with three bots. The actual encounters varied. The browser viewport was 1920 × 1080. Low rendered at 1440 × 810. High, Medium and Ultra rendered at 1920 × 1080. Ultra used WebGPU. The other presets used WebGL.

| Arena and tier | Mean ms before → after | 95th percentile ms | Longest gap ms |
|---|---:|---:|---:|
| Sundial High | 4.12 → 3.88 | 7.2 → 7.1 | 39.2 → 39.3 |
| Red Rock Ultra | 3.86 → 3.86 | 3.8 → 3.7 | 42.9 → 67.8 |
| Night Shift Low | 3.69 → 3.81 | 3.7 → 7.0 | 39.3 → 46.5 |
| Sundial Medium | 5.75 → 11.27 | 10.6 → 14.4 | 100.0 → 968.2 |
| Cart Rave High | 9.77 → 7.63 | 17.8 → 14.4 | 53.5 → 39.3 |
| Sundial Medium repeat | 4.42 → 4.35 | 7.2 → 7.2 | 35.7 → 42.8 |

The revised Medium run paused for 968.2 ms at 1.418 s and 557.2 ms at 4.219 s. Neither pause repeated. The cause is open. Browser frame intervals include work outside rendering. These samples cannot establish GPU execution time or an isolated hardware pass.

Both comparison commands returned 1. The logs contain canceled music requests on both builds while muted. No page, shader, context or HTTP asset errors appeared. Audio playback remains unverified. Captures and JSON are in `.diag-captures/gfxreg-check/.diag-captures/review/motion-JgOd3n` and `motion-k6371Z`. The builds were `index-BaokmRVK.js` and `index-Df8091_U.js`.

## GFX-ROOM

**Leave the timing repeat open.** Wyatt moved on to the camera review. The test tools are on `codex/gfx-room-friends` at `0287dd24`. The Ultra rematch in The Storerooms had one visible grocery group on all 46 observed local returns. The timing report rejected both clients' short frame logs. A build in the same worktree caused a local Worker reload during High. That test timed out. Repeat separately on named midrange hardware. See `docs/planning/gfx-room-hud.md` on that branch for the commands and limits.
