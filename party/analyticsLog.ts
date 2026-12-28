// analyticsLog.ts — Durable Object that persists gameplay analytics events in SQLite.
//
// The sibling of errorLog.ts, same design: one singleton instance ("v1"), a bounded
// SQLite ring buffer, an internal-only HTTP surface reached exclusively from the Worker
// fetch handler (party/index.ts), which owns auth for the public routes. The client
// batches events (src/analytics/analytics.js) and beacons them to POST /api/analytics.
//
// Frequently-queried dimensions (name, arena, mode, phase, reason, result, durationMs)
// are extracted into real columns at ingest so /summary is plain GROUP BY SQL — no JSON
// parsing at read time. Everything else stays in the props JSON column.

import { MIN_MATCH_DURATION_MS } from "../shared/analyticsConstants.js";
import { ANALYTICS_MAX_PER_WINDOW } from "./constants";
import { type BeaconBucket, UNKNOWN_IP, checkBeaconLimit } from "./beaconLimit";
import { denyLogAdminIfConfigured } from "./adminAuth";
import { clampJsonObject, clampStrOrNull as clampStr, jsonResponse } from "./logUtil";

/** Ring-buffer cap — oldest rows pruned past this so the DO can't grow unbounded. */
const MAX_ROWS = 20_000;

/** Max events accepted per batch — a hostile client can't bulk-insert. */
const MAX_EVENTS_PER_BATCH = 50;

/** Per-field truncation. */
const CAP = { name: 40, str: 80, session: 64, client: 64, build: 120, props: 512 };

/** Just the slice of the Durable Object SQLite API this file uses. */
interface SqlCursor {
  toArray(): Record<string, unknown>[];
}
interface SqlStorage {
  exec(query: string, ...bindings: unknown[]): SqlCursor;
}
interface DoStorage {
  sql: SqlStorage;
}
interface DoState {
  storage: DoStorage;
}

type AnalyticsEvent = {
  name?: unknown;
  t?: unknown;
  [k: string]: unknown;
};

type AnalyticsBatch = {
  v?: unknown;
  sessionId?: unknown;
  clientId?: unknown;
  build?: unknown;
  sentAt?: unknown;
  events?: unknown;
};

function asIntOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
}

const MAX_DURATION_MS = 30 * 60 * 1000;
const MAX_KOS = 1000;

function clampDurationMs(v: unknown): number | null {
  const n = asIntOrNull(v);
  if (n == null) return null;
  return Math.max(0, Math.min(MAX_DURATION_MS, n));
}

type LogEnv = { ERROR_LOG_TOKEN?: string };

export class AnalyticsLog {
  #ctx: DoState;
  #env: LogEnv;
  #ready = false;
  #rows?: number;
  /** SEC-BEACON-1: per-IP beacon budget defending this DO's ring. */
  readonly #beaconIps = new Map<string, BeaconBucket>();

  constructor(ctx: DoState, env: LogEnv) {
    this.#ctx = ctx;
    this.#env = env;
  }

  #ensureSchema(): void {
    if (this.#ready) return;
    this.#ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS events (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         received INTEGER,
         session TEXT,
         client TEXT,
         build TEXT,
         name TEXT,
         arena TEXT,
         mode TEXT,
         phase TEXT,
         reason TEXT,
         result TEXT,
         duration_ms INTEGER,
         t INTEGER,
         props TEXT
       )`,
    );
    // Limit index writes to session starts. Most events never need a client lookup.
    this.#ctx.storage.sql.exec(
      `CREATE INDEX IF NOT EXISTS events_session_client ON events(client) WHERE name = 'session_start'`,
    );
    this.#ready = true;
  }

  /** Only this object mutates the ring. Use a normal insert on cold start
   * to honor the existing AUTOINCREMENT high-water mark, even across gaps.
   */
  #append(values: unknown[]): void {
    const sql = this.#ctx.storage.sql;
    if (this.#rows !== MAX_ROWS) {
      sql.exec(
        `INSERT INTO events (received, session, client, build, name, arena, mode, phase, reason, result, duration_ms, t, props)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...values,
      );
      // Recount once on cold start and repair a legacy interrupted prune.
      this.#rows = this.#rows == null
        ? Number(sql.exec("SELECT COUNT(*) AS n FROM events").toArray()[0].n)
        : this.#rows + 1;
      if (this.#rows > MAX_ROWS) {
        sql.exec("DELETE FROM events WHERE id IN (SELECT id FROM events ORDER BY id LIMIT ?)", this.#rows - MAX_ROWS);
        this.#rows = MAX_ROWS;
      }
      return;
    }
    // Once full, replace the entire oldest row in a single write. Both endpoints
    // are primary-key seeks. A fresh ID keeps the existing /list ordering intact.
    sql.exec(
      `UPDATE events SET id = (SELECT MAX(id) + 1 FROM events),
         (received, session, client, build, name, arena, mode, phase, reason, result, duration_ms, t, props)
         = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       WHERE id = (SELECT MIN(id) FROM events)`,
      ...values,
    );
  }

  /**
   * Insert one bounded batch and keep the latest MAX_ROWS events.
   * @param geo Coarse CF geo from the Worker (country + region / US state). Merged into
   *   props — never stored as columns, never includes IP.
   */
  #ingest(
    batch: AnalyticsBatch,
    geo: { country?: string | null; region?: string | null } = {},
  ): number {
    this.#ensureSchema();
    const events = Array.isArray(batch.events) ? batch.events.slice(0, MAX_EVENTS_PER_BATCH) : [];
    const received = Date.now();
    const session = clampStr(batch.sessionId, CAP.session);
    const client = clampStr(batch.clientId, CAP.client);
    const build = clampStr(batch.build, CAP.build);
    const country = clampStr(geo.country, 2);
    const region = clampStr(geo.region, 6);

    // The prior implementation pruned only at the end of a batch. Check the
    // original window before an earlier event in this batch can evict a start.
    let returning = Boolean(client && events.some(e => e?.name === "session_start") &&
      this.#ctx.storage.sql.exec(
        `SELECT 1 FROM events WHERE client = ? AND name = 'session_start' LIMIT 1`, client,
      ).toArray().length);

    let stored = 0;
    for (const raw of events) {
      const e = (raw ?? {}) as AnalyticsEvent;
      const name = clampStr(e.name, CAP.name);
      if (!name) continue;
      // * Known dimensions become columns; the whole event is kept in props for anything else.
      const { name: _n, t: _t, ...rest } = e;
      // * Server geo wins over any client-supplied country/region (do not trust the browser).
      const propsObj: Record<string, unknown> = { ...rest };
      if (country) propsObj.country = country;
      else delete propsObj.country;
      if (region) propsObj.region = region;
      else delete propsObj.region;
      // * Returning = this clientId already has a prior session_start in the ring.
      if (name === "session_start" && client) {
        propsObj.returning = returning ? 1 : 0;
        returning = true;
      }
      const reasonCol =
        name === "client_error" ? clampStr(e.reason ?? e.context, CAP.str) : clampStr(e.reason, CAP.str);
      this.#append([
        received,
        session,
        client,
        build,
        name,
        clampStr(e.arena, CAP.str),
        clampStr(e.mode, CAP.str),
        clampStr(e.phase, CAP.str),
        reasonCol,
        clampStr(e.result, CAP.str),
        clampDurationMs(e.durationMs),
        asIntOrNull(e.t),
        clampJsonObject(
          {
            ...propsObj,
            ...(typeof propsObj.kos === "number" && Number.isFinite(propsObj.kos)
              ? { kos: Math.max(0, Math.min(MAX_KOS, Math.round(propsObj.kos))) }
              : {}),
          },
          CAP.props,
        ),
      ]);
      stored += 1;
    }
    return stored;
  }

  /**
   * Aggregates that answer the design questions without exporting raw rows.
   *
   * ANLX-BULK-1 P-A: byName + window stay RAW (event volume / ring size). Product match
   * metrics (matchesByArena / matchesByMode / resultSplit) only count match_ended rows
   * with duration_ms >= MIN_MATCH_DURATION_MS and non-null duration — null and sub-floor
   * ends stay in the list for forensics but do not poison avgs/splits. Dirty byName after
   * deploy is expected until the ring ages; it is not an L1 failure.
   */
  #summary(): Record<string, unknown> {
    this.#ensureSchema();
    const sql = this.#ctx.storage.sql;
    // * Product match_ended filter (shared/analyticsConstants.js). Bound once so the three
    // * queries stay in lockstep; byName deliberately does NOT use this.
    const productEnded = `name = 'match_ended' AND duration_ms IS NOT NULL AND duration_ms >= ${MIN_MATCH_DURATION_MS}`;
    const byName = sql.exec(`SELECT name, COUNT(*) AS n FROM events GROUP BY name ORDER BY n DESC`).toArray();
    // Error reports also arrive from sessions outside the routine gameplay sample.
    const audience = sql.exec(
      `SELECT COUNT(DISTINCT session) AS sessions, COUNT(DISTINCT client) AS clients
         FROM events WHERE name <> 'client_error'`,
    ).toArray()[0];
    const startsByRuntime = sql.exec(
      `SELECT CASE json_extract(props, '$.runtime')
                WHEN 'desktop' THEN 'desktop' WHEN 'web' THEN 'web' ELSE 'unknown'
              END AS runtime,
              CASE WHEN json_extract(props, '$.samplePercent') BETWEEN 1 AND 100
                   THEN CAST(json_extract(props, '$.samplePercent') AS INTEGER)
              END AS samplePercent,
              COUNT(*) AS n
         FROM events WHERE name = 'session_start'
        GROUP BY runtime, samplePercent ORDER BY runtime, samplePercent`,
    ).toArray();
    const matchesByArena = sql
      .exec(
        `SELECT arena, COUNT(*) AS n, ROUND(AVG(duration_ms)) AS avgDurationMs, ROUND(AVG(kos), 2) AS avgKos
           FROM (SELECT arena, duration_ms, CAST(json_extract(props, '$.kos') AS REAL) AS kos
                   FROM events WHERE ${productEnded})
          GROUP BY arena ORDER BY n DESC`,
      )
      .toArray();
    const matchesByMode = sql
      .exec(
        `SELECT mode, COUNT(*) AS n FROM events WHERE ${productEnded} GROUP BY mode ORDER BY n DESC`,
      )
      .toArray();
    const resultSplit = sql
      .exec(`SELECT result, COUNT(*) AS n FROM events WHERE ${productEnded} GROUP BY result`)
      .toArray();
    const quitsByPhase = sql
      .exec(`SELECT phase, reason, COUNT(*) AS n FROM events WHERE name = 'player_quit' GROUP BY phase, reason ORDER BY n DESC`)
      .toArray();
    const errorsByContext = sql
      .exec(
        `SELECT COALESCE(reason, json_extract(props, '$.context')) AS context, COUNT(*) AS n
           FROM events WHERE name = 'client_error'
          GROUP BY context ORDER BY n DESC`,
      )
      .toArray();
    // * Wave A: geo + session length rollups from props / session_end (old rows lack geo).
    const byCountry = sql
      .exec(
        `SELECT json_extract(props, '$.country') AS country, COUNT(*) AS n
           FROM events
          WHERE name = 'session_start' AND json_extract(props, '$.country') IS NOT NULL
          GROUP BY country ORDER BY n DESC`,
      )
      .toArray();
    const byRegion = sql
      .exec(
        `SELECT json_extract(props, '$.country') AS country,
                json_extract(props, '$.region') AS region,
                COUNT(*) AS n
           FROM events
          WHERE name = 'session_start' AND json_extract(props, '$.region') IS NOT NULL
          GROUP BY country, region ORDER BY n DESC`,
      )
      .toArray();
    const avgSessionMs =
      sql
        .exec(
          `SELECT ROUND(AVG(duration_ms)) AS avgSessionMs
             FROM events
            WHERE name = 'session_end' AND duration_ms IS NOT NULL AND duration_ms > 0`,
        )
        .toArray()[0]?.avgSessionMs ?? null;
    const returningRow = sql
      .exec(
        `SELECT
            SUM(CASE WHEN CAST(json_extract(props, '$.returning') AS INTEGER) = 1 THEN 1 ELSE 0 END) AS ret_n,
            SUM(CASE WHEN CAST(json_extract(props, '$.returning') AS INTEGER) = 0 THEN 1 ELSE 0 END) AS first_n
           FROM events WHERE name = 'session_start'`,
      )
      .toArray()[0];
    const returningSessions = {
      returning: Number(returningRow?.ret_n ?? 0),
      first: Number(returningRow?.first_n ?? 0),
    };
    const window = sql
      .exec(`SELECT MIN(received) AS oldest, MAX(received) AS newest, COUNT(*) AS rows FROM events`)
      .toArray()[0];
    return {
      window,
      sessions: audience?.sessions ?? 0,
      clients: audience?.clients ?? 0,
      startsByRuntime,
      byName,
      matchesByArena,
      matchesByMode,
      resultSplit,
      quitsByPhase,
      errorsByContext,
      byCountry,
      byRegion,
      avgSessionMs,
      returningSessions,
    };
  }

  #list(limit: number): Record<string, unknown>[] {
    this.#ensureSchema();
    const n = Math.max(1, Math.min(1000, (limit | 0) || 100));
    return this.#ctx.storage.sql.exec(`SELECT * FROM events ORDER BY id DESC LIMIT ?`, n).toArray();
  }

  #clear(): void {
    this.#ensureSchema();
    // UPDATE does not advance SQLite's AUTOINCREMENT counter. Present the
    // latest ID to INSERT before clearing so a later session cannot reuse it.
    this.#ctx.storage.sql.exec("INSERT OR IGNORE INTO events(id) SELECT id FROM events ORDER BY id DESC LIMIT 1");
    this.#ctx.storage.sql.exec(`DELETE FROM events`);
    this.#rows = 0;
    // * Resetting the ring resets its guard too — also the lever party-do tests
    // * use to isolate, since the "v1" singleton outlives any one test.
    this.#beaconIps.clear();
  }

  // Internal-only HTTP surface — reached exclusively from the Worker fetch handler
  // (party/index.ts), which owns auth for the public /api/analytics routes.
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const denied = denyLogAdminIfConfigured(request, this.#env.ERROR_LOG_TOKEN);
    if (denied) return denied;
    if (request.method === "POST" && url.pathname === "/ingest") {
      // * SEC-BEACON-1: cap before the INSERT so a flood can't prune the ring.
      // * CAPTURE-RING-LIMIT-1: analytics POSTs run their own tighter per-IP budget
      // * (analytics events feed product aggregates; captures/errors just need depth).
      const ip = request.headers.get("cf-connecting-ip") || UNKNOWN_IP;
      if (!checkBeaconLimit(this.#beaconIps, ip, Date.now(), ANALYTICS_MAX_PER_WINDOW)) {
        return new Response(null, { status: 429 });
      }
      try {
        const body = (await request.json()) as AnalyticsBatch;
        this.#ingest(body, {
          country: request.headers.get("x-cc-country"),
          region: request.headers.get("x-cc-region"),
        });
      } catch {
        // Malformed body — drop it rather than 500 the beacon path.
      }
      return new Response(null, { status: 204 });
    }
    if (request.method === "POST" && url.pathname === "/clear") {
      this.#clear();
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/summary") {
      return jsonResponse(this.#summary());
    }
    if (url.pathname === "/list") {
      const limit = Number(url.searchParams.get("limit") ?? "100");
      const rows = this.#list(limit);
      return jsonResponse({ count: rows.length, events: rows });
    }
    return new Response("not found", { status: 404 });
  }
}
