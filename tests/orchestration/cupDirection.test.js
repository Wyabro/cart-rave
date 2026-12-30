// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cancelCupScene, cupSceneActive, lowerCurtain, raiseCurtain, showCupScene } from "../../src/orchestration/cupDirection.js";
import { playCupScene } from "../../src/ui/cupScene.js";

vi.mock("../../src/ui/cupScene.js", () => ({ playCupScene: vi.fn() }));
const curtain = () => /** @type {HTMLElement | null} */ (document.getElementById("cr-cup-curtain"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(playCupScene).mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
  void lowerCurtain();
  await vi.runAllTimersAsync();
  vi.useRealTimers();
});

it("covers the screen before a scene opens and clears it afterward", async () => {
  vi.mocked(playCupScene).mockImplementation(async () => { expect(curtain()?.style.opacity).toBe("1"); });
  const done = showCupScene("loss");
  expect(cupSceneActive()).toBe(true);
  expect(playCupScene).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(300);
  await done;
  expect(playCupScene).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(600);
  expect(curtain()).toBeNull();
});

it("holds between the scene and the arena, but never forever", async () => {
  const done = showCupScene("gary", { hold: true });
  await vi.advanceTimersByTimeAsync(300);
  await done;
  await vi.advanceTimersByTimeAsync(5000);
  expect(curtain()?.style.opacity).toBe("1");
  expect(vi.mocked(playCupScene).mock.calls[0][1]).not.toHaveProperty("hold");
  await vi.advanceTimersByTimeAsync(12000);
  expect(curtain()).toBeNull();
});

it("stays up through a long scene and through back-to-back scenes", async () => {
  vi.mocked(playCupScene).mockImplementation(() => new Promise(done => setTimeout(done, 60000)));
  const first = showCupScene("opening");
  await vi.advanceTimersByTimeAsync(59000);
  expect(curtain()?.style.opacity).toBe("1");
  await vi.advanceTimersByTimeAsync(2000);
  await first;
  void raiseCurtain();
  await vi.advanceTimersByTimeAsync(1000);
  expect(curtain()?.style.opacity).toBe("1");
});

it("clears the curtain when a match is cancelled mid-scene", async () => {
  vi.mocked(playCupScene).mockImplementation((_cue, { signal }) => new Promise(done => signal.addEventListener("abort", () => done(undefined))));
  const done = showCupScene("gary", { hold: true });
  await vi.advanceTimersByTimeAsync(300);
  cancelCupScene();
  await done;
  await vi.advanceTimersByTimeAsync(16000);
  expect(cupSceneActive()).toBe(false);
  expect(curtain()).toBeNull();
});

it("settles interrupted lowers and keeps the latest cover", async () => {
  void raiseCurtain();
  await vi.advanceTimersByTimeAsync(220);
  const first = lowerCurtain();
  const second = lowerCurtain();
  await raiseCurtain();
  await vi.advanceTimersByTimeAsync(500);
  await Promise.all([first, second]);
  expect(curtain()?.style.opacity).toBe("1");
});

it("waits for full coverage when reversing a fade", async () => {
  void raiseCurtain();
  await vi.advanceTimersByTimeAsync(220);
  void lowerCurtain();
  await vi.advanceTimersByTimeAsync(150);
  expect(curtain()?.style.opacity).toBe("0");
  const done = vi.fn();
  void raiseCurtain().then(done);
  void raiseCurtain().then(done);
  await vi.advanceTimersByTimeAsync(219);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(done).toHaveBeenCalledTimes(2);
  expect(curtain()?.style.opacity).toBe("1");
});

it.each([
  ["lockdown",2,false,"195,8,22,.32"],["lockdown",2,true,"195,8,22,.32"],
  ["award",1,false,"223,133,53,.16"],["binder",2,true,"64,102,183,.2"],
  ["refrigeration",1,false,"112,178,228,.18"],
])("carries the %s closing image and light into live play", async (cue,chapter,reduced,color) => {
  const drawImage = vi.fn();
  const context = vi.spyOn(HTMLCanvasElement.prototype,"getContext")
    .mockReturnValue(/** @type {any} */ ({drawImage}));
  try {
    vi.mocked(playCupScene).mockImplementation(async (_cue, options) => {
      const canvas = document.createElement("canvas");
      Object.defineProperty(canvas,"clientHeight",{value:window.innerHeight*.75});
      options.onHandoff(canvas,reduced);
    });
    const done = showCupScene(cue,{chapter,hold:true,gameplay:true});
    await vi.advanceTimersByTimeAsync(300);
    await done;
    expect(drawImage).toHaveBeenCalledOnce();
    expect(curtain().querySelector("[data-closing-shot]").dataset.exitLight).toBe(color);
    expect(curtain().querySelectorAll("[data-scope]")).toHaveLength(reduced?0:2);
    const animate = vi.spyOn(HTMLElement.prototype, "animate");
    const dissolve=lowerCurtain();
    await vi.advanceTimersByTimeAsync(100);
    expect(animate).toHaveBeenCalledTimes(reduced ? 0 : 1);
    animate.mockRestore();
    expect(curtain().querySelector("[data-closing-shot]").style.opacity).toBe("0");
    await vi.advanceTimersByTimeAsync(400);
    await dissolve;
    expect(curtain()).toBeNull();
  } finally { context.mockRestore(); }
});

it("releases a zero-height handoff without Web Animations or a leftover vignette", async () => {
  const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage() {} });
  const height = vi.spyOn(window, "innerHeight", "get").mockReturnValue(0);
  const animate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: undefined });
  const initial = document.body.childElementCount;
  try {
    vi.mocked(playCupScene).mockImplementation(async (_, options) => options.onHandoff(document.createElement("canvas"), false));
    const scene = showCupScene("award", { hold: true, gameplay: true });
    await vi.advanceTimersByTimeAsync(300);
    await scene;
    expect(curtain().querySelector("canvas").style.height).toBe("100%");
    const done = lowerCurtain();
    await vi.advanceTimersByTimeAsync(500);
    await done;
    expect(document.body.childElementCount).toBe(initial);
  } finally {
    if (animate) Object.defineProperty(HTMLElement.prototype, "animate", animate);
    else delete HTMLElement.prototype.animate;
    context.mockRestore();
    height.mockRestore();
  }
});

it("keeps the cinema shelf and between-scene holds free of arena callbacks", async () => {
  for (const hold of [true,false]) {
    const done=showCupScene("lockdown",{hold});
    await vi.advanceTimersByTimeAsync(300);
    await done;
    expect(vi.mocked(playCupScene).mock.lastCall[1].onHandoff).toBeUndefined();
  }
});
