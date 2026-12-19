import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCupSave, saveCup } from "../../src/progression/cupSave.js";
import { STORAGE_KEYS, storageGet } from "../../src/utils/storage.js";

const { cupSaveA, cupSaveB } = STORAGE_KEYS;
const snapshot = (attempt) => ({ run: { attempt }, memories: { complaints: attempt } });
const valid = (value) => Number.isSafeInteger(value?.run?.attempt) &&
  Number.isSafeInteger(value?.memories?.complaints);

describe("Solo championship saves", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads the latest complete snapshot and leaves existing progress unchanged", () => {
    const legacy = [STORAGE_KEYS.stats, STORAGE_KEYS.customization, STORAGE_KEYS.unlocks];
    for (const key of legacy) localStorage.setItem(key, "existing");
    expect(loadCupSave(valid)).toMatchObject({ data: null, status: "empty" });
    for (let i = 1; i <= 3; i++) {
      const data = snapshot(i);
      expect(saveCup(data, valid)).toBe(true);
      data.memories.complaints = 9;
      expect(loadCupSave(valid)).toMatchObject({ data: snapshot(i), status: "ok" });
    }
    for (const key of legacy) expect(localStorage.getItem(key)).toBe("existing");
  });

  it.each([
    '{"version":1,',
    JSON.stringify({ version: 1, revision: 2, data: { run: { attempt: 2 } } }),
    JSON.stringify({ version: 1, revision: 1.5, data: snapshot(2) }),
  ])("recovers the older generation and replaces only the damaged slot (%s)", (broken) => {
    saveCup(snapshot(1), valid);
    const intact = localStorage.getItem(cupSaveA);
    localStorage.setItem(cupSaveB, broken);
    expect(loadCupSave(valid)).toMatchObject({ data: snapshot(1), status: "recovered" });
    expect(saveCup(snapshot(3), valid)).toBe(true);
    expect(localStorage.getItem(cupSaveA)).toBe(intact);
    expect(loadCupSave(valid)).toMatchObject({ data: snapshot(3), status: "ok" });
  });

  it("reports damage when neither generation is usable", () => {
    localStorage.setItem(cupSaveA, "null");
    localStorage.setItem(cupSaveB, "{");
    expect(loadCupSave(valid)).toMatchObject({ data: null, status: "invalid" });
  });

  it("protects future formats even when this client can read the other slot", () => {
    saveCup(snapshot(1), valid);
    const future = JSON.stringify({ version: 3, content: "unknown" });
    localStorage.setItem(cupSaveB, future);
    expect(loadCupSave(valid)).toMatchObject({ data: null, status: "newer" });
    expect(saveCup(snapshot(3), valid)).toBe(false);
    expect(localStorage.getItem(cupSaveB)).toBe(future);
  });

  it("keeps the last successful generation on quota errors and truncated writes", () => {
    saveCup(snapshot(1), valid);
    saveCup(snapshot(2), valid);
    const put = localStorage.setItem.bind(localStorage);
    const writer = vi.spyOn(localStorage, "setItem");
    writer.mockImplementationOnce(() => { throw new Error("quota"); });
    expect(saveCup(snapshot(3), valid)).toBe(false);
    expect(loadCupSave(valid)).toMatchObject({ data: snapshot(2), status: "ok" });
    writer.mockImplementationOnce((key, raw) => put(key, raw.slice(0, -1)));
    expect(saveCup(snapshot(3), valid)).toBe(false);
    expect(loadCupSave(valid)).toMatchObject({ data: snapshot(2), status: "recovered" });
  });

  it("does not mistake a blocked read for a new player", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem() { throw new Error("denied"); }, setItem });
    expect(storageGet(STORAGE_KEYS.stats, "fallback")).toBe("fallback");
    expect(loadCupSave(valid)).toMatchObject({ data: null, status: "unavailable" });
    expect(saveCup(snapshot(1), valid)).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("rejects invalid and unserializable input before touching either slot", () => {
    const cyclic = snapshot(1);
    cyclic.self = cyclic;
    expect(saveCup({}, valid)).toBe(false);
    expect(saveCup(cyclic, valid)).toBe(false);
    expect(saveCup({ ...snapshot(1), toJSON: () => null }, valid)).toBe(false);
    expect(loadCupSave(valid).status).toBe("empty");
  });
});
