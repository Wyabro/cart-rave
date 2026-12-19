# GFX-ROOM • Six-arena HUD verification

Codex self-review on 18 December 2026. Local evidence in .diag-captures/hud6.
Baseline HUD from 178e2e35. Candidate src/ui/styles/hud.css Git blob
640e48a78b736cea97a3f8f934dd77de1e1b0c38 replaces two repeating gradients
with repeated solid shapes. Both builds loaded frozen CSS. No source change to
the HUD, cart materials, gameplay or rotation in this test.

## Results

Largest gap between running frames in the first second, in milliseconds.
Lower is better. The threshold is 100 ms.

| Arena | High WebGL before | After | Ultra WebGPU before | After |
|---|---:|---:|---:|---:|
| Cart Rave | 157.7 | 39.5 | 190.0 | 74.4 |
| Night Shift | 149.7 | 24.8 | 326.0 | **147.7** |
| The Storerooms | 154.5 | 28.6 | 151.8 | **206.0** |
| Red Rock Rim | 153.0 | 30.0 | 201.8 | 78.7 |
| Sundial Station | 197.7 | 20.7 | 298.5 | 63.3 |
| The Last Checkout | 152.3 | 31.7 | 198.2 | 30.6 |

The median of the 12 opening peaks fell from 173.9 to 35.6 ms.
Runs with an opening gap above 100 ms fell from 12 to 2. Across the sampled
windows the count of individual gaps above 100 ms fell from 13 to 4.
The automated threshold check remains red.

## Method

pairs.mjs used the local check-frame-gaps observer. Two instrumented Vite builds,
fresh headless Chrome per run, sequential, alternating which version ran first.
One pair per arena and tier. Same 1920 × 1080 buffer, four carts, Hard bots,
Solo Classic and keyboard cycle. Each sample stopped at the first poll after
12 seconds of play. Actual backend, tier, arena, cart count and dimensions passed
all 24 checks. No monitored renderer errors. Checkout used the Test Arena slot
with the loopback Solo guard and a positive scene marker. No public room.
Bot paths, machine load and driver caches can vary. This is an opening comparison.
Do not extrapolate to full rounds, low-end hardware or independent human play.

## Follow-up traces

- Night Shift Ultra had a 147.7 ms opening gap. A separate trace reproduced
  207 ms with the HUD visible and 142 ms with page overlays hidden. GPU main
  thread WebGPU tasks lasted 127 and 151 ms. A separate 154 ms gap at 2.53 s
  fell outside the detailed trace window.
- The Storerooms Ultra regressed in this pair. Gaps of 206 and 198 ms at
  0.33 and 0.56 s repeated at 209 and 196 ms with overlays hidden.
  WebGPU tasks took 206 and 200 ms in that control.
- Both affected arenas requested pipelines labelled Material_tripo_part_0
  immediately before the stalls. This is the cart frame in cartRaveGltf.js.
  Pipeline request times do not prove compile duration. Compare the cart frame
  pipeline variants in warmup and live play before changing any shaders.
- The Storerooms High gap of 204 ms at 9.79 s overlapped a 206 ms main-thread
  long task. No respawn transition coincided with it. The targeted repeat did
  not reproduce it. Keep CPU sampling separate from the Ultra investigation.
- A full 150 s Cart Rave High run reached the podium. A 127 ms gap at
  145.129 s aligned with a 126.8 ms GPU raster flush beginning at 145.125 s.
  Earlier local full rounds also stalled at 145.13 s. Isolate the overlay
  element painted in the final five seconds. A separate 216 ms gap at 105.97 s
  aligned with a 216 ms main-thread task outside the detailed GPU trace.
  Neither observation identifies an individual CSS rule.

## Cart warmup and timer results

Codex ran one automated Solo Classic round to podium per build and arena.
The local baseline used the opening HUD fix in 8abf8ed3. Both builds used
the same arena sources, four carts, Hard AI, 1920 x 1080 and the same timed
input sequence. Each pair used a fresh headless Playwright process per run.
High used Chromium headless shell. Ultra used bundled Chromium. The observer
checked the renderer, tier and cart count. The tests used loopback only.
The runs had different contacts and respawn times. These are single samples.

| Arena | First second peak ms | Full peak ms | Frames over 100 ms | Last 5 s peak ms | Late GPU raster flush peak ms |
| --- | --- | --- | --- | --- | --- |
| Night Shift Ultra WebGPU | 264 → 90 | 264 → 90 | 7 → 0 | 163 → 12 | 135.7 → 1.3 |
| The Storerooms Ultra WebGPU | 139 → 41 | 374 → 235 | 8 → 2 | 47 → 52 | 1.3 → 1.1 |
| Cart Rave High WebGL | 19 → 19 | 460 → 48 | 6 → 0 | 133 → 48 | 116 → 1.1 |

The hidden play-entry render now includes off-screen cart frames on both
Ultra arenas. Respawn reuses the same cart's node material only if its graph
key and geometry match. Live Material_tripo_part_0 requests fell from 31
and 36 to zero. Labels can also cover cargo. Request counts do not measure
compile time. The change can move work to loading. Startup cost was not timed.

An accelerated HUD clock reproduced a 129 ms flush when the rounded gradient
reached 3%. Removing the radius alone left a 96 ms flush near 1% in a full
High round. For the last 5% within ten seconds, the fill now uses solid
alert red and the rounded track clips it. Width and clock timing are unchanged.
The Storerooms baseline did not reproduce the timer stall.

The remaining 235 and 204 ms gaps at 60.57 and 60.88 s in The Storerooms
had no nearby pipeline creation or recorded main-thread long task. The
detailed GPU trace covered the end of play only. Codex should trace that
mid-round interval separately. Other trials showed grocery pipelines near
some delays. This does not establish a cause for the two remaining gaps.

Evidence is local in .diag-captures/fix19. See the Ultra base and reuse JSON
files and the High old and new JSON files. Exclude the two short headless
shell trials that fell back to WebGL. Vite auto-open is off for development
and preview. Port 5326 was idle when checked. Its owner is unknown.
Codex self-review only. Human, independent, multiplayer and midrange checks
remain open. No changes to rotation, simulation or release state.

## Storerooms mid-round trace

Codex self-review on b50f5f21. The trace build was index-CBarAB1N.
The repeat used index-5kAzZl2R from the same source revision.
Run the following commands from the worktree in PowerShell. The first command
enables Chrome tracing for seconds 55–65 of both rounds. Allow about 750 MB
for the two local traces. The running- marker gives elapsed milliseconds
at the trace marker. Subtract that value from the marker timestamp in
milliseconds to align the trace with the frame file.

    $env:CC_TRACE_MID = "1"
    node scripts/check-frame-gaps.mjs --full --arena=backrooms --tier=ultra
    Remove-Item Env:CC_TRACE_MID
    node scripts/check-frame-gaps.mjs --full --arena=backrooms --tier=ultra

Solo Classic, four carts, Ultra WebGPU, 1920 × 1080. Each round ran for
150 seconds. Local files are under .diag-captures in the mid61 worktree.
The first pair used frame-gaps-jTX3RX. The repeat used frame-gaps-yPSiwd.

| Run | Peak at 55–65 s (ms) | Full peak (ms) | Gaps over 100 ms |
| --- | ---: | ---: | ---: |
| Trace | 28 | 45.9 | 0 |
| Trace rematch | 17 | 130.6 | 2 |
| Repeat | 19.6 | 44.4 | 0 |
| Repeat rematch | 32.6 | 40.9 | 0 |

Four cart returns occurred across the two trace windows. Neither original
pause repeated there. The traced rematch failed the full-round limit at
103.905 s and 133.432 s. Both gaps overlapped main-thread work of 82 and
96 ms respectively. Chrome reported 196 long tasks from 90.8 to 137.1 s.
No cart changed respawn state within one second of either gap. The rematch
requested no render pipelines. The trace ended before these gaps.

Both rounds without tracing passed. Neither recorded a long task. The
results do not establish a cause for the earlier gaps or prove a fix.
Codex should capture the next long-task burst if it recurs. Independent
review, multiplayer and midrange hardware checks remain open.

QA passed 3,161 tests and replay regression. Production build index-DCRRkkN8
passed. The Storerooms Classic recording backrooms-classic-confirm.ccr
from f8a36dc4 matched all 8,991 steps with no first difference. This checks
simulation only. The script does not change the game or normal builds.
