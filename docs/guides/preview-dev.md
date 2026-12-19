# Local Development and Preview Workflow

Use **local Wrangler dev** for day-to-day multiplayer and physics testing. Deploy only after Wyatt says “ship it”. Follow the [deployment checks](deploy-urls.md).

Active branch: **`cart-clash`**. Naming rules: [brand.md](../brand.md).

## Daily Development (recommended)

Follow the [first build instructions](../../README.md#run-locally) on a fresh checkout. On later runs, start the Vite client and local Wrangler Worker together.

```bash
npm run dev:local
```

Aliases: `npm run dev:cart-clash` · `npm run dev:next-level` (deprecated name, same script).

Open [the local game](http://127.0.0.1:4000/) after both servers start. Vite keeps the browser closed. The client connects to port 8899 for local rooms. See [the local examples](../../README.md#run-locally) for normal unlocks, Blue Light Special and The Last Checkout.

### Two-Terminal Alternative

If you prefer to keep client and server logs separated:

```bash
# Terminal 1 — Client
npm run dev

# Terminal 2 — Server Worker
npm run dev:party
```

---

## Technical Stack & Configuration

| Component | Technology / Config | Role |
|-----------|---------------------|------|
| **Multiplayer backend** | [partyserver](https://github.com/cloudflare/partykit/tree/main/packages/partyserver) | Room coordination, signaling and host selection. WebRTC carries live gameplay. |
| **Local worker runner** | [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) | Simulates Cloudflare Workers and Durable Objects locally |
| **Build & Dev server** | Vite | Bundles client code (`src/`) and serves static assets |
| **Config definition** | `wrangler.jsonc` | Declares Durable Object bindings, assets directory, and DO migrations |

The server (`party/index.ts`) has **no physics engine**. The client chosen as the **host** calculates and broadcasts physics transforms for all slots.

---

## Browser checks

1. Install the test browser once with `npx playwright install chromium`. To use an existing Chrome installation in PowerShell, set `$env:PLAYWRIGHT_CHROME_CHANNEL = "chrome"` in the test terminal.
2. Run `npm run battery` in the worktree you want to check. It can start both local servers or use an existing pair. Verify that both ports belong to this worktree. A server from a different worktree can serve a different build.
3. Read the results in `.diag-captures/battery-*.json`. The [suite](../../tools/lib/batteryPlan.mjs) checks Solo, a guest who joins during play, score agreement, host changes, reload and rejoin. It also runs the Friends lobby and host freeze scenarios by default. Keep builds and tests that write to `dist/` separate from live room checks.
4. Run `npm run netharness -- --scenario friendsBlueLight` for the additional Friends zone and score checks. Keep the [two-PC checks](../../PLAYTEST.md) open until a second device and a real relay connection have been tested.

For a local production build, run `npm run build` and `npm run preview`. Open the address Vite prints. This previews the files in `dist/`. Use the development servers for the browser suite because the Solo tests need development controls.

## Before a push

Use [the release checklist](deploy-urls.md#prepare-a-release). On a fresh clone, `npm run setup` installs this repository’s Git hooks, copies the project skills to supported local tools and generates the dashboard. Review [the setup script](../../tools/setup.mjs) first if you already use custom hooks.

Wrangler stores local room data under `.wrangler/`. The public domains and the workers.dev address all use the same production Worker. Keep playtests local until deployment is approved.
