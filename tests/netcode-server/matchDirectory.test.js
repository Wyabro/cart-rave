import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { HOLD_MS, RoomDirectory } from "../../party/matchDirectory.ts";

describe("Quickplay directory renewals", () => {
  function directory(onTestFinished) {
    const db = new DatabaseSync(":memory:");
    onTestFinished(() => db.close());
    const rooms = new RoomDirectory({
      exec(query, ...args) {
        const rows = db.prepare(query).all(...args);
        return { toArray: () => rows };
      },
    });
    return { rooms, db };
  }

  it("renews an existing room in place and expires it based on its latest report", ({ onTestFinished }) => {
    const { rooms, db } = directory(onTestFinished);
    const name = "quickplayNA00001";
    rooms.report(name, 4, 4, 0);
    const row = db.prepare("SELECT rowid AS id FROM rooms WHERE name = ?");
    const initial = row.get(name);
    rooms.report(name, 4, 4, 45_000, true);
    expect(row.get(name)).toEqual(initial);
    expect(rooms.count(120_000)).toBe(4);
    expect(rooms.count(165_000)).toBe(0);
    rooms.prune(165_000);
    expect(row.get(name)).toBeUndefined();
  });

  it("repairs missing and stale listings on the next full renewal", ({ onTestFinished }) => {
    const { rooms } = directory(onTestFinished);
    const name = "quickplayNA00002";
    rooms.report(name, 4, 4, 100, true);
    expect(rooms.count(100)).toBe(4);
    rooms.report(name, 2, 2, 200);
    rooms.report(name, 4, 4, 300, true);
    expect(rooms.count(300)).toBe(4);
    expect(rooms.reserve("NA", 300)).not.toBe(name);
  });

  it("updates holds, vacancy and counts immediately when a room changes", ({ onTestFinished }) => {
    const { rooms } = directory(onTestFinished);
    const name = rooms.reserve("NA", 0);
    expect(rooms.count(0)).toBe(0);
    rooms.report(name, 4, 3, 1000);
    expect(rooms.count(1000)).toBe(3);
    expect(rooms.reserve("NA", HOLD_MS)).not.toBe(name);
    expect(rooms.reserve("NA", HOLD_MS + 1000)).toBe(name);
    rooms.report(name, 4, 4, HOLD_MS + 1001);
    expect(rooms.count(HOLD_MS + 1001)).toBe(4);
    rooms.report(name, 0, 0, HOLD_MS + 1002);
    expect(rooms.count(HOLD_MS + 1002)).toBe(0);
  });
});
