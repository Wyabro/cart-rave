// @vitest-environment happy-dom
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { beginCinematicPodium, initCameraFollow, PODIUM_WINNER_CAM_MS } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";
import { createVictoryPodium } from "../../src/effects/victoryPodium.js";
import { createVictoryOverlay } from "../../src/ui/victoryOverlay.js";
import {
  applyCrowdBudget, crowdLayers, crowdPointLightEntries, crowdSearchlightEntries, crowdBulbInstancedMesh,
  initCrowd, updateCrowd,
} from "../../src/effects/crowd.js";
import { CartPreview } from "../../src/ui/cartPreview.js";
import { LockerCamera } from "../../src/ui/lockerCamera.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { gameStore, RoundPhase } from "../../src/stores/gameStore.js";
import { playSfx, stopSfx } from "../../src/audioManager.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn(() => 7), stopSfx: vi.fn() }));
vi.mock("../../src/sfxSynth.js", () => ({ playPodiumCannon: vi.fn(), playPodiumNote: vi.fn() }));
vi.mock("../../src/orchestration/cartIdentity.js", () => ({ displayCssColorForSlot: () => "#22e6ff" }));

// A MediaQueryList changes in place while a shot, arena or preview is already running.
const motion = vi.hoisted(() => {
  const query = { matches: false, addEventListener() {}, removeEventListener() {} };
  const match = window.matchMedia.bind(window);
  vi.stubGlobal("matchMedia", name => name === "(prefers-reduced-motion: reduce)" ? query : match(name));
  return query;
});

const settings = settingsStore.getState();
const phase = gameStore.getState().roundPhase;
let ctx;

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  motion.matches = false;
  settingsStore.setState({ steadyCamera: false, impactFlashesEnabled: true });
  const gradient = { addColorStop() {} };
  ctx = new Proxy({
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    measureText: value => ({ width: value.length * 25 }),
    fillText: vi.fn(), rotate: vi.fn(), arc: vi.fn(), stroke: vi.fn(),
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  settingsStore.setState(settings);
  gameStore.setState({ roundPhase: phase });
});

describe("live reduced motion", () => {
  it("settles the podium mid-hop and keeps scores, names and the results deadline", () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, .1, 400);
    initCameraFollow(camera, CONFIG.camera);
    beginCinematicPodium(camera, new THREE.Vector3());
    const slots = ["Alpha", "Beta", "Gamma", "Delta"].map(name => ({ name }));
    const carts = slots.map(() => ({ mesh: new THREE.Group() }));
    carts[1].cupRival = "Kevin";
    const podium = createVictoryPodium(scene, camera, "rooftop", 0, 0);
    const pose = ms => podium.update(ms, false, carts, slots, [10, 8, 6, 4]);
    try {
      pose(780);
      pose(1095);
      const winner = scene.getObjectByName("podium-slot-0").children.at(-1);
      expect(winner.position.y).toBeGreaterThan(1.8);
      expect(playSfx).toHaveBeenCalledWith("victoryHop");
      motion.matches = true;
      pose(1100);
      expect(stopSfx).toHaveBeenCalledWith("victoryHop", 7);
      expect(winner.position.y).toBeCloseTo(1.217);
      expect(winner.rotation.y).toBeCloseTo(Math.PI + .4);
      expect(winner.scale.y).toBe(1);
      const eye = camera.position.clone();
      const washPivot = scene.getObjectByName("podium-slot-0").getObjectByName("podium-wash-pivot");
      expect(washPivot.rotation.z).toBe(0);
      ctx.rotate.mockClear();
      pose(1650);
      expect(camera.position.equals(eye)).toBe(true);
      expect(washPivot.rotation.z).toBe(0);
      expect(scene.getObjectByName("podium-slot-1").children.at(-1).position.y).toBeCloseTo(1.217);
      expect(scene.getObjectByName("basket-confetti").visible).toBe(false);
      expect(ctx.rotate).not.toHaveBeenCalled();
      expect(ctx.fillText).toHaveBeenCalledWith("ALPHA WINS", expect.any(Number), expect.any(Number));
      expect(ctx.fillText).toHaveBeenCalledWith(expect.stringContaining("10 PTS"), expect.any(Number), expect.any(Number));
      pose(PODIUM_WINNER_CAM_MS - 1);
      expect(document.querySelector(".victory-overlay")).not.toBeNull();
      pose(PODIUM_WINNER_CAM_MS);
      expect(document.querySelector(".victory-overlay")).toBeNull();
    } finally {
      podium.dispose();
    }
  });

  it("ignores projected foil and streamers in a still overlay and restores them for full motion", () => {
    const overlay = createVictoryOverlay();
    const tips = [new THREE.Vector3(240, 740), new THREE.Vector3(1360, 740)];
    const show = still => overlay.show(1.9, "ALPHA WINS", "10 PTS", still, true, true, "#22e6ff", tips, .42);
    try {
      show(true);
      expect(ctx.fillText).toHaveBeenCalled();
      expect(ctx.rotate).not.toHaveBeenCalled();
      expect(ctx.stroke).not.toHaveBeenCalled();
      expect(ctx.arc).not.toHaveBeenCalled();
      show(false);
      expect(ctx.rotate).toHaveBeenCalled();
      expect(ctx.stroke).toHaveBeenCalled();
      expect(ctx.arc).toHaveBeenCalled();
    } finally {
      overlay.dispose();
    }
  });

  it("stops shader bounce, audience updates, sweeps and pulses, then resumes without rebuilding", () => {
    vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
    initCrowd(new THREE.Scene(), { p1: { hex: 0xff2bd6 }, p2: { hex: 0x22e6ff } }, 44.3);
    applyCrowdBudget(500);
    const mesh = crowdLayers[0].mesh;
    const mat = /** @type {THREE.ShaderMaterial} */ (mesh.material);
    const { uBeatAmp, uReducedMotion, uTime } = mat.uniforms;
    const search = crowdSearchlightEntries[0];
    const point = crowdPointLightEntries.find(entry => entry.light).light;
    const snapshot = () => [
      uTime.value, crowdBulbInstancedMesh.instanceColor.version,
      ...search.target.position.toArray(), search.light.intensity, point.intensity,
    ];
    updateCrowd(1200);
    expect(uBeatAmp.value).toBeGreaterThan(0);
    expect(uReducedMotion.value).toBe(0);
    motion.matches = true;
    updateCrowd(1400);
    const still = snapshot();
    updateCrowd(3100, { phase: .8, low: .9 });
    expect(uBeatAmp.value).toBe(0);
    expect(uReducedMotion.value).toBe(1);
    expect(snapshot()).toEqual(still);
    motion.matches = false;
    updateCrowd(3300);
    expect(uBeatAmp.value).toBeGreaterThan(0);
    expect(uReducedMotion.value).toBe(0);
    expect(uTime.value).toBeGreaterThan(still[0]);
    expect(search.light.intensity).not.toBe(still.at(-2));
    expect(point.intensity).not.toBe(still.at(-1));
  });

  it("stops a feint, turntable, uniform and basket, and finishes pending lens moves", () => {
    vi.spyOn(globalThis, "requestAnimationFrame").mockReturnValue(1);
    gameStore.setState({ roundPhase: RoundPhase.LOBBY });
    const preview = new CartPreview();
    const basket = vi.fn(), rig = vi.fn();
    preview.cartGroup = new THREE.Group();
    preview.cartGroup.add(new THREE.Mesh(new THREE.BoxGeometry()));
    preview.cartGroup.userData.themedBasketState = { wrapper: { visible: true }, mixer: { update: basket } };
    preview._rig = { update: rig, dispose() {} };
    preview.camera = new THREE.PerspectiveCamera(42, 1.2, .1, 50);
    preview.renderer = {};
    preview._getContentSize = () => ({ width: 400, height: 300 });
    preview.setBasketPose({ animate: true });
    preview._lastFrameTime = 1000;
    preview._tick(1040);
    const yaw = preview._spinY;
    expect(preview._zoomTransition).not.toBeNull();
    expect(preview.applyShowroomFeint(11100)).toBe(true);
    motion.matches = true;
    preview._tick(1080);
    expect(preview._spinY).toBe(yaw);
    expect(preview._zoomMultiplier).toBe(1.22);
    expect(preview._zoomTransition).toBeNull();
    expect(preview._elevationTransition).toBeNull();
    expect(preview._showroomAnimating).toBe(false);
    expect(preview._showroomCameraPush).toBe(0);
    expect(preview.applyShowroomFeint(11100)).toBe(false);
    expect(basket).toHaveBeenCalledOnce();
    expect(rig).toHaveBeenCalledOnce();
    motion.matches = false;
    preview._tick(1120);
    expect(preview._spinY).toBeGreaterThan(yaw);
    expect(basket).toHaveBeenCalledTimes(2);
    expect(rig).toHaveBeenCalledTimes(2);
    preview.dispose();
  });

  it("leaves orbit and zoom under player control while stopping locker spin in either direction", () => {
    const view = new LockerCamera(() => motion.matches);
    motion.matches = true;
    const start = view.now.yaw;
    view.update(.04);
    expect(view.now.yaw).toBe(start);
    view.show("basket", { snap: true });
    const basket = view.now.yaw;
    motion.matches = false;
    view.update(.04);
    expect(view.now.yaw).toBeGreaterThan(basket);
    motion.matches = true;
    const target = view.goal.yaw;
    view.move({ yaw: .6, pitch: .15, zoom: 1.25 });
    view.update(.04);
    expect(view.now.yaw).toBeCloseTo(target + .6);
    expect(view.now.zoom).toBeCloseTo(1.5);
    motion.matches = false;
    view.update(.04);
    expect(view.now.yaw).toBeCloseTo(target + .6);
  });
});
