import { describe, expect, it } from "vitest";
import { measureHostHold } from "../../tools/lib/hostFreeze.mjs";

function sample(frames, seq, x, extra = {}) {
  return {
    latestSnapSeq: seq, hostId: "driver", loopFrames: frames, snapshotSilenceMs: 1100, holdAfterSnapGapMs: 150,
    carts: [{ slot: 1, connId: "driver", x, z: 0, renderX: x, renderZ: 0, snapX: x, snapZ: 0, ...extra }],
  };
}

describe("hostFreeze evidence", () => {
  const before = sample(20, 323, 0);
  const quiet = sample(80, 340, 13.2);
  const still = sample(100, 340, 13.2);

  it("separates in-flight motion from the held physics and rendered poses", () => {
    const result = measureHostHold(before, quiet, [still]);
    expect(result.pass).toBe(true);
    expect(result.detail).toContain("13.20m before hold");
  });

  it.each([{ z: 2 }, { renderZ: 2 }, { renderX: NaN }, { snapX: null }, { slot: 2 }])(
    "detects a transient drift, missing measurement or slot change %o", change => {
      expect(measureHostHold(before, quiet, [sample(90, 340, 13.2, change), still]).pass).toBe(false);
    },
  );

  it("cannot pass with missing bodies, stale clocks, new updates or a stalled guest", () => {
    expect(measureHostHold({ ...before, latestSnapSeq: null }, quiet, [still]).pass).toBe(false);
    expect(measureHostHold(before, { ...quiet, holdAfterSnapGapMs: null }, [still]).pass).toBe(false);
    expect(measureHostHold(before, quiet, [{ ...still, loopFrames: Infinity }]).pass).toBe(false);
    expect(measureHostHold(before, quiet, [null, still]).pass).toBe(false);
    expect(measureHostHold(before, quiet, [{ ...still, carts: [] }]).pass).toBe(false);
    expect(measureHostHold(before, { ...quiet, snapshotSilenceMs: 0 }, [still]).pass).toBe(false);
    expect(measureHostHold(before, quiet, [sample(100, 341, 13.2)]).pass).toBe(false);
    expect(measureHostHold(before, quiet, [quiet]).pass).toBe(false);
    expect(measureHostHold(before, quiet, []).pass).toBe(false);
  });
});
