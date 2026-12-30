import { afterEach, describe, expect, it, vi } from "vitest";
import { createSteamNetwork } from "../electron/steamNetwork.cjs";
import { createSteamAdapter } from "../electron/steamAdapter.cjs";
import { PROTOCOL_VERSION as protocol } from "../shared/protocol.js";
import { quickplayRegion, normalizeRoomCode } from "../shared/roomCodes.js";

import { pack, unpack } from "../electron/steamWire.cjs";

const build = "bundle-a";
const [me, peer, guest, extra, fifth] = Array.from({ length: 5 }, (_, i) => "7656119800000000" + (i + 1));
const lobbyId = "109775241000000000";
const otherLobby = "109775241000000001";
const friends = { kind: "friends", build, protocol, room: "KALE2345", lobbyId };
const quick = { ...friends, kind: "quickplay", room: "quickplayNAabc12" };
const input = new Uint8Array(32);
const packet = { type: "packet", from: peer, lane: "input", epoch: 1, lobbyId, payload: input };

it.each([[null, null], ["", ""], [me, peer], [me, me]])(
  "requires matching nonempty Steam identities (%j, %j) for native networking", (steamId, localId) => {
    const network = { localId };
    const adapter = createSteamAdapter({
      provider: { network, init: () => ({ available: true, initialized: true, steamId }) },
    });
    adapter.init();
    expect(adapter.networkProvider()).toBe(steamId === me && localId === me ? network : null);
  },
);

function incoming(event) {
  const { type, from, lane, epoch, lobbyId, payload } = event;
  return { type, from, lobbyId, bytes: pack(lobbyId, protocol, epoch, lane, payload) };
}

function session(fields = {}) {
  return { ...friends, epoch: 1, members: [me, peer], send: vi.fn(() => true), leave: vi.fn(), ...fields };
}

function setup() {
  const emit = vi.fn();
  const provider = {
    localId: me,
    create: vi.fn(async ({ kind }) => session(kind === "quickplay" ? quick : friends)),
    find: vi.fn(async () => [friends]),
    join: vi.fn(async () => session()),
  };
  const network = createSteamNetwork({ provider, emit, build, protocol });
  return { provider, emit, network };
}

afterEach(() => vi.useRealTimers());

describe("Steam matchmaking boundary", () => {
  it("does not enable networking without a provider and rejects lossy local IDs", () => {
    expect(createSteamNetwork()).toBeNull();
    for (const localId of [Number(me), "0", "001", "18446744073709551616", "1e19", "123/"]) {
      expect(() => createSteamNetwork({ provider: { localId }, emit: vi.fn(), build, protocol })).toThrow();
    }
  });

  it("reserves a four-seat Friends lobby and returns the current roster at open", async () => {
    const { provider, network, emit } = setup();
    const reserved = await network.reserve("friends");
    expect(reserved).toEqual({ room: normalizeRoomCode(friends.room), ticket: "" });
    expect(provider.find).not.toHaveBeenCalled();
    expect(provider.create).toHaveBeenCalledWith({ kind: "friends", build, protocol, limit: 4 }, expect.any(Function));
    const notify = provider.create.mock.calls[0][1];
    expect(network.send(peer, "input", input, 1)).toBe(false);
    notify(incoming(packet));
    notify({ type: "members", lobbyId, members: [me, peer, guest], epoch: 2 });
    expect(emit).not.toHaveBeenCalled();
    expect(await network.open(reserved.room)).toEqual({ localId: me, lobbyId, members: [me, peer, guest], epoch: 2 });
    expect(provider.join).not.toHaveBeenCalled();
    network.leave();
  });

  it("tries compatible Quickplay results in order then creates when all fills race", async () => {
    const { network, provider } = setup();
    provider.find.mockResolvedValue([
      friends, { ...quick, build: "older" }, { ...quick, protocol: protocol + 1 },
      { ...quick, room: "quickplayZZabc12" }, { ...quick, lobbyId: Number(lobbyId) },
      quick, quick, { ...quick, lobbyId: otherLobby },
    ]);
    provider.join.mockResolvedValue(null);
    const result = await network.reserve("quickplay");
    expect(quickplayRegion(result.room)).toBe("NA");
    expect(provider.find).toHaveBeenCalledWith({ kind: "quickplay", build, protocol, limit: 4 });
    expect(provider.join.mock.calls.map(args => args[0])).toEqual([lobbyId, otherLobby]);
    expect(provider.create).toHaveBeenCalledOnce();
    network.leave();
  });

  it("applies membership changes from the same native callback pump as the join", async () => {
    const { network, provider } = setup();
    provider.join.mockImplementationOnce(async (id, notify) => {
      notify({ type: "members", lobbyId: id, epoch: 3, members: [me, guest] });
      notify({ type: "members", lobbyId: id, epoch: 2, members: [me, peer] });
      return session();
    });
    expect(await network.open(friends.room)).toMatchObject({ epoch: 3, members: [me, guest] });
    network.leave();
    const lost = session();
    provider.join.mockImplementationOnce(async (id, notify) => {
      notify({ type: "closed", lobbyId: id });
      return lost;
    });
    await expect(network.open(friends.room)).rejects.toThrow();
    expect(lost.leave).toHaveBeenCalledOnce();
  });

  it("keeps a successful Quickplay join and discards events from the losing candidate", async () => {
    const { network, provider, emit } = setup();
    provider.find.mockResolvedValue([{ ...quick, lobbyId: otherLobby }, quick]);
    provider.join.mockResolvedValueOnce(null).mockResolvedValueOnce(session(quick));
    await network.reserve("quickplay");
    await network.open(quick.room);
    provider.join.mock.calls[0][1](incoming(packet));
    expect(emit).not.toHaveBeenCalled();
    provider.join.mock.calls[1][1](incoming(packet));
    expect(emit).toHaveBeenCalledOnce();
    expect(provider.create).not.toHaveBeenCalled();
    network.leave();
  });

  it("never creates or guesses a lobby for a missing, ambiguous or invalid code", async () => {
    const { network, provider } = setup();
    for (const code of ["solo11", "TESTDRIVE2", "quickplay", "quickplayNA", "KALE?party=x", "", 123]) {
      await expect(network.open(code)).rejects.toThrow();
    }
    await expect(network.reserve("test")).rejects.toThrow();
    expect(provider.find).not.toHaveBeenCalled();
    await expect(network.open("BEAN1234")).rejects.toThrow();
    provider.find.mockResolvedValue([friends, { ...friends, lobbyId: otherLobby }]);
    await expect(network.open(friends.room)).rejects.toThrow();
    expect(provider.join).not.toHaveBeenCalled();
    expect(provider.create).not.toHaveBeenCalled();
  });

  it("checks the joined session again after discovery", async () => {
    const { network, provider } = setup();
    for (const fields of [
      { members: [peer] }, { members: [me, me] }, { members: [me, peer, guest, extra, fifth] },
      { members: [me, Number(peer)] }, { epoch: 0 }, { build: "changed" },
      { room: "MILK2" }, { protocol: protocol + 1 }, { lobbyId: otherLobby },
    ]) {
      const native = session(fields);
      provider.join.mockResolvedValueOnce(native);
      await expect(network.open(friends.room)).rejects.toThrow();
      expect(native.leave).toHaveBeenCalledOnce();
    }
  });
});

describe("Steam recovery", () => {
  it("retries only the same lobby, ignores detached callbacks and rejects the old epoch", async () => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    const before = session();
    const after = session({ epoch: 5, members: [peer, me] });
    provider.join.mockResolvedValueOnce(before).mockRejectedValueOnce(Error("offline"))
      .mockResolvedValueOnce(null).mockResolvedValueOnce(after);
    await network.open(friends.room);
    const stale = provider.join.mock.calls[0][1];
    stale({ type: "disconnected", lobbyId });
    stale({ type: "closed", lobbyId });
    expect(before.leave).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledExactlyOnceWith({ type: "recovering", lobbyId, epoch: 1 });
    await vi.advanceTimersByTimeAsync(3499);
    expect(provider.join).toHaveBeenCalledTimes(3);
    expect(network.send(peer, "input", input, 1)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(provider.join.mock.calls.map(([id]) => id)).toEqual(Array(4).fill(lobbyId));
    expect(provider.find).toHaveBeenCalledOnce();
    expect(provider.create).not.toHaveBeenCalled();
    expect(emit).toHaveBeenLastCalledWith({ type: "rejoined", lobbyId, members: [peer, me], epoch: 5 });
    stale(incoming({ ...packet, epoch: 5 }));
    provider.join.mock.calls[3][1](incoming(packet));
    expect(emit).toHaveBeenCalledTimes(2);
    expect(network.send(peer, "input", input, 1)).toBe(false);
    expect(network.send(peer, "input", input, 5)).toBe(true);
    network.leave();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds repeated reconnects when Steam accepts joins but the link keeps failing", async () => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    await network.open(friends.room);
    let epoch = 1;
    provider.join.mockImplementation(async (id, notify) => {
      setTimeout(() => notify({type:"disconnected", lobbyId:id}), 250);
      return session({epoch:++epoch, members:[peer,me]});
    });
    network.suspend();
    network.resume();
    await vi.advanceTimersByTimeAsync(31000);
    expect(epoch).toBeGreaterThan(2);
    expect(emit).toHaveBeenLastCalledWith({type:"closed", lobbyId});
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retries a disconnected native callback during join, but stops on a kick", async () => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    await network.open(friends.room);
    const lost = session({epoch:3, members:[peer, me]});
    provider.join.mockImplementationOnce(async (id, notify) => {
      notify({ type:"disconnected", lobbyId:id });
      return lost;
    }).mockImplementationOnce(async (id, notify) => {
      notify({ type:"closed", lobbyId:id });
      return null;
    });
    network.suspend();
    network.resume();
    await vi.advanceTimersByTimeAsync(5000);
    expect(lost.leave).toHaveBeenCalledOnce();
    expect(provider.join).toHaveBeenCalledTimes(3);
    expect(emit.mock.calls.map(([e])=>e.type)).toEqual(["recovering","closed"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uses valid host traffic to detect a silent link without electing itself", async () => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    provider.join.mockResolvedValueOnce(session({ members: [peer, me, guest] }));
    await network.open(friends.room);
    const notify = provider.join.mock.calls[0][1];
    await vi.advanceTimersByTimeAsync(15000);
    notify(incoming(packet));
    await vi.advanceTimersByTimeAsync(15000);
    expect(emit).toHaveBeenCalledOnce();
    notify(incoming({ ...packet, from: guest }));
    notify(incoming({ ...packet, epoch: 2 }));
    await vi.advanceTimersByTimeAsync(3000);
    expect(emit).toHaveBeenLastCalledWith({ type: "recovering", lobbyId, epoch: 1 });
    network.leave();
    await vi.advanceTimersByTimeAsync(60000);
    expect(provider.join).toHaveBeenCalledOnce();
  });

  it.each([{epoch:1}, {epoch:2,build:"other"}, {epoch:2,lobbyId:otherLobby},
    {epoch:2,room:"OTHER"}, {epoch:2,members:[me,peer]}])("rejects an unsafe rejoin %j", async fields => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    await network.open(friends.room);
    const bad = session({ members: [peer,me], ...fields });
    provider.join.mockResolvedValueOnce(bad);
    network.suspend();
    network.resume();
    await vi.advanceTimersByTimeAsync(1000);
    expect(bad.leave).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenLastCalledWith({ type:"closed", lobbyId });
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["quit","timeout","suspend"])("disposes a late recovery after %s", async reason => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    await network.open(friends.room);
    const join = Promise.withResolvers();
    const late = session({ members: [peer,me], epoch: 5 });
    provider.join.mockReturnValueOnce(join.promise);
    network.suspend();
    network.suspend();
    await vi.advanceTimersByTimeAsync(600000);
    expect(provider.join).toHaveBeenCalledOnce();
    network.resume();
    network.resume();
    await vi.advanceTimersByTimeAsync(100);
    expect(provider.join).toHaveBeenCalledTimes(2);
    if (reason === "quit") network.leave();
    if (reason === "suspend") network.suspend();
    await vi.advanceTimersByTimeAsync(30000);
    join.resolve(late);
    await vi.advanceTimersByTimeAsync(1);
    expect(late.leave).toHaveBeenCalledOnce();
    expect(emit.mock.calls.map(([e])=>e.type)).toEqual(
      reason === "timeout" ? ["recovering","closed"] : ["recovering"]);
    network.leave();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Steam wire format", () => {
  it("keeps the authenticated sender out of the bytes and rejects stale or malformed frames", () => {
    const bytes = pack(lobbyId, protocol, 4, "input", input);
    expect(bytes.length).toBe(48);
    const view = Buffer.alloc(128).subarray(12, 60);
    view.set(bytes);
    const frame = unpack(view, lobbyId, protocol, 4);
    view.fill(0);
    expect(frame).toEqual({ lane: "input", payload: input });
    expect(unpack(bytes, otherLobby, protocol, 4)).toBeNull();
    expect(unpack(bytes, lobbyId, protocol + 1, 4)).toBeNull();
    expect(unpack(bytes, lobbyId, protocol, 5)).toBeNull();
    for (const invalid of [bytes.slice(1), bytes.slice(0,-1), null, Buffer.alloc(65553)]) {
      expect(unpack(invalid, lobbyId, protocol, 4)).toBeNull();
    }
    bytes[1] = 255;
    expect(unpack(bytes, lobbyId, protocol, 4)).toBeNull();
  });
});

describe("Steam packet routing and teardown", () => {
  it("separates packet reliability and validates both directions", async () => {
    const { network, provider, emit } = setup();
    const native = session();
    provider.join.mockResolvedValue(native);
    await network.open(friends.room);
    const notify = provider.join.mock.calls[0][1];
    for (const lane of ["input", "state", "event", "control"]) {
      expect(network.send(peer, lane, input, 1, lobbyId)).toBe(true);
      expect(native.send).toHaveBeenLastCalledWith({
        to: peer, bytes: pack(lobbyId, protocol, 1, lane, input), reliable: ["event", "control"].includes(lane),
      });
    }
    const view = Buffer.alloc(256, 1).subarray(64, 96);
    notify({ ...incoming({ ...packet, payload: view }), malicious: true });
    view.fill(0);
    const data = emit.mock.calls[0][0];
    expect(data).toEqual({ ...packet, payload: new Uint8Array(32).fill(1) });
    expect(data.payload.buffer.byteLength).toBe(32);
    for (const fields of [
      { from: me }, { from: guest }, { from: Number(peer) }, { lobbyId: otherLobby }, { epoch: 0 },
      { lane: "ice" }, { lane: "control", payload: new Uint8Array(65537) },
      { lane: "event", payload: new Uint8Array() }, { payload: new Uint8Array(33) },
      { payload: new DataView(input.buffer) }, { payload: "123" },
    ]) {
      const bad = { ...packet, ...fields };
      notify(incoming(bad));
      expect(network.send(bad.from, bad.lane, bad.payload, bad.epoch, bad.lobbyId)).toBe(false);
    }
    expect(emit).toHaveBeenCalledOnce();
    expect(native.send).toHaveBeenCalledTimes(4);
    native.send.mockImplementation(() => { throw new Error("disconnected"); });
    expect(network.send(peer, "control", input, 1)).toBe(false);
    // Host-side send failure to one unresponsive guest must not tear down the host session (N2).
    expect(emit.mock.calls.some(([e]) => e.type === "recovering")).toBe(false);
    network.leave();
  });

  it("recovers a guest whose reliable send to the host fails without tearing down a host on guest failure (N2)", async () => {
    vi.useFakeTimers();
    const { network, provider, emit } = setup();
    const native = session({ members: [peer, me, guest] });
    provider.join.mockResolvedValue(native);
    await network.open(friends.room);
    native.send.mockReturnValue(false);
    expect(network.send(peer, "control", input, 1, lobbyId)).toBe(false);
    expect(emit).toHaveBeenCalledWith({ type: "recovering", lobbyId, epoch: 1 });
    network.leave();
  });

  it("invalidates stale packets and closes on loss of local membership", async () => {
    const { network, provider, emit } = setup();
    const native = session({ members: [peer, me, guest] });
    provider.join.mockResolvedValue(native);
    await network.open(friends.room);
    const notify = provider.join.mock.calls[0][1];
    const migration = { type: "members", lobbyId, members: [me, guest], epoch: 2 };
    notify(migration);
    expect(emit).toHaveBeenLastCalledWith(migration);
    notify(incoming(packet));
    notify(incoming({ ...packet, epoch: 2 }));
    notify({ ...migration, members: [me, peer], epoch: 1 });
    expect(emit).toHaveBeenCalledOnce();
    expect(network.send(peer, "input", input, 2)).toBe(false);
    expect(network.send(guest, "input", input, 1)).toBe(false);
    expect(network.send(guest, "input", input, 2)).toBe(true);
    notify({ ...migration, members: [guest], epoch: 3 });
    expect(emit).toHaveBeenLastCalledWith({ type: "closed", lobbyId });
    expect(network.send(guest, "input", input, 2)).toBe(false);
    network.leave();
    expect(native.leave).toHaveBeenCalledOnce();
  });

  it("cancels a superseded join and disposes the late handle without touching the new one", async () => {
    const { network, provider, emit } = setup();
    const old = session();
    const pending = Promise.withResolvers();
    provider.join.mockReturnValueOnce(pending.promise);
    const first = network.open(friends.room);
    await Promise.resolve();
    const failed = expect(first).rejects.toThrow(/cancelled/);
    await network.open(friends.room);
    await failed;
    pending.resolve(old);
    await Promise.resolve();
    provider.join.mock.calls[0][1]({ type: "closed", lobbyId });
    expect(old.leave).toHaveBeenCalledOnce();
    expect(emit).not.toHaveBeenCalled();
    expect(network.send(peer, "input", input, 1)).toBe(true);
    network.leave();
  });

  it("expires abandoned reservations and releases delayed joins after timeout", async () => {
    vi.useFakeTimers();
    const { network, provider } = setup();
    const abandoned = session();
    provider.create.mockResolvedValueOnce(abandoned);
    await network.reserve("friends");
    await vi.advanceTimersByTimeAsync(30000);
    expect(abandoned.leave).toHaveBeenCalledOnce();
    const pending = Promise.withResolvers();
    provider.join.mockReturnValueOnce(pending.promise);
    const delayed = session();
    const timeout = expect(network.open(friends.room)).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(15000);
    await timeout;
    pending.resolve(delayed);
    await Promise.resolve();
    expect(delayed.leave).toHaveBeenCalledOnce();
  });
});
