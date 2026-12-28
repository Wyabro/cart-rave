# Cart Clash

![Cart Clash — four shopping carts collide on the Cart Rave dance floor](public/brand/share-card.png)

**[Play Cart Clash in your browser](https://www.cartclash.lol/)** · [Run locally](#run-locally) · [Developer guide](docs/README.md) · [GitHub checks](https://github.com/Wyabro/cart-rave/actions/workflows/check.yml)

Cart Clash is a four-player shopping cart brawler. Charge a boost, line up a hit and knock a rival off the arena.

This README describes the `cart-clash` branch. The public game updates separately. The [Steam roadmap](ROADMAP.md) tracks the Windows playtest and the remaining chapters.

## How to play

| Play | Who joins | Match rules |
| --- | --- | --- |
| Solo | You and three bots | Choose Classic or Blue Light Special. Cart Rave also offers Checkout Rush. Choose Campaign for story matches. |
| Quickplay | A public room | Classic. The first arena is random. |
| Friends | Players with your room code or link | The host picks the arena and rules before the countdown. |

| Action | Keyboard | Controller |
| --- | --- | --- |
| Drive | WASD or arrow keys | Left stick or D-pad |
| Boost | Shift | RT or B |
| Hop | Space | A or LT |
| Mute | M | Select |
| Open the menu | Esc | Start |

Tap boost for a quick shove or hold it for a harder hit. A full charge fires after 1.5 seconds.

In Classic, land successive rams within five seconds to raise your knockout multiplier from **1.5×** to **2×** to **3×**. A knockout refreshes the timer. Falling clears the combo.

To start at **2×**, drive forward, hop into a turn and hold boost through the slide. Release when **POWER** appears, before the automatic boost. Hit a rival squarely within half a second at 16 m/s or more. **POWER RAM** confirms the bonus. If you miss, you spent the boost early.

Each round lasts **2 minutes 30 seconds**. A tie for the lead can trigger Sudden Death.

- **Classic** awards points for knocking rivals out of the arena. A rival who falls on their own gives you no points.
- **Blue Light Special** awards points for time inside the blue ring. Short visits add up until the ring moves. Watch for the amber marker five seconds before each move. A hit can clear the ring, but it earns no points on its own.

## Arenas and unlocks

Complete one round on each arena to unlock the next one for Solo and Friends. A win is optional.

| Arena | How to unlock it | What to watch for |
| --- | --- | --- |
| Sundial Station | Available from the start | The octagonal deck and its exposed edges |
| The Storerooms | Play one round on Sundial Station | Floor openings and piles of furniture |
| Cart Rave | Play one round in The Storerooms | The spinning record, fixed driving surface and center pit |
| Night Shift | Play one round on Cart Rave | Rooftop vents that launch carts into the air |
| Red Rock Rim | Play one round on Night Shift | Sloped canyon edges and bouncing cactus collisions |
| The Last Checkout | Play one round on Red Rock Rim | Conveyor belts, stationary tiles and open baskets (Solo and Friends) |

Quickplay rematches cycle through **Cart Rave → The Storerooms → Sundial Station → Night Shift → Red Rock Rim**, then return to Cart Rave.

## Windows playtest

For local testing, follow the [Windows build guide](docs/planning/windows-playtest.md#start-here). The current executable and ZIP are listed in `release/FROZEN_COMPARISON.json`.

1. Extract the entire portable ZIP. Start **CartClash.exe**. The folder also contains the build ID in `BUILD_INFO.json`.
2. Highlight **Solo** and select **Campaign**. The [first chapter](src/progression/README.md) includes five matches and Gary’s boss fight. Use **Shift schedule** in the break room to retry an individual match. A better finish replaces the old result.
3. Open **Customize** for the Employee Locker. Try an item, then select **Equip** to apply it. Save owned combinations on hooks. **Staff Board** lists the employees. **Time Card** shows five stamp goals per chapter.
4. New players start with Groceries and can earn 11 more baskets. Existing players keep their baskets. Windows and browser profiles save separately.
5. Use the [playtest checklist](PLAYTEST.md#h--shift-cups) to record results. For a local Friends test, use the same build and matching room server on both PCs.

## Start development

1. Find the feature in the [file map](docs/README.md) or [arena guide](docs/README.md#arena-name-guide).
2. Check [assignments](TASKS.md) and [project rules](AGENTS.md) before editing.
3. Use the [command guide](docs/README.md#commands) for automated checks and [PLAYTEST.md](PLAYTEST.md) for human checks.

**Optional VS Code view** — Choose **File → Open Workspace from File** and select [Cart-Clash.code-workspace](Cart-Clash.code-workspace). Explorer hides local builds, dependencies, captures and temporary folders. Open the repository with **File → Open Folder** to see the full tree again. Search still respects Git ignore rules.

## Run locally

Use Node.js 22, the version used by GitHub Actions. Run these commands in a fresh checkout. The first build creates the `dist/` directory that the local Worker uses.

```bash
npm ci
npm run build
npm run dev:local
```

Open [the local game](http://127.0.0.1:4000/) when both servers are ready. Vite serves the game on port 4000. Wrangler runs the local multiplayer Worker on port 8899. The server leaves your browser closed.

- [Test normal progression](http://127.0.0.1:4000/?devUnlocks=off) to check the unlock requirements. Development builds unlock all arenas by default.
- [Play Red Rock Rim in Solo](http://127.0.0.1:4000/?room=solo&level=slickrockDivide) to try the canyon directly.
- [Try Blue Light Special on Sundial Station](http://127.0.0.1:4000/?room=solo&level=zanzibar&rules=blueLight) to test zone scoring.
- [Preview The Last Checkout](http://127.0.0.1:4000/?room=soloCheckout) to jump straight to the conveyor belts. The Last Checkout is available in Solo and Friends, outside Quickplay’s five-arena rotation.

## Development and testing

Three.js renders the arenas. The host runs Rapier physics and decides round outcomes. Players exchange live game data over WebRTC. A Cloudflare Worker handles rooms, signaling, and host selection.

| Command | Purpose |
| --- | --- |
| `npm run desktop:pack -- --freeze` | Build a portable Windows x64 folder and ZIP in `release/` |
| `node scripts/check-desktop-cup.mjs` | Start a private test profile, try the locker, play the film and drive the first Cup match |
| `node scripts/check-desktop-saves.mjs` | Check new and existing player profiles across launches |
| `node scripts/check-desktop-notices.mjs` | Check notices and game media against the ZIP |
| `npm run qa` | Check types, tests, unused code, generated docs, project health and replay results |
| `npm run build` | Create the production build in `dist/` |
| `npm run size:check -- --require-dist` | Check the initial JavaScript download after a build |
| `npm run battery` | Run the local gameplay and multiplayer browser tests with Playwright Chromium |
| `npm run cc` | Open the [Steam dashboard](docs/guides/observability.md#3-steam-dashboard) and watch local changes. Press Ctrl+C to stop. |
| `npm run dashboard` | Generate the local dashboard and playtest console in `.diag-captures/` |

[GitHub Actions](.github/workflows/check.yml) runs QA and the production build on pushes to `cart-clash`. Use the [local test guide](docs/guides/preview-dev.md) for browser setup and the [release checks](docs/guides/deploy-urls.md#prepare-a-release) to verify a specific commit before publication.

The repository and Worker still use the original name `cart-rave`. See the [naming guide](./docs/brand.md).
