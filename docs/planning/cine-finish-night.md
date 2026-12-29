# Unauthorized Break · Direction review

These revisions use the [eight passes](../guides/cinematic-workflow.md) and the [Chapter 2 screenplay](unauthorized-break-screenplay.md). The campaign still owns its clocks, retries and destinations. The scene work keeps the existing voices, shot durations, titles, chapter unlocks, player customization and the short travel fallback. The gate fittings reuse the stage hardware, lettering and material builders. No new external models or credits.

| Cut | Staging, acting and editorial choice | Exit |
|---|---|---|
| Zero Tolerance | Hold Greg’s vest patch against Karen’s entrance. Let his mustache slip before widening for the retreat. Follow Earl down and hold Greg’s final peek. | Chapter introduction |
| Enhance | Hold on Kevin after the switch hits. Keep all three bumper contacts, then cut to the recoil as the tube falls. | Night Shift |
| The Binder | The heavy binder stops at its hinge. Hold Gary’s response so the crossed-out title has time to register. | Night Shift |
| Do Not Move | Lock the frame during the forbidden movement. Lower and tighten the caster insert so the first squeak has a visible cause. | Sundial Station |
| Stakeout | Finish moving before the radio line ends. Let the replacement disguise slip just past the mount and settle. | Cart Rave |
| Lockdown | Hang a two-tube work lamp above the translucent pouch. Cut to the breaker at 10.30 seconds. The lever drops, then the tubes go out separately. The red circuit takes over at 10.82 seconds. The striped catch stops the barrier. Hold through the three impacts before closing in on Greg behind it. | Night Shift |
| Active Investigation | Lower Earl’s accusation angle. Return to that angle for his answer and the shortened rematch. | Earl challenge |
| Code Brown | Start with a tight whisper. Widen the jammed wheelie so the height of the equipment is clear. | Phase 3 |
| Escorted Out | Lock Earl’s appeal against the horizontal rail. Keep the reaction insert across the gate. | Defeat |
| Asked to Leave | The damaged rig bottoms out and rebounds once. Finish the move early so Earl and Greg share a quiet final hold. | Victory |
| Exit Footage | Reach the last roster entry earlier and hold for a full second. Preserve the printer and final tug. | Break room |

## Checks in the isolated rendering worktree

- TypeScript passed. The Night Shift and Zero Tolerance suites passed all 49 tests. New coverage checks the lever, two-stage power loss, sustained warning state and reverse seek in normal and reduced motion.
- Sampled all eleven rendered cuts at 640 × 268. Inspected the contact sheet and the enlarged Lockdown evidence, breaker and Greg reveal. Captures are under `.diag-captures/after/` and `.diag-captures/final/` in the scene worktree.
- Repeated sampled images matched in ten cuts. Do Not Move still differs in a small patch next to the left cart. The scene-state checks pass. Pixel identity is unresolved.
- This visual review does not certify full-duration video, audio, controller transitions or save continuity. Those checks belong to the integrated build.
