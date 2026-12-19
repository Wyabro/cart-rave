# NIGHT-RAMP-01 · Night Shift ramp collisions

## Diagnosis and change

The driving mesh and the tire grip calculation covered the midfield bank only. A cart driving in from the wall met the exposed ramp edge. The low guard spanned the middle 8 m but left gaps under the banks.

- Reflect the existing 8 m curved approach across each ramp. Share the ramp vertices and reverse the mirrored triangles so their normals face up. The roof material and collision shape use the same triangles. The wall approach now has a visible slope.
- Sample grip on both sides using the signed direction of travel across the bank. Extend each low guard under the bank profile with the same 0.18 m inset as the center brace. The high opening stays clear.
- No change to the 3.4 m deck, center slope, launcher, controls, boost tuning, camera, audio, network messages or authority. The crowd stays unchanged.

## Codex self-review

Local artifacts are in `.diag-captures/art/` in this worktree. Baseline 5f03ecf3 (B_XCmxsd) and candidate based on c5d38f0a (CzDoz3G_). Both used Chrome on Windows, RTX 4090. The controlled Friends runs used High at 1280 × 720, two browser clients, two bots and a loopback Worker. The runner checked host authority and arena on both clients. It disabled physical gamepad input in Chrome after a connected controller supplied forward input during an idle check. Excluded wrong-arena, reversed-role and incomplete runs.

| Test | Before | After |
|---|---|---|
| Wall diagonal at 18 and 27 m/s, both sides and roles | 0/8, inward travel 2.54–2.58 m | 8/8, 5.01–5.51 m before the probe stopped at 5 m |
| Other nine routes | 72/72 | 72/72 |
| Paired climbs | 4/4 | 4/4 |
| Low clearance probes | 4/12, center only | 12/12 |
| Straight peak tilt at speed | 14.1–14.3° | 14.1–14.3° |

See `base-clean/routes.json`, `fix-clean/routes.json`, `seq-base.log` and `seq-fix.log`. No page exceptions or game asset 404s. The local static server lacks /api/playing. Both builds logged a 404. The largest guest position difference between sequential host and guest samples was 0.82 m before and 1.25 m after. These samples use different times while the carts move. They do not measure correction size or establish network latency.

## Drive from rest

For each build, the host and guest each drove from rest on both sides using W and W with Shift. The test placed each cart, waited 500 ms, then held the keys for 1.6 seconds. It recorded the input and the authoritative motion. See real-key-drive-probe.json in each clean folder.

- Straight from x ±23, z ∓30. All eight climbs reached the deck on each build. Peak height ranged from 3.77 to 3.84 m before and 3.77 to 3.85 m after. Maximum tilt was 14.14° before and 14.96° after.
- Diagonal from x ±34.5, z ∓25.58 toward the center. Before, four attempts stalled and four tipped past 100°. After, all eight crossed with at least 22.4 m of inward travel and at most 21.7° of tilt. No cart shattered.

## Deterministic check

Night Shift Classic, west approach from (−30.5, 0.954, 21.5) at 18 m/s. The original 90-step recording `pre.ccr` verified with AI before the fix. Playing that file on the new code restores the old Rapier mesh. The first difference was step 4, cart 0 x −29.6481 vs −29.6687 m, when the new bank grip applied. Retained the original file and mismatch.

The second run used the new mesh and all 90 original player inputs. The first contact changed at step 1. At step 42 the old cart stalled at x −27.95 m and the new cart crossed to x −21.25 m. The new `exact.ccr` verified for all 90 steps with AI. The level test failed on the missing wall seam before the fix and now checks both seams, guard height, shared triangles and roof UVs.

Full local QA passed 3,139 tests in 312 files, type and project checks, Cart Rave Classic replays (200 Solo and 600 host steps) and the 9,000-step Blue Light match.

## Driving review

Reviewed both sides from three driving angles on Low and High in Solo. The stripe and roof texture continue along the bank. The wall no longer ends at an exposed step. See `fix-idle/low.jpg`, `fix-idle/high.jpg` and `bank-before-after.jpg`. The comparison uses the same approach in Friends before and Solo after. It is a visual check only.

Wyatt owns physical controller feel. Repeat the [session E driving checks](../../PLAYTEST.md#e--arena-polish) on two PCs. Independent review remains open.
