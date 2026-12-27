import * as fc from "fast-check";
import { afterEach, expect, it, vi } from "vitest";
import { loadCupSave, saveCup } from "../../src/progression/cupSave.js";

const valid = data => Number.isSafeInteger(data?.attempt);
const writes = fc.array(fc.constantFrom("save", "stale", "quota", "truncated"), { minLength: 1, maxLength: 24 });

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("retains the last successful Cup revision across failed writes and stale retries", () => {
  const write = localStorage.setItem.bind(localStorage);
  const writer = vi.spyOn(localStorage, "setItem");

  fc.assert(fc.property(writes, actions => {
    localStorage.clear();
    writer.mockReset().mockImplementation(write);
    let data = { attempt: 0 };
    let revision = 1;
    let status = "ok";
    expect(saveCup(data, valid, 0)).toBe(true);

    for (const [index, action] of actions.entries()) {
      if (action === "quota") writer.mockImplementationOnce(() => { throw Error("quota"); });
      if (action === "truncated") writer.mockImplementationOnce((key, raw) => write(key, raw.slice(0, -1)));
      const next = { attempt: index + 1 };
      const expectedRevision = action === "stale" ? revision - 1 : revision;
      expect(saveCup(next, valid, expectedRevision)).toBe(action === "save");
      if (action === "save") {
        revision++;
        data = next;
        status = "ok";
      } else if (action === "truncated") {
        status = "recovered";
      }
      expect(loadCupSave(valid)).toEqual({ revision, data, status, savedAt: expect.any(Number) });
    }
  }), { numRuns: 100, seed: 2601 });
});
