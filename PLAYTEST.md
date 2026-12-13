# Human playtests

No session is scheduled. Kimi checks the build first. Group checks by setup.
Record build IDs, hardware, result and the first failed step. Attach a clip for visual issues.

## A · Windows and browser · waits for PORT-01 and a Steam test build

1. Install on a second PC. Join a browser friend by code. Try an old client and check the update prompt.
2. Switch fullscreen, Alt-Tab and return. Check audio focus. Reconnect the controller.
3. Finish all six arenas together. Disconnect the host, check control and score after migration, then rematch.
4. Report stalls and lost input. Kimi compares frame times to Chrome before Wyatt decides on Electron.

## B · Browser checks · QA-01 triage

Triaged on `b0c49777`: **14 human, 1 automated, 0 exact duplicates, 0 obsolete**.
Keep the [original steps](docs/planning/BACKLOG.md). Shared setup does not merge verdicts.
The optional console also includes PREFLIGHT and EXPORT. Neither is a gameplay check.

| Setup | Disposition | What to judge | Existing checks |
|---|---|---|---|
| Solo | Human | Launcher feel, impact and boost clarity, sunset contrast | NIGHT-SHIFT-POLISH-PT-1, PREMIUM-UPGRADE-1, SUNDIAL-COAST-1 |
| Mobile | Human | HUD readability during boosts | PREMIUM-UPGRADE-1 |
| Slickrock | Human | Canyon depth, fin bases, wall shapes, daylight and dust at speed | SLICKROCK-ART-PT-1, SLICKROCK-FACES-PT-1, SLICKROCK-GEOLOGY-PT-1, SLICKROCK-LIGHT-PT-1, SLICKROCK-SPINDRIFT-PT-1, SLICKROCK-WALLS-PT-1 |
| Storerooms | Human | Sign size, inward dust and wet floor visibility | STORE-SIGN-SIZE-PT-1, STORE-SUCTION-DRIFT-PT-1, STOREROOMS-FLOOR-PT-1 |
| Two PCs | Human | Check the guest view for jumps. Capture F8 on both PCs. Batch the session; record separate verdicts. | NET-LAG-PT-2, SNAP-FINITE-PT-1 |
| Launch day | Automated; defer production confirmation | Fifth player enters another room | SHARD-PT-2 |

- Split **PREMIUM-UPGRADE-1** into desktop VFX and mobile HUD verdicts. **SUNDIAL-COAST-1** is a parent implementation ID, not a PT-style ID.
- Geometry and unit coverage supplement the driving-camera checks; they do not replace visual judgment.
- **SHARD-PT-2** has unit/PartyDO overflow coverage and previous 5/5 rig evidence. Confirm launch-day `quickplay_shard_assigned` analytics; do not require a five-human session now.

## C · Two PCs · PORT-03B

Run the [short frozen-build LAN session](docs/planning/port-03b-two-pc-playtest.md): room join, 60-second drive, one podium/rematch, host migration, and F8 evidence. Record the actual manifest bundle on both PCs.

## D · Themed baskets · BASKET-QA · waits for Gemini

1. Select Groceries and Rave Crew using only a controller. Reload and confirm the selected chip and preview remain correct.
2. From the normal driving camera, drive and boost with each collection. Check that the cargo is recognizable, the cart/edge/rivals remain readable, and no basket geometry blocks forward sight lines.
3. Knock out each collection in a four-player Friends room. Confirm every detached item belongs to the victim's selected collection and the old cargo is gone after respawn/rematch.
4. Compare the automated driving-camera captures in `shots/basket-qa/`; attach a clip for clipping, visibility, animation, or spill-motion defects. Record build ID, GPU, resolution, and quality tier.

## Results

Append one line per session with date, build, setup, passed IDs, failed IDs and owner.
Return bugs to the responsible owner in [TASKS.md](TASKS.md).
