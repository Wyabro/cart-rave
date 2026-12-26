// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BASKET_COLLECTIONS,
  BASKET_COLLECTION_IDS,
  assignNpcBaskets,
  DEFAULT_BASKET_ID,
  getBasketCollection,
  isGlbBasket,
  normalizeBasketId,
} from "../shared/baskets.js";
import {
  CUSTOMIZE_STORAGE_KEY,
  invalidateCustomizationCache,
  loadPlayerCustomization,
  resolveCartBasketForSlot,
  savePlayerCustomization,
} from "../src/carts/customization.js";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { BASKET_UNLOCKS, rarityRank } from "../src/unlockConfig.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  __setBasketCacheForTest,
  getBasketSpillHistory,
  recordBasketSpillEvent,
  resetBasketSpills,
  setPendingSpillFillLevel,
  setThemedBasketFillLevel,
  spillViewPosition,
  syncPreviewBasketOnCart,
  syncThemedBasketOnCart,
  removeThemedBasketFromCart,
  themedBasketVisibleCountForFillLevel,
  THEMED_SPILL_POOL_SIZE,
  triggerThemedBasketSpill,
  updateBasketVisuals,
} from "../src/effects/basketVisuals.js";
import { cleanupShatter, triggerCartShatter } from "../src/cartShatter.js";
import { cargoFillLevelFor } from "../src/cargoLoad.js";
import { buildDeterministicGroceryModelOrder, triggerSpill as triggerGroceryPoolSpill } from "../src/effects/groceryPool.js";
import { createDevControl } from "../src/dev/devControl.js";
import { doRespawn } from "../src/entities.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

describe("BASKET-08 shared basket registry", () => {
  it("lifts only local Sundial fall cargo without mutating the event", async () => {
    const { setWaterDeathEnvironment } = await import("../src/effects/waterDeathFx.js");
    const { Scene } = await import("three");
    const rim = Object.freeze({ x: 29, y: .5, z: 0 });
    const cart = { isShattering: true, _shatterDeathPos: { x: 30, y: -10, z: 1 } };
    setWaterDeathEnvironment({ scene: new Scene(), waterY: -6 });
    try {
      expect(spillViewPosition(cart, cart, rim)).toEqual({ x: 30, y: -5.92, z: 1 });
      expect(spillViewPosition(cart, {}, rim)).toBe(rim);
    } finally {
      setWaterDeathEnvironment(null);
    }
  });
  it("keeps the local fall burst in the death camera and the remote burst at the rim", () => {
    const rim = Object.freeze({ x: 29, y: 0.5, z: 0 });
    const cart = { mesh: { position: { x: 30, y: -29, z: 1 } } };
    expect(spillViewPosition(cart, cart, rim)).toEqual(cart.mesh.position);
    expect(spillViewPosition(cart, {}, rim)).toBe(rim);
    const hit = { x: 5, y: 1, z: 0 };
    expect(spillViewPosition(cart, cart, hit)).toBe(hit);
    const guest = { isShattering: true, _shatterDeathPos: { x: 29, y: -61, z: 2 } };
    expect(spillViewPosition(guest, guest, rim)).toEqual(guest._shatterDeathPos);
  });
  it("lists all twelve collections from free to rarest", () => {
    expect(DEFAULT_BASKET_ID).toBe("groceries");
    expect(BASKET_COLLECTION_IDS).toEqual([
      "groceries",
      "breakfast-of-champions",
      "night-shift",
      "clean-up",
      "desert-loot",
      "sweet-tooth",
      "splash-pack",
      "rocket-fuel",
      "rave-crew",
      "triple-scoop",
      "claw-machine",
      "jackpot",
    ]);
    const ranks = BASKET_COLLECTION_IDS.map((id) => id === "groceries" ? 0 : rarityRank(BASKET_UNLOCKS[id]));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(BASKET_COLLECTIONS.map((b) => b.label)).toEqual([
      "Groceries",
      "Breakfast of Champions",
      "Night Shift",
      "Clean Up",
      "Desert Loot",
      "Sweet Tooth",
      "Got Milk?",
      "Rocket Fuel",
      "Rave Crew",
      "Alien Abduction",
      "Claw Machine",
      "Jackpot",
    ]);
  });

  it("normalizes all twelve enabled ids and falls back unknown/malformed ids to groceries", () => {
    for (const id of BASKET_COLLECTION_IDS) {
      expect(normalizeBasketId(id)).toBe(id);
      expect(normalizeBasketId(`  ${id}  `)).toBe(id);
    }
    expect(normalizeBasketId("vinyl-junkie")).toBe("groceries");
    expect(normalizeBasketId("empty")).toBe("groceries");
    expect(normalizeBasketId("unknown-basket")).toBe("groceries");
    expect(normalizeBasketId("")).toBe("groceries");
    expect(normalizeBasketId(null)).toBe("groceries");
    expect(normalizeBasketId(undefined)).toBe("groceries");
    expect(normalizeBasketId(42)).toBe("groceries");
  });

  it("distinguishes GroceryPool default from GLB themed baskets and wires Dance/Idle clips", () => {
    expect(isGlbBasket("groceries")).toBe(false);
    expect(isGlbBasket("rave-crew")).toBe(true);
    expect(getBasketCollection("rave-crew")).toMatchObject({
      id: "rave-crew",
      modelPath: "models/baskets/rave-crew.glb",
      layoutPath: "models/baskets/rave-crew.json",
      loopClip: "Dance",
      loopSpeed: 1,
    });
    for (const id of [
      "breakfast-of-champions",
      "desert-loot",
      "night-shift",
      "clean-up",
      "claw-machine",
      "jackpot",
      "sweet-tooth",
      "rocket-fuel",
      "splash-pack",
      "triple-scoop",
    ]) {
      expect(isGlbBasket(id)).toBe(true);
      expect(getBasketCollection(id)).toMatchObject({
        id,
        modelPath: `models/baskets/${id}.glb`,
        layoutPath: `models/baskets/${id}.json`,
        loopClip: "Idle",
        loopSpeed: 1,
      });
    }
  });

  it("ships all eleven GLBs with matched JSON layouts in public/models/baskets/", () => {
    const glbIds = BASKET_COLLECTION_IDS.filter((id) => id !== "groceries");
    for (const id of glbIds) {
      const glbPath = path.resolve(process.cwd(), "public/models/baskets", `${id}.glb`);
      expect(fs.existsSync(glbPath)).toBe(true);
      expect(fs.statSync(glbPath).size).toBeGreaterThan(10000);
    }
    for (const id of glbIds) {
      const jsonPath = path.resolve(process.cwd(), "public/models/baskets", `${id}.json`);
      expect(fs.existsSync(jsonPath)).toBe(true);
      const layout = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      expect(Array.isArray(layout.stages)).toBe(true);
      expect(layout.stages).toHaveLength(4);
      expect(Array.isArray(layout.base)).toBe(true);
      expect(layout.base.length).toBeGreaterThan(0);
    }
  });
});

describe("BASKET-01 customization persistence & slot resolution", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", createMemoryStorage());
    invalidateCustomizationCache();
  });

  it("defaults to groceries and persists rave-crew across reloads", () => {
    const initial = loadPlayerCustomization();
    expect(initial.basketId).toBe("groceries");

    const saved = savePlayerCustomization({ basketId: "rave-crew" });
    expect(saved.basketId).toBe("rave-crew");

    // Partial update must preserve basketId.
    const afterPattern = savePlayerCustomization({ pattern: "classic" });
    expect(afterPattern.basketId).toBe("rave-crew");

    // Simulate reload from localStorage.
    invalidateCustomizationCache();
    const reloaded = loadPlayerCustomization();
    expect(reloaded.basketId).toBe("rave-crew");

    const raw = JSON.parse(localStorage.getItem(CUSTOMIZE_STORAGE_KEY) || "{}");
    expect(raw.basketId).toBe("rave-crew");
  });

  it("falls back to groceries for unknown persisted or saved basketId", () => {
    localStorage.setItem(CUSTOMIZE_STORAGE_KEY, JSON.stringify({ basketId: "invalid-id" }));
    invalidateCustomizationCache();
    expect(loadPlayerCustomization().basketId).toBe("groceries");

    const saved = savePlayerCustomization({ basketId: "not-a-basket" });
    expect(saved.basketId).toBe("groceries");
  });

  it("resolves basketId for local human, remote human, unknown remote, and NPC", () => {
    savePlayerCustomization({ basketId: "rave-crew" });

    expect(
      resolveCartBasketForSlot(
        { kind: "human", connId: "me", basketId: "groceries" },
        { youConnId: "me" },
      ),
    ).toBe("rave-crew");

    expect(
      resolveCartBasketForSlot(
        { kind: "human", connId: "peer-1", basketId: "rave-crew" },
        { youConnId: "me" },
      ),
    ).toBe("rave-crew");

    expect(
      resolveCartBasketForSlot(
        { kind: "human", connId: "peer-2", basketId: "bogus" },
        { youConnId: "me" },
      ),
    ).toBe("groceries");

    expect(
      resolveCartBasketForSlot(
        { kind: "npc", connId: null, basketId: "rave-crew" },
        { youConnId: "me" },
      ),
    ).toBe("rave-crew");
    expect(resolveCartBasketForSlot({ kind: "npc" })).toBe("groceries");
  });

  it("deals distinct baskets to Solo opponents without changing the player or rerolling", () => {
    const slots = [{ kind: "human", basketId: "night-shift" }, ...Array.from({ length: 3 }, () => ({ kind: "npc", basketId: null }))];
    assignNpcBaskets(slots);
    const ids = slots.map(slot => slot.basketId);
    expect(ids[0]).toBe("night-shift");
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(BASKET_COLLECTION_IDS).toContain(id);
    assignNpcBaskets(slots);
    expect(slots.map(slot => slot.basketId)).toEqual(ids);
  });
});

describe("BASKET-01 Customize screen markup & spill dispatch", () => {
  it("keeps the basket grid and separates wheel, grip and employee choices", () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf8");
    const tabMatches = [...html.matchAll(/<button[^>]*data-tab="([^"]+)"/g)]
      .map((m) => m[1]);
    expect(tabMatches).toEqual(["body", "sunglasses", "pattern", "basket", "wheels", "grips", "parts"]);
    expect(html).not.toContain('id="lk-save"');
    expect(html).toContain('id="cr-customize-section-basket"');
    expect(html).toContain('id="cr-customize-basket-row"');
    expect(html).toContain('aria-label="Choose themed basket collection"');
  });

  it("delegates Groceries spills to GroceryPool and intercepts GLB baskets", () => {
    expect(
      triggerThemedBasketSpill({
        scene: null,
        cartId: "0",
        basketId: "groceries",
      }),
    ).toBe(false);

    expect(
      triggerThemedBasketSpill({
        scene: null,
        cartId: "0",
        basketId: "rave-crew",
      }),
    ).toBe(true);
  });

  it("ships all twelve WebP thumbnails in public/brand/baskets/ and wires thumbPath", () => {
    const expected = [
      "groceries",
      "rave-crew",
      "breakfast-of-champions",
      "desert-loot",
      "night-shift",
      "clean-up",
      "claw-machine",
      "jackpot",
      "sweet-tooth",
      "rocket-fuel",
      "splash-pack",
      "triple-scoop",
    ];
    for (const id of expected) {
      const p = path.resolve(process.cwd(), "public/brand/baskets", `${id}.webp`);
      expect(fs.existsSync(p)).toBe(true);
    }
    for (const b of BASKET_COLLECTIONS) {
      expect(b.thumbPath).toBe(`brand/baskets/${b.id}.webp`);
    }
  });

  it("records bounded spill history and gates devControl.forceBasketSpill", () => {
    recordBasketSpillEvent({
      eventId: "test-evt-1",
      slot: 1,
      basketId: "rave-crew",
      collectionId: "rave-crew",
      items: [{ id: "dancer-0", collectionId: "rave-crew" }],
    });
    const history = getBasketSpillHistory();
    const last = history[history.length - 1];
    expect(last).toEqual({
      eventId: "test-evt-1",
      slot: 1,
      basketId: "rave-crew",
      collectionId: "rave-crew",
      items: [{ id: "dancer-0", collectionId: "rave-crew" }],
    });

    const spy = vi.fn(() => true);
    const control = createDevControl({
      getIsHost: () => true,
      getGameMode: () => "friends",
      getRoundState: () => ({ phase: "running" }),
      getNetSlots: () => [],
      getYouConnId: () => "c1",
      getLocalSlotIndex: () => 0,
      setRoundScores: () => {},
      setRoundStartedAtMs: () => {},
      getRoundClockNowMs: () => 0,
      sendHostRound: () => {},
      grantKos: () => {},
      roundDurationMs: 150000,
      isDev: false,
      forceBasketSpill: spy,
    });
    const ok = control.forceBasketSpill(0);
    expect(ok.ok).toBe(true);
    expect(spy).toHaveBeenCalledWith(0);

    const badSlot = control.forceBasketSpill(9);
    expect(badSlot.ok).toBe(false);
  });
});

describe("BASKET-FILL-01 progressive basket filling and loaded-only spills", () => {
  function makeMockRaveCrewGltf(itemCount = 12) {
    const scene = new THREE.Group();
    const collection = new THREE.Group();
    collection.name = "RaveCrew";
    for (let i = 0; i < itemCount; i += 1) {
      const dancer = new THREE.Group();
      dancer.name = `Dancer${i}`;
      collection.add(dancer);
    }
    scene.add(collection);
    return { scene, animations: [] };
  }

  function makeMockCartMesh() {
    const cartMesh = new THREE.Group();
    const model = new THREE.Group();
    model.name = "RaveGltfModel";
    cartMesh.add(model);
    return cartMesh;
  }

  function visibleDancerNames(root) {
    const group = root.children[0];
    return group.children.filter((c) => c.visible).map((c) => c.name);
  }

  beforeEach(() => {
    resetBasketSpills();
    __setBasketCacheForTest("rave-crew", makeMockRaveCrewGltf(12));
  });

  it.each(BASKET_COLLECTION_IDS.slice(1))(
    "mounts, animates and spills the shipped %s model at each cargo level", async (id) => {
      const def = getBasketCollection(id);
      const bytes = fs.readFileSync(path.join("public", def.modelPath));
      const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, "");
      const layout = JSON.parse(fs.readFileSync(path.join("public", def.layoutPath), "utf8"));
      expect(animations.map(a => a.name)).toEqual([def.loopClip]);
      const slots = scene.children[0].children.filter(o => o.name !== "Bed" && o.name !== "Break");
      expect(slots).toHaveLength(12);
      // The filling stands on the basket floor, .393 up the cart model.
      const bed = scene.getObjectByName("Bed").geometry;
      bed.computeBoundingBox();
      expect(layout.base[0].position[1] + bed.boundingBox.min.y).toBeCloseTo(.393, 1);
      __setBasketCacheForTest(id, { scene, animations, layout });
      try {
        for (const level of [0, 1, 2, 3]) {
          const mesh = makeMockCartMesh();
          syncThemedBasketOnCart(mesh, id, { visible: true, fillLevel: level });
          const state = mesh.userData.themedBasketState;
          const loaded = visibleDancerNames(state.root);
          expect(loaded).toHaveLength(4 * level);
          expect(loaded).toEqual(layout.stages[level].items);
          expect(state.baseGroup.visible).toBe(level > 0);
          const pose = () => JSON.stringify(slots.map(s => state.root.getObjectByName(s.name).matrix.elements));
          state.root.traverse(o => o.updateMatrix());
          const before = pose();
          state.mixer.update(.4);
          state.root.traverse(o => o.updateMatrix());
          expect(pose()).not.toBe(before);
          const arena = new THREE.Scene();
          triggerThemedBasketSpill({
            scene: arena, cart: { mesh }, cartId: "1", basketId: id, fillLevel: level,
            pos: { x: 0, y: 0, z: 0 }, vel: { x: 5, y: 0, z: 0 },
          });
          expect(state.wrapper.visible).toBe(false);
          const pieces = arena.children.filter(o => o.userData.isThemedBasketSpillItem);
          expect(pieces.length * 4).toBeLessThanOrEqual(THEMED_SPILL_POOL_SIZE);
          const chunks = { "claw-machine": 15, jackpot: 17 }[id];
          if (chunks && level > 0) {
            // The machine flies apart, but the record still counts it once.
            expect(pieces.map(p => p.name).slice(0, loaded.length - 1)).toEqual(loaded.slice(1));
            expect(pieces).toHaveLength(loaded.length - 1 + chunks);
            expect(getBasketSpillHistory().at(-1).items.map(i => i.id)).toEqual(loaded);
          } else {
            expect(pieces.map(p => p.name)).toEqual(loaded);
          }
          for (const piece of pieces) {
            const visible = [];
            piece.traverseVisible(node => { if (node.isMesh) visible.push(node); });
            expect(visible.length).toBeGreaterThan(0);
            const kept = { "rocket-fuel": "FxFlame", "triple-scoop": "FxBeam" }[id];
            expect(visible.some(node => node.name.startsWith("Fx") && node.name !== kept && !node.name.startsWith("FxCoin"))).toBe(false);
            expect(visible[0].geometry.attributes.position.count).toBeGreaterThan(0);
            expect(piece.position.toArray().every(Number.isFinite)).toBe(true);
          }
          resetBasketSpills();
        }
      } finally {
        resetBasketSpills();
        __setBasketCacheForTest(id, null);
      }
    },
  );

  it("maps cargoFillLevelFor() to 4 / 8 / 12 dancers for Rave Crew and scales other collections proportionally", () => {
    expect([0, 3, 5, 8].map((pts) => cargoFillLevelFor(pts))).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3].map((lvl) => themedBasketVisibleCountForFillLevel(12, lvl))).toEqual([0, 4, 8, 12]);
    expect([0, 1, 2, 3].map((lvl) => themedBasketVisibleCountForFillLevel(10, lvl))).toEqual([0, 3, 7, 10]);
    expect([0, 1, 2, 3].map((lvl) => themedBasketVisibleCountForFillLevel(13, lvl))).toEqual([0, 4, 9, 13]);
    expect([0, 1, 2, 3].map((lvl) => themedBasketVisibleCountForFillLevel(15, lvl))).toEqual([0, 5, 10, 15]);
    expect([0, 1, 2, 3].map((lvl) => themedBasketVisibleCountForFillLevel(17, lvl))).toEqual([0, 6, 11, 17]);
    expect([0, 1, 2, 3].map((lvl) => themedBasketVisibleCountForFillLevel(18, lvl))).toEqual([0, 6, 12, 18]);
  });

  it("moves the same basket to a rebuilt model and restores its fill once", () => {
    const mesh = makeMockCartMesh();
    syncThemedBasketOnCart(mesh, "rave-crew", { visible: false, fillLevel: 1 });
    const state = mesh.userData.themedBasketState;
    const old = mesh.children[0];
    mesh.remove(old);
    const model = makeMockCartMesh().children[0];
    mesh.add(model);
    syncThemedBasketOnCart(mesh, "rave-crew", { visible: true, fillLevel: 2 });
    expect(mesh.userData.themedBasketState).toBe(state);
    expect(old.children).not.toContain(state.wrapper);
    expect(model.children).toEqual([state.wrapper]);
    expect(state.wrapper.visible).toBe(true);
    expect(visibleDancerNames(state.root)).toHaveLength(8);
    removeThemedBasketFromCart(mesh);
  });

  it("progresses mounted Rave Crew visibility from 4 → 8 → 12 and shows maximum fill in customization previews", () => {
    const cartMesh = makeMockCartMesh();
    syncThemedBasketOnCart(cartMesh, "rave-crew", { visible: true, fillLevel: 1 });
    const state = cartMesh.userData.themedBasketState;
    expect(visibleDancerNames(state.root)).toEqual(["Dancer0", "Dancer1", "Dancer2", "Dancer3"]);

    setThemedBasketFillLevel(cartMesh, 2);
    expect(visibleDancerNames(state.root)).toHaveLength(8);

    setThemedBasketFillLevel(cartMesh, 3);
    expect(visibleDancerNames(state.root)).toHaveLength(12);

    setThemedBasketFillLevel(cartMesh, 0);
    expect(visibleDancerNames(state.root)).toHaveLength(0);

    const previewMesh = makeMockCartMesh();
    syncPreviewBasketOnCart(previewMesh, "rave-crew");
    expect(visibleDancerNames(previewMesh.userData.themedBasketState.root)).toHaveLength(12);
  });

  it("spills only currently loaded items on knockout (local + remote pending fillLevel)", () => {
    const scene = new THREE.Scene();
    const cartMesh = makeMockCartMesh();
    const cart = { mesh: cartMesh, cartBasketId: "rave-crew" };
    syncThemedBasketOnCart(cartMesh, "rave-crew", { visible: true, fillLevel: 1 });

    // Starting load (level 1) → spills 4 dancers
    triggerThemedBasketSpill({
      scene,
      cartId: "0",
      basketId: "rave-crew",
      cart,
      fillLevel: 1,
      eventId: "fill-evt-1",
    });
    const spill1 = getBasketSpillHistory().at(-1);
    expect(spill1?.eventId).toBe("fill-evt-1");
    expect(spill1?.items.map((i) => i.id)).toEqual(["Dancer0", "Dancer1", "Dancer2", "Dancer3"]);
    const detached1 = scene.children.filter(
      (c) => c.userData?.isThemedBasketSpillItem && c.userData?.cartId === "0",
    );
    expect(detached1.map((c) => c.name)).toEqual(["Dancer0", "Dancer1", "Dancer2", "Dancer3"]);

    // Remote wire spill at increased load (level 2) → spills 8 dancers via pending fill level
    setPendingSpillFillLevel(2);
    triggerThemedBasketSpill({
      scene,
      cartId: "1",
      basketId: "rave-crew",
      cart: null,
      pos: { x: 0, y: 1, z: 0 },
      eventId: "fill-evt-2",
    });
    const spill2 = getBasketSpillHistory().at(-1);
    expect(spill2?.eventId).toBe("fill-evt-2");
    expect(spill2?.items).toHaveLength(8);

    // Stripped cart (level 0) → spills nothing
    const beforeCount = getBasketSpillHistory().length;
    triggerThemedBasketSpill({
      scene,
      cartId: "2",
      basketId: "rave-crew",
      cart: null,
      pos: { x: 0, y: 1, z: 0 },
      fillLevel: 0,
      eventId: "fill-evt-0",
    });
    expect(getBasketSpillHistory().length).toBe(beforeCount);
    expect(
      scene.children.filter((c) => c.userData?.isThemedBasketSpillItem && c.userData?.cartId === "2"),
    ).toHaveLength(0);
  });

  it("BASKET-SYNC-01: deterministic grocery model order matches across clients for the same eventId and count 0 emits no spill", () => {
    const hostOrder = buildDeterministicGroceryModelOrder(6, "s428.0.2");
    const guestOrder = buildDeterministicGroceryModelOrder(6, "s428.0.2");
    const lateOrder = buildDeterministicGroceryModelOrder(6, "s428.0.2");
    expect(hostOrder).toEqual(guestOrder);
    expect(hostOrder).toEqual(lateOrder);
    expect([...hostOrder].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);

    const otherEventOrder = buildDeterministicGroceryModelOrder(6, "s999.1.7");
    expect([...otherEventOrder].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);

    const beforeHistory = getBasketSpillHistory().length;
    triggerGroceryPoolSpill("0", { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }, 0, null, "s103.0.1");
    expect(getBasketSpillHistory().length).toBe(beforeHistory);
  });

  it("BASKET-08: applies exact JSON stage Slot membership, offsetY and batched decorative base", () => {
    const layoutPath = path.resolve(process.cwd(), "public/models/baskets/breakfast-of-champions.json");
    const layout = JSON.parse(fs.readFileSync(layoutPath, "utf8"));

    // Build a real Three.js scene matching the JSON's Slot0..Slot11 and its bed.
    const sceneRoot = new THREE.Group();
    const colGroup = new THREE.Group();
    colGroup.name = "breakfast-of-champions";
    const sharedGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const sharedMat = new THREE.MeshStandardMaterial({ color: 0xffd873 });
    for (let i = 0; i < 12; i += 1) {
      const slot = new THREE.Group();
      slot.name = `Slot${i}`;
      const mesh = new THREE.Mesh(sharedGeo, sharedMat);
      mesh.name = i ? `Toy${i}` : layout.base[0].mesh;
      slot.add(mesh);
      colGroup.add(slot);
    }
    sceneRoot.add(colGroup);
    __setBasketCacheForTest("breakfast-of-champions", {
      scene: sceneRoot,
      animations: [],
      layout,
    });

    const cartMesh = makeMockCartMesh();
    syncThemedBasketOnCart(cartMesh, "breakfast-of-champions", { visible: true, fillLevel: 1 });
    const state = cartMesh.userData.themedBasketState;

    expect(visibleDancerNames(state.root)).toEqual(layout.stages[1].items);
    expect(state.root.position.y).toBeCloseTo(layout.stages[1].offsetY, 5);
    // Batched decorative base attached alongside root (never inside root), visible at level 1
    expect(state.baseGroup).toBeTruthy();
    expect(state.baseGroup.parent).toBe(state.wrapper);
    expect(state.baseGroup.visible).toBe(true);
    expect(state.baseGroup.children.every((c) => c instanceof THREE.InstancedMesh)).toBe(true);

    // Stage 2 & 3 progression + offsetY
    setThemedBasketFillLevel(cartMesh, 2);
    expect(visibleDancerNames(state.root)).toEqual(layout.stages[2].items);
    expect(state.root.position.y).toBeCloseTo(layout.stages[2].offsetY, 5);

    setThemedBasketFillLevel(cartMesh, 3);
    expect(visibleDancerNames(state.root)).toEqual(layout.stages[3].items);
    expect(state.root.position.y).toBeCloseTo(layout.stages[3].offsetY, 5);

    // Level 0 hides both slots and decorative base
    setThemedBasketFillLevel(cartMesh, 0);
    expect(visibleDancerNames(state.root)).toEqual([]);
    expect(state.baseGroup.visible).toBe(false);

    // Detached spill without a live pose emits each stage-1 item as an independent physical body,
    // preserves exact stage Slot IDs, and omits the decorative base.
    const arenaScene = new THREE.Scene();
    triggerThemedBasketSpill({
      scene: arenaScene,
      cartId: "3",
      basketId: "breakfast-of-champions",
      cart: null,
      pos: { x: 1, y: 2, z: 3 },
      vel: { x: 4, y: 0, z: -2 },
      fillLevel: 1,
      eventId: "art13-evt-1",
    });
    const spill = getBasketSpillHistory().at(-1);
    expect(spill?.items.map((i) => i.id)).toEqual(layout.stages[1].items);
    const detachedBodies = arenaScene.children.filter(
      (c) => c.userData?.isThemedBasketSpillItem && c.userData?.cartId === "3",
    );
    expect(detachedBodies.map((c) => c.name)).toEqual(layout.stages[1].items);
    expect(arenaScene.getObjectByName("themedBasketBase")).toBeUndefined();
    resetBasketSpills();

    // Rapid selection switches dispose per-instance base buffers without leaking or breaking shared geometry
    syncPreviewBasketOnCart(cartMesh, "breakfast-of-champions");
    expect(visibleDancerNames(cartMesh.userData.themedBasketState.root)).toEqual(layout.stages[3].items);
    syncPreviewBasketOnCart(cartMesh, "rave-crew");
    expect(cartMesh.userData.themedBasketState.basketId).toBe("rave-crew");
    expect(cartMesh.userData.themedBasketState.appliedFillLevel).toBe(3);
  });

  it("BASKET-09: keeps the compact mobile portrait CSS", () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), "src/ui/styles/cart-rave-menu.css"), "utf8");
    expect(css).toContain("@media (orientation: portrait) and (max-width: 768px) and (max-height: 700px)");
    expect(css).toContain("max-height: min(240px, 40dvh)");
  });

  it("BASKET-10: excludes cargoBay and hidden cargoSupport subtrees from cart shatter while preserving cart frame parts", () => {
    const scene = new THREE.Scene();
    const cartRoot = new THREE.Group();
    const sharedGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const sharedMat = new THREE.MeshStandardMaterial({ color: 0xffffff });

    const frameMesh = new THREE.Mesh(sharedGeo, sharedMat);
    frameMesh.name = "cartFrame";
    frameMesh.userData.isSharedGeometry = true;
    frameMesh.userData.isSharedMaterial = true;
    cartRoot.add(frameMesh);

    // Hidden cargoBay with regular cargo InstancedMesh + nested cargoSupport InstancedMesh
    const cargoBay = new THREE.Group();
    cargoBay.name = "cargoBay";
    cargoBay.visible = false;
    const cargoIm = new THREE.InstancedMesh(sharedGeo, sharedMat, 4);
    cargoIm.userData.isSharedGeometry = true;
    cargoIm.userData.isSharedMaterial = true;
    cargoBay.add(cargoIm);

    const cargoSupport = new THREE.Group();
    cargoSupport.name = "cargoSupport";
    cargoSupport.visible = false;
    const supportIm = new THREE.InstancedMesh(sharedGeo, sharedMat, 10);
    supportIm.userData.isSharedGeometry = true;
    supportIm.userData.isSharedMaterial = true;
    supportIm.userData.isCargoSupport = true;
    cargoSupport.add(supportIm);
    cargoBay.add(cargoSupport);
    cartRoot.add(cargoBay);

    // Mounted themedBasket with decorative base
    const themedBasket = new THREE.Group();
    themedBasket.name = "themedBasket";
    const themedProp = new THREE.Mesh(sharedGeo, sharedMat);
    themedProp.name = "Slot0";
    themedBasket.add(themedProp);
    cartRoot.add(themedBasket);

    scene.add(cartRoot);
    const cart = { mesh: cartRoot, slotIndex: 0 };
    triggerCartShatter(cart, scene, 0xff2bd6);

    const shatteredMeshes = cart._shatterState.parts.map((p) => p.mesh);
    expect(shatteredMeshes).toContain(frameMesh);
    expect(shatteredMeshes).not.toContain(cargoIm);
    expect(shatteredMeshes).not.toContain(supportIm);
    expect(shatteredMeshes).not.toContain(themedProp);
    expect(cargoIm.parent).toBe(cargoBay);
    expect(supportIm.parent).toBe(cargoSupport);

    cleanupShatter(cart, scene);
  });

  it("BASKET-10: restores physical scattering, tumbling, 8.5s+1.5s lifetime, fall-edge lift, and preview camera pose", () => {
    const previewSrc = fs.readFileSync(path.resolve(process.cwd(), "src/ui/cartPreview.js"), "utf8");
    expect(previewSrc).toContain("const BASKET_CAMERA_ELEVATION = 0.65;");
    expect(previewSrc).toContain("const BASKET_LOOK_AT_Y_RATIO = 0.56;");
    expect(previewSrc).toContain("this.setZoom(1.22, options);");

    const arenaScene = new THREE.Scene();
    const cartMesh = makeMockCartMesh();
    // Simulate a falling cart down in the pit (y = -28) while gameFlow passes floor-level spillPos (y = 0.5)
    cartMesh.position.set(6, -28, -4);
    cartMesh.updateMatrixWorld(true);
    syncThemedBasketOnCart(cartMesh, "rave-crew", { visible: true, fillLevel: 1 });

    const t0 = performance.now();
    triggerThemedBasketSpill({
      scene: arenaScene,
      cartId: "2",
      basketId: "rave-crew",
      cart: { mesh: cartMesh },
      pos: { x: 6, y: 0.5, z: -4 },
      vel: { x: 8, y: 0, z: -3 },
      fillLevel: 1,
      eventId: "phys-evt-1",
    });

    const bodies = arenaScene.children.filter(
      (c) => c.userData?.isThemedBasketSpillItem && c.userData?.cartId === "2",
    );
    expect(bodies).toHaveLength(4);
    expect(bodies.map((b) => b.name)).toEqual(["Dancer0", "Dancer1", "Dancer2", "Dancer3"]);
    // Fall-death lift: items spawn near floor level (y ~ 0.5+), never down at y = -28
    for (const b of bodies) {
      expect(b.position.y).toBeGreaterThan(-1);
    }

    const initialPositions = bodies.map((b) => b.position.clone());
    // Advance physics for 0.5s: items must scatter, tumble, and stay full-size
    for (let step = 1; step <= 10; step += 1) {
      updateBasketVisuals([], 0.05, t0 + step * 50);
    }
    const moved = bodies.some((b, i) => b.position.distanceTo(initialPositions[i]) > 0.5);
    const tumbled = bodies.some((b) => Math.abs(b.quaternion.w) < 0.999);
    expect(moved).toBe(true);
    expect(tumbled).toBe(true);

    // Still alive and full-size well past the old 2s Knockout duration (at 5.0s)
    updateBasketVisuals([], 0.05, t0 + 5000);
    expect(arenaScene.children.filter((c) => c.userData?.isThemedBasketSpillItem)).toHaveLength(4);
    for (const b of bodies) {
      expect(b.scale.x).toBeCloseTo(1, 3);
    }

    // Fading smoothly at 9.25s (midway through 8.5s..10.0s fade window)
    updateBasketVisuals([], 0.05, t0 + 9250);
    for (const b of bodies) {
      expect(b.scale.x).toBeGreaterThan(0.1);
      expect(b.scale.x).toBeLessThan(0.95);
    }

    // Recycled cleanly after 10.1s
    updateBasketVisuals([], 0.05, t0 + 10100);
    expect(arenaScene.children.filter((c) => c.userData?.isThemedBasketSpillItem)).toHaveLength(0);

    // Respawn release begins graceful fade-out rather than abrupt vanish
    triggerThemedBasketSpill({
      scene: arenaScene,
      cartId: "2",
      basketId: "rave-crew",
      cart: { mesh: cartMesh },
      pos: { x: 0, y: 0.5, z: 0 },
      fillLevel: 1,
      eventId: "phys-evt-2",
    });
    expect(arenaScene.children.filter((c) => c.userData?.isThemedBasketSpillItem)).toHaveLength(4);
    // A guest uses doRespawn directly, without the host's game-flow callbacks.
    doRespawn({
      slotIndex: 2, spawn: { x: 0, y: 1, z: 0 }, spawnYaw: 0,
      body: {
        setTranslation() {}, setRotation() {}, setLinvel() {}, setAngvel() {},
        translation: () => ({ x: 0, y: 1, z: 0 }),
        rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      },
    });
    updateBasketVisuals([], 0.05, performance.now() + 200);
    expect(arenaScene.children.filter((c) => c.userData?.isThemedBasketSpillItem)).toHaveLength(4);
    updateBasketVisuals([], 0.05, performance.now() + 1600);
    expect(arenaScene.children.filter((c) => c.userData?.isThemedBasketSpillItem)).toHaveLength(0);
  });
});
