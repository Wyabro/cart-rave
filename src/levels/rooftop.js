// rooftop.js - Night Shift: a square high-rise roof with corner spawn decks.

import { arenaShadows } from "./arenaShadows.js";
import { loadStockBatches, loadStockProp } from "./stockProps.js";
import * as THREE from "three";
import { RAPIER } from "../physics/rapierInstance.js";
import { shedFromDeckSide } from "../physics/deckSide.js";
import { computeSpawnAngleForSlot } from "../config.js";
import {
  createNightShiftArenaFinish,
  createNightShiftAtmosphere,
  createNightShiftCityArchitecture,
  createNightShiftCityPlan,
  createNightShiftPartyDressing,
  FACADE_THICKNESS,
  TOWER_BOTTOM_Y,
  TOWER_HALF_SIZE,
} from "./nightShiftVisuals.js";
import { createNightShiftEffects } from "./nightShiftEffects.js";
import { createNightShiftMaterialBundle } from "./nightShiftMaterials.js";
import { setShatterEnvironment } from "../cartShatter.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { getQualityTier, isLiveQualityStep } from "../utils/qualityMode.js";
import { sampleArenaReactive } from "./arenaReactiveLights.js";

import { addNightShiftBanks, bankHeight } from "./nightShiftBanks.js";
import { gameStore } from "../stores/gameStore.js";
import { getRoundClockNowMs } from "../roundClock.js";

const FLOOR_TOP_Y = 0;
const FLOOR_THICKNESS = 0.6;
const ARM_HALF_LENGTH = TOWER_HALF_SIZE;
const WALL_RESTITUTION = 0.75;
// Single source for the stage LED wash: the lights are constructed with it AND the per-frame
// reactive pass rewrites intensity from it, so the two can never disagree.
const STAGE_BOUNCE_INTENSITY = 40;
const STAGE_BOUNCE_DISTANCE = 40;

export const NIGHT_SHIFT_BLOCKOUT_LAYOUT = Object.freeze({
  mainRoofs: Object.freeze([
    Object.freeze({ x: 0, z: 0, width: ARM_HALF_LENGTH * 2, depth: ARM_HALF_LENGTH * 2 }),
  ]),
  acLaunchers: Object.freeze([
    Object.freeze({ id: "center-fan", kind: "fan", x: 0, z: 0, halfWidth: 5.5, surfaceY: 0, verticalSpeed: 26 }),
  ]),
});

function onRoof(x, z) {
  return Math.max(Math.abs(x), Math.abs(z)) <= ARM_HALF_LENGTH;
}

export function getNightShiftBlockoutHazards() {
  return {
    isSquareArena: true,
    arenaHalf: ARM_HALF_LENGTH,
    squareHoles: [],
    boxKeepOuts: [],
    acLaunchers: NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers,
    sampleDriveSurface: (x, z) => ({ y: bankHeight(x, z), onCap: onRoof(x, z) }),
    sampleFloorY: bankHeight,
    isHighGround: (x, z) => onRoof(x, z) && bankHeight(x, z) >= 2.8,
  };
}

/**
 * Builds the four data-only rooftop spawn structures from the same live radius, angle, and
 * height inputs as cart spawning. Each platform rotates so its short axis stays radial.
 *
 * @param {any} config
 * @returns {Array<{ x: number, y: number, z: number, yaw: number, width: number, height: number,
 *   depth: number }>}
 */
export function getNightShiftSpawnPlatforms(config) {
  const radius = config.cart.spawnRingRadius;
  const platformY = config.booth.platformY;
  const platformHeight = config.booth.platformThickness;
  return [0, 1, 2, 3].map((index) => {
    const angle = computeSpawnAngleForSlot(config, index);
    return {
      x: radius * Math.cos(angle),
      y: platformY,
      z: radius * Math.sin(angle),
      yaw: Math.PI / 2 - angle,
      width: config.booth.platformWidth,
      height: platformHeight,
      depth: config.booth.platformDepth,
    };
  });
}

/** @param {THREE.Material | THREE.Material[]} material */
function disposeMaterial(material) {
  if (Array.isArray(material)) {
    material.forEach(disposeMaterial);
    return;
  }
  material?.dispose?.();
}

/**
 * @param {THREE.Group} root
 * @param {import("@dimforge/rapier3d").World | null} world
 * @param {{ id?: string, x: number, y: number, z: number, width: number, height: number,
 *   depth: number, yaw?: number, topColliderInset?: number }} spec
 * @param {THREE.Material | THREE.Material[]} material One material, or the six BoxGeometry groups.
 * @param {THREE.BufferGeometry[]} ownedGeometries
 * @param {THREE.Material[]} ownedMaterials
 * @param {any[]} bodies
 * @param {number[]} handles
 * @param {{ friction: number, restitution: number, frictionCombineRule?: number | null,
 *   restitutionCombineRule?: number | null }} surface
 */
function addBox(
  root, world, spec, material, ownedGeometries, ownedMaterials, bodies, handles, surface,
) {
  const geometry = new THREE.BoxGeometry(spec.width, spec.height, spec.depth);
  // * The parameter accepts one material or the six BoxGeometry groups; the Mesh type stays
  // * single-material so downstream consumers (tests) keep their contract.
  const mesh = new THREE.Mesh(geometry, /** @type {THREE.Material} */ (material));
  mesh.position.set(spec.x, spec.y, spec.z);
  mesh.rotation.y = spec.yaw ?? 0;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  if (spec.y + spec.height / 2 <= FLOOR_TOP_Y) mesh.userData.belowNightDeck = true;
  if (spec.id) mesh.name = `night-shift-prop-${spec.id}`;
  root.add(mesh);
  ownedGeometries.push(geometry);
  // * A material array carries one entry per box face; each has to be owned for disposal.
  for (const entry of Array.isArray(material) ? material : [material]) {
    if (!ownedMaterials.includes(entry)) ownedMaterials.push(entry);
  }

  if (world) addBoxCollider(world, spec, bodies, handles, surface);
  return mesh;
}

function addBoxCollider(world, spec, bodies, handles, surface) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(spec.x, spec.y, spec.z),
  );
  if (spec.yaw) {
    const halfYaw = spec.yaw / 2;
    body.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }, true);
  }
  const topInset = spec.topColliderInset ?? 0;
  const desc = RAPIER.ColliderDesc.cuboid(spec.width / 2, (spec.height - topInset) / 2, spec.depth / 2)
    .setFriction(surface.friction)
    .setRestitution(surface.restitution);
  if (topInset) desc.setTranslation(0, -topInset / 2, 0);
  if (surface.frictionCombineRule != null && desc.setFrictionCombineRule) {
    desc.setFrictionCombineRule(surface.frictionCombineRule);
  }
  if (surface.restitutionCombineRule != null && desc.setRestitutionCombineRule) {
    desc.setRestitutionCombineRule(surface.restitutionCombineRule);
  }
  const collider = world.createCollider(desc, body);
  bodies.push(body);
  handles.push(collider.handle);
}

/**
 * Night Shift has two banked edges and a center fan. The host owns the launch.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @param {any} config
 * @param {{ renderer?: any, getCarts?: () => any[], getMusicFrame?: typeof import("../audioManager.js").getRaveMusicFrame, detailedDeck?: boolean, getHostClockOffsetMs?: () => number, menuPreview?: boolean }} [options]
 */
export function initRooftop(scene, world, config, options = {}) {
  if (!world || options.menuPreview || typeof document === "undefined") {
    return buildRooftop(scene, world, config, options);
  }
  // The elevator sees the inner walls. Keep the outward-facing equipment
  // exclusive to detailed gameplay, where the chase camera can see it.
  const resources = [];
  function ownEquipment(item) {
    resources.push(item);
    if (!item.isInstancedMesh) return;
    // Only skip batches whose actual highest point is below the deck. Stage
    // vents and breaker panels use the same loader and must stay reflected.
    item.computeBoundingBox();
    if (item.boundingBox.max.y < FLOOR_TOP_Y) item.userData.belowNightDeck = true;
    const finish = item.material;
    if (item.name === "StockProp:vent") {
      // The black impellers disappear in the unlit service bays. Give
      // them the zinc finish of the adjacent launcher fans.
      if (finish.name.endsWith("painted_black_a")) {
        finish.color.setHex(0x527597);
        finish.metalness = 0.38;
        finish.roughness = 0.72;
      }
    } else {
      // Keep polished metal below the bloom threshold under the club lights.
      finish.color.multiplyScalar(item.name === "StockProp:panel" ? 0.62 : 0.15);
      finish.envMapIntensity = 0.22;
      finish.metalness *= 0.52;
      finish.roughness = 1;
    }
  }
  const stock = ["high", "ultra"].includes(getQualityTier())
    ? loadStockBatches(ownEquipment, ["vent", "panel", "riser", "duct", "elbow"])
    : null;
  return Promise.all([loadRooftopRotor(), stock]).then(([rotor, equipment]) => {
    try {
      return buildRooftop(scene, world, config, options, rotor, equipment, resources);
    } catch (error) {
      rotor?.dispose();
      for (const resource of resources) resource.dispose();
      throw error;
    }
  });
}

// Preload the same single-primitive impeller for gameplay and the elevator shot.
// Keep menu previews and physics-only clients synchronous and network free.
export async function loadRooftopRotor(signal = undefined) {
  let owner;
  const model = await loadStockProp("rotor", resource => { owner = resource; }, signal);
  if (!model) return null;
  const [mesh] = model.children;
  if (signal?.aborted || model.children.length !== 1 || !(mesh instanceof THREE.Mesh)
    || !mesh.geometry.userData.rotorOffset || !mesh.geometry.userData.rotorExtent) {
    owner.dispose();
    return null;
  }
  return { geometry: mesh.geometry, material: mesh.material, dispose: owner.dispose };
}

// Cinematics have a separate WebGL renderer and no Rapier world or match state.
export function createRooftopScenery(scene, config, reducedMotion, rotor = null) {
  const cart = {
    ...config.cart,
    spawnRingRadius: config.cart.spawnRingRadiusByLevel.rooftop,
    spawnAngleOffset: config.cart.spawnAngleOffsetByLevel.rooftop,
  };
  return buildRooftop(scene, null, {
    cart, booth: config.booth, record: { ...config.record }, fall: { ...config.fall },
  }, { webgl: true, reducedMotion }, rotor);
}

/** @param {import("@dimforge/rapier3d").World | null} world
 * @param {{getMusicFrame?: typeof import("../audioManager.js").getRaveMusicFrame, detailedDeck?: boolean, webgl?: boolean, reducedMotion?: boolean, renderer?: any, getCarts?: () => any[], getHostClockOffsetMs?: () => number, menuPreview?: boolean}} options */
function buildRooftop(scene, world, config, options = {}, rotor = null, equipment = null, resources = []) {
  const root = new THREE.Group();
  root.name = "night-shift-blockout";
  scene.add(root);
  // * gameBoot rotates `recordMesh` for Classic's vinyl. Static arenas return a detached empty
  // * proxy so their visible geometry and fixed Rapier colliders cannot drift apart.
  const recordMesh = new THREE.Group();
  recordMesh.name = "night-shift-static-rotation-proxy";

  const previousCenterHole = config.record.centerHole;
  const previousFallY = config.fall.yThreshold;
  if (world) {
    // Keep the rim-entry point for hit credit. Show three more metres before shatter.
    config.fall.yThreshold = -13;
    config.record.centerHole = { enabled: false };
  }
  const previousBackground = scene.background;
  scene.background = new THREE.Color(0x0c1c3a);

  const materialBundle = createNightShiftMaterialBundle(options.webgl, options.detailedDeck);
  const {
    roof: roofMaterial,
    highRoof: highRoofMaterial,
    spawnPlatform: spawnPlatformMaterial,
    fascia: slabSideMaterial,
  } = materialBundle.materials;
  const ownedGeometries = [];
  const boxBatches = [];
  const ownedMaterials = [
    ...Object.values(materialBundle.materials),
  ];
  const bodies = [];
  const recordColliderHandles = [];
  const edgeColliderHandles = [];
  const bollardColliderHandles = [];
  const spawnPlatforms = getNightShiftSpawnPlatforms(config);

  const minCombine = world ? RAPIER.CoefficientCombineRule?.Min ?? null : null;
  // Floors keep Average friction (for cart grip) and Min restitution (no phantom landing bounce).
  const floorSurface = {
    friction: config.record.friction ?? 0.8,
    restitution: config.record.restitution ?? 0.05,
    restitutionCombineRule: minCombine,
  };
  const spawnDeckSurface = {
    friction: config.booth?.friction ?? 1.2,
    restitution: config.booth?.restitution ?? 0.0,
    restitutionCombineRule: minCombine,
  };
  const moonHemi = new THREE.HemisphereLight(0xa8c6ff, 0x101624, 2.3);
  const roofKey = new THREE.DirectionalLight(0xe4eeff, 3.35);
  // Align key light with the NNW moon quadrant (-82, 58, -235) to sculpt deck relief without SE glare.
  roofKey.position.set(-26, 42, -36);
  const shadows = arenaShadows("rooftop", roofKey, options);
  // * NIGHT-SHIFT-PRACTICALS-1: `cityUplight` used to sit at y −28 with intensity 42 and range 220,
  // * 28 m under the deck it was named for. Directly above it N·L is negative (the deck faces +Y),
  // * and at the deck edge (36 m out, 28 m down, 45.6 m away) it delivered 42/45.6² = 0.020 against
  // * the key's 3.35 — 0.6%, on faces no gameplay camera sees — while still occupying a light slot
  // * in every opaque material's fragment loop. There is no position at which one centre-anchored
  // * point light lights a 72 m square's fascia, so it is deleted rather than moved.
  // Colored club bounce: Side A (cyan) and Side B (violet) throw neon light across the wet deck.
  // High/Med only (toggled in applyQualityTier); keeps cart/launcher contrast intact.
  const stageBounceWestBase = new THREE.Color(0x35d9e8);
  const stageBounceEastBase = new THREE.Color(0xa35cff);
  const stageBounceWest = new THREE.PointLight(0x35d9e8, STAGE_BOUNCE_INTENSITY, STAGE_BOUNCE_DISTANCE, 2);
  stageBounceWest.position.set(-24, 4.6, 0);
  const stageBounceEast = new THREE.PointLight(0xa35cff, STAGE_BOUNCE_INTENSITY, STAGE_BOUNCE_DISTANCE, 2);
  stageBounceEast.position.set(24, 4.6, 0);
  // * Playing-surface practicals — one warm wash per coping run, hung on the festoon ring that IS
  // * modelled there. They used to float at y 1.1, 4.2 m inboard of the nearest bulb and 2.5 m below
  // * it, with nothing modelled at all: at 1.1 m and decay 2, intensity 40 delivered 40/1.1² = 33.1
  // * against the key's 3.35 — a ~10× hotter disc than the sun on a light nobody could see, and one
  // * that disagreed with the permanent pools baked into the deck albedo. On the festoon anchors
  // * (radius 37.24, y 3.5) the same wash costs 12.
  const copingWarm = 0xffb069;
  const COPING_PRACTICAL_INTENSITY = 12;
  const COPING_PRACTICAL_LOW_MUL = 0.6; // Low keeps the playfield lit; it just pays less for it
  const copingPracticalAnchorR = 37.24; // festoon ring radius, nightShiftVisuals 2900
  const copingPracticalY = 3.5; // festoon sag height, just inside the deck coping
  const copingPracticals = [
    [0, copingPracticalY, -copingPracticalAnchorR],
    [0, copingPracticalY, copingPracticalAnchorR],
    [-copingPracticalAnchorR, copingPracticalY, 0],
    [copingPracticalAnchorR, copingPracticalY, 0],
  ].map(([px, py, pz]) => {
    const light = new THREE.PointLight(copingWarm, COPING_PRACTICAL_INTENSITY, 34, 2);
    light.position.set(px, py, pz);
    return light;
  });
  root.add(
    moonHemi, roofKey, stageBounceWest, stageBounceEast, ...copingPracticals,
  );

  // Each group uses one box size and material. Keep the fixed bodies in their
  // original insertion order and use the same surface rules as individual boxes.
  function addBoxBatch(name, specs, material, handles, surface) {
    const { width, height, depth } = specs[0];
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const batch = new THREE.InstancedMesh(geometry, material, specs.length);
    batch.name = name;
    batch.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    specs.forEach((spec, index) => {
      matrix.makeRotationY(spec.yaw ?? 0).setPosition(spec.x, spec.y, spec.z);
      batch.setMatrixAt(index, matrix);
      if (world) addBoxCollider(world, spec, bodies, handles, surface);
    });
    ownedGeometries.push(geometry);
    boxBatches.push(batch);
    root.add(batch);
  }

  for (const roof of NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs) {
    // * NIGHT-SHIFT-SLAB-EDGE-1: BoxGeometry group order is +X, -X, +Y, -Y, +Z, -Z. Only the top
    // * face can use the 72 m plan bake; the four 72 x 0.6 m sides and the underside get the tiled
    // * roof surface, which is the band a player looks along with a cart on the lip.
    const slab = addBox(root, world, {
      ...roof,
      y: FLOOR_TOP_Y - FLOOR_THICKNESS / 2,
      height: FLOOR_THICKNESS,
    }, [
      slabSideMaterial, slabSideMaterial, roofMaterial, slabSideMaterial,
      slabSideMaterial, slabSideMaterial,
    ], ownedGeometries, ownedMaterials, bodies, recordColliderHandles, floorSurface);
    // Draw the five identical fascia groups together. Move the top face
    // behind them without changing its UVs, winding or material slot.
    const geometry = slab.geometry;
    const index = geometry.getIndex().array;
    const top = index.slice(12, 18);
    index.copyWithin(12, 18);
    index.set(top, 30);
    geometry.clearGroups();
    geometry.addGroup(0, 30, 0);
    geometry.addGroup(30, 6, 2);
  }

  addNightShiftBanks(root, world, highRoofMaterial, materialBundle.materials.utility, materialBundle.materials.mastMetal, shadows,
    ownedGeometries, ownedMaterials, bodies, recordColliderHandles, floorSurface);

  addBoxBatch("night-shift-spawn-platforms", spawnPlatforms, spawnPlatformMaterial, recordColliderHandles, spawnDeckSurface);

  // One solid hull closes all four corners. Slope the 40 cm facade projection
  // out from the slab underside so it cannot catch a cart on a horizontal ledge.
  const undersideY = FLOOR_TOP_Y - FLOOR_THICKNESS;
  const outer = TOWER_HALF_SIZE + FACADE_THICKNESS / 2;
  if (world) {
    const towerPoints = [];
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        towerPoints.push(
          x * TOWER_HALF_SIZE, undersideY, z * TOWER_HALF_SIZE,
          x * outer, undersideY - 1.6, z * outer,
          x * outer, TOWER_BOTTOM_Y, z * outer,
        );
      }
    }
    const towerBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0));
    const tower = world.createCollider(
      RAPIER.ColliderDesc.convexHull(new Float32Array(towerPoints))
        .setFriction(0.05)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(WALL_RESTITUTION),
      towerBody,
    );
    bodies.push(towerBody);
    edgeColliderHandles.push(tower.handle);
  }

  const plan = createNightShiftCityPlan();
  const cityArchitecture = createNightShiftCityArchitecture(
    root,
    plan,
    spawnPlatforms,
    materialBundle.materials, options, equipment,
  );
  const arenaFinish = createNightShiftArenaFinish(
    root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, spawnPlatforms,
    { ...options, rotor, hardwareMetal: options.detailedDeck ? materialBundle.materials.mastMetal : undefined },
  );
  equipment?.addTo(root);
  const partyDressing = createNightShiftPartyDressing(root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, options);
  const atmosphere = createNightShiftAtmosphere(scene, root, options);
  const effects = typeof document === "undefined" ? null : createNightShiftEffects(
    root, plan, roofMaterial.roughnessMap, NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers[0],
    { sceneryOnly: !world, reducedMotion: options.reducedMotion },
  );
  if (world) setShatterEnvironment({ arenaTheme: "rooftop" });

  /** @type {boolean} */
  let lowTier = false;

  function applyQualityTier(knobs) {
    shadows.applyQualityTier(knobs);
    cityArchitecture.applyQualityTier(knobs);
    arenaFinish.applyQualityTier(knobs);
    partyDressing.applyQualityTier(knobs);
    atmosphere.applyQualityTier(knobs);
    effects?.applyQualityTier(knobs);
    // * `skyExtras` is the Classic SKY rig's flag. Using it for the deck's own lights meant Low —
    // * which is the touch-device default — lost both stage washes AND all four practicals at once,
    // * i.e. the entire authored playfield rig, over a 0.84-roughness deck whose albedo is ~0.10
    // * sRGB. Only the second bounce is genuinely a sky extra; the rest degrade instead of dying,
    // * the way `arenaFillLights` already does two knobs up in qualityTiers.
    lowTier = knobs.skyExtras === false;
    stageBounceWest.visible = true;
    if (!isLiveQualityStep()) stageBounceEast.visible = knobs.skyExtras !== false;
    for (const practical of copingPracticals) practical.visible = true;
    stageBounceWest.intensity = STAGE_BOUNCE_INTENSITY * (lowTier ? COPING_PRACTICAL_LOW_MUL : 1);
    for (const practical of copingPracticals) {
      practical.intensity = COPING_PRACTICAL_INTENSITY * (lowTier ? COPING_PRACTICAL_LOW_MUL : 1);
    }
  }
  applyQualityTier(getQualityKnobs());

  function dispose() {
    shadows.dispose();
    if (world) setShatterEnvironment(null);
    effects?.dispose();
    atmosphere.dispose();
    arenaFinish.dispose();
    partyDressing.dispose();
    cityArchitecture.dispose();
    for (const resource of resources) resource.dispose();
    for (const batch of boxBatches) batch.dispose();
    scene.remove(root);
    if (world) {
      config.record.centerHole = previousCenterHole;
      config.fall.yThreshold = previousFallY;
    }
    scene.background = previousBackground;
    for (const body of bodies) {
      if (world?.getRigidBody(body.handle)) world.removeRigidBody(body);
    }
    ownedGeometries.forEach((geometry) => geometry.dispose());
    ownedMaterials.forEach(disposeMaterial);
    materialBundle.disposeTextures();
  }

  return {
    applyQualityTier,
    // Only the flat roof uses the plan-view bake.
    deckLightMaterials: () => [roofMaterial],
    recordMesh,
    recordCollider: null,
    recordColliderHandles,
    pitWallColliderHandle: edgeColliderHandles[0] ?? null,
    boothColliderHandles: edgeColliderHandles,
    bollardColliderHandles,
    boothNeonMeshes: [],
    spindleLight: null,
    spindleLightColorPink: null,
    spindleLightColorCyan: null,
    pitInnerRadius: 0,
    recordLabelMat: null,
    upgradeRecordReflector: null,
    aiHazards: {
      ...getNightShiftBlockoutHazards(),
      applySurfaceMotion(cart, dt) {
        if (!cart?.body || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return;
        shedFromDeckSide(cart.body, cart.body.translation(), ARM_HALF_LENGTH, dt);
      },
    },
    nightShiftDiagnostics: cityArchitecture.diagnostics,
    update: (timeMs) => {
      shadows.update();
      const reactive = sampleArenaReactive(timeMs);
      const bounceBase = STAGE_BOUNCE_INTENSITY * (lowTier ? COPING_PRACTICAL_LOW_MUL : 1);
      stageBounceWest.intensity = bounceBase * reactive.intensityMul;
      stageBounceEast.intensity = bounceBase * reactive.intensityMul;
      // * The practicals breathe with the same pass as the stages and the festoons. They used to be
      // * frozen at 40 forever while everything around them chased a beat, and their pools are baked
      // * permanently into the deck albedo — so the bake is the baseline and this rides on top.
      const practicalBase = COPING_PRACTICAL_INTENSITY * (lowTier ? COPING_PRACTICAL_LOW_MUL : 1);
      const practicalIntensity = practicalBase * (1 + reactive.koT * 0.5);
      for (const practical of copingPracticals) practical.intensity = practicalIntensity;
      stageBounceWest.color.copy(stageBounceWestBase);
      stageBounceEast.color.copy(stageBounceEastBase);
      if (reactive.koT > 0) {
        stageBounceWest.color.lerp(reactive.accentColor, reactive.koT * 0.5);
        stageBounceEast.color.lerp(reactive.accentColor, reactive.koT * 0.5);
      }
      const music = options.getMusicFrame?.() ?? null;
      cityArchitecture.update(timeMs, music);
      const round = world && gameStore.getState();
      const elapsedMs = round?.roundPhase === "running" && round.roundStartedAtMs > 0
        ? Math.max(0, getRoundClockNowMs() - (options.getHostClockOffsetMs?.() ?? 0) - round.roundStartedAtMs)
        : 0;
      arenaFinish.update(timeMs, music, elapsedMs);
      partyDressing.update(timeMs);
      atmosphere.update(timeMs);
      effects?.update(timeMs);
    },
    dispose,
  };
}
