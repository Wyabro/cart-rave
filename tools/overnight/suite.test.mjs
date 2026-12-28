import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { arenas, difficulties, idOf, matrix, schedule, smoke } from "./plan.mjs";
import { compare, dashboard } from "./report.mjs";
import { tracker, frameStats } from "./metrics.mjs";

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
});
test("QA build is separate and leaves existing output directories intact", () => {
  const plugin = readFileSync(new URL("./build.mjs", import.meta.url), "utf8");
  assert.match(plugin, /emptyOutDir:\s*false/);
  assert.doesNotMatch(readFileSync("vite.config.js", "utf8"), /night-probes/);
});
