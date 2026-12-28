// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { beginCinematicPodium, initCameraFollow, PODIUM_WINNER_CAM_MS, updateCinematicPodium } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";
import { rankPodiumSlots } from "../../src/scoring/podiumOrder.js";
import { createVictoryPodium } from "../../src/effects/victoryPodium.js";
import { setPodiumOptionsOverride } from "../../src/effects/podiumOptions.js";
import { getPodiumTiltShiftState } from "../../src/effects/podiumTiltShift.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { playSfx, stopSfx } from "../../src/audioManager.js";
import { playPodiumCannon, playPodiumNote } from "../../src/sfxSynth.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn(() => 3), stopSfx: vi.fn() }));
vi.mock("../../src/sfxSynth.js", () => ({ playPodiumCannon: vi.fn(), playPodiumNote: vi.fn() }));
vi.mock("../../src/orchestration/cartIdentity.js", () => ({ displayCssColorForSlot: () => "#00ffff" }));
const slots = ["One", "Two", "Three", "Four"].map(name => ({ name }));
const scores = [9, 8, 8, 4];
const initial = settingsStore.getState();
let podium, scene, camera, carts, text;
const stage = () => scene.getObjectByName("victoryPodium");

beforeEach(() => {
  settingsStore.setState({ steadyCamera: false, impactFlashesEnabled: true });
  text = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    measureText: value => ({ width: value.length * 50 }),
    fillText: value => text.push(value),
  }, { get: (obj, prop) => obj[prop] ?? (() => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 16 / 9, .1, 400);
  initCameraFollow(camera, CONFIG.camera);
  beginCinematicPodium(camera, new THREE.Vector3());
  carts = slots.map(() => {
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    scene.add(mesh);
    return { mesh };
  });
});

afterEach(() => {
  podium?.dispose();
  setPodiumOptionsOverride(null);
  vi.restoreAllMocks();
  vi.clearAllMocks();
  settingsStore.setState(initial);
});

describe("Top of the World", () => {
  it("uses actual Cup places for the checklist and two distinct celebrations", () => {
    carts[1].cupRival = "Karen";
    carts[2].cupRival = "Kevin";
    podium = createVictoryPodium(scene, camera, "backrooms", 1, 0);
    const height = t => {
      podium.update(t, false, carts, slots, [4,9,8,3]);
      return stage().getObjectByName("podium-slot-2").children.at(-1).position.y;
    };
    expect(height(1650)).toBeGreaterThan(height(1910));
    expect(height(2170)).toBeGreaterThan(height(2450));
    expect(stage().getObjectByName("KarenChecklist").visible).toBe(true);
    expect(carts[2].mesh.position.y).toBe(0);
  });

  it.each(["CupEyewear","SunglassesVisor"])("lowers only the fourth-place stage copy of %s", name => {
    carts[3].cupRival = "Kevin";
    const original = carts[3].mesh.children[0];
    original.name = name;
    podium = createVictoryPodium(scene, camera, "backrooms", 1, 0);
    const position = t => {
      podium.update(t,false,carts,slots,scores);
      return stage().getObjectByName(name).matrix.elements[13];
    };
    const before = position(1100);
    const after = position(2600);
    expect(after).toBeLessThan(before);
    expect(position(2600)).toBe(after);
    expect(original.position.y).toBe(0);
  });

  it.each([0, 1, -1])("shows the correct winner from seat %i without cumulative motion", seat => {
    podium = createVictoryPodium(scene, camera, "rooftop", 1, seat, true);
    const pose = ms => podium.update(ms, false, carts, slots, scores);
    pose(0);
    const winner = stage().getObjectByName("podium-slot-1").children.at(-1);
    const other = stage().getObjectByName("podium-slot-0").children.at(-1);
    for (let t = 0; t < 1095; t += 8) pose(t);
    pose(1095);
    const height = winner.scale.y;
    for (let i = 0; i < 60; i++) pose(1095);
    expect(winner.scale.y).toBe(height);
    expect(winner.position.y).toBeCloseTo(1.977);
    expect(other.position.y).toBe(1.217);
    expect(playSfx).toHaveBeenCalledTimes(seat === 0 ? 0 : 1);
    settingsStore.setState({ steadyCamera: true });
    pose(1120);
    expect(winner.position.y).toBe(1.217);
    expect(winner.scale.y).toBe(1);
    expect(winner.rotation.x).toBe(0);
    if (seat !== 0) expect(stopSfx).toHaveBeenCalledWith("victoryHop", 3);
    expect(carts[1].mesh.position.y).toBe(0);
  });

  it.each([[1, false, true], [0, false, false], [1, true, false]])(
    "layers neon chips with foil for seat %i, steady camera %s", (seat, steadyCamera, active) => {
      settingsStore.setState({ steadyCamera, impactFlashesEnabled: false });
      const ctx = document.createElement("canvas").getContext("2d");
      const glow = vi.fn(), foil = vi.fn();
      ctx.arc = glow;
      ctx.rotate = foil;
      podium = createVictoryPodium(scene, camera, "rooftop", 1, seat);
      const pose = () => podium.update(2100, false, carts, slots, scores);
      pose();
      expect(glow.mock.calls.length > 0).toBe(active);
      // Each neon chip rotates once. The independent foil pass adds more rotations.
      expect(foil.mock.calls.length > glow.mock.calls.length).toBe(active);
      const first = glow.mock.calls.slice();
      glow.mockClear();
      pose();
      expect(glow.mock.calls).toEqual(first);
    },
  );

  it.each([1, "draw"])("renders broad parallel upward washes anchored to each deck without cones for result %s", result => {
    podium = createVictoryPodium(scene, camera, "classicRecord", result, 1);
    const pose = ms => podium.update(ms, false, carts, slots, scores);
    pose(540);
    const firstWash = stage().children[0].getObjectByName("podium-wash-primary");
    const initial = firstWash.material.opacity;
    pose(1800);
    if (result === 1) expect(firstWash.material.opacity).toBeGreaterThan(initial);
    expect(stage().children).toHaveLength(4);
    const angles = [];
    let lightCount = 0;
    stage().traverse(node => { if (node.isLight) lightCount += 1; });
    expect(lightCount).toBe(0);
    for (const column of stage().children) {
      const rig = column.getObjectByName("podium-light-wash");
      const pivot = column.getObjectByName("podium-wash-pivot");
      const primary = column.getObjectByName("podium-wash-primary");
      const veil = column.getObjectByName("podium-wash-veil");
      const deckGlow = column.getObjectByName("podium-deck-glow");
      expect(rig).toBeDefined();
      expect(primary.material.depthWrite).toBe(false);
      expect(primary.material.blending).toBe(THREE.AdditiveBlending);
      expect(primary.material.opacity).toBeGreaterThan(0.3);
      expect(veil.material.depthWrite).toBe(false);
      expect(deckGlow.material.depthWrite).toBe(false);
      // Wash stays strictly behind the cart and within the 3.70 half-pitch (1.85) so neighbors never intersect.
      expect(pivot.position.z).toBeLessThan(-0.5);
      const pts = primary.geometry.attributes.position;
      for (let i = 0; i < pts.count; i += 1) {
        expect(Math.abs(pts.getX(i))).toBeLessThanOrEqual(1.85);
      }
      angles.push(pivot.rotation.z);
    }
    // Common parallel direction across all four platforms and restrained movement.
    for (const angle of angles) {
      expect(angle).toBeCloseTo(angles[0], 6);
      expect(Math.abs(angle)).toBeLessThanOrEqual(0.05);
    }
    // Continuous subtle movement persists after the receipt arrives, and stops in reduced motion.
    pose(3500);
    const movingAngleA = stage().children[0].getObjectByName("podium-wash-pivot").rotation.z;
    pose(4600);
    const movingAngleB = stage().children[0].getObjectByName("podium-wash-pivot").rotation.z;
    expect(movingAngleB).not.toBeCloseTo(movingAngleA, 4);
    settingsStore.setState({ steadyCamera: true });
    pose(4800);
    const stillAngle = stage().children[0].getObjectByName("podium-wash-pivot").rotation.z;
    const stillOpacity = stage().children[0].getObjectByName("podium-wash-primary").material.opacity;
    expect(stillAngle).toBe(0);
    pose(6000);
    expect(stage().children[0].getObjectByName("podium-wash-pivot").rotation.z).toBe(0);
    expect(stage().children[0].getObjectByName("podium-wash-primary").material.opacity).toBe(stillOpacity);
    const release = vi.spyOn(firstWash.geometry, "dispose");
    podium.dispose();
    podium = null;
    expect(release).toHaveBeenCalledOnce();
  });

  it("supports legacy corner beams independently for matched baseline comparison", () => {
    setPodiumOptionsOverride({ lighting: "legacy", tiltShift: false });
    podium = createVictoryPodium(scene, camera, "classicRecord", 1, 1);
    podium.update(1800, false, carts, slots, scores);
    for (const column of stage().children) {
      const glow = column.getObjectByName("corner-beams");
      expect(glow).toBeDefined();
      expect(glow.geometry.attributes.position.count).toBe(16);
      expect(column.getObjectByName("podium-light-wash")).toBeUndefined();
    }
    expect(getPodiumTiltShiftState(camera)).toBeNull();
    podium.dispose();
    podium = null;
  });

  it("keeps the fireworks at the screen edges before and during the cannon burst", () => {
    const ctx = document.createElement("canvas").getContext("2d");
    const translate = vi.fn();
    ctx.translate = translate;
    podium = createVictoryPodium(scene, camera, "rooftop", 1, 1);
    for (const ms of [1440, 1920]) {
      translate.mockClear();
      podium.update(ms, false, carts, slots, scores);
      expect(translate).toHaveBeenCalledWith(40, 725);
      expect(translate).toHaveBeenCalledWith(1560, 725);
    }
    settingsStore.setState({ impactFlashesEnabled: false });
    translate.mockClear();
    podium.update(1950, false, carts, slots, scores);
    expect(translate).not.toHaveBeenCalledWith(40, 725);
    expect(translate).not.toHaveBeenCalledWith(1560, 725);
  });

  it.each([0, 1, 2, 3])("fires both floor cannons from their muzzles for seat %i", seat => {
    podium = createVictoryPodium(scene, camera, "rooftop", 1, seat);
    const win = seat === 1;
    podium.update(win ? 1480 : 1680, false, carts, slots, scores);
    const rig = stage().getObjectByName(win ? "basket-confetti" : "failed-cannon");
    camera.updateMatrixWorld();
    const barrels = rig.getObjectsByProperty("name", "party-cannon");
    const chips = rig.children.filter(c => c.isMesh);
    expect(barrels).toHaveLength(2);
    barrels.forEach((barrel, i) => {
      const base = stage().worldToLocal(barrel.parent.getWorldPosition(new THREE.Vector3()));
      expect(base.y).toBeCloseTo(0);
      expect(base.z).toBeGreaterThan(3);
      expect(base.x * (i ? 1 : -1)).toBeGreaterThan(5);
      const tip = barrel.localToWorld(new THREE.Vector3(0, 1.08, 0));
      expect(stage().worldToLocal(tip.clone()).z).toBeGreaterThan(base.z);
      const screen = tip.clone().project(camera);
      expect(Math.abs(screen.x)).toBeLessThan(.98);
      expect(Math.abs(screen.y)).toBeLessThan(.98);
      if (!win || !i) expect(chips[i].getWorldPosition(new THREE.Vector3()).distanceTo(tip)).toBeLessThan(.001);
    });
    if (!win) {
      podium.update(2700, false, carts, slots, scores);
      const model = rig.parent.children.at(-1);
      const chip = chips.find(c => c.visible).getWorldPosition(new THREE.Vector3());
      expect(model.worldToLocal(chip).y).toBeCloseTo(.54);
    }
  });

  it("winds once, fires three pieces per side and leaves one on the losing cart", () => {
    podium = createVictoryPodium(scene, camera, "rooftop", 1, 0);
    const pose = ms => podium.update(ms, false, carts, slots, scores);
    for (const ms of [1180, 1180, 1680, 1680, 1900]) pose(ms);
    expect(playPodiumCannon.mock.calls).toEqual([[false], [true]]);
    const rig = stage().getObjectByName("failed-cannon");
    expect(rig.parent.name).toBe("podium-slot-0");
    const count = () => rig.children.filter(c => c.isMesh && c.visible).length;
    expect(count()).toBe(6);
    const barrel = rig.getObjectByName("party-cannon");
    const loaded = barrel.rotation.z;
    const shell = barrel.children[0];
    const disposed = vi.spyOn(shell.geometry, "dispose");
    pose(2700);
    expect(count()).toBe(1);
    expect(Math.abs(barrel.rotation.z)).toBeGreaterThan(Math.abs(loaded));
    expect(stage().getObjectByName("basket-confetti")).toBeUndefined();
    podium.update(2750, true, carts, slots, scores);
    expect(rig.visible).toBe(false);
    podium.dispose();
    podium = null;
    expect(disposed).toHaveBeenCalledOnce();
  });

  it("bounces winner paper and keeps it on the presentation copy", () => {
    podium = createVictoryPodium(scene, camera, "rooftop", 1, 1);
    const pose = ms => podium.update(ms, false, carts, slots, scores);
    pose(2150);
    const paper = stage().getObjectByName("basket-confetti");
    const chip = paper.children.find(c => c.isMesh);
    const cart = paper.parent.children.at(-1);
    const height = () => cart.worldToLocal(chip.getWorldPosition(new THREE.Vector3())).y;
    const low = height();
    pose(2300);
    expect(height()).toBeGreaterThan(low + .2);
    pose(2800);
    expect(height()).toBeCloseTo(low);
    expect(carts[1].mesh.children).toHaveLength(1);
    expect(playPodiumCannon).not.toHaveBeenCalled();
  });

  it.each(["rooftop", "backrooms", "classicRecord", "zanzibar", "slickrockDivide", "lastCheckout"])(
    "keeps the entire lineup clear of the first receipt frame and after resize on %s", arena => {
      podium = createVictoryPodium(scene, camera, arena, 1, 3);
      for (const aspect of [16 / 9, 9 / 16, 1, 1.1, 4 / 3, 32 / 9]) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        podium.update(PODIUM_WINNER_CAM_MS, false, carts, slots, scores);
        camera.updateMatrixWorld();
        stage().updateMatrixWorld();
        // Include both outer edges of each nameplate and the full deck, not just the cart center.
        const frame = new THREE.Box3();
        for (const column of stage().children) {
          const deck = column.getObjectByName("podium-deck");
          frame.union(new THREE.Box3().setFromObject(deck).applyMatrix4(camera.matrixWorldInverse)
            .applyMatrix4(camera.projectionMatrix));
          frame.expandByPoint(column.localToWorld(new THREE.Vector3(0, 1.217, 0)).project(camera));
        }
        expect(frame.min.x).toBeGreaterThan(-1);
        expect(frame.max.x).toBeLessThan(aspect > 1.1 ? .24 : 1);
        expect(frame.min.y).toBeGreaterThan(aspect > 1.1 ? -1 : .1);
        expect(frame.max.y).toBeLessThan(1);
      }
      podium.dispose();
      expect(camera.view?.enabled).toBe(false);
      expect(camera.aspect).toBeCloseTo(32 / 9);
    },
  );

  it("restores the receipt framing after a lens reset without changing the field of view", () => {
    podium = createVictoryPodium(scene, camera, "rooftop", 1, 3);
    podium.update(500, true, carts, slots, scores);
    const projection = camera.projectionMatrix.clone();
    camera.clearViewOffset();
    podium.update(620, true, carts, slots, scores);
    expect(camera.projectionMatrix.equals(projection)).toBe(true);
  });

  it("pins the sudden-death winner, breaks other ties by slot and handles a draw", () => {
    expect(rankPodiumSlots(3, scores)).toEqual([3, 0, 1, 2]);
    expect(rankPodiumSlots("draw", {})).toEqual([0, 1, 2, 3]);
    podium = createVictoryPodium(scene, camera, "rooftop", "draw", 0);
    podium.update(1750, false, carts, slots, scores);
    expect(new Set(stage().children.map(c => c.position.y)).size).toBe(1);
    expect(text).toContain("DRAW");
    expect(text).not.toContain("1");
    expect(playPodiumNote).not.toHaveBeenCalled();
  });

  it("fades the whole victory canvas during the last quarter second, then removes it", () => {
    podium = createVictoryPodium(scene, camera, "classicRecord", 1, 1);
    const pose = ms => podium.update(ms, false, carts, slots, scores);
    pose(2750);
    const canvas = document.querySelector(".victory-overlay");
    expect(canvas.style.opacity).toBe("1");
    pose(2875);
    expect(Number(canvas.style.opacity)).toBeCloseTo(.5);
    pose(3000);
    expect(canvas.isConnected).toBe(false);
    expect(stage()).toBeDefined();
  });

  it("uses the same winner after a late score, ignores repeat frames and skips without extra notes", () => {
    podium = createVictoryPodium(scene, camera, "lastCheckout", 3, 3);
    podium.update(250, false, carts, slots, scores);
    expect(stage()).toBeUndefined();
    for (const t of [340, 340, 520, 520, 1800]) podium.update(t, false, carts, slots, scores);
    expect(playPodiumNote).toHaveBeenCalledTimes(3);
    podium.update(1801, false, carts, slots, [9, 8, 8, 7]);
    expect(text).toContain("FOUR WINS");
    expect(text).toContain("THE LAST CHECKOUT    /    7 PTS");
    expect(stage().children[0].name).toBe("podium-slot-3");
    podium.update(1900, true, carts, slots, [9, 8, 8, 7]);
    expect(playPodiumNote).toHaveBeenCalledTimes(3);
    expect(document.querySelector(".victory-overlay")).toBeNull();
    expect(stage().children[0].position.y).toBe(2.64);
    const eye = camera.position.clone();
    updateCinematicPodium(camera, 1 / 30);
    expect(camera.position.equals(eye)).toBe(true);
    podium.dispose();
    expect(stage()).toBeUndefined();
    expect(document.body.classList.contains("victory-podium")).toBe(false);
  });

  it("rebuilds KO parts and instance counts without moving or disposing live assets", () => {
    const cart = carts[0], frame = cart.mesh.children[0];
    const dispose = vi.spyOn(frame.geometry, "dispose");
    const items = new THREE.InstancedMesh(frame.geometry, frame.material, 5);
    items.count = 3;
    frame.name = "detached";
    frame.position.set(21, 8, 15);
    scene.add(frame);
    cart.mesh.add(items);
    cart._shatterState = { parts: [{ mesh: frame, cartMatrix: new THREE.Matrix4().makeTranslation(.1, .2, .3) }] };
    podium = createVictoryPodium(scene, camera, "zanzibar", 0, 2);
    podium.update(1350, false, carts, slots, scores);
    const copy = stage().getObjectByName("detached");
    expect(copy.geometry).toBe(frame.geometry);
    expect(copy.matrix.elements.slice(12, 15)).toEqual([.1, .2, .3]);
    expect(stage().getObjectByProperty("isInstancedMesh", true).count).toBe(3);
    expect(playPodiumNote).not.toHaveBeenCalled();
    podium.dispose();
    expect(frame.parent).toBe(scene);
    expect(frame.position.toArray()).toEqual([21, 8, 15]);
    expect(dispose).not.toHaveBeenCalled();
  });

  it("silences the record light through results and restores it on exit", () => {
    const spindle = new THREE.PointLight(0xff2bd6, 144);
    spindle.name = "classicSpindleLight";
    scene.add(spindle);
    podium = createVictoryPodium(scene, camera, "classicRecord", 1, 1);
    const pose = ms => podium.update(ms, false, carts, slots, scores);
    pose(150);
    expect(spindle.intensity).toBe(144);
    pose(500);
    expect(spindle.intensity).toBe(0);
    spindle.intensity = 132;
    pose(3500);
    expect(spindle.intensity).toBe(0);
    expect(spindle.visible).toBe(true);
    podium.dispose();
    podium = null;
    expect(spindle.intensity).toBe(144);
  });

  it("accepts a late cart, rebuilds it after respawn and leaves an empty slot safe", () => {
    const player = carts[1];
    carts[1] = null;
    podium = createVictoryPodium(scene, camera, "rooftop", 1, -1);
    podium.update(700, false, carts, slots, scores);
    const column = stage().children[0];
    const initialCount = column.children.length;
    carts[1] = player;
    podium.update(800, false, carts, slots, scores);
    const first = column.children.at(-1);
    expect(column.children.length).toBe(initialCount + 1);
    player._materialCache = {};
    podium.update(900, false, carts, slots, scores);
    expect(first.parent).toBeNull();
    expect(column.children.length).toBe(initialCount + 1);
  });

  it.each([9 / 16, 16 / 9, 32 / 9])("keeps the steady shot still and all four carts in frame at %f", aspect => {
    settingsStore.setState({ steadyCamera: true });
    camera.aspect = aspect;
    podium = createVictoryPodium(scene, camera, "backrooms", 2, 1);
    podium.update(10, false, carts, slots, scores);
    const eye = camera.position.clone();
    const rotation = camera.quaternion.clone();
    for (const elapsed of [640, 1320, 2470, 3010]) {
      podium.update(elapsed, false, carts, slots, scores);
      expect(camera.position.equals(eye)).toBe(true);
      expect(camera.quaternion.equals(rotation)).toBe(true);
      expect(camera.userData.followState.roll).toBe(0);
    }
    camera.updateMatrixWorld();
    for (const column of stage().children) {
      const center = column.localToWorld(new THREE.Vector3(0, 1.217, 0)).project(camera);
      expect(Math.abs(center.x)).toBeLessThan(.9);
      expect(Math.abs(center.y)).toBeLessThan(.9);
    }
  });
});
