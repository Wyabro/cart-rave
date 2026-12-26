# Cart Clash equipment survey

The game now ships 43 GLBs under [models/simready](../../public/models/simready/). The [scene credits](../reference/CREDITS.md#nvidia-simready-assets) give the original NVIDIA IDs, sources and adaptations. The same wall fan supplies a complete assembly and a separate spinning rotor. The C01 forklift supplies the opening insert, a parked truck, a tow tractor and the wheels on the red cart pusher.

## Models to reuse in new shots

Check the relevant builder before adding a prop. The names below are the runtime keys used with `loadStockProp` and `loadStockBatches`.

| Scene or job | Available models and staging |
| --- | --- |
| Receiving bay | `lifttruck`, `rack`, `table`, `crate`, `carton`. [Produce Bay](../../src/levels/produceBay.js) parks the forklift clear of the actors and fits stacked rack units to four shelf heights. Only the [offline forklift](../../art/models/simready/forklift.glb) retains lift articulation. |
| Loading and sorting | `jack`, `pallet`, `handtruck`, `conveyor`, `bend`. Use the [market depot](../../src/levels/checkoutMarket.js) for roller alignment and the [Storerooms](../../src/levels/backroomsSupermarket.js) for pallet orientation. |
| Shop counters | `terminal`, `scanner`, `crate`, `berry`. Keep the display, price labels and scanning pad from each set. |
| Maintenance | `trolley`, `wetfloor`, `bucket`, `hose`, `alarm`, `toolcart`, `bin`, `cone`. [Freight Elevator](../../src/levels/liftProps.js) omits the cleaning gear when retrying directly on the roof. The mop stays separate. |
| Rooftops | `duct`, `elbow`, `riser`, `vent`, `panel`, `rotor`. Use the intact vent for a recessed grille and the rotor for moving launch fans. |
| Offices and surveillance | `binder`, `monitor`, `printer`, `plant`, `tug`, `desk`, `chair`, `cabinet`, `couch`. [Night Shift props](../../src/levels/nightShiftProps.js) demonstrate the printer, animated tow tractor and Gary’s binder. |
| Refreshments | `cup`, `vending`, `coffee`, `cooler`. [Staff Refreshments](../../src/levels/refreshments.js) shares the cup shell and adds sleeves and drinks. Keep the animated Break Room refrigerator and Dennis poster. |
| Sound equipment | `flightcase`, `speaker`, `headphones`. [Stage gear](../../src/effects/stageGear.js) shares these meshes and preserves the original light cues. |

SIMREADY-04 added 21 files (1,922,140 bytes) and 69 model uses. It also updated the existing pallet and depot carton notes. The roller conveyors retain the blue rubber finish with metalness 0 and roughness 0.72 where the USD shader referenced no texture. The crate uses a rebuilt lattice to keep repeated instances inexpensive.

## Initial equipment pass

| Arena | Replacements | Retained details |
| --- | --- | --- |
| Cart Rave | Four angled monitor speakers, four equipment cases, DJ headphones | Pulsing cyan earcups, EQ display, line arrays and live lighting |
| The Storerooms | 16 chairs, 10 desks, 4 couches and 10 filing cabinets in the central pile | CRTs, HOLD labels, tilted and overlapping arrangement, single gameplay obstacle |
| Sundial Station | Six wall fans and 12 power cabinets under the edge of the launch deck | Orange plates and port openings. The offshore structures, boats and aircraft have no suitable stand-ins. |
| Night Shift | Three animated rotors cut from a warehouse wall fan | Existing housings, grilles, arrows, airflow and launch timing |
| The Last Checkout | Giant strawberry on the train and nine cartons at the parcel depot | Engine, axles, animated register, keys, belt, receipts and basket chutes |
| Red Rock Rim | No substitution | No matching pickup, Jeep, raft or parachute. Changing wheels alone would be imperceptible at the distant vehicle marks. |

High and Ultra request the furniture, stage kit, station equipment and market props. The compact Night Shift rotor loads on all gameplay tiers. The original props cover failed loads. The developer test arena remains clear. All game physics and hazard shapes stay with the original levels.

## Break Room and films

| Set | Changes |
| --- | --- |
| Break Room | The coffee machine, snack machine and cooler fit the old spaces. The lit signs, sold-out slot and Dennis poster still belong to the game. |
| Break Room Free Drive | The counter lends its paper cup and maps to the flying cups. The shell and Cart Café sleeve each use one draw for up to 32 cups. Keep the old takeaway cup as the loading fallback. |
| That Was Organic, loading docks and Break Room | [The red cart pusher](../../src/levels/redPusher.js) takes only the four C01 wheels from `tug.glb`. The hood, curved wheel guards and controls use the playable carts’ wear shader. Keep the warning labels, lamps and rollers on the rig. Use distance for wheel rotation so seeking remains repeatable. The smaller parking lot version leads the carts and carries a sandwich during the secret lunch break. |
| Break Room cart return | [Nine empty carts](../../src/levels/cartReturn.js) use the same cached `cartrave4-draco.glb` source and texture as the cast. Use the original model for the player. Simplify only the three batches for the window and keep the facial parts off these carts. The old rail shapes cover a missing or incompatible model. |
| One Minute Late | The printer and clock shots reuse the nine empty carts and the pusher’s C01 wheels. Keep them stationary in this shot. The wide view also loads the snack cabinet. |
| Staff Refreshments | Supervising Gary uses the cached player cart on his pallet. His outfit, gold visor and tire positions follow the in-game model. The procedural cart covers a missing model. |
| Cart Rave crowd | Run `node scripts/bake-crowd-cart.mjs` after changing the cart or palette. Four player-model views texture the 56-triangle 3D fans. Three poses in five colors supply the existing audience cards. The distant compact carts and paired glowsticks retain their budgets. |
| Freight Elevator | The roof reveal shares the Night Shift rotor. The earlier mop bucket stays in the elevator. |
| Earl’s camera, Enhance, The Binder and Exit Footage | Run `node scripts/bake-security-carts.mjs` after changing the model or Kevin’s costume. A shared sheet supplies Kevin and two angles of an empty cart. The desk and Earl’s monitor keep the time stamps, scanlines and pixelation. Two NVIDIA office monitors still flank the main screen. |
| Stakeout | The red C01 tractor pulls twelve unoccupied 90% scale carts on a steel bar with a recycling plate. The 48 tires roll by distance and share one contact map. Keep the covered trailer as a fallback. |
| Exit Footage | The same twelve carts pass the reverse camera. The recycling entry feed shows four empty carts. The printer leaves room for paper under the scan bed. |

The pack's short locker doors do not align with the animated tall lockers. The delivery vehicles lack matching bodies. The thermal printer, microwave, refrigerator, press, scanner, checkout register and other story mechanisms rely on visible moving parts or printed jokes. Keep those assemblies until a replacement can reproduce the action. The existing opening forklift, shipping stock, bucket and cone remain available to other shots.

## Reuse and verification

Follow the [equipment workflow](../guides/cinematic-workflow.md#warehouse-equipment-and-stock) and [SimReady skill](../../.agents/skills/simready-assets/SKILL.md). Use `loadStockBatches(own, kinds)` for repeated fixed placements. Use `loadStockProp(kind, own, signal)` for film rigs. The four named axles in `tug.glb` and the rotor geometry metadata are required for animation. Preserve them during compression.

Record each new scene use in the credits even if the GLB already exists. Run `node scripts/check-credits.mjs --write` and then `node scripts/check-credits.mjs`. Update the expected scene uses in [the stock tests](../../tests/levels/stockProps.test.js). Local comparison galleries are at `.diag-captures/simready-03/proof/index.html` and `.diag-captures/simready-04/proof/index.html`.
