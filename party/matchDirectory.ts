// One SQLite directory per region. All read/modify/write operations are
// synchronous inside a single Durable Object turn. A stale listing can only
// cause a retry. The room itself grants the seat before the client connects.
interface DirectorySql {
  exec(query: string, ...params: (string | number)[]): { toArray(): Record<string, unknown>[] };
}

export const HOLD_MS = 30_000;
const LIVE_MS = 120_000;

export class RoomDirectory {
  private sql: DirectorySql;
  private nextPrune = 0;
  private countCache: { n: number; until: number } | undefined;

  constructor(sql: DirectorySql) {
    this.sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS rooms (
      name TEXT PRIMARY KEY, occupied INTEGER, playing INTEGER,
      expires INTEGER, heldUntil INTEGER)`);
    sql.exec("CREATE INDEX IF NOT EXISTS vacancy ON rooms(occupied DESC, name) WHERE occupied < 4");
    sql.exec("CREATE INDEX IF NOT EXISTS expiry ON rooms(expires)");
    sql.exec("CREATE INDEX IF NOT EXISTS holds ON rooms(heldUntil) WHERE heldUntil > 0");
  }

  prune(now: number) {
    this.sql.exec("DELETE FROM rooms WHERE expires <= ?", now);
    this.sql.exec("DELETE FROM rooms WHERE heldUntil > 0 AND heldUntil <= ? AND playing = 0", now);
    this.sql.exec("UPDATE rooms SET occupied = playing, heldUntil = 0 WHERE heldUntil > 0 AND heldUntil <= ?", now);
    this.nextPrune = now + 1000;
  }

  reserve(region: string, now: number): string {
    if (now >= this.nextPrune) this.prune(now);
    const row = this.sql.exec(
      "SELECT name FROM rooms WHERE occupied < 4 ORDER BY occupied DESC, name LIMIT 1",
    ).toArray()[0];
    if (row) {
      this.sql.exec("UPDATE rooms SET occupied = occupied + 1, heldUntil = ? WHERE name = ?", now + HOLD_MS, String(row.name));
      return String(row.name);
    }
    // 36^5 room names per region. The primary key also guards concurrent reuse.
    for (let i = 0; i < 8; i++) {
      const name = "quickplay" + region + Math.floor(Math.random() * 36 ** 5).toString(36).padStart(5, "0");
      const inserted = this.sql.exec(
        "INSERT OR IGNORE INTO rooms VALUES (?,1,0,?,?) RETURNING name", name, now + LIVE_MS, now + HOLD_MS,
      ).toArray();
      if (inserted.length) return name;
    }
    throw new Error("Could not allocate a Quickplay room");
  }

  report(room: string, occupied: number, playing: number, now: number, renewal = false) {
    this.countCache = undefined;
    if (occupied === 0) {
      this.sql.exec("DELETE FROM rooms WHERE name = ?", room);
      return;
    }
    // Only a periodic renewal of an unchanged full room can skip the name
    // index write. On a stale/missing row fall back to a full report.
    if (renewal && occupied === 4 && playing === 4) {
      const updated = this.sql.exec(
        "UPDATE rooms SET expires = ? WHERE name = ? AND occupied = 4 AND playing = 4 AND heldUntil = 0 RETURNING name",
        now + LIVE_MS, room,
      ).toArray();
      if (updated.length) return;
    }
    this.sql.exec("INSERT OR REPLACE INTO rooms VALUES (?,?,?,?,?)",
      room, occupied, playing, now + LIVE_MS, occupied > playing ? now + HOLD_MS : 0);
  }

  count(now: number): number {
    if (this.countCache && now < this.countCache.until) return this.countCache.n;
    const n = Number(this.sql.exec("SELECT SUM(playing) AS n FROM rooms WHERE expires > ?", now).toArray()[0]?.n ?? 0);
    this.countCache = { n, until: now + 8000 };
    return n;
  }
}

// Internal binding only. Never forward player-supplied requests to this DO.
export class MatchDirectory {
  private rooms: RoomDirectory;
  constructor(state: { storage: { sql: DirectorySql } }) {
    this.rooms = new RoomDirectory(state.storage.sql);
  }

  async fetch(request: Request) {
    const url = new URL(request.url);
    if (url.pathname === "/reserve") {
      return new Response(this.rooms.reserve(url.searchParams.get("region")!, Date.now()));
    }
    if (url.pathname === "/count") return Response.json(this.rooms.count(Date.now()));
    if (url.pathname === "/report") {
      const { room, occupied, playing, renewal } = await request.json() as { room: string, occupied: number, playing: number, renewal?: boolean };
      this.rooms.report(room, occupied, playing, Date.now(), renewal === true);
      return new Response(null, { status: 204 });
    }
    return new Response("Unknown route", { status: 404 });
  }
}
