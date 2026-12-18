# Cart Clash  |  Steam 1.0
Working roadmap · December 15, 2026 · Windows first

**Pick your groceries. Knock your friends off the roof. Watch somebody’s entire breakfast go over the edge.**

The release should deliver that joke in the first match and give players enough control over a collision to want a rematch. Keep Classic centered on the driving. Make the basket the place players express themselves.

Use the [numbered work order](TASKS.md#next), [human tests](PLAYTEST.md) and [Steam art direction](docs/steam-art.md).

## Release scope

- **Commit to 1.0** — Six polished arenas, three modes in Solo and friends rooms, Solo Shift Cups with mastery unlocks, controller support throughout, custom baskets, saved settings, Steam invites and a short playable introduction.
- **Graphics for 1.0** — Improve lighting, materials and effects across all six arenas. Keep the stylized arcade look and a complete WebGL path. Judge each change from the driving camera.
- **Earn a spot through testing** — Power-ups in private matches and the WebGPU Ultra preset. Either can ship later without moving launch.
- **Paid Steam release** — Target $5.99–$7.99 USD. Wyatt will choose the final price after external playtesting. Keep the public browser game available until Steam launch. After launch, keep browser builds for development and private testing only. Public browser cross-play and unlock transfers are outside the 1.0 requirements.
- **After launch candidates** — Couch multiplayer, more grocery collections, Steam Deck optimization and a seventh arena. Prioritize using player feedback.

## Three modes and Shift Cups

[Round flow and mode ownership](src/modes/README.md) · [Cup progression and rewards](src/progression/README.md)

### Current order and open work

1. **Performance and arenas · Local review.** [Cart Rave](docs/planning/rave-perf-02.md) has shorter opening stalls on Ultra. Loading still takes about 29 seconds on the test PC. [Five-arena checks](docs/planning/arena-checks-1216.md) cover Low, High and Ultra. Check full rooms and midrange hardware before release.
2. **Blue Light Special · MODE-01.** Solo tuning is accepted for now. Friends has a private host selector, shared targets and score updates. Quickplay stays Classic. Before expanding modes, repeat Friends on the five active arenas with real controllers and two PCs. Check reconnects and host changes near scoring thresholds. See [match rules](src/modes/README.md).
3. **Checkout Rush · MODE-02.** Next feature candidate. Start with one arena and one collect, spill, steal and bank cycle. Reuse the Friends selector and host recovery. Check pickup ownership and score agreement before expanding to all arenas.
4. **Solo Shift Cups · CAMP-01.** Planned after all three modes. Settle standings, rivals, saves and mastery rewards with Wyatt.

Keep The Last Checkout on hold. Continue the existing Windows, arena review and Steam work in parallel where assigned. Optional Specials are separate from Blue Light Special.

### Acceptance checklist

- [ ] **RAVE-PERF-02** Keep Ultra available. Measure time from arena selection to control and frame times during a busy four-cart round. Compare before and after on the same hardware at every WebGL and WebGPU preset. Check the driving view for lost detail.
- [ ] **Classic** Keep the current ring-out rules. Offer Classic, Blue Light Special and Checkout Rush in both Solo and friends rooms. Target all six arenas. Test the five active arenas first. The Last Checkout stays on hold.
- [ ] **MODE-01 · Blue Light Special** Mark a scoring zone near a hazard. Only carts inside score. Warn players before the zone moves. Show the next target and teach bots to contest it.
- [ ] **MODE-02 · Checkout Rush** Collect groceries and show the load in the basket. A ram spills unbanked items for anyone to steal. Reach the active checkout to score. Bots must collect, intercept and bank.
- [ ] **CAMP-01 · Arcade Shift Cups** Mix all three modes in a Solo campaign. Carry points across rounds and show standings between matches. Increase difficulty with distinct rivals and a final boss. Show which cup wins and arena feats earn baskets, patterns and foil finishes. Keep a starter basket available. Test that progress and rewards survive a restart. Decide exact goals for the eight baskets during playtests.

For each mode, check bot play, controller selection, scoring, host changes and rematches. Start through `MSG.gameStart`. The host controls objectives and scores. Check that guests see the same results. Keep optional Specials separate.

**MODE-03 · Aisle Sprint** is a post-launch option. Test short lap races on one or two dedicated tracks with turns where carts can push rivals off the track.

## Milestones

Work in order except for the Steam track below. Timing depends on the first packaged build and the current state of the six arenas.

### 1 · Prove the port

- [ ] Run existing QA and capture one reproducible busy Cart Rave match in Chrome. Record frame times, memory, resolution and GPU.
- [ ] Package local Vite assets with Electron for Windows x64. Share the game, simulation and network protocol. Keep Steam calls behind a small desktop interface.
- [ ] Install on a second PC. Test fullscreen, Alt-Tab, controller reconnect, audio focus, room codes, disconnect and rematch. Handle outdated clients with an update prompt.
- [ ] **Pass** when two PCs running the Steam test build finish a six-arena rotation together, swap hosts and rematch. Review frame-time spikes against Chrome before approving Electron.

### 2 · Make the basket memorable

- [ ] Add BASKET to the existing Customize screen. Choose one complete collection. Preview it in the current cart with keyboard and controller.
- [ ] Test Groceries (default) and [Rave Crew](art/models/baskets/rave-crew.glb) in play. The prototype uses the native cartrave4 model coordinates. Loop Dance at 120 BPM. On knockout, detach the crew at the cart transform and play Knockout once. These clips are visual references. Keep spill motion local.
- [ ] Save the collection ID locally. Validate it on the server and send it to late joiners. Use Groceries for unknown IDs. Keep mass, handling and hitboxes unchanged.
- [ ] **Pass** when friends can recognize baskets from the driving camera, see the correct spill and change collections between rounds. Check sight lines, performance and identical impacts with both collections.
- [ ] After the first two pass in play, integrate the remaining [basket prototypes](art/models/baskets/README.md). These are Breakfast of Champions, Desert Loot, Night Shift, Clean Up, Claw Machine and Jackpot. Decide unlock conditions later.

### 3 · Finish the six arenas

Use the [six-arena visual review](docs/planning/arena-polish-review.md) and [playtest routes](PLAYTEST.md#e--arena-polish). Verify each in the current build before scheduling repairs. The Last Checkout is a local Solo preview. Test Arena covers the sixth port slot only.

| Arena | What to prove from cart height |
|---|---|
| Storerooms | First-time players can spot a ring-out opportunity and learn how to line up a hit. |
| Cart Rave | Stands stay readable, grooves catch light and bloom preserves distinct cart colors. |
| Sundial Station | Carts and the edge stay distinct against bright sand and glare from every spawn. |
| Night Shift | Side decks reward a good approach. Drive every ramp from both sides and test the underside for traps. |
| Red Rock Rim | Crest hills at speed, bounce clear of the spire and follow a fall past the arch to the river. Profile distant props. |
| The Last Checkout | Belts carry carts consistently on both clients. Park on a stationary tile and cross moving seams without jitter. |

- [ ] **Pass** when each arena survives a full room, repeated falls, a rematch and a controller-only playthrough. Capture matching Low and High views for future checks.

### 4 · Test Specials and upgrade graphics

**Specials · optional friends-room rule.** Use one familiar arena first. Place a visible pickup in a contested lane. Show which item is available before anyone commits. Allow one held item and one activation button. Authority is unresolved. The original proposal assigns pickups to the server. Keep the current host model until Wyatt approves a design for ownership, timing and effects. Basket choices stay cosmetic.

| Pickup | Play it makes possible | Counterplay |
|---|---|---|
| Espresso | A short, straight burst to close a gap | Sidestep and let the driver overshoot |
| Family Size | Briefly brace against a hit at the cost of turning speed | Wait out the visible timer or flank |
| Spilled Milk | Leave a small, short-lived slippery patch | Steer around the bright puddle |

Start with Espresso alone. Alternate Classic and Specials with the same group, then reverse the order for another group. Ask who earned the last knockout and why. Track disputed pickups, unexplained falls and voluntary rematches. Ship the toggle only if both groups request another round and can explain the decisive hits. Keep one public queue at launch.

#### Steam graphics upgrade

Start shared art improvements during milestone 3. Use Cart Rave to test the renderer first. Extend successful changes to all six arenas. The techniques below are candidates. Keep the ones that improve play at the target frame rate. **Exclude real-time global illumination, ray tracing and Nanite-style virtual geometry.**

1. **Match the current renderer.** Record WebGL reference runs. Audit custom shaders, mirrors and post-processing. Port required effects to Three.js Shading Language (TSL). Match cart colors, basket wire, reflections and bloom on WebGPU before adding effects. Keep the cart material traversal unchanged.
2. **Light the arenas.** Bake global illumination (GI) into lightmaps for fixed surfaces. Test multiple light bounces and color transfer. Let moving carts sample that same baked light from a grid of probes. Check for light leaking through walls. Test wheel contact shadows, softer sun shadows and ground-truth ambient occlusion (GTAO) for corners and gaps.
3. **Improve surfaces and reflections.** Add fine surface detail, roughness variation, beveled edges, wear and decals. Blend terrain textures to hide repetition. Test local reflection captures aligned to room walls. Compare selective screen-space reflections against existing mirrors. Use captures when reflected objects leave the screen.
4. **Add atmosphere and impact effects.** Test illuminated haze, GPU sparks, soft dust, debris and brief impact lights. Test grouping nearby lights by screen region if many lights slow the game. Keep decorative particles local. Preserve host physics, hitboxes and network outcomes.
5. **Stabilize the image and frame rate.** Compare ACES and AgX tone mapping with arena-specific color grading. Test temporal anti-aliasing and upscaling with motion vectors. Check for trails after impacts and respawns. Measure GPU time, memory, draw calls and shader compilation. Test shader warm-up, batching, visibility checks and dynamic resolution where measurements show a need.

| Arena | First comparison from the driving camera |
|---|---|
| Cart Rave | Neon light spills onto scratched floors. Moving reflections and light beams preserve cart colors. |
| Storerooms | Fluorescent light reaches shelf interiors. Dust catches the light without hiding exits. |
| Sundial Station | Compare wave shapes, shoreline foam, water depth, refraction and spray against the existing sunset. Keep the edge visible through glare. |
| Night Shift | Separate rooftop silhouettes with moonlight and distant haze. Keep ramp entrances clear. |
| Red Rock Rim | Blend rock and sand. Test airborne dust, distant heat shimmer and cloud shadows without hiding the crest. |
| The Last Checkout | Use worn belt surfaces and local reflections to show belt direction and stationary tiles. |

**Proposed presets.** Preserve Low for compatibility. Test baked lighting and improved materials on Medium. Test richer shadows, reflections and occlusion on High. Reserve the most expensive lighting and particle effects for optional WebGPU Ultra. Consider Cinematic for captures only. Keep driving views sharp and honor reduced flashes.

- [ ] **Pass** at a steady 60 fps at 1080p on a named midrange PC with the recommended preset. Compare identical camera paths and full-room impacts across WebGL and WebGPU. Record the slowest 1% of frames, worst hitches and actual render resolution. Check first spills, repeated knockouts, respawns and rematches.
- [ ] **Keep Ultra** only if players can see the improvement while driving. Verify saved settings after restart and automatic recovery to WebGL if WebGPU is unavailable or fails. Ship shared improvements independently if Ultra needs more time.

### 5 · Make Steam play effortless

- [ ] Test spatial audio, sound obstruction, room reverb, surface-specific wheel sounds and music levels during collisions. Compare directional camera shake, controller rumble and secondary cart motion. Keep impact cues clear with shake and rumble disabled. These tests work with either renderer.

- [ ] From a clean install, teach steering, recovery and one ring-out in under a minute. Support keyboard and controller through every menu, including settings and exit.
- [ ] Test an invite with the game closed and again mid-session. Test room codes with Steam players. Test overlay, focus return, saved baskets, volume, resolution, remapping and reduced flashes.
- [ ] Run a private external test, then a larger Steam Playtest. Measure time to first match, match completion, rematches, disconnects and crashes. Test at twice the planned launch concurrency and record hosting cost.
- [ ] **Pass** when new groups can install, invite, play and rematch without developer coaching. Resolve reproducible crashes, lost saves, desyncs and stuck matches before release.

### 6 · Release and support

- [ ] Freeze features. Submit the release build for review with accurate store claims. Verify clean install, upgrade from beta, save compatibility, room version checks and the previous working build on a private branch.
- [ ] Rehearse a rollback with the server. Assign someone to monitor crashes, failed joins and server load. Prepare support contact, known issues and patch notes.
- [ ] Release 1.0 after approvals and timing requirements clear. Check real joins immediately, review failures at 24 hours and use the first week’s rematch data and feedback to choose the first update.

## Steam and trailer track · start alongside milestone 1

1. Complete Steamworks onboarding, payment and tax details. Budget $100 for the app fee. Allow at least a month for onboarding and check the actual earliest release date in Steamworks.
2. After the basket prototype, cut a gameplay teaser. Open tight on eggs trembling in a cart. Pull wide as a rival lines up the hit. Cut the music on impact. Let one egg land back in the winning cart. Use the gag as a staged trailer beat only if the game can produce it.
3. Prepare capsule art, real gameplay screenshots, description, supported features, hardware targets, content survey and asset licensing records. Submit the page early and allow time for revisions. Keep Coming Soon public for at least two weeks. Invite existing web players to wishlist and join scheduled tests.
4. Set a launch date after external testing establishes performance and hosting needs. Keep experimental features out of store promises until approved for release.
5. When the paid Steam game goes live, disable public access to the browser game. Verify that public game links no longer start a match. Confirm that private browser tests and Steam multiplayer still work.

## Free Steam wishlist campaign

**MKT-01 · Start alongside STEAM-01.** Spend $0 on ads and paid placements. The Steam app fee is separate. Aim for the first 100 wishlists. Use this as a progress check, not a launch requirement. Wyatt approves public posts, creator messages and events.

1. **Start now.** Capture 15 vertical clips of real matches. Show a rooftop hit, a grocery spill or a last-second Blue Light win in the first two seconds. Keep each clip 8–20 seconds. Get permission before using voice reactions. Save clean copies for reuse. List 25 creators who play physics games with friends.
2. **When Coming Soon is public.** Test the Steam link from each profile. End clips with “Wishlist Cart Clash on Steam”. Add a wishlist link to the browser landing page, menu and match results. Keep rematches one click away. Use the browser game for public tests only until Steam launch.
3. **Run a four-week trial.** Each week, share five clips across TikTok, YouTube Shorts and Instagram Reels. Share one or two posts in communities that allow promotion. Invite creators in small batches with a personal note, one clip and a play link. Host one multiplayer session each week to capture new footage.
4. **Check results every week.** Use [Steam UTM links](https://partner.steamgames.com/doc/marketing/utm_analytics) to identify the source and clip. For example, append `?utm_source=youtube&utm_campaign=roof_hit` to the store URL. Record visits and wishlist additions by link. Record total wishlist growth separately because some visits cannot be attributed. Repeat clips that bring wishlists. If views bring few visits, test the link and closing message. If visits bring few wishlists, review the trailer and store page.
5. **After four weeks.** Compare results by channel and clip. Keep the best performers and set the next target. Review suitable Steam festivals. Consider Next Fest if Wyatt approves a demo and external players have tested it.

[Steam Direct](https://partner.steamgames.com/steamdirect) · [Steam build uploads](https://partner.steamgames.com/doc/sdk/uploading) · [Steam Playtest](https://partner.steamgames.com/doc/features/playtest) · [Three.js renderer migration](https://threejs.org/manual/pages/webgpurenderer)
