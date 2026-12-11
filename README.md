# Cart Clash

**Cart Clash is a four-player shopping-cart brawler that runs in your browser.** Charge a boost, line up a hit, and knock another cart off the arena. A rival who falls on their own gives you no points.

[Play Cart Clash](https://www.cartclash.lol/) · [Playtest status](./docs/STATUS.md) · [Open issues](./docs/planning/BACKLOG.md)

## How to play

- **Solo** puts you up against three computer-controlled carts.
- **Quickplay** puts you in a public room. The first arena is random. Rematches advance through the rotation.
- **Friends** lets you share a room code or link. The host picks the arena. Ready up together to start.

Steer with **WASD** and press **Space** to hop. Tap **Shift** for a quick shove. Hold it for a harder hit. A full charge fires automatically after 1.5 seconds.

Rounds last **2 minutes 30 seconds**. Watch the cargo in each cart to track the score. Listen for store announcements that change the rules mid-round. A tie for the lead can trigger Sudden Death.

## Arenas and unlocks

The public game has four arenas. The `cart-clash` branch adds **Red Rock Rim** as the fifth arena for playtesting. Complete a round to unlock the next arena for Solo and Friends. A win is optional.

| Arena | How to unlock it | What to watch for |
| --- | --- | --- |
| Sundial Station | Available from the start | The octagonal deck and its exposed edges |
| The Storerooms | Play one round on Sundial Station | Floor openings and piles of furniture |
| Cart Rave | Play one round in The Storerooms | The rotating dance floor and center pit |
| Night Shift | Play one round on Cart Rave | Rooftop vents that launch carts into the air |
| Red Rock Rim | Play one round on Night Shift | Sloped canyon edges and bouncing cactus collisions |

Quickplay uses a separate rotation. On this branch it goes **Cart Rave → The Storerooms → Sundial Station → Night Shift → Red Rock Rim**, then returns to Cart Rave. Red Rock Rim has two music tracks and desert ambience.

Progress stays in your browser. You can also unlock cart patterns, sunglasses, and custom colors.

## Run locally

Use Node.js 22, the version used by GitHub Actions. From the repository root, run

```bash
npm ci
npm run dev:local
```

Open [the local game](http://127.0.0.1:4000/). Vite serves the game on port 4000. Wrangler runs the local multiplayer Worker on port 8899.

- [Test normal progression](http://127.0.0.1:4000/?devUnlocks=off) to check the unlock requirements. Development builds unlock all arenas by default.
- [Play Red Rock Rim in Solo](http://127.0.0.1:4000/?room=solo&level=slickrockDivide) to try the canyon directly.
- [Preview The Last Checkout](http://127.0.0.1:4000/?room=soloCheckout) to test the conveyor belts. This arena is a local prototype.

## Development and testing

Three.js renders the arenas. The host runs Rapier physics and decides round outcomes. Players exchange live game data over WebRTC. A Cloudflare Worker handles rooms, signaling, and host selection.

| Command | Purpose |
| --- | --- |
| `npm run qa` | Check types, tests, unused code, documentation, and project health |
| `npm run build` | Create the production build in `dist/` |
| `npm run battery` | Run the local gameplay and multiplayer browser tests with Playwright Chromium |
| `npm run dashboard` | Generate the local dashboard and playtest console in `.diag-captures/` |

GitHub Actions runs QA and the production build on pushes to `cart-clash`. Deployment is a separate step. See the [deployment guide](./docs/guides/deploy-urls.md).

The repository and Worker still use the original name `cart-rave`. See the [naming guide](./docs/brand.md).

## Documentation

All project docs live in [`docs/`](./docs/):

| Doc | Purpose |
|-----|---------|
| [docs/BRIEFING.md](./docs/BRIEFING.md) | Generated cold-start briefing — phase, active item, do-nots |
| [docs/STATUS.md](./docs/STATUS.md) | Session source of truth — health, focus, next milestone |
| [docs/README.md](./docs/README.md) | Project overview, setup, controls, full doc index |
| [docs/brand.md](./docs/brand.md) | Naming freeze — Cart Clash vs legacy cart-rave IDs |
| [docs/style-guide.md](./docs/style-guide.md) | Writing standard — brand voice, terminology |
| [docs/planning/ROADMAP.md](./docs/planning/ROADMAP.md) | Future — phased plan |
| [docs/planning/BACKLOG.md](./docs/planning/BACKLOG.md) | Future — open items, categorized + prioritized |
| [docs/planning/project-state.md](./docs/planning/project-state.md) | Present — architecture snapshot, known issues |
| [docs/planning/completed-work.md](./docs/planning/completed-work.md) | Past — shipped work log |
| [docs/reference/Game_Architecture.md](./docs/reference/Game_Architecture.md) | Consolidated architecture reference |
| [docs/reference/CREDITS.md](./docs/reference/CREDITS.md) | Third-party libraries, fonts, and assets |
