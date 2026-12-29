import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { localCapture } from "./shared.mjs";
import { arenas, difficulties, idOf, matrix, schedule, smoke } from "./plan.mjs";
import { compare, dashboard } from "./report.mjs";
import { tracker, frameStats, installMotion, isGuestJump, scoreMismatches, compareFrameGaps } from "./metrics.mjs";

test("preserve compressed and plain local diagnostic captures without accepting paths from the label", () => {
  const json = JSON.stringify({ events: [{ type: "host_send_gap", gapMs: 1341 }] });
  const body = gzipSync(json).toString("base64");
  assert.deepEqual(localCapture({ label: "auto-net-../host", encoding: "gzip-base64", body }, 3), {
    kind: "net", name: "capture-net-3.json", json,
  });
  assert.equal(localCapture({ label: "auto-assert-podium", body: json }, 4).kind, "assert");
  assert.throws(() => localCapture({ body: "invalid" }, 5));
});

test("eight hour deadlines and complete supported Solo combinations", () => {
  const p = schedule("full", 480);
  assert.deepEqual(
    p.map((s) => s.until / 60000),
    [180, 270, 330, 390, 450, 480],
  );
  assert.equal(schedule("full", 60).at(-1).until, 3600000);
  assert.equal(new Set(matrix.map(idOf)).size, 39);
  for (const a of arenas)
    for (const difficulty of difficulties) {
      assert.deepEqual(
        matrix
          .filter((m) => m.arena === a && m.difficulty === difficulty)
          .map((m) => m.rules)
          .sort(),
        ["classic", "blueLightSpecial", ...(a === "classicRecord" ? ["checkoutRush"] : [])].sort(),
      );
    }
  assert.deepEqual(new Set(smoke.map((s) => s.kind)), new Set(p.flatMap((s) => s.jobs.map((j) => j.kind))));
  assert.equal(smoke.filter((s) => s.kind === "replay").length, 4);
  assert.equal(schedule("reference")[0].jobs.length, arenas.length);
});

test("launcher durations keep all six workloads and rotate stress inputs early", () => {
  for (const hours of [2, 4, 6, 8]) {
    const plan = schedule("full", hours * 60);
    assert.deepEqual(
      plan.map((p) => p.until / 60000),
      [180, 270, 330, 390, 450, 480].map((m) => (m * hours) / 8),
    );
    assert.deepEqual(
      plan[1].jobs.slice(0, 3).map((j) => j.pattern),
      ["hop", "slalom", "reverse"],
    );
    assert.equal(new Set(plan[1].jobs.map(idOf)).size, arenas.length * 3);
    assert.equal(plan[3].jobs[1].earlySkip, true);
    assert.ok(plan[0].jobs.every((j) => j.pattern === "adaptive"));
    assert.ok(plan[1].jobs.every((j) => j.pattern !== "adaptive"));
  }
});

test("Friends rotates arenas, delay and driving within the original budget", () => {
  const jobs = schedule("full", 480)[4].jobs;
  assert.equal(new Set(jobs.map(idOf)).size, 24);
  assert.deepEqual(new Set(jobs.slice(0, 6).map(j => j.arena)), new Set(arenas));
  assert.deepEqual(new Set(jobs.slice(0, 4).map(j => j.delay)), new Set([0, 50, 100, 75]));
  for (const arena of arenas) {
    const runs = jobs.filter(j => j.arena === arena);
    assert.deepEqual(runs.filter(j => !j.variation).map(j => j.delay).sort((a,b) => a-b), [0, 50, 100]);
    assert.ok(runs.some(j => j.delay === 75 && j.variation === 50));
  }
  assert.deepEqual(new Set(jobs.map(j => j.pattern)), new Set(["hop", "reverse", "slalom"]));
});

test("flag all three Sundial snaps even below six metres and allow ordinary travel", () => {
  for (const [meters, ms, prevSpeed, speed] of [[5.27, 5, 23, 28], [5.88, 5, 22, 81], [5.70, 6, 27, 27]]) {
    assert.ok(isGuestJump({ meters, ms, prevSpeed, speed }));
  }
  assert.ok(!isGuestJump({ meters: 3, ms: 40, speed: 1, prevSpeed: 80 }));
  assert.ok(!isGuestJump({ meters: 3, ms: 40, speed: 80, prevSpeed: 1 }));
  assert.ok(isGuestJump({ meters: 6, ms: 100, speed: 80, prevSpeed: 1 }));
});

test("score differences include guest-only slots and end at a matching sample", () => {
  const scores = [1, 2, 0, 1, 1, 1].map((value, i) => ({
    at: 1000 * i, host: { a: 0 }, guest: value ? { a: 0, b: value } : { a: 0 },
  }));
  const result = scoreMismatches(scores);
  assert.equal(result.longestMs, 2000);
  assert.equal(result.differences.length, 5);
});

test("compare frame intervals across tabs without counting adjacent gaps twice", () => {
  const gaps = compareFrameGaps(
    [{ atEpochMs: 1000, gapMs: 186 }, { atEpochMs: 1197, gapMs: 100 }],
    [{ atEpochMs: 1043, gapMs: 154 }], [{ atEpochMs: 980, gapMs: 65 }]);
  assert.deepEqual(gaps.host.map(g => g.peerOverlapMs), [143, 0]);
  assert.equal(gaps.guest[0].peerOverlapMs, 143);
  assert.equal(gaps.host[0].runnerOverlapMs, 45);
  assert.equal(gaps.guest[0].runnerOverlapMs, 2);
});

function scenario() {
  // Playwright serializes installMotion into the page without module bindings.
  const context = { performance: { now: () => 100 } };
  runInNewContext(`(${installMotion.toString()})()`, context);
  const probe = context.__nightMotion,
    data = tracker(0, 1);
  const velocity = (x) => ({ x, y: 0, z: 0 });
  function step(x, vx, { ramFrom, respawnAtMs } = {}) {
    const cart = {
      slotIndex: 0,
      respawnAtMs,
      body: { translation: () => velocity(x), linvel: () => velocity(vx) },
    };
    if (ramFrom != null) probe.ram(cart, velocity(ramFrom), 110);
    probe.step([cart], 0.01);
  }
  const flush = (changes = []) => data.processEvents(changes, probe.drain());
  return { step, flush, finish: () => data.finish(200) };
}

test("continuous travel through a short ram stays visible without a false jump", () => {
  const { step, flush, finish } = scenario();
  step(0, -30);
  flush();
  step(1, 100, { ramFrom: -30 });
  for (let i = 2; i <= 14; i++) step(i, 100);
  step(14, 0);
  flush([{ ch: "night", type: "hit", t: 90, attacker: 1, victim: 0, clash: false }]);
  const { issues, slots } = finish();
  assert.deepEqual(issues, []);
  assert.equal(slots[0].peak, 100);
  assert.equal(slots[0].maxStep, 1);
  assert.equal(slots[0].fastRams, 1);
  assert.equal(slots[0].ramReversals, 1);
  assert.equal(slots[0].steps, 16);
});

test("unexplained speeds, over-limit rams, real jumps and head-on reversals still surface", () => {
  for (const [vx, ramFrom] of [
    [96, undefined],
    [120, 0],
  ]) {
    const { step, flush, finish } = scenario();
    step(0, 0);
    flush();
    step(15, vx, { ramFrom });
    step(200, 0, { respawnAtMs: 1 });
    step(-100, 0);
    flush();
    assert.deepEqual(
      finish().issues.map((i) => i.type),
      ["Position jump", "Speed spike"],
    );
  }
  const { step, flush, finish } = scenario();
  step(0, -30);
  step(0.4, 40, { ramFrom: -30 });
  flush([{ ch: "night", type: "hit", t: 50, attacker: 1, victim: 0, clash: true }]);
  assert.equal(finish().issues[0].type, "Fast rebound");
  assert.equal(finish().slots[0].ramReversals, 0);
  step(NaN, 0);
  assert.throws(() => flush(), /Invalid physics/);
});

function matchProbe(arena = "rooftop") {
  const context = { performance: { now: () => 100 } };
  runInNewContext(`(${installMotion.toString()})("${arena}")`, context);
  const probe = context.__nightMotion;
  const cart = (slotIndex, x, y = 0, vx = 0, vy = 0) => ({
    slotIndex,
    collider: { handle: slotIndex },
    body: {
      translation: () => ({ x, y, z: 0 }),
      linvel: () => ({ x: vx, y: vy, z: 0 }),
    },
  });
  const data = tracker(0, 0);
  const finish = () => {
    data.processEvents([], probe.drain());
    return data.finish();
  };
  return { probe, cart, finish };
}

test("layout changes reset motion once, then the next real jump still counts", () => {
  const { probe, cart, finish } = matchProbe();
  probe.step([cart(0, 0)], 1 / 60);
  probe.step([cart(0, 30)], 1 / 60, null, true);
  probe.step([cart(0, 2)], 1 / 60, null, true);
  const result = finish();
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].detail.from.x, 30);
});

test("horizontal speed excludes height but keeps unaccounted acceleration", () => {
  const { probe, cart, finish } = matchProbe();
  probe.step([cart(0, 0, 2, 83, 22)], 1 / 60);
  const c = cart(0, 1, 2, 89, 23);
  probe.ram(c, { x: 15, y: 0, z: 0 }, 110);
  probe.step([cart(0, 1, 2, 94, 23)], 1 / 60);
  const result = finish();
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].detail.step.v.x, 94);
});

test("only an observed fan impulse explains a high launch", () => {
  const { probe, cart, finish } = matchProbe();
  const fan = cart(0, 0, 1, 0, 56);
  probe.fan(fan);
  probe.step([fan, cart(1, 3, 1, 0, 32)], 1 / 60);
  probe.step([cart(0, 0, 16, 0, 38), cart(1, 3, 16, 0, 14)], 1 / 60);
  const result = finish();
  assert.equal(result.slots[0].fanLaunches, 1);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].detail.takeoff.step.v.y, 32);
});

test("extended falls include moving carts, but a respawn clears the timer", () => {
  const { probe, cart, finish } = matchProbe();
  for (let k = 0; k < 330; k++)
    probe.step([cart(0, k / 10, -19, 6), { ...cart(1, 40, -10), respawnAtMs: k === 180 ? 1 : null }], 1 / 60);
  const { issues } = finish();
  assert.equal(issues.length, 1);
  assert.equal(issues[0].type, "Prolonged fall");
  assert.equal(issues[0].detail.y, -19);
});

test("one-step overlap records both poses before the next browser sample", () => {
  const { probe, cart, finish } = matchProbe();
  probe.step([cart(0, 0), cart(1, .4, 0, 62)], 1 / 60);
  probe.step([cart(0, 0), cart(1, 1.3, 0, 62)], 1 / 60);
  const { issues } = finish();
  assert.equal(issues.length, 1);
  assert.equal(issues[0].detail.distance, .4);
  assert.equal(issues[0].detail.otherPosition.x, 0);
});

test("a scoring zone hold stays in the event log and cannot mask a later stall", () => {
  const data = tracker(0, 0);
  const sample = (t) => data.sample({
    t, zone: { occupantsMask: 2 }, changes: [{ ch: "ai", type: "stall_detected", t, slot: 1 }],
    carts: [{ slot: 1, x: 0, y: 0, z: 0, speed: 0 }], ai: { npcs: [{ slot: 1, speed: 0 }] },
    motion: { rows: [], events: [] }, night: { decisions: [] },
  });
  for (const t of [3000, 5500, 8000, 10500]) {
    data.event({ ch: "score", slot: 1, t: t - 1, delta: 1 });
    sample(t);
  }
  assert.equal(data.finish().issues.length, 0);
  sample(18000);
  const result = data.finish();
  assert.deepEqual(result.issues.map(i => i.type), ["Stalled bot", "Low displacement"]);
  assert.equal(result.events.filter(e => e.scoringHold).length, 4);
});

test("only a measured fixed obstacle contact explains a slower reversal", () => {
  for (const gap of [0.2, -0.01]) {
    const { probe, cart, finish } = matchProbe("slickrockDivide");
    const world = {
      contactPairsWith: (_, cb) => cb({ shapeType: () => 2, parent: () => ({ isFixed: () => true }),
        translation: () => ({ x: 11, z: 8 }) }),
      contactPair: (_, other, cb) => cb({ numContacts: () => 1, contactDist: () => gap, normal: () => ({ x: 1 }) }),
    };
    probe.step([cart(0, 10, 0, 80)], 1 / 60);
    probe.step([cart(0, 10, 0, -50)], 1 / 60, world, false, { 2: "Cylinder" });
    const result = finish();
    assert.equal(result.issues.length, gap > 0 ? 1 : 0);
    assert.equal(result.slots[0].obstacleRebounds ?? 0, gap > 0 ? 0 : 1);
  }
});

test("events preserve slot zero, targeted boost accuracy and scoring gaps", () => {
  const t = tracker(1000, 0);
  const add = (time, type, fields, ch = "night") => t.event({ type, t: time, ch, ...fields });
  add(1200, "boost", { slot: 1, target: 0 });
  for (const time of [1500, 2500]) add(time, "hit", { attacker: 1, victim: 0, x: -1, z: 5 });
  add(3000, "kill", { attacker: 1, victim: 0, fx: 0, fz: 0 }, "ko");
  add(3100, "change", { slot: 1, delta: 1 }, "score");
  add(3400, "pickup", { slot: 0, stolen: true, item: "bag" });
  add(4000, "bank", { slot: 0, count: 1, points: 3 });
  add(5000, "boost", { slot: 1, target: 0 });
  add(7000, "hit", { attacker: 1, victim: 0, x: 7, z: -5 });
  const m = t.finish(8000);
  assert.equal(m.slots[1].aimed, 2);
  assert.equal(m.slots[1].connected, 1);
  assert.equal(m.slots[1].playerHits, 3);
  assert.equal(m.slots[0].deaths, 1);
  assert.equal(m.slots[0].bankPoints, 3);
  assert.equal(m.slots[0].steals, 1);
  assert.deepEqual(m.heat.hits, { "-1,1": 2, "1,-2": 1 });
  assert.equal(m.heat.deaths["0,0"], 1);
  assert.equal(m.quiet, 4.5);
  assert.equal(m.drought, 4.9);
  assert.equal(m.hitGap, 2.75);
});
test("respawns are not clipping, invalid bodies and shader failures fail loudly", () => {
  const t = tracker(0, 0);
  const read = (x, respawnAtMs = 0) =>
    t.sample({
      t: 100,
      carts: [{ slot: 0, x, y: 0, z: 0, speed: 10, respawnAtMs }],
      ai: { npcs: [] },
      night: { decisions: [] },
      motion: { rows: [], events: [] },
      changes: [],
    });
  read(0);
  read(-400, 10);
  read(10);
  assert.equal(t.finish().issues.length, 0);
  assert.throws(() => read(NaN), /Invalid physics/);
  assert.throws(() => t.event({ ch: "error", type: "fatal" }), /Runtime/);
  assert.throws(() => t.event({ ch: "perf", type: "gpucontextlost" }), /Runtime/);
  assert.equal(frameStats([10, 10, 60]).stutters, 1);
  assert.throws(() => frameStats([]));
});

const sample = (fps, heap) => ({
  spec: { kind: "performance", arena: "classicRecord", rules: "classic", difficulty: "hard" },
  samples: [{ cycle: 1, at: 300, arena: "classicRecord", perf: { fps, heap, p95: 18 } }],
  start: 100,
  end: 400,
  folder: "0001-performance",
  files: ["case.log"],
});
test("compare only matching work, ignore short measurements", () => {
  const a = sample(100, 25),
    b = sample(71, 45);
  assert.equal(compare([b], [a])[0].warnings.length, 2);
  assert.deepEqual(compare([{ ...b, spec: { ...b.spec, quick: 1 } }], [a]), []);
  assert.deepEqual(compare([{ ...b, spec: { ...b.spec, arena: "backrooms" } }], [a]), []);
});
test("report is standalone, escapes text and renders empty, failed and successful cases", () => {
  const meta = { mode: "full", head: "abc123", start: 0, updated: 500, comparison: [] };
  const nodes = {};
  const document = { getElementById: (id) => (nodes[id] ??= { value: "", innerHTML: "" }) };
  const draw = (jobs) => {
    const html = dashboard(meta, jobs);
    assert.equal(html.split("</script>").length, 2);
    runInNewContext(html.split("<script>")[1].split("</script>")[0], { document }, { timeout: 2000 });
  };
  draw([]);
  draw([sample(100, 25), { ...sample(0, 25), failure: "</script><b>failure" }]);
  assert.match(nodes.triage.innerHTML, /&lt;\/script&gt;/);
  assert.match(nodes.perf.innerHTML, /100.0/);
  assert.match(nodes.cases.innerHTML, /0001-performance/);
  const slow = sample(76, 30);
  Object.assign(slow.samples[0].perf, { worst: 141, gaps100: 1, trace: "frames-1.json" });
  const room = {
    ...sample(0, 0),
    folder: "0002-friends",
    spec: { kind: "friends", delay: 50 },
    samples: [
      {
        arena: "zanzibar",
        delay: 50,
        reconcileTeleports: 2,
        launchCatchups: 2,
        maxDisplayStepM: 1.42,
        untraced: 0,
      },
    ],
  };
  draw([slow, room]);
  assert.match(nodes.perf.innerHTML, /0001-performance\/frames-1.json/);
  assert.match(nodes.network.innerHTML, /0002-friends\/corrections.json/);
  assert.match(nodes.network.innerHTML, /1.42/);
  assert.match(nodes.triage.innerHTML, /Frame gap/);
  assert.doesNotMatch(nodes.triage.innerHTML, /Guest correction/);
  room.samples[0].launchCatchups = 1;
  draw([room]);
  assert.match(nodes.triage.innerHTML, /Guest correction/);
  room.samples[0].burstCatchups = 1;
  draw([room]);
  assert.doesNotMatch(nodes.triage.innerHTML, /Guest correction/);
  Object.assign(room.samples[0], { burstCatchups: 0, replayCatchups: 1, maxDisplayStepM: 5.27 });
  draw([room]);
  assert.doesNotMatch(nodes.triage.innerHTML, /Guest correction/);
  room.samples[0].longestScoreMismatchMs = 2000;
  draw([room]);
  assert.match(nodes.triage.innerHTML, /Score disagreement/);
  room.samples[0].displayJumps = 1;
  draw([room]);
  assert.match(nodes.triage.innerHTML, /1 flagged display steps/);
  room.samples[0].maxDisplayStepM = 7.25;
  room.samples[0].sharedHostGaps = 1;
  room.samples[0].hostFrames = { trace: "frames-host.json", worst: 1341 };
  room.files.push("capture-net-3.json");
  draw([room]);
  assert.match(nodes.triage.innerHTML, /7.25 m largest display step/);
  assert.match(nodes.triage.innerHTML, /0002-friends\/capture-net-3.json/);
  assert.match(nodes.network.innerHTML, /0002-friends\/frames-host.json/);
  assert.match(nodes.network.innerHTML, /0002-friends\/corrections.json">1<\/a>/);
});
test("QA build is separate and leaves existing output directories intact", () => {
  const plugin = readFileSync(new URL("./build.mjs", import.meta.url), "utf8");
  assert.match(plugin, /emptyOutDir:\s*false/);
  assert.doesNotMatch(readFileSync("vite.config.js", "utf8"), /night-probes/);
});
