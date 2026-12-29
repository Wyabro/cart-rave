# Lockdown review and campaign adaptation

Wyatt approved both campaign chapters through [pass 12](../planning/cine-finish.md). The study and checkpoints below record earlier versions. For current exports leave `THREAT_REVIEW` unset.

## What sells the scene

In the standalone study Gary has to share the image with the evidence he denies owning. That is stronger than the earlier cut to his face alone. Near the end, a horizontal rail crosses Greg’s chest while he looks back at the others. The audience can solve his problem before he says it. Keep that order. The barrier is doing more work than the red wash.

The first wide loses the pouch against the security booth. Earl’s dark basket also disappears below his glasses. A little edge light on the pouch and a highlight along the basket would help more than raising the whole picture. The study’s wide frame works well for the barrier. It costs too much vertical space for the printer, title cards and stacked document inserts if implemented as a crop.

The prototype track measured −15.2 LUFS integrated and −0.8 dB true peak in FFmpeg. Those measurements say nothing about whether the dialogue cuts through on a laptop. Listening review remains open.

## Production choices

The [eight passes](cinematic-workflow.md#cold-chain-protocol-across-the-eight-passes) own the process. The study at 628a65a6 supplies examples. Preserve the scene clock, approved takes, skip and replay behavior, fallback renderer and recorded inserts. Use a wider camera aspect on landscape displays and leave portrait and the opening intact. Keep each room’s light sources distinct. A warm staff room makes the checkpoint colder by comparison.

| Sequence | What to watch |
|---|---|
| Opening through Staff Refreshments | Keep the printer readable. Check that the drink, sticker, award, freight door and signs draw attention before the reaction. |
| Dennis through One Minute Late | Gary should settle before the line. Watch the glasses and mouth through the refrigerator light change. Hold the last empty room long enough to see who missed the deadline. |
| Zero Tolerance through Stakeout | Establish who is watching whom. Preserve the monitor text, the binder reveal, the sensor turn and the disguise label. |
| Lockdown through Exit Footage | Read the barrier and the exits before Earl’s order. Keep the arrest, rematch and defeat poses distinct. Let the paperwork have the last word. |

Pass 09 adapts the study’s cast, optics, lighting and evidence for Lockdown and Code Brown only. The campaign owns the camera, breaker timing, voices and dissolve. The new stereo stems follow the existing shot clock. Only a natural live handoff carries the alarm and crimson light into play. A replay must never start a match.

## Eyebrow correction

Pass 10 keeps the lip adjustment off the eyebrow vertices. Check Earl at 8.7 seconds in Lockdown and Greg at 6.9 seconds in Code Brown. Use `.diag-captures/Cold-Chain-10.html` for the comparison with pass 09. Set `$env:THREAT_REVIEW='10'` before the export command below.

## Two-cut checkpoint

Open `.diag-captures/Cold-Chain-09.html` locally. Switch cuts at the same timecode or open the matching stills. To reproduce the exports in PowerShell set `$env:THREAT_REVIEW='1'` and run `node scripts/cine/finish-export.mjs lockdown codeBrown`. Regenerate the stereo stems with `node scripts/cine/threat-audio.mjs`.

Check the breaker at 10.3–11.1 seconds and the barrier across Greg at 12.45 seconds. In Code Brown watch the suspension load from 4.26 through 5.4 seconds. The full and reduced exports keep the same dialogue. Physical laptop playback remains a separate check.

A local RTX 4090 Chrome D3D11 run measured 96 evenly spaced draws after 12 warmups per cut at 1280 × 536 inside a 720p frame. Each draw included a synchronous one-pixel readback. Lockdown median went from 3.7 to 2.9 ms and p95 from 6.0 to 5.2 ms. Code Brown median went from 4.0 to 3.3 ms and p95 from 6.4 to 5.0 ms. These single-run measurements exclude encoding and playback pacing. Baseline was 85670548.

## Earlier evidence and limits

The local gallery in `.diag-captures/Review.html` compares three shot midpoints per cut against 5bd20549. The last four entries cover two retries and two travel variants. Samples omit dialogue animation, recorded overlays and captions. A repeated sample of Do Not Move occasionally changed a few pixels beside the left cart. The difference was confined to a small patch in the comparison. The cause remains open.

These samples establish framing and surface changes. They do not certify every frame, a complete mix, or every accessibility and progression path. See the [integrated checks](../planning/cine-finish.md#integration-checks) for the current cuts.
