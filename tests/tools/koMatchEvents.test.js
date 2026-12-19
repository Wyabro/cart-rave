import { describe, it, expect } from "vitest";
import { runInNewContext } from "node:vm";
import { createLifeEventTracker } from "../../scripts/lib/koMatchEvents.mjs";

describe("KO match life event tracking", () => {
  it("records one fall and one return per life without duplicate transitions", () => {
    const rec = { falls: [], respawns: [] };
    const track = createLifeEventTracker(rec);
    const cart = { body: {}, slotIndex: 2, respawnAtMs: null };

    track([null, cart], 1000);
    expect(rec).toEqual({ falls: [], respawns: [] });

    cart.respawnAtMs = 1500;
    track([cart], 1100);
    track([cart], 1200);
    expect(rec.falls).toEqual([[1100, 2]]);

    cart.respawnAtMs = null;
    track([cart], 1300);
    track([cart], 1400);
    expect(rec.respawns).toEqual([[1300, 2]]);

    cart.respawnAtMs = 1600;
    track([cart], 1500);
    expect(rec.falls).toEqual([[1100, 2], [1500, 2]]);
  });

  it("executes the serialized source used by the recorder", () => {
    const context = { window: {} };
    runInNewContext(`window.createLifeEventTracker=${createLifeEventTracker.toString()};`, context);
    const rec = { falls: [], respawns: [] };
    const track = context.window.createLifeEventTracker(rec);
    const cart = { body: {}, slotIndex: 1, respawnAtMs: 100 };

    track([cart], 50);
    cart.respawnAtMs = null;
    track([cart], 60);

    expect(JSON.parse(JSON.stringify(rec))).toEqual({ falls: [[50, 1]], respawns: [[60, 1]] });
  });

  it("requires both life event logs", () => {
    expect(() => createLifeEventTracker({})).toThrow("Life event logs are required");
  });
});
