# Codex work cycle

Use one short brief in TASKS.md. Link a separate note only for long evidence.

| Outcome | Owned files | Preserve | Proof |
|---|---|---|---|
| What changes for the player? | Paths and one editor for shared files | Approved behavior and exclusions | Scenario, target, failure condition and artifact |

Example for a camera repair. Keep the local cart visible after a respawn. Own
src/camera.js and tests/input/camera.test.js. Preserve steering, collision and
camera settings. Reproduce the original obstruction. Check the first second
after three respawns on the same arena and tier. Save the failing and fixed views.
A run without the event is inconclusive.

## Execute and hand off

1. Check the active rows, current diff and relevant code. Record a baseline before
   changing behavior. Reuse existing tests. Keep captures in a unique local folder.
2. Implement the smallest fix. Run focused checks and the checks in AGENTS.md.
   Fix failures within scope. After three unsuccessful attempts at the same failure,
   stop editing that cause and reassess the evidence. Respect any agreed time limit.
   Continue unrelated checks within the assignment. Record a specific blocker if needed.
3. Review the diff again against the brief. Try one case that could disprove the
   result. Check the actual build and unsaved changes. Label this Codex self-review.
4. Record build or commit, test result, evidence path, untested cases and next owner.
   Use Review for a pending decision. Group human checks in PLAYTEST.md.
   Archive Passed rows at the checkpoint. Follow the release rules in AGENTS.md.

## Driving review

For player-visible changes, run the affected scenario before and after the edit.
Use the existing specialist harness when the generic route cannot trigger the event.
Use separate output paths when other builds are running.

Requires Chrome, Playwright with its video recorder and FFmpeg on PATH.
Run from the repository root. For each revision use an isolated, temporary build.

~~~powershell
npm run review:drive:fresh -- classicRecord high 20
~~~

The fresh command defaults to classicRecord, high and 20 seconds (6 to 140).
To drive a build you already have, use `npm run review:drive -- dist classicRecord high 20`.
This command leaves the supplied build intact.
Other arena IDs are backrooms, zanzibar, rooftop and slickrockDivide.
The command starts a loopback server, drives Solo with throttle, turns and jumps,
and prints a unique .diag-captures/drives folder. Analytics are disabled.
The default route often falls into the Cart Rave pit. Use it for recovery.
Bots and spawn positions can vary. Recording changes frame times. Use
scripts/arena-perf-baseline.mjs separately for performance measurements.

1. Check report.json for the bundle, actual tier, round, camera, scores and errors.
   The command fails on a wrong arena or tier, errors or insufficient movement.
2. Inspect review.jpg and drive.mp4. Match dark frames to falls and camera changes.
   Check visibility, HUD, clipping and recovery. Inspect the event at full speed
   or extract adjacent frames for timing. The recorder leaves visualReview pending.
3. Repeat with the same settings. Compare the same event, not just the same clock
   time. For aligned clips, make a local side-by-side video with the old view on the left.

~~~powershell
ffmpeg -i "$before/drive.mp4" -i "$after/drive.mp4" -filter_complex "hstack=inputs=2:shortest=1" "$after/compare.mp4"
~~~

Set $before and $after to the printed run folders. Record the visual verdict and
timestamps in the task evidence. Fix and repeat for in-scope defects. A Solo
recording does not establish multiplayer timing, audio, controller feel or independent QA.

## Capture storage

The fresh drive, `scripts/check-frame-gaps.mjs` and `scripts/review-crowd.mjs`
remove their own temporary build on success or failure. They keep the evidence.
Add `--keep-build` to retain a playable comparison. A forced process stop can leave a build behind.
For manual iterations reuse one scratch output per checkout when no preview is using it.
Reserve separate named folders for builds that need to coexist. Vite empties a reused output directory.

Run `npm run captures:size` from the main checkout to see free space, the largest
entries and estimated build counts. It skips links and counts hard-linked files once.
File sizes exclude filesystem allocation overhead. An asterisk marks a folder
containing a checkout. Never delete a whole capture tree based on its age or size.
It can hold original audio, footage, active worktrees and test evidence.
Vite warns below 25 GiB free. It does not scan the tree or block the build.
