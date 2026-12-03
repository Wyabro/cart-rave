// rooftop.js - Night Shift: a square high-rise roof with corner spawn decks.

import * as THREE from "three";
import { RAPIER } from "../physics/rapierInstance.js";
import { computeSpawnAngleForSlot } from "../config.js";
import { createPhysicalMaterial } from "../scene.js";
import {
  createNightShiftArenaFinish,
  createNightShiftAtmosphere,
  createNightShiftCityArchitecture,
  createNightShiftCityPlan,
  createNightShiftPartyDressing,
  createNightShiftPerimeter,
} from "./nightShiftVisuals.js";
import { createNightShiftMaterialBundle } from "./nightShiftMaterials.js";
import { setShatterEnvironment } from "../cartShatter.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";

const FLOOR_TOP_Y = 0;
const FLOOR_THICKNESS = 0.6;
const ARM_HALF_LENGTH = 36;
const HIGH_ROOF_TOP_Y = 3.4;
const HIGH_ROOF_SIZE = 12;

const HIGH_ROOF_PLINTH_HEIGHT = HIGH_ROOF_TOP_Y - FLOOR_THICKNESS;
const AC_HALF_WIDTH = 2.1;
const AC_MAX_BODY_Y = 1.55;
const AC_MAX_VERTICAL_SPEED = 2;
const AC_COOLDOWN_MS = 750;
const SPAWN_SUPPORT_INSET = 1;
const DEFAULT_ROOFTOP_SPAWN_RING_RADIUS = 42;
const DEFAULT_ROOFTOP_SPAWN_ANGLE_OFFSET = Math.PI / 4;
const DEFAULT_SPAWN_SUPPORT_HALF_EXTENT = 3.55;
const WALL_SLIDE_FRICTION = 0.2;
const WALL_RESTITUTION = 0.45;
const PROP_SLIDE_FRICTION = 0.25;
const PROP_RESTITUTION = 0.5;

/** Turns the west-stage kit halfway around the roof center so left and right stay a designed pair. */
function mirrorWestStageProps(westProps) {
  return Object.freeze([
    ...westProps.map((prop) => Object.freeze({ ...prop })),
    ...westProps.map((prop) => Object.freeze({
      ...prop,
      id: prop.id.replace("west", "east"),
      x: -prop.x,
      z: -prop.z,
    })),
  ]);
}

/**
 * Blockout dimensions stay data-only so the geometry, Rapier colliders, and focused tests
 * share one layout. The square roof leaves every outer edge dangerous while the
 * elevated roofs and their inset utility plinths remain AC-launch landing targets.
 */
export const NIGHT_SHIFT_BLOCKOUT_LAYOUT = Object.freeze({
  mainRoofs: Object.freeze([
    Object.freeze({ x: 0, z: 0, width: ARM_HALF_LENGTH * 2, depth: ARM_HALF_LENGTH * 2 }),
  ]),
  highRoofs: Object.freeze([
    Object.freeze({ x: -23, z: 0 }),
    Object.freeze({ x: 23, z: 0 }),
  ]),
  highRoofPlinths: Object.freeze([
    Object.freeze({ x: -23, z: 0, width: HIGH_ROOF_SIZE, depth: HIGH_ROOF_SIZE }),
    Object.freeze({ x: 23, z: 0, width: HIGH_ROOF_SIZE, depth: HIGH_ROOF_SIZE }),
  ]),
  acLaunchers: Object.freeze([
    Object.freeze({
      id: "west-route",
      kind: "route",
      x: -5,
      z: 0,
      halfWidth: AC_HALF_WIDTH,
      maxBodyY: AC_MAX_BODY_Y,
      maxVerticalSpeed: AC_MAX_VERTICAL_SPEED,
      cooldownMs: AC_COOLDOWN_MS,
      targetX: -23,
      targetZ: 0,
      horizontalSpeed: 20,
      verticalSpeed: 22.5,
    }),
    Object.freeze({
      id: "east-route",
      kind: "route",
      x: 5,
      z: 0,
      halfWidth: AC_HALF_WIDTH,
      maxBodyY: AC_MAX_BODY_Y,
      maxVerticalSpeed: AC_MAX_VERTICAL_SPEED,
      cooldownMs: AC_COOLDOWN_MS,
      targetX: 23,
      targetZ: 0,
      horizontalSpeed: 20,
      verticalSpeed: 22.5,
    }),
    Object.freeze({
      id: "north-chaos",
      kind: "vertical",
      x: 0,
      z: 6,
      halfWidth: AC_HALF_WIDTH,
      maxBodyY: AC_MAX_BODY_Y,
      maxVerticalSpeed: AC_MAX_VERTICAL_SPEED,
      cooldownMs: AC_COOLDOWN_MS,
      verticalSpeed: 32.5,
    }),
    Object.freeze({
      id: "south-chaos",
      kind: "vertical",
      x: 0,
      z: -6,
      halfWidth: AC_HALF_WIDTH,
      maxBodyY: AC_MAX_BODY_Y,
      maxVerticalSpeed: AC_MAX_VERTICAL_SPEED,
      cooldownMs: AC_COOLDOWN_MS,
      verticalSpeed: 32.5,
    }),
  ]),
  // Ground-level equipment flanks each stage. Both raised decks are open for combat.
  propBoxes: mirrorWestStageProps([
    {
      id: "speaker-west-face", kind: "speaker",
      x: -25.4, y: 1.35, z: 7.15,
      width: 3.2, height: 2.5, depth: 1.15,
    },
    {
      id: "ac-west", kind: "ac",
      x: -18.5, y: 0.8, z: 7.1,
      width: 1.8, height: 1.6, depth: 1.6,
    },
  ]),
});

/**
 * Builds the Night Shift AI hazard descriptor: open square roof perimeter (±36m),
 * solid box keep-outs for the two raised stage plinths, ground props, and corner spawn
 * supports, plus AC launcher definitions for host physics and AI elevation routing.
 *
 * @param {object} [config]
 * @returns {{
 *   isSquareArena: true,
 *   arenaHalf: number,
 *   squareHoles: never[],
 *   boxKeepOuts: ReadonlyArray<object>,
 *   acLaunchers: readonly object[],
 * }}
 */
export function getNightShiftBlockoutHazards(config = null) {
  const spawnSupports = config
    ? getNightShiftSpawnPlatforms(config).map((platform) => {
      const cos = Math.abs(Math.cos(platform.yaw));
      const sin = Math.abs(Math.sin(platform.yaw));
      const hx = (platform.supportWidth * cos + platform.supportDepth * sin) / 2;
      const hz = (platform.supportWidth * sin + platform.supportDepth * cos) / 2;
      return Object.freeze({
        x: platform.x,
        z: platform.z,
        hx,
        hz,
        margin: 1.2,
        maxY: platform.supportY + platform.supportHeight / 2,
        solid: true,
        wall: true,
      });
    })
    : [0, 1, 2, 3].map((index) => {
      const angle = DEFAULT_ROOFTOP_SPAWN_ANGLE_OFFSET + index * (Math.PI / 2);
      return Object.freeze({
        x: DEFAULT_ROOFTOP_SPAWN_RING_RADIUS * Math.cos(angle),
        z: DEFAULT_ROOFTOP_SPAWN_RING_RADIUS * Math.sin(angle),
        hx: DEFAULT_SPAWN_SUPPORT_HALF_EXTENT,
        hz: DEFAULT_SPAWN_SUPPORT_HALF_EXTENT,
        margin: 1.2,
        maxY: 3.7,
        solid: true,
        wall: true,
      });
    });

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
    ...spawnSupports,
  ]);

  return {
    isSquareArena: true,
    arenaHalf: ARM_HALF_LENGTH,
    squareHoles: [],
    boxKeepOuts,
    acLaunchers: NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers,
  };
}

/**
 * Builds the four data-only rooftop spawn structures from the same live radius, angle, and
 * height inputs as cart spawning. Each platform rotates so its short axis stays radial.
 *
 * @param {object} config
 * @returns {Array<{ x: number, y: number, z: number, yaw: number, width: number, height: number,
 *   depth: number, supportY: number, supportHeight: number, supportWidth: number,
 *   supportDepth: number }>}
 */
export function getNightShiftSpawnPlatforms(config) {
  const radius = config.cart.spawnRingRadius;
  const platformY = config.booth.platformY;
  const platformHeight = config.booth.platformThickness;
  const supportHeight = platformY - platformHeight / 2 - FLOOR_TOP_Y;
  const supportY = FLOOR_TOP_Y + supportHeight / 2;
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
      supportY,
      supportHeight,
      supportWidth: config.booth.platformWidth - SPAWN_SUPPORT_INSET,
      supportDepth: config.booth.platformDepth - SPAWN_SUPPORT_INSET,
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
 * @param {import("@dimforge/rapier3d").World} world
 * @param {{ id?: string, x: number, y: number, z: number, width: number, height: number,
 *   depth: number, yaw?: number }} spec
 * @param {THREE.Material} material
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
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(spec.x, spec.y, spec.z);
  mesh.rotation.y = spec.yaw ?? 0;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  if (spec.id) mesh.name = `night-shift-prop-${spec.id}`;
  root.add(mesh);
  ownedGeometries.push(geometry);
  if (!ownedMaterials.includes(material)) ownedMaterials.push(material);

  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(spec.x, spec.y, spec.z),
  );
  if (spec.yaw) {
    const halfYaw = spec.yaw / 2;
    body.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }, true);
  }
  const desc = RAPIER.ColliderDesc.cuboid(spec.width / 2, spec.height / 2, spec.depth / 2)
    .setFriction(surface.friction)
    .setRestitution(surface.restitution);
  if (surface.frictionCombineRule != null && desc.setFrictionCombineRule) {
    desc.setFrictionCombineRule(surface.frictionCombineRule);
  }
  if (surface.restitutionCombineRule != null && desc.setRestitutionCombineRule) {
    desc.setRestitutionCombineRule(surface.restitutionCombineRule);
  }
  const collider = world.createCollider(desc, body);
  bodies.push(body);
  handles.push(collider.handle);
  return mesh;
}

/**
 * Night Shift has four exposed edges and two elevated stages. The grilles mark AC launch
 * zones, with launch physics owned by the host fixed step through the hazard descriptor.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @param {object} config
 */
export function initRooftop(scene, world, config) {
  const root = new THREE.Group();
  root.name = "night-shift-blockout";
  scene.add(root);
  // * gameBoot rotates `recordMesh` for Classic's vinyl. Static arenas return a detached empty
  // * proxy so their visible geometry and fixed Rapier colliders cannot drift apart.
  const recordMesh = new THREE.Group();
  recordMesh.name = "night-shift-static-rotation-proxy";

  const previousCenterHole = config.record.centerHole;
  const previousBackground = scene.background;
  config.record.centerHole = { enabled: false };
  scene.background = new THREE.Color(0x0c1c3a);

  const materialBundle = createNightShiftMaterialBundle();
  const {
    roof: roofMaterial,
    highRoof: highRoofMaterial,
    utility: utilityPlinthMaterial,
    spawnPlatform: spawnPlatformMaterial,
    spawnSupport: spawnSupportMaterial,
    antennaPaint: ventMaterial,
  } = materialBundle.materials;
  const speakerMaterial = createPhysicalMaterial({
    color: 0x353942,
    metalness: 0.24,
    roughness: 0.78,
    roughnessMap: ventMaterial?.roughnessMap ?? null,
    normalMap: ventMaterial?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.22, 0.22),
  });
  const acPropMaterial = createPhysicalMaterial({
    color: 0x4b5866,
    metalness: 0.34,
    roughness: 0.74,
    roughnessMap: ventMaterial?.roughnessMap ?? null,
    normalMap: ventMaterial?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.24, 0.24),
  });
  const ownedGeometries = [];
  const ownedMaterials = [
    speakerMaterial,
    acPropMaterial,
    ...Object.values(materialBundle.materials),
  ];
  const bodies = [];
  const recordColliderHandles = [];
  const edgeColliderHandles = [];
  const bollardColliderHandles = [];
  const spawnPlatforms = getNightShiftSpawnPlatforms(config);

  const minCombine = RAPIER.CoefficientCombineRule?.Min ?? null;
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
  // Vertical obstacles use FrictionCombineRule.Min so carts scrape/glance cleanly instead of grabbing.
  const wallSurface = {
    friction: WALL_SLIDE_FRICTION,
    restitution: WALL_RESTITUTION,
    frictionCombineRule: minCombine,
  };
  const propSurface = {
    friction: PROP_SLIDE_FRICTION,
    restitution: PROP_RESTITUTION,
    frictionCombineRule: minCombine,
  };

  const moonHemi = new THREE.HemisphereLight(0xa8c6ff, 0x151b2b, 2.15);
  const roofKey = new THREE.DirectionalLight(0xe8f0ff, 4.6);
  roofKey.position.set(-20, 32, 18);
  const cityUplight = new THREE.PointLight(0xff7855, 42, 220, 2);
  cityUplight.position.set(0, -28, 0);
  root.add(moonHemi, roofKey, cityUplight);

  for (const roof of NIGHT_SHIFT_BLOCKOUT_LAYOUT.mainRoofs) {
    addBox(root, world, {
      ...roof,
      y: FLOOR_TOP_Y - FLOOR_THICKNESS / 2,
      height: FLOOR_THICKNESS,
    }, roofMaterial, ownedGeometries, ownedMaterials, bodies, recordColliderHandles, floorSurface);
  }

  for (const plinth of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofPlinths) {
    addBox(root, world, {
      ...plinth,
      y: FLOOR_TOP_Y + HIGH_ROOF_PLINTH_HEIGHT / 2,
      height: HIGH_ROOF_PLINTH_HEIGHT,
    }, utilityPlinthMaterial, ownedGeometries, ownedMaterials, bodies, edgeColliderHandles, wallSurface);
  }

  for (const roof of NIGHT_SHIFT_BLOCKOUT_LAYOUT.highRoofs) {
    addBox(root, world, {
      x: roof.x,
      y: HIGH_ROOF_TOP_Y - FLOOR_THICKNESS / 2,
      z: roof.z,
      width: HIGH_ROOF_SIZE,
      height: FLOOR_THICKNESS,
      depth: HIGH_ROOF_SIZE,
    }, highRoofMaterial, ownedGeometries, ownedMaterials, bodies, recordColliderHandles, floorSurface);
  }

  for (const prop of NIGHT_SHIFT_BLOCKOUT_LAYOUT.propBoxes) {
    const material = prop.kind === "speaker" ? speakerMaterial : acPropMaterial;
    addBox(root, world, prop, material, ownedGeometries, ownedMaterials, bodies, bollardColliderHandles, propSurface);
  }

  const supportShells = [];
  for (const platform of spawnPlatforms) {
    supportShells.push(addBox(root, world, {
      x: platform.x,
      y: platform.supportY,
      z: platform.z,
      width: platform.supportWidth,
      height: platform.supportHeight,
      depth: platform.supportDepth,
      yaw: platform.yaw,
    }, spawnSupportMaterial, ownedGeometries, ownedMaterials, bodies, edgeColliderHandles, wallSurface));
    addBox(root, world, {
      x: platform.x,
      y: platform.y,
      z: platform.z,
      width: platform.width,
      height: platform.height,
      depth: platform.depth,
      yaw: platform.yaw,
    }, spawnPlatformMaterial, ownedGeometries, ownedMaterials, bodies, recordColliderHandles, spawnDeckSurface);
  }

  // Spawn-side baffles prevent an immediate backward fall while keeping the long edges exposed.
  const parapets = [
    { x: 35.7, z: 0, width: 0.6, depth: 8 },
    { x: -35.7, z: 0, width: 0.6, depth: 8 },
    { x: 0, z: 35.7, width: 8, depth: 0.6 },
    { x: 0, z: -35.7, width: 8, depth: 0.6 },
  ];
  const baffleShells = parapets.map((parapet) => (
    addBox(root, world, {
      ...parapet,
      y: 0.65,
      height: 1.3,
    }, spawnSupportMaterial, ownedGeometries, ownedMaterials, bodies, edgeColliderHandles, wallSurface)
  ));
  const perimeter = createNightShiftPerimeter(root, supportShells, baffleShells, spawnSupportMaterial);

  const acBaseGeometry = new THREE.BoxGeometry(1, 0.12, 1);
  const acBases = new THREE.InstancedMesh(acBaseGeometry, ventMaterial, NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.length);
  acBases.name = "night-shift-ac-bases";
  const acBaseMatrix = new THREE.Matrix4();
  const acBaseScale = new THREE.Vector3();
  const acBasePos = new THREE.Vector3();
  const acBaseQuat = new THREE.Quaternion();
  for (const [index, launcher] of NIGHT_SHIFT_BLOCKOUT_LAYOUT.acLaunchers.entries()) {
    const width = launcher.halfWidth * 2;
    acBasePos.set(launcher.x, 0.07, launcher.z);
    acBaseScale.set(width, 1, width);
    acBaseMatrix.compose(acBasePos, acBaseQuat, acBaseScale);
    acBases.setMatrixAt(index, acBaseMatrix);
  }
  acBases.instanceMatrix.needsUpdate = true;
  root.add(acBases);
  ownedGeometries.push(acBaseGeometry);

  const cityArchitecture = createNightShiftCityArchitecture(
    root,
    createNightShiftCityPlan(),
    spawnPlatforms,
    materialBundle.materials,
  );
  const arenaFinish = createNightShiftArenaFinish(
    root, NIGHT_SHIFT_BLOCKOUT_LAYOUT, HIGH_ROOF_TOP_Y, HIGH_ROOF_PLINTH_HEIGHT, spawnPlatforms,
  );
  const partyDressing = createNightShiftPartyDressing(root, NIGHT_SHIFT_BLOCKOUT_LAYOUT);
  const atmosphere = createNightShiftAtmosphere(scene, root);
  setShatterEnvironment({ arenaTheme: "rooftop" });

  function applyQualityTier(knobs) {
    cityArchitecture.applyQualityTier(knobs);
    arenaFinish.applyQualityTier(knobs);
    partyDressing.applyQualityTier(knobs);
    atmosphere.applyQualityTier(knobs);
    cityUplight.visible = knobs.skyExtras !== false;
  }
  applyQualityTier(getQualityKnobs());

  function dispose() {
    setShatterEnvironment(null);
    atmosphere.dispose();
    perimeter.dispose();
    arenaFinish.dispose();
    partyDressing.dispose();
    cityArchitecture.dispose();
    scene.remove(root);
    config.record.centerHole = previousCenterHole;
    scene.background = previousBackground;
    for (const body of bodies) {
      if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    }
    ownedGeometries.forEach((geometry) => geometry.dispose());
    ownedMaterials.forEach(disposeMaterial);
    materialBundle.disposeTextures();
  }

  return {
    applyQualityTier,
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
    aiHazards: getNightShiftBlockoutHazards(config),
    nightShiftDiagnostics: cityArchitecture.diagnostics,
    update: (timeMs) => {
      cityArchitecture.update(timeMs);
      arenaFinish.update(timeMs);
      atmosphere.update(timeMs);
    },
    dispose,
  };
}
