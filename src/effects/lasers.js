/**
 * lasers.js — Stage, arena, deck, and sky laser beams (tapered Fresnel sweep fans).
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). `laserEntries` is an exported
 * live binding read by effects.js (setRaveExtrasVisible / applyRaveExtrasQuality).
 * initLasers anchors stage beams to the stage group, imported from stage.js.
 */

import * as THREE from "three";
import { registerMirrorExclude } from "../utils/cheapMirror.js";
import { sampleArenaReactive } from "../levels/arenaReactiveLights.js";
import { stageGroup } from "./stage.js";
import { getWebGpuTsl } from "../scene.js";

/** @typedef {import("../effects/ambientParticles.js").CartColorMap} CartColorMap */

/**
 * Sky-ring upper-rim mast geometry constants — kept in lockstep with
 * `initCrowd` rim masts (`crowd.js`: rimDeck.r1 = pitInnerRadius + 79.7,
 * rimTopY = 25 - 0.1 + 20 * 0.4 = 32.9, mastHeight = 17, tip center +0.45).
 */
const SKY_LASER_MAST_COUNT = 8;
const SKY_LASER_RADIUS_OFFSET = 79.7;
const SKY_LASER_MAST_TIP_Y = 50.35;

/** @type {{
 *   mesh: THREE.Mesh,
 *   beamMat: THREE.ShaderMaterial,
 *   sheathMat?: THREE.ShaderMaterial,
 *   coreMat?: null,
 *   band?: "stage" | "arena" | "sky" | "deck",
 *   index: number,
 *   speed: number,
 *   phaseStep: number,
 *   amplitude: number,
 *   baseZ: number,
 * }[]} */
let laserEntries = [];

/** @type {THREE.BufferGeometry | null} */
let sharedLaserGeo = null;

const laserPositionScratch = new THREE.Vector3();

/**
 * Builds the shared unit-length open-ended tapered cone geometry for all 46 lasers.
 * Local y = 0 is the narrow emitter aperture (UV.y = 0); y = 1 is the flared far tip (UV.y = 1).
 * @returns {THREE.BufferGeometry}
 */
function getSharedLaserGeometry() {
  if (!sharedLaserGeo) {
    // * Open-ended 12-seg tapered cone: narrow at emitter (0.58), gracefully widened downrange (2.35).
    sharedLaserGeo = new THREE.CylinderGeometry(2.35, 0.58, 1.0, 12, 1, true);
    sharedLaserGeo.translate(0, 0.5, 0);
  }
  return sharedLaserGeo;
}

/**
 * Single-pass Fresnel laser beam shader: combines colored tapered sheath, hot white core,
 * glowing emitter aperture flare, and smooth longitudinal fade-out in 1 draw call per beam
 * (halving laser draw calls from 92 → 46 while eliminating capped toothpick artifacts).
 *
 * @param {number} color
 * @param {number} opacity
 * @param {number} phase
 * @returns {THREE.ShaderMaterial}
 */
function createLaserBeamMaterial(color, opacity, phase) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createLaserBeamTsl(color, opacity, phase));
  const baseColor = new THREE.Color(color);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    uniforms: {
      uColor: { value: baseColor.clone() },
      uOpacity: { value: opacity },
      uCoreBoost: { value: 1.0 },
      uTime: { value: 0 },
      uPhase: { value: phase },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vViewNormal = length(n) > 1e-5 ? normalize(n) : vec3(0.0, 0.0, 1.0);
        vec3 vd = -mvPos.xyz;
        vViewDir = length(vd) > 1e-5 ? normalize(vd) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uCoreBoost;
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 n = length(vViewNormal) > 1e-5 ? normalize(vViewNormal) : vec3(0.0, 0.0, 1.0);
        vec3 v = length(vViewDir) > 1e-5 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        // * Soft sheath falloff + tight incandescent white centerline core.
        float sheath = pow(max(ndv, 1e-5), 1.65);
        float core = pow(max(ndv, 1e-5), 6.0);

        // * Smooth longitudinal fade: crisp at emitter (v=0), dissolves to 0 before far tip (v=1).
        float lenFade = pow(max(1.0 - smoothstep(0.04, 1.0, vUv.y), 1e-5), 0.95);
        // * Subtle traveling shimmer so beams feel alive in club haze.
        float shimmer = 0.9 + 0.1 * sin(vUv.y * 18.0 - uTime * 4.5 + uPhase);

        // * Emitter aperture flare hotspot right at the fixture exit (vUv.y ≈ 0).
        float aperture = exp(-vUv.y * 58.0) * pow(max(ndv, 1e-5), 1.35) * 1.25;

        float sheathAlpha = sheath * lenFade * shimmer * uOpacity;
        float coreAlpha = core * lenFade * uOpacity * 0.95 * uCoreBoost;
        float flareAlpha = aperture * uOpacity;

        // * AdditiveBlending multiplies RGB by alpha once — blend hue cleanly toward white core.
        float alpha = clamp(sheathAlpha * 0.92 + coreAlpha * 0.62 + flareAlpha * 0.6, 0.0, 1.0);
        float whiteMix = clamp((coreAlpha * 0.85 + flareAlpha * 0.6) / max(0.001, alpha), 0.0, 0.88);
        vec3 col = mix(uColor, vec3(1.0), whiteMix);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mat.userData.baseOpacity = opacity;
  mat.userData.baseColor = baseColor;
  return mat;
}

/**
 * @param {THREE.Scene} scene
 * @param {{
 *   position: THREE.Vector3,
 *   color: number,
 *   radius: number,
 *   length: number,
 *   opacity: number,
 *   tiltX: number,
 *   index: number,
 *   speed: number,
 *   phaseStep: number,
 *   amplitude: number,
 *   baseQuaternion?: THREE.Quaternion,
 *   faceCenter?: boolean,
 *   band?: "stage" | "arena" | "sky" | "deck",
 * }} opts
 */
function addLaserBeam(scene, {
  position,
  color,
  radius,
  length,
  opacity,
  tiltX,
  index,
  speed,
  phaseStep,
  amplitude,
  baseQuaternion,
  faceCenter = false,
  band = "stage",
}) {
  const beamMat = createLaserBeamMaterial(color, opacity, index * phaseStep);
  const laser = new THREE.Mesh(getSharedLaserGeometry(), beamMat);
  laser.scale.set(radius, length, radius);
  laser.position.copy(position);
  if (baseQuaternion) {
    laser.quaternion.copy(baseQuaternion);
  } else if (faceCenter) {
    laser.lookAt(0, 0, 0);
  }
  laser.rotateX(tiltX);
  laser.renderOrder = 3;
  scene.add(laser);
  registerMirrorExclude(laser);
  laserEntries.push({
    mesh: laser,
    beamMat,
    sheathMat: beamMat,
    coreMat: null,
    band,
    index,
    speed,
    phaseStep,
    amplitude,
    baseZ: laser.rotation.z,
  });
}


/**
 * Builds stage, arena, deck, and sky laser beams. Call after `initStage`.
 * @param {THREE.Scene} scene
 * @param {number} pitInnerRadius
 * @param {CartColorMap} cartColors
 */
export function initLasers(scene, pitInnerRadius, cartColors) {
  if (!stageGroup) return;

  laserEntries = [];
  const stageLightPalette = Object.values(cartColors).map((entry) => entry.hex);

  // * Stage truss fan — arcs forward and high over the dancefloor canopy.
  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const lx = -10 + t * 20;
    addLaserBeam(scene, {
      position: stageGroup.localToWorld(laserPositionScratch.set(lx, 18, 0)),
      color: stageLightPalette[i % stageLightPalette.length],
      radius: 0.16,
      length: 88,
      opacity: 0.62,
      tiltX: Math.PI * 0.22,
      index: i,
      speed: 0.5,
      phaseStep: 1.05,
      amplitude: 0.55,
      baseQuaternion: stageGroup.quaternion,
      band: "stage",
    });
  }

  // * Arena ring lives in the open moat between the pit rim and the lower bowl —
  // * field-edge pyro fanning up across the stands.
  const arenaLaserRadius = pitInnerRadius + 1.5;
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    addLaserBeam(scene, {
      position: new THREE.Vector3(
        Math.cos(angle) * arenaLaserRadius,
        -2.85,
        Math.sin(angle) * arenaLaserRadius,
      ),
      color: stageLightPalette[i % stageLightPalette.length],
      radius: 0.13,
      length: 82,
      opacity: 0.52,
      tiltX: -Math.PI * 0.24,
      index: i,
      speed: 0.4,
      phaseStep: 0.52,
      amplitude: 0.48,
      faceCenter: true,
      band: "arena",
    });
  }

  // * Sky ring — aligned strictly to the 8 upper-rim masts at (i + 0.5) * pi/4
  // * (fixes the old 22.5° phase mismatch) and launched from the beacon tips inward
  // * across the upper coliseum dome canopy.
  const skyLaserRadius = pitInnerRadius + SKY_LASER_RADIUS_OFFSET;
  for (let i = 0; i < SKY_LASER_MAST_COUNT; i += 1) {
    const angle = (i + 0.5) * Math.PI * 0.25;
    addLaserBeam(scene, {
      position: new THREE.Vector3(
        Math.cos(angle) * skyLaserRadius,
        SKY_LASER_MAST_TIP_Y,
        Math.sin(angle) * skyLaserRadius,
      ),
      color: i % 2 === 0 ? 0xff2bd6 : 0x22e6ff,
      radius: 0.2,
      length: 138,
      opacity: 0.5,
      tiltX: Math.PI * 0.34,
      index: i,
      speed: 0.3,
      phaseStep: 0.79,
      amplitude: 0.62,
      faceCenter: true,
      band: "sky",
    });
  }

  // * Deck rings — beams firing from mid and upper deck front edges, arcing upward
  // * and inward into a criss-crossing upper canopy. Gated to High via laserBudget "full".
  const deckLaserRings = [
    { r: pitInnerRadius + 33.7, y: 12.3, count: 10, radius: 0.13, length: 94, opacity: 0.52, tiltX: Math.PI * 0.24, speed: 0.45, phaseStep: 0.61 },
    { r: pitInnerRadius + 59.7, y: 25.3, count: 10, radius: 0.15, length: 108, opacity: 0.48, tiltX: Math.PI * 0.28, speed: 0.35, phaseStep: 0.87 },
  ];
  let deckBeamIndex = 0;
  for (const ring of deckLaserRings) {
    for (let i = 0; i < ring.count; i += 1) {
      const angle = ((i + 0.5) / ring.count) * Math.PI * 2;
      addLaserBeam(scene, {
        position: new THREE.Vector3(
          Math.cos(angle) * ring.r,
          ring.y,
          Math.sin(angle) * ring.r,
        ),
        color: stageLightPalette[deckBeamIndex % stageLightPalette.length],
        radius: ring.radius,
        length: ring.length,
        opacity: ring.opacity,
        tiltX: ring.tiltX,
        index: deckBeamIndex,
        speed: ring.speed,
        phaseStep: ring.phaseStep,
        amplitude: 0.5,
        faceCenter: true,
        band: "deck",
      });
      deckBeamIndex += 1;
    }
  }
}


/**
 * Rotates laser beam meshes with sinusoidal wobble and drives shader shimmer + KO pulse.
 * @param {number} nowMs Current time (ms).
 */
const _laserReactiveColor = new THREE.Color();

export function updateLasers(nowMs, sync = null) {
  if (laserEntries.length === 0) return;
  const nowSec = nowMs * 0.001;
  const reactive = sampleArenaReactive(nowMs);
  const leaderMix = reactive.hasLeader ? 0.12 : 0;
  const koT = reactive.koT;
  const wantsLaserTint = leaderMix > 0 || koT > 0;
  for (const entry of laserEntries) {
    if (!entry.mesh?.visible) continue;
    entry.mesh.rotation.z =
      entry.baseZ +
      Math.sin(nowSec * entry.speed + entry.index * entry.phaseStep) *
        entry.amplitude * (1 + koT * 0.35);
    const mat = entry.beamMat;
    if (mat?.uniforms) {
      mat.uniforms.uTime.value = nowSec;
      const baseColor = mat.userData?.baseColor;
      const baseOpacity = mat.userData?.baseOpacity ?? 0.5;
      if (wantsLaserTint && baseColor) {
        _laserReactiveColor
          .copy(baseColor)
          .lerp(reactive.accentColor, leaderMix + koT * 0.55);
        mat.uniforms.uColor.value.copy(_laserReactiveColor);
        mat.uniforms.uOpacity.value = baseOpacity * (1 + koT * 0.7);
      } else if (baseColor) {
        mat.uniforms.uColor.value.copy(baseColor);
        mat.uniforms.uOpacity.value = baseOpacity;
      }
      mat.uniforms.uCoreBoost.value = 1 + koT * 0.9;
      if (sync) {
        const accent = entry.index % 2 === sync.bank ? 1.42 : 0.28;
        mat.uniforms.uOpacity.value *= 0.28 + sync.low * 0.41 + sync.high * 0.91 + accent * sync.env;
        mat.uniforms.uCoreBoost.value *= 0.79 + 0.88 * sync.high + 0.52 * sync.env;
      }
    }
  }
}


export { laserEntries };
