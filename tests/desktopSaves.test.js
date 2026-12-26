import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "../src/utils/storage.js";

const { createSaves, progressOnly } = createRequire(import.meta.url)("../electron/saves.cjs");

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

  it("repairs a damaged file from this PC, or from the backup on a new one", () => {
    const { id } = saves.open(wins(1), null);
    const next = saves.write(wins(2), id);
    writeFileSync(saves.file, "{ broken");
    expect(saves.open({}, null).data).toEqual(wins(1));
    expect(saves.open(wins(2), next).data).toBe(null);
    expect(saved().data).toEqual(wins(2));
  });

  it("reports a failed write so the page tries again", () => {
    writeFileSync(join(folder, "saves"), "a file where the folder should be");
    expect(saves.write(wins(1), null)).toBe(null);
  });
});
