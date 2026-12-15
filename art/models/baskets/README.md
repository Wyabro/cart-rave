# Cart Clash basket prototypes

For the game, see the [basket definitions](../../../shared/baskets.js), [visuals](../../../src/effects/basketVisuals.js) and [integration tests](../../../tests/basketIntegration.test.js).

These GLBs contain the cargo only. Each uses the original cartrave4 model coordinates.
Parent the scene to the model root before applying the cart transform. Keep the authored offsets and scale.

| File | Contents |
|---|---|
| [Groceries](groceries.glb) | Original six grocery types |
| [Breakfast of Champions](breakfast-of-champions.glb) | Open egg carton, cereal, baguette, oranges and milk |
| [Rave Crew](rave-crew.glb) | Twelve dancing Cart Rave spectators with paired glowsticks |
| [Desert Loot](desert-loot.glb) | Flowering cacti, crystals, mesas and tumbleweeds |
| [Night Shift](night-shift.glb) | Traffic cones, hard hats and wrenches |
| [Clean Up](clean-up.glb) | Rubber ducks, soap, sponges and rising bubbles |
| [Claw Machine](claw-machine.glb) | Bear, bunny, frog and cat plush toys |
| [Jackpot](jackpot.glb) | Gold bars, star coins and cash bundles |

1. Loop Idle for two seconds per cycle. Rave Crew uses Dance at 120 BPM instead.
2. For the demo spill, stop the loop at its boundary. Preserve the world transform when detaching. Play Knockout once and clamp at the last frame. Remove the detached copy after two seconds.
3. In game, start from the current pose to avoid a jump. Use the local spill system for arena contacts and variable impacts. The authored trajectories assume a stationary cart on a flat surface.

These are visual references. Keep collision shapes and driving mass unchanged. Reuse existing grocery resources for runtime delivery. Check four-cart performance before loading all props in game.
