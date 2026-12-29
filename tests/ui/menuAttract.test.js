// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const renderPath = vi.hoisted(() => ({ bypass: false }));
const diagnostics = vi.hoisted(() => ({ active: false, record: vi.fn() }));

vi.mock("../../src/scene.js", () => ({
  isComposerBypassActive: () => renderPath.bypass,
}));
vi.mock("../../src/utils/debugParams.js", () => ({
  applyDebugCameraPose: vi.fn(),
  getDebugAnimTimeMs: () => null,
  isDebugCameraLocked: () => false,
}));
vi.mock("../../src/utils/diagnostics.js", () => ({
  isDiagActive: () => diagnostics.active,
  recordDiagEvent: diagnostics.record,
}));
vi.mock("../../src/utils/qualityMode.js", () => ({ getQualityTier: () => "high" }));
vi.mock("../../src/utils/qualityTiers.js", () => ({ getSessionRenderScaleMul: () => 1 }));

/** @type {Array<(now: number) => void>} */
let scheduled;
/** @type {typeof import("../../src/ui/menuAttract.js")} */
let attract;

function tick(now) {
  const callback = scheduled.shift();
  expect(callback).toBeTypeOf("function");
  callback(now);
}

function makeCamera() {
  return {
    position: { set: vi.fn() },
    lookAt: vi.fn(),
  };
}

function init(overrides = {}) {
  attract.initMenuAttract({
    camera: makeCamera(),
    scene: {},
    renderer: { render: vi.fn() },
    composer: { render: vi.fn() },
    isWorldBootstrapped: () => true,
    getMenuVisible: () => true,
    getArenaRadius: () => 12,
    ...overrides,
  });
}

beforeEach(async () => {
  scheduled = [];
  diagnostics.active = false;
  diagnostics.record.mockReset();
  vi.stubGlobal("requestAnimationFrame", (callback) => {
    scheduled.push(callback);
    return scheduled.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  document.body.className = "";
  vi.resetModules();
  attract = await import("../../src/ui/menuAttract.js");
});

afterEach(() => {
  attract?.stopMenuAttract();
  vi.unstubAllGlobals();
  document.body.className = "";
});

describe("Cart Rave menu camera clearance", () => {
  it("keeps the low orbit on the vinyl rim during warmup and menu playback", () => {
    const camera = makeCamera();
    const radius = 26.4;
    init({ camera, getArenaRadius: () => radius, getLevelId: () => "classicRecord" });
    attract.startMenuAttract();
    tick(100);
    const low = attract.getMenuAttractWarmupPoses(radius, "classicRecord")[1];
    expect(Math.hypot(low.position.x, low.position.z)).toBeCloseTo(radius);
    // The decks start 1.5 m beyond the vinyl. The old 1.12x shot ran
    // through the side at (3.60, 4.22, -29.35) and along each platform.
    for (const now of [15100, 17600, 20100, 22600, 25000]) {
      tick(now);
      const [x, y, z] = camera.position.set.mock.lastCall;
      expect(Math.hypot(x, z)).toBeCloseTo(radius);
      expect(y).toBeCloseTo(4.224);
      expect(low.position.y).toBe(y);
      expect(camera.lookAt).toHaveBeenLastCalledWith(0, low.lookAt.y, 0);
    }
  });

  it("preserves the other three shots and the other arena cameras", () => {
    const poses = (id) => attract.getMenuAttractWarmupPoses(26.4, id);
    const original = poses("rooftop");
    for (const index of [0, 2, 3]) expect(poses("classicRecord")[index]).toEqual(original[index]);
    for (const id of ["rooftop", "backrooms", "zanzibar", "slickrockDivide", "lastCheckout"]) {
      expect(poses(id)[1].position.z).toBeCloseTo(29.568);
    }
  });
});

describe("menu attract overlay pass", () => {
  it("pauses hidden draws while carts compile and resumes on loading dismissal", () => {
    let loading = true;
    const composer = { render: vi.fn() };
    init({ composer, isModeEntryVisible: () => loading });
    attract.startMenuAttract();
    tick(100);
    expect(composer.render).not.toHaveBeenCalled();
    loading = false;
    tick(200);
    expect(composer.render).toHaveBeenCalledOnce();
  });

  it("suspends draws and idle warm-up under a panel without releasing an arena swap", () => {
    const composer = { render: vi.fn() };
    init({ composer });
    attract.startMenuAttract();
    attract.setMenuAttractCovered(true);
    expect(attract.isMenuAttractActive()).toBe(false);
    tick(100);
    expect(composer.render).not.toHaveBeenCalled();
    attract.setMenuAttractRenderHold(true);
    attract.setMenuAttractCovered(false);
    tick(200);
    expect(composer.render).not.toHaveBeenCalled();
    attract.setMenuAttractRenderHold(false);
    expect(attract.isMenuAttractActive()).toBe(true);
    tick(300);
    expect(composer.render).toHaveBeenCalledTimes(1);
    attract.stopMenuAttract();
    attract.setMenuAttractCovered(false);
    expect(attract.isMenuAttractActive()).toBe(false);
  });

  it("runs after the final arena pass and inside the measured frame", () => {
    const order = [];
    const composer = { render: vi.fn(() => order.push("arena")) };
    init({
      composer,
      onAnimationTick: () => order.push("animation"),
      onOverlayRender: () => order.push("overlay"),
      onRenderCost: () => order.push("cost"),
      onHarnessFrame: () => order.push("harness"),
    });

    attract.startMenuAttract();
    tick(100);

    expect(order).toEqual(["animation", "arena", "overlay", "cost", "harness"]);
  });

  it("fails closed when an overlay throws while the attract frame keeps running", () => {
    const overlay = vi.fn(() => {
      throw new Error("preview render failed");
    });
    const onRenderCost = vi.fn();
    init({ onOverlayRender: overlay, onRenderCost });

    attract.startMenuAttract();
    tick(100);
    tick(200);

    expect(overlay).toHaveBeenCalledTimes(1);
    expect(onRenderCost).toHaveBeenCalledTimes(2);
    expect(diagnostics.record).toHaveBeenCalledWith("attract", "overlayRenderFailed", {
      message: "preview render failed",
    });
  });
});
