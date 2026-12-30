import { describe, it, afterEach, expect, vi } from "vitest";
import { SteamRoom } from "../../src/netcode/steamRoom.ts";
import { createSteamHub } from "../helpers/steamLobby.mjs";
import { createSteamNetwork } from "../../electron/steamNetwork.cjs";
import { MSG, PROTOCOL_VERSION as protocol } from "../../shared/protocol.js";
import { PLAY_READY_TIMEOUT_MS, ROUND_DURATION_MS } from "../../shared/roundConstants.js";

const ids = Array.from({length: 5}, (_, i) => "7656119800000000" + (i + 1));
const rooms = [];
let hub;
const flush = async () => { for (let i = 0; i < 24; i++) await Promise.resolve(); };

function member(index) {
  const listeners = new Set();
  const emit = event => listeners.forEach(fn => fn(event));
  const service = createSteamNetwork({provider: hub.provider(ids[index]), build: "test", protocol, emit});
  const network = {
    ...service, send: vi.fn(service.send), leave: async () => service.leave(),
    onEvent(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return { network, emit };
}

async function join(index, code = null, kind = "friends") {
  const {network, emit} = member(index);
  const room = code || (await network.reserve(kind)).room;
  const socket = new SteamRoom(network, room);
  rooms.push(socket);
  const messages = [];
  const send = (type, args = {}) => socket.send(JSON.stringify({type, ...args}));
  socket.addEventListener("message", e => messages.push(JSON.parse(e.data)));
  socket.addEventListener("open", () => {
    send(MSG.join, {name:"Player" + index, clientId:"secret-id", sessionToken:"secret-token"});
    send(MSG.colorPick, {color:"green", basketId:"groceries", lookHex: 123});
  });
  await flush();
  return { network, socket, room, emit, messages, send,
    last: type => messages.filter(m => m.type === type).at(-1) };
}
afterEach(() => {
  rooms.splice(0).forEach(room => room.close());
  expect(hub.size()).toBe(0);
  vi.useRealTimers();
});
describe("Steam room through the main-process network service", () => {
  it("uses exact Friends codes, guards the host and starts once everyone is ready", async () => {
    hub = createSteamHub();
    const a = await join(0);
    const b = await join(1, a.room);
    expect(b.last(MSG.hello)).toMatchObject({hostId:ids[0],youConnId:ids[1],roomId:a.room});
    for (const [,lane,bytes] of b.network.send.mock.calls) {
      expect(lane).toBe("control");
      expect(new TextDecoder().decode(bytes)).not.toContain("secret");
    }
    const previous = a.last(MSG.round);
    b.send(MSG.hostRound,{levelId:"rooftop", round:{phase:"lobby"}});
    b.send(MSG.gameStart,{startsAtMs:0});
    b.send(MSG.playAgain);
    b.send(MSG.hostSpawn,{carts:[]});
    a.send(MSG.readyToggle);
    await flush();
    expect(a.last(MSG.gameStart)).toBeUndefined();
    expect(a.last(MSG.hostSpawn)).toBeUndefined();
    expect(a.last(MSG.round)).toBe(previous);
    a.send(MSG.hostRound,{levelId:"zanzibar",rulesetId:"blueLightSpecial",round:{phase:"lobby"}});
    b.send(MSG.readyToggle, {ready:true});
    await flush();
    expect(b.last(MSG.round)).toMatchObject({levelId:"zanzibar",rulesetId:"blueLightSpecial"});
    expect(a.last(MSG.gameStart)).toEqual(b.last(MSG.gameStart));
    expect(b.last(MSG.gameStart).zoneSeed).toBeGreaterThan(0);
    b.send(MSG.readyToggle, {ready:true});
    await flush();
    expect(b.messages.filter(m=>m.type===MSG.gameStart)).toHaveLength(1);
    b.send(MSG.readyToggle,{ready:false});
    await flush();
    expect(a.last(MSG.countdownCancel)).toBeDefined();
  });

  it("separates the fifth player, preserves seats and rejects stale and spoofed control packets", async () => {
    hub = createSteamHub();
    const players = [];
    for (let i=0;i<5;i++) players.push(await join(i,null,"quickplay"));
    const [a,b,c,d,e] = players;
    expect(new Set([a.room,b.room,c.room,d.room]).size).toBe(1);
    expect(e.room).not.toBe(a.room);
    expect(d.last(MSG.slots).slots.map(s => s.connId)).toEqual(ids.slice(0,4));
    const [,,payload,epoch,lobbyId] = d.network.send.mock.calls.at(-1);
    const attack = new TextEncoder().encode(JSON.stringify({type:MSG.gameStart,v:protocol}));
    for (const [from,gen] of [[ids[2],epoch],[ids[0],epoch-1]]) {
      d.emit({type:"packet",from,epoch:gen,lobbyId,lane:"control",payload:attack});
    }
    d.emit({type:"packet",from:ids[0],epoch,lobbyId,lane:"control",payload});
    await flush();
    expect(d.last(MSG.gameStart)).toBeUndefined();
    a.socket.close();
    await flush();
    expect(c.last(MSG.hostMigrated).hostId).toBe(ids[1]);
    expect(d.last(MSG.slots).slots.map(s => s.connId)).toEqual([null,...ids.slice(1,4)]);
    const again = await join(0, b.room);
    expect(again.last(MSG.hello).hostId).toBe(ids[1]);
    expect(again.last(MSG.hello).slots[0].connId).toBe(ids[0]);
  });

  it("checks transitions and winner, waits for warmup and rematches through game_start", async () => {
    hub = createSteamHub();
    vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
    const a = await join(0,null,"quickplay");
    const b = await join(1,a.room);
    a.send(MSG.clientPlayReady);
    await flush();
    expect(a.last(MSG.gameStart)).toBeUndefined();
    b.send(MSG.clientPlayReady);
    await flush();
    expect(a.last(MSG.gameStart)).toBeDefined();
    const phase = (phase, data={}) => a.send(MSG.hostRound,{round:{phase,...data}});
    phase("running");
    await flush();
    expect(a.last(MSG.round).rejected).toBe(true);
    phase("countdown");
    await vi.advanceTimersByTimeAsync(5600);
    phase("running");
    await vi.advanceTimersByTimeAsync(ROUND_DURATION_MS);
    phase("podium",{winnerSlotIndex:1,endReason:"timer",scores:{0:2}});
    await flush();
    expect(a.last(MSG.round).rejected).toBe(true);
    phase("podium",{winnerSlotIndex:0,endReason:"timer",scores:{0:2}});
    await flush();
    expect(b.last(MSG.round).round.winnerSlotIndex).toBe(0);
    a.send(MSG.playAgain);
    await flush();
    expect(b.last(MSG.round).round.phase).toBe("lobby");
    expect(b.last(MSG.slots).slots[1].isPlayReady).toBe(false);
    await vi.advanceTimersByTimeAsync(2000 + PLAY_READY_TIMEOUT_MS);
    expect(b.messages.filter(m=>m.type===MSG.gameStart)).toHaveLength(2);
  });

  it("hands off on sleep, discards old queued messages and restores current scores on wake", async () => {
    hub = createSteamHub();
    vi.useFakeTimers();
    const a = await join(0);
    const b = await join(1,a.room);
    const c = await join(2,a.room);
    for (const player of [a,b,c]) player.send(MSG.readyToggle,{ready:true});
    await flush();
    a.send(MSG.hostRound,{round:{phase:"countdown"}});
    await vi.advanceTimersByTimeAsync(5600);
    a.send(MSG.hostRound,{round:{phase:"running",scores:{0:1}}});
    await flush();
    const old = a.last(MSG.round);
    a.send(MSG.hostSpawn,{carts:[]});
    a.network.suspend();
    a.send(MSG.hostRound,{round:{phase:"running",scores:{0:50}}});
    await flush();
    expect(a.last(MSG.hostSpawn)).toBeUndefined();
    expect(a.last(MSG.round)).toBe(old);
    expect(b.last(MSG.hostMigrated).hostId).toBe(ids[1]);
    expect(c.last(MSG.slots).slots[0].kind).toBe("npc");
    b.send(MSG.hostRound,{round:{phase:"running",scores:{0:4,1:3}}}); // NPC earned three more.
    await flush();
    expect(c.last(MSG.round).round.scores[1]).toBe(3);
    a.network.resume();
    await vi.advanceTimersByTimeAsync(1);
    expect(a.messages.filter(m=>m.type===MSG.hello)).toHaveLength(2);
    expect(a.last(MSG.hello)).toMatchObject({ hostId:ids[1], round:{phase:"running",scores:{0:1,1:3}} });
    expect(a.last(MSG.slots).slots[0].connId).toBe(ids[0]);
    a.send(MSG.hostRound,{round:{phase:"podium",winnerSlotIndex:0}});
    await flush();
    expect(c.last(MSG.round).round.phase).toBe("running");
  });

  it("continues a countdown under the next host and returns through gameStart", async () => {
    hub = createSteamHub();
    vi.useFakeTimers();
    const a = await join(0);
    const b = await join(1,a.room);
    const c = await join(2,a.room);
    for (const player of [a,b,c]) player.send(MSG.readyToggle,{ready:true});
    await flush();
    const start = b.last(MSG.gameStart);
    a.send(MSG.hostRound,{round:{phase:"countdown"}});
    await flush();
    a.network.suspend();
    await vi.advanceTimersByTimeAsync(500);
    expect(c.last(MSG.hostMigrated).hostId).toBe(ids[1]);
    a.network.resume();
    await vi.advanceTimersByTimeAsync(1);
    expect(a.last(MSG.hello)).toMatchObject({hostId:ids[1],round:{phase:"countdown"}});
    expect(a.messages.filter(m=>m.type===MSG.gameStart)).toHaveLength(2);
    expect(a.last(MSG.gameStart).zoneSeed).toBe(start.zoneSeed);
    expect(b.messages.filter(m=>m.type===MSG.gameStart)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5400);
    b.send(MSG.hostRound,{round:{phase:"running"}});
    await flush();
    expect(a.last(MSG.round).round.phase).toBe("running");
  });

  it("stops if the lobby returns but the host never sends a new hello", async () => {
    hub = createSteamHub();
    vi.useFakeTimers();
    const a = await join(0);
    const b = await join(1,a.room);
    a.network.suspend();
    await flush();
    b.network.send.mockImplementation(() => true);
    a.network.resume();
    await vi.advanceTimersByTimeAsync(12001);
    expect(a.last(MSG.joinRejected)).toBeDefined();
    expect(a.socket.readyState).toBe(3);
    expect(b.socket.readyState).toBe(1);
  });

  it("restores separate seats when two players wake out of order", async () => {
    hub = createSteamHub();
    vi.useFakeTimers();
    const a = await join(0,null,"quickplay");
    const b = await join(1,a.room);
    const c = await join(2,a.room);
    const d = await join(3,a.room);
    b.network.suspend();
    c.network.suspend();
    await flush();
    c.network.resume();
    await vi.advanceTimersByTimeAsync(1);
    expect(c.last(MSG.hello).slots[2].connId).toBe(ids[2]);
    b.network.resume();
    await vi.advanceTimersByTimeAsync(1);
    expect(d.last(MSG.slots).slots.map(s=>s.connId)).toEqual(ids.slice(0,4));
  });

  it("leaves a full lobby intact and stops when no seat opens", async () => {
    hub = createSteamHub();
    vi.useFakeTimers();
    const a = await join(0,null,"quickplay");
    const b = await join(1,a.room);
    await join(2,a.room);
    await join(3,a.room);
    a.network.suspend();
    await flush();
    const e = await join(4,b.room);
    a.network.resume();
    for (let i=0;i<7;i++) {
      for (const guest of rooms.slice(2)) guest.send(JSON.stringify({type:MSG.keepalive}));
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(a.last(MSG.joinRejected)).toBeDefined();
    expect(a.socket.readyState).toBe(3);
    expect(e.last(MSG.slots).slots.map(s=>s.connId)).toEqual([ids[4],...ids.slice(1,4)]);
    expect(hub.size()).toBe(1);
  });

  it("never promotes a returning player before the new host sends a fresh hello", async () => {
    hub = createSteamHub();
    vi.useFakeTimers();
    const a = await join(0);
    const b = await join(1,a.room);
    a.network.suspend();
    await flush();
    b.network.send.mockImplementation(() => true);
    a.network.resume();
    await vi.advanceTimersByTimeAsync(1);
    expect(a.messages.filter(m=>m.type===MSG.hello)).toHaveLength(1);
    b.socket.close();
    await flush();
    expect(a.last(MSG.joinRejected)).toBeDefined();
    expect(a.socket.readyState).toBe(3);
  });

  it("fails unavailable invites without opening any browser connection", async () => {
    hub = createSteamHub();
    const guest = await join(1,"KALE5555");
    expect(guest.last(MSG.joinRejected)).toBeDefined();
    expect(guest.socket.readyState).toBe(3);
    expect(guest.network.send).not.toHaveBeenCalled();
  });

  it("runs rematch when host sends hostRound(lobby) immediately before playAgain (N1)", async () => {
    hub = createSteamHub();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const a = await join(0);
    const b = await join(1, a.room);
    a.send(MSG.readyToggle, { ready: true });
    b.send(MSG.readyToggle, { ready: true });
    await flush();
    expect(b.messages.filter(m => m.type === MSG.gameStart)).toHaveLength(1);
    a.send(MSG.hostRound, { round: { phase: "countdown" } });
    await vi.advanceTimersByTimeAsync(5600);
    a.send(MSG.hostRound, { round: { phase: "running" } });
    await vi.advanceTimersByTimeAsync(ROUND_DURATION_MS);
    a.send(MSG.hostRound, { round: { phase: "podium", winnerSlotIndex: 0, endReason: "timer", scores: { 0: 3 } } });
    await flush();
    // Matches roundLifecycle.js:1408-1409 (sendHostRound(lobby) then sendPlayAgain).
    a.send(MSG.hostRound, { round: { phase: "lobby" } });
    a.send(MSG.playAgain);
    await flush();
    expect(b.last(MSG.slots).slots.every(s => s.kind !== "human" || (s.isReady && !s.isPlayReady))).toBe(true);
    await vi.advanceTimersByTimeAsync(2000 + PLAY_READY_TIMEOUT_MS);
    expect(b.messages.filter(m => m.type === MSG.gameStart)).toHaveLength(2);
  });

  it("keeps the host room alive when a reliable send to one dropped guest fails (N2)", async () => {
    hub = createSteamHub();
    const a = await join(0);
    const b = await join(1, a.room);
    const c = await join(2, a.room);
    const realSend = a.network.send.getMockImplementation();
    a.network.send.mockImplementation((to, ...rest) => (to === ids[1] ? false : realSend(to, ...rest)));
    a.send(MSG.hostRound, { levelId: "zanzibar", round: { phase: "lobby" } });
    await flush();
    expect(a.socket.readyState).toBe(1);
    expect(a.last(MSG.joinRejected)).toBeUndefined();
    expect(c.last(MSG.round)?.levelId).toBe("zanzibar");
  });

  it("delivers gameStart to surviving peers when a newly promoted host arms countdown before their sync join (N3)", async () => {
    hub = createSteamHub();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const a = await join(0, null, "quickplay");
    const b = await join(1, a.room);
    const c = await join(2, a.room);
    // b and c finished warmup while a had not, so countdown had not started yet.
    b.send(MSG.clientPlayReady);
    c.send(MSG.clientPlayReady);
    await flush();
    expect(b.last(MSG.gameStart)).toBeUndefined();
    expect(c.last(MSG.gameStart)).toBeUndefined();
    // a leaves -> b is promoted to host, all remaining seats are play-ready so b starts immediately.
    a.socket.close();
    await flush();
    expect(b.last(MSG.gameStart)).toBeDefined();
    expect(c.last(MSG.gameStart)).toBeDefined();
    expect(c.last(MSG.gameStart).startsAtMs).toBe(b.last(MSG.gameStart).startsAtMs);
  });
});
