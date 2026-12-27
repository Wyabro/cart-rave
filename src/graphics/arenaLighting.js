/**
 * Arena lighting: volumetric light, reflections and light probes.
 *
 * Owns the per-arena values and finds the live lights. The WebGL pass
 * (lightingPass.js) and the WebGPU nodes (webgpu/lightingTsl.js) read the same
 * state, so both renderers show the same haze and reflections.
 * High and Ultra only. Lower tiers load, draw and compile none of it.
 */
import * as THREE from "three";
import { settingsStore } from "../stores/settingsStore.js";
import { getDebugParams } from "../utils/debugParams.js";
import { getQualityKnobs, QUALITY_KNOBS } from "../utils/qualityTiers.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";
import { reflectionUniforms } from "./lightingShaders.js";
import { ProbeField, PROBE_VOLUMES } from "./probeField.js";

export const MAX_BEAMS = 8;
export const MAX_GLOWS = 4;
export const MAX_GLOSS = 3;

/**
 * Metres and linear light. `base` is the height where the haze is thickest,
 * `falloff` how quickly it thins above that. `top` ends the march.
 * `forward` is the phase asymmetry: high values glow only towards the sun.
 * `veil` is how much the haze dims what is behind it. Keep it small so edges,
 * exits and carts stay readable.
 *
 * @typedef {object} HazeProfile
 * @property {number} density
 * @property {number} base
 * @property {number} falloff
 * @property {number} top
 * @property {number} reach
 * @property {number} forward
 * @property {number} sun Strength of the shadow-casting light.
 * @property {[number, number, number]} sunColor
 * @property {number} beam Strength of the spotlight beams.
 * @property {[number, number]} [cone] Visible beam edge and core, as parts of the lamp's angle.
 * @property {number} veil
 * @property {number} [pits] Share of the haze removed in front of drops below `base`, so holes stay black.
 * @property {Array<{ at: [number, number, number], radius: number, color: [number, number, number] }>} [glows]
 */

/**
 * Horizontal glossy surfaces that have no planar mirror.
 * `y` and `half` describe the plane, `f0` its head-on reflectance.
 *
 * @typedef {{ y: number, half: number, f0: number, strength: number }} GlossPlane
 */

/** @type {Record<string, { haze: HazeProfile, gloss?: GlossPlane[], capture?: { probeHeight: number, far: number, intensity: number }, box?: { min: [number, number, number], max: [number, number, number] } }>} */
export const ARENA_LIGHTING = {
  classicRecord: {
    haze: { density: 0.02, base: 0, falloff: 16, top: 26, reach: 75, forward: 0.25, sun: 0, sunColor: [1, 1, 1], beam: 11, cone: [0.38, 0.05], veil: 0.1 },
  },
  backrooms: {
    haze: { density: 0.012, base: 0, falloff: 12, top: 14, reach: 75, forward: 0.1, sun: 0.02, sunColor: [1, 0.9, 0.66], beam: 1.8, cone: [0.7, 0.1], veil: 0.1, pits: 0.85 },
    gloss: [{ y: 0, half: 40, f0: 0.07, strength: 1.1 }],
    capture: { probeHeight: 3, far: 160, intensity: 1 },
    box: { min: [-56, 0, -56], max: [56, 14.3, 56] },
  },
  zanzibar: {
    haze: { density: 0.008, base: -2, falloff: 9, top: 26, reach: 95, forward: 0.55, sun: 0.075, sunColor: [1, 0.44, 0.12], beam: 0, veil: 0.06 },
    gloss: [{ y: 0, half: 34, f0: 0.06, strength: 0.84 }],
  },
  rooftop: {
    haze: {
      density: 0.012, base: 0, falloff: 7, top: 22, reach: 85, forward: 0.35, sun: 0.05, sunColor: [0.45, 0.6, 1], beam: 0, veil: 0.1,
      glows: [
        { at: [-17, 3, 0], radius: 7, color: [0.04, 0.45, 0.53] },
        { at: [17, 3, 0], radius: 7, color: [0.28, 0.1, 0.62] },
      ],
    },
  },
  slickrockDivide: {
    haze: { density: 0.01, base: -4, falloff: 14, top: 34, reach: 110, forward: 0.55, sun: 0.1, sunColor: [1, 0.72, 0.42], beam: 0, veil: 0.08 },
  },
  lastCheckout: {
    haze: { density: 0.006, base: -2, falloff: 12, top: 26, reach: 90, forward: 0.6, sun: 0.1, sunColor: [1, 0.8, 0.5], beam: 0, veil: 0.05 },
    capture: { probeHeight: 3, far: 700, intensity: 1 },
  },
};

/**
 * First-order light from the neutral room environment that these arenas were
 * lit and approved with. Reflections use the arena capture instead, but the
 * diffuse light stays the same. Rows are red, green and blue.
 */
const ROOM_DIFFUSE = [
  [0.153, 1.064, 1.002, 1.979],
  [0.153, 1.064, 1.002, 1.979],
  [0.153, 1.064, 1.002, 1.979],
];

/** Baked files load as separate assets, only once a match reaches High. */
const PROBE_FILES = /** @type {Record<string, () => Promise<{ default: string }>>} */ (
  import.meta.glob("./probes/*.bin", { query: "?url&no-inline" })
);

/** @param {any} knobs */
export function supportsArenaLighting(knobs = getQualityKnobs()) {
  return knobs === QUALITY_KNOBS.high || knobs === QUALITY_KNOBS.ultra;
}

/** Live values shared by reference with both renderers. */
export const lighting = {
  /** @type {string | null} */
  arena: null,
  /** @type {THREE.Scene | null} */
  scene: null,
  /** @type {HazeProfile | null} */
  haze: null,
  /** @type {GlossPlane[]} */
  gloss: [],
  /** @type {THREE.DirectionalLight | null} */
  sun: null,
  /** @type {THREE.SpotLight[]} */
  spots: [],
  /** @type {THREE.Object3D[]} The level's hand-drawn light cones. */
  paintedBeams: [],
  sunDirection: new THREE.Vector3(0, 1, 0),
  sunColor: new THREE.Color(0, 0, 0),
  beamPosition: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector4()),
  beamDirection: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector4()),
  beamColor: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector3()),
  glowPosition: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector4(0, 0, 0, 1)),
  glowColor: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector3()),
  glossPlane: Array.from({ length: MAX_GLOSS }, () => new THREE.Vector4(-1e4, 0, 0, 0)),
};

/**
 * The haze and reflection features that should draw this frame. The player's
 * Post-FX switch stops both, from either menu and on either renderer.
 * @returns {{ haze: boolean, gloss: boolean }}
 */
export function activeLighting() {
  const dbg = getDebugParams();
  const allowed = supportsArenaLighting() && settingsStore.getState().fxPassEnabled && !dbg.postmin && !dbg.ablate.has("all");
  return {
    haze: Boolean(allowed && dbg.volumetrics && lighting.haze && !dbg.ablate.has("volumetrics")),
    gloss: Boolean(allowed && dbg.reflections && lighting.gloss.length && !dbg.ablate.has("reflections")),
  };
}

/**
 * Arena capture settings for reflections. Null below High keeps the original environment.
 * @param {string | null | undefined} id
 */
export function reflectionCapture(id) {
  return id && getDebugParams().reflections && supportsArenaLighting() ? ARENA_LIGHTING[id]?.capture ?? null : null;
}

/** Points reflections at the loaded arena, or clears them. @param {string | null} id @param {number} [probeHeight] */
export function aimReflections(id, probeHeight = 0) {
  const { boxMin, boxMax, boxEye, diffuse } = reflectionUniforms;
  const box = id ? ARENA_LIGHTING[id]?.box : null;
  [boxMin.x, boxMin.y, boxMin.z] = box?.min ?? [0, 0, 0];
  [boxMax.x, boxMax.y, boxMax.z] = box?.max ?? [0, 0, 0];
  boxMin.w = box ? 1 : 0;
  boxEye.y = probeHeight;
  [diffuse.red, diffuse.green, diffuse.blue].forEach((row, i) => {
    [row.x, row.y, row.z, row.w] = id && reflectionCapture(id) ? ROOM_DIFFUSE[i] : [0, 0, 0, 0];
  });
}

/** @param {string} id @returns {Promise<Float32Array | null>} */
async function loadProbes(id) {
  try {
    const file = PROBE_FILES[`./probes/${id}.bin`];
    if (!file) return null;
    const response = await fetch((await file()).default);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Float32Array.from(new Uint16Array(await response.arrayBuffer()), THREE.DataUtils.fromHalfFloat);
  } catch (error) {
    console.warn("Light probes unavailable", id, error);
    return null;
  }
}

const cartColor = new THREE.Color();

/**
 * Lists the moving lights that bounce onto nearby objects.
 * @param {THREE.Scene} scene
 * @param {{ neon: number, pool: number }} volume
 * @param {() => any[] | null | undefined} [getCarts]
 */
export function movingLights(scene, volume, getCarts) {
  /** @type {import("./probeField.js").Emitter[]} */
  const emitters = [];
  for (const cart of getCarts?.() ?? []) {
    if (!cart?.mesh?.visible || cart.cartColor == null) continue;
    const { x, y, z } = cart.mesh.position;
    cartColor.set(cart.cartColor).multiplyScalar(volume.neon);
    emitters.push({ x, y, z, r: cartColor.r, g: cartColor.g, b: cartColor.b, radius: 8 });
  }
  scene.traverseVisible(node => {
    const light = /** @type {any} */ (node);
    if (light.isSpotLight && volume.pool && light.angle < 0.75) {
      // A lamp's pool lights nearby carts from the floor.
      const { x, y, z } = light.target.position;
      const gain = volume.pool * light.intensity / 79.2;
      emitters.push({ x, y, z, r: light.color.r * gain, g: light.color.g * gain, b: light.color.b * gain, radius: 13 });
    } else if (light.name === "koImpactFlashLight" && light.intensity > 0) {
      const { x, y, z } = light.position;
      const gain = Math.min(light.intensity * 0.02, 1);
      emitters.push({ x, y, z, r: light.color.r * gain, g: light.color.g * gain, b: light.color.b * gain, radius: 14 });
    }
  });
  return emitters;
}

/** @param {string} id @param {THREE.Scene} scene @param {any} level @param {() => any[] | null | undefined} [getCarts] */
async function installProbes(id, scene, level, getCarts) {
  const volume = PROBE_VOLUMES[id];
  if (!volume) return;
  /** @type {ProbeField | null} */
  let field = null;
  let disposed = false;
  let active = false;
  const setTier = async (/** @type {any} */ knobs) => {
    active = supportsArenaLighting(knobs);
    if (!active) {
      // Both shaders reject points outside the grid. An inverted range
      // disables sampling without changing the light list on a live drop.
      if (field?.light.parent && isLiveQualityStep()) {
        field.light.boundingBox.min.copy(field.light.boundingBox.max).addScalar(1);
        return;
      }
      field?.light.removeFromParent();
      return;
    }
    // A live step up can only wake a grid that this arena loaded with.
    if (isLiveQualityStep() && !field?.light.parent) return;
    if (field) {
      field.light.boundingBox.min.fromArray(volume.min);
      if (!field.light.parent) scene.add(field.light);
      return;
    }
    // Add the light before its file arrives, so shaders compile once.
    const fresh = field = new ProbeField(volume, null);
    scene.add(fresh.light);
    const baked = await loadProbes(id);
    if (baked && !disposed) fresh.setBaked(baked, volume.gain);
  };
  const { applyQualityTier, update, dispose } = level;
  level.applyQualityTier = (/** @type {any} */ knobs) => {
    applyQualityTier?.call(level, knobs);
    setTier(knobs);
  };
  let next = 0;
  level.update = (/** @type {number} */ now, /** @type {any[]} */ ...rest) => {
    update?.call(level, now, ...rest);
    // Thirty updates a second is smooth for soft light.
    const clock = performance.now();
    if (!active || !field?.light.parent || clock < next) return;
    next = clock + 32;
    field.setMovingLights(movingLights(scene, volume, getCarts));
  };
  level.dispose = () => {
    disposed = true;
    field?.light.removeFromParent();
    field?.light.dispose();
    dispose.call(level);
  };
  await setTier(getQualityKnobs());
}

const target = new THREE.Vector3();
let searchIn = 0;
/** @type {WeakMap<THREE.Object3D, number>} */
const fullPower = new WeakMap();

/** Finds the shadow-casting light, the moving spotlights and their painted cones. */
function findLights() {
  const { scene, haze } = lighting;
  lighting.sun = null;
  lighting.spots = [];
  lighting.paintedBeams = [];
  scene?.traverse(node => {
    const light = /** @type {any} */ (node);
    if (light.isDirectionalLight && light.castShadow && light.shadow.intensity) lighting.sun ??= light;
    if (!haze?.beam) return;
    if (light.name.startsWith("classicSpotBeam_")) lighting.paintedBeams.push(light);
    if (light.isSpotLight && light.angle < 0.75 && lighting.spots.length < MAX_BEAMS) lighting.spots.push(light);
  });
}

/** Copies moving lights into the shared values. Call once before drawing a frame. */
export function readArenaLights() {
  const { haze } = lighting;
  if (!haze) return;
  // The Cart Rave light rig arrives after the arena itself.
  if (haze.beam && !lighting.spots.length && --searchIn < 0) {
    searchIn = 30;
    findLights();
  }
  const { sun, spots } = lighting;
  if (sun) {
    lighting.sunDirection.setFromMatrixPosition(sun.matrixWorld);
    target.setFromMatrixPosition(sun.target.matrixWorld);
    lighting.sunDirection.sub(target).normalize();
  }
  const [r, g, b] = haze.sunColor;
  lighting.sunColor.setRGB(r, g, b).multiplyScalar(sun ? haze.sun : 0);
  const [edge, core] = haze.cone ?? [0.4, 0.05];
  for (let i = 0; i < MAX_BEAMS; i += 1) {
    const spot = spots[i];
    if (!spot?.visible || !haze.beam) {
      lighting.beamColor[i].set(0, 0, 0);
      continue;
    }
    const position = lighting.beamPosition[i];
    const direction = lighting.beamDirection[i];
    target.setFromMatrixPosition(spot.matrixWorld);
    position.set(target.x, target.y, target.z, Math.cos(spot.angle * edge));
    target.setFromMatrixPosition(spot.target.matrixWorld).sub(/** @type {any} */ (position)).normalize();
    direction.set(target.x, target.y, target.z, Math.cos(spot.angle * core));
    // The lamps dim with the music and the round. Follow them from their brightest level.
    const brightest = Math.max(fullPower.get(spot) ?? 0, spot.intensity, 1e-3);
    fullPower.set(spot, brightest);
    const gain = haze.beam * spot.intensity / brightest;
    lighting.beamColor[i].set(spot.color.r, spot.color.g, spot.color.b).multiplyScalar(gain);
  }
}

/**
 * Swaps the hand-drawn light cones for the real haze. Layers leave each
 * level's own visibility switches alone.
 * @param {boolean} shown
 */
export function showPaintedBeams(shown) {
  for (const beam of lighting.paintedBeams) {
    if (shown) beam.layers.set(0);
    else beam.layers.disableAll();
  }
}

/**
 * Connects one loaded arena. Runs after the level is built, before shader warm-up.
 * @param {string} id
 * @param {THREE.Scene} scene
 * @param {any} level
 * @param {() => any[] | null | undefined} [getCarts]
 */
export async function installArenaLighting(id, scene, level, getCarts) {
  const spec = ARENA_LIGHTING[id];
  const dbg = getDebugParams();
  const probes = dbg.probes ? installProbes(id, scene, level, getCarts) : undefined;
  if (!spec || !(dbg.volumetrics || dbg.reflections)) return probes;
  lighting.arena = id;
  lighting.haze = dbg.volumetrics ? spec.haze : null;
  lighting.gloss = dbg.reflections ? spec.gloss ?? [] : [];
  lighting.glossPlane.forEach((plane, i) => {
    const gloss = lighting.gloss[i];
    if (gloss) plane.set(gloss.y, gloss.half, gloss.f0, gloss.strength);
    else plane.set(-1e4, 0, 0, 0);
  });
  lighting.glowColor.forEach((color, i) => {
    const glow = lighting.haze?.glows?.[i];
    if (!glow) return color.set(0, 0, 0);
    lighting.glowPosition[i].set(...glow.at, glow.radius);
    return color.set(...glow.color);
  });

  lighting.scene = scene;
  findLights();

  const applyTier = level.applyQualityTier;
  level.applyQualityTier = knobs => {
    applyTier?.call(level, knobs);
    findLights();
  };
  const dispose = level.dispose;
  level.dispose = () => {
    Object.assign(lighting, { arena: null, scene: null, haze: null, gloss: [], sun: null, spots: [], paintedBeams: [] });
    aimReflections(null);
    dispose.call(level);
  };
  await probes;
}
