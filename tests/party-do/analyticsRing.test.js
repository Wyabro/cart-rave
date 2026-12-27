// Exercise the production ingest SQL against real workerd row counters. Each
// test gets its own storage, with a pre-upgrade table and non-contiguous IDs.
import { env, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { AnalyticsLog } from "../../party/analyticsLog.ts";

function withRing(size, test) {
  const stub = env.ANALYTICS_LOG.get(env.ANALYTICS_LOG.newUniqueId());
  return runInDurableObject(stub, async (_, state) => {
    const sql = state.storage.sql;
    sql.exec(`CREATE TABLE events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, received INTEGER, session TEXT, client TEXT, build TEXT,
      name TEXT, arena TEXT, mode TEXT, phase TEXT, reason TEXT, result TEXT, duration_ms INTEGER, t INTEGER, props TEXT)`);
    sql.exec(`WITH RECURSIVE seq(n) AS (VALUES (1) UNION ALL SELECT n+1 FROM seq WHERE n < ?)
      INSERT INTO events (id, client, name, props, arena)
      SELECT n * 2, 'old-' || n, CASE WHEN n <= 2 THEN 'session_start' ELSE 'match_started' END,
             '{"returning":0}', 'old arena' FROM seq`, size);
    let reads = 0, writes = 0;
    const storage = { sql: { exec(query, ...args) {
      const cursor = sql.exec(query, ...args);
      const rows = cursor.toArray();
      reads += cursor.rowsRead;
      writes += cursor.rowsWritten;
      return { toArray: () => rows };
    } } };
    const boot = () => new AnalyticsLog({ storage }, {});
    let log = boot();
    const send = async (events, clientId = "test") => {
      reads = writes = 0;
      const response = await log.fetch(new Request("https://do/ingest", {
        method: "POST", body: JSON.stringify({ events, clientId, sessionId: "s" }),
      }));
      expect(response.status).toBe(204);
      return { reads, writes };
    };
    const list = async () => (await (await log.fetch(new Request("https://do/list"))).json()).events;
    const bounds = () => sql.exec("SELECT COUNT(*) AS n, MIN(id) AS first, MAX(id) AS last FROM events").one();
    await test({
      send, list, bounds, sql,
      restart: () => { log = boot(); },
      clear: () => log.fetch(new Request("https://do/clear", { method: "POST" })),
    });
  });
}

describe("NET-BILL analytics ring", () => {
  it("keeps exactly the newest 20,000 events across gaps, invalid entries, a capped batch, restart and clear", () =>
    withRing(19_999, async ({ send, list, bounds, restart, clear }) => {
      const events = Array.from({ length: 60 }, (_, i) => ({ name: "match_ended", t: i }));
      await send([null, {}, ...events]);
      expect(bounds()).toEqual({ n: 20_000, first: 96, last: 40_046 });
      const rows = await list();
      expect(rows[0]).toMatchObject({ id: 40_046, arena: null, client: "test", session: "s", t: 47 });
      expect(rows[47].t).toBe(0);
      expect(rows[48].id).toBe(39_998);
      restart();
      await send([{ name: "match_started" }]);
      expect(bounds()).toEqual({ n: 20_000, first: 98, last: 40_047 });
      await send([{ name: "match_ended" }]);
      await clear();
      await send([{ name: "session_start" }]);
      expect(bounds()).toEqual({ n: 1, first: 40_049, last: 40_049 });
    }));

  it("honors a legacy high-water mark beyond the largest surviving ID", () =>
    withRing(20_001, async ({ sql, send, bounds }) => {
      sql.exec("DELETE FROM events WHERE id = 40002");
      await send([{ name: "match_started" }, { name: "match_ended" }]);
      expect(bounds()).toEqual({ n: 20_000, first: 6, last: 40_004 });
    }));

  it("counts starts evicted within this batch, expires them for the next, and tracks repeated starts", () =>
    withRing(20_000, async ({ send, list }) => {
      const start = { name: "session_start" };
      await send([{ name: "match_ended" }, start], "old-1");
      expect(JSON.parse((await list())[0].props).returning).toBe(1);
      await send([start, start], "old-2");
      const rows = await list();
      expect(rows.slice(0, 2).map(row => JSON.parse(row.props).returning)).toEqual([1, 0]);
    }));

  it("bounds steady-state reads by batch size, including the returning-player lookup", () =>
    withRing(20_002, async ({ send, bounds, sql }) => {
      // One-time schema upgrade and repair of an interrupted legacy prune.
      await send([{ name: "session_start" }]);
      expect(bounds()).toEqual({ n: 20_000, first: 8, last: 40_005 });
      const single = await send([{ name: "match_ended" }]);
      const repeated = await send([{ name: "session_start" }]);
      const batch = await send(Array.from({ length: 50 }, () => ({ name: "match_started" })));
      expect(single.reads).toBeLessThanOrEqual(10);
      expect(single.writes).toBe(1);
      expect(repeated.reads).toBeLessThanOrEqual(12);
      expect(repeated.writes).toBeLessThanOrEqual(2);
      expect(batch.reads).toBeLessThanOrEqual(500);
      expect(batch.writes).toBe(50);
      expect(bounds()).toEqual({ n: 20_000, first: 112, last: 40_057 });
      expect(sql.exec("SELECT COUNT(*) AS n FROM events WHERE client = 'test'").one().n).toBe(53);
    }));
});
