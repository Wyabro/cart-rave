// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { cupShots, cupLines } from "../../src/ui/cupShots.js";
import { playCupScene } from "../../src/ui/cupScene.js";
import { getActiveGamepad } from "../../src/input.js";
import { createCupSceneView } from "../../src/ui/cupSceneView.js";
import { createCupSceneSound } from "../../src/ui/cupSceneSound.js";
import { STAGING } from "../../src/ui/cupStaging.js";

vi.mock("../../src/progression/shiftCups.js", () => ({ getCupTraits: () => ({ imitation: 5, complaints: 4 }) }));
vi.mock("../../src/input.js", () => ({ getActiveGamepad: vi.fn() }));
vi.mock("../../src/ui/cupSceneView.js", () => ({ createCupSceneView: vi.fn() }));
vi.mock("../../src/ui/cupSceneSound.js", () => ({ createCupSceneSound: vi.fn(), prepareCupVoices: vi.fn() }));
vi.mock("../../src/stores/settingsStore.js", () => ({ settingsStore: { getState: () =>
  ({ steadyCamera: true, impactFlashesEnabled: false }) } }));

let view, sound, advance;
const dialog = () => document.getElementById("cr-cup-scene");
const key = code => window.dispatchEvent(new KeyboardEvent("keydown", {code}));
beforeEach(() => {
  let frame;
  let time = performance.now();
  vi.stubGlobal("requestAnimationFrame", cb => { frame = cb; return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  advance = async ms => {
    await Promise.resolve();
    await Promise.resolve();
    frame(time += ms);
  };
  getActiveGamepad.mockReset();
  view = { ready: Promise.resolve(), render: vi.fn(), dispose: vi.fn() };
  sound = { voice: vi.fn(), cue: vi.fn(), stop: vi.fn() };
  createCupSceneSound.mockReset().mockReturnValue(sound);
  createCupSceneView.mockReset().mockReturnValue(view);
});
afterEach(async () => {
  if (dialog()) {
    const active = playCupScene("opening");
    key("Escape");
    await active;
  }
  vi.unstubAllGlobals();
});

it("selects shorter repeats and respects rank, memories and the loss count", () => {
  const cut = (scene, args) => cupShots(scene, args);
  const lines = (scene, args) => cut(scene, args).map(s => s.line).filter(Boolean);
  expect(lines("gary", { rank: 1 })).toEqual(["GARY_006"]);
  expect(lines("gary", { rank: 2 })).toEqual(["GARY_007"]);
  expect(cut("gary", { retry: true, phase: 3 })).toHaveLength(1);
  expect(cut("gary", { retry: true, phase: 3 })[0].title).toContain("PHASE 3");
  const args = { rank: 1, levelId: "backrooms", matchIndex: 1 };
  expect(lines("travel", args)).toEqual(["KAREN_005"]);
  expect(lines("travel", { ...args, rank: 3 })).toEqual(["KAREN_004"]);
  expect(cut("travel", { ...args, retry: true }).map(s => s.id)).toEqual(["arrival"]);
  expect([1,2,5,10,11].map(losses => lines("loss", { losses })))
    .toEqual([["GARY_002"],["GARY_008"],["GARY_003"],["GARY_004"],["GARY_004"]]);
  expect(cut("loss", { losses: 10 })).toHaveLength(6);
  expect(cut("loss", { losses: 11 })).toHaveLength(1);
  expect(cut("victory", {}).map(s => s.id)).toEqual(["banana","organic","requiem","classified","witness"]);
});

const EVERY_SCENE = [
  ["opening", {}], ["identity", {}], ["refrigeration", {}], ["victory", {}],
  ...[1, 2, 3].map(phase => ["gary", { retry: true, phase }]), ["gary", { rank: 1 }], ["gary", { rank: 2 }],
  ...[1, 2, 5, 10, 11].map(losses => ["loss", { losses }]),
  ...["backrooms", "backrooms", "classicRecord", "rooftop", "backrooms"].flatMap((levelId, matchIndex) =>
    [1, 2].map(rank => ["travel", { levelId, matchIndex, rank }])),
];

it("stages every shot and tells a different story before each match", () => {
  const used = new Set();
  for (const [scene, context] of EVERY_SCENE) {
    for (const shot of cupShots(scene, context)) {
      expect(STAGING[scene][shot.id], scene + "." + shot.id).toBeTypeOf("function");
      if (shot.line) used.add(shot.line);
    }
  }
  expect([...used].sort()).toEqual(Object.keys(cupLines).sort());
  const trips = EVERY_SCENE.filter(([scene, c]) => scene === "travel" && c.rank === 1)
    .map(([scene, c]) => cupShots(scene, c).map(s => s.line).filter(Boolean).join());
  expect(new Set(trips).size).toBe(5);
});

it("keeps every take replaceable and the attendant anonymous", () => {
  for (const [id, text] of Object.entries(cupLines)) {
    expect(id).toMatch(/^(KAREN|KEVIN|WAYNE|GARY)_\d{3}$/);
    expect(text).not.toMatch(/derg/i);
    const file = readFileSync("public/sounds/cup/" + id + ".opus");
    expect(file.toString("ascii",0,4)).toBe("OggS");
    expect(file.includes("OpusHead")).toBe(true);
  }
});

it("finishes a silent run with subtitles and a single continuation", async () => {
  const done = playCupScene("refrigeration");
  expect(playCupScene("opening")).toBe(done);
  expect(createCupSceneView.mock.calls[0][2]).toMatchObject({ steady: true, flashes: false, complaints: 4 });
  await advance(0);
  await advance(2000); // Lights out. Nobody speaks.
  expect(dialog().querySelector("span").textContent).toBe("");
  await advance(800);
  expect(dialog().querySelector("span").textContent).toBe(cupLines.GARY_005);
  await advance(100);
  expect(sound.voice).toHaveBeenCalledOnce();
  await advance(6000);
  await advance(6000);
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(sound.stop).toHaveBeenCalledOnce();
  expect(dialog()).toBeNull();
});

it("handles an early skip and a late asset completion without resurrecting the scene", async () => {
  const loaded = Promise.withResolvers();
  view.ready = loaded.promise;
  const done = playCupScene("opening");
  key("Escape");
  await done;
  loaded.resolve();
  await loaded.promise;
  expect(dialog()).toBeNull();
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(createCupSceneSound).not.toHaveBeenCalled();
});

it("waits for gamepad release before accepting a new skip", async () => {
  let pressed = true;
  getActiveGamepad.mockImplementation(() => ({buttons:[{pressed}]}));
  const done = playCupScene("travel", { levelId: "classicRecord", rank: 2 });
  await advance(0);
  await advance(500);
  await advance(1600);
  expect(dialog().dataset.shot).toBe("boarding");
  pressed = false;
  for (const id of ["aisleseat", "brake", "dispatch", "arrival"]) {
    // A slow frame starts the line first. The next one can leave the shot.
    await advance(3500);
    if (dialog().dataset.shot !== id) await advance(3500);
    expect(dialog().dataset.shot).toBe(id);
  }
  pressed = true;
  await advance(50);
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
});

it("handles late pointer skip, abort and context loss without duplicate cleanup", async () => {
  const abort = new AbortController();
  const done = playCupScene("victory", { signal: abort.signal });
  await advance(0);
  for (let i = 0; i < 9 && dialog().dataset.shot !== "classified"; i++) await advance(3400);
  expect(dialog().dataset.shot).toBe("classified");
  dialog().querySelector("button").click();
  abort.abort();
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
  const again = playCupScene("loss");
  dialog().querySelector("canvas").dispatchEvent(new Event("webglcontextlost"));
  await again;
  expect(view.dispose).toHaveBeenCalledTimes(2);
});

it("keeps the opening line even after a slow first frame", async () => {
  const done = playCupScene("gary", { phase: 3, retry: true });
  await advance(0);
  await advance(5200);
  expect(dialog().querySelector("span").textContent).toBe(cupLines.GARY_009);
  expect(sound.voice).toHaveBeenCalledExactlyOnceWith(undefined, 0);
  await advance(3000);
  await done;
});

it("plays Identity Theft live, with the same skip and fades as every other scene", async () => {
  const done = playCupScene("identity");
  expect(dialog().querySelector("video")).toBeNull();
  expect(dialog().getAttribute("aria-label")).toContain("Identity Theft");
  expect(createCupSceneView.mock.calls[0]).toMatchObject([dialog().querySelector("canvas"), "identity", { imitation: 5 }]);
  await advance(0);
  expect(view.render.mock.lastCall[3]).toBe(0);
  await advance(1000);
  expect(view.render.mock.lastCall[3]).toBe(1);
  key("Escape");
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
});
