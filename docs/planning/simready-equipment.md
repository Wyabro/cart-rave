# Cart Clash equipment survey

This pass adds 18 game files (2,259,700 bytes). There are 24 new [model and scene credits](../reference/CREDITS.md#nvidia-simready-assets). The same wall fan supplies a complete assembly and a separate spinning rotor. The forklift supplies both the original opening insert and the new tow tractor. The depot reuses the warehouse carton.

## Arenas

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
| One Minute Late | Only the snack cabinet reaches the wide shot. The coffee machine and water cooler use the lightweight versions. |
| Freight Elevator | The roof reveal shares the Night Shift rotor. The earlier mop bucket stays in the elevator. |
| Enhance, The Binder and Exit Footage | Two office monitors flank the surveillance tube. Each has a green raster and a status light. The main footage still plays on the tube. |
| Stakeout | A potted plant follows the old sway. A red tow tractor pulls the recycling trailer. |
| Exit Footage | The tow tractor returns. A new printer sits under the moving scan bed, with room for the paper to emerge. |

The pack's short locker doors do not align with the animated tall lockers. The delivery vehicles lack matching bodies. The thermal printer, microwave, refrigerator, press, scanner, checkout register and other story mechanisms rely on visible moving parts or printed jokes. Keep those assemblies until a replacement can reproduce the action. The existing opening forklift, shipping stock, bucket and cone remain available to other shots.

## Reuse and verification

Follow the [equipment workflow](../guides/cinematic-workflow.md#warehouse-equipment-and-stock) and [SimReady skill](../../.agents/skills/simready-assets/SKILL.md). Use `loadStockBatches(own, kinds)` for repeated fixed placements. Use `loadStockProp(kind, own, signal)` for film rigs. The four named axles in `tug.glb` and the rotor geometry metadata are required for animation. Preserve them during compression.

Record each new scene use in the credits even if the GLB already exists. Run `node scripts/check-credits.mjs --write` and then `node scripts/check-credits.mjs`. Check the complete model directory with `tests/levels/stockProps.test.js`. The local comparison gallery is at `.diag-captures/simready-03/proof/index.html`.
