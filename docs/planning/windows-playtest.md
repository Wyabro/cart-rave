# Windows playtest · Cart Clash

[Current session](../../PLAYTEST.md) · [Integrated changes](windows-integration.md) · [Two-PC procedure](port-03b-two-pc-playtest.md)

## Start here

**CH1-BUILD · Local Windows candidate.** Use `release/CH1_BUILD.json` for [the Chapter 1 package checks](#chapter-1-package-checks) on `8227b9d5 / DireOveb`. This build combines the pacing, training, room, podium, cast and scene work with live reduced motion, UI-CLARITY and the updated audio credits. Use the manifest’s `sourceDist` for the matching browser build. Keep this candidate private.

The [parallel candidate](pt2-wave.md) adds the pacing, training, Break Room, podium, character and scene changes on `123c87e8 / rLJSKNxn`. Its manifest is `.diag-captures/dec27-wave/release/PT2_WAVE.json` in the main checkout. Resolve its artifact paths from the `dec27-wave` worktree. Keep this private candidate distinct from the combined build below.

Use `release/PT2_MERGED.json` for the [combined Windows playtest](playtest-02.md#combined-windows-playtest) on `3188a116 / 9UYlrN9m`. The dashboard compares the latest browser build with the original frozen manifest. Keep `release/PT2_SAVE.json` for the approved save controls, `release/PT2_CANDIDATE.json` for the first gameplay fixes and `release/FROZEN_COMPARISON.json` for the original comparison.

1. Open the executable listed in `artifacts.executable` in the selected manifest. Match `gitSha` and `bundle` to the adjacent `BUILD_INFO.json`. For another PC, verify the SHA-256 of `artifacts.portableZip`, then extract the entire folder. Steam is disabled. Windows and browser saves are separate.
2. The [guided pass](playtest-02.md#closeout) closed December 27 on bc860199 / CjGxyrJN. Keep that package for comparison. Use a disposable profile for reproduction and leave Wyatt’s Phase 2 checkpoint intact.
3. Select focused [Session H](../../PLAYTEST.md#h--campaign) retests from the [board](../../TASKS.md#next). Compare the Staff Refreshments finish with Match 2, Checkout Rush on Part-Time in both chapters, and contested Blue Light rings. Verify only the routes affected by a change.
4. Identity Theft, the headset and sports glasses survived a restart. After save or inventory edits, repeat the unlock, equip, reload and duplicate-reward checks. Keep other stamps and input paths separate.
5. Use the [grouped checklist](../../PLAYTEST.md#group-the-next-review-by-setup) for device, multiplayer and performance tests. The Last Checkout is available in Solo and Friends after unlocking it. Quickplay rotates through the other five arenas. Record the build, device, settings, arena and first failed step.

## Chapter 1 package checks

December 27 · Windows x64 · `8227b9d5 / DireOveb` · `release/CH1_BUILD.json` in the main checkout. Earlier packages and Wyatt’s profile stayed separate. The ZIP, executable, build record, notices and 393 shipped media files matched. All 567 browser files matched the packaged client byte for byte. Later PERF-35, arena art, HUD and menu font changes are outside this package.

The client build and full QA passed, including typecheck, all 4,871 tests in 452 files, Knip, generated indexes, health and four replays. A Storerooms circular drive test exceeded five seconds in a three-worker run. The one-worker run passed with the original limits. See `integrated-serial.log` below.

**Comparison only.** The earlier `release/CH1_ROOM.json` package (`86a7ee6e / BvYrf4mG`) passed 4,848 tests and four replays with one worker after test timeouts. Its first drive recorded no meaningful movement. The isolated retry passed, but the original cause remains unknown. Its notices predate the additional `Metal_04.wav` credit and fail the newer notices check. Use the integrated package above.

| Check | Result on this package |
|---|---|
| Chapter 1 | Free Drive, schedule, standings, stamps and Locker opened. The first match loaded four carts. The driving check recorded focus, full forward input, 33.63 m of travel and a clean quit. |
| Staged room visits | Nine temporary checkpoints showed the correct next action for matches 1–5, failed qualification, Challenge Gary, the Phase 2 retry and Rematch Gary. Fridge contents, props, camera and Arcade focus passed. Neither campaign record changed during the visits. |
| Reduced motion | Switching it on parked the train and stopped the camera. Switching it off in Free Drive restored movement. On return, Locker focus and both save records were unchanged. |
| How to Play | The first check read focus before the menu restored it on the next frame. After waiting for the original button to regain focus, the virtual controller retried all six skipped lessons and earned six passes. Solo driving, disconnect, reconnect and boost release passed. |
| Saves | Autosave, manual save, load, failed write, retry and restart passed. Equipment, volume and mute survived restarts. A copied save moved between two temporary profiles on one PC. |

Screenshots are in `.diag-captures/desktop-8227b9d5/`. The `integrated-*` logs and reports are in `.diag-captures/ch1-build-dec27/.diag-captures/`. The earlier drive logs are `room-cup.log` and `room-cup-retry.log`. The muted driving check covers the opening route and first match. Keep the natural Match 5 finish, listening, creative review, hardware and separate-PC checks open.

## Package and verify

Run from the repository root on Windows. To package a new candidate, choose a new manifest and use a clean worktree. The packager names the folder and ZIP after the client bundle and can replace an earlier copy of the same bundle. Skip this block for an existing package.

```powershell
npm run qa
if ($LASTEXITCODE) { throw "QA failed" }
$manifest = "release/CH1_$(git rev-parse --short HEAD).json"
if (Test-Path -LiteralPath $manifest) { throw "Manifest already exists" }
npm run desktop:pack -- --freeze "--manifest=$manifest"
if ($LASTEXITCODE) { throw "Packaging failed" }
```

For the December 27 package, run the checks from `.diag-captures/ch1-build-dec27/` with `$manifest = "release/CH1_INTEGRATED.json"`. This local copy resolves the same files under the main checkout’s `release/` folder. The notices check compares against source files, so use the matching worktree even after the main branch adds assets. For a fresh build, keep the working directory and manifest from the packaging step.

```powershell
foreach ($check in @("notices", "campaign-save", "cup", "howto", "saves", "cloud-save")) {
  node "scripts/check-desktop-$check.mjs" $manifest
  if ($LASTEXITCODE) { throw "Failed $check" }
}
npm run dashboard
```

Pass the same manifest to every command. Each check compares the package record with the manifest. Each launch verifies the loaded client. How to Play uses a virtual controller to skip, retry and complete all six lessons before Solo. Keep the window visible. Save transfer uses two temporary profiles on one PC. Use `--source` alone to test an unpackaged transfer. The settings check also accepts `--early-panels` alongside the manifest.

The separate display, focus, update and report checks still target the original comparison by default. The reports check deliberately crashes its test renderer and verifies the report locally. Keep the package, test saves and reports local. The [private test](../../PLAYTEST.md#chapter-1-private-test) still needs human review, separate PCs and approval for distribution.

## December 19 comparison only

The rest of this page records the earlier Windows build and its limitations. [Wyatt’s session](playtest-BQdKtMNs.md) ended after Red Rock Rim. Use the steps above for the current game.

### What changed

| Work | Integrated result |
|---|---|
| Chapter 1 and locker | `51353e28` includes the five-match schedule, rival memories, break room, Gary’s three phases, skippable scenes and rewards. Continue a saved phase after a loss or quit. Restart from phase 1 for a new chance at the uninterrupted win stamp. |
| Kevin | [Identity Theft](shift-cups-work.md#identity-theft) plays on the first qualifying stamp. The game uses a fixed pink cart, English captions and temporary speech and music in one mix. Reduced motion and missing video use a text scene. Friends shows animated portraits. |
| Camera and modes | The spectator, cinematic and rival visibility changes are together. `026605c3` includes Blue Light guest recovery from `e1973a42`. Checkout Rush runs in local Cart Rave Solo and the Cup. Friends supports Classic and Blue Light. Quickplay stays Classic. |
| Last Checkout | `97588da4` entered as `bec2e5fc`. The host and guest use round time for the belts. Guest prediction applies to the local cart. The inner boundary and stationary tile checks are included. [The arena](gfx19-integration.md) remains a development preview. It is absent from the Windows map picker and public rotation. |
| Red Rock and Sundial | `857fc0a8` entered as `11d0311c`. It slows the heat shimmer and corrects ocean depth. The [combined experiment](camera-arena-review.md#gfx-reg) remains out. Keep the current crowd and Night Shift blinds. |
| Windows | `e43c232c` skips the web player count on the packaged file protocol. The folder and ZIP include the media and third-party notices. `2f43a591` restores the locker focus outline. |

### Checks and limits

1. The integrated source at `8a0e638c` passed `npm run qa` with 3,602 tests across 351 files. A separate `npm run knip` reported no findings. A focused run hit the five-second furniture test limit once. All 970 checks passed with five workers and the same limit. The full suite passed at its normal settings.
2. The built client passed 36 locker checks. Each tested row showed nine items. High driving checks in Sundial Station and Red Rock Rim used `index-Bzr-immM.js` at 1280 × 720 for eight seconds each. Captures are in `.diag-captures/drives/run-SanmH8` and `run-Kf7FaU`. The development preview loaded the Last Checkout modules and ran a 16-second Solo drive. These short checks do not establish performance or real peer timing.
3. The first packaged check found three missing player count requests. The repeat on `e43c232c` passed with no local file errors. It opened the break room and locker, rejected locked combinations, counted five stamps, played and skipped Kevin’s video, and drove among four carts. The video check supplies a reward event. The separate browser check covered the first stamp and repeat behavior. Save checks used private profiles for new and existing players. On `91756cfc`, all five Windows scripts passed. They checked the Cup, saves, tutorial with a simulated controller, focus and two update prompts. The ZIP checksum, browser files and film matched.
4. Rebuild with `npm run desktop:pack -- --freeze`. Run `node scripts/check-desktop-notices.mjs`, `node scripts/check-desktop-cup.mjs` and `node scripts/check-desktop-saves.mjs`. The [packaging script](../../scripts/pack-electron.mjs) records the exact commit, ZIP checksum and browser bundle for each new package. Keep the package and reports local.
5. Independent review, real controllers, listening, two PCs, a real relay and midrange timing remain open. Review Chapter 1 before CAMP-06 through CAMP-09. Public deployment, Steam submission and outreach need separate approval.

### Replay checks

The suite matched 200 Classic Solo steps and 600 host steps. The 9,000-step Blue Light match finished 20–0. The older Checkout Rush recordings failed when the bots first needed an unrecorded target at steps 40 and 45. Keep those files as historical evidence.

The recorder from `f87d2183` entered as `3f2d6419`. The new `.diag-captures/rush-merged.ccr` uses Cart Rave Solo, Checkout Rush, Low WebGL and the game at `026605c3`. It contains 290 target reads and 40 objective updates. All 780 steps matched with recorded inputs and with `--ai` before and after the shared belt changes. There was no first difference. Chrome timed out during navigation in the full workspace. The same source ran in an isolated folder. See the [replay procedure](../guides/replays.md).

### Other local work

The [seven trailer studies](../../TASKS.md#current-work) remain local under `.diag-captures/mkt-01-reel/.diag-captures/`. The earlier Shift Cups trailer in `orientation/` uses a staged save and an earlier Gary. The other exports are in `feature/`, `cool/`, `assistance/`, `parking/`, `trailer/` and `reel/`. Review edits and rights before use. The [performance notes](rave-perf-02.md) and [Storerooms follow-up](gfx-room-hud.md) retain the open timing questions. The earlier Ultra comparison in `0c96f161` used Cart Rave at 1280 × 720. Hiding both the timer and scores reduced opening gaps in two trials. The current build keeps the HUD. Repeat on midrange hardware before drawing conclusions.

The separate `4a2e04fa` commit contains agent notes and task exports. The Beads database stays local. No game assets or task records require a database in the executable.
