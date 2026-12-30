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

it.each(["spill", "score"])("moves the %s cue with its player and removes it at the end", async cue => {
  const first = host(), second = host();
  let seat = first;
  const canvas = playCue(first, cue, () => seat);
  await vi.waitFor(() => expect(draw).toHaveBeenCalledOnce());
  seat = second;
  advance(150);
  expect(first.children).toHaveLength(0);
  expect(second.querySelector(`[data-motion=${cue}]`)).toBe(canvas);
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

it("holds personal progress and distinguishes a zone move from a point", async () => {
  const { showRing } = await import("../../src/ui/modeMotion.js");
  const hud = { root: host(), zoneMeter: host() };
  const view = { personalInside: true, personalProgress01: .89, personalRemainingMs: 275, index: 1 };
  showRing(hud, view);
  await vi.waitFor(() => {
    showRing(hud, view);
    expect(document.querySelector(".mode-ring")?.textContent).toContain("89%");
  });
  showRing(hud, { ...view, personalInside: false });
  expect(document.querySelector(".mode-ring").textContent).toContain("HELD");
  showRing(hud, { ...view, index: 2, personalProgress01: 0 });
  expect(document.querySelector("[data-motion=point]")).toBeNull();
  showRing(hud, view);
  showRing(hud, { ...view, personalProgress01: .02 });
  expect(document.querySelector("[data-motion=point]")).toBeTruthy();
  showRing(hud, null);
  expect(document.querySelector(".mode-ring")).toBeNull();
});

it("only banks on a new receipt and ignores lost bags", async () => {
  const { showBags } = await import("../../src/ui/modeMotion.js");
  const hud = { root: host(), rushBags: host(), rushReceipt: host() };
  const cell = host();
  hud.root.append(hud.rushBags, hud.rushReceipt);
  hud.rushBags.append(cell);
  const rush = { bags: [{ owner: 0, stolen: true }] };
  showBags(hud, rush, 0, 1);
  expect(cell.querySelector("[data-motion=stolen]")).toBeTruthy();
  cell.textContent = "–";
  showBags(hud, { bags: [] }, 0, 0);
  expect(hud.rushReceipt.children).toHaveLength(0);
  showBags(hud, rush, 0, 1);
  const receipt = { time: 5, values: [3] };
  showBags(hud, { bags: [] }, 0, 0, receipt);
  const bank = hud.rushReceipt.firstChild;
  expect(bank.dataset.motion).toBe("bank");
  showBags(hud, { bags: [] }, 0, 0, receipt);
  expect(hud.rushReceipt.firstChild).toBe(bank);
  showBags(hud, null);
});

it("clears combo accents on expiry, touch and disabled effects", async () => {
  const { showTier } = await import("../../src/ui/modeMotion.js");
  const hud = { root: host(), comboBadge: host() };
  showTier(hud, 3, 990);
  expect(hud.comboBadge.classList.contains("expiring")).toBe(true);
  showTier(hud, 0, 0);
  expect(hud.comboBadge.children).toHaveLength(0);
  hud.root.classList.add("hud-touch");
  showTier(hud, 2, 4000);
  expect(hud.comboBadge.children).toHaveLength(0);
  hud.root.classList.remove("hud-touch");
  showTier(hud, 1, 4000);
  preferences.impactFlashesEnabled = false;
  showTier(hud, 1, 3900);
  expect(hud.comboBadge.children).toHaveLength(0);
});
