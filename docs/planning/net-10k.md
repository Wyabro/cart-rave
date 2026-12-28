# Cart Clash multiplayer capacity

The launch target is four players per game. One player's PC runs each simulation. At 20,000 active players that takes at least 5,000 hosts. The existing build uses WebRTC and a Cloudflare Worker for reservations, room lifecycle, signaling and relay credentials.

## Steam multiplayer target

Use player hosts for Steam games. Remove the Cloudflare room, matching, credential and TURN dependencies from the Steam path together. Keep WebRTC and the Worker for browser and private tests. Public cross-play is outside the Steam 1.0 scope. This is a design target. The desktop path now supports lobby and packet providers. Without a linked provider the game still uses the browser transport. See the [Steam networking guide](../guides/steam-networking.md).

1. Use [Steam lobbies](https://partner.steamgames.com/doc/features/multiplayer/matchmaking) for Friends invites and regional searches. Limit each lobby to four people. Filter by protocol and build. Keep Steam IDs as strings across the desktop bridge. Only trust membership and peer identity reported by Steam. A lobby owner and the current simulation host can differ.
2. Keep the current Ready button and warm-up gates. Use `lobbyStartDecision` from `shared/readiness.js`, `pickNextHostId` and `validateHostRound` for both paths. A single authority emits `MSG.gameStart`. Preserve the synchronized start clock, 150-second rounds, four seats, authenticated reconnects and the oldest surviving human on host loss. Ignore old host packets after migration and clear prediction buffers.
3. Use [Steam Networking Sockets](https://partner.steamgames.com/doc/api/ISteamNetworkingSockets) with [Steam Datagram Relay](https://partner.steamgames.com/doc/features/multiplayer/steamdatagramrelay). Keep the SDK and callback pump in Electron's main process. Preserve the sandbox and expose narrow operations through the desktop bridge. Route inputs and snapshots as low-latency unreliable packets. Keep lifecycle messages reliable and ordered. Reuse the 32-byte input codec, binary snapshots and host-authoritative Rapier simulation.
4. With Steamworks linked, verify two-account invites, four real clients, blocked direct connections, host loss, disconnect, reconnect, stale packets, rematch, version rejection and latency under loss. Block Worker match and TURN endpoints for this test. Confirm the Steam build still completes a game without those services. Compare input acknowledgment, jitter, frame time and join latency to WebRTC. Keep analytics asynchronous.
5. Run `npm run build` and `npm run net:steam -- --rematch` for the four-window Electron simulation. It checks lobby entry, live inputs, host loss, rejoin, podium and rematch. Native lobby membership, relay use and host handoff still need the SDK and multiple accounts.

## Before a rollout

1. Publish the Worker and its `v5` SQLite migration for `MatchDirectory` together in an approved staging environment. Check both reservation routes before distributing the new client. Keep the binding and migration history intact on rollback. A legacy Worker cannot serve fresh searches from this client.
2. Configure `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` as Worker secrets from the same [Cloudflare Realtime TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/). Never ship either with the desktop client. Missing secrets leave direct connections available and can prevent some players from connecting. Mints return temporary ICE server lists. A room shares a two-hour lease and clients request renewal one minute before expiration.
3. On two different networks, run full four-player games with normal routing, then force relay on every client with `?relayOnly=1` or desktop `--relayOnly=1`. Confirm relay candidate selection in WebRTC statistics, movement, collisions, host loss, rejoin and rematch. Stay connected through at least one two-hour credential rollover. Check packet loss and jitter, low upload speeds, a weak host and blocked UDP.
4. With approval and spending limits, ramp distributed clients to 1k, 5k, 10k and 20k, including one busy region, private rooms, abandoned tickets, old clients and simultaneous retries. Hold through several rounds and a credential renewal. Check seat loss, duplicates, join time percentiles, 429/503 responses, lobby count lag, disconnects, relay use, Worker errors, CPU and per-object load. Repeat above target only with headroom. Stop on seat corruption or sustained overload. Use an isolated service and synthetic identities so real matches are unaffected.
5. Once Steamworks is available, connect the provider interface in `electron/steamAdapter.cjs` to the SDK, run callbacks and verify two-account cold and warm invites, overlay, cancel, version mismatch and reconnect in an installed Steam build. The [Steam invite](https://partner.steamgames.com/doc/api/ISteamFriends#InviteUserToGame) carries only a validated Friends code. The current build hides unavailable Steam controls. It does not use Steam networking, authenticate Steam identities or provide ranked anti-cheat.

## How a player gets a seat

- Fresh Quickplay calls `POST /api/match/quickplay` after the arena is ready. Six directories use the edge continent, defaulting to NA if absent. This groups searches geographically without measuring ping. There is no cross-region backfill. Existing direct room links still work. The public count is a cached estimate for regional Quickplay and excludes legacy rooms and Friends.
- A directory suggests the fullest available room. The room makes the final decision and grants a 30-second single-use ticket. Failed claims cannot displace a seated player. A disconnected regional player gets 12 seconds of protected capacity for a verified reconnect. Voluntary leave releases the seat. Reports renew every 45 seconds with keepalives and stale listings expire after 120 seconds.
- `POST /api/match/friends` reserves a word and four digits exclusively for the creator before opening the room. Existing short codes still work. A code is shareable and grants access to a lobby. It is not proof of identity. Only the first WebSocket handshake carries the ticket. Never log the query string or relay credentials in diagnostics.

## Repeatable local checks

Use the repository's Node environment with built-in SQLite and WebSocket support. Start small. The embedded runner uses the pinned development versions of Miniflare and esbuild. Each run starts a disposable loopback Worker with no TURN credentials. Output is JSON on stdout with progress on stderr.

```sh
npm run net:capacity
npm run net:local -- --mode friends --players 16 --churn 25
npm run net:local -- --players 1000 --rate 100 --hold 10 --churn 10
npm run net:local -- --players 5000 --rate 100 --hold 10 --churn 10
npm run net:local -- --players 10000 --rate 100 --hold 15 --churn 10
npm run battery
node tools/netharness.mjs --scenario regionalQuickplay
```

`net:capacity` exercises SQLite allocation and packet sizes offline at 1k, 5k, 10k and 20k. It uses simulated time. `net:local` opens real loopback WebSockets and checks the roster, token, keepalive response, reconnects and clean shutdown. The requested rate is a ceiling. Read `rampMs` for achieved throughput. Churn is a planned close and rejoin. Unexpected drops have separate Worker tests. The generator does not render, run physics or establish a WebRTC mesh. For an already running local Wrangler instance, use `npm run net:load -- --port 8899 --players 16`. Its dev proxy adds overhead. Port, CPU and memory pressure can dominate single-machine results. Do not extrapolate loopback latency to production.

The optional `regionalQuickplay` browser test needs an otherwise empty local service. It opens five game clients, checks regional placement, checks each guest for fresh WebRTC snapshots and host acknowledgments of new 32-byte inputs, closes the host, then checks the remaining players and the isolated fifth player. Run it after the battery so another client cannot occupy a seat.

## Original NET-10K baseline on 2026-12-27

The SQLite model filled and recycled rooms at all four sizes, in one region and six. The first Wrangler run seated 1,000 players in 250 rooms and completed 100 reconnects. At 5,000 it seated everyone in 1,250 rooms and completed 500 reconnects, but 189 sockets exceeded the ten-second shutdown deadline. That run failed. The runner now closes at most 48 at once instead of 256.

The next test used direct Miniflare 5.20260811.0-alpha on Windows with Node 26.15.0. It reached 10,000 simultaneous Quickplay sockets in 2,500 full rooms in 280 seconds, about 36 joins per second. All seats survived the 15-second hold. All 1,000 planned reconnects succeeded. The runner received 449,645 keepalive replies and recorded zero failures including shutdown. The 95th percentile was 817 ms for reservations, 1,505 ms for joining and 795 ms for reconnects. The slowest reservation took 9.21 seconds. The game now shares the runner’s ten-second reservation deadline across all retries.

The pinned launcher also passed a 16-client Friends run and a 64-client Quickplay run with 25% reconnects. These are short lobby tests on one PC. At 20,000 only the offline allocation model ran. Operating system port limits and the load generator constrain the local socket test.

All eight browser battery scenarios passed, including host departure, reload, freeze recovery, Friends ready-up and rematch. The separate five-client regional test passed 12 checks. Four players shared a game and all three guests received advancing host snapshots. A fifth hosted a different room. When the first host closed, the surviving host sent fresh snapshots to both remaining guests. The fifth player stayed in their own game. The packaged Windows client passed both outdated-client checks. Simulated desktop invites opened four different local rooms, deferred while playing and rejected a Quickplay code. No native Steam session or live relay was involved.

## Measuring the monthly bill

Use `npm run net:bill` for the sensitivity table. Use `npm run net:bill -- --players 20000 --seats 4 --relay 0.1 --active 0.03 --compactShare 1 --json` for a service breakdown. All numbers are estimates for a 30-day month in US dollars. Use **average people in multiplayer games**, excluding Solo, menu time and offline players.

| Scenario at 20,000 active players | Monthly planning estimate |
| --- | ---: |
| Previous room and analytics code | $40,786–$52,604 |
| Desktop WebRTC, 10% relay, 5% of sessions | $25,160–$25,167 |
| Browser WebRTC, 10% relay, all eligible sessions | $25,868–$26,009 |
| Browser WebRTC, 25% relay | $31,002–$31,144 |
| Browser WebRTC, all connections direct | $22,495–$22,636 |
| Browser WebRTC, three players per room | $33,375–$33,516 |
| Separate browser hibernation experiment, 3% billed time, 10% relay | $5,827–$5,969 |
| Steam target, all eligible sessions | $697–$838 |
| Steam target, 5% of sessions | $8–$15 |

The Steam target assumes Steam takes over all rooms, matchmaking and relay traffic. This build still uses Cloudflare for multiplayer. At 5,000 average players the same Steam target with sampling costs about $5–$6. Budget separately for browser players, the website, errors, manual reports, other account usage, Valve costs and taxes.

The model assumes four players per room, a 30-minute session, 10% relayed traffic and two routine events per sampled player every three minutes, including session events. The two ends of each range vary the number of uploads from one to two per cycle. The Steam target at 5% gives 30.24 million database row writes, assuming the account has its full 50 million included writes available. Event counts, additional reports and shared usage can change the bill. Use `--desktopSample 1` to model full collection. Measure the real traffic before budgeting.

Desktop clients choose a fresh 5% sample of eligible sessions at launch. The selected sessions include all routine events. Session starts record `runtime` and `samplePercent`. Counts for unique and returning players describe only the sample. Errors remain separate from the sampling decision. Do not multiply error counts by 20. Optional analytics still honors the player’s privacy choice.

For a local controller check, run `npm run desktop:pack`, then `node scripts/check-desktop-reports.mjs` and `node scripts/check-desktop-howto.mjs --deck`. The local receiver gets all eligible sessions. The Deck check uses a simulated controller and a 1280×800 touchscreen on Windows. Check Steam Input, frame times, text size and suspend and resume on a real Steam Deck.

The default keeps rooms active. The experiment assumes 3% billed room time and budgets one fallback database write per room per cycle. The active fraction and relay traffic need live measurements. Waiting for an arena, player churn and more relay usage can all increase costs.

- [Cloudflare bills room duration](https://developers.cloudflare.com/durable-objects/platform/pricing/) while a room is busy or cannot hibernate. Five-second timestamped keepalives still maintain the game clock. [Idle time can be unbilled](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/) even when a room remains in memory. The 5,000 continuously billed rooms in the default configuration cost $20,738 per month in duration alone. At 3% billed time the model gives $625.
- The Worker retains the latest 20,000 analytics events. A local Worker measured 5 reads and 1 write for a normal event in a full, warmed history, down from 40,004 reads and 3 writes. A returning session start used 6 reads and 2 writes. Cold initialization recounts the history once. The first upgrade builds an index on session starts. The 45-second directory renewal for 5,000 full rooms uses 10,000 row writes per cycle, down from 15,000.
- [Worker requests and CPU](https://developers.cloudflare.com/workers/platform/pricing/) and [log volume](https://developers.cloudflare.com/observability/pricing/) are separate. Automatic invocation logging is off. Custom logs, exceptions and game reports stay enabled. The calculator includes allowances for typical use and excludes taxes, exceptional spikes and unrelated workloads sharing those allowances.
- [TURN relay egress](https://developers.cloudflare.com/realtime/sfu/platform/pricing/) is the largest charge in the hibernation estimate. A host sends 224-byte base snapshots at 40 Hz per guest. Each guest sends inputs at 60 Hz. A compatible channel carries 32 bytes instead of a sample 131-byte JSON input. The model holds packet counts and extra traffic fixed at an allowance equal to 40% of the original payload. At 10% relay, the estimate is about $3,373 per month for TURN alone. `--compactShare 0` models an older client population.

### Local results and limits

The separate `codex/netbill` experiment uses [WebSocket attachments](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) to restore rooms. Seven Worker recovery tests passed. Reconnect latency varied too much to enable it. The main build retains its original room connection mode. The cheaper directory update only changes expiry on a full, unchanged room. Seat changes use the original write path.

Two final WebRTC service runs each held 1,000 loopback WebSockets in 250 rooms for ten seconds after the ramp and completed 100 planned reconnects without failures. The test used the local load runner with an 80 starts/s ceiling and sent `clientPlayReady` after seating. The 95th percentile was 1,010 and 1,901 ms for joins, and 240 and 381 ms for reconnects. The interleaved original build measured 604 ms and 1,051 ms. Other original-build reconnect results were as low as 49 ms in the same ready-up test. Background load and timing varied. These runs do not establish performance parity.

The isolated regional browser test passed all 17 checks. All three guests sent 32-byte inputs and saw the host acknowledge their sequences. The two guests left after host migration did the same. A separate fifth player stayed in another game. The PC logged a physics substep warning with five browsers running. Repeat on separate PCs. Use a dedicated test Worker and pass the loopback override to the test URL when another dev stack is running.

The single-runtime 20,000-client diagnostic failed. It returned only 380 distinct seat keys in its final inventory. It kept simulated clients in memory inside the same local Worker runtime, so missing client state cannot be separated from disconnected sockets. A second test across five local runtimes recorded no startup errors through 12,000 attempts, then lost a loopback control connection before its final inventory. Neither proves 20,000 live players. The offline model only verifies assignment and recycling.

### Staging checks before relying on these savings

Compare actual billed GB-seconds with room-hours multiplied by 3,600 and 0.128. Replace `--active` with that ratio. Measure TURN egress, direct connection share, packet sizes, retransmits, reconnects, activity per session, log volume and SQL counters separately. Compare join and reconnect percentiles, heartbeat gaps and input acknowledgments against the previous build on the same hardware and networks. Keep an older client in the mixed-version test. Force relay and verify two-way input, host departure and rejoin.

[Cloudflare's per-object limit](https://developers.cloudflare.com/durable-objects/platform/limits/) is a soft 1,000 requests per second. Count reservations, seat changes, retries and polls together. Watch each regional directory and the shared analytics object during concentrated joins and synchronized exits. Test the Worker update in staging with active matches. Deployment, process crashes and network failure can still interrupt rooms.
