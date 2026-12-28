// Sparse world-space cells preserve coordinates across matches without keeping every frame.
export const cellSize = 4;
export function percentile(data, fraction) {
  if (!data.length) return null;
  const a = data.slice().sort((a, b) => a - b);
  return a[Math.max(0, Math.ceil(fraction * a.length) - 1)];
}
export const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
export function counter(obj, key, n = 1) {
  obj[key] = (obj[key] ?? 0) + n;
}
export function frameStats(gaps) {
  if (!gaps.length || !gaps.every((n) => Number.isFinite(n) && n > 0))
    throw Error("No reliable animation frames");
  return {
    fps: (gaps.length * 1000) / gaps.reduce((a, b) => a + b, 0),
    p95: percentile(gaps, 0.95),
    worst: Math.max(...gaps),
    stutters: gaps.filter((x) => x >= 50).length,
    frames: gaps.length,
  };
}

export function tracker(start, local) {
  const last = [],
    movements = [],
    armed = [],
    events = [],
    heat = { traffic: {}, hits: {}, deaths: {} };
  const issues = [],
    seen = new Set();
  const slots = Array.from({ length: 4 }, (_, slot) => ({
    slot,
    bot: slot !== local,
    samples: 0,
    paused: 0,
    reversing: 0,
    slow: 0,
    targets: 0,
    playerTargets: 0,
    chase: 0,
    boosts: 0,
    aimed: 0,
    connected: 0,
    hits: 0,
    playerHits: 0,
    botHits: 0,
    kills: 0,
    deaths: 0,
    falls: 0,
    pickups: 0,
    steals: 0,
    drops: 0,
    delivered: 0,
    bankPoints: 0,
    peak: 0,
    stalls: 0,
    items: {},
  }));
  const hits = [],
    scores = [];
  let lastT = start;
  const plot = (layer, x, z) => {
    if (Number.isFinite(x) && Number.isFinite(z))
      counter(heat[layer], Math.floor(x / cellSize) + "," + Math.floor(z / cellSize));
  };
  function flag(type, t, slot, detail) {
    const key = type + "." + slot;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({ type, slot, second: Math.max(0, (t - start) / 1000), detail });
  }
  function event(e) {
    const { ch, type, t } = e;
    if (ch === "error" || type === "gpucontextlost" || type === "webgpudevicelost")
      throw Error("Runtime " + JSON.stringify(e));
    if (ch === "score" && e.delta > 0) scores.push(t);
    if (ch === "ko") {
      const victim = slots[e.victim];
      victim.deaths++;
      if (type === "kill" && slots[e.attacker]) slots[e.attacker].kills++;
      else victim.falls++;
      plot("deaths", e.fx, e.fz);
      last[e.victim] = movements[e.victim] = armed[e.victim] = null;
    }
    if (ch === "ai" && type === "stall_detected") {
      if (slots[e.slot]) slots[e.slot].stalls++;
      flag("Stalled bot", t, e.slot, e.durationMs + " ms at " + e.x + ", " + e.z);
    }
    if (ch === "night") {
      const a = slots[e.attacker ?? e.slot];
      if (!a) throw Error("No slot for " + JSON.stringify(e));
      if (type === "boost") {
        a.boosts++;
        if (e.target != null) a.aimed++;
        armed[e.slot] = { target: e.target, t };
      }
      if (type === "hit") {
        a.hits++;
        if (e.victim === local) a.playerHits++;
        else a.botHits++;
        const shot = armed[e.attacker];
        // One success at most per targeted boost, even with sustained contact.
        if (shot && shot.target === e.victim && t - shot.t <= 1500) {
          a.connected++;
          armed[e.attacker] = null;
        }
        plot("hits", e.x, e.z);
        hits.push(t);
      }
      if (type === "pickup") {
        a.pickups++;
        if (e.stolen) a.steals++;
        counter(a.items, e.item);
      }
      if (type === "drop") a.drops += e.count;
      if (type === "bank") {
        a.delivered += e.count;
        a.bankPoints += e.points;
      }
    }
    if (["night", "score", "ko", "ai"].includes(ch)) events.push({ ...e, second: (t - start) / 1000 });
  }
  function sample({ t, carts, ai, night, changes }) {
    lastT = t;
    for (const e of changes) event(e);
    for (const c of carts) {
      const { slot, x, y, z, speed } = c,
        a = slots[slot];
      if (![x, y, z, speed].every(Number.isFinite) || speed > 500)
        throw Error("Invalid physics " + JSON.stringify(c));
      if (c.respawnAtMs || c.spectator || c.shatter) {
        last[slot] = movements[slot] = null;
        continue;
      }
      if (!a.spawn) a.spawn = { x, z };
      const prev = last[slot];
      const groundSpeed = ai.npcs.find((n) => n.slot === slot)?.speed;
      a.peak = Math.max(a.peak, speed);
      if (speed > 85 && y >= -1) flag("Speed spike", t, slot, { x, y, z, speed });
      if (y > 15) flag("High launch", t, slot, { x, y, z });
      if (prev && t > prev.t && t - prev.t < 500) {
        const dx = x - prev.x,
          dz = z - prev.z,
          dt = (t - prev.t) / 1000;
        const vx = dx / dt,
          vz = dz / dt;
        if (Math.hypot(dx, dz) > Math.max(speed, prev.speed) * dt + 5)
          flag("Position jump", t, slot, { x, z, dx, dz, dt });
        if (prev.vx * vx + prev.vz * vz < -625 && Math.hypot(vx, vz) > 24)
          flag("Fast rebound", t, slot, { x, z, vx, vz });
        last[slot] = { x, y, z, speed, t, vx, vz };
      } else last[slot] = { x, y, z, speed, t };
      if (y < -1) continue;
      plot("traffic", x, z);
      for (const other of carts)
        if (
          other.slot > slot &&
          !other.respawnAtMs &&
          !other.spectator &&
          !other.shatter &&
          Math.hypot(x - other.x, y - other.y, z - other.z) < 0.65
        )
          flag("Possible cart overlap", t, slot, { other: other.slot, x, y, z });
      const bot = ai.npcs.find((n) => n.slot === slot);
      a.samples++;
      if (!bot) continue;
      const decision = night.decisions[slot];
      if (decision?.target != null) {
        a.targets++;
        if (decision.target === local) a.playerTargets++;
      }
      if (decision?.intent === "chase") a.chase++;
      if (bot.paused) a.paused++;
      if (bot.reversing) a.reversing++;
      if (groundSpeed < 1 && !bot.paused) a.slow++;
      const anchor = movements[slot];
      if (!anchor || Math.hypot(anchor.x - x, anchor.z - z) > 1.5 || bot.paused)
        movements[slot] = { x, z, t };
      else if (t - anchor.t > 6000)
        flag("Low displacement", t, slot, { x, z, seconds: (t - anchor.t) / 1000 });
    }
  }
  function finish(t = lastT) {
    const gaps = (times) => [...times, t].map((v, i) => Math.max(0, v - (times[i - 1] ?? start)) / 1000);
    const seconds = (t - start) / 1000;
    const intervals = gaps(hits).slice(1, -1);
    return {
      seconds,
      slots,
      heat,
      issues,
      events,
      hits: hits.length,
      scoreEvents: scores.length,
      perMinute: seconds > 0 ? (hits.length * 60) / seconds : 0,
      hitGap: intervals.length ? intervals.reduce((s, x) => s + x, 0) / intervals.length : null,
      quiet: Math.max(...gaps(hits)),
      drought: Math.max(...gaps(scores)),
    };
  }
  return { sample, finish, event };
}
