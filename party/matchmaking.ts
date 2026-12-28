import { MATCH_REGIONS, ROOM_CODE_DIGITS, generateRoomCode } from "../shared/roomCodes.js";
import { PLAYING_CACHE_MAX_AGE_S, checkBeaconLimit, type BeaconBucket } from "./beaconLimit";
import type { Env } from "./index";
import { HOLD_MS } from "./matchDirectory";

type Holds = Record<string, number>;
type LeaseStorage = {
  get(key: string): Holds | undefined;
  put(key: string, value: Holds): void;
  delete(key: string): boolean;
};

// The room serializes grants and claims. Persist only outstanding tickets so
// an eviction between the HTTP reservation and WebSocket cannot double-book.
export class SeatHolds {
  private store: LeaseStorage;
  private leases: Holds | undefined;
  constructor(store: LeaseStorage) { this.store = store; }

  private save() {
    if (Object.keys(this.leases!).length) this.store.put("seatHolds", this.leases!);
    else this.store.delete("seatHolds");
  }

  count(now: number) {
    this.leases ??= this.store.get("seatHolds") ?? {};
    let expired = false;
    for (const [id, end] of Object.entries(this.leases)) {
      if (end <= now) {
        delete this.leases[id];
        expired = true;
      }
    }
    if (expired) this.save();
    return Object.keys(this.leases).length;
  }

  reserve(now: number, seatsInUse: number, exclusive: boolean): string | null {
    const limit = exclusive ? 1 : 4;
    if (seatsInUse + this.count(now) >= limit) return null;
    const ticket = crypto.randomUUID();
    this.leases![ticket] = now + HOLD_MS;
    this.save();
    return ticket;
  }

  claim(now: number, ticket: string | null) {
    if (!ticket || !this.count(now) || !Object.hasOwn(this.leases!, ticket)) return false;
    delete this.leases![ticket];
    this.save();
    return true;
  }
}

function directory(env: Env, region: string) {
  const ns = env.MATCH_DIRECTORY!;
  return ns.get(ns.idFromName(region));
}

export async function reportSeats(env: Env, region: string, room: string, occupied: number, playing: number, renewal: boolean) {
  const response = await directory(env, region).fetch("https://directory/report", {
    method: "POST", body: JSON.stringify({ room, occupied, playing, renewal }),
  });
  if (!response.ok) throw new Error("Directory report failed");
}

// Bound public menu polls per Worker isolate. Never keep a request-bound
// promise across requests. A cold or stale value is only a display hint.
let playingCache: { n: number; until: number } | undefined;
export async function regionalPlaying(env: Env) {
  const now = Date.now();
  if (playingCache && playingCache.until > now) return playingCache.n;
  const counts = await Promise.all(MATCH_REGIONS.map(async region => {
    try {
      const response = await directory(env, region).fetch("https://directory/count");
      return response.ok ? Number(await response.json()) || 0 : 0;
    } catch { return 0; }
  }));
  const n = counts.reduce((a, b) => a + b, 0);
  playingCache = { n, until: now + PLAYING_CACHE_MAX_AGE_S * 1000 };
  return n;
}

const creators = new Map<string, BeaconBucket>();

function friendCode() {
  const digit = () => ROOM_CODE_DIGITS[Math.floor(Math.random() * ROOM_CODE_DIGITS.length)];
  return generateRoomCode() + digit() + digit() + digit();
}

export async function assignRoom(request: Request, env: Env, friends: boolean) {
  // No cookies or user identity. Desktop/Vite can use the Worker cross-origin.
  const headers = { "access-control-allow-origin": "*", "cache-control": "no-store" };
  const fail = (status: number) => new Response(null, { status, headers });
  if (request.method !== "POST") return fail(405);
  if (!env.CartRaveServer || (!friends && !env.MATCH_DIRECTORY)) return fail(503);
  const ip = request.headers.get("cf-connecting-ip");
  if (ip && ip !== "127.0.0.1" && ip !== "::1" && !checkBeaconLimit(creators, ip, Date.now())) {
    return fail(429);
  }

  const continent = (request as Request & { cf?: { continent?: string } }).cf?.continent;
  const region = continent && MATCH_REGIONS.includes(continent) ? continent : "NA";
  const ns = env.CartRaveServer;
  try {
    // Friends collisions and stale listings are both resolved before opening
    // a socket. Bound contention retries and leave the existing match alone.
    for (let i = 0; i < 4; i++) {
      let room: string;
      if (friends) room = friendCode();
      else {
        const listing = await directory(env, region).fetch("https://directory/reserve?region=" + region);
        if (!listing.ok) return fail(503);
        room = await listing.text();
      }
      const ticket = await ns.get(ns.idFromName(room)).reserveSeat(friends);
      if (ticket) return Response.json({ room, ticket }, { headers });
    }
  } catch {
    console.warn("[match] reservation service unavailable");
  }
  return fail(503);
}
