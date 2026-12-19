# Shift Cups · Development work order

[Steam roadmap](../../ROADMAP.md#solo-campaign) · [Task board](../../TASKS.md#solo-campaign-queue) · [Design](shift-cups.md) · [Cast](shift-cups-cast.md) · [Story and sound](shift-cups-production.md) · [Future playtests](../../PLAYTEST.md#h--shift-cups)

**CAMP-01 through CAMP-03 are in local review on `codex/camp02-03`.** Use [the prototype guide](../../src/progression/README.md) for the current test route. CUSTOM-01 covers Customize and its rewards. Keep release decisions with Wyatt.

## Start here

1. Read the [26 decisions](shift-cups.md#the-26-decisions). Check [current assignments](../../TASKS.md#next) and the actual branch. The first campaign implementation task is [CAMP-01](#camp-01). The first player milestone is the complete **Produce Problems** chapter.
2. Review the first cast, employee room and qualification on the local schedule. Next, build Gary’s encounter. Follow MODE-01 and MODE-02 checks before expanding modes. Leave Quickplay Classic. Keep The Last Checkout local.
3. Use one active assignment per session. Codex owns implementation, test automation and self-review. Wyatt owns game feel, character approvals, final recordings, music and release. Track independent review separately.
4. Use the [work guide](../guides/work-cycle.md) and [control flow](../reference/control-flow.md). When behavior changes, follow the [replay guide](../guides/replays.md). Keep real scoring and multiplayer tests. Check camera, art and effects from the driving view.
5. Save build, branch, chapter, match, difficulty, device, result and evidence against the same ID. Keep failed checks open. Leave story spoilers out of public claims.

### Integration snapshot

These local references describe the planning baseline on December 19, 2026. Check ancestry and test the integrated build before relying on a branch result.

| Work | Available at planning time | Dependency |
|---|---|---|
| Base · `cart-clash` at `0a7660e7` | Classic, local Blue Light Special, round events, cart reactions and customization. No Cup runner. | Preserve current unlocks, cart rendering and ordinary matches. See [progression](../../src/progression/README.md). |
| MODE-02 · `codex/checkout-rush` at `6eb73f9b` | Cart Rave Solo prototype. Branch reports bot replay difference at step 40. | Review bots, controller view, sound and scores. Resolve coverage for the [draft schedule](shift-cups.md#qualification-and-attempts). Friends and other arenas remain separate tests. |
| CINE-06 · `codex/camera-feel` at `63d059ba` | Openings, impacts, podium, replay, falls and results on a separate branch. | Reconcile with CAM-01. Check camera ownership, skips, return of control and rematches before reusing scenes. |
| ARENA-06 | The Last Checkout has a local preview. Test Arena covers port testing only. | Prove the three modes and moving belts on the real map. Do not enable public rotation through campaign work. |

## First playable chapter

**Produce Problems** starts with the delivery box and ends with Gary’s defeat. Use the actual player cart, Karen, Kevin and Wayne. Reach the break room, play five regular matches with both trips away, recover a lost standing, challenge Gary, retry a phase, earn a stamp and reload. Use temporary sound and models as needed for early tests. Show remaining temporary assets in the review notes.

Build the rules, then the small set of actors and spaces this route needs. CAMP-04 proves the playable encounter. CAMP-05 supplies the directed version. CUSTOM-01 proves its rewards. Get a complete chapter in front of Wyatt before multiplying the work across Chapters 2–6.

### CAMP-01

**Championship rules, difficulty and saves.** Start with [the existing result path](../../src/progression/README.md#follow-a-result). Keep chapter logic independent of the renderer. Record the accepted result for each of five matches and track boss state separately.

- [x] Pass a four-cart three-mode Cup with the 10/7/4/1 table. Test qualification in second and failure in third. Test a tie at the boundary and a changed cart slot.
- [x] Retry a single match. Replace all four places only on a better player finish. Keep the previous result on a tie or lower finish. Never add a sixth result. Ignore duplicate deliveries. Test an interrupted write.
- [x] Restore regular matches, rival memories and difficulty. Change difficulty between matches. Reenter ordinary Solo, Friends and Test Drive without leaking Cup state.
- [ ] Check the [local route](../../PLAYTEST.md#h--shift-cups) with a physical controller. Restore boss checkpoints and earned campaign rewards when CAMP-04 and CUSTOM-01 supply them.

**Local proof · December 19, 2026.** Branch `codex/camp01` includes the Cart Rave Solo Checkout Rush prototype at `6eb73f9b`. One full Chrome match reached the receipt. Five accelerated matches with controlled scores put the player third on 23. Winning a replay of match 1 moved the player to second on 32. The four carts still shared 110 points. A reload restored qualification. The original Solo arena and difficulty returned. Two local Friends clients entered a match. Test Drive had one cart. See [the tests](../../tests/progression/) and [result flow](../../src/progression/README.md#follow-a-result).

**Codex self-review.** A second agent reviewed the implementation. Tests now cover stale windows, duplicate results, storage recovery and changes to the active difficulty. The existing MODE-02 bot replay difference at step 40 remains open. Keep independent gameplay review separate.

### CAMP-02

**Characters and memories.** Use [the cast guide](shift-cups-cast.md) and CAMP-01 identities. Start with Cart #128, Karen, Kevin, Wayne and Gary. Include Derg’s quiet background appearance. Use the same approach to add remaining actors with their chapters.

- [x] Use Karen, Kevin and Wayne in all five matches. Assign three existing bot profiles. Remember standings and retries across reloads. Show a text reaction on the schedule.
- [x] Inspect all five [accessory models](../../src/carts/cupCast.js) from the front, side and rear. Check four carts, reduced motion, reactions and falls. Keep rival physics standard.
- [x] Replay a result deliberately, then send the same result twice. Karen remembers real incidents once. Kevin’s imitation survives a restart. Check rivals after a change of player appearance.
- [ ] Wyatt reviews readability and personality at driving speed. Check Gary at boss scale in CAMP-04. Check the poses in scenes in CAMP-05. The fallback wire basket can partly cover Kevin’s rear decal.

**Local proof · December 19, 2026.** Chrome showed all four rigs in The Storerooms. A controlled hit and fall produced one complaint. Karen returned with her accessories. An accelerated podium and reload preserved the complaint and Kevin’s paint through a Blue Light boost. A separate version 1 save with five wins over Kevin loaded in Checkout Rush. He matched green paint, Bolt, green mirror glasses and Jackpot. All four labels stayed distinct. Tests cover Kevin’s expression, old saves, retries and duplicate credit. Existing bot profiles still drive these rivals.

### CAMP-03

**Employee break room.** Use the [four objects](shift-cups.md#employee-break-room) with current progress. Keep the machine locked until the championship win.

- [x] Reach all four stations with simulated controller input and mouse. Activate without waiting for camera travel. Enter and leave free drive. Return to the same focus.
- [x] Knock down five trophies, park and confirm the trophies and save return intact. Check the empty room, a one-match save, a qualified save, window cameo, coffee spills and miniature Gary.
- [ ] Wyatt checks physical controller navigation and comfort. Revisit room evolution, the other attendant scenes and the two ending states with CAMP-06 and CAMP-07. The arcade stays locked until the championship win. CUSTOM-01 supplies the Directory.

**Local proof · December 19, 2026.** [Room controls and save behavior](../../src/progression/README.md#characters-and-room). Chrome at 1366×768, 960×540, 844×390 and 390×844. A simulated pad reached the locker, schedule, clock and arcade with reduced motion. An 18,000-step prop check used five trophies and 32 loose cups. Codex self-review and a separate code review found and fixed Kevin’s boost color, startup focus, late cart loads and room cleanup. Independent playtest remains open.

### CAMP-04

**Produce Problems gameplay.** Integrate CAMP-01–03 and the required mode coverage. Start from the punch clock. Test both home and away transitions before adding the final edit.

- [ ] Play five actual matches with the same rivals. Verify top-two entry and correction of a failed qualification. Take no points from a cutscene.
- [ ] Teach a banana redirect, break produce armor, survive refrigeration and force Gary out. Save a phase, lose, resume and win. Also prove a clean victory. Check dialogue counters and challenge credit.

### CAMP-05

**Cinematics, voice and sound.** Produce the [opening, travel and Gary scenes](shift-cups-production.md) for CAMP-04. Extend the same checks to each later chapter. Wyatt supplies the final performances and tracks as each brief is ready.

- [ ] Compare a first watch, a repeat, an early skip and a late skip with the next arena still loading. Match state, reward count, focus and camera must agree.
- [ ] Replace a temporary line without rebuilding the scene. Check subtitles, animation timing, reduced flashes, a muted run, speakers and loading pauses. Keep the final audio inventory and credits current.

### CUSTOM-01

**Customize, Employee Directory, rewards and lobby.** Start with one rival, one boss, existing saves and a new profile. Use [the reward plan](shift-cups.md#customize-and-the-employee-directory). Add the remaining entries with their chapters.

- [ ] Preview and equip components and full looks. Restore a saved selection. Check all 15 profiles at completion. Keep Derg completely redacted until discovery. Retain current items and an accessible starter basket.
- [ ] Test clean and migrated saves, repeated grants, legitimate locked states, late join and rematch. Check four Garys and paired interactions. Keep cart dimensions, neon identity and gameplay consistent. A lobby animation must never delay Ready.

**Chapter review.** Record [session H](../../PLAYTEST.md#h--shift-cups) on the integrated build. Check clarity, humor, pacing, control, resume and one reward. Use the result to adjust repeated work before expanding.

## Finish the campaign

### CAMP-06

**Chapters 2–6.** Repeat the chapter review for each row. Expand the cast, encounters, travel, music briefs, home and away schedules and challenge list together. Each chapter needs five regular matches, one boss, five attainable stamps and one clue. Check past rivals and unlocks after every return.

| Chapter | Prove in play |
|---|---|
| Night Shift | Greg’s ambush, readable searchlights, Earl’s lockdown and the red vehicle footage. |
| Red Rock Rim | Rusty’s charges, Deborah’s exposed sides, escaping freight and the 1998 reference. |
| Sundial Station | VERA-9’s territorial tactics, Chudwick’s eclipse and the tracker. Check glare with reduced flashes. |
| Cart Rave | Steve’s reckless combos, the price countdown and speaker counters with sound off. Keep the distorted call audible with music on. |
| The Last Checkout | Ethel’s timing and secret, conveyor direction, Auditor errors, championship trophy, credits and postgame access. |

### CAMP-07

**Secret recovery and both endings.** Use the [ending scripts](shift-cups-production.md#championship-ending). The secret is a special encounter in a parking lot.

- [ ] Test 23 stamps after The Auditor, 24 before him, and the 24th on a later revisit. Skip and resume each route. Check redaction before discovery and never demand a second championship.
- [ ] Play four phases. Finish with a normal Classic duel. Verify the wheel repair, voluntary return, approved receipt, guitar and comic credits. Test a loss and restart during the finale.

### CAMP-08

**Mastery and Endless Shift.** Test the [stamp card](shift-cups.md#employee-rewards-program) and [arcade machine](shift-cups.md#endless-shift) together.

- [ ] Verify 30 distinct chapter challenges across the three difficulties. Test 29 plus victory, 30 without victory, and both orders of receiving the final stamp and victory. Award Derg’s cart once. Confirm the separate completion title.
- [ ] Check first and second, third and fourth, a boss every fifth round, recovery at zero and two warnings, a third strike, the letter, saved statistics, resume and round 100. Keep run state separate from chapter progress.

### CAMP-09

**Integrated playtest and release checks.** Requires the completed campaign, Customize and final assets.

- [ ] Play from clean install and an existing profile through both endings. Check all three settings, controller-only navigation, voluntary retries, recovery from interruption, readable attacks and all unlocked cosmetics.
- [ ] Run the relevant QA, client build, simulation regressions and live multiplayer checks. Verify frame timing, travel, rematches, memory and save compatibility against the [release roadmap](../../ROADMAP.md). Record human results in [sessions H and I](../../PLAYTEST.md#h--shift-cups).
- [ ] Review final audio rights, credits, subtitles and remaining temporary assets. Keep actual contributors in the real credits. Record independent checks separately. Wyatt decides release readiness.

## Decisions still open

These are proposals for their owning tasks. A decision here should never erase a confirmed rule in the [design](shift-cups.md).

| When | Proposal or decision needed |
|---|---|
| CAMP-01 | Review the prototype tie rules. The receipt orders tied scores. A full draw leaves the match open. Table ties use wins, then the last completed match in schedule order. The better-place retry rule is confirmed. |
| CAMP-04 | Autosave completed boss phases. Define clean-win eligibility after an interrupted fight. Preserve permanent grants on campaign restart. |
| CAMP-04 and CAMP-06 | Settle exact schedules, themed event limits, attack cues, phase counts and tuning in play. Verify loading before promising continuous travel. |
| CUSTOM-01 and CAMP-08 | Set final component, basket, foil and personal challenge goals. Define 100% and any optional collector or difficulty badges. Keep every character attainable at every difficulty. |
| CAMP-08 | Decide the consequence of a boss loss, boss pool before secret discovery, earlier milestone rewards and whether a milestone counts on entering or completing the round. Keep Derg’s identity hidden. |

**Later only.** New Game Plus is a stretch goal. No new public map, paid service action, release date or deployment follows from this plan.
