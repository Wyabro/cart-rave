# Cart Clash multiplayer capacity

The target is 10,000 people across many games. Four people fill a room. That means at least 2,500 simultaneous hosts and up to 10,000 rooms if everyone opens a separate lobby. One player's PC runs each simulation. Gameplay stays on WebRTC. The Worker handles reservations, room lifecycle, signaling and relay credentials.

## Before a rollout

1. Publish the Worker and its `v5` SQLite migration for `MatchDirectory` together in an approved staging environment. Check both reservation routes before distributing the new client. Keep the binding and migration history intact on rollback. A legacy Worker cannot serve fresh searches from this client.
2. Configure `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` as Worker secrets from the same [Cloudflare Realtime TURN key](https://developers.cloudflare.com/realtime/turn/generate-credentials/). Never ship either with the desktop client. Missing secrets leave direct connections available and can prevent some players from connecting. Mints return temporary ICE server lists. A room shares a two-hour lease and clients request renewal one minute before expiration.
3. On two different networks, run full four-player games with normal routing, then force relay on every client with `?relayOnly=1` or desktop `--relayOnly=1`. Confirm relay candidate selection in WebRTC statistics, movement, collisions, host loss, rejoin and rematch. Stay connected through at least one two-hour credential rollover. Check packet loss and jitter, low upload speeds, a weak host and blocked UDP.
4. With approval and spending limits, ramp distributed clients to 1k, 5k and 10k, including one busy region, private rooms, abandoned tickets, old clients and simultaneous retries. Hold through several rounds and a credential renewal. Check seat loss, duplicates, join time percentiles, 429/503 responses, lobby count lag, disconnects, relay use, Worker errors, CPU and per-object load. Repeat above target only with headroom. Stop on seat corruption or sustained overload. Use an isolated service and synthetic identities so real matches are unaffected.
5. Once Steamworks is available, connect the provider interface in `electron/steamAdapter.cjs` to the SDK, run callbacks and verify two-account cold and warm invites, overlay, cancel, version mismatch and reconnect in an installed Steam build. The [Steam invite](https://partner.steamgames.com/doc/api/ISteamFriends#InviteUserToGame) carries only a validated Friends code. The current build hides unavailable Steam controls. It does not use Steam networking, authenticate Steam identities or provide ranked anti-cheat.

## How a player gets a seat

- Fresh Quickplay calls `POST /api/match/quickplay` after the arena is ready. Six directories use the edge continent, defaulting to NA if absent. This groups searches geographically without measuring ping. There is no cross-region backfill. Existing direct room links still work. The public count is a cached estimate for regional Quickplay and excludes legacy rooms and Friends.
- A directory suggests the fullest available room. The room makes the final decision and grants a 30-second single-use ticket. Failed claims cannot displace a seated player. A disconnected regional player gets 12 seconds of protected capacity for a verified reconnect. Voluntary leave releases the seat. Reports renew every 45 seconds with keepalives and stale listings expire after 120 seconds.
- `POST /api/match/friends` reserves a word and four digits exclusively for the creator before opening the room. Existing short codes still work. A code is shareable and grants access to a lobby. It is not proof of identity. Only the first WebSocket handshake carries the ticket. Never log the query string or relay credentials in diagnostics.
- A room keeps its live match in memory. A Worker restart can interrupt that room. Keep the existing non-hibernating state contract until the whole lifecycle can be restored. The reservation records alone cannot restore a match.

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

The optional `regionalQuickplay` browser test needs an otherwise empty local service. It opens five game clients, checks regional placement, verifies fresh WebRTC snapshots on all three guests, closes the host, then checks the remaining players and the isolated fifth player. Run it after the battery so another client cannot occupy a seat.

## Local results on 2026-12-27

The SQLite model filled and recycled rooms at all four sizes, in one region and six. The first Wrangler run seated 1,000 players in 250 rooms and completed 100 reconnects. At 5,000 it seated everyone in 1,250 rooms and completed 500 reconnects, but 189 sockets exceeded the ten-second shutdown deadline. That run failed. The runner now closes at most 48 at once instead of 256.

The next test used direct Miniflare 5.20260811.0-alpha on Windows with Node 26.15.0. It reached 10,000 simultaneous Quickplay sockets in 2,500 full rooms in 280 seconds, about 36 joins per second. All seats survived the 15-second hold. All 1,000 planned reconnects succeeded. The runner received 449,645 keepalive replies and recorded zero failures including shutdown. The 95th percentile was 817 ms for reservations, 1,505 ms for joining and 795 ms for reconnects. The slowest reservation took 9.21 seconds. The game now shares the runner’s ten-second reservation deadline across all retries.

The pinned launcher also passed a 16-client Friends run and a 64-client Quickplay run with 25% reconnects. These are short lobby tests on one PC. At 20,000 only the offline allocation model ran. Operating system port limits and the load generator constrain the local socket test.

All eight browser battery scenarios passed, including host departure, reload, freeze recovery, Friends ready-up and rematch. The separate five-client regional test passed 12 checks. Four players shared a game and all three guests received advancing host snapshots. A fifth hosted a different room. When the first host closed, the surviving host sent fresh snapshots to both remaining guests. The fifth player stayed in their own game. The packaged Windows client passed both outdated-client checks. Simulated desktop invites opened four different local rooms, deferred while playing and rejected a Quickplay code. No native Steam session or live relay was involved.

## Capacity and operating cost

[Cloudflare's per-object limit](https://developers.cloudflare.com/durable-objects/platform/limits/) is a soft 1,000 requests per second. Count reservations, seat changes, retries and polls together. A concentrated launch burst can saturate one directory even when steady-state occupancy is fine. Monitor each region. If measured traffic approaches that limit, split that region into persistent pools with independent vacancy lists before expanding.

At 2,500 continuously active rooms, [Durable Object duration](https://developers.cloudflare.com/durable-objects/platform/pricing/) at 0.128 GB per object and $12.50 per million GB-seconds works out to about $14.40 per hour before allowances. Partly filled rooms cost more per player. Budget separately for requests, storage, logs, analytics, Workers and TURN. Review the current 100% invocation log sampling before a large test. Watch the shared analytics sink separately. Its 30-second flush timer could generate about 333 requests per second if 10,000 clients all have queued events. Full batches and synchronized exits can cause bursts. Lobby loads omit these beacons.

A 224-byte snapshot at 40 Hz to three guests is 26,880 bytes/s of host upload. Across 2,500 full games this is 67.2 MB/s, distributed over the hosts. At 10% relayed snapshot traffic, that is about 24.2 GB/h or $1.21/h at [$0.05 per GB of billable TURN egress](https://developers.cloudflare.com/realtime/sfu/platform/pricing/). Inputs, events and protocol overhead add traffic. Actual relay share and monthly billing depend on the networks and account.
