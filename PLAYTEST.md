# Human playtests

No session is scheduled. Kimi checks the build first. Group checks by setup.
Record build IDs, hardware, result and the first failed step. Attach a clip for visual issues.

## A · Windows and browser · waits for PORT-01 and a Steam test build

1. Install on a second PC. Join a browser friend by code. Try an old client and check the update prompt.
2. Switch fullscreen, Alt-Tab and return. Check audio focus. Reconnect the controller.
3. Finish all six arenas together. Disconnect the host, check control and score after migration, then rematch.
4. Report stalls and lost input. Kimi compares frame times to Chrome before Wyatt decides on Electron.

## B · Browser checks pending QA-01 triage

Keep the [original steps](docs/planning/BACKLOG.md) until Kimi confirms coverage.
The optional console also includes PREFLIGHT and EXPORT. Neither is a gameplay check.

| Setup | What to judge | Existing checks |
|---|---|---|
| Solo | Launcher feel, impact and boost clarity, sunset contrast | NIGHT-SHIFT-POLISH-PT-1, PREMIUM-UPGRADE-1, SUNDIAL-COAST-1 |
| Mobile | HUD readability during boosts | PREMIUM-UPGRADE-1 |
| Slickrock | Canyon depth, fin bases, wall shapes, daylight and dust at speed | SLICKROCK-ART-PT-1, SLICKROCK-FACES-PT-1, SLICKROCK-GEOLOGY-PT-1, SLICKROCK-LIGHT-PT-1, SLICKROCK-SPINDRIFT-PT-1, SLICKROCK-WALLS-PT-1 |
| Storerooms | Sign size, inward dust and wet floor visibility | STORE-SIGN-SIZE-PT-1, STORE-SUCTION-DRIFT-PT-1, STOREROOMS-FLOOR-PT-1 |
| Two PCs | Check the guest view for jumps. Capture F8 on both PCs. | NET-LAG-PT-2, SNAP-FINITE-PT-1 |
| Five players, deferred | Fifth player enters another room | SHARD-PT-2 |

## Results

Append one line per session with date, build, setup, passed IDs, failed IDs and owner.
Return bugs to the responsible owner in [TASKS.md](TASKS.md).
