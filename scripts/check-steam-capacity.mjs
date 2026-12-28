// One process, simulated lobby service, three exchanges. No SDK or real-time load.
import assert from "node:assert/strict";
import { createSteamNetwork } from "../electron/steamNetwork.cjs";
import { createSteamHub } from "../tests/helpers/steamLobby.mjs";
import { encodeInputFrame } from "../src/netcode/inputFrame.js";
import { encodeHostStateSnapshot } from "../src/netcode/binary.js";
import { MSG, PROTOCOL_VERSION as protocol } from "../shared/protocol.js";

const hub = createSteamHub();
const groups = [];
const players = 20000;
const ids = new Set();
const input = new Uint8Array(encodeInputFrame({
  type: MSG.clientInput, seq: 1, tClient: 50,
  input: {throttle: 1, steer: 0, nitro: false, hop: false},
}));
const state = new Uint8Array(encodeHostStateSnapshot({carts: Array.from({length:4}, () => ({}))}));

async function client(i) {
  const id = String(76561198000000000n + BigInt(i));
  const peer = { id, inbox: [] };
  const network = createSteamNetwork({
    provider: hub.provider(id), build: "offline", protocol,
    emit: event => {
      if (event.type === "members") peer.view = event;
      else if (event.type === "recovering") peer.previous = peer.view;
      else if (event.type === "rejoined") {
        peer.view = event;
        peer.wake.resolve();
      } else if (event.type === "closed") peer.wake.reject(Error("Unexpected lobby closure"));
      else peer.inbox.push(event);
    },
  });
  peer.network = network;
  const { room } = await network.reserve("quickplay");
  peer.view = await network.open(room);
  return peer;
}

async function exchange(group) {
  const [host,...guests] = group;
  const {lobbyId, epoch} = host.view;
  const order = group.map(p => p.id);
  for (const p of group) {
    assert.deepEqual(p.view.members, order);
    assert.equal(p.view.lobbyId, lobbyId);
    assert.equal(p.view.epoch, epoch);
  }
  for (const p of guests) {
    assert.equal(p.network.send(host.id, "input", input, epoch, lobbyId), true);
    assert.equal(host.network.send(p.id, "state", state, epoch, lobbyId), true);
  }
  await Promise.resolve();
  assert.deepEqual(host.inbox.map(p => p.from), order.slice(1));
  for (const p of group) {
    if (p !== host) assert.deepEqual(p.inbox.map(msg => msg.from), [host.id]);
    for (const msg of p.inbox) {
      assert.equal(msg.lobbyId, lobbyId);
      assert.equal(msg.epoch, epoch);
      assert.deepEqual(msg.payload, p === host ? input : state);
    }
    p.inbox.length = 0;
  }
}

for (let i=0; i<players; i+=4) {
  const group = [];
  for (let j=0; j<4; j++) group.push(await client(i + j));
  ids.add(group[0].view.lobbyId);
  groups.push(group);
}
assert.equal(ids.size, players / 4);
assert.equal(hub.size(), ids.size);
for (const group of groups) await exchange(group);
for (const [index, group] of groups.entries()) {
  const [host, next, guest] = group;
  const { epoch, lobbyId } = host.view;
  const stranger = groups[(index + 1) % groups.length][1];
  assert.equal(host.network.send(stranger.id, "state", state, epoch, lobbyId), false);
  host.wake = Promise.withResolvers();
  host.network.suspend();
  assert.equal(host.network.send(next.id, "state", state, epoch, lobbyId), false);
  assert.equal(guest.network.send(next.id, "input", input, epoch, lobbyId), false);
  await exchange(group.slice(1));
}
// Resume all hosts in one turn. A returning player cannot reclaim authority.
await Promise.all(groups.map(([host]) => {
  host.network.resume();
  return host.wake.promise;
}));
for (const [oldHost, ...remaining] of groups) {
  const { epoch, lobbyId } = oldHost.previous;
  assert.equal(oldHost.view.lobbyId, lobbyId);
  assert.ok(oldHost.view.epoch > epoch);
  assert.equal(oldHost.network.send(remaining[0].id, "input", input, epoch, lobbyId), false);
  await exchange([...remaining, oldHost]);
}
for (const group of groups) for (const peer of group) peer.network.leave();
assert.equal(hub.size(), 0);
console.log({ players, rooms: ids.size, hostsReplaced: groups.length, returnedAsGuests: groups.length, packets: hub.traffic, openAfterLeave: hub.size() });
console.log("Offline routing only. No simultaneous network clients, Steam authentication or physical game simulations.");
