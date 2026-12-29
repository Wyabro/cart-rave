// Sparse world-space cells preserve coordinates across matches without keeping every frame.
export const cellSize = 4;

// Include sub-6 m snaps while allowing travel at the faster of the two
// measured speeds. Keep the absolute threshold even on a slow frame.
export function isGuestJump({ meters, speed, prevSpeed, ms }) {
  return meters >= 6 || meters > 2 + Math.max(speed, prevSpeed) * (ms / 1000);
}
// Count only consecutive samples. A single mismatched poll can straddle a KO.
export function scoreMismatches(samples) {
  let first = null, longestMs = 0;
  const differences = [];
  for (const s of samples) {
    const slots = new Set([...Object.keys(s.host), ...Object.keys(s.guest)]);
    if ([...slots].some(k => s.host[k] !== s.guest[k])) {
      first ??= s.at;
      longestMs = Math.max(longestMs, s.at - first);
      differences.push(s);
    } else first = null;
  }
  return { differences, longestMs };
}

// Compare epoch times only. Each tab has its own performance time origin.
// A matching interval shows concurrency, not which process caused the stall.
export function compareFrameGaps(host, guest, runner) {
  const overlaps = (a, b) => Math.max(0,
    Math.min(a.atEpochMs + a.gapMs, b.atEpochMs + b.gapMs) - Math.max(a.atEpochMs, b.atEpochMs));
  const summarize = (rows, other) => rows.map(({ atEpochMs, gapMs }) => {
    const gap = { atEpochMs, gapMs };
    const peak = (list) => list.reduce((n, b) => Math.max(n, overlaps(gap, b)), 0);
    return { ...gap, peerOverlapMs: peak(other), runnerOverlapMs: peak(runner) };
  });
  return { host: summarize(host, guest), guest: summarize(guest, host), runner };
}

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

// Runs inside the private match page. Keep adjacent physics steps across polls,
// passing only maxima and unusual events back to Playwright.
export function installMotion(arena) {
  const last = [],
    impulses = [],
    fans = new Set();
  let inSuddenDeath = false;
  let rows = [],
    events = [];
  const planar = (v) => Math.hypot(v.x, v.z);
  const flipped = (a, b) => a && a.x * b.x + a.z * b.z < -625 && planar(b) > 24;
  globalThis.__nightMotion = {
    ram(cart, before, limit) {
      const after = cart.body.linvel();
      impulses[cart.slotIndex] = { before, after, limit };
    },
    fan(cart) {
      fans.add(cart.slotIndex);
    },
    step(carts, dt, world, suddenDeath = false, shapes) {
      // The host repositions tied players before the first sudden death step.
      if (suddenDeath !== inSuddenDeath) {
        last.length = 0;
        inSuddenDeath = suddenDeath;
        events.push({ ch: "motion", type: "Round layout", suddenDeath, t: performance.now() });
      }
      for (const cart of carts || []) {
        if (!cart) continue;
        const slot = cart.slotIndex,
          fan = fans.delete(slot),
          ram = impulses[slot];
        impulses[slot] = null;
        if (!cart.body || cart.respawnAtMs || cart._shatterState || cart.isSuddenDeathSpectator) {
          last[slot] = null;
          continue;
        }
        const p = cart.body.translation(),
          v = cart.body.linvel(),
          prev = last[slot];
        const speed = Math.hypot(v.x, v.y, v.z);
        const row = (rows[slot] ??= { slot, steps: 0, peak: 0, maxStep: 0 });
        const note = (type, detail) =>
          events.push({ ch: "motion", type, slot, t: performance.now(), ...p, speed, ...detail });
        if (![p.x, p.y, p.z, speed, dt].every(Number.isFinite) || speed > 500 || dt <= 0) {
          row.invalid = true;
          continue;
        }
        // Read contact manifolds only when we need evidence, after world.step.
        const evidence = () => {
          const contacts = [];
          if (cart.collider && world?.contactPairsWith) {
            world.contactPairsWith(cart.collider, (other) => {
              world.contactPair(cart.collider, other, (m) => {
                for (let i = 0; i < m.numContacts(); i++) {
                  if (m.contactDist(i) > 0.01) continue;
                  const body = other.parent();
                  contacts.push({
                    slot: carts.find((c) => c?.collider?.handle === other.handle)?.slotIndex,
                    shape: shapes?.[other.shapeType()] ?? other.shapeType(),
                    fixed: !!body?.isFixed(), center: other.translation(),
                    normal: m.normal(), gap: m.contactDist(i),
                  });
                  break;
                }
              });
            });
          }
          return { p, before: cart._preWorldLinvel && { ...cart._preWorldLinvel }, v,
            rotation: cart.body.rotation?.(), spin: cart.body.angvel?.(), contacts };
        };
        row.steps++;
        row.peak = Math.max(row.peak, speed);
        if (prev) {
          const distance = Math.hypot(p.x - prev.p.x, p.z - prev.p.z);
          const travel = dt * Math.max(planar(prev.v), planar(cart._preWorldLinvel ?? v), planar(v));
          row.maxStep = Math.max(row.maxStep, distance);
          // Allow half a metre of solver correction beyond possible travel.
          if (distance > travel + 0.5) note("Position jump", { from: prev.p, distance, travel, dt });
          if (flipped(prev.v, v)) {
            const causedByRam = ram && !flipped(prev.v, ram.before) && flipped(prev.v, ram.after);
            const step = evidence();
            const obstacle = !ram && planar(v) < planar(prev.v) && step.contacts.find((c) =>
              c.fixed && ((arena === "slickrockDivide" && c.shape === "Cylinder") ||
              (arena === "backrooms" && c.shape === "ConvexPolyhedron" &&
              Math.hypot(c.center.x, c.center.z) < 0.01)));
            note(obstacle ? "Obstacle rebound" : "Fast rebound",
              { from: prev.v, to: v, ram: causedByRam ? ram : null, step });
          }
        }
        // A fast ram is expected only when the measured horizontal impulse
        // accounts for it. Do not excuse a whole time window after a hit.
        let launch = prev?.launch;
        const fast = planar(v) > 85 && p.y >= -1;
        if (fast) {
          if (
            ram &&
            planar(ram.after) > 85 &&
            planar(ram.after) > planar(ram.before) &&
            planar(ram.after) <= ram.limit
          ) {
            launch = ram;
            if (!prev?.launch) note("Fast ram", { ram });
          }
          if (launch && (planar(v) > planar(launch.after) + 1 || flipped(launch.after, v))) launch = null;
          if (!launch && !prev?.spike) note("Speed spike", { v, ram, step: evidence() });
        } else launch = null;
        const below = p.y < -1 ? (prev?.below ?? 0) + dt : 0;
        if (below >= 5 && (prev?.below ?? 0) < 5) note("Prolonged fall", { seconds: below, step: evidence() });
        if (Math.abs(v.y) > 85 && p.y >= -1 && !(Math.abs(prev?.v.y) > 85))
          note("Vertical speed spike", { step: evidence() });

        // Keep the takeoff even when the cart travels beyond the fan before polling.
        let takeoff = prev?.takeoff;
        if (fan || (v.y > 10 && v.y > (prev?.v.y ?? 0) + 3)) {
          takeoff = { fan, step: evidence(), ram };
        } else if (v.y <= 0) takeoff = null;
        if (p.y > 15 && !(prev?.p.y > 15))
          note(takeoff?.fan && takeoff.step.v.y <= 58 ? "Fan launch" : "High launch",
            { takeoff, step: evidence() });

        const overlaps = [];
        for (let i = 0; i < slot; i++) {
          const other = last[i];
          if (!other || p.y < -1 || other.p.y < -1) continue;
          const distance = Math.hypot(p.x - other.p.x, p.y - other.p.y, p.z - other.p.z);
          if (distance >= 0.65) continue;
          overlaps.push(i);
          if (!prev?.overlaps.includes(i))
            note("Possible cart overlap", { other: i, distance, otherPosition: other.p,
              otherVelocity: other.v, step: evidence() });
        }
        last[slot] = { p, v, launch, spike: fast && !launch, below, takeoff, overlaps };
      }
    },
    drain() {
      const batch = { rows: rows.filter(Boolean), events };
      rows = [];
      events = [];
      return batch;
    },
  };
}

export function tracker(start, local) {
  const contacts = [],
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
    steps: 0,
    maxStep: 0,
    fastRams: 0,
    ramReversals: 0,
    stalls: 0,
    items: {},
  }));
  const hits = [],
    scores = [];
  let lastT = start;
  const lastAward = [];
  let occupants = 0;
  const scoring = (slot, t) => (occupants & (1 << slot)) && t - lastAward[slot] <= 3000;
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
    if (ch === "score" && e.delta > 0) {
      scores.push(t);
      lastAward[e.slot] = t;
    }
    if (ch === "ko") {
      const victim = slots[e.victim];
      victim.deaths++;
      if (type === "kill" && slots[e.attacker]) slots[e.attacker].kills++;
      else victim.falls++;
      plot("deaths", e.fx, e.fz);
      contacts[e.victim] = movements[e.victim] = armed[e.victim] = null;
    }
    if (ch === "ai" && type === "stall_detected") {
      if (scoring(e.slot, t)) {
        e = { ...e, scoringHold: true };
      } else {
        if (slots[e.slot]) slots[e.slot].stalls++;
        flag("Stalled bot", t, e.slot, e);
      }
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
        contacts[e.victim] = e;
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
    if (ch === "motion") {
      const hit = contacts[e.slot];
      if (type === "Round layout") {
        contacts.length = movements.length = armed.length = lastAward.length = 0;
      } else if (type === "Fan launch" || type === "Obstacle rebound") {
        counter(slots[e.slot], type === "Fan launch" ? "fanLaunches" : "obstacleRebounds");
      } else if (type === "Fast ram") slots[e.slot].fastRams++;
      else if (type === "Fast rebound" && e.ram && hit?.clash === false && t - hit.t <= 250)
        slots[e.slot].ramReversals++;
      else flag(type, t, e.slot, e);
    }
    if (["night", "score", "ko", "ai", "motion"].includes(ch))
      events.push({ ...e, second: (t - start) / 1000 });
  }
  function processEvents(changes, motion) {
    for (const row of motion.rows) {
      if (row.invalid) throw Error("Invalid physics step for slot " + row.slot);
      const a = slots[row.slot];
      a.steps += row.steps;
      a.peak = Math.max(a.peak, row.peak);
      a.maxStep = Math.max(a.maxStep, row.maxStep);
    }
    for (const e of [...changes, ...motion.events].sort((a, b) => a.t - b.t)) event(e);
  }
  function sample({ t, carts, ai, night, changes, motion, zone }) {
    occupants = zone?.occupantsMask ?? 0;
    lastT = t;
    processEvents(changes, motion);
    for (const c of carts) {
      const { slot, x, y, z, speed } = c,
        a = slots[slot];
      if (![x, y, z, speed].every(Number.isFinite) || speed > 500)
        throw Error("Invalid physics " + JSON.stringify(c));
      if (c.respawnAtMs || c.spectator || c.shatter) {
        movements[slot] = null;
        continue;
      }
      if (!a.spawn) a.spawn = { x, z };
      const groundSpeed = ai.npcs.find((n) => n.slot === slot)?.speed;
      a.peak = Math.max(a.peak, speed);
      if (y < -1) {
        movements[slot] = null;
        continue;
      }
      plot("traffic", x, z);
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
      if (!anchor || Math.hypot(anchor.x - x, anchor.z - z) > 1.5 || bot.paused || scoring(slot, t))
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
  return { sample, finish, event, processEvents };
}
