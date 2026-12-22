# PLAYTEST-01 · Chapter 1 and Solo feedback

Windows Electron · 33253309 · BQdKtMNs · Wyatt’s regular save

## Session closed

Wyatt ended this pass after Red Rock Rim. Defer The Last Checkout until the separate graphics work is ready. The preview opened but received no verdict. Keep two-PC and midrange performance checks open. This pass does not approve Chapter 1 expansion.

## Development follow-up

1. MODE-01. Reproduce the two different failures in The Storerooms and Sundial Station. Record zone time, score and stalls before changing bot behavior.
2. CAMP-04 and CAMP-05. Rework Gary and the campaign scenes before another Chapter 1 review. See the approved designs below.
3. Keep the current steering, camera, impact distinction and gameplay audio balance. Check DualSense detection and the missing Checkout Rush menu option separately.

## Session observations

1. Wyatt watched the opening and reached the break room.
2. Wyatt tried Free Drive. Keep the coffee cups, little Gary and the ability to knock things over. He liked the room and its textures overall. Schedule, locker, controller focus and arcade lock results are unconfirmed.
3. Wyatt enjoyed Match 1, Classic in The Storerooms, and reached standings. Finish order and rewards are unconfirmed.
4. Wyatt reached standings after Match 2, Blue Light Special in The Storerooms. Kevin copied the new paint and Wyatt liked it. The pre-match transition remains unconfirmed.
5. Match 3, Checkout Rush on Cart Rave. Wyatt found it worked better than Blue Light so far. Match result and travel playback are unconfirmed.
6. Wyatt lost Match 4, Classic on Night Shift, and reached standings. Ring-outs were too difficult. The roof looked much darker than in earlier tests.
7. Wyatt won Match 5 with minimal input. Bots fought each other or stalled near the four holes instead of contesting the circle. Repeat of Match 2. Wyatt reached Gary.

8. Wyatt quit the Gary fight. He likes the boss concept but found the fight too rough to accept. Phase reached is unconfirmed.
9. Verified 3/4 staff, 3/5 stamps and six unlocked rival parts in Electron. Gary and his rewards correctly stayed locked after quitting.
10. Restart check passed by Wyatt’s report. Everything he checked appeared to persist after relaunch.
11. Wyatt reported normal Storerooms lighting in browser Solo, Electron Solo and a campaign replay. The original issue did not recur. No lighting changes. Capture the graphics settings, renderer and entry path if it returns. The Night Shift campaign retest and camera checks remain open.

12. CAM-01. Wyatt reported that the current camera feels good. Keep the current tuning. The Steady Camera comparison and two-PC checks remain open.

13. Solo Classic audio. Wyatt reported good overall balance. Keep the current gameplay mix. Revise the full ending as one sequence. Build tension in the last 10 seconds. Give the finish, replay and winner reveal stronger sound effects. Give the podium a memorable Cart Clash victory theme. Explore matching the ending to the current track with its beat, instruments or melody. Two-PC audio checks remain open.

14. MODE-02. Wyatt won Solo Checkout Rush on Cart Rave on Hard. He enjoyed the close race and wants to keep the current difficulty tuning. Skip the Medium comparison. Easy and Medium were not tested in this check. Investigate the missing Checkout Rush option after an Electron refresh. Selecting Cart Rave did not restore it for Wyatt. Direct launch worked.

15. MODE-01. Solo Blue Light Special on Sundial Station was fun but very easy. Wyatt saw bots pursue the ring aggressively but spend too little time inside to score effectively. Difficulty unconfirmed. Separate this from Storerooms navigation stalls. Test braking on approach, holding position and short defensive rams. Compare time inside, points and unforced exits per bot. Check whether bots chase targets outside the ring.

16. MODE-01 approved bot plan. Brake before entering the ring. Stay inside to score. Use short defensive rams that keep the bot inside. Return immediately after displacement. Anticipate the next ring. Aggressors defend the perimeter from inside the ring. Lurkers prioritize time inside. Implementation and replay checks remain open.

17. GAME-13 / GAME-14. Solo Classic in The Storerooms. Wyatt liked combat and could clearly distinguish regular and boosted hits. Classic felt less compelling than Checkout Rush and Blue Light Special. Familiarity may contribute. Scoring and cargo loss predictions remain unconfirmed.

18. Movement feedback. Wyatt almost always reaches for boost and rarely uses hop. Explore clearer uses for both while preserving the distinct boosted hit. See the later drift decision below.

19. Wyatt liked Sundial Station. He favors a short drift when players hop while steering. The goal is to make hop useful for cornering. Other movement combinations and boost changes remain undecided.

20. Wyatt selected option 3 for the movement prototype. Hop while turning to drift. Drifting charges the existing boost faster. The player chooses when to fire. Keep straight hops. No automatic speed burst on drift exit or extra button. Resolve the current full-charge auto-release before testing. Charge rate and handling remain open for playtesting.

21. Controller comfort. Wyatt likes current turning and finds the controller easier than keyboard. Preserve controller feel. Explore closer keyboard handling. DualSense rumble used to work and now appears absent. Windows reports the USB controller as OK. Check the Electron rumble setting and test pulse before changing code.

22. Wyatt saw CONNECT A CONTROLLER and expected automatic detection. The menu disables CONNECT when the game reports no pad. Check whether the status updates after a button press in the focused Electron window. Separate automatic controller detection from the rumble toggle and any USB permission request.

23. Approved controller settings. Detect controllers automatically. Replace CONNECT with the controller name and connection status. Default vibration to On for supported controllers and respect saved preferences. Include an On/Off switch, a 0–100% strength slider and a short test pulse. Explain USB permission only when required. Implementation and DualSense verification remain open.

24. Night Shift Solo retest. Lighting looks good. Ramps and falls feel good. Wyatt struggled to score because obstacles stopped carts before they reached the edge. Preserve ramp handling. See items 16 and 17.

25. Approved Night Shift layout plan (item 17). Reduce the raised stage footprint by about 30%. Narrow ramps slightly and preserve their handling. Remove perimeter fins. Float the corner spawn decks above small drive-through supports. Enlarge the vents and test launches that can carry a cart off the roof at a risky angle. Extend the visible fall slightly. Keep current lighting. Implementation and playtest pending.

26. Sundial Station water knockout proposal. Wyatt sees cart parts explode downward into the water. Try sending parts upward and outward at impact so the breakup is visible above the splash on every water knockout. Check from the fall camera that the spray does not hide the parts.

27. Red Rock Rim Solo Classic. Wyatt likes the nearby scenery, dust and canyon impacts. Prioritize the poor views down the river-side canyons and the detail gap between near and distant walls. Match the rock layers, silhouettes and surface detail. Reassess fog after improving geometry. The intended background heat shimmer was not visible to Wyatt. Check tier and reduced motion, then compare both renderers from the cart. Preserve a stable foreground. Explore a visible sun and subtle shafts of light through canyon gaps. Test a 10% shorter fall from 200 to 180 ft below the deck (Y -60.96 to -54.864 m). Preserve canyon impacts and verify knockout timing. No change to other arenas.

## Desktop graphics menu decision

Wyatt approved a simple menu for a future update. Defer FSR. Keep Advanced Graphics collapsed by default and put individual effects there. Show these controls on the main page.

- Display mode (Windowed, Borderless, Fullscreen)
- Supported resolutions
- Graphics quality (Low, Medium, High, Ultra, Custom)
- Frame limit (30, 60, 120, 144 FPS or Unlimited)
- Render scale (50–150%)
- Brightness slider
- Show FPS (On or Off)

## Chapter 1 verdict

Wyatt sees potential across the new features but considers the execution unfinished. Chapter 1 remains open for revision and another playtest before expansion.

## Fix list

1. CAMP-05 · Opening cinematic · Open. Rework the camera and character animation together. Wyatt found the later cinematic more cohesive and cinematic. Compare how each camera move supports the character action and how the poses connect across cuts. Replay the opening after the revision. **Rebuilt December 22. Wyatt replays it.** See [CAMP-05](shift-cups-work.md#camp-05).
2. CAMP-03 · Room activity · Open. Add more life to the break room. Keep the playful interactions with loose props.
3. CAMP-03 · Little Gary · Open. Let the player hit little Gary and knock him around with the cart.
4. CAMP-03 · Free Drive · Open. Bring handling closer to regular matches. Compare steering, acceleration and collisions on the same input device.
5. CAMP-03 · Roof · Open. Wyatt can see the room skybox beyond the roof. Check the camera angles and hide the exposed background.
6. CAMP-03 · Art · Open. Keep the room’s overall look. Refine the shapes, surface details, paint and textures on most models.
7. CAMP-02 · Rival personality · Open. Give Karen, Kevin and Wayne more distinct reactions during live play. Keep the match fun and readable.
8. The Storerooms · Lighting · Investigate. Wyatt reported dark lighting in both Classic and Blue Light Special. Compare ordinary Solo at the same settings before adjusting brightness.
9. CAMP-05 · Match 1 intro · Investigate. Wyatt did not notice the pre-match scene. It may have been skipped. Check for input carrying over from selecting a match and compare with a hands-off start. The earlier chapter opening did play. **Rebuilt December 22. Wyatt replays it.** See [CAMP-05](shift-cups-work.md#camp-05).
10. MODE-01 · Rival navigation · High priority. In Match 2 on The Storerooms, Wyatt saw rivals get stuck while driving and rarely reach the Blue Light circle. Wyatt saw similar behavior in Match 5. Record stuck locations and zone positions. Compare ordinary Solo before assigning a cause.
11. CAMP-05 · Approved direction. Run every campaign cinematic in-engine. Match the Identity Theft film’s lighting, sets, camera work, acting and timing. Replace its fixed video with a live scene using the player’s current paint, basket, glasses and accessories and Kevin’s actual imitation progress. Preserve skip, audio, captions and reduced motion. Test contrasting outfits. **Rebuilt December 22. Wyatt replays it.** See [CAMP-05](shift-cups-work.md#camp-05).
12. Cart Rave · Crowd · Reopen visual review. Wyatt expected an updated crowd in Match 3. Build 33253309 retained the earlier crowd. Compare the Cup and ordinary Solo at the same quality and camera angle with the earlier comparison views. Check which visual details differ before replacing anything.
13. CAMP-02 · Character cargo. Make signature basket contents fly out on knockouts like ordinary basket contents. Use each character’s own props. Check rival and playable looks, respawn and repeated hits. Keep visual debris separate from collectible bags and scoring.
14. MODE-02 · Checkout Rush. Improve how players learn the objective and understand scoring. Review the balance of collecting, stealing and banking, including whether trailing players can catch up. Check pacing and fun in a full round.
15. CAMP-05 · Chapter story · High priority. Wyatt found the one-line scenes too weak. Give each first visit a story beat with a setup, character conflict, physical comedy and a payoff that carries into the next match. Use prior results and rival memories. Build toward Gary and plant Derg sightings. Keep skips and short retries. Review writing and staging separately from rendering quality. Build 33253309 gives travel at most one spoken line. Match 1 with no rank gets only a 2.55-second arrival, so a missed scene does not prove an accidental skip. **Rebuilt December 22. Wyatt replays it.** See [CAMP-05](shift-cups-work.md#camp-05).
16. Night Shift · Lighting. Solo retest passed. Keep current lighting. Original Cup report remains unconfirmed.
17. Night Shift · Classic ring-outs · High priority. Test open paths to the edge before changing knockback. Remove perimeter fins and their collision. Shrink the raised stages and try narrower ramps while preserving the climb and landing. Use floating Cart Rave-style corner spawn decks with small roof attachments that carts can pass through. Keep the deck usable at spawn and the corner exposed from below. Match bot navigation to the new openings. Try larger, more hazardous boost vents. Extend the visible fall down the building slightly while preserving fall behavior. Compare clean corner and side hits, vent launches, ramp approaches and respawn timing.

18. CAMP-02 · Color during transparency. Wyatt reports that fading story carts often change color. Compare the same cart before, during and after a fade, including Kevin’s copied paint. Check ordinary Solo separately. Other modes are unconfirmed.
19. MODE-01 · Priority gameplay issue. Both Chapter 1 Blue Light matches had weak opposition. Trace bot target choices separately from navigation around all four holes. Compare zone time, stalled time and wins against a nearly idle player at each difficulty.
20. CAMP-05 · Repeated Karen dialogue. The travel cue reuses KAREN_014 whenever the complaint count is positive and no earlier branch wins. Replace repeats with distinct escalating exchanges that respond to what just happened. Give other rivals a chance to answer. **Rebuilt December 22. Wyatt replays it.** See [CAMP-05](shift-cups-work.md#camp-05).

21. CAMP-04 · Gary · High priority. Preserve the core concept. Wyatt identified attacks, bananas, phase mechanics, animation and impact as the main problems. See the pace and pressure findings below. Check the revised fight in a fresh playthrough.
22. CAMP-04 · Guidance. Wyatt found the instructions too direct but thinks some help may be necessary. Test clearer visual attack cues and a delayed hint after missed opportunities. Keep this proposal open until reviewed.

23. CAMP-04 · Pace and pressure. Wyatt found banana returns straightforward but slow and too easy. Gary rarely fought back. The encounter lacked the speed and excitement of ordinary matches. The player could win exchanges without understanding what changed. Test active pursuit from phase 1, faster throws during combat and unmistakable reactions to successful counters. Compare pace and clarity separately at the same difficulty.

24. CUSTOM-01 · Pattern icons · Approved. Replace the small cart silhouettes with large square samples of each actual pattern in the selected paint. Review legibility beside the full cart preview.

25. UI art direction · Review. Wyatt feels the menus still look AI-generated, including the new locker. Revisit the full menu system, typography and text effects together. Keep square pattern samples. Compare visual hierarchy, selected states, readability and character across the main menu, locker, schedule and results before another implementation pass.

## Approved Gary redesign · CAMP-04

Wyatt approved all three phases. Gary grows larger and more unhinged at each transition. Keep the speed of a regular match. Give the player a reason to drive, dodge or attack between every throw.

1. **Employee Orientation.** Gary pursues, boosts and rams from the start. He throws faster bananas while driving. A return visibly stuns him and opens a brief attack window.
2. **Management Intervention.** Gary grows, anticipates the player’s movement and throws multiple bananas during chases. Hits break protective produce crates. Show each break clearly.
3. **Hostile Work Environment.** Gary reaches his largest size. His tie hangs crooked, his glasses crack and bananas scatter. Refrigeration vents erupt. He can now be knocked out and fights aggressively. “I HAVE GIVEN THIS COMPANY THE BEST SIX MONTHS OF MY LIFE!”

Use character acting, impact sounds, brief hit-stop and camera reactions to make each counter clear. Show the phase changes in-engine. Let players read attacks before giving explicit instructions. Preserve the uninterrupted win and banana knockout challenges. This design is for a future build.

## Approved Match 4 freight elevator scene

Wyatt locked this scene for the first trip to Night Shift. Render it in-engine using the current outfits. Keep the player silent. Preserve the copying gag and account for Kevin’s actual imitation progress.

The four carts enter an industrial freight elevator. Dramatic orchestral music builds.

**Wayne:** “Nobody touch anything.”

Karen immediately presses the emergency assistance button.

**Karen:** “I'd like to speak to whoever authorized this transportation.”

Kevin rolls beside you. He's wearing your exact paint and glasses.

**Kevin:** “We have completely different styles.”

You adjust your glasses. He adjusts his. You slowly turn toward him.

**Kevin:** “Stop doing that.”

The elevator stops unexpectedly. The doors open onto a restricted corporate floor. Derg is standing there with a mop. Everyone freezes. Derg silently presses the close-door button.

**Wayne:** “You didn't see that.”

Cut to the rooftop. Lightning strikes. The music explodes.

**NIGHT SHIFT**
