// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearCue, playCue } from "../../src/ui/interfaceMotion.js";

const draw = vi.hoisted(() => vi.fn());
const preferences = vi.hoisted(() => ({ impactFlashesEnabled: true }));
vi.mock("../../src/stores/settingsStore.js", () => ({ settingsStore: { getState: () => preferences } }));
vi.mock("../../src/ui/riveRuntime.js", () => ({
  loadAnimation: async () => ({
    file: {
      artboardByName: () => ({
        bounds: { maxX: 44, maxY: 44 },
        animationByName() {}, advance() {}, draw,
      }),
    },
    rive: {
      LinearAnimationInstance: class { apply() {} },
      makeRenderer: () => ({ clear() {}, save() {}, restore() {}, flush() {} }),
      resolveAnimationFrame() {},
    },
  }),
}));

let frames;
function advance(ms) {
  const pending = frames;
  frames = [];
  pending.forEach(fn => fn(performance.now() + ms));
}
function host() {
  return document.body.appendChild(document.createElement("button"));
}
beforeEach(() => {
  frames = [];
  draw.mockClear();
  preferences.impactFlashesEnabled = true;
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  vi.stubGlobal("requestAnimationFrame", fn => frames.push(fn));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ clearRect() {}, drawImage() {} });
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the badge independent of the selection and stops drawing when settled", async () => {
  const tile = host();
  playCue(tile, "tile1");
  playCue(tile, "equipped");
  await vi.waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
  advance(2000);
  expect(frames).toHaveLength(0);
  expect(tile.querySelectorAll("canvas")).toHaveLength(2);
  clearCue(tile);
  expect(tile.querySelector("[data-motion=equipped]")).toBeTruthy();
});

it("moves the spill to the new rank and removes it at the end", async () => {
  const first = host(), second = host();
  let seat = first;
  playCue(first, "spill", () => seat);
  await vi.waitFor(() => expect(draw).toHaveBeenCalledOnce());
  seat = second;
  advance(150);
  expect(first.children).toHaveLength(0);
  expect(second.querySelector("[data-motion=spill]")).toBeTruthy();
  advance(1500);
  expect(second.children).toHaveLength(0);
  expect(frames).toHaveLength(0);
});

it("cancels superseded commands and respects disabled flashes", async () => {
  const label = host();
  playCue(label, "focus");
  playCue(label, "press");
  await vi.waitFor(() => expect(draw).toHaveBeenCalledOnce());
  expect(label.children).toHaveLength(1);
  preferences.impactFlashesEnabled = false;
  advance(50);
  playCue(label, "join");
  expect(label.children).toHaveLength(0);
});
