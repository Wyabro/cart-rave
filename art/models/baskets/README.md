# Cart Clash baskets

Every basket in the game is built from code, so the whole set shares one look. The GLBs in this folder are the older prototypes, kept for reference.

| File | Job |
|---|---|
| [kit.mjs](../../../scripts/baskets/kit.mjs) | Palette, rounded shapes, crease shading and the GLB writer |
| [props.mjs](../../../scripts/baskets/props.mjs) | Every toy |
| [piles.mjs](../../../scripts/baskets/piles.mjs) | The small toys piled under each scene |
| [build-baskets.mjs](../../../scripts/build-baskets.mjs) | Where each toy sits and how it moves. Run `npm run build:baskets` |
| [bake-basket-icons.mjs](../../../scripts/bake-basket-icons.mjs) | Customize pictures. Run `npm run bake:basket-icons` |

The game reads them through the [basket definitions](../../../shared/baskets.js) and [visuals](../../../src/effects/basketVisuals.js). The [integration tests](../../../tests/basketIntegration.test.js) cover all twelve.

## Style

- Chunky vinyl toys with rounded edges. No thin parts and no flat printed pictures.
- Use only the kit's palette. Creases darken to plum, never black.
- Characters share one face: glossy eyes, a small smile and pink cheeks. No people.
- Every basket is full to its floor. Seen from the side, a scene's platform sits in a pile of its own small toys, never on a plain block.
- One star toy stands tallest.

## Effects by rarity

| Rarity | While driving | On a hit | In a spill |
|---|---|---|---|
| Free | Still | The pile rocks | Groceries tumble out |
| Common | Toys jiggle | Toys lean and hop | Toys bounce, bubbles float |
| Rare | The star of the basket acts | The star does a stunt | Higher, with flecks |
| Epic | Lights and one moving showpiece | The showpiece goes off | The rocket launches, the saucer flies away |
| Legendary | A working machine with a win | The machine runs or pays out | The machine blows into chunks |

Hits and spills are set in [basketReactions.js](../../../src/effects/basketReactions.js). They are visual only. A machine's chunks come from `chunks` in build-baskets.mjs. A landing just bounces the toys, so the big reactions stay for crashes.

## Rules for the game

- Twelve slots per basket. The first 4, 8 and 12 show as the cart fills, so put toys that read from both ends in each group.
- Name lights, beams and flying coins `Fx…`. They vanish when the toy spills unless its `light` setting keeps one.
- Baskets are only visual. They never change collision, mass or handling.
- Keep the saved ids: Got Milk? is `splash-pack` and Alien Abduction is `triple-scoop`.
