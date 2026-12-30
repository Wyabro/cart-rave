import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import * as audio from "../../src/audioManager.js";

vi.mock("../../src/physics/rapierInstance.js", () => ({
  RAPIER: {
    RigidBodyDesc: { fixed: () => ({}) },
    TriMeshFlags: { FIX_INTERNAL_EDGES: 1, ORIENTED: 2 },
    CoefficientCombineRule: { Min: 1, Max: 3 },
    ColliderDesc: {
      trimesh: () => ({ setFriction: () => ({}) }),
      convexHull: points => ({
        points,
        setFriction() { return this; },
        setFrictionCombineRule() { return this; },
        setRestitution(value) { this.bounce = value; return this; },
        setRestitutionCombineRule() { return this; },
      }),
    },
  },
  isRapierExclusive: () => false,
}));

import {
  checkoutLaneVelocity,
  checkoutPhase,
  initLastCheckout,
  loadLastCheckout,
  isOnCheckoutDeck,
  resolveCheckoutRoundSeconds,
} from "../../src/levels/lastCheckout.js";
import { CONFIG } from "../../src/config.js";
import * as GameState from "../../src/stores/gameStore.js";
import { runFixedPhysicsStep, setLevelHazards } from "../../src/simulation.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { buildMarketRailway } from "../../src/levels/checkoutProps.js";

describe("Checkout railway", () => {
  it("seats the imported fruit on the wagon floor as the train moves", () => {
    const art = new THREE.Group(), fruit = new THREE.Group();
    fruit.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
    const railway = buildMarketRailway(art, fruit);
    const wagon = art.getObjectByName("checkout-wagon");
    try {
      for (const time of [0, 2100]) {
        railway.update(time, false);
        art.updateMatrixWorld(true);
        const relative = wagon.matrixWorld.clone().invert().multiply(fruit.matrixWorld);
        const bounds = new THREE.Box3().setFromObject(fruit.children[0].clone()).applyMatrix4(relative);
        expect(bounds.min.y).toBeCloseTo(1.65);
        expect(bounds.max.x).toBeCloseTo(1.35);
        expect(bounds.min.z).toBeCloseTo(-1.35);
      }
    } finally {
      railway.dispose();
      art.traverse(obj => { obj.geometry?.dispose(); obj.material?.dispose(); });
    }
  });

  it("keeps the wheels on the rails and parks all moving parts with reduced motion", () => {
    const art = new THREE.Group();
    const railway = buildMarketRailway(art);
    const car = art.getObjectByName("checkout-engine");
    const wagon = art.getObjectByName("checkout-wagon");
    const rods = art.getObjectByName("checkout-rods");
    const wheels = art.getObjectsByProperty("name", "checkout-wheel");
    const snapshot = () => [car, wagon, rods, ...wheels].map(obj => {
      obj.updateMatrix();
      return obj.matrix.toArray();
    });
    try {
      railway.update(0, false);
      expect(wheels).toHaveLength(8);
      const angle = wheels[0].rotation.x;
      railway.update(1000, false);
      for (const wheel of wheels) {
        expect((wheel.rotation.x - angle) * wheel.position.y).toBeCloseTo(48 * .17);
        const pos = wheel.getWorldPosition(new THREE.Vector3());
        expect(Math.abs(Math.hypot(pos.x,pos.z)-48)).toBeCloseTo(1.34, 1);
      }
      railway.update(2000, true);
      const parked = snapshot();
      railway.update(7000, true);
      expect(snapshot()).toEqual(parked);
    } finally {
      railway.dispose();
      art.traverse(obj => { obj.geometry?.dispose(); obj.material?.dispose(); });
    }
  });

  it("authors UV-mapped textured rails, ballast, sleepers, fastenings, viaduct, and piers and disposes textures", () => {
    const prevDocument = globalThis.document;
    globalThis.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => makeStubCanvasContext(),
      }),
    };
    const art = new THREE.Group();
    const railway = buildMarketRailway(art);
    try {
      const names = [
        "checkout-rails",
        "checkout-ballast",
        "checkout-viaduct",
        "checkout-girder-ribs",
        "checkout-ties",
        "checkout-tie-plates",
        "checkout-fishplates",
        "checkout-piers",
      ];
      const texDisposeSpies = new Set();
      for (const name of names) {
        const obj = art.getObjectByName(name);
        expect(obj, `missing ${name}`).toBeTruthy();
        expect(obj.geometry.attributes.uv, `${name} missing UVs`).toBeDefined();
        expect(obj.material.map, `${name} missing albedo map`).toBeTruthy();
        texDisposeSpies.add(obj.material.map);
        if (obj.material.bumpMap) texDisposeSpies.add(obj.material.bumpMap);
      }
      const ties = art.getObjectByName("checkout-ties");
      expect(ties.count).toBe(128);
      expect(ties.instanceColor).toBeTruthy();
      expect(art.getObjectByName("checkout-tie-plates").count).toBe(128);
      expect(art.getObjectByName("checkout-fishplates").count).toBe(32);
      expect(art.getObjectByName("checkout-girder-ribs").count).toBe(128);
      expect(art.getObjectByName("checkout-piers").count).toBe(32);

      const spies = [...texDisposeSpies].map(tex => vi.spyOn(tex, "dispose"));
      railway.dispose();
      for (const spy of spies) expect(spy).toHaveBeenCalled();
    } finally {
      art.traverse(obj => { obj.geometry?.dispose(); obj.material?.dispose(); });
      globalThis.document = prevDocument;
    }
  });
});

// * The belt is the only arithmetic in level 6 that fails silently. `checkoutPhase` is a
// * hand-integrated speed curve: each reversal brakes for a second, accelerates back, and the
// * tread offset is the integral of that curve. Two things can break it without touching a
// * line of the curve — a round-length change (the endgame sign term adds `FINAL / 15`, which
// * only stays a whole number of periods while the pre-final phase count is even) and a sign
// * slip at a boundary. Either makes every lane bar teleport instead of scrolling.
const FINAL = ROUND_DURATION_MS / 1000 - 30;
const PRE_FINAL_PERIOD = 15;
const ENDGAME_PERIOD = 7.5;

it("keeps contact shadows on the deck and clips the rounded corners", () => {
  expect(isOnCheckoutDeck(21, -21)).toBe(true);
  expect(isOnCheckoutDeck(-27, 0)).toBe(true);
  expect(isOnCheckoutDeck(26, 26)).toBe(false);
  expect(isOnCheckoutDeck(0, -27.1)).toBe(false);
});

describe("checkoutPhase", () => {
  it("keeps the tread offset continuous over the whole round", () => {
    let previous = checkoutPhase(0);
    let nonFinite = 0;
    let maxStep = 0;
    // * 1 ms sampling: at SPEED = 6 m/s a real step is 0.006 m, so anything near a metre is
    // * a teleport. One assertion at the end — 130k `expect` calls would dominate the suite.
    for (let ms = 1; ms <= (FINAL + 15) * 1000; ms += 1) {
      const now = checkoutPhase(ms / 1000);
      if (!Number.isFinite(now.offset) || !Number.isFinite(now.speed)) nonFinite += 1;
      maxStep = Math.max(maxStep, Math.abs(now.offset - previous.offset));
      previous = now;
    }
    expect(nonFinite).toBe(0);
    expect(maxStep).toBeLessThan(0.01);
  });

  it("reverses at every period boundary and is stopped there", () => {
    const flip = (t) => {
      expect(checkoutPhase(t - 0.001).direction).toBe(-checkoutPhase(t + 0.001).direction);
      expect(Math.abs(checkoutPhase(t).speed)).toBeLessThan(0.01);
    };
    for (let t = PRE_FINAL_PERIOD; t < FINAL; t += PRE_FINAL_PERIOD) flip(t);
    flip(FINAL);
    for (let t = FINAL + ENDGAME_PERIOD; t < FINAL + 4 * ENDGAME_PERIOD; t += ENDGAME_PERIOD) flip(t);
  });

  it("switches to the 7.5 s endgame period at FINAL and not before", () => {
    expect(checkoutPhase(FINAL - 0.001).endgame).toBe(false);
    expect(checkoutPhase(FINAL).endgame).toBe(true);
    expect(checkoutPhase(FINAL - 0.001).remaining).toBeCloseTo(0.001, 6);
    expect(checkoutPhase(FINAL).remaining).toBeCloseTo(ENDGAME_PERIOD, 3);
  });

  it("clamps a negative clock to the first frame instead of reversing the belt", () => {
    expect(checkoutPhase(-5)).toEqual(checkoutPhase(0));
    expect(checkoutPhase(0).offset).toBe(0);
    expect(checkoutPhase(0).speed).toBe(0);
    expect(checkoutPhase(0).direction).toBe(1);
  });
});

describe("checkout lane contract", () => {
  it("always runs one opposing pair inward and the other pair outward", () => {
    for (const seconds of [3, 14, 18, FINAL + 3, FINAL + 11]) {
      const velocities = [0, 1, 2, 3].map(lane => checkoutLaneVelocity(seconds, lane));
      expect(Math.sign(velocities[0])).toBe(Math.sign(velocities[2]));
      expect(Math.sign(velocities[1])).toBe(Math.sign(velocities[3]));
      expect(Math.sign(velocities[0])).toBe(-Math.sign(velocities[1]));
    }
  });

  it("keeps Final Sale at the same learned top speed as the main round", () => {
    for (const seconds of [3, 16, FINAL + 3, FINAL + 10, FINAL + 18]) {
      for (let lane = 0; lane < 4; lane++) {
        expect(Math.abs(checkoutLaneVelocity(seconds, lane))).toBeCloseTo(6, 6);
      }
    }
  });

  it("reads CONFIG.round.durationMs when overridden for Final Sale timing", () => {
    const prevDurationMs = CONFIG.round.durationMs;
    CONFIG.round.durationMs = 90_000;
    try {
      expect(checkoutPhase(59.999).endgame).toBe(false);
      expect(checkoutPhase(60).endgame).toBe(true);
      expect(checkoutLaneVelocity(63, 1)).toBeCloseTo(checkoutPhase(63, 90_000).speed, 6);
    } finally {
      CONFIG.round.durationMs = prevDurationMs;
    }
  });
});

function makeStubCanvasContext() {
  const noop = () => {};
  const target = {
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: () => ({ width: 20 }),
  };
  return new Proxy(target, {
    get: (obj, prop) => (prop in obj ? obj[prop] : noop),
    set: (obj, prop, val) => { obj[prop] = val; return true; },
  });
}

function makeFakeCart(slotIndex, x, z, vel = { x: 0, y: 0, z: 0 }) {
  const cart = {
    slotIndex,
    position: { x, y: 0.6, z },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    velocity: { ...vel },
    respawnAtMs: null,
    pendingRam: null,
    isSuddenDeathSpectator: false,
    collider: { handle: 100 + slotIndex },
  };
  cart.body = {
    translation: () => ({ ...cart.position }),
    rotation: () => ({ ...cart.rotation }),
    linvel: () => ({ ...cart.velocity }),
    angvel: () => ({ x: 0, y: 0, z: 0 }),
    mass: () => 2,
    wakeUp: vi.fn(),
    applyImpulse: vi.fn((impulse) => {
      cart.velocity.x += impulse.x / 2;
      cart.velocity.y += impulse.y / 2;
      cart.velocity.z += impulse.z / 2;
    }),
    applyTorqueImpulse: vi.fn(),
  };
  return cart;
}

describe("multiplayer belt sync & surface gating", () => {
  afterEach(() => {
    setLevelHazards(null);
    GameState.resetRoundToLobby();
    vi.restoreAllMocks();
  });

  it("shifts elapsed() by host clock offset on non-host and ignores offset on host", () => {
    const startedAtMs = 1_000_000;
    const hostNowMs = startedAtMs + 18_000;
    const offsetMs = 2_500; // client local round-clock runs 2.5 s ahead of host
    const clientNowMs = hostNowMs + offsetMs;

    expect(resolveCheckoutRoundSeconds(startedAtMs, hostNowMs, 0)).toBeCloseTo(18, 6);
    expect(resolveCheckoutRoundSeconds(startedAtMs, clientNowMs, offsetMs)).toBeCloseTo(18, 6);
  });

  it("runs applySurfaceMotion for all carts on host and only localCart on non-host", () => {
    GameState.setRoundPhase("running");
    GameState.setRoundStartedAtMs(100_000);
    const localCart = makeFakeCart(1, 14, 0);
    const remoteCart = makeFakeCart(0, -14, 0);
    const applySurfaceMotion = vi.fn();
    const getSurfaceVelocity = vi.fn(() => null);
    setLevelHazards({ isSquareArena: true, arenaHalf: 27, applySurfaceMotion, getSurfaceVelocity });

    const roundNowMs = 112_345;
    runFixedPhysicsStep({
      world: { step: vi.fn() },
      eventQueue: { drainCollisionEvents: vi.fn() },
      allCarts: [remoteCart, localCart],
      localCart,
      remoteInputs: null,
      dt: 1 / 60,
      now: 12_345,
      roundNowMs,
      isHost: false,
      localInputOverride: { throttle: 0, steer: 0, nitro: false, hop: false },
    });

    expect(applySurfaceMotion).toHaveBeenCalledTimes(1);
    expect(applySurfaceMotion).toHaveBeenCalledWith(localCart, 1 / 60, roundNowMs);
    expect(getSurfaceVelocity).toHaveBeenCalledTimes(1);
    expect(getSurfaceVelocity.mock.calls[0][0]).toBe(localCart);
    expect(getSurfaceVelocity.mock.calls[0][3]).toBe(roundNowMs);

    applySurfaceMotion.mockClear();
    runFixedPhysicsStep({
      world: { step: vi.fn() },
      eventQueue: { drainCollisionEvents: vi.fn() },
      allCarts: [remoteCart, localCart],
      localCart,
      remoteInputs: null,
      dt: 1 / 60,
      now: 12_362,
      roundNowMs: roundNowMs + 17,
      isHost: true,
    });

    expect(applySurfaceMotion).toHaveBeenCalledTimes(2);
    expect(applySurfaceMotion).toHaveBeenNthCalledWith(1, remoteCart, 1 / 60, roundNowMs + 17);
    expect(applySurfaceMotion).toHaveBeenNthCalledWith(2, localCart, 1 / 60, roundNowMs + 17);
  });

  it("loads and disposes a preview without a physics world", async () => {
    vi.stubGlobal("document", { createElement: () => ({ getContext: makeStubCanvasContext }) });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const scene = new THREE.Scene();
    const cfg = { record: { centerHole: { enabled: true } }, cart: { spawnAngleOffset: .33, spawnRingRadius: 11 } };
    const original = structuredClone(cfg);
    try {
      const level = await loadLastCheckout(scene, null, cfg);
      try {
        expect(level.recordColliderHandles).toEqual([]);
        expect(level.aiHazards.getSurfaceVelocity({ collider: {} }, { x: 16, y: .6, z: 0 }, 0, 0)).toBeNull();
      } finally { level.dispose(); }
      expect(cfg).toEqual(original);
      expect(scene.children).toHaveLength(0);
    } finally { vi.unstubAllGlobals(); }
  });

  it("evaluates historical timestamps, refreshes support, and leaves stationary tiles neutral", () => {
    const prevDocument = globalThis.document;
    const prevWindow = globalThis.window;

    globalThis.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => makeStubCanvasContext(),
      }),
    };
    const motion = { matches: false };
    globalThis.window = { matchMedia: () => motion };

    const floorCollider = { handle: 1 };
    const groundedCarts = new Set();
    const world = {
      createRigidBody: () => ({}),
      createCollider: vi.fn(desc => desc.points ? desc : floorCollider),
      removeRigidBody: vi.fn(),
      contactPair: (cartCollider, otherCollider, cb) => {
        if (otherCollider !== floorCollider || !groundedCarts.has(cartCollider)) return;
        cb({
          numContacts: () => 1,
          normal: (out) => { out.x = 0; out.y = 1; out.z = 0; return out; },
          contactDist: () => 0,
        });
      },
    };
    const cfg = {
      record: { centerHole: { enabled: true }, innerRadius: 3.63, radius: 26.4 },
      cart: { friction: 0.5, spawnAngleOffset: 0, spawnRingRadius: 20 },
      round: { durationMs: ROUND_DURATION_MS },
    };

    const startedAtMs = 500_000;
    const offsetMs = 4_000;
    GameState.setRoundPhase("running");
    GameState.setRoundStartedAtMs(startedAtMs);

    const hostScene = new THREE.Scene();
    const clientScene = new THREE.Scene();
    const hostLevel = initLastCheckout(hostScene, world, { ...cfg, record: { ...cfg.record }, cart: { ...cfg.cart } }, {
      detailedDeck: true,
      isHost: () => true,
      getHostClockOffsetMs: () => offsetMs, // ignored on host
    });
    const clientLevel = initLastCheckout(clientScene, world, cfg, {
      isHost: () => false,
      getHostClockOffsetMs: () => offsetMs,
    });

    try {
      expect(hostLevel.recordColliderHandles).toEqual([floorCollider.handle]);
      const contacts = world.createCollider.mock.calls.map(([desc]) => desc).filter(d => d.points);
      // Two independent levels, each with four open baskets and a three-piece register.
      expect(contacts).toHaveLength(2 * (4 * 4 + 3));
      expect(contacts.every(d => d.points.every(Number.isFinite))).toBe(true);
      const ties = hostScene.getObjectByName("checkout-ties");
      expect(ties.count).toBe(128);
      const transform = new THREE.Matrix4();
      ties.getMatrixAt(32, transform);
      expect(transform.elements[14]).toBeCloseTo(48);
      const piers = hostScene.getObjectByName("checkout-piers");
      expect(piers.count).toBe(32);
      const baskets = hostScene.getObjectsByProperty("name", "checkout-basket");
      expect(baskets).toHaveLength(4);
      expect(new Set(baskets.map(b => b.geometry)).size).toBe(1);
      const wheels = hostScene.getObjectsByProperty("name", "checkout-wheel");
      expect(wheels).toHaveLength(8);
      const engine = hostScene.getObjectByName("checkout-engine");
      const wheelAngle = wheels[0].rotation.x;
      expect(hostScene.getObjectByName("checkout-shop").isInstancedMesh).toBe(true);
      expect(hostScene.getObjectByName("checkout-topiary").count).toBe(14);
      expect(hostScene.getObjectsByProperty("name", "checkout-fascia")).toHaveLength(7);
      const finishMaps = scene => {
        const maps = new Set();
        scene.traverse(({ material }) => {
          if (material?.metalness === .62 || material?.metalness === .14) maps.add(material.roughnessMap);
        });
        return [...maps];
      };
      expect(finishMaps(clientScene)).toHaveLength(0);
      expect(finishMaps(hostScene)).toHaveLength(1);
      expect(finishMaps(hostScene)[0].image).toMatchObject({ width: 128, height: 64 });
      expect(finishMaps(hostScene)[0].colorSpace).toBe(THREE.NoColorSpace);
      const tiles = [];
      hostScene.traverse(obj => { if (obj.userData.tile) tiles.push(obj.material.map); });
      expect(tiles).toHaveLength(4);
      expect(new Set(tiles).size).toBe(1);
      const canal = hostScene.getObjectByName("checkout-canal");
      expect(canal.material.isShaderMaterial).toBe(true);
      expect(canal.geometry.parameters.phiSegments).toBeGreaterThanOrEqual(20);
      const waterClock = canal.material.uniforms.t;
      expect(hostScene.getObjectsByProperty("name", "checkout-plume")).toHaveLength(4);
      const spray = hostScene.getObjectByName("checkout-spray");
      const jets = hostScene.getObjectByName("checkout-plume").material;
      expect(jets.transparent).toBe(true);
      expect(jets.depthWrite).toBe(false);
      const waterState = () => [waterClock.value, jets.uniforms.t.value,
        ...spray.instanceMatrix.array];
      const sign = hostScene.getObjectByName("checkout-final-sale");
      const now = vi.spyOn(performance, "now");
      const play = vi.spyOn(audio, "playSfx").mockReturnValue(7);
      const stop = vi.spyOn(audio, "stopSfx").mockImplementation(() => {});
      // Both inbound lanes chase in pairs. The first step wraps around the row.
      const lamps = hostScene.getObjectsByProperty("name", "checkout-lamps");
      const lit = () => lamps.filter(lamp => lamp.visible);
      for (const [ms, markers] of [[13050, [0,7]], [13300, [1,2]]]) {
        now.mockReturnValue(startedAtMs + ms - performance.timeOrigin);
        hostLevel.update();
        expect(lit().map(l => l.count)).toEqual([12,4,16,12,4,16]);
        const bright = lit().filter(l => l.material.emissiveIntensity > 2);
        expect(bright).toHaveLength(2);
        for (const lamp of bright) {
          for (let i = 0; i < lamp.count; i++) {
            lamp.getMatrixAt(i, transform);
            expect(transform.elements[12]).toBeCloseTo(i % 2 ? 6.42 : -6.42);
            expect(transform.elements[14]).toBeCloseTo(6 + 21 * (markers[Math.floor(i/2)] + .5) / 8);
          }
        }
      }
      expect(play).not.toHaveBeenCalled();
      const at = ms => {
        now.mockReturnValue(startedAtMs + ms - performance.timeOrigin);
        hostLevel.update();
      };
      // Brake once before the turn. Don't repeat at the flip or start a late shift.
      for (const ms of [14000, 14024, 15000, 29800]) at(ms);
      expect(play).toHaveBeenCalledExactlyOnceWith("beltReverse", undefined, { volume: .84 });
      at((FINAL + 6.5) * 1000);
      expect(play).toHaveBeenCalledTimes(2);
      GameState.resetRoundToLobby();
      hostLevel.update();
      expect(stop).toHaveBeenCalledWith("beltReverse", 7);
      GameState.setRoundPhase("running");
      GameState.setRoundStartedAtMs(startedAtMs);
      at((FINAL + 6.5) * 1000);
      expect(play).toHaveBeenCalledTimes(3);
      now.mockReturnValue(startedAtMs + (FINAL + 4) * 1000 - performance.timeOrigin);
      hostLevel.update();
      expect(lit().map(l => l.count)).toEqual([16,16,16,16]);
      expect(sign.visible).toBe(true);
      expect(Math.hypot(engine.position.x,engine.position.z)).toBeCloseTo(48);
      expect(wheels[0].rotation.x).not.toBe(wheelAngle);
      expect(sign.material.opacity).toBe(1);
      const display = hostScene.getObjectByName("checkout-price");
      expect(sign.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(display.getWorldPosition(new THREE.Vector3()).z);
      const plane = hostScene.getObjectByName("checkout-mail-plane");
      const gulls = hostScene.getObjectByName("checkout-gulls");
      const clouds = hostScene.getObjectByName("checkout-clouds");
      const flightState = () => [plane.position.x, plane.children[0].rotation.z,
        clouds.rotation.y, ...gulls.instanceMatrix.array];
      const beforeFlight = flightState();
      const beforeWater = waterState();
      now.mockReturnValue(startedAtMs + 1000 - performance.timeOrigin);
      hostLevel.update();
      expect(sign.visible).toBe(false);
      expect(waterState().every(Number.isFinite)).toBe(true);
      expect(waterClock.value).not.toBe(beforeWater[0]);
      expect(jets.uniforms.t.value).toBe(waterClock.value);
      expect(waterState().slice(2)).not.toEqual(beforeWater.slice(2));
      expect(flightState().every(Number.isFinite)).toBe(true);
      expect(flightState().slice(0, 3).every((v, i) => v !== beforeFlight[i])).toBe(true);
      expect(flightState().slice(3)).not.toEqual(beforeFlight.slice(3));
      // The mail plane used to intersect the upper flock at 21.9 s.
      // Check the swept wing height, including animated banks and flaps.
      let lowestPlane=Infinity, highestGull=-Infinity, lowestGull=Infinity;
      const m=new THREE.Matrix4(), point=new THREE.Vector3();
      const wing=gulls.geometry.attributes.position;
      const bounds=new THREE.Box3();
      for(let t=0;t<=158;t+=.25){
        now.mockReturnValue(t*1000);
        hostLevel.update();
        bounds.setFromObject(plane,true);
        lowestPlane=Math.min(lowestPlane,bounds.min.y);
        for(let i=0;i<gulls.count;i++){
          gulls.getMatrixAt(i,m);
          for(let j=0;j<wing.count;j++){
            point.fromBufferAttribute(wing,j).applyMatrix4(m);
            highestGull=Math.max(highestGull,point.y);
            lowestGull=Math.min(lowestGull,point.y);
          }
        }
      }
      expect(lowestPlane).toBeGreaterThan(highestGull);
      expect(lowestGull).toBeGreaterThan(35.6+.59-12.08);
      motion.matches = true;
      hostLevel.update();
      const still = waterState();
      const parked = flightState();
      now.mockReturnValue(startedAtMs + 2200 - performance.timeOrigin);
      hostLevel.update();
      expect(waterState()).toEqual(still);
      expect(flightState()).toEqual(parked);
      motion.matches = false;
      now.mockRestore();
      const cart = makeFakeCart(1, 14, 0);
      groundedCarts.add(cart.collider);

      // Historical replay timestamp: t = 5s (outward on lane 1 -> +6 m/s) vs t = 20s (inward -> -6 m/s).
      const hostT5 = startedAtMs + 5_000;
      const hostT20 = startedAtMs + 20_000;

      // Without a prior applySurfaceMotion call, getSurfaceVelocity refreshes support from contactPair.
      // Note: getSurfaceVelocity reuses a single scratch Vector3, so snapshot components between calls.
      const hostVelT5 = hostLevel.aiHazards.getSurfaceVelocity(cart, { x: 14, y: 0.6, z: 0 }, 0, hostT5);
      const hostVelT5X = hostVelT5?.x ?? NaN;
      expect(hostVelT5X).toBeCloseTo(checkoutLaneVelocity(5, 1), 6);
      expect(hostVelT5?.z).toBeCloseTo(0, 6);

      const hostVelT20 = hostLevel.aiHazards.getSurfaceVelocity(cart, { x: 14, y: 0.6, z: 0 }, 0, hostT20);
      const hostVelT20X = hostVelT20?.x ?? NaN;
      expect(hostVelT20X).toBeCloseTo(checkoutLaneVelocity(20, 1), 6);
      expect(Math.sign(hostVelT20X)).toBe(-Math.sign(hostVelT5X));

      // Non-host client clock runs +4000ms ahead of host; after offset subtraction it matches host exactly.
      const clientVelT20 = clientLevel.aiHazards.getSurfaceVelocity(
        cart,
        { x: 14, y: 0.6, z: 0 },
        0,
        hostT20 + offsetMs,
      );
      expect(clientVelT20?.x).toBeCloseTo(hostVelT20X, 6);
      expect(clientVelT20?.z).toBeCloseTo(0, 6);

      // Stationary tiles: central scanner glass (0, 0) and corner PACKING_PRINTS tiles (16, 16) return no carry.
      expect(clientLevel.aiHazards.getSurfaceVelocity(cart, { x: 0, y: 0.6, z: 0 }, 0, hostT5 + offsetMs)).toBeNull();
      expect(clientLevel.aiHazards.getSurfaceVelocity(cart, { x: 16, y: 0.6, z: 16 }, 0, hostT5 + offsetMs)).toBeNull();
      expect(clientLevel.aiHazards.getSurfaceVelocity(cart, { x: -16, y: 0.6, z: 16 }, 0, hostT5 + offsetMs)).toBeNull();
    } finally {
      hostLevel.dispose();
      clientLevel.dispose();
      globalThis.document = prevDocument;
      globalThis.window = prevWindow;
    }
    expect(cfg.cart).toMatchObject({ spawnAngleOffset: 0, spawnRingRadius: 20 });
  });
});
