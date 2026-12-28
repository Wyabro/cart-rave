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

const FLOOR_TOP_Y = 0;
const FLOOR_THICKNESS = 0.6;
const ARM_HALF_LENGTH = TOWER_HALF_SIZE;
const HIGH_ROOF_TOP_Y = 3.4;
const HIGH_ROOF_DEPTH = 10;
const STAGE_RAMP_RUN = 19;
const STAGE_RAMP_TOE_EASE = 2;
const STAGE_RAMP_CREST_EASE = 9.5;
const STAGE_RAMP_SEGMENTS = 38;
const STAGE_RAMP_HALF_WIDTH = 3.5;
const STAGE_RAMP_THICKNESS = 0.18;
const STAGE_DECK_COLLIDER_INSET = 0.05;
const STAGE_RAMP_GUARD_RUN = 7;
const STAGE_RAMP_GUARD_SEGMENT = STAGE_RAMP_GUARD_RUN * STAGE_RAMP_SEGMENTS / STAGE_RAMP_RUN;
const STAGE_RAMP_SIDE_ENTRY = Object.freeze({
  width: Math.hypot(STAGE_RAMP_HALF_WIDTH, STAGE_RAMP_GUARD_RUN) - STAGE_RAMP_HALF_WIDTH,
  endSegment: STAGE_RAMP_GUARD_SEGMENT,
  // The slope flattens at both the outer rim and the ramp seam.
  weights: Object.freeze(Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return t * t * (3 - 2 * t);
  })),
});
const stageRampHeights = Object.freeze(Array.from({ length: STAGE_RAMP_SEGMENTS + 1 }, (_, index) => {
  const distance = index * STAGE_RAMP_RUN / STAGE_RAMP_SEGMENTS;
  const grade = HIGH_ROOF_TOP_Y / (STAGE_RAMP_RUN - (STAGE_RAMP_TOE_EASE + STAGE_RAMP_CREST_EASE) / 2);
  if (distance < STAGE_RAMP_TOE_EASE) {
    return grade * distance ** 2 / (2 * STAGE_RAMP_TOE_EASE);
  }
  const toCrest = STAGE_RAMP_RUN - distance;
  if (toCrest < STAGE_RAMP_CREST_EASE) {
    return HIGH_ROOF_TOP_Y - grade * toCrest ** 2 / (2 * STAGE_RAMP_CREST_EASE);
  }
  return grade * (distance - STAGE_RAMP_TOE_EASE / 2);
}));
const NIGHT_SHIFT_HIGH_ROOFS = Object.freeze([
  Object.freeze({ x: -23, z: 0 }),
  Object.freeze({ x: 23, z: 0 }),
]);

const HIGH_ROOF_PLINTH_HEIGHT = HIGH_ROOF_TOP_Y - FLOOR_THICKNESS;
const AC_HALF_WIDTH = 2.5;
const AC_MAX_BODY_Y = 1.55;
const AC_MAX_VERTICAL_SPEED = 2;
const AC_COOLDOWN_MS = 750;
const WALL_SLIDE_FRICTION = 0.15;
const WALL_RESTITUTION = 0.75;
// Single source for the stage LED wash: the lights are constructed with it AND the per-frame
// reactive pass rewrites intensity from it, so the two can never disagree.
const STAGE_BOUNCE_INTENSITY = 40;
const STAGE_BOUNCE_DISTANCE = 40;

/**
 * Blockout dimensions stay data-only so the geometry, Rapier colliders, and focused tests
 * share one layout. The square roof leaves every outer edge dangerous while the
 * elevated roofs and their inset utility plinths remain AC-launch landing targets.
 */
export const NIGHT_SHIFT_BLOCKOUT_LAYOUT = Object.freeze({
  mainRoofs: Object.freeze([
    Object.freeze({ x: 0, z: 0, width: ARM_HALF_LENGTH * 2, depth: ARM_HALF_LENGTH * 2 }),
  ]),
  highRoofs: NIGHT_SHIFT_HIGH_ROOFS,
  highRoofPlinths: Object.freeze(NIGHT_SHIFT_HIGH_ROOFS.map((deck) => Object.freeze({
    ...deck, width: STAGE_RAMP_HALF_WIDTH * 2, depth: HIGH_ROOF_DEPTH,
  }))),
  stageRamps: Object.freeze(NIGHT_SHIFT_HIGH_ROOFS.map((deck) => Object.freeze({
    x: deck.x,
    halfWidth: STAGE_RAMP_HALF_WIDTH,
    crestZ: -Math.sign(deck.x) * HIGH_ROOF_DEPTH / 2,
    toeZ: -Math.sign(deck.x) * (HIGH_ROOF_DEPTH / 2 + STAGE_RAMP_RUN),
    heights: stageRampHeights,
    sideEntry: STAGE_RAMP_SIDE_ENTRY,
  }))),
  acLaunchers: Object.freeze([
    ...[-1, 1].map((side) => Object.freeze({
      id: side < 0 ? "west-route" : "east-route",
      kind: "route",
      x: 13 * side,
      z: 23 * side,
      halfWidth: AC_HALF_WIDTH,
      maxBodyY: AC_MAX_BODY_Y,
      maxVerticalSpeed: AC_MAX_VERTICAL_SPEED,
      cooldownMs: AC_COOLDOWN_MS,
      targetX: 23 * side,
      targetZ: side,
      horizontalSpeed: 27,
      verticalSpeed: 20,
      surfaceY: FLOOR_TOP_Y,
    })),
    Object.freeze({
      id: "center-dodge", kind: "stage",
      x: 0, z: 0, targetX: 0, targetZ: 0,
      horizontalSpeed: 0, verticalSpeed: 24,
      surfaceY: FLOOR_TOP_Y, halfWidth: AC_HALF_WIDTH,
      maxBodyY: AC_MAX_BODY_Y, maxVerticalSpeed: AC_MAX_VERTICAL_SPEED,
      cooldownMs: AC_COOLDOWN_MS,
    }),
  ]),
  // Flanking speakers and ground AC vents removed (NIGHT-SHIFT-PLAY-2) so carts never wedge beside stages.
  propBoxes: Object.freeze([]),
});

/**
 * Builds the Night Shift AI hazard descriptor: open square roof perimeter (±36m),
 * solid box keep-outs for the two raised stage plinths and three launcher locations.
 * @returns {{
 *   isSquareArena: true,
 *   arenaHalf: number,
 *   squareHoles: never[],
 *   boxKeepOuts: ReadonlyArray<any>,
 *   acLaunchers: readonly any[],
 *   stageRamps: typeof NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps,
 * }}
 */
export function getNightShiftBlockoutHazards() {
  const boxKeepOuts = Object.freeze([
    ...NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths.map((plinth) => Object.freeze({
      x: plinth.x,
      z: plinth.z,
      hx: plinth.width / 2,
      hz: plinth.depth / 2,
      margin: 1.5,
      maxY: HIGH_ROOF_TOP_Y - 0.3,
      solid: true,
      wall: true,
      isHighRoof: true,
    })),
    ...NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes.map((prop) => Object.freeze({
      x: prop.x,
      z: prop.z,
      hx: prop.width / 2,
      hz: prop.depth / 2,
      margin: 1.2,
      maxY: prop.y + prop.height / 2 + 0.2,
      solid: true,
      wall: true,
    })),
  ]);

  return {
    isSquareArena: true,
    arenaHalf: ARM_HALF_LENGTH,
    squareHoles: [],
    boxKeepOuts,
    acLaunchers: NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers,
    stageRamps: NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps,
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
 * Night Shift has four exposed edges and two elevated stages. The grilles mark AC launch
 * zones, with launch physics owned by the host fixed step through the hazard descriptor.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @param {any} config
 * @param {{ renderer?: any, getCarts?: () => any[], getMusicFrame?: typeof import("../audioManager.js").getRaveMusicFrame, detailedDeck?: boolean, menuPreview?: boolean }} [options]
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
 * @param {{getMusicFrame?: typeof import("../audioManager.js").getRaveMusicFrame, detailedDeck?: boolean, webgl?: boolean, reducedMotion?: boolean, renderer?: any, getCarts?: () => any[], menuPreview?: boolean}} options */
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
    utility: utilityPlinthMaterial,
    spawnPlatform: spawnPlatformMaterial,
    antennaPaint: ventMaterial,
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
  const rampGuardHandles = [];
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
  // Vertical obstacles use FrictionCombineRule.Min and lively restitution so carts bounce/slide cleanly.
  const wallSurface = {
    friction: WALL_SLIDE_FRICTION,
    restitution: WALL_RESTITUTION,
    frictionCombineRule: minCombine,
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
  stageBounceWest.position.set(-17, 4.6, 0);
  const stageBounceEast = new THREE.PointLight(0xa35cff, STAGE_BOUNCE_INTENSITY, STAGE_BOUNCE_DISTANCE, 2);
  stageBounceEast.position.set(17, 4.6, 0);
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

  const plinths = NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths.map(plinth => ({
    ...plinth,
    y: FLOOR_TOP_Y + HIGH_ROOF_PLINTH_HEIGHT / 2,
    height: HIGH_ROOF_PLINTH_HEIGHT,
  }));
  addBoxBatch("night-shift-stage-plinths", plinths, utilityPlinthMaterial, edgeColliderHandles, wallSurface);

  for (const roof of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs) {
    const deck = addBox(root, world, {
      x: roof.x,
      y: HIGH_ROOF_TOP_Y - FLOOR_THICKNESS / 2,
      topColliderInset: STAGE_DECK_COLLIDER_INSET,
      z: roof.z,
      width: STAGE_RAMP_HALF_WIDTH * 2,
      height: FLOOR_THICKNESS,
      depth: HIGH_ROOF_DEPTH,
    }, highRoofMaterial, ownedGeometries, ownedMaterials, bodies, recordColliderHandles, floorSurface);
    shadows.addSurface(deck);
  }

  const rampGuardSurface = { ...wallSurface, restitution: floorSurface.restitution };
  for (const ramp of NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps) {
    const run = ramp.crestZ - ramp.toeZ;
    const direction = Math.sign(run);
    const zAt = (index) => ramp.toeZ + run * index / STAGE_RAMP_SEGMENTS;
    const section = new THREE.Shape().moveTo(-ramp.toeZ, ramp.heights[0]);
    const vertices = [];
    const indices = [];
    const addQuad = (nearLeft, nearRight, farLeft, farRight) => {
      indices.push(nearLeft, farLeft, nearRight, nearRight, farLeft, farRight);
    };
    for (const [index, height] of ramp.heights.entries()) {
      const z = zAt(index);
      if (index) section.lineTo(-z, height);
      vertices.push(ramp.x - direction * ramp.halfWidth, height, z,
        ramp.x + direction * ramp.halfWidth, height, z);
      if (index) {
        const left = (index - 1) * 2;
        addQuad(left, left + 1, left + 2, left + 3);
      }
    }
    // Follow the circular bank up to the bridge. Only the clear span
    // gets a thin underside. No vertical rectangle extends through the bank.
    const opening = STAGE_RAMP_GUARD_SEGMENT + 4 * STAGE_RAMP_SEGMENTS / STAGE_RAMP_RUN;
    const bankHeight = row => {
      const t = Math.max(0, row / STAGE_RAMP_GUARD_SEGMENT - 1);
      return ramp.heights[Math.min(row, STAGE_RAMP_GUARD_SEGMENT)] * (1 - t * t * (3 - 2 * t));
    };
    // Quarter-ellipse from the bank to the vertical stop. The blend
    // starts flat at the foot and meets the underside tangentially.
    const footHeight = 0.55;
    const footRun = 1.5;
    const foot = (row, across) => {
      const along = Math.max(0, zAt(row) * direction - zAt(opening) * direction);
      const t = Math.max(0, 1 - Math.hypot(across, along) / footRun);
      const rise = THREE.MathUtils.smoothstep(row, STAGE_RAMP_GUARD_SEGMENT, opening);
      return footHeight * rise * (1 - Math.sqrt(1 - t * t));
    };
    // Round the exposed shoulder into the underside, keeping the stop
    // face at the collision boundary and the high crossing clear.
    const shoulder = opening + 3;
    const underside = i => ramp.heights[i] - STAGE_RAMP_THICKNESS;
    for (let index = STAGE_RAMP_SEGMENTS; index >= shoulder; index--) {
      section.lineTo(-zAt(index), underside(index));
    }
    section.quadraticCurveTo(-zAt(opening), underside(opening),
      -zAt(opening), bankHeight(opening) + footHeight);
    for (let index = opening - 1; index > STAGE_RAMP_GUARD_SEGMENT; index--) {
      section.lineTo(-zAt(index), bankHeight(index) + foot(index, 0));
    }
    for (let index = STAGE_RAMP_GUARD_SEGMENT; index >= 0; index--) {
      section.lineTo(-zAt(index), underside(index));
    }
    section.closePath();
    const geometry = new THREE.ExtrudeGeometry(section, { depth: ramp.halfWidth * 2, bevelEnabled: false });
    geometry.rotateY(Math.PI / 2);
    geometry.translate(ramp.x - ramp.halfWidth, 0, 0);
    // Match the main roof's top-face UVs in world X/Z so the membrane
    // courses and wear meet the ramp toe at the same scale and position.
    const { width: roofWidth, depth: roofDepth } = NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs[0];
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    // Continue the same roof bake around the return. Offset the UVs by
    // height on steep faces so a vertical strip still has texture area.
    const joinY = bankHeight(opening) + footHeight;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const side = normals.getX(i);
      const row = Math.round((z - ramp.toeZ) / run * STAGE_RAMP_SEGMENTS);
      const base = row > STAGE_RAMP_GUARD_SEGMENT && row <= opening
        ? bankHeight(row) + foot(row, 0) : ramp.heights[row];
      const u = x + side * (y - base);
      const v = normals.getY(i) > 0.5 || Math.abs(side) > 0.5 ? z
        : z + direction * Math.max(0, y - joinY);
      uv.setXY(i, 0.5 + u / roofWidth, 0.5 - v / roofDepth);
    }
    geometry.clearGroups();
    const mesh = new THREE.Mesh(geometry, roofMaterial);
    mesh.name = ramp.x < 0 ? "night-shift-prop-west-ramp" : "night-shift-prop-east-ramp";
    mesh.receiveShadow = true;
    root.add(mesh);
    shadows.addSurface(mesh);
    ownedGeometries.push(geometry);

    // The ramp and stage share crest vertices in a single collision surface.
    // This removes the raised box edge that could catch the cart at speed.
    const crestLeft = STAGE_RAMP_SEGMENTS * 2;
    const farZ = ramp.crestZ + direction * HIGH_ROOF_DEPTH;
    for (const offset of [-ramp.halfWidth, ramp.halfWidth]) {
      vertices.push(ramp.x + direction * offset, HIGH_ROOF_TOP_Y, farZ);
    }
    addQuad(crestLeft, crestLeft + 1, crestLeft + 2, crestLeft + 3);

    // Circular bank around the low ramp. The rear half descends beneath
    // the bridge, sharing the last low row with the uphill surface.
    const inward = -direction;
    const { weights, width: entryWidth, endSegment } = ramp.sideEntry;
    const entryColumns = weights.length - 1;
    const entryTriangles = [];
    const radius = ramp.halfWidth + entryWidth;
    const centerZ = zAt(endSegment);
    let previous;
    // Sample the tight bend next to the stop more densely.
    const rows = Array.from({ length: 2 * endSegment + 1 }, (_, i) => i);
    rows.splice(opening + 1, 0, opening + 0.04, opening + 0.16, opening + 0.45);
    for (const row of rows) {
      const z = zAt(row);
      const span = Math.sqrt(radius ** 2 - (z - centerZ) ** 2) - ramp.halfWidth;
      const height = bankHeight(row);
      const current = [];
      for (const side of [inward, direction]) {
        const edge = [];
        const seam = row * 2 + Number(side === direction);
        if (row === 0 || row === 2 * endSegment) {
          // Collapse each end of the bank to a single vertex at the rim.
          const tip = row === 0 ? seam : vertices.length / 3;
          if (row) vertices.push(ramp.x + side * ramp.halfWidth, 0, z);
          edge.push(...Array(entryColumns + 1).fill(tip));
        } else {
          for (let col = 0; col < entryColumns; col++) {
            edge.push(vertices.length / 3);
            const across = span * (1 - col / entryColumns);
            vertices.push(ramp.x + side * (ramp.halfWidth + across),
              height * weights[col] + foot(row, across), z);
          }
          edge.push(row <= endSegment ? seam : vertices.length / 3);
          if (row > endSegment) vertices.push(ramp.x + side * ramp.halfWidth, height + foot(row, 0), z);
        }
        current.push(...(side === inward ? edge : edge.reverse()));
      }
      if (previous) {
        for (let i = 0; i < current.length - 1; i++) {
          // The solid stop occupies the center until the opening.
          if (i === entryColumns && row <= opening) continue;
          const a = previous[i], b = previous[i + 1], c = current[i], d = current[i + 1];
          if (a !== b) entryTriangles.push(a, c, b);
          if (c !== d) entryTriangles.push(b, c, d);
        }
      }
      previous = current;
    }
    indices.push(...entryTriangles);
    const entryGeometry = new THREE.BufferGeometry();
    entryGeometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    entryGeometry.setIndex(entryTriangles);
    const entryUVs = [];
    for (let i = 0; i < vertices.length; i += 3) {
      entryUVs.push(0.5 + vertices[i] / roofWidth, 0.5 - vertices[i + 2] / roofDepth);
    }
    entryGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(entryUVs, 2));
    entryGeometry.computeVertexNormals();
    // Match the normals at the roof and along the curved underside.
    const entryNormals = entryGeometry.getAttribute("normal");
    const seams = new Map();
    const key = (position, i) => [position.getX(i), position.getY(i), position.getZ(i)].join();
    const entryPositions = entryGeometry.getAttribute("position");
    for (const vertex of new Set(entryTriangles)) {
      const x = vertices[vertex * 3], y = vertices[vertex * 3 + 1], z = vertices[vertex * 3 + 2];
      if (y === 0) entryNormals.setXYZ(vertex, 0, 1, 0);
      if (Math.abs(x - ramp.x) !== ramp.halfWidth || (z - centerZ) * direction <= 0
        || (z - zAt(opening)) * direction > 0) continue;
      const normal = new THREE.Vector3().fromBufferAttribute(entryNormals, vertex);
      if (z === zAt(opening)) normal.set(Math.sign(x - ramp.x), 0, direction).normalize();
      else normal.x += Math.sign(x - ramp.x);
      normal.normalize();
      entryNormals.setXYZ(vertex, normal.x, normal.y, normal.z);
      seams.set(key(entryPositions, vertex), normal);
    }
    for (let i = 0; i < positions.count; i++) {
      const normal = seams.get(key(positions, i));
      if (!normal) continue;
      normals.setXYZ(i, normal.x, normal.y, normal.z);
      uv.setXY(i, 0.5 + positions.getX(i) / roofWidth, 0.5 - positions.getZ(i) / roofDepth);
    }
    const entryMesh = new THREE.Mesh(entryGeometry, roofMaterial);
    entryMesh.name = ramp.x < 0 ? "night-shift-west-side-entry" : "night-shift-east-side-entry";
    entryMesh.receiveShadow = true;
    root.add(entryMesh);
    shadows.addSurface(entryMesh);
    ownedGeometries.push(entryGeometry);

    // Only guard the low section where the cart would pinch against the
    // underside. The full-width opening at the high end is still driveable.
    const guardIndex = STAGE_RAMP_GUARD_SEGMENT;
    const guardZ = zAt(guardIndex);

    if (world) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const desc = RAPIER.ColliderDesc.trimesh(
        new Float32Array(vertices), new Uint32Array(indices),
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
      ).setFriction(floorSurface.friction)
        .setRestitution(floorSurface.restitution)
        .setRestitutionCombineRule(minCombine);
      const collider = world.createCollider(desc, body);
      bodies.push(body);
      recordColliderHandles.push(collider.handle);

      // Close the low pinch point under both banks. Follow the actual profile
      // below the driving surface, including its taper down to the roof.
      const guardVertices = [];
      const guardIndices = [];
      for (const side of [-1, 1]) {
        const start = guardVertices.length / 3;
        for (let column = 0; column <= entryColumns; column++) {
          const x = ramp.x + side * (ramp.halfWidth + entryWidth * (1 - column / entryColumns));
          const top = Math.max(0, ramp.heights[guardIndex] * weights[column] - STAGE_RAMP_THICKNESS);
          const i = start + column * 2;
          guardVertices.push(x, 0, guardZ, x, top, guardZ);
          if (top > 0) {
            guardIndices.push(i - 2, i, i + 1);
            if (guardVertices[(i - 1) * 3 + 1] > 0) guardIndices.push(i - 2, i + 1, i - 1);
          }
        }
      }
      const bankGuard = RAPIER.ColliderDesc.trimesh(
        new Float32Array(guardVertices), new Uint32Array(guardIndices),
      ).setFriction(rampGuardSurface.friction)
        .setFrictionCombineRule(minCombine)
        .setRestitution(rampGuardSurface.restitution);
      rampGuardHandles.push(world.createCollider(bankGuard, body).handle);

      const wedge = [];
      for (const side of [-1, 1]) {
        const x = ramp.x + side * ramp.halfWidth;
        for (const row of [guardIndex, opening]) {
          wedge.push(x, 0, zAt(row), x, ramp.heights[row] - STAGE_RAMP_THICKNESS, zAt(row));
        }
      }
      const stop = RAPIER.ColliderDesc.convexHull(new Float32Array(wedge))
        .setFriction(rampGuardSurface.friction)
        .setFrictionCombineRule(minCombine)
        .setRestitution(rampGuardSurface.restitution);
      rampGuardHandles.push(world.createCollider(stop, body).handle);
    }
  }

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

  const acBaseGeometry = new THREE.BoxGeometry(1, 0.12, 1);
  const acBases = new THREE.InstancedMesh(acBaseGeometry, ventMaterial, NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.length);
  acBases.name = "night-shift-ac-bases";
  const acBaseMatrix = new THREE.Matrix4();
  const acBaseScale = new THREE.Vector3();
  const acBasePos = new THREE.Vector3();
  const acBaseQuat = new THREE.Quaternion();
  for (const [index, launcher] of NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.entries()) {
    const width = launcher.halfWidth * 2;
    acBasePos.set(launcher.x, launcher.surfaceY + 0.07, launcher.z);
    acBaseScale.set(width, 1, width);
    acBaseMatrix.compose(acBasePos, acBaseQuat, acBaseScale);
    acBases.setMatrixAt(index, acBaseMatrix);
  }
  acBases.instanceMatrix.needsUpdate = true;
  root.add(acBases);
  ownedGeometries.push(acBaseGeometry);

  const plan = createNightShiftCityPlan();
  const cityArchitecture = createNightShiftCityArchitecture(
    root,
    plan,
    spawnPlatforms,
    materialBundle.materials, options, equipment,
  );
  const arenaFinish = createNightShiftArenaFinish(
    root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, HIGH_ROOF_TOP_Y, HIGH_ROOF_PLINTH_HEIGHT, spawnPlatforms,
    { ...options, rotor, hardwareMetal: options.detailedDeck ? materialBundle.materials.mastMetal : undefined },
    equipment,
  );
  equipment?.addTo(root);
  const partyDressing = createNightShiftPartyDressing(root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, options);
  const atmosphere = createNightShiftAtmosphere(scene, root, options);
  const effects = typeof document === "undefined" ? null : createNightShiftEffects(
    root, plan, roofMaterial.roughnessMap, NIGHT_SHIFT_BLOCKOUT_LAYOUT.stageRamps,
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
    acBases.dispose();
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
    // The roof and ramp tops already share world-plan coordinates on UV0.
    deckLightMaterials: () => [roofMaterial],
    recordMesh,
    recordCollider: null,
    recordColliderHandles,
    pitWallColliderHandle: edgeColliderHandles[0] ?? null,
    boothColliderHandles: [...edgeColliderHandles, ...rampGuardHandles],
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
    triggerLauncherPulse: (launcherId) => arenaFinish.triggerLauncherPulse(launcherId),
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
      arenaFinish.update(timeMs, music);
      partyDressing.update(timeMs);
      atmosphere.update(timeMs);
      effects?.update(timeMs);
    },
    dispose,
  };
}
