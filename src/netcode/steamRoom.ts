import { MSG, PROTOCOL_VERSION as version } from "../../shared/protocol.js";
import { COUNTDOWN_MS, FLYOVER_PREROLL_MS, PLAY_READY_TIMEOUT_MS } from "../../shared/roundConstants.js";
import { isContinuousModeRoom, lobbyStartDecision } from "../../shared/readiness.js";
import { PALETTE } from "../../shared/palette.js";
import { normalizeUniform } from "../../shared/uniform.js";
import { assignNpcBaskets, normalizeBasketId } from "../../shared/baskets.js";
import { drawNpcNamesByPersonality, NPC_PERSONALITY_ORDER } from "../../shared/npcNames.js";
import { isAllowedHostLevelId, QUICKPLAY_ARENA_IDS } from "../../shared/arenaPool.js";
import { validateHostRound, type RoundState } from "../../party/roundValidation";
import { pickNextHostId } from "../../party/hostSelection";
import { getRoundClockNowMs as now } from "../roundClock.js";
import { createSteamPeers } from "./steamPeers.js";

type Roster = { lobbyId: string, epoch: number, members: string[] };
type Lane = "control" | "input" | "state" | "event";
type Notice = ({ type: "members" } & Roster) | ({ type: "rejoined" } & Roster) |
  { type: "recovering", lobbyId: string, epoch: number } | { type: "closed", lobbyId: string } |
  { type: "packet", lobbyId: string, epoch: number, from: string, lane: Lane, payload: Uint8Array };
export interface SteamNetwork {
  reserve(kind: "friends" | "quickplay"): Promise<{room: string, ticket: string}>;
  open(room: string): Promise<Roster & {localId: string}>;
  send(to: string, lane: Lane, bytes: Uint8Array, epoch: number, lobby: string): Promise<boolean>;
  onEvent(listener: (event: Notice) => void): () => void;
  leave(): Promise<void>;
}

type Slot = {
  kind: "human" | "npc", connId: string | null, slotId: number, name: string, color: string,
  isReady: boolean, isPlayReady: boolean, basketId?: string, uniform?: string,
  lookHex?: number, patternId?: string, sunglassesStyle?: string
};
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
function lobby(): RoundState {
  return { validated: true, phase: "lobby", startedAtMs: 0, countdownStartedAtMs: 0, winnerSlotIndex: null,
    scores: {0:0, 1:0, 2:0, 3:0}, endReason: null, isSuddenDeath: false };
}
function freshSlots(): Slot[] {
  return drawNpcNamesByPersonality(NPC_PERSONALITY_ORDER).map((name, slotId) => ({
    slotId, name, color: PALETTE[slotId], kind: "npc", connId: null, isReady: false, isPlayReady: false,
  }));
}
function parse(bytes: Uint8Array) {
  try {
    const data = JSON.parse(decoder.decode(bytes));
    if (data?.v === version && typeof data.type === "string") return data;
  } catch { /* Ignore malformed peer data. */ }
  return null;
}

// An EventTarget facade keeps the existing game callbacks and clocks in charge.
// Only the elected host processes commands. Each guest mirrors the last reliable
// roster and round so it can take over without a room server or another hello.
export class SteamRoom extends EventTarget {
  readyState = 0;
  readonly peers = createSteamPeers((id, lane, bytes) => this.transmit(id, lane, bytes));
  private current: Roster;
  private me: string;
  private host: string;
  private off: () => void;
  private joined = false;
  private recovering = false;
  private generation = 0;
  private previousSeats = new Map<number, {id: string, score: number}>();
  private acknowledged = new Set<string>();
  private startSent = new Set<string>();
  private continuous: boolean;
  private slots = freshSlots();
  private round = lobby();
  private levelId: string;
  private aiDifficulty: string;
  private rulesetId = "classic";
  private zoneSeed = 1;
  private startsAtMs = 0;
  private rematch = false;
  private waitTimer: ReturnType<typeof setTimeout>;
  private graceTimer: ReturnType<typeof setTimeout>;
  private deadline: ReturnType<typeof setTimeout>;
  private pending = 0;
  private profile = {name: "PLAYER"};
  private look = {};
  private incoming = new Map<string, {at: number, count: number}>();
  private hostOffset = 0;

  constructor(private network: SteamNetwork, private room: string) {
    super();
    this.continuous = isContinuousModeRoom(room);
    this.aiDifficulty = this.continuous ? "medium" : "easy";
    this.levelId = this.continuous ? QUICKPLAY_ARENA_IDS[Math.floor(Math.random() * QUICKPLAY_ARENA_IDS.length)] : "classicRecord";
    // Listen before opening. Membership can change between the IPC reply and its delivery.
    const early: Notice[] = [];
    this.off = network.onEvent(event => {
      if (this.readyState === 0) {
        if (early.length < 64) early.push(event);
      } else if (this.readyState !== 3) this.receive(event);
    });
    this.deadline = setTimeout(() => this.reject(), 25000);
    void this.connect(early).catch(() => this.reject());
  }

  private async connect(early: Notice[]) {
    if (this.room === "quickplay") this.room = (await this.network.reserve("quickplay")).room;
    if (this.readyState !== 0) return;
    const info = await this.network.open(this.room);
    if (this.readyState !== 0) return;
    this.me = info.localId;
    this.readyState = 1;
    this.roster(info);
    for (const event of early) this.receive(event);
    if (this.readyState === 1 && !this.recovering) this.dispatchEvent(new Event("open"));
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    clearTimeout(this.deadline);
    clearTimeout(this.waitTimer);
    clearTimeout(this.graceTimer);
    this.off();
    this.peers.closeAllConnections();
    void Promise.resolve(this.network.leave()).catch(() => {});
    this.dispatchEvent(new Event("close"));
  }

  private interrupt() {
    this.readyState = 2;
    this.joined = false;
    this.recovering = true;
    this.generation++;
    this.pending = 0;
    this.acknowledged.clear();
    this.startSent.clear();
    this.peers.closeAllConnections();
    clearTimeout(this.deadline);
    clearTimeout(this.waitTimer);
    clearTimeout(this.graceTimer);
    this.waitTimer = this.graceTimer = null;
    this.dispatchEvent(new Event("recovering"));
  }

  private reopen(next: Roster) {
    if (this.readyState !== 2 || next.epoch <= this.current.epoch || next.members[0] === this.me) return;
    // Never use the sleeping machine's stale round to seed a new host.
    this.current = next;
    this.host = next.members[0];
    this.previousSeats.clear();
    this.peers.setMembers(next.members);
    this.incoming.clear();
    this.readyState = 1;
    this.deadline = setTimeout(() => this.reject(), 12000);
    this.dispatchEvent(new Event("open"));
  }

  private reject() {
    if (this.readyState === 3) return;
    this.dispatchEvent(new MessageEvent("message", {data: JSON.stringify({type: MSG.joinRejected, reason: "steam-unavailable"})}));
    this.close();
  }

  // Keep IPC bounded. Superseded snapshots and inputs are disposable. A failed
  // reliable send in the same membership generation must not silently desync.
  private transmit(to: string, lane: Lane, payload: Uint8Array) {
    if (!this.current || this.readyState !== 1 || !this.current.members.includes(to)) return false;
    const reliable = lane === "control" || lane === "event";
    if (this.pending >= (reliable ? 128 : 32)) return false;
    const { epoch, lobbyId } = this.current;
    const generation = this.generation;
    this.pending++;
    Promise.resolve(this.network.send(to, lane, payload, epoch, lobbyId)).catch(() => false).then(ok => {
      if (generation !== this.generation) return;
      this.pending--;
      if (!ok && reliable && this.readyState === 1 && this.current.epoch === epoch && this.host !== this.me) this.reject();
    });
    return true;
  }

  private wire(to: string, data: object) {
    if (to === this.me) return this.deliver(data);
    const bytes = encoder.encode(JSON.stringify({ ...data, v: version }));
    if (!this.transmit(to, "control", bytes) && this.host !== this.me) this.reject();
  }

  private deliver(data: object) {
    // Match socket ordering. Entering hello, ready and countdown call back into send().
    const text = JSON.stringify({ ...data, v: version });
    const generation = this.generation;
    queueMicrotask(() => {
      if (this.readyState === 1 && this.generation === generation) this.dispatchEvent(new MessageEvent("message", {data: text}));
    });
  }

  private broadcast(data: object) {
    const stamped = { ...data, serverNowMs: now() };
    for (const id of this.current.members) {
      if (this.acknowledged.has(id)) this.wire(id, stamped);
    }
  }

  private snapshot() {
    return { slots: this.slots, joinOrder: this.current.members, round: this.round,
      rulesetId: this.rulesetId, zoneSeed: this.zoneSeed, levelId: this.levelId,
      aiDifficulty: this.aiDifficulty, hostId: this.host, startsAtMs: this.startsAtMs, rematch: this.rematch };
  }

  private roster(next: Roster) {
    if (this.current && next.epoch <= this.current.epoch) return;
    const oldHost = this.host;
    this.current = next;
    this.peers.setMembers(next.members);
    this.incoming.clear();
    const live = new Set(next.members);
    // A member may still be loading. Never depend on sending to a new peer
    // before its open/join handshake, or a single slow join could end a match.
    this.acknowledged = new Set([...this.acknowledged].filter(id => live.has(id)));
    const replacements = freshSlots();
    for (const slot of this.slots) {
      if (slot.kind === "human" && !live.has(slot.connId)) {
        this.previousSeats.set(slot.slotId, {id: slot.connId, score: this.round.scores[slot.slotId] ?? 0});
        this.slots[slot.slotId] = { ...replacements[slot.slotId], color: slot.color };
      }
    }
    // Preserve seat numbers and NPC state on every unaffected cart.
    for (const id of next.members) {
      if (this.slots.some(s => s.connId === id)) continue;
      const slot = this.slots.find(s => s.kind === "npc" && this.previousSeats.get(s.slotId)?.id === id)
        ?? this.slots.find(s => s.kind === "npc" && !this.previousSeats.has(s.slotId))
        ?? this.slots.find(s => s.kind === "npc");
      // A returning player keeps what they earned before sleep. Never give
      // them points earned by a substitute NPC, or another player's points.
      const prior = this.previousSeats.get(slot.slotId);
      if (this.round.phase === "running") {
        this.round.scores[slot.slotId] = prior?.id === id ? prior.score : 0;
      }
      this.previousSeats.delete(slot.slotId);
      Object.assign(slot, { kind: "human", connId: id, name: "PLAYER", isReady: this.continuous, isPlayReady: false });
    }
    assignNpcBaskets(this.slots);
    this.host = pickNextHostId(next.members, live, this.slots);
    if (this.recovering && this.host === this.me) return this.reject();
    if (oldHost && oldHost !== this.host && this.joined) {
      this.acknowledged.add(this.me);
      if (this.host === this.me) {
        // The incoming host uses its own monotonic clock for validation.
        if (this.round.runningSinceServerMs) this.round.runningSinceServerMs += this.hostOffset;
        if (this.startsAtMs) this.startsAtMs += this.hostOffset;
      }
      this.deliver({type: MSG.hostMigrated, hostId: this.host, reason: "host_disconnect"});
    }
    if (!oldHost) return;
    if (this.host === this.me) {
      if (!this.joined) this.command(this.me, { type: MSG.join, ...this.profile });
      this.syncSeats();
      this.broadcast({type: MSG.round, ...this.snapshot()});
      this.checkStart();
    } else {
      // A roster update can supersede an in-flight request at the old epoch.
      this.request({type: MSG.join, ...this.profile, sync: this.joined});
      this.request({type: MSG.colorPick, ...this.look});
    }
  }

  private receive(event: Notice) {
    if (event.lobbyId !== this.current.lobbyId) return;
    if (event.type === "closed") return this.reject();
    if (event.type === "recovering") {
      if (this.readyState === 1 && event.epoch >= this.current.epoch) this.interrupt();
      return;
    }
    if (event.type === "rejoined") return this.reopen(event);
    if (this.readyState !== 1) return;
    if (event.type === "members") return this.roster(event);
    const { from, lane, payload, epoch } = event;
    if (epoch !== this.current.epoch || from === this.me || !this.current.members.includes(from)) return;
    if (lane !== "control") {
      if (this.joined) this.peers.receive(from, lane, payload);
      return;
    }
    if (this.me !== this.host && from !== this.host) return;
    // Bound guest commands before decoding or rebroadcasting them.
    if (this.me === this.host) {
      if (payload.length > 4096) return;
      const t = now();
      let rate = this.incoming.get(from);
      if (!rate || t - rate.at >= 1000) this.incoming.set(from, rate = {at: t, count: 0});
      if (++rate.count > 30) return;
    }
    const data = parse(payload);
    if (!data) return;
    if (this.me === this.host) return this.command(from, data);
    if (data.type === MSG.keepalive || data.type === MSG.hostSpawn) {
      if (this.joined) this.deliver(data);
      return;
    }
    if (data.type === MSG.gameStart || data.type === MSG.countdownCancel) {
      if (data.type === MSG.gameStart) { this.zoneSeed = data.zoneSeed; this.rematch = false; }
      this.startsAtMs = data.type === MSG.gameStart ? data.startsAtMs : 0;
      if (this.joined) this.deliver(data);
      return;
    }
    if (![MSG.hello, MSG.slots, MSG.round].includes(data.type) || data.hostId !== this.host ||
        !Array.isArray(data.slots) || data.slots.length !== 4 || !data.round?.scores ||
        !isAllowedHostLevelId(data.levelId, this.room) || !Number.isFinite(data.serverNowMs)) return;
    const ids = new Set(this.current.members);
    for (const [i,s] of data.slots.entries()) {
      if (s?.slotId !== i || !PALETTE.includes(s.color) || typeof s.name !== "string" ||
        (s.kind === "npc" ? s.connId !== null : s.kind !== "human" || !ids.delete(s.connId))) return;
    }
    if (ids.size || !["lobby","countdown","running","podium"].includes(data.round.phase)) return;
    this.slots = data.slots;
    this.round = data.round;
    if (this.round.phase === "lobby") this.previousSeats.clear();
    this.levelId = data.levelId;
    this.rulesetId = data.rulesetId;
    this.zoneSeed = data.zoneSeed;
    this.aiDifficulty = data.aiDifficulty;
    this.startsAtMs = data.startsAtMs;
    this.rematch = data.rematch;
    this.hostOffset = now() - data.serverNowMs;
    if (data.type === MSG.hello) {
      if (this.joined) return;
      this.joined = true;
      this.recovering = false;
      clearTimeout(this.deadline);
      this.deliver({...data, youConnId: this.me, joinOrder: this.current.members});
      if (this.startsAtMs > data.serverNowMs) this.deliver({...data, type: MSG.gameStart});
    } else if (this.joined) this.deliver({...data, joinOrder: this.current.members});
  }

  send(text: string) {
    if (this.readyState !== 1) return;
    const message = JSON.parse(text);
    if (this.recovering && message.type !== MSG.join && message.type !== MSG.colorPick) return;
    if (message.type === MSG.join) {
      // Never forward browser session tokens, client IDs or capability scores.
      this.profile.name = message.name;
      this.request({type: MSG.join, ...this.profile});
      return;
    }
    if (message.type === MSG.cartLook || message.type === MSG.colorPick) {
      const { type, ...look } = message;
      this.look = {...this.look, ...look};
    }
    this.request(message);
  }

  private request(data) {
    if (this.host === this.me) this.command(this.me, data);
    else this.wire(this.host, data);
  }

  private syncSeats() {
    this.broadcast({ type: MSG.slots, ...this.snapshot() });
  }

  private command(from: string, data) {
    const slot = this.slots.find(s => s.connId === from);
    if (!slot) return;
    if (data.type !== MSG.join && !this.acknowledged.has(from)) return;
    switch (data.type) {
      case MSG.join: {
        this.acknowledged.add(from);
        if (typeof data.name === "string") slot.name = data.name.trim().slice(0, 24) || "PLAYER";
        if (from === this.me) {
          this.joined = true;
          clearTimeout(this.deadline);
        }
        if (!data.sync) this.wire(from, {type: MSG.hello, ...this.snapshot(), roomId: this.room,
          youConnId: from, serverNowMs: now()});
        this.syncSeats();
        if (data.sync) {
          this.wire(from, {type: MSG.round, ...this.snapshot(), serverNowMs: now()});
          if (this.round.phase === "lobby" && this.startsAtMs > now() && !this.startSent.has(from)) {
            this.startSent.add(from);
            this.wire(from, { type: MSG.gameStart, startsAtMs: this.startsAtMs, rulesetId: this.rulesetId, zoneSeed: this.zoneSeed });
          }
        }
        this.checkStart();
        break;
      }
      case MSG.keepalive:
        this.wire(from, {type: MSG.keepalive, serverNowMs: now(), tClient: data.tClient});
        break;
      case MSG.colorPick:
      case MSG.cartLook: {
        if (data.type === MSG.colorPick && PALETTE.includes(data.color)) {
          const occupant = this.slots.find(s => s.color === data.color);
          if (!occupant || occupant.kind === "npc") {
            if (occupant) occupant.color = slot.color;
            slot.color = data.color;
          }
        }
        if (Number.isInteger(data.lookHex) && data.lookHex >= 0 && data.lookHex <= 0xffffff) slot.lookHex = data.lookHex;
        for (const key of ["sunglassesStyle", "patternId"]) {
          if (typeof data[key] === "string" && /^[a-z0-9_-]{1,48}$/i.test(data[key])) slot[key] = data[key];
        }
        slot.uniform = normalizeUniform(data.uniform);
        slot.basketId = normalizeBasketId(data.basketId);
        this.syncSeats();
        break;
      }
      case MSG.clientPlayReady:
      case MSG.readyToggle: {
        if (this.round.phase !== "lobby") break;
        if (data.type === MSG.clientPlayReady) slot.isPlayReady = true;
        else if (!this.continuous) slot.isReady = typeof data.ready === "boolean" ? data.ready : !slot.isReady;
        this.syncSeats();
        this.checkStart();
        break;
      }
      default:
        // No guest can supply a room snapshot, host change, spawn or match result.
        if (from === this.me) this.hostCommand(data);
    }
  }

  private hostCommand(data) {
    if (data.type === MSG.hostSpawn) {
      this.broadcast({ type: MSG.hostSpawn, carts: data.carts, seq: data.seq, tHost: data.tHost });
    } else if (data.type === MSG.hostRound) {
      const next = validateHostRound(this.round, data.round, now());
      if (!next) {
        this.deliver({type: MSG.round, ...this.snapshot(), rejected: true, serverNowMs: now()});
        return;
      }
      if (isAllowedHostLevelId(data.levelId, this.room)) this.levelId = data.levelId;
      if (["easy","medium","hard"].includes(data.aiDifficulty)) this.aiDifficulty = data.aiDifficulty;
      if (!this.continuous && !this.startsAtMs && this.round.phase === "lobby" && next.phase === "lobby" &&
          ["classic","blueLightSpecial"].includes(data.rulesetId)) this.rulesetId = data.rulesetId;
      this.round = next;
      if (next.phase === "running" || next.phase === "podium") {
        this.startsAtMs = 0;
        this.startSent.clear();
      }
      this.broadcast({type: MSG.round, ...this.snapshot()});
    } else if (data.type === MSG.playAgain && (this.round.phase === "podium" || this.round.phase === "lobby")) {
      clearTimeout(this.waitTimer);
      clearTimeout(this.graceTimer);
      this.waitTimer = this.graceTimer = null;
      this.round = lobby();
      this.previousSeats.clear();
      this.rematch = true;
      this.startsAtMs = 0;
      this.startSent.clear();
      for (const s of this.slots) {
        if (s.kind === "human") { s.isReady = true; s.isPlayReady = false; }
      }
      this.graceTimer = setTimeout(() => { this.graceTimer = null; this.checkStart(); }, 2000);
      this.syncSeats();
      this.broadcast({type: MSG.round, ...this.snapshot()});
    }
  }

  private checkStart(timeout = false) {
    if (!this.joined || this.round.phase !== "lobby" || this.graceTimer || this.host !== this.me) return;
    const decision = lobbyStartDecision(this.slots, new Set(this.current.members), this.continuous || this.rematch);
    if (decision === "wait") {
      clearTimeout(this.waitTimer);
      this.waitTimer = null;
      if (this.startsAtMs) {
        this.startsAtMs = 0;
        this.startSent.clear();
        this.broadcast({type: MSG.countdownCancel});
      }
      return;
    }
    if (this.startsAtMs) return;
    if (!timeout && decision === "warmup") {
      this.waitTimer ??= setTimeout(() => this.checkStart(true), PLAY_READY_TIMEOUT_MS);
      return;
    }
    clearTimeout(this.waitTimer);
    this.waitTimer = null;
    this.rematch = false;
    this.startsAtMs = now() + FLYOVER_PREROLL_MS + COUNTDOWN_MS;
    this.zoneSeed = (Math.trunc(this.startsAtMs) >>> 0) || 1;
    this.startSent = new Set(this.acknowledged);
    this.broadcast({ type: MSG.gameStart, startsAtMs: this.startsAtMs, rulesetId: this.rulesetId, zoneSeed: this.zoneSeed });
  }
}
