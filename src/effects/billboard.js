/**
 * billboard.js — Center-hung 4-face arena jumbotron with sculpted architectural
 * underside, overhead truss cradle + chain hoists, under-slung speaker/strobe pods,
 * and animated broadcast LED screens.
 *
 * Extracted from src/effects.js (EFFECTS-SPLIT-1). `billboardGroup` and
 * `billboardLightEntries` are exported live bindings read by effects.js
 * (setRaveExtrasVisible / applyRaveExtrasQuality).
 */

import { beatPulse, offbeatPulse } from "./beatClock.js";
import { settingsStore } from "../stores/settingsStore.js";
import * as THREE from "three";
import { createPhysicalMaterial } from "../scene.js";
import { mergeStaticMeshesByMaterial } from "../utils/mergeStaticMeshes.js";
import { registerMirrorExclude } from "../utils/cheapMirror.js";

/** Billboard PointLights — never tier-gated (only the group is), so a dedicated
 *  handle exists for the ?ablate=billboardlights measurement probe (PERF-PASS-1). */
/** @type {{ light: THREE.PointLight | null }[]} */
let billboardLightEntries = [];

/** @type {CanvasRenderingContext2D | null} */
let bbSmallCtx = null;

/** @type {THREE.CanvasTexture | null} */
let bbTex = null;

/** @type {THREE.CanvasTexture | null} */
let slTex = null;

/** @type {THREE.Group | null} */
let billboardGroup = null;

// * Web-safe font stacks the jumbotron cycles through so the screen reads as a
// * live animated broadcast board rather than a static sign (Comic Sans stays on-register!).
const BB_FONTS = [
  "'Arial Black', sans-serif",
  "Impact, fantasy",
  "'Courier New', monospace",
  "Georgia, serif",
  "'Comic Sans MS', cursive",
];

let bbLastRedraw = 0;

/**
 * Deterministic PRNG (mulberry32) for procedural jumbotron steel textures.
 * @param {number} seed
 * @returns {() => number}
 */
function makeBillboardRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Plated dark-steel housing maps (albedo + normal + roughness) for the jumbotron core,
 * underside service belly, corner trusses, and overhead hoist cradle.
 * @returns {{ map: THREE.CanvasTexture, normalMap: THREE.CanvasTexture, roughnessMap: THREE.CanvasTexture }}
 */
function buildJumbotronSteelTextures() {
  const size = 256;
  const rng = makeBillboardRng(0xbb4019a7);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");

  const nCanvas = document.createElement("canvas");
  nCanvas.width = nCanvas.height = size;
  const nCtx = nCanvas.getContext("2d");

  const rCanvas = document.createElement("canvas");
  rCanvas.width = rCanvas.height = size;
  const rCtx = rCanvas.getContext("2d");

  if (ctx && nCtx && rCtx) {
    ctx.fillStyle = "#1d1f2e";
    ctx.fillRect(0, 0, size, size);
    nCtx.fillStyle = "#8080ff";
    nCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#7a7a7a";
    rCtx.fillRect(0, 0, size, size);

    const cells = 4;
    const cell = size / cells;
    for (let gy = 0; gy < cells; gy += 1) {
      for (let gx = 0; gx < cells; gx += 1) {
        const x0 = gx * cell;
        const y0 = gy * cell;
        const shade = 26 + Math.floor(rng() * 14);
        ctx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 14})`;
        ctx.fillRect(x0 + 2, y0 + 2, cell - 4, cell - 4);

        // * Recessed service hatch louver bars on alternating panels.
        if ((gx + gy) % 2 === 0) {
          ctx.fillStyle = "rgba(8, 8, 16, 0.55)";
          rCtx.fillStyle = "#b0b0b0";
          for (let ly = y0 + 12; ly < y0 + cell - 10; ly += 8) {
            ctx.fillRect(x0 + 10, ly, cell - 20, 3);
            rCtx.fillRect(x0 + 10, ly, cell - 20, 3);
            nCtx.fillStyle = "#8048ff";
            nCtx.fillRect(x0 + 10, ly, cell - 20, 3);
          }
        } else {
          rCtx.fillStyle = "#565656";
          rCtx.fillRect(x0 + 6, y0 + 6, cell - 12, cell - 12);
        }

        // * Panel seam bevel in normal map.
        nCtx.strokeStyle = "#5050ff";
        nCtx.lineWidth = 2;
        nCtx.strokeRect(x0 + 1, y0 + 1, cell - 2, cell - 2);

        // * Corner rivets.
        ctx.fillStyle = "rgba(155, 165, 200, 0.42)";
        for (const [rx, ry] of [
          [x0 + 6, y0 + 6],
          [x0 + cell - 6, y0 + 6],
          [x0 + 6, y0 + cell - 6],
          [x0 + cell - 6, y0 + cell - 6],
        ]) {
          ctx.fillRect(rx - 1, ry - 1, 2, 2);
        }
      }
    }

    // * Seams & subtle grime streaks.
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= cells; i += 1) {
      const p = i * cell;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    for (let i = 0; i < 20; i += 1) {
      ctx.strokeStyle = `rgba(180, 195, 230, ${(0.03 + rng() * 0.05).toFixed(3)})`;
      ctx.beginPath();
      const x = rng() * size;
      const y = rng() * size;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - 0.5) * 32, y + (rng() - 0.5) * 16);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.repeat.set(3, 3);
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 4;
  normalMap.repeat.set(3, 3);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.needsUpdate = true;

  return { map, normalMap, roughnessMap };
}

/**
 * Draws one animated broadcast graphic frame onto the 256×64 LED screen canvas.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} nowMs
 */
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
let announcement = "";
let expires = 0;
let headline = "CART CLASH";

export function announceBillboardKo(first, critical) {
  if (!billboardGroup?.visible) return;
  announcement = first ? "FIRST BLOOD" : critical ? "CRITICAL HIT" : "KNOCKOUT";
  expires = performance.now() + 1800;
}

// Event changes also redraw on Low, where the animated dressing is frozen.
export function updateBillboardMatch(running, suddenDeath) {
  if (!running) expires = 0;
  if (!billboardGroup?.visible || !bbSmallCtx || !bbTex) return;
  const now = performance.now();
  const text = now < expires ? announcement : running && suddenDeath ? "SUDDEN DEATH" : "CART CLASH";
  if (headline === text) return;
  headline = text;
  paintBillboardCanvas(bbSmallCtx, now);
  bbTex.needsUpdate = true;
}

function paintBillboardCanvas(ctx, nowMs, sync = null) {
  if (reducedMotion?.matches || settingsStore.getState().impactFlashesEnabled === false) nowMs = 0;
  const t = (Math.sin(nowMs * 0.003) + 1) / 2;
  const r = Math.round(255 * (1 - t));
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#04020c";
  ctx.fillRect(0, 0, 256, 64);

  // * Subtle dark LED matrix backing grid.
  ctx.fillStyle = "rgba(42, 24, 78, 0.25)";
  for (let gx = 4; gx < 256; gx += 8) {
    ctx.fillRect(gx, 0, 1, 64);
  }

  // * Corner broadcast framing ticks.
  ctx.fillStyle = "#ff2bd6";
  ctx.fillRect(4, 4, 12, 2);
  ctx.fillRect(4, 4, 2, 10);
  ctx.fillRect(240, 4, 12, 2);
  ctx.fillRect(250, 4, 2, 10);
  ctx.fillRect(4, 58, 12, 2);
  ctx.fillRect(4, 50, 2, 10);
  ctx.fillRect(240, 58, 12, 2);
  ctx.fillRect(250, 50, 2, 10);

  // * Left & right live equalizer columns flanking the wordmark.
  const kick = beatPulse(nowMs, 2);
  const answer = offbeatPulse(nowMs, 2);
  for (let b = 0; b < 3; b += 1) {
    const hL = sync ? 5 + Math.round(42 * sync.meters[b]) : 10 + Math.round((b === 1 ? answer : kick) * (34 - b * 4));
    const hR = sync ? 5 + Math.round(42 * sync.meters[3 + b]) : 10 + Math.round((b === 1 ? kick : answer) * (26 + b * 4));
    ctx.fillStyle = b === 1 ? "#ff2bd6" : "#22e6ff";
    ctx.fillRect(10 + b * 6, 56 - hL, 4, hL);
    ctx.fillRect(242 - b * 6, 56 - hR, 4, hR);
  }

  // * Big text cycling through font stacks (~every 0.7s) with size pulse.
  const font = BB_FONTS[Math.floor(nowMs / 700) % BB_FONTS.length];
  let size = Math.round(36 * (1 + Math.sin(nowMs * 0.004) * 0.07));
  ctx.font = `bold ${size}px ${font}`;
  const textWidth = ctx.measureText(headline).width;
  if (textWidth > 188) {
    size = Math.floor((size * 188) / textWidth);
    ctx.font = `bold ${size}px ${font}`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#ff2bd6";
  ctx.shadowBlur = 8 + Math.sin(nowMs * 0.005) * 4;
  ctx.fillStyle = `rgb(${r}, 255, 255)`;
  ctx.fillText(headline, 128, 34);
  ctx.shadowBlur = 0;
}

/**
 * Helper: aligns a box beam/cable between two local 3D endpoints.
 * @param {THREE.Vector3} a
 * @param {THREE.Vector3} b
 * @param {number} thickness
 * @param {THREE.Material} mat
 * @returns {THREE.Mesh}
 */
function makeStrut(a, b, thickness, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.01, dir.length());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, len, thickness), mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len));
  return mesh;
}

/**
 * Builds the center-hung 4-face arena jumbotron with sculpted steel belly, corner bumpers,
 * under-slung audio/strobe pods, overhead truss cradle + chain hoists, and blooming LED borders.
 * @param {THREE.Scene} scene
 */
export function initBillboard(scene) {
  const bbSmallCanvas = document.createElement("canvas");
  bbSmallCanvas.width = 256;
  bbSmallCanvas.height = 64;
  bbSmallCtx = bbSmallCanvas.getContext("2d");
  if (bbSmallCtx) paintBillboardCanvas(bbSmallCtx, 0);
  bbTex = new THREE.CanvasTexture(bbSmallCanvas);
  bbTex.magFilter = THREE.NearestFilter;
  bbTex.minFilter = THREE.NearestFilter;
  bbTex.colorSpace = THREE.SRGBColorSpace;
  bbTex.needsUpdate = true;

  const slCanvas = document.createElement("canvas");
  slCanvas.width = 128;
  slCanvas.height = 256;
  const slCtx = slCanvas.getContext("2d");
  if (slCtx) {
    for (let y = 0; y < 256; y += 2) {
      slCtx.fillStyle = "rgba(0,0,0,0.3)";
      slCtx.fillRect(0, y + 1, 128, 1);
    }
  }
  slTex = new THREE.CanvasTexture(slCanvas);
  slTex.wrapS = THREE.RepeatWrapping;
  slTex.wrapT = THREE.RepeatWrapping;
  slTex.needsUpdate = true;

  const steel = buildJumbotronSteelTextures();

  // * Plated steel housing — full PBR maps replace bare chrome 0x333344.
  const bbSteelMat = createPhysicalMaterial({
    map: steel.map,
    normalMap: steel.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: steel.roughnessMap,
    color: 0x626884,
    metalness: 0.72,
    roughness: 0.48,
  });
  const bbDarkTrimMat = createPhysicalMaterial({
    map: steel.map,
    roughnessMap: steel.roughnessMap,
    color: 0x34374a,
    metalness: 0.62,
    roughness: 0.62,
  });

  // * toneMapped: false so jumbotron cyan/magenta LED borders actually pop under bloom!
  const bbNeonCyanMat = new THREE.MeshBasicMaterial({
    color: 0x22e6ff,
    toneMapped: false,
  });
  const bbNeonMagentaMat = new THREE.MeshBasicMaterial({
    color: 0xff2bd6,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const bbNeonYellowMat = new THREE.MeshBasicMaterial({
    color: 0xffe53d,
    toneMapped: false,
  });

  billboardGroup = new THREE.Group();
  billboardGroup.name = "classicJumbotronGroup";

  // * Main core housing box.
  const bbCore = new THREE.Mesh(new THREE.BoxGeometry(12.4, 3.6, 12.4), bbSteelMat);
  billboardGroup.add(bbCore);

  // * Armored vertical corner truss bumpers framing all 4 screen seams.
  const cornerPostGeo = new THREE.BoxGeometry(0.56, 3.96, 0.56);
  const cornerCapGeo = new THREE.BoxGeometry(0.74, 0.24, 0.74);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(cornerPostGeo, bbDarkTrimMat);
      post.position.set(sx * 6.24, 0, sz * 6.24);
      billboardGroup.add(post);
      for (const cy of [-1.92, 1.92]) {
        const cap = new THREE.Mesh(cornerCapGeo, bbSteelMat);
        cap.position.set(sx * 6.24, cy, sz * 6.24);
        billboardGroup.add(cap);
      }
    }
  }

  // ===== SCULPTED UNDERSIDE BELLY (what the chase camera looks up at every frame!) =====
  {
    const bellyY = -1.82;
    // * Recessed outer belly steel girder perimeter.
    for (const sz of [-5.5, 5.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.28, 0.44), bbDarkTrimMat);
      beam.position.set(0, bellyY - 0.12, sz);
      billboardGroup.add(beam);
    }
    for (const sx of [-5.5, 5.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.28, 11.0), bbDarkTrimMat);
      beam.position.set(sx, bellyY - 0.12, 0);
      billboardGroup.add(beam);
    }

    // * Diagonal structural X-ribs converging on the central broadcast hub.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rib = makeStrut(
          new THREE.Vector3(sx * 5.4, bellyY - 0.14, sz * 5.4),
          new THREE.Vector3(sx * 2.2, bellyY - 0.24, sz * 2.2),
          0.26,
          bbSteelMat,
        );
        billboardGroup.add(rib);
      }
    }

    // * Central octagonal service hub + glowing concentric neon accent rings.
    const hubBase = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.1, 0.3, 8), bbDarkTrimMat);
    hubBase.position.y = bellyY - 0.15;
    billboardGroup.add(hubBase);

    const hubCore = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.36, 8), bbSteelMat);
    hubCore.position.y = bellyY - 0.24;
    billboardGroup.add(hubCore);

    const outerBellyRing = new THREE.Mesh(new THREE.TorusGeometry(2.92, 0.065, 8, 32), bbNeonMagentaMat);
    outerBellyRing.rotation.x = Math.PI / 2;
    outerBellyRing.position.y = bellyY - 0.26;
    billboardGroup.add(outerBellyRing);

    const innerBellyRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.05, 8, 24), bbNeonCyanMat);
    innerBellyRing.rotation.x = Math.PI / 2;
    innerBellyRing.position.y = bellyY - 0.4;
    billboardGroup.add(innerBellyRing);

    // * 4 under-slung line-array / strobe pods mounted at belly corners, aimed downward/outward.
    const podGeo = new THREE.BoxGeometry(1.7, 0.56, 0.92);
    const strobeGeo = new THREE.BoxGeometry(1.45, 0.09, 0.08);
    for (let i = 0; i < 4; i += 1) {
      const a = (i + 0.5) * Math.PI * 0.5;
      const px = Math.cos(a) * 5.2;
      const pz = Math.sin(a) * 5.2;
      const podGroup = new THREE.Group();
      podGroup.position.set(px, bellyY - 0.34, pz);
      podGroup.rotation.y = -a + Math.PI / 2;
      podGroup.rotation.x = 0.28;

      const pod = new THREE.Mesh(podGeo, bbDarkTrimMat);
      podGroup.add(pod);
      const strobe = new THREE.Mesh(strobeGeo, i % 2 === 0 ? bbNeonCyanMat : bbNeonYellowMat);
      strobe.position.set(0, -0.18, 0.48);
      podGroup.add(strobe);
      billboardGroup.add(podGroup);
    }
  }

  // ===== 4 BROADCAST SCREEN FACES =====
  const bbScreenGeo = new THREE.PlaneGeometry(12, 3);
  const bbScreenMat = new THREE.MeshBasicMaterial({ map: bbTex, toneMapped: false });
  const bbScanMat = new THREE.MeshBasicMaterial({
    map: slTex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const bbFrameParts = [
    { w: 12.3, h: 0.16, d: 0.16, x: 0, y: 1.58 },
    { w: 12.3, h: 0.16, d: 0.16, x: 0, y: -1.58 },
    { w: 0.16, h: 3.32, d: 0.16, x: -6.08, y: 0 },
    { w: 0.16, h: 3.32, d: 0.16, x: 6.08, y: 0 },
  ];
  const bbFrameGeos = bbFrameParts.map(({ w, h, d }) => ({
    cyan: new THREE.BoxGeometry(w, h, d),
    halo: new THREE.BoxGeometry(w + 0.12, h + 0.12, d + 0.12),
  }));

  for (let face = 0; face < 4; face += 1) {
    const faceAngle = face * Math.PI * 0.5;
    const faceGroup = new THREE.Group();
    const bbScreen = new THREE.Mesh(bbScreenGeo, bbScreenMat);
    // * Live canvas texture — do not merge into static batches.
    bbScreen.userData.noMerge = true;
    faceGroup.add(bbScreen);
    const bbScanlines = new THREE.Mesh(bbScreenGeo, bbScanMat);
    bbScanlines.position.z = 0.01;
    bbScanlines.userData.noMerge = true;
    faceGroup.add(bbScanlines);
    for (let p = 0; p < bbFrameParts.length; p += 1) {
      const { x, y } = bbFrameParts[p];
      const cyanBar = new THREE.Mesh(bbFrameGeos[p].cyan, bbNeonCyanMat);
      cyanBar.position.set(x, y, 0.06);
      faceGroup.add(cyanBar);
      const haloBar = new THREE.Mesh(bbFrameGeos[p].halo, bbNeonMagentaMat);
      haloBar.position.set(x, y, 0.02);
      faceGroup.add(haloBar);
    }
    faceGroup.rotation.y = faceAngle;
    faceGroup.position.set(Math.sin(faceAngle) * 6.25, 0, Math.cos(faceAngle) * 6.25);
    billboardGroup.add(faceGroup);
  }

  // ===== OVERHEAD RIGGING CRADLE, CHAIN HOISTS & SUSPENSION CABLES =====
  {
    const cradleY = 2.35;
    const cradleHalf = 5.1;
    // * Square overhead rigging truss frame atop the core.
    for (const sz of [-cradleHalf, cradleHalf]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(cradleHalf * 2 + 0.3, 0.24, 0.24), bbSteelMat);
      bar.position.set(0, cradleY, sz);
      billboardGroup.add(bar);
    }
    for (const sx of [-cradleHalf, cradleHalf]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, cradleHalf * 2), bbSteelMat);
      bar.position.set(sx, cradleY, 0);
      billboardGroup.add(bar);
    }

    // * 4 chain-motor hoist bodies + vertical rigging chains + diagonal guy cables to central spine.
    const motorGeo = new THREE.BoxGeometry(0.68, 0.56, 0.68);
    const chainGeo = new THREE.CylinderGeometry(0.055, 0.055, 13.5, 6);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const hx = sx * cradleHalf;
        const hz = sz * cradleHalf;
        const motor = new THREE.Mesh(motorGeo, bbDarkTrimMat);
        motor.position.set(hx, cradleY + 0.35, hz);
        billboardGroup.add(motor);

        const postDown = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.6, 0.22), bbSteelMat);
        postDown.position.set(hx, 2.05, hz);
        billboardGroup.add(postDown);

        const chain = new THREE.Mesh(chainGeo, bbSteelMat);
        chain.position.set(hx, cradleY + 7.2, hz);
        billboardGroup.add(chain);

        const guy = makeStrut(
          new THREE.Vector3(hx, cradleY + 0.4, hz),
          new THREE.Vector3(0, 7.2, 0),
          0.07,
          bbSteelMat,
        );
        billboardGroup.add(guy);
      }
    }

    // * Central flanged rigging spine rising into the upper void.
    const bbSpine = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 14.2, 10), bbSteelMat);
    bbSpine.position.y = 8.9;
    billboardGroup.add(bbSpine);
    for (const fy of [3.4, 7.2, 11.0]) {
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.22, 10), bbDarkTrimMat);
      flange.position.y = fy;
      billboardGroup.add(flange);
    }
  }

  const bbLightL = new THREE.PointLight(0x22e6ff, 2.36, 8);
  bbLightL.position.set(-7, -1, 0);
  bbLightL.userData.fixedRaveRadius = Math.abs(bbLightL.position.x);
  billboardGroup.add(bbLightL);
  const bbLightR = new THREE.PointLight(0xff2bd6, 2.36, 8);
  bbLightR.position.set(7, -1, 0);
  bbLightR.userData.fixedRaveRadius = Math.abs(bbLightR.position.x);
  billboardGroup.add(bbLightR);
  billboardLightEntries = [
    { light: bbLightL },
    { light: bbLightR },
  ];

  billboardGroup.position.set(0, 15, 0);
  mergeStaticMeshesByMaterial(billboardGroup, { deep: true });
  scene.add(billboardGroup);
  registerMirrorExclude(billboardGroup);
}

/**
 * Animates billboard text glow, live stereo EQ bars, and scanline UV scroll.
 * @param {number} nowMs Current time (ms).
 */
export function updateBillboard(nowMs, sync = null) {
  if (!bbSmallCtx || !bbTex || !slTex || (billboardGroup && !billboardGroup.visible)) return;

  if (nowMs - bbLastRedraw > (sync ? 1000 / 24 : 100)) {
    bbLastRedraw = nowMs;
    paintBillboardCanvas(bbSmallCtx, nowMs, sync);
    bbTex.needsUpdate = true;
  }
  slTex.offset.y = (nowMs * 0.0005) % 1;
}

export { billboardGroup, billboardLightEntries };
