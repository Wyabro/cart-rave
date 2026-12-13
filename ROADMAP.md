# Cart Clash  |  Steam 1.0
Working roadmap · December 12, 2026 · Windows first

**Pick your groceries. Knock your friends off the roof. Watch somebody’s entire breakfast go over the edge.**

The release should deliver that joke in the first match and give players enough control over a collision to want a rematch. Keep Classic centered on the driving. Make the basket the place players express themselves.

See [assignments](TASKS.md), [human tests](PLAYTEST.md) and [Steam art direction](docs/steam-art.md).

## Release scope

- **Commit to 1.0** — Six polished arenas, Classic, solo and friends play, browser–Steam rooms, controller support throughout, custom baskets, saved settings, Steam invites and a short playable introduction.
- **Earn a spot through testing** — Power-ups in private matches and a WebGPU graphics preset. Either can ship later without moving launch.
- **Decide before the store page** — Price or free-to-play, what the browser edition includes, and whether unlocks transfer. Keep shared rooms accessible across editions. If charging, show the desktop benefits clearly before asking for a purchase.
- **After launch candidates** — Couch multiplayer, more grocery collections, Steam Deck optimization and a seventh arena. Prioritize using player feedback.

## Milestones

Work in order except for the Steam track below. Timing depends on the first packaged build and the current state of the six arenas.

### 1 · Prove the port

- [ ] Run existing QA and capture one reproducible busy Cart Rave match in Chrome. Record frame times, memory, resolution and GPU.
- [ ] Package local Vite assets with Electron for Windows x64. Share the game, simulation and network protocol. Keep Steam calls behind a small desktop interface.
- [ ] Install on a second PC. Test fullscreen, Alt-Tab, controller reconnect, audio focus, room codes, disconnect and rematch. Handle outdated clients with an update prompt.
- [ ] **Pass** when a Steam test build and browser client finish a six-arena rotation together, swap hosts and rematch. Review frame-time spikes against Chrome before approving Electron.

### 2 · Make the basket memorable

- [ ] Prototype three visible slots and six items. Start with a baguette, cereal box, watermelon, milk carton, egg carton and frozen pizza. Preview from the driving camera with a controller.
- [ ] Try a themed preset called Breakfast of Champions. Give the cereal box a ridiculous mascot and let the eggs rattle on hard turns. On a knockout, spill the losing cart’s actual selections in a short, readable burst.
- [ ] Save item IDs locally. Validate choices on the server, replicate them to late joiners and use a default for unknown IDs. Animate loose groceries locally. Keep mass, handling, hitboxes and visibility consistent.
- [ ] **Pass** when friends recognize each other’s baskets in motion, see the correct spill, and can change items between rounds. Compare identical impacts with empty and full baskets.
- [ ] Expand to a proposed 12 items only after that test. Give everyone starter choices. Try one arena souvenir per stage, such as a vinyl-shaped pizza from Cart Rave or prickly pear soda from Slickrock.

### 3 · Finish the six arenas

Treat these as regression checks from earlier playtests. Verify each in the current build before scheduling repairs.

| Arena | What to prove from cart height |
|---|---|
| Storerooms | First-time players can spot a ring-out opportunity and learn how to line up a hit. |
| Cart Rave | Stands stay readable, grooves catch light and bloom preserves distinct cart colors. |
| Sundial | Carts and the edge stay distinct against bright sand and glare from every spawn. |
| Night Shift | Side decks reward a good approach. Drive every ramp from both sides and test the underside for traps. |
| Slickrock Divide | Crest hills at speed, bounce clear of the spire and follow a fall past the arch to the river. Profile distant props. |
| The Last Checkout | Belts carry carts consistently on both clients. Park on a stationary tile and cross moving seams without jitter. |

- [ ] **Pass** when each arena survives a full room, repeated falls, a rematch and a controller-only playthrough. Capture matching Low and High views for future checks.

### 4 · Run two bounded experiments

**Specials · optional friends-room rule.** Use one familiar arena first. Place a visible pickup in a contested lane. Show which item is available before anyone commits. Allow one held item and one activation button. Authority is unresolved. The original proposal assigns pickups to the server. Keep the current host model until Wyatt approves a design for ownership, timing and effects. Basket choices stay cosmetic.

| Pickup | Play it makes possible | Counterplay |
|---|---|---|
| Espresso | A short, straight burst to close a gap | Sidestep and let the driver overshoot |
| Family Size | Briefly brace against a hit at the cost of turning speed | Wait out the visible timer or flank |
| Spilled Milk | Leave a small, short-lived slippery patch | Steer around the bright puddle |

Start with Espresso alone. Alternate Classic and Specials with the same group, then reverse the order for another group. Ask who earned the last knockout and why. Track disputed pickups, unexplained falls and voluntary rematches. Ship the toggle only if both groups request another round and can explain the decisive hits. Keep one public queue at launch.

**Graphics · optional Ultra preset.** Start with the existing WebGL baseline. Match Cart Rave’s materials and post-processing before testing WebGPU sparks and lit haze. Compare identical camera paths and full-room impacts. Target steady 60 fps at 1080p on a named midrange PC using the recommended preset. Record 1% lows and worst hitches. Keep Ultra only if the improvement is obvious during play and the fallback survives restart and adapter failure.

### 5 · Make Steam play effortless

- [ ] From a clean install, teach steering, recovery and one ring-out in under a minute. Support keyboard and controller through every menu, including settings and exit.
- [ ] Test an invite with the game closed and again mid-session. Keep room codes for browser friends. Test overlay, focus return, saved baskets, volume, resolution, remapping and reduced flashes.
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

[Steam Direct](https://partner.steamgames.com/steamdirect) · [Steam build uploads](https://partner.steamgames.com/doc/sdk/uploading) · [Steam Playtest](https://partner.steamgames.com/doc/features/playtest) · [Three.js renderer migration](https://threejs.org/manual/pages/webgpurenderer)
