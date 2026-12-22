import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { raveMusicFrame, sampleRaveFrame } from "../../src/music/raveSync.js";

describe("Cart Rave and Night Shift music sync", () => {
  it.each([["music", 3918], ["song2", 3839], ["nightshift", 5864], ["nightshift2", 5338]])("follows %s through seeks and track end", (name, frames) => {
    const data = readFileSync("src/music/" + name + ".bin");
    expect(data.length).toBe(frames * 28);
    const first = sampleRaveFrame(data, 0).bands.slice();
    const hit = sampleRaveFrame(data, 73.08);
    expect(hit.bands).not.toEqual(first);
    expect(hit.meters.slice(0, 3)).not.toEqual(hit.meters.slice(3));
    expect(sampleRaveFrame(data, 0).bands).toEqual(first);
    expect(sampleRaveFrame(data, frames / 24)).toBeNull();
    expect(sampleRaveFrame(data, NaN)).toBeNull();
    expect(sampleRaveFrame(data, -1)).toBeNull();
    expect(data.some((v, i) => i % 28 === 0 && v > 150)).toBe(true);
  });

  it("keeps the original beat for other songs", () => {
    expect(raveMusicFrame("storerooms.opus", 12)).toBeNull();
  });
});
