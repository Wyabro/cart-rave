import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const levels = process.argv.slice(2);
if (!levels.length) levels.push("classicRecord", "backrooms", "lastCheckout", "rooftop", "zanzibar", "slickrockDivide");
const summary = [];
for (const level of levels) {
  const rows = JSON.parse(readFileSync(".diag-captures/grip-" + level + ".json", "utf8"));
  assert.equal(rows.length, 450, level);
  const baseline = rows.filter(r => r.grip === 1);
  assert.equal(baseline.length, 90);
  for (const grip of [1, .9, .8, .65, "local"]) {
    const trial = rows.filter(r => r.grip === grip);
    assert.equal(trial.length, baseline.length);
    const result = { level, grip, falls: 0, added: 0, saved: 0, attackerChanges: 0, travel: 0, rise: 0 };
    let count = 0;
    trial.forEach((r, i) => {
      const b = baseline[i];
      for (const k of ["level", "lane", "gap", "swap", "recovery", "type", "hit", "impact", "charged"])
        assert.equal(r[k], b[k], level + " " + i + " " + k);
      if (!r.charged || grip === "local") {
        const reference = grip === "local" && level === "classicRecord" ? rows.filter(t => t.grip === .65)[i] : b;
        assert.deepEqual(r, { ...reference, grip });
      }
      if (!r.charged) return;
      if (r.out) result.falls++;
      if (r.out && !b.out) result.added++;
      if (!r.out && b.out) result.saved++;
      if (r.attackerOut !== b.attackerOut) result.attackerChanges++;
      if (r.gap === 12 && r.recovery === "coast") {
        count++;
        result.travel += r.dx;
        result.rise += r.lift;
      }
    });
    assert.equal(count, 4);
    result.travel = +(result.travel / count).toFixed(3);
    result.rise = +(result.rise / count).toFixed(3);
    summary.push(result);
  }
}
console.table(summary);
