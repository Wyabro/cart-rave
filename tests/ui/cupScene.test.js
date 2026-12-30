// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { cupShots, cupLines } from "../../src/ui/cupShots.js";
import { playCupScene } from "../../src/ui/cupScene.js";
import { getActiveGamepad } from "../../src/input.js";
import { createCupSceneView } from "../../src/ui/cupSceneView.js";
import { createCupSceneSound, prepareCupVoices } from "../../src/ui/cupSceneSound.js";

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
  prepareCupVoices.mockReset();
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

it("releases the scene and closes the dialog even if audio teardown fails", async () => {
  const done = playCupScene("award");
  await advance(16);
  sound.stop.mockImplementationOnce(() => { throw new Error("Audio context closed"); });
  key("Escape");
  await done;
  expect(sound.stop).toHaveBeenCalledOnce();
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(dialog()).toBeNull();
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

it("keeps the first shot and its sound together while an arena finishes loading", async () => {
  let loaded = false;
  const done = playCupScene("award", { isArenaReady: () => loaded });
  await advance(200);
  expect(view.render).not.toHaveBeenCalled();
  expect(sound.cue).not.toHaveBeenCalled();
  loaded = true;
  await advance(16);
  expect(view.render).toHaveBeenCalledOnce();
  expect(view.render.mock.calls[0][1]).toBe(0);
  expect(sound.cue).toHaveBeenCalledOnce();
  key("Escape");
  await done;
});

it("bounds the slate wait and accepts a skip even if the arena is still cold", async () => {
  const waiting = playCupScene("award", { isArenaReady: () => false });
  await advance(100);
  key("Escape");
  await waiting;
  expect(view.render).not.toHaveBeenCalled();
  const slow = playCupScene("award", { isArenaReady: () => false });
  await advance(1300);
  expect(view.render).toHaveBeenCalledOnce();
  key("Escape");
  await slow;
});

it("keeps Gary's retry line and its sound together when the arena takes another two seconds", async () => {
  let loaded = false;
  const done = playCupScene("gary", { retry: true, phase: 2, isArenaReady: () => loaded });
  await advance(2000);
  expect(view.render).not.toHaveBeenCalled();
  expect(sound.cue).not.toHaveBeenCalled();
  expect(sound.voice).not.toHaveBeenCalled();
  loaded = true;
  await advance(16);
  expect(dialog().dataset.shot).toBe("manager");
  expect(view.render.mock.calls[0][1]).toBe(0);
  await advance(180);
  expect(dialog().querySelector("span").textContent).toBe(cupLines.GARY_009);
  expect(sound.voice).toHaveBeenCalledOnce();
  key("Escape");
  await done;
});

it("accepts Skip while the Night Shift retry waits for its arena", async () => {
  const done = playCupScene("travel", { levelId: "rooftop", retry: true, isArenaReady: () => false });
  await advance(1500);
  key("Escape");
  await done;
  expect(view.render).not.toHaveBeenCalled();
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(dialog()).toBeNull();
});

it("still plays the retry title if the arena stays cold", async () => {
  const done = playCupScene("travel", { levelId: "rooftop", retry: true, isArenaReady: () => false });
  await advance(4100);
  expect(dialog().dataset.shot).toBe("rooftop_title");
  expect(view.render.mock.calls[0][1]).toBe(0);
  key("Escape");
  await done;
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
    expect(id).toMatch(/^(?:(KAREN|KEVIN|WAYNE|GARY|VHS)_\d{3}|PP08_(GARY|KEVIN)_01|PP07_GARY_01|PP05_WAYNE_01|PP04_GARY_0[12]|PP03_(GARY|KEVIN|WAYNE)_\d{2}|BR_(KAREN|KEVIN)_\d{2}|UB(0[1-9]|1[01])_(EARL|GREG|KAREN|KEVIN|GARY)_\d{2})$/);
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
  const name = () => cupShots("opening", {}).find(s => s.id === "review").employee;
  try {
    localStorage.setItem("cartRaveUsername", "Wyatt");
    expect(name()).toBe("Wyatt");
    localStorage.setItem("cartRaveUsername", "Rookie");
    expect(name()).toBe("Rookie");
  } finally {
    localStorage.removeItem("cartRaveUsername");
  }
});

it("plays the two sections of the training film around the review", () => {
  const shots = cupShots("opening", {});
  let elapsed = 0, tape = 0;
  const takes = [];
  for (const shot of shots) {
    if (shot.tape != null) {
      expect(shot.tape).toBe(tape);
      const card = readFileSync("public/cinematics/" + shot.id + ".webp");
      expect(card.toString("ascii", 8, 12)).toBe("WEBP");
      tape += shot.duration;
    }
    if (shot.line) takes.push([shot.line, elapsed + shot.at]);
    if (shot.id === "review") expect(elapsed).toBe(35);
    elapsed += shot.duration;
  }
  expect(takes).toEqual([["VHS_001", 18], ["VHS_002", 25], ["VHS_003", 55]]);
  expect(tape).toBe(27);
  expect(elapsed).toBe(75);
  expect(readFileSync("public/cinematics/orientation.mp4").toString("ascii", 4, 8)).toBe("ftyp");
  expect(readFileSync("public/sounds/cup/orientation-score.opus").includes("OpusHead")).toBe(true);
});

it("resumes the narrator and the tape together, then stops both on skip", async () => {
  const pause = view.pause = vi.fn();
  const done = playCupScene("opening");
  await advance(0);
  for (const ms of [5100,6100,2600,1600,3100,750]) await advance(ms);
  expect(dialog().querySelector("b").textContent).toBe("NARRATOR");
  expect(dialog().querySelector("span").textContent).toBe(cupLines.VHS_001);
  const hidden = vi.spyOn(document, "hidden", "get");
  try {
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await advance(8000);
    expect(pause).toHaveBeenCalledWith(true);
    expect(sound.stop).toHaveBeenCalledOnce();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pause).toHaveBeenLastCalledWith(false);
    expect(sound.cue).toHaveBeenLastCalledWith("family", .75, expect.objectContaining({ tape: 3 }));
    expect(sound.voice).toHaveBeenLastCalledWith(undefined, .75);
    key("Escape");
    await done;
    expect(sound.stop).toHaveBeenCalledTimes(2);
    expect(view.dispose).toHaveBeenCalledOnce();
  } finally {
    hidden.mockRestore();
  }
});

it("keeps the opening within one frame of 75 seconds across uneven frame boundaries", async () => {
  const done = playCupScene("opening");
  await advance(0);
  for (let t = 37; t < 75000; t += 37) await advance(37);
  expect(dialog().dataset.shot).toBe("confirmed");
  await advance(37);
  expect(dialog()).toBeNull();
  await done;
});

async function reachOffer() {
  await advance(0);
  for (const shot of cupShots("opening", {})) {
    if (shot.id === "offer") break;
    await advance(1000 * shot.duration + 40);
  }
  expect(dialog().dataset.shot).toBe("offer");
  expect(createCupSceneView).toHaveBeenCalledOnce();
  await advance(3500);
  await advance(100);
}

it("primes the next picture silently and cuts to its first line on the first visit only", async () => {
  const { signal: intro } = new AbortController();
  const expression = { ready: Promise.resolve(), render: vi.fn(), dispose: vi.fn() };
  createCupSceneView.mockReturnValueOnce(view).mockReturnValueOnce(expression);
  const done = playCupScene("opening", { intro });
  await reachOffer();
  const [canvas, scene] = createCupSceneView.mock.calls[1];
  expect(scene).toBe("expression");
  expect(canvas.isConnected).toBe(false);
  expect(expression.render).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "argument" }), 0, 0);
  expect(createCupSceneSound).toHaveBeenCalledOnce();
  expect(sound.voice).toHaveBeenCalledTimes(3);
  for (const ms of [3500,6100,4100,2850]) await advance(ms);
  expect(dialog().dataset.shot).toBe("confirmed");
  expect(dialog().dataset.leaving).toBeUndefined();
  await advance(200);
  await done;
  expect(view.dispose).toHaveBeenCalledOnce();
  expect(sound.stop).toHaveBeenCalledOnce();
  const next = playCupScene("expression", { intro });
  await Promise.resolve();
  expect(expression.render).toHaveBeenCalledTimes(2);
  expect(dialog().querySelector("canvas")).toBe(canvas);
  expect(dialog().querySelector("span").textContent).toBe(cupLines.BR_KAREN_01);
  expect(createCupSceneView).toHaveBeenCalledTimes(2);
  expect(prepareCupVoices).toHaveBeenCalledTimes(2);
  expect(createCupSceneSound).toHaveBeenCalledTimes(2);
  canvas.dispatchEvent(new Event("webglcontextlost"));
  await next;
  expect(expression.dispose).toHaveBeenCalledOnce();
});

it("releases unclaimed assets on navigation and ignores late results", async () => {
  const intro = new AbortController();
  const loaded = Promise.withResolvers();
  const expression = { ready: loaded.promise, render: vi.fn(), dispose: vi.fn() };
  createCupSceneView.mockReturnValueOnce(view).mockReturnValueOnce(expression);
  const done = playCupScene("opening", { intro: intro.signal });
  await reachOffer();
  key("Escape");
  await done;
  intro.abort();
  loaded.resolve();
  await loaded.promise;
  expect(prepareCupVoices.mock.calls[1][1].aborted).toBe(true);
  expect(expression.dispose).toHaveBeenCalledOnce();
  expect(expression.render).not.toHaveBeenCalled();
  expect(dialog()).toBeNull();
});

it("falls back to a fresh view if the hidden canvas loses its context", async () => {
  const { signal: intro } = new AbortController();
  const done = playCupScene("opening", { intro });
  await reachOffer();
  createCupSceneView.mock.calls[1][0].dispatchEvent(new Event("webglcontextlost"));
  expect(dialog().dataset.scene).toBe("opening");
  key("Escape");
  await done;
  const next = playCupScene("expression", { intro });
  await advance(0);
  expect(createCupSceneView).toHaveBeenCalledTimes(3);
  expect(dialog().dataset.shot).toBe("argument");
  key("Escape");
  await next;
  expect(view.dispose).toHaveBeenCalledTimes(3);
});

it("keeps a standalone opening replay independent of the break room stage", async () => {
  const done = playCupScene("opening");
  await reachOffer();
  expect(createCupSceneView).toHaveBeenCalledOnce();
  expect(prepareCupVoices).toHaveBeenCalledOnce();
  key("Escape");
  await done;
});

it("starts a late scene without spending its last second warming shaders", async () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(100);
  try {
    view.warm = vi.fn();
    const done = playCupScene("principle");
    clock.mockReturnValue(13500);
    await advance(16);
    expect(view.warm).not.toHaveBeenCalled();
    expect(createCupSceneSound).toHaveBeenCalledOnce();
    key("Escape");
    await done;
  } finally {
    clock.mockRestore();
  }
});

it("clears the muted straw caption in Scene 2 if audio is unmuted mid-shot", async () => {
  const { audioStore } = await import("../../src/stores/audioStore.js");
  const prev = audioStore.getState();
  try {
    audioStore.setState({ isMuted: true, sfxVolume: 1 });
    const done = playCupScene("expression");
    await advance(0);
    // Advance past argument (3s) + defense (2s) into welcome (5..8s), then to 1.8s in welcome
    for (const ms of [3100, 2100, 1800]) await advance(ms);
    expect(dialog().dataset.shot).toBe("welcome");
    expect(dialog().querySelector("span").textContent).toBe("[Straw gurgles]");
    audioStore.setState({ isMuted: false, sfxVolume: 1 });
    await advance(50);
    expect(dialog().querySelector("span").textContent).toBe("");
    key("Escape");
    await done;
  } finally {
    audioStore.setState(prev);
  }
});

it("ignores the retired standalone identity cutscene cue without opening a dialog", async () => {
  await playCupScene(/** @type {any} */ ("identity"));
  expect(dialog()).toBeNull();
  expect(createCupSceneView).not.toHaveBeenCalled();
});

it("stops an existing sound mix before creating a replacement on visible visibilitychange (N12)", async () => {
  const first = { voice: vi.fn(), cue: vi.fn(), stop: vi.fn() };
  const second = { voice: vi.fn(), cue: vi.fn(), stop: vi.fn() };
  createCupSceneSound.mockReset().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const done = playCupScene("award");
  await advance(0);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  try {
    document.dispatchEvent(new Event("visibilitychange"));
    expect(first.stop).toHaveBeenCalledOnce();
    expect(createCupSceneSound).toHaveBeenCalledTimes(2);
    key("Escape");
    await done;
    expect(second.stop).toHaveBeenCalledOnce();
  } finally {
    hidden.mockRestore();
  }
});

it("re-cues dock travel room tone after tab hide and restore (U3)", async () => {
  const first = { voice: vi.fn(), cue: vi.fn(), stop: vi.fn() };
  const second = { voice: vi.fn(), cue: vi.fn(), stop: vi.fn() };
  createCupSceneSound.mockReset().mockReturnValueOnce(first).mockReturnValueOnce(second);
  const done = playCupScene("travel", { levelId: "classicRecord", rank: 1 });
  await advance(0);
  await advance(200);
  await advance(200);
  await advance(100);
  expect(dialog().dataset.shot).toBe("boarding");
  const hidden = vi.spyOn(document, "hidden", "get");
  try {
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(first.stop).toHaveBeenCalledOnce();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(second.cue).toHaveBeenCalledOnce();
    expect(second.cue.mock.calls[0][0]).toBe("boarding");
    expect(second.cue.mock.calls[0][1]).toBeCloseTo(0.5, 1);
    expect(second.cue.mock.calls[0][2]).toMatchObject({ id: "boarding" });
    key("Escape");
    await done;
  } finally {
    hidden.mockRestore();
  }
});

// Real beat tables and player lifecycle, with rendering and the audio device
// mocked so the same interruptions can be checked on every cut in CI.
const campaignCuts = [
  "opening","expression","principle","award","road","travel","refreshments","gary",
  "refrigeration","loss","victory","late","zeroTolerance","enhance","binder",
  "motionSensor","stakeout","lockdown","arrest","codeBrown","earlLoss","earlVictory","paperTrail",
];
const playable = new Set(["principle","award","road","travel","refreshments","gary","refrigeration",
  "enhance","binder","motionSensor","stakeout","lockdown","arrest","codeBrown"]);
for (const scene of campaignCuts) {
  it.each(["complete","early","middle","final","context"])("%s exit for "+scene, async exit => {
    const onHandoff = vi.fn();
    const args = { rank:2, levelId:"rooftop", phase:3, losses:1, ...(playable.has(scene)?{onHandoff}:{}) };
    const shots = cupShots(scene, { ...args, imitation:5, complaints:4 });
    const seconds = shots.reduce((sum,s) => sum+s.duration,0);
    const finished = vi.fn();
    const done = playCupScene(scene,args).then(finished);
    const node = dialog();
    expect(node).toBeTruthy();
    if (exit !== "early") {
      await advance(0);
      if (exit === "complete") {
        const hidden = vi.spyOn(document,"hidden","get");
        try {
          hidden.mockReturnValue(true);
          document.dispatchEvent(new Event("visibilitychange"));
          const draws = view.render.mock.calls.length;
          await advance(750);
          expect(view.render).toHaveBeenCalledTimes(draws);
          hidden.mockReturnValue(false);
          document.dispatchEvent(new Event("visibilitychange"));
        } finally { hidden.mockRestore(); }
      }
      const target = exit === "complete" ? seconds+shots.length+2 : seconds*.5;
      for (let t=0; dialog() && t<target; t+=.2) {
        if (exit === "final" && node.dataset.shot === shots.at(-1).id) break;
        await advance(200);
      }
      if (exit === "final") {
        for (let n=0; dialog() && node.dataset.shot !== shots.at(-1).id && n<500; n++) await advance(100);
        expect(dialog()?.dataset.shot).toBe(shots.at(-1).id);
      }
    }
    if (exit === "complete") expect(dialog()).toBeNull();
    else if (exit === "context") node.querySelector("canvas").dispatchEvent(new Event("webglcontextlost"));
    else { expect(dialog()).toBe(node); key("Escape"); }
    await done;
    node.dispatchEvent(new Event("close"));
    expect(finished).toHaveBeenCalledOnce();
    expect(view.dispose).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
    expect(onHandoff).toHaveBeenCalledTimes(exit === "complete" && playable.has(scene) ? 1 : 0);
    if (exit !== "early") expect(sound.stop).toHaveBeenLastCalledWith(exit === "complete" && playable.has(scene));
  });
}
