# GFX-13 · Cart Rave match and loading tests

Codex self-review on ce9563e9. The isolated copy kept concurrent code edits out of the game. Other local capture work overlapped some tests. The results show what happened in these runs. They do not establish a causal FPS change.

Each condition used a full 150-second Solo Classic match. One player used repeating steering and jump inputs. Three Hard bots chose their own actions. Chrome used the RTX 4090 at 1280 × 720. All four matches reached the podium. All 12 launches used the requested renderer and preset with four carts and no recorded page or console errors.

| Preset | Preparation | Contacts | Credited KOs | FPS | p95 gap, ms | Gaps over 50 ms | First KO peak, ms | Later median peak, ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| High | Off | 52 | 18 | 122.5 | 14.9 | 11 | 50.4 | 10.2 |
| High | On | 46 | 20 | 136.5 | 14.7 | 3 | 20.0 | 10.0 |
| Ultra | Off | 41 | 12 | 112.1 | 15.0 | 32 | 74.1 | 20.5 |
| Ultra | On | 44 | 20 | 127.0 | 13.1 | 43 | 654.6 | 16.4 |

FPS measures visual updates. The 95th percentile is the gap at or below which 95% of intervals fall. Each KO peak covers the scoring interval and three subsequent intervals. The Ultra run with preparation had gaps of 9, 37, 655 and 367 ms around its first KO. The largest gap was 798 ms at 46.3 seconds. Both Ultra matches together had 71 of 75 long gaps outside KO windows. Trace CPU tasks, GPU work and respawns before assigning a cause.

## Startup

Each condition used the full match launch and two additional fresh browser launches. Times are medians. The preparation call excludes subsequent GPU work.

| Preset | Preparation | Play to carts ready | Play to driving | Driving range | Preparation call |
|---|---|---:|---:|---:|---:|
| High | Off | 12.13 s | 18.88 s | 17.65–19.21 s | 0.1 ms |
| High | On | 11.66 s | 18.56 s | 17.96–21.51 s | 2.4 ms |
| Ultra | Off | 15.69 s | 21.72 s | 21.20–27.37 s | 4.7 ms |
| Ultra | On | 17.45 s | 23.55 s | 20.12–29.99 s | 9.5 ms |

The startup ranges overlap. Repeat on an idle machine to isolate the loading penalty.

## Reproduction

Run an isolated Vite copy on 127.0.0.1 port 5196. Use the current repo root for the scripts. Run one Chrome process at a time. For each combination of high or ultra and cold or after, run the commands below with the corresponding arguments. Cold skips KO preparation. Both conditions render the full effects. The scripts write local data under .diag-captures/ko13. The original local report is index.html in that folder.

    node scripts/ko-match.mjs high cold 0
    node scripts/ko-match.mjs high cold 1 load
    node scripts/ko-match.mjs high cold 2 load
    node scripts/ko-match-summary.mjs
