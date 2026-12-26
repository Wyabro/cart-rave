import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "../src/utils/storage.js";

const { createSaves, progressOnly, LOCAL_ONLY, MAX_BYTES } = createRequire(import.meta.url)("../electron/saves.cjs");

let folder;
let saves;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), "cc-saves-")); saves = createSaves(folder); });
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const saved = () => JSON.parse(readFileSync(saves.file, "utf8"));
const wins = n => ({ cartRaveStats: `{"wins":${n}}` });

describe("desktop save file", () => {
  it("keeps progress and leaves out identity and settings tied to this PC", () => {
    const all = Object.fromEntries(Object.values(STORAGE_KEYS).map(key => [key, "x"]));
    const kept = progressOnly({ ...all, unrelated: "x" });
    for (const key of ["stats", "unlocks", "walletA", "walletB", "cupSaveA", "cupSaveB", "customization",
      "challenges", "staff", "outfits", "bestScore", "username", "analytics"]) {
      expect(kept, key).toHaveProperty(STORAGE_KEYS[key]);
    }
    for (const key of ["clientId", "qualityTier", "musicVolume"]) expect(kept).not.toHaveProperty(STORAGE_KEYS[key]);
    expect(kept).not.toHaveProperty("unrelated");
  });

  it("cleanly partitions every STORAGE_KEYS entry into synced progress or LOCAL_ONLY", () => {
    const allKeys = Object.values(STORAGE_KEYS);
    const all = Object.fromEntries(allKeys.map(key => [key, "x"]));
    const kept = progressOnly(all);
    for (const key of allKeys) {
      const inLocalOnly = LOCAL_ONLY.has(key);
      const inKept = Object.hasOwn(kept, key);
      expect(inLocalOnly !== inKept, key).toBe(true);
    }
  });

  it("writes existing progress to the file on the first run", () => {
    const opened = saves.open(wins(3), null);
    expect(opened.data).toBe(null);
    expect(saved()).toMatchObject({ id: opened.id, data: wins(3) });
  });

  it("writes nothing for a brand new player", () => {
    expect(saves.open({}, null)).toEqual({ id: null, data: null, remove: [] });
    expect(readdirSync(folder)).toEqual([]);
  });

  it("does not rewrite the file when only this PC's settings changed", () => {
    const { id } = saves.open(wins(1), null);
    expect(saves.write({ ...wins(1), cartRaveVolume: "0.2" }, id)).toBe(id);
  });

  it("refuses to clobber a save file when the caller's id does not match", () => {
    const { id } = saves.open(wins(9), null);
    expect(saves.write(wins(1), null)).toBe(null);
    expect(saves.write(wins(1), "")).toBe(null);
    expect(saves.write(wins(1), "stale-id")).toBe(null);
    expect(saves.write({}, null)).toBe(null);
    expect(saved()).toMatchObject({ id, data: wins(9) });
  });

  it("normalizes empty or non-string ids to null", () => {
    const opened = saves.open({}, "");
    expect(opened).toEqual({ id: null, data: null, remove: [] });
    expect(saves.open({}, /** @type {any} */ (123))).toEqual({ id: null, data: null, remove: [] });
  });

  it("keeps newer local progress after a crash", () => {
    const { id } = saves.open(wins(1), null);
    const opened = saves.open(wins(2), id);
    expect(opened.data).toBe(null);
    expect(saved().data).toEqual(wins(2));
  });

  it("loads progress from another PC and removes what that save doesn't have", () => {
    const { id } = saves.open({ ...wins(1), cartRaveOutfits: "old", cartRaveVolume: "0.2" }, null);
    writeFileSync(saves.file, JSON.stringify({ id: "other-pc", data: wins(9) }));
    expect(saves.open({ ...wins(1), cartRaveOutfits: "old", cartRaveVolume: "0.2" }, id))
      .toEqual({ id: "other-pc", data: wins(9), remove: ["cartRaveOutfits"] });
  });

  it("keeps a copy of progress from before the save file when the cloud replaces it", () => {
    saves.open(wins(9), null);
    expect(saves.open(wins(4), null).data).toEqual(wins(9));
    const copy = readdirSync(folder).find(name => name.startsWith("progress-before-cloud-"));
    expect(JSON.parse(readFileSync(join(folder, copy), "utf8"))).toEqual(wins(4));
  });

  it("repairs a damaged file from the backup without overwriting .bak, and repairs from this PC when local exists", () => {
    const { id } = saves.open(wins(1), null);
    const next = saves.write(wins(2), id);
    const bakBefore = readFileSync(saves.file + ".bak", "utf8");

    // Damaged file on a new PC (no id) recovers from .bak and repairs progress.json atomically.
    writeFileSync(saves.file, "{ broken");
    expect(saves.open({}, null)).toEqual({ id, data: wins(1), remove: [] });
    expect(saved()).toMatchObject({ id, data: wins(1) });
    expect(readFileSync(saves.file + ".bak", "utf8")).toBe(bakBefore);

    // Damaged file with a known id but empty local storage also recovers from .bak and repairs progress.json.
    writeFileSync(saves.file, "{ broken");
    expect(saves.open({}, next)).toEqual({ id, data: wins(1), remove: [] });
    expect(saved()).toMatchObject({ id, data: wins(1) });

    // Damaged file on this PC with newer local progress repairs progress.json from localStorage.
    writeFileSync(saves.file, "{ broken");
    expect(saves.open(wins(2), next).data).toBe(null);
    expect(saved().data).toEqual(wins(2));
  });

  it("rejects malformed save structures including array save.data and array roots", () => {
    const { id } = saves.open(wins(1), null);
    saves.write(wins(2), id);

    writeFileSync(saves.file, JSON.stringify({ id: "bad", data: ["cartRaveStats"] }));
    expect(saves.open({}, null)).toEqual({ id, data: wins(1), remove: [] });

    writeFileSync(saves.file, JSON.stringify(["not", "an", "object"]));
    expect(saves.open({}, null)).toEqual({ id, data: wins(1), remove: [] });

    writeFileSync(saves.file, "null");
    expect(saves.open({}, null)).toEqual({ id, data: wins(1), remove: [] });
  });

  it("rejects save files and writes that exceed MAX_BYTES", () => {
    const { id } = saves.open(wins(1), null);
    const next = saves.write(wins(2), id);
    const huge = "x".repeat(MAX_BYTES + 16);
    expect(saves.write({ cartRaveStats: huge }, next)).toBe(null);
    expect(saved().data).toEqual(wins(2));

    // Oversized file on disk is rejected by statSync before reading and falls back to .bak.
    writeFileSync(saves.file, JSON.stringify({ id: "huge", data: { cartRaveStats: huge } }));
    expect(saves.open({}, null)).toEqual({ id, data: wins(1), remove: [] });
  });

  it("ignores prototype keys in progressOnly and uses Object.hasOwn for removals", () => {
    const protoKey = "cartRaveProtoTestKey";
    Object.defineProperty(Object.prototype, protoKey, {
      value: "inherited",
      configurable: true,
      writable: true,
    });
    try {
      const { id } = saves.open({ [protoKey]: "local", ...wins(1) }, null);
      writeFileSync(saves.file, JSON.stringify({ id: "other-pc", data: wins(5) }));
      const opened = saves.open({ [protoKey]: "local", ...wins(1) }, id);
      expect(opened).toEqual({ id: "other-pc", data: wins(5), remove: [protoKey] });
      expect(progressOnly(JSON.parse('{"__proto__":{"polluted":"1"},"constructor":"x","cartRaveStats":"ok"}')))
        .toEqual({ cartRaveStats: "ok" });
    } finally {
      delete /** @type {any} */ (Object.prototype)[protoKey];
    }
  });

  it("reports a failed write so the page tries again", () => {
    writeFileSync(join(folder, "saves"), "a file where the folder should be");
    expect(saves.write(wins(1), null)).toBe(null);
  });

  it("registers save:flush in preload even if save:open fails", () => {
    const preload = readFileSync("electron/preload.cjs", "utf8");
    const catchIdx = preload.indexOf("} catch (error) {");
    const flushIdx = preload.indexOf('ipcRenderer.on("save:flush"');
    expect(catchIdx).toBeGreaterThan(-1);
    expect(flushIdx).toBeGreaterThan(catchIdx);
    expect(preload.slice(flushIdx)).toContain('ipcRenderer.send("save:flushed")');
  });
});
