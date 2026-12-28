// Test-only lobby directory. Each peer has its own service, membership view
// and Steam ID. There is no game logic or match authority in this directory.
import { unpack } from "../../electron/steamWire.cjs";

export function createSteamHub() {
  const rooms = new Map();
  const traffic = { input: 0, state: 0, event: 0, control: 0 };
  let serial = 0;
  function announce(room) {
    room.epoch++;
    const members = [...room.users.keys()];
    for (const notify of room.users.values()) {
      notify({ type: "members", lobbyId: room.lobbyId, epoch: room.epoch, members: [...members] });
    }
    if (!members.length) rooms.delete(room.lobbyId);
  }
  function provider(localId) {
    function join(lobbyId, notify) {
      const room = rooms.get(lobbyId);
      if (!room || room.users.has(localId) || room.users.size >= 4) return null;
      room.users.set(localId, notify);
      announce(room);
      return {
        ...room.meta, members: [...room.users.keys()], epoch: room.epoch,
        leave() {
          if (room.users.get(localId) !== notify) return;
          room.users.delete(localId);
          announce(room);
        },
        send({ to, bytes, reliable }) {
          const packet = unpack(bytes, lobbyId, room.meta.protocol, room.epoch);
          if (!packet || room.users.get(localId) !== notify || !room.users.has(to)) return false;
          const { lane } = packet;
          if ((lane === "control" || lane === "event") !== reliable) throw Error("Incorrect delivery mode");
          traffic[lane]++;
          const event = { type: "packet", lobbyId, from: localId, bytes };
          const receive = room.users.get(to);
          queueMicrotask(() => receive(event));
          return true;
        },
      };
    }
    return {
      localId, join,
      async find({ kind, room, build, protocol }) {
        return [...rooms.values()].filter(r => r.users.size < 4 && r.meta.kind === kind &&
          (!room || r.meta.room === room) && r.meta.build === build && r.meta.protocol === protocol)
          .map(r => ({ ...r.meta }));
      },
      async create({ kind, build, protocol }, notify) {
        const id = ++serial;
        const lobbyId = String(109775240000000000n + BigInt(id));
        const room = kind === "quickplay" ? "quickplayNA" + id.toString(36).padStart(5, "0") : "KALE" + (2222 + id);
        rooms.set(lobbyId, { lobbyId, meta: { lobbyId, room, kind, build, protocol }, users: new Map(), epoch: 0 });
        return join(lobbyId, notify);
      },
    };
  }
  return { provider, traffic, size: () => rooms.size };
}
