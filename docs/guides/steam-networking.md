# Player-hosted Steam multiplayer

The default build uses WebRTC and Cloudflare. A desktop build with an initialized Steam networking provider uses the player-hosted path for Friends and Quickplay. Solo stays local. The test provider runs only in the test launcher. No URL, lobby metadata or renderer call can install it.

## Local checks

1. Run `npm run build`.
2. Run `npm run net:steam` for four separate Electron game windows. Add `-- --rematch` to play through the 150-second timer and check the podium and the next match.
3. Run `npm exec -- vitest run tests/steamNetwork.test.js tests/netcode/steamRoom.test.js tests/netcode/steamPeers.test.js` for Friends codes, host authority, failed joins, seat limits, readiness, migration and packet handling.
4. Run `node scripts/check-steam-capacity.mjs` to create 20,000 simulated members in 5,000 local lobbies. It checks input and snapshot routing, room isolation, replacement of every host, rejection of stale messages and cleanup. It runs two packet exchanges in one process.

The Electron test uses the built game, real preload, IPC handlers, four profiles and separate simulations. It blocks external requests and WebRTC and WebSocket creation. It handles diagnostic captures locally. It supplies frame callbacks for hidden windows using the real clock. It does not measure Internet latency, Steam relay capacity, native authentication, Steam Deck performance or 20,000 concurrent players.

## Connect Steamworks

Keep SDK calls and callbacks in the main process. Use [Steam matchmaking](https://partner.steamgames.com/doc/api/ISteamMatchmaking) for lobby discovery and invitations and [Steam Networking Sockets](https://partner.steamgames.com/doc/api/ISteamNetworkingSockets) for peer data. See [Steam Datagram Relay](https://partner.steamgames.com/doc/features/multiplayer/steamdatagramrelay) for relay setup.

1. Supply a native provider to `createSteamAdapter` in `electron/main.cjs`. Initialize it once and pump callbacks until shutdown. The provider's `network.localId` must match the authenticated Steam ID. Keep all IDs as decimal strings. The build reads its bundle and protocol from the packager's `BUILD_INFO.json`.
2. Implement `network.find(filters)`, `join(lobbyId, notify)` and `create(filters, notify)`. Follow the contract in [steamNetwork.cjs](../../electron/steamNetwork.cjs). Match build, protocol, room type and four seats. Use nearby Quickplay results first. Return null if a seat disappears before joining. An exact Friends code must resolve to one joinable lobby. A private lobby requires a native invite or another approved way to resolve the code. Do not assume private lobbies appear in public searches.
3. Give each joined session a lobby ID, room code, type (`kind`), build, protocol, ordered Steam IDs (`members`) and a shared positive 32-bit membership revision (`epoch`). Publish an authoritative order and revision through the lobby owner. Validate the list against current Steam membership. Increment on every change, including a rejoin. Preserve it when the lobby owner changes. The oldest connected member hosts the game. Callback order on each PC cannot establish this order.
4. Connect authenticated peers with `CreateListenSocketP2P` and `ConnectP2P`. Accept only current lobby members. Keep the peer ID from the authenticated connection. Send `session.send({to, bytes, reliable})` as one message. Return true only if accepted for delivery. Keep reliable control and events ordered. Send inputs and snapshots with low latency and no retransmission. Bound send queues. On actual link loss, notify membership changes or closure. Release every received native message and close connections on `session.leave()`.
5. Notify the service with `{type:"packet", lobbyId, from, bytes}`, `{type:"members", lobbyId, epoch, members}` or `{type:"closed", lobbyId}`. The [wire codec](../../electron/steamWire.cjs) owns the 16-byte little-endian header. Its fields are format and lane (one byte each), protocol (two), membership revision (four) and lobby ID (eight). The 32-byte guest input uses 48 bytes before Steam transport overhead. No sender field is accepted from the message.
6. Test two Steam accounts, then four PCs. Cover launch invites, full rooms, conflicting builds, lost packets, host exit, handoff during countdown, Deck suspend and resume, rejoin, scores and rematch. Compare input acknowledgment and frame times against WebRTC. Block Cloudflare multiplayer endpoints and verify there is no fallback. Check direct and relayed paths with native connection statistics before setting any cost or capacity target.

## Authority and limitations

[SteamRoom](../../src/netcode/steamRoom.ts) routes reliable game commands to the host. Only the host can send spawn, round and winner updates. It uses the existing readiness, host selection and round validation rules. The client still starts through `MSG.gameStart`. [Steam peers](../../src/netcode/steamPeers.js) use the existing binary snapshot and input formats. The host owns Rapier and scoring. A player-hosted match cannot protect against the host modifying their game.

A failed Steam search returns an error. It does not create a paid Cloudflare room. The current implementation supports host departure and explicit rejoin. Hidden-host handoff while the old host stays connected, automatic Steam reconnection, native connection statistics and a live lobby metadata publisher remain open. Optional first-party analytics and crash reporting use their own service.
