// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import * as audio from "../../src/audioManager.js";
import * as models from "../../src/carts/cartRaveGltf.js";
import { CART_COLORS } from "../../src/config.js";
import { createStaffRefreshmentsVisuals } from "../../src/modes/staffRefreshmentsVisuals.js";
import { createStaffRefreshments } from "../../src/modes/staffRefreshments.js";
import { getCupMatch } from "../../src/progression/shiftCups.js";
import {
  clearStaffRefreshments, getStaffRefreshments, prepareStaffRefreshmentsRound,
  updateStaffRefreshmentsRound, warmStaffRefreshmentsProps,
} from "../../src/modes/staffRefreshmentsRound.js";

vi.mock("../../src/progression/shiftCups.js", () => ({ getCupMatch: vi.fn() }));

/** Stub 2D canvas so procedural fruit textures build cleanly in happy-dom. */
function installCanvasStub() {
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    /** @type {any} */ (new Proxy({}, {
      get: (_, key) => /Gradient$/.test(String(key)) ? () => ({ addColorStop() {} }) : () => {},
      set: () => true,
    })),
  );
}

describe("Staff Refreshments visuals (Match 5)", () => {
  beforeEach(() => {
    installCanvasStub();
  });

  afterEach(() => {
    clearStaffRefreshments();
    vi.mocked(getCupMatch).mockReset();
    vi.restoreAllMocks();
  });

  it("plays one delivery for each new zone, including the larger closing shipment", () => {
    const play = vi.spyOn(audio, "playSfx");
    const scene = new THREE.Scene();
    vi.mocked(getCupMatch).mockReturnValue({
      id: "attempt", matchIndex: 4, levelId: "backrooms", rules: "blueLightSpecial", difficulty: "medium",
    });
    const view = { variant: "staffRefreshments", index: 0, zoneX: 10, zoneZ: 10, closingShift: false };
    prepareStaffRefreshmentsRound(scene, "solo");
    updateStaffRefreshmentsRound(scene, [], { phase: "countdown" }, view, .016);
    expect(play).not.toHaveBeenCalled();
    for (const index of [0, 0, 1, 1, 2, 2]) {
      view.index = index;
      view.closingShift = index === 2;
      updateStaffRefreshmentsRound(scene, [], { phase: "running" }, view, .016);
      expect(play).toHaveBeenCalledTimes(index + 1);
      expect(play).toHaveBeenLastCalledWith("crateShipment", undefined, { volume: .78 });
    }
  });

  it("warms the match lights and props without starting scoring or showing them during countdown", () => {
    const scene = new THREE.Scene();
    vi.mocked(getCupMatch).mockReturnValue({
      id: "attempt", matchIndex: 4, levelId: "backrooms", rules: "blueLightSpecial", difficulty: "medium",
    });
    prepareStaffRefreshmentsRound(scene, "friends");
    expect(scene.children).toHaveLength(0);
    prepareStaffRefreshmentsRound(scene, "solo");
    const root = scene.getObjectByName("Staff Refreshments");
    const lights = root.children.filter(obj => obj.isLight);
    const supervisor = root.getObjectByName("Supervising Gary");
    const finish = warmStaffRefreshmentsProps();
    expect(supervisor.visible).toBe(true);
    finish();
    updateStaffRefreshmentsRound(scene, [], { phase: "countdown" }, null, 0);
    expect(getStaffRefreshments()).toBeNull();
    expect(root.parent).toBe(scene);
    expect(supervisor.visible).toBe(false);
    expect(lights.length).toBeGreaterThan(0);
    expect(lights.every(light => light.visible && light.intensity === 0)).toBe(true);
    const view = { variant: "staffRefreshments", index: 0, zoneX: 10, zoneZ: 10 };
    updateStaffRefreshmentsRound(scene, [], { phase: "running" }, view, .016);
    expect(getStaffRefreshments()?.zoneIndex).toBe(0);
    expect(scene.getObjectByName("Staff Refreshments")).toBe(root);
    expect(supervisor.visible).toBe(true);
    expect(lights.some(light => light.intensity > 0)).toBe(true);
    updateStaffRefreshmentsRound(scene, [], { phase: "countdown" }, null, 0);
    expect(getStaffRefreshments()).toBeNull();
    expect(root.parent).toBe(scene);
    expect(supervisor.visible).toBe(false);
    expect(lights.every(light => light.intensity === 0)).toBe(true);
    updateStaffRefreshmentsRound(scene, [], { phase: "running" }, view, .016);
    expect(getStaffRefreshments()?.zoneIndex).toBe(0);
    clearStaffRefreshments();
    expect(scene.children).toHaveLength(0);
  });

  it("keeps only dimmed lights on the menu backdrop until the next session or arena", () => {
    const scene = new THREE.Scene();
    vi.mocked(getCupMatch).mockReturnValue({
      id: "menu", matchIndex: 4, levelId: "backrooms", rules: "blueLightSpecial", difficulty: "easy",
    });
    prepareStaffRefreshmentsRound(scene, "solo");
    const root = scene.getObjectByName("Staff Refreshments");
    const lights = root.children.filter(obj => obj instanceof THREE.Light);
    updateStaffRefreshmentsRound(scene, [], { phase: "running" },
      { variant: "staffRefreshments", index: 4, zoneX: 10, zoneZ: 10, closingShift: true }, .016);
    expect(lights.some(light => light.intensity > 0)).toBe(true);
    clearStaffRefreshments({ keepMenuLights: true });
    expect(root.parent).toBeNull();
    expect(getStaffRefreshments()).toBeNull();
    expect(scene.children).toEqual(lights);
    expect(lights.every(light => light.visible && light.intensity === 0)).toBe(true);
    clearStaffRefreshments();
    expect(scene.children).toHaveLength(0);
  });

  it("keeps the warmed lights through replay and results, then releases them on exit", () => {
    const scene = new THREE.Scene();
    vi.mocked(getCupMatch).mockReturnValue({
      id: "final", matchIndex: 4, levelId: "backrooms", rules: "blueLightSpecial", difficulty: "easy",
    });
    prepareStaffRefreshmentsRound(scene, "solo");
    const root = scene.getObjectByName("Staff Refreshments");
    const lights = root.children.filter(obj => obj.isLight);
    const view = { variant: "staffRefreshments", index: 4, zoneX: 10, zoneZ: 10, closingShift: true };
    updateStaffRefreshmentsRound(scene, [], { phase: "running" }, view, .016);
    const engine = getStaffRefreshments();
    expect(lights.some(light => light.intensity > 0)).toBe(true);
    expect(root.getObjectByName("Supervising Gary").visible).toBe(true);

    for (const frame of [view, null, null]) {
      updateStaffRefreshmentsRound(scene, [], { phase: "podium" }, frame, .016);
      expect(getStaffRefreshments()).toBeNull();
      expect(engine.zoneIndex).toBe(-1);
      expect(root.parent).toBe(scene);
      expect(lights.every(light => light.parent === root && light.visible && light.intensity === 0)).toBe(true);
      root.traverseVisible(obj => {
        if (obj instanceof THREE.Sprite) expect(obj.material.opacity).toBe(0);
        if (!(obj instanceof THREE.Mesh)) return;
        // The wreckage pool keeps empty instances around for a restart.
        expect(obj).toBeInstanceOf(THREE.InstancedMesh);
        const matrix = new THREE.Matrix4();
        for (let i = 0; i < obj.count; i++) {
          obj.getMatrixAt(i, matrix);
          expect(matrix.getMaxScaleOnAxis()).toBe(0);
        }
      });
    }

    vi.mocked(getCupMatch).mockReturnValue(null);
    updateStaffRefreshmentsRound(scene, [], { phase: "lobby" }, null, .016);
    expect(root.parent).toBeNull();
    expect(scene.children).toHaveLength(0);
  });

  it("warms the cached green cart with Gary's film outfit, seats each tire and preserves the GLB", () => {
    const scene = new THREE.Scene();
    const cart = new THREE.Group(), model = new THREE.Group();
    cart.add(model);
    model.scale.setScalar(2);
    const tire = new THREE.BoxGeometry(.1, .32, .32);
    const map = new THREE.Texture();
    const rubber = new THREE.MeshStandardMaterial({ map });
    const shared = [tire, map].map(asset => vi.spyOn(asset, "dispose"));
    const material = vi.spyOn(rubber, "dispose");
    const casters = Array.from({ length: 4 }, (_, i) => {
      const swivelPivot = new THREE.Group();
      const rollPivot = new THREE.Mesh(tire, rubber);
      swivelPivot.position.set(i % 2 ? .4 : -.4, -.5 + i * .0007, i < 2 ? .45 : -.45);
      swivelPivot.add(rollPivot);
      model.add(swivelPivot);
      return { swivelPivot, rollPivot };
    });
    cart.userData.cartVisual = { casters };
    vi.spyOn(models, "isRaveGltfSourceReady").mockReturnValue(true);
    const create = vi.spyOn(models, "createRaveGltfCartInstance").mockReturnValue(cart);
    const prepare = vi.spyOn(models, "prepareRaveGltfCart").mockReturnValue({});
    const visuals = createStaffRefreshmentsVisuals(scene);
    const finish = visuals.warmProps();
    expect(create).toHaveBeenCalledWith("goldMirror");
    expect(prepare).toHaveBeenCalledWith(cart, CART_COLORS.green.hex, "classic");
    expect(cart.getObjectByName("RegionalProduce")).toBeTruthy();
    expect(cart.getObjectByName("PerfectTie")).toBeTruthy();
    expect(cart.getObjectByName("CupEyewear").position.z).toBeCloseTo(-1.265);
    finish();

    const state = createStaffRefreshments("medium");
    state.closingShift = true;
    visuals.update(state, [], 1 / 60);
    expect(cart.parent.position.y).toBeGreaterThan(0);
    visuals.update(state, [], 1 / 60, true);
    scene.updateMatrixWorld(true);
    const pallet = visuals.root.getObjectByName("SupervisorPalletDais");
    const top = new THREE.Box3().setFromObject(pallet).max.y;
    for (const { rollPivot } of casters) {
      expect(new THREE.Box3().setFromObject(rollPivot).min.y).toBeCloseTo(top, 6);
    }
    visuals.dispose();
    expect(cart.parent).toBeNull();
    expect(material).toHaveBeenCalledTimes(1);
    for (const spy of shared) expect(spy).not.toHaveBeenCalled();
    tire.dispose();
    map.dispose();
  });

  it("preserves module-shared cart geometries & materials on dispose while releasing per-instance resources", () => {
    const scene = new THREE.Scene();
    const visuals = createStaffRefreshmentsVisuals(scene);

    const garyCart = visuals.root.getObjectByName("CartVisual");
    expect(garyCart).toBeTruthy();

    const sharedGeos = new Set();
    const ownedGeos = new Set();
    const sharedMats = new Set();
    const ownedMats = new Set();

    garyCart.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry) {
        if (obj.userData?.isSharedGeometry) sharedGeos.add(obj.geometry);
        else ownedGeos.add(obj.geometry);
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.userData?.isSharedMaterial) sharedMats.add(m);
        else ownedMats.add(m);
      }
    });

    // Exclude CupActor meshes from owned-cart spies (garyActor.dispose() handles those before cart traverse).
    const garyActorGroup = garyCart.getObjectByName("CupActor-gary");
    garyActorGroup?.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      ownedGeos.delete(obj.geometry);
      ownedMats.delete(obj.material);
    });

    expect(sharedGeos.size).toBeGreaterThan(0);
    expect(ownedGeos.size).toBeGreaterThan(0);
    expect(sharedMats.size).toBeGreaterThan(0);
    expect(ownedMats.size).toBeGreaterThan(0);

    const sharedGeoSpies = [...sharedGeos].map((g) => vi.spyOn(g, "dispose"));
    const ownedGeoSpies = [...ownedGeos].map((g) => vi.spyOn(g, "dispose"));
    const sharedMatSpies = [...sharedMats].map((m) => vi.spyOn(m, "dispose"));
    const ownedMatSpies = [...ownedMats].map((m) => vi.spyOn(m, "dispose"));

    const dais = /** @type {THREE.Mesh} */ (visuals.root.getObjectByName("SupervisorPalletDais"));
    const daisMat = /** @type {THREE.MeshStandardMaterial} */ (dais.material);
    const daisGeoSpy = vi.spyOn(dais.geometry, "dispose");
    const daisMatSpy = vi.spyOn(daisMat, "dispose");
    const daisMapSpy = vi.spyOn(daisMat.map, "dispose");
    const daisRoughSpy = vi.spyOn(daisMat.roughnessMap, "dispose");

    visuals.dispose();

    expect(visuals.root.parent).toBeNull();
    for (const s of sharedGeoSpies) expect(s).not.toHaveBeenCalled();
    for (const s of sharedMatSpies) expect(s).not.toHaveBeenCalled();
    for (const s of ownedGeoSpies) expect(s).toHaveBeenCalledTimes(1);
    for (const s of ownedMatSpies) expect(s).toHaveBeenCalledTimes(1);
    expect(daisGeoSpy).toHaveBeenCalledTimes(1);
    expect(daisMatSpy).toHaveBeenCalledTimes(1);
    expect(daisMapSpy).toHaveBeenCalledTimes(1);
    expect(daisRoughSpy).toHaveBeenCalledTimes(1);
  });

  it("seats Supervising Gary cleanly atop a textured slatted wooden pallet without clipping", () => {
    const scene = new THREE.Scene();
    const visuals = createStaffRefreshmentsVisuals(scene);
    visuals.root.updateMatrixWorld(true);

    const supervisor = visuals.root.getObjectByName("Supervising Gary");
    const dais = /** @type {THREE.Mesh} */ (supervisor.getObjectByName("SupervisorPalletDais"));
    const garyCart = supervisor.getObjectByName("CartVisual");
    expect(dais).toBeTruthy();
    expect(garyCart).toBeTruthy();

    // Wooden pallet material must carry procedural wood textures (no flat untextured surface).
    const mat = /** @type {THREE.MeshStandardMaterial} */ (dais.material);
    expect(mat.map).toBeInstanceOf(THREE.DataTexture);
    expect(mat.roughnessMap).toBeInstanceOf(THREE.DataTexture);
    expect(mat.vertexColors).toBe(true);

    // Pallet top sits at y ≈ -0.005 in supervisor space; Gary's wheels rest cleanly on top without penetrating.
    dais.geometry.computeBoundingBox();
    const daisTopWorld = new THREE.Box3().setFromObject(dais).max.y;
    const cartMinWorld = new THREE.Box3().setFromObject(garyCart).min.y;
    expect(dais.geometry.boundingBox.max.y).toBeCloseTo(-0.005, 4);
    expect(cartMinWorld).toBeGreaterThanOrEqual(daisTopWorld - 0.001);
    expect(cartMinWorld - daisTopWorld).toBeLessThan(0.01);

    visuals.dispose();
  });

  it("turns Supervising Gary's front (-Z) toward the active zone and animates his tie/frames", () => {
    const scene = new THREE.Scene();
    const visuals = createStaffRefreshmentsVisuals(scene);
    const state = createStaffRefreshments("medium");

    const supervisor = visuals.root.getObjectByName("Supervising Gary");
    const garyBody = supervisor.getObjectByName("SupervisingGaryBody");
    const tie = garyBody.getObjectByName("PerfectTie");
    const eyewear = garyBody.getObjectByName("EyewearTrim");
    expect(tie).toBeTruthy();
    expect(eyewear).toBeTruthy();

    // Zone at center (0, 0): Gary stands at (0, 1.35, -42.5), so cart front (-Z) must face +Z.
    state.zoneX = 0;
    state.zoneZ = 0;
    state.time = 0.5;
    visuals.update(state, [], 1 / 60, false);
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), garyBody.rotation.y);
    const toZone = new THREE.Vector3(
      state.zoneX - supervisor.position.x,
      0,
      state.zoneZ - supervisor.position.z,
    ).normalize();
    expect(forward.dot(toZone)).toBeCloseTo(1, 5);
    expect(Math.abs(tie.rotation.z)).toBeGreaterThan(0.01);

    // Zone off to the east-south quadrant (+18, 12): forward vector still aligns cleanly.
    state.zoneX = 18;
    state.zoneZ = 12;
    state.closingShift = true;
    for (let i = 0; i < 15; i += 1) {
      state.time += 1 / 60;
      visuals.update(state, [], 1 / 60, false);
    }
    const forwardEast = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), garyBody.rotation.y);
    const toEast = new THREE.Vector3(
      state.zoneX - supervisor.position.x,
      0,
      state.zoneZ - supervisor.position.z,
    ).normalize();
    expect(forwardEast.dot(toEast)).toBeCloseTo(1, 5);
    expect(Math.abs(eyewear.rotation.z)).toBeGreaterThan(0.005);

    visuals.dispose();
  });
});
