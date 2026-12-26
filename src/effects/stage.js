/**
 * stage.js — Main stage performance deck, diagonal touring truss, blooming LED wall,
 * raised ground-stack subwoofers + angled flying line arrays, hero DJ booth, monitors,
 * flight cases, unattended decks, and sweep SpotLights.
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). `stageGroup` / `stageLightEntries`
 * are exported live bindings read by effects.js (setRaveExtrasVisible / applyRaveExtrasQuality)
 * and lasers.js (initLasers anchors beams to the stage).
 */

import * as THREE from "three";
import { createPhysicalMaterial } from "../scene.js";
import { mergeStaticMeshesByMaterial } from "../utils/mergeStaticMeshes.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { mountStageGear, monitorPositions, caseStacks } from "./stageGear.js";
import { BEAT_MS, beatAt, beatPulse, offbeatPulse } from "./beatClock.js";

/** @typedef {import("../effects/ambientParticles.js").CartColorMap} CartColorMap */

/** @type {THREE.Group | null} */
let stageGroup = null;
let disposeStageGear = null;

/** @type {{ light: THREE.SpotLight, target: THREE.Object3D, baseX: number, baseIntensity: number, index: number }[]} */
let stageLightEntries = [];

/** @type {CanvasRenderingContext2D | null} */
let ledCtx = null;

/** @type {THREE.CanvasTexture | null} */
let ledTex = null;

let lastLedUpdate = 0;

/**
 * Every additive stage-neon material, each carrying `userData.baseOpacity` (authored strength)
 * and `userData.beatLag` (ms the beat pulse is delayed, for per-bar meter phase).
 * @type {THREE.MeshBasicMaterial[]}
 */
let stageNeonMats = [];

// Tag top vertices in the unused UV channel of the untextured neon boxes.
// The tags survive batching, so moving nine bars adds no new draws.
const eqHeights = [0.42, 0.72, 0.96, 0.82, 1.05, 0.82, 0.96, 0.72, 0.42];
/** @type {{positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, tops: number[][]}[]} */
const boothMeshes = [];
let boothActive = false;

function updateBooth(sync) {
  if (!sync && !boothActive) return;
  boothActive = !!sync;
  for (const { positions, tops } of boothMeshes) {
    for (const [vertex, bar, originalY] of tops) {
      const i = Math.round(bar * 14 / 8);
      const height = sync ? 0.12 + 1.01 * Math.min(1, 0.575 * (sync.bands[i] + sync.bands[i + 1])) : eqHeights[bar];
      positions.setY(vertex, originalY + (height - eqHeights[bar]));
    }
    positions.needsUpdate = true;
  }
}

/**
 * Deterministic PRNG (mulberry32) for procedural stage deck & touring-case maps.
 * @param {number} seed
 * @returns {() => number}
 */
function makeStageRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Matte black touring stage-ply deck maps (1.2 m modular seams, gaffer-tape marks,
 * cable runs, downstage scuff wear). Replaces the old mirror-chrome stage slab.
 * @returns {{ map: THREE.CanvasTexture, roughnessMap: THREE.CanvasTexture }}
 */
function buildStageDeckTextures() {
  const w = 512;
  const h = 256;
  const rng = makeStageRng(0x57a9e001);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  const rCanvas = document.createElement("canvas");
  rCanvas.width = rCanvas.height = 256;
  const rCtx = rCanvas.getContext("2d");

  if (ctx && rCtx) {
    ctx.fillStyle = "#161622";
    ctx.fillRect(0, 0, w, h);
    rCtx.fillStyle = "#c8c8c8";
    rCtx.fillRect(0, 0, 256, 256);

    // * 8×4 modular touring deck risers with subtle tonal variation.
    const cols = 8;
    const rows = 4;
    const cw = w / cols;
    const ch = h / rows;
    for (let gy = 0; gy < rows; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) {
        const shade = 18 + Math.floor(rng() * 11);
        ctx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade + 9})`;
        ctx.fillRect(gx * cw + 2, gy * ch + 2, cw - 4, ch - 4);
      }
    }
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= cols; x += 1) {
      ctx.beginPath();
      ctx.moveTo(x * cw, 0);
      ctx.lineTo(x * cw, h);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y += 1) {
      ctx.beginPath();
      ctx.moveTo(0, y * ch);
      ctx.lineTo(w, y * ch);
      ctx.stroke();
    }

    // * Downstage gaffer-tape spike marks (white & hazard yellow X-marks).
    const marks = [
      [w * 0.5, h * 0.78, "#ffe53d"],
      [w * 0.34, h * 0.74, "#d8dcf0"],
      [w * 0.66, h * 0.74, "#d8dcf0"],
    ];
    for (const [mx, my, col] of marks) {
      ctx.strokeStyle = /** @type {string} */ (col);
      ctx.lineWidth = 3;
      const x = /** @type {number} */ (mx);
      const y = /** @type {number} */ (my);
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 8);
      ctx.lineTo(x + 8, y + 8);
      ctx.moveTo(x + 8, y - 8);
      ctx.lineTo(x - 8, y + 8);
      ctx.stroke();
    }

    // * Gaffer-taped cable strips snaking from center DJ riser to side stacks.
    ctx.strokeStyle = "#2b2c3c";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.52);
    ctx.lineTo(w * 0.22, h * 0.42);
    ctx.moveTo(w * 0.5, h * 0.52);
    ctx.lineTo(w * 0.78, h * 0.42);
    ctx.stroke();

    // * Heel scuffs & road-case rub arcs.
    for (let i = 0; i < 65; i += 1) {
      ctx.strokeStyle = `rgba(175, 180, 210, ${(0.04 + rng() * 0.07).toFixed(3)})`;
      ctx.lineWidth = 1 + rng() * 1.4;
      const x = rng() * w;
      const y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 34, y + (rng() - 0.5) * 16);
      ctx.stroke();
    }
    // * Roughness breakup so spotlights catch worn crew paths.
    for (let i = 0; i < 40; i += 1) {
      const rv = 155 + Math.floor(rng() * 75);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(rng() * 256, rng() * 256, 8 + rng() * 28, 8 + rng() * 28);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { map, roughnessMap };
}

/**
 * Perforated speaker-grille texture for touring subwoofers & flying line-array hangs.
 * @returns {THREE.CanvasTexture}
 */
function buildStageGrilleTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#0e0e16";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#1c1e2e";
    const step = 6;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const off = ((y / step) % 2) * (step / 2);
        ctx.beginPath();
        ctx.arc(x + off, y + step * 0.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper: builds a box strut aligned cleanly between two stage-local endpoints.
 * @param {THREE.Vector3} a
 * @param {THREE.Vector3} b
 * @param {number} thickness
 * @param {THREE.Material} mat
 * @returns {THREE.Mesh}
 */
function makeStageStrut(a, b, thickness, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.01, dir.length());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, len, thickness), mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len));
  return mesh;
}

/**
 * Paints the main stage 512×256 LED screen canvas (dark indigo ground so only the
 * wordmark, spectrum EQ bars, and neon framing brackets bloom under toneMapped:false).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} nowMs
 */
function paintStageLedCanvas(ctx, nowMs, sync = null) {
  // * Downbeat drives CART, offbeat drives RAVE — the old pair was a 1.5 rad sine offset.
  // * Same 0.44..1.0 ink alpha as before (0.72 ± 0.28), so the wall is no dimmer.
  const pulse = 0.72 + 0.28 * (beatPulse(nowMs, 2) * 2 - 1);
  const pulse2 = 0.72 + 0.28 * (offbeatPulse(nowMs, 2) * 2 - 1);

  // * Keep backdrop deep dark indigo so the 16×8 m wall never blooms into a flat bright box.
  const ledGrad = ctx.createLinearGradient(0, 0, 512, 256);
  ledGrad.addColorStop(0, "#050012");
  ledGrad.addColorStop(0.5, "#11002b");
  ledGrad.addColorStop(1, "#050012");
  ctx.fillStyle = ledGrad;
  ctx.fillRect(0, 0, 512, 256);

  // Scroll one grid cell every two beats. The wrap falls on a grid line.
  const beat = beatAt(nowMs);
  const scroll = (beat * 16) % 32;
  ctx.strokeStyle = "rgba(34, 230, 255, 0.14)";
  ctx.lineWidth = 1.5;
  for (let gx = 32; gx < 512; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, 256);
    ctx.stroke();
  }
  for (let gy = scroll; gy < 256; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(512, gy);
    ctx.stroke();
  }

  // Two counter-rotating records flank the type. Use the existing LED upload.
  for (const side of [-1, 1]) {
    const x = 256 + side * 186;
    const phase = side * beat * Math.PI / 4;
    ctx.fillStyle = "#08041b";
    ctx.beginPath();
    ctx.arc(x, 101, 51, 0, Math.PI * 2);
    ctx.fill();
    for (let ring = 0; ring < 3; ring++) {
      const start = phase + ring * 1.4;
      ctx.strokeStyle = ring === 1 ? "#ff2bd6" : "#22e6ff";
      ctx.lineWidth = ring === 0 ? 5 : 3;
      ctx.beginPath();
      ctx.arc(x, 101, 48 - ring * 9, start, start + Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.fillStyle = "#ffe53d";
    ctx.beginPath();
    ctx.arc(x, 101, 9 + 8 * (side < 0 ? pulse : pulse2), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#08041b";
    ctx.fillRect(x - 4, 97, 8, 8);
  }

  // * Live animated 16-band spectrum equalizer along bottom strip.
  const barCount = 16;
  const barW = 22;
  const barGap = 8;
  const startX = (512 - (barCount * barW + (barCount - 1) * barGap)) * 0.5;
  for (let i = 0; i < barCount; i += 1) {
    // * One beat sweeps across all 16 bands (29.3 ms lag each), so the strip reads as a
    // * left-to-right meter locked to the kick instead of 16 independent free sines.
    const wave = beatPulse(nowMs - i * (BEAT_MS / barCount), 2);
    const bh = sync ? 6 + Math.round(65 * sync.bands[i]) : 16 + Math.round(wave * 56);
    const bx = startX + i * (barW + barGap);
    ctx.fillStyle = i % 3 === 0 ? "rgba(34, 230, 255, 0.65)" : (i % 3 === 1 ? "rgba(255, 43, 214, 0.65)" : "rgba(255, 229, 61, 0.6)");
    ctx.fillRect(bx, 246 - bh, barW, bh);
  }

  // * Framing neon corner brackets.
  ctx.strokeStyle = "#22e6ff";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 236);

  // * Punchy CART RAVE headliner typography.
  ctx.font = 'bold 84px "Arial Black", "Impact", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = `rgba(255, 43, 214, ${pulse.toFixed(3)})`;
  ctx.shadowColor = "#ff2bd6";
  ctx.shadowBlur = 18 + pulse * 12;
  ctx.fillText("CART", 256, 86);
  ctx.fillStyle = `rgba(255, 229, 61, ${pulse2.toFixed(3)})`;
  ctx.shadowColor = "#ffe53d";
  ctx.shadowBlur = 18 + pulse2 * 12;
  ctx.fillText("RAVE", 256, 166);
  ctx.shadowBlur = 0;

  // * Crisp LED pitch scanlines.
  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, y, 512, 2);
  }
}

/**
 * Builds the main stage truss, blooming LED wall, raised subwoofer stacks + angled
 * line arrays, dressed DJ booth/monitors/flight cases, and sweep lights.
 * @param {THREE.Scene} scene
 * @param {number} pitInnerRadius
 * @param {CartColorMap} cartColors
 */
export function initStage(scene, pitInnerRadius, cartColors) {
  const stageAngle = 0;
  // * Keep in lockstep with stadium bay filler in initCrowd (STAGE_CENTER_R / depths).
  const stageRadius = pitInnerRadius + 15;
  const stageX = Math.cos(stageAngle) * stageRadius;
  const stageZ = Math.sin(stageAngle) * stageRadius;
  // * Group origin stays at bay floor height; deck top is local y=1.55 (world -1.45).
  const stageY = -3;
  const DECK_TOP_Y = 1.55;
  disposeStageGear?.();
  disposeStageGear = null;
  if (stageGroup) {
    stageGroup.parent?.remove(stageGroup);
    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposedTexs = new Set();
    stageGroup.traverse((child) => {
      const m = /** @type {any} */ (child);
      if (!m.isMesh) return;
      if (m.geometry && !disposedGeos.has(m.geometry)) {
        disposedGeos.add(m.geometry);
        m.geometry.dispose?.();
      }
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (!mat || disposedMats.has(mat)) continue;
        disposedMats.add(mat);
        for (const tex of [mat.map, mat.roughnessMap, mat.metalnessMap, mat.normalMap, mat.emissiveMap]) {
          if (tex && !disposedTexs.has(tex)) {
            disposedTexs.add(tex);
            tex.dispose?.();
          }
        }
        mat.dispose?.();
      }
    });
  }
  ledTex?.dispose?.();
  ledTex = null;
  ledCtx = null;
  stageGroup = new THREE.Group();
  stageGroup.name = "classicMainStageGroup";
  const detailed = typeof window !== "undefined" && ["high", "ultra"].includes(getQualityTier());
  const gear = new THREE.Group();
  gear.name = "classicStageGearFallback";

  const deckTex = buildStageDeckTextures();
  const grilleTex = buildStageGrilleTexture();

  // * Matte touring stage ply (fixes the old mirror-chrome metalness 0.85 / roughness 0.28).
  const stageBaseMat = createPhysicalMaterial({
    map: deckTex.map,
    roughnessMap: deckTex.roughnessMap,
    color: 0xffffff,
    metalness: 0.16,
    roughness: 0.84,
  });
  // * Stage truss steel — worn dark painted touring aluminum (not polished chrome).
  const stageMetalMat = createPhysicalMaterial({
    roughnessMap: deckTex.roughnessMap,
    color: 0x26283c,
    metalness: 0.56,
    roughness: 0.54,
  });
  // * Touring speaker enclosures & flight cases.
  const stageSpeakerMat = createPhysicalMaterial({
    roughnessMap: deckTex.roughnessMap,
    color: 0x161722,
    metalness: 0.28,
    roughness: 0.72,
  });
  const stageGrilleMat = createPhysicalMaterial({
    map: grilleTex,
    color: 0x5c607c,
    metalness: 0.48,
    roughness: 0.58,
  });
  const flightCaseMat = createPhysicalMaterial({
    roughnessMap: deckTex.roughnessMap,
    color: 0x2a243d,
    metalness: 0.45,
    roughness: 0.58,
  });
  const caseTrimMat = createPhysicalMaterial({
    color: 0x8d95b0,
    metalness: 0.78,
    roughness: 0.36,
  });
  // * toneMapped: false — the only neon-family surface in the level still passing through ACES;
  // * every laser and the LED wall already bypass it, so the frame box washed out against them.
  const stageFrameMat = new THREE.MeshBasicMaterial({ color: 0x0b0b18, toneMapped: false });

  // * Cleared before the neon materials are made: initStage can run twice, and a stale second
  // * set in the pulse list would keep writing to materials from the previous stage build.
  stageNeonMats = [];

  /**
   * Builds one stage-neon material and registers it for the per-frame beat pulse.
   * @param {number} hex
   * @returns {THREE.MeshBasicMaterial}
   */
  const makeNeonMat = (hex) => {
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      toneMapped: false,
      // * Additive + no depth write so the 0.16 m framing bars read as emitted light laid over
      // * the grille rather than as painted boxes; baseOpacity holds them at authored strength.
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    mat.userData.baseOpacity = 1;
    mat.userData.beatLag = 0;
    stageNeonMats.push(mat);
    return mat;
  };

  // * The three neon colours carry a third of a beat of lag each, so the booth EQ facade steps
  // * magenta → cyan → yellow per beat without needing nine materials.
  const neonMagentaMat = makeNeonMat(0xff2bd6);
  const neonCyanMat = makeNeonMat(0x22e6ff);
  const neonYellowMat = makeNeonMat(0xffe53d);
  neonCyanMat.userData.beatLag = BEAT_MS / 3;
  neonYellowMat.userData.beatLag = (BEAT_MS * 2) / 3;

  const stageLightPalette = Object.values(cartColors).map((entry) => entry.hex);
  stageLightEntries = [];
  stageGroup.clear();

  // ===== PERFORMANCE DECK + SKIRT =====
  const stageBase = new THREE.Mesh(new THREE.BoxGeometry(24, 0.4, 10.4), stageBaseMat);
  stageBase.position.y = 1.35; // * top = 1.55
  stageGroup.add(stageBase);
  const stageSkirt = new THREE.Mesh(new THREE.BoxGeometry(23.6, 1.25, 10.0), stageSpeakerMat);
  stageSkirt.position.y = 0.55;
  stageGroup.add(stageSkirt);

  // ===== DIAGONAL TOURING TRUSS TOWERS + OVERHEAD SPAN =====
  const towerXs = [-11, 11];
  for (const towerX of towerXs) {
    for (const ox of [-0.55, 0.55]) {
      for (const oz of [-0.55, 0.55]) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 18, 8),
          stageMetalMat,
        );
        pole.position.set(towerX + ox, 9, oz);
        stageGroup.add(pole);
      }
    }

    // * Horizontal perimeter frames + alternating diagonal lattice X-bracing (6 bays).
    const bays = 6;
    const bayH = 16.5 / bays;
    for (let b = 0; b <= bays; b += 1) {
      const by = DECK_TOP_Y + b * bayH;
      for (const oz of [-0.55, 0.55]) {
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.1), stageMetalMat);
        hBar.position.set(towerX, by, oz);
        stageGroup.add(hBar);
      }
      for (const ox of [-0.55, 0.55]) {
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.1), stageMetalMat);
        hBar.position.set(towerX + ox, by, 0);
        stageGroup.add(hBar);
      }
      if (b < bays) {
        const y0 = by;
        const y1 = by + bayH;
        const flip = b % 2 === 0 ? 1 : -1;
        // Front & back diagonal struts
        stageGroup.add(makeStageStrut(
          new THREE.Vector3(towerX - 0.55 * flip, y0, 0.55),
          new THREE.Vector3(towerX + 0.55 * flip, y1, 0.55),
          0.085, stageMetalMat,
        ));
        stageGroup.add(makeStageStrut(
          new THREE.Vector3(towerX + 0.55 * flip, y0, -0.55),
          new THREE.Vector3(towerX - 0.55 * flip, y1, -0.55),
          0.085, stageMetalMat,
        ));
        // Side diagonal struts
        stageGroup.add(makeStageStrut(
          new THREE.Vector3(towerX - 0.55, y0, -0.55 * flip),
          new THREE.Vector3(towerX - 0.55, y1, 0.55 * flip),
          0.085, stageMetalMat,
        ));
        stageGroup.add(makeStageStrut(
          new THREE.Vector3(towerX + 0.55, y0, 0.55 * flip),
          new THREE.Vector3(towerX + 0.55, y1, -0.55 * flip),
          0.085, stageMetalMat,
        ));
      }
    }

    // * Tower vertical cyan neon accent tubes facing the arena (+Z).
    const towerNeon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 15.2, 0.14), neonCyanMat);
    towerNeon.position.set(towerX + (towerX < 0 ? 0.58 : -0.58), 9.4, 0.6);
    stageGroup.add(towerNeon);
  }

  // * Overhead box-truss span (upper & lower chords + diagonal web) at y = 17.5..18.5.
  for (const cy of [17.4, 18.4]) {
    for (const cz of [-0.55, 0.55]) {
      const chord = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 22.6, 8), stageMetalMat);
      chord.rotation.z = Math.PI / 2;
      chord.position.set(0, cy, cz);
      stageGroup.add(chord);
    }
  }
  for (let x = -10; x <= 10; x += 2) {
    const vert = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 1.1), stageMetalMat);
    vert.position.set(x, 17.9, 0);
    stageGroup.add(vert);
    if (x < 10) {
      stageGroup.add(makeStageStrut(
        new THREE.Vector3(x, 17.4, 0.55),
        new THREE.Vector3(x + 2, 18.4, 0.55),
        0.08, stageMetalMat,
      ));
      stageGroup.add(makeStageStrut(
        new THREE.Vector3(x, 18.4, -0.55),
        new THREE.Vector3(x + 2, 17.4, -0.55),
        0.08, stageMetalMat,
      ));
    }
  }

  // ===== BLOOMING MAIN LED WALL (toneMapped: false) =====
  const ledCanvas = document.createElement("canvas");
  ledCanvas.width = 512;
  ledCanvas.height = 256;
  ledCtx = ledCanvas.getContext("2d");
  if (ledCtx) paintStageLedCanvas(ledCtx, 0);
  ledTex = new THREE.CanvasTexture(ledCanvas);
  ledTex.colorSpace = THREE.SRGBColorSpace;
  ledTex.needsUpdate = true;

  const ledScreenMat = new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false });
  const ledScreen = new THREE.Mesh(new THREE.BoxGeometry(16, 8, 0.3), ledScreenMat);
  ledScreen.name = "classicStageLedScreen";
  ledScreen.position.set(0, 9.4, -3.9);
  // * Canvas texture is updated live — keep as its own draw.
  ledScreen.userData.noMerge = true;
  stageGroup.add(ledScreen);

  const ledFrame = new THREE.Mesh(new THREE.BoxGeometry(16.7, 8.7, 0.28), stageFrameMat);
  ledFrame.position.set(0, 9.4, -4.22);
  stageGroup.add(ledFrame);

  // A half record set into the backline. The arcs pick up the animated
  // platters on the video wall. Keep the centre open above the header.
  for (const side of [-1, 1]) {
    const x = side * 6.5;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 12.2, 0.54), stageMetalMat);
    post.position.set(x, DECK_TOP_Y + 6.1, -4.53);
    stageGroup.add(post);
    stageGroup.add(makeStageStrut(
      new THREE.Vector3(x, 13.6, -4.55), new THREE.Vector3(x, 17.4, -0.55),
      0.23, stageMetalMat,
    ));
    for (let j = 0; j < 3; j++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.4 - j * 0.85, 0.28), neonMagentaMat);
      bar.position.set(side * (8.64 + j * 0.5), 7.3, -4.12);
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.1, 0.48), stageFrameMat);
      spine.position.set(bar.position.x, 7.3, -4.46);
      stageGroup.add(bar, spine);
    }
    for (const y of [5.4, 9.2]) {
      stageGroup.add(makeStageStrut(
        new THREE.Vector3(side * 8.1, y, -4.4), new THREE.Vector3(side * 9.8, y, -4.4),
        0.22, stageMetalMat,
      ));
      stageGroup.add(makeStageStrut(
        new THREE.Vector3(side * 8.2, y, -4.42), new THREE.Vector3(side * 10.45, y, -0.55),
        0.24, stageMetalMat,
      ));
    }
  }
  const pressing = new THREE.Mesh(new THREE.CylinderGeometry(7.45, 7.45, 0.38, 48), stageSpeakerMat);
  pressing.rotation.x = Math.PI / 2;
  pressing.position.set(0, 13.25, -4.59);
  stageGroup.add(pressing);
  /** @type {[number, THREE.Material][]} */
  const grooves = [
    [7.32, neonMagentaMat], [6.92, caseTrimMat], [6.48, stageMetalMat],
    [5.96, neonCyanMat], [5.58, stageMetalMat], [3.1, neonYellowMat],
  ];
  for (const [radius, material] of grooves) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.105, 5, 32, Math.PI), material);
    arc.position.set(0, 13.25, -4.34);
    stageGroup.add(arc);
  }

  // * Thickened glowing neon trim framing the LED screen & stage lip.
  const neonTop = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.16, 0.16), neonMagentaMat);
  neonTop.position.set(0, 18.52, 0.6);
  stageGroup.add(neonTop);
  const neonBaseFront = new THREE.Mesh(new THREE.BoxGeometry(24.1, 0.16, 0.16), neonMagentaMat);
  neonBaseFront.position.set(0, DECK_TOP_Y + 0.02, 5.18);
  stageGroup.add(neonBaseFront);
  const ledTopNeon = new THREE.Mesh(new THREE.BoxGeometry(16.7, 0.14, 0.14), neonCyanMat);
  ledTopNeon.position.set(0, 13.8, -3.9);
  stageGroup.add(ledTopNeon);

  // ===== RAISED GROUND-STACK SUBWOOFERS + ANGLED FLYING LINE ARRAYS =====
  // * Ground-stack dual subwoofer columns resting strictly ON the deck (minY = DECK_TOP_Y = 1.55).
  const subPositions = [-9.2, -7.2, 7.2, 9.2];
  const subH = 1.85;
  const subGeo = new THREE.BoxGeometry(1.85, subH, 1.8);
  const subGrilleGeo = new THREE.PlaneGeometry(1.62, subH - 0.24);
  // A raised rolled lip runs back into the grille. No hidden rear half.
  const subPortGeo = new THREE.LatheGeometry([
    [0.49, -0.03], [0.465, 0.045], [0.42, 0.07], [0.365, 0.045], [0.35, -0.03],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  subPortGeo.rotateX(Math.PI / 2);
  for (const sx of subPositions) {
    for (let row = 0; row < 2; row += 1) {
      const sy = DECK_TOP_Y + subH * 0.5 + row * (subH + 0.04);
      const sub = new THREE.Mesh(subGeo, stageSpeakerMat);
      sub.position.set(sx, sy, 0.2);
      stageGroup.add(sub);

      const grille = new THREE.Mesh(subGrilleGeo, stageGrilleMat);
      grille.position.set(sx, sy, 1.12);
      stageGroup.add(grille);

      const port = new THREE.Mesh(subPortGeo, stageMetalMat);
      port.position.set(sx, sy, 1.15);
      stageGroup.add(port);
    }
    const subNeon = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 0.08), neonCyanMat);
    subNeon.position.set(sx, DECK_TOP_Y + subH * 2 + 0.1, 1.12);
    stageGroup.add(subNeon);
  }

  // * Angled flying line-array hangs suspended below the overhead truss wings (5 curved wedges/side).
  const arrayCabinetGeo = new THREE.BoxGeometry(2.4, 0.72, 1.25);
  const arrayGrilleGeo = new THREE.PlaneGeometry(2.15, 0.58);
  for (const side of [-1, 1]) {
    const ax = side * 8.4;
    // * Rigging bumper frame + drop chains from overhead truss.
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 1.45), stageMetalMat);
    bumper.position.set(ax, 14.3, 0.6);
    stageGroup.add(bumper);
    for (const cx of [-0.9, 0.9]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), stageMetalMat);
      chain.position.set(ax + cx, 15.9, 0.6);
      stageGroup.add(chain);
    }
    // * 5 progressively down-pitched line-array cabinets forming a J-curve.
    for (let k = 0; k < 5; k += 1) {
      const pitch = 0.06 + k * 0.11;
      const cabGroup = new THREE.Group();
      cabGroup.position.set(ax, 13.7 - k * 0.84, 0.65 + k * 0.14);
      cabGroup.rotation.x = pitch;
      const cab = new THREE.Mesh(arrayCabinetGeo, stageSpeakerMat);
      cabGroup.add(cab);
      const gr = new THREE.Mesh(arrayGrilleGeo, stageGrilleMat);
      gr.position.z = 0.64;
      cabGroup.add(gr);
      stageGroup.add(cabGroup);
    }
  }

  // ===== DRESSED PERFORMANCE DECK: HERO DJ BOOTH, MONITORS, FLIGHT CASES & HEADLINER =====
  {
    // * Center raised DJ plinth + angled booth facade.
    const djRiser = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.34, 2.8), stageSpeakerMat);
    djRiser.position.set(0, DECK_TOP_Y + 0.17, 1.3);
    stageGroup.add(djRiser);

    const djFacade = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.28, 1.25), stageSpeakerMat);
    djFacade.position.set(0, DECK_TOP_Y + 0.34 + 0.64, 1.95);
    stageGroup.add(djFacade);

    // * Glowing front neon equalizer bars on the hero DJ booth facade.
    for (let e = 0; e < eqHeights.length; e += 1) {
      // * The nine bars cycle the three authored neon materials rather than cloning one per bar.
      // * A per-bar clone would read as a true nine-step sweep, but each clone lands in its own
      // * one-mesh bucket that mergeStaticMeshesByMaterial cannot touch — nine extra draws, which
      // * breaks the stage's 14-mesh budget (classicCenter.test.js). Each colour carries its own
      // * third-of-a-beat lag instead, so the facade still advances in three visible steps per
      // * beat at zero extra materials.
      const eqMat = e % 3 === 1 ? neonCyanMat : (e % 3 === 2 ? neonYellowMat : neonMagentaMat);
      const eqBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, eqHeights[e], 0.06), eqMat);
      eqBar.position.set((e - 4) * 0.48, DECK_TOP_Y + 0.42 + eqHeights[e] * 0.5, 2.6);
      const { position, uv } = eqBar.geometry.attributes;
      for (let v = 0; v < position.count; v++) {
        if (position.getY(v) > 0) uv.setX(v, -1 - e);
      }
      stageGroup.add(eqBar);
    }

    // * CDJ decks + mixer slab atop the booth.
    const consoleTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.9), stageMetalMat);
    consoleTop.position.set(0, DECK_TOP_Y + 1.66, 1.9);
    stageGroup.add(consoleTop);
    for (const jx of [-1.25, 1.25]) {
      const jog = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.08, 16), neonCyanMat);
      jog.position.set(jx, DECK_TOP_Y + 1.76, 1.9);
      stageGroup.add(jog);
    }

    // The decks are live. Leave the headphones resting on the mixer.
    const band = new THREE.Mesh(new THREE.TorusGeometry(.39,.052,6,20,Math.PI), detailed ? stageSpeakerMat : stageMetalMat);
    band.rotation.x = -Math.PI/2;
    band.position.set(0,DECK_TOP_Y+1.855,2.097);
    gear.add(band);
    for (const x of [-.39,.39]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(.179,.19,.192,16),stageSpeakerMat);
      cup.position.set(x,DECK_TOP_Y+1.826,2.09);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.119,.023,6,16),neonCyanMat);
      ring.rotation.x = Math.PI/2;
      ring.position.set(x,DECK_TOP_Y+1.925,2.09);
      gear.add(cup,ring);
    }

    // * 4 downstage angled wedge monitors along the front deck edge.
    const wedgeGeo = new THREE.BoxGeometry(1.15, 0.48, 0.72);
    for (const mx of monitorPositions) {
      const wedge = new THREE.Mesh(wedgeGeo, stageSpeakerMat);
      wedge.position.set(mx, DECK_TOP_Y + 0.22, 4.35);
      wedge.rotation.x = -0.38;
      gear.add(wedge);
      const wGrille = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.36), detailed ? flightCaseMat : stageGrilleMat);
      wGrille.position.set(mx, DECK_TOP_Y + 0.35, 4.08);
      wGrille.rotation.x = -Math.PI * 0.5 + 0.38;
      gear.add(wGrille);
    }

    // * Stacked touring flight cases with aluminum corner trim on stage-left & stage-right.
    for (const c of caseStacks) {
      const cy = DECK_TOP_Y + (c.yOff ?? 0) + c.h * 0.5;
      const body = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), flightCaseMat);
      body.position.set(c.x, cy, c.z);
      gear.add(body);
      const lidTrim = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.06, 0.08, c.d + 0.06), caseTrimMat);
      lidTrim.position.set(c.x, cy + c.h * 0.22, c.z);
      gear.add(lidTrim);
    }
  }

  // ===== 6 OVERHEAD MOVING-HEAD FIXTURES + ALIVE SWEEP SPOTLIGHTS =====
  const canGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.62, 10);
  const lensGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 10);
  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const lx = -10 + t * 20;
    const color = stageLightPalette[i % stageLightPalette.length];

    // * Physical moving-head housing hanging beneath the overhead span truss.
    const can = new THREE.Mesh(canGeo, stageMetalMat);
    can.position.set(lx, 17.05, 0.4);
    can.rotation.x = 0.25;
    stageGroup.add(can);
    const lens = new THREE.Mesh(lensGeo, i % 2 === 0 ? neonMagentaMat : neonCyanMat);
    lens.position.set(lx, 16.74, 0.48);
    lens.rotation.x = 0.25;
    stageGroup.add(lens);

    // * Raised from dead intensity 3 / decay 2 → intensity 16 / decay 1.5 so stage deck & DJ light up!
    const baseIntensity = 28;
    const light = new THREE.SpotLight(color, baseIntensity, 38, Math.PI / 5.5, 0.55, 1.5);
    light.position.set(lx, 17.2, 0.5);
    stageGroup.add(light);
    const target = new THREE.Object3D();
    target.position.set(lx, DECK_TOP_Y, 1.5);
    stageGroup.add(target);
    light.target = target;
    stageLightEntries.push({ light, target, baseX: lx, baseIntensity, index: i });
  }

  stageGroup.position.set(stageX, stageY, stageZ);
  stageGroup.lookAt(0, stageGroup.position.y, 0);
  scene.add(stageGroup);
  stageGroup.updateMatrixWorld(true);
  // * Poles/speakers/neon/deck/cases → handful of merged draws; LED screen stays separate (noMerge).
  // * Stage stays IN the mirror (readable hardware silhouette on the vinyl).
  // Keep the temporary kit out of the permanent truss and EQ batches during loading.
  if (!detailed) stageGroup.add(gear);
  mergeStaticMeshesByMaterial(stageGroup, { deep: true });
  if (detailed) {
    mergeStaticMeshesByMaterial(gear);
    stageGroup.add(gear);
    disposeStageGear = mountStageGear(stageGroup, gear, flightCaseMat, neonCyanMat, DECK_TOP_Y);
  }
  boothMeshes.length = 0;
  boothActive = false;
  stageGroup.traverse(obj => {
    const mesh = /** @type {THREE.Mesh} */ (obj);
    if (!mesh.isMesh || !stageNeonMats.some(mat => mat === mesh.material)) return;
    const { position, uv } = mesh.geometry.attributes;
    const tops = [];
    for (let v = 0; v < uv.count; v++) {
      const bar = -1 - uv.getX(v);
      if (Number.isInteger(bar) && bar >= 0 && bar < eqHeights.length) tops.push([v, bar, position.getY(v)]);
    }
    if (tops.length) boothMeshes.push({ positions: position, tops });
  });
}

/**
 * Drives stage neon opacity from the shared beat clock.
 *
 * Lives in the lights update because `updateStageLights` is stage.js's only per-frame callback,
 * and re-registering a second one would put two entries in the orchestration tick for one stage.
 * Material opacity is a straight multiply, so this is 12 scalar writes per frame.
 *
 * @param {number} nowMs Current time (ms).
 */
function updateStageNeon(nowMs, sync = null) {
  for (let i = 0; i < stageNeonMats.length; i += 1) {
    const mat = stageNeonMats[i];
    // * 0.70 → 1.00 of authored strength: the framing bars surge on the downbeat and bottom out
    // * at 70%, so the stage never reads darker than it was authored — the beat shows as a
    // * bloom lift, not as the neon switching off.
    const env = sync ? 0.42 + 0.42 * sync.mid + 0.68 * sync.trail[i % 5] : 0.7 + 0.3 * beatPulse(nowMs - mat.userData.beatLag, 2);
    mat.opacity = mat.userData.baseOpacity * env;
  }
}

/**
 * Sweeps stage spot targets over the dressed performance deck with subtle intensity chase.
 * @param {number} nowMs Current time (ms).
 */
export function updateStageLights(nowMs, sync = null) {
  if (stageGroup && !stageGroup.visible) return;
  updateStageNeon(nowMs, sync);
  updateBooth(sync);
  if (stageLightEntries.length === 0) return;
  // * Beat position, not a free sine: one full left-right sweep per 2 beats (937 ms) and one
  // * depth pass per 4, so the six cans fan in time with the room instead of drifting.
  const beat = beatAt(nowMs);
  for (const entry of stageLightEntries) {
    if (!entry.light.visible) continue;
    entry.target.position.x = entry.baseX + Math.sin(beat * Math.PI + entry.index * 1.1) * 4.5;
    entry.target.position.y = 1.55;
    entry.target.position.z = 1.6 + Math.cos(beat * (Math.PI / 2) + entry.index) * 1.8;
    entry.target.updateMatrix();
    // * Authored intensity swing was 0.72 ± 0.28 (0.44..1.0); the sine becomes a downbeat
    // * envelope with a 78 ms lag per light, which turns the six into a chase.
    const chase = sync ? 0.26 + 0.66 * sync.mid + 1.51 * sync.trail[entry.index % 4]
      : 0.72 + 0.28 * (beatPulse(nowMs - entry.index * (BEAT_MS / 6), 2) * 2 - 1);
    entry.light.intensity = entry.baseIntensity * chase;
  }
}

/**
 * Pulses the stage LED screen canvas texture and animated spectrum equalizer bars.
 * @param {number} nowMs Current time (ms).
 */
export function updateStageLed(nowMs, sync = null) {
  if (!ledCtx || !ledTex || (stageGroup && !stageGroup.visible) || nowMs - lastLedUpdate <= (sync ? 1000 / 24 : 150)) return;
  paintStageLedCanvas(ledCtx, nowMs, sync);
  ledTex.needsUpdate = true;
  lastLedUpdate = nowMs;
}

export { stageGroup, stageLightEntries };
