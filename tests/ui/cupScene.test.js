// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { cupShots, cupLines } from "../../src/ui/cupShots.js";
import { playCupScene } from "../../src/ui/cupScene.js";
import { getActiveGamepad } from "../../src/input.js";
import { createCupSceneView } from "../../src/ui/cupSceneView.js";
import { createCupSceneSound } from "../../src/ui/cupSceneSound.js";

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
  expect(cut("gary", { rank: 2 })[1].line).toBe("GARY_007");
  expect(cut("gary", { retry: true, phase: 3 })).toHaveLength(1);
  expect(cut("gary", { retry: true, phase: 3 })[0].title).toContain("PHASE 3");
  const args = { rank: 1, levelId: "rooftop" };
  expect(cut("travel", { ...args, imitation: 3 }).find(s => s.line === "KEVIN_008").line).toBe("KEVIN_008");
  expect(cut("travel", { ...args, levelId: "backrooms", complaints: 1 })[0].line).toBe("KAREN_014");
  expect(cut("travel", { ...args, retry: true }).map(s => s.id)).toEqual(["rooftop_title"]);
  expect([1,2,5,10].map(losses => cut("loss", { losses })[0].line))
    .toEqual(["GARY_002","GARY_008","GARY_003","GARY_004"]);
  expect(cut("victory", {}).map(s => s.id)).toEqual(["banana","organic","classified"]);
});

it("starts Match 4 in the elevator and disposes it on immediate skip", async () => {
  const done = playCupScene("travel", { levelId: "rooftop", rank: 1 });
  await advance(16);
  expect(dialog().dataset.shot).toBe("enter");
  key("Escape");
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(dialog()).toBeNull();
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
  await advance(800);
  expect(dialog().querySelector("span").textContent).toBe(cupLines.GARY_005);
  await advance(100);
  expect(sound.voice).toHaveBeenCalledOnce();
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
  await advance(2000);
  expect(dialog().dataset.shot).toBe("dispatch");
  await advance(1800);
  expect(dialog().dataset.shot).toBe("arrival");
  pressed = true;
  await advance(50);
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
});

it("handles late pointer skip, abort and context loss without duplicate cleanup", async () => {
  const abort = new AbortController();
  const done = playCupScene("victory", { signal: abort.signal });
  await advance(0);
  await advance(2600);
  await advance(620);
  await advance(2700);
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

it("uses the current menu name each time orientation starts", () => {
  const title = () => cupShots("opening", {}).find(s => s.id === "orientation").title;
  try {
    localStorage.setItem("cartRaveUsername", "Wyatt");
    expect(title()).toBe("Wyatt   /   FIRST DAY ON THE JOB");
    localStorage.setItem("cartRaveUsername", "Rookie");
    expect(title()).toContain("Rookie");
  } finally {
    localStorage.removeItem("cartRaveUsername");
  }
});
