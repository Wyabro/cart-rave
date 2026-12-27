// arena.js — dancefloor record, pit wall, and spawn booth geometry + physics

import { arenaShadows } from "./arenaShadows.js";
import { buildPlatterBack } from "./ravePlatter.js";
import { buildBoothPanels } from "./raveBooths.js";
import { buildServiceBays } from "./raveBays.js";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { setShatterEnvironment } from "../cartShatter.js";
import { createPhysicalMaterial, getMaterialEnvMapIntensity, getWebGpuTsl, getWebGpuUltraFx } from "../scene.js";
import { isLowQualityMode } from "../utils.js";
import { sampleArenaReactive } from "./arenaReactiveLights.js";
import { vinylWaveRadius } from "../effects/beatClock.js";
import { settingsStore } from "../stores/settingsStore.js";
import { mergeStaticMeshesByMaterial } from "../utils/mergeStaticMeshes.js";
import { createRecordCartReflections } from "./recordCartReflections.js";
import { installCheapMirrorPass, registerMirrorExclude, unregisterMirrorExclude, getMirrorExcludeRoots } from "../utils/cheapMirror.js";
import { getDebugParams, applySceneAblation } from "../utils/debugParams.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { shaderTrial } from "../graphics/shaderTrial.js";
import { staticTextureContext } from "../graphics/staticTextureContext.js";
import { yieldForPaint } from "../ui/loadingScreen.js";
import { CART_COLORS } from "../../shared/palette.js";

/** DEV + `?perf=1` — same gate as `commitLevelLoad` / `loadLevel`. */
function isArenaPerfOn() {
  return import.meta.env.DEV && typeof location !== "undefined"
    && /(?:^|[?&])perf=1(?:&|$)/.test(location.search || "");
}

// * Play-time Reflector RT. Was 1024² (Pass 2 isolation: Reflector ≈ 60% of Classic High
// * GPU). 512² is a 4× bandwidth cut; cart/booth silhouettes still read on the vinyl at
// * fight distance. High tier still owns the only Reflector-on path (medium/low use solid floor).
const REFLECTOR_TEXTURE_SIZE_FULL = 512;
const REFLECTOR_TEXTURE_SIZE_BOOT = 256;

// * RAVE-SILHOUETTE-1: the visual slab's section. It used to be 0.28 m with its top 0.30 m BELOW
// * the play plane — the plane the mirror, label, grooves and neon rim are all authored on — so
// * the arena's outer silhouette had open air inside it. From the fall / spectator cameras, which
// * sit below the play plane, the FrontSide-only Reflector is invisible and all that showed was
// * the slab's underside with a 30 cm gap above it. 0.58 puts the top face on the plane
// * (0.29 local) while the underside stays at the old −0.60 world.
const VISUAL_RECORD_THICKNESS = 0.58;

/**
 * Deterministic PRNG (mulberry32) so procedural booth/pit textures and fog puff
 * layouts are bit-identical across loads and visual captures.
 * @param {number} seed
 * @returns {() => number}
 */
function makeArenaRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


/**
 * Procedural pit-shaft panel textures (albedo / normal / roughness).
 * Tiles around the cylinder so the throat reads as plated metal, not a smooth tube.
 * @returns {{
 *   map: THREE.CanvasTexture,
 *   normalMap: THREE.CanvasTexture,
 *   roughnessMap: THREE.CanvasTexture,
 * }}
 */
/**
 * Bakes a vertical value gradient into a geometry's vertex colours.
 *
 * The pit's ribs, ring beams and pipe runs carried normal and roughness maps but no colour of
 * their own, so forty metres of structure read as one flat purple against a wall that DOES have
 * an authored depth gradient — the one surface they are supposed to sit in front of.
 *
 * @param {THREE.BufferGeometry} geometry Mutated in place; no reallocation of positions.
 * @param {number} topHex Colour at the top of the geometry's own bounds.
 * @param {number} bottomHex Colour at the bottom.
 * @returns {THREE.BufferGeometry} The same geometry, for chaining.
 */
export function bakeVerticalValueGradient(geometry, topHex, bottomHex) {
  geometry.computeBoundingBox();
  const box = /** @type {THREE.Box3} */ (geometry.boundingBox);
  const span = Math.max(1e-6, box.max.y - box.min.y);
  const top = new THREE.Color(topHex);
  const bottom = new THREE.Color(bottomHex);
  const pos = geometry.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - box.min.y) / span, 0, 1);
    c.copy(bottom).lerp(top, t);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Clones a texture and gives it its own repeat, so one authored canvas can serve parts of very
 * different sizes without every consumer inheriting the biggest surface's tiling.
 *
 * @param {THREE.Texture} tex
 * @param {number} repeatX
 * @param {number} repeatY
 * @returns {THREE.Texture}
 */
export function cloneTextureWithRepeat(tex, repeatX, repeatY) {
  const clone = tex.clone();
  clone.wrapS = clone.wrapT = THREE.RepeatWrapping;
  clone.repeat.set(repeatX, repeatY);
  clone.needsUpdate = true;
  return clone;
}

function buildPitSurfaceTextures() {
  const size = 512;
  const panelsU = 6; // * around-cylinder repeats come from texture.repeat
  const panelsV = 8;

  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = staticTextureContext(albedoCanvas);

  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = size;
  normalCanvas.height = size;
  // Prefer CPU backing for these bevels and the two booth gradients below.
  // They are baked once. A cold GPU raster flush here stalls menu frames.
  const nCtx = normalCanvas.getContext("2d", { willReadFrequently: true });

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = staticTextureContext(roughCanvas);

  // * Base: flat normal (128,128,255), mid roughness, dark plate albedo.
  aCtx.fillStyle = "#1a1228";
  aCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = "#8080ff";
  nCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#6a6a6a";
  rCtx.fillRect(0, 0, size, size);

  const cellW = size / panelsU;
  const cellH = size / panelsV;

  for (let v = 0; v < panelsV; v += 1) {
    for (let u = 0; u < panelsU; u += 1) {
      const x0 = u * cellW;
      const y0 = v * cellH;
      // * Slight per-panel brightness variance (stained / patched plating).
      const shade = 18 + ((u * 17 + v * 31) % 14);
      const g = 10 + ((u * 7 + v * 11) % 8);
      const b = 28 + ((u * 13 + v * 5) % 18);
      aCtx.fillStyle = `rgb(${shade},${g},${b})`;
      aCtx.fillRect(x0 + 3, y0 + 3, cellW - 6, cellH - 6);

      // * Inner inset plate (reads as recessed panel when combined with normals).
      aCtx.fillStyle = `rgb(${shade + 8},${g + 4},${b + 10})`;
      aCtx.fillRect(x0 + 10, y0 + 10, cellW - 20, cellH - 20);

      // * Rivet dots along panel edges.
      aCtx.fillStyle = "rgba(90,70,120,0.85)";
      const rivetStep = Math.max(14, cellW / 5);
      for (let rx = x0 + 12; rx < x0 + cellW - 12; rx += rivetStep) {
        aCtx.beginPath();
        aCtx.arc(rx, y0 + 8, 1.6, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.beginPath();
        aCtx.arc(rx, y0 + cellH - 8, 1.6, 0, Math.PI * 2);
        aCtx.fill();
      }

      // * Normal map: bevelled panel (lighter = up/out). Flat 8080ff + edge cues.
      // * Left edge: pull left (-X) → more red channel low; right: high red.
      const gradL = nCtx.createLinearGradient(x0, y0, x0 + 12, y0);
      gradL.addColorStop(0, "#4040ff");
      gradL.addColorStop(1, "#8080ff");
      nCtx.fillStyle = gradL;
      nCtx.fillRect(x0, y0, 12, cellH);
      const gradR = nCtx.createLinearGradient(x0 + cellW - 12, y0, x0 + cellW, y0);
      gradR.addColorStop(0, "#8080ff");
      gradR.addColorStop(1, "#c0c0ff");
      nCtx.fillStyle = gradR;
      nCtx.fillRect(x0 + cellW - 12, y0, 12, cellH);
      const gradT = nCtx.createLinearGradient(x0, y0, x0, y0 + 12);
      gradT.addColorStop(0, "#80c0ff");
      gradT.addColorStop(1, "#8080ff");
      nCtx.fillStyle = gradT;
      nCtx.fillRect(x0, y0, cellW, 12);
      const gradB = nCtx.createLinearGradient(x0, y0 + cellH - 12, x0, y0 + cellH);
      gradB.addColorStop(0, "#8080ff");
      gradB.addColorStop(1, "#8040ff");
      nCtx.fillStyle = gradB;
      nCtx.fillRect(x0, y0 + cellH - 12, cellW, 12);

      // * Roughness: seams gritty, plate faces smoother (darker = smoother in three).
      rCtx.fillStyle = "#9a9a9a";
      rCtx.fillRect(x0, y0, cellW, 4);
      rCtx.fillRect(x0, y0 + cellH - 4, cellW, 4);
      rCtx.fillRect(x0, y0, 4, cellH);
      rCtx.fillRect(x0 + cellW - 4, y0, 4, cellH);
      rCtx.fillStyle = "#4a4a4a";
      rCtx.fillRect(x0 + 10, y0 + 10, cellW - 20, cellH - 20);

      // * Occasional grime streak.
      if ((u + v * 3) % 5 === 0) {
        aCtx.fillStyle = "rgba(0,0,0,0.22)";
        aCtx.fillRect(x0 + cellW * 0.35, y0 + 8, cellW * 0.12, cellH - 16);
        rCtx.fillStyle = "#b0b0b0";
        rCtx.fillRect(x0 + cellW * 0.35, y0 + 8, cellW * 0.12, cellH - 16);
      }
    }
  }

  // * Cross weld / seam lines over the whole tile for extra scale.
  aCtx.strokeStyle = "rgba(120,90,160,0.35)";
  aCtx.lineWidth = 2;
  for (let u = 0; u <= panelsU; u += 1) {
    aCtx.beginPath();
    aCtx.moveTo(u * cellW, 0);
    aCtx.lineTo(u * cellW, size);
    aCtx.stroke();
  }
  for (let v = 0; v <= panelsV; v += 1) {
    aCtx.beginPath();
    aCtx.moveTo(0, v * cellH);
    aCtx.lineTo(size, v * cellH);
    aCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  // * Repeat must keep the TILE square, not the panel: the canvas is 512x512, so equal
  // * world width/height per tile is what gives undistorted texels. The old (16, 200)
  // * mapped a square canvas onto a 17.4m x 3.0m tile — 5.8x anisotropy, which rendered
  // * every round rivet as a ~5.8:1 oval.
  // *   circumference = 2*PI * pitInnerRadius(44.30m) = 278.4m; shaft depth = 69.6m.
  // *   U=32 -> tile 8.700m wide;  V=8 -> tile 8.700m tall  (square).
  // * Both integers, so the wrap seam stays clean. At this scale the authored cell
  // * (85.3x64px, 12px bevels, 1.6px rivets) lands at a 1.45m plate with 5.4cm rivets
  // * and a 20cm seam — believable shaft plating. Texel density doubles to 59 px/m,
  // * which matters because only the top ~30m of the shaft is ever visible.
  // * Changing pitInnerRadius or pitWallDepth invalidates these numbers — V is
  // * pitWallDepth / 8.700, and PIT-DEPTH-1 picked 69.6m precisely to keep it whole.
  map.repeat.set(32, 8);
  normalMap.repeat.set(32, 8);
  roughnessMap.repeat.set(32, 8);

  return { map, normalMap, roughnessMap };
}

/**
 * Pressed-vinyl surface maps for the dancefloor ring (albedo / normal / roughness).
 * Designed to sit over the Reflector as a translucent detail layer so the floor stays
 * mirror-bright while reading as real black vinyl (grooves, dust, hairline scratches).
 *
 * @returns {{
 *   map: THREE.CanvasTexture,
 *   normalMap: THREE.CanvasTexture,
 *   roughnessMap: THREE.CanvasTexture,
 * }}
 */
function buildVinylSurfaceTextures(detailed = false) {
  const size = isLowQualityMode() ? 512 : 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const nCanvas = document.createElement("canvas");
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext("2d");

  const rCanvas = document.createElement("canvas");
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext("2d");

  const c = size / 2;
  // * Near-black violet body — club vinyl, not pure void.
  ctx.fillStyle = "#0c0818";
  ctx.fillRect(0, 0, size, size);
  nCtx.fillStyle = "#8080ff";
  nCtx.fillRect(0, 0, size, size);
  // * Mid-dark roughness: clearcoat + Reflector carry the mirror; grooves stay matte-er.
  rCtx.fillStyle = "#5a5a5a";
  rCtx.fillRect(0, 0, size, size);

  // * Dense concentric groove rings (radial in UV: radius from center).
  const grooveCount = isLowQualityMode() ? 90 : 160;
  for (let i = 0; i < grooveCount; i += 1) {
    const t = (i + 0.5) / grooveCount;
    const rad = size * (0.08 + t * 0.42);
    // * Alternating micro-brightness = pressed land / groove valley.
    const bright = i % 2 === 0;
    const a = bright ? 0.07 + (i % 7) * 0.004 : 0.03;
    ctx.strokeStyle = bright
      ? `rgba(62, 42, 88, ${a})`
      : `rgba(4, 2, 10, ${0.12 + (i % 5) * 0.01})`;
    ctx.lineWidth = bright ? 1.1 : 0.85;
    ctx.beginPath();
    ctx.arc(c, c, rad, 0, Math.PI * 2);
    ctx.stroke();

    // * Normal: slight radial ridge — red/green bias on ring edges (world-up is blue).
    if (i % 2 === 0) {
      nCtx.strokeStyle = "rgba(140, 120, 255, 0.55)";
      nCtx.lineWidth = 1.2;
      nCtx.beginPath();
      nCtx.arc(c, c, rad, 0, Math.PI * 2);
      nCtx.stroke();
      nCtx.strokeStyle = "rgba(100, 140, 255, 0.4)";
      nCtx.lineWidth = 1.0;
      nCtx.beginPath();
      nCtx.arc(c, c, rad + 0.8, 0, Math.PI * 2);
      nCtx.stroke();
    }

    // * Groove valleys rougher (brighter in roughness map), lands smoother.
    rCtx.strokeStyle = bright ? "#3a3a3a" : "#787878";
    rCtx.lineWidth = bright ? 1.0 : 1.4;
    rCtx.beginPath();
    rCtx.arc(c, c, rad, 0, Math.PI * 2);
    rCtx.stroke();
  }

  if (detailed) {
    // Pressed lead-out bands and worn arcs follow the record's existing UVs.
    for (const layer of [ctx, rCtx]) {
      layer.strokeStyle = layer === ctx ? "rgba(117,96,150,0.16)" : "#303030";
      layer.lineWidth = 3;
      layer.beginPath();
      for (let i = 0; i < 7; i++) {
        const radius = size * (0.136 + i * 0.052);
        layer.moveTo(c + radius, c);
        layer.arc(c,c,radius,0,Math.PI * 2);
      }
      layer.stroke();
      layer.strokeStyle = layer === ctx ? "rgba(185,165,195,0.13)" : "#aaa";
      layer.lineWidth = 1.4;
      layer.beginPath();
      for (let i = 0; i < 7; i++) {
        const radius = size * (0.136 + i * 0.052) + 4;
        const a = i * 2.4;
        layer.moveTo(c + Math.cos(a)*radius, c + Math.sin(a)*radius);
        layer.arc(c,c,radius,a,a+0.65);
      }
      layer.stroke();
    }
  }

  // * Hairline radial scratches (play wear).
  const scratchCount = isLowQualityMode() ? 18 : 36;
  for (let i = 0; i < scratchCount; i += 1) {
    const a0 = (i / scratchCount) * Math.PI * 2 + (i % 3) * 0.07;
    const r0 = size * (0.12 + (i % 5) * 0.06);
    const r1 = r0 + size * (0.08 + (i % 4) * 0.04);
    ctx.strokeStyle = `rgba(180, 160, 220, ${0.04 + (i % 3) * 0.015})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a0) * r0, c + Math.sin(a0) * r0);
    ctx.lineTo(c + Math.cos(a0) * r1, c + Math.sin(a0) * r1);
    ctx.stroke();
    rCtx.strokeStyle = "#9a9a9a";
    rCtx.lineWidth = 1;
    rCtx.beginPath();
    rCtx.moveTo(c + Math.cos(a0) * r0, c + Math.sin(a0) * r0);
    rCtx.lineTo(c + Math.cos(a0) * r1, c + Math.sin(a0) * r1);
    rCtx.stroke();
  }

  // * Soft dust / fingerprint blotches (low contrast).
  for (let i = 0; i < 28; i += 1) {
    const ang = Math.random() * Math.PI * 2;
    const rad = size * (0.15 + Math.random() * 0.32);
    const x = c + Math.cos(ang) * rad;
    const y = c + Math.sin(ang) * rad;
    const r = 6 + Math.random() * 22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(40, 28, 55, 0.12)");
    g.addColorStop(1, "rgba(40, 28, 55, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // * Specular highlight band hint (static sheen catch — Reflector does the live mirror).
  const sheen = ctx.createRadialGradient(c * 0.72, c * 0.62, size * 0.02, c * 0.78, c * 0.68, size * 0.28);
  sheen.addColorStop(0, "rgba(140, 110, 200, 0.1)");
  sheen.addColorStop(0.45, "rgba(80, 50, 120, 0.04)");
  sheen.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  // * Inner + outer run-in grooves (label edge / rim land).
  for (const radFrac of [0.09, 0.095, 0.48, 0.485]) {
    ctx.strokeStyle = "rgba(90, 60, 130, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, size * radFrac, 0, Math.PI * 2);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.anisotropy = 4;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { map, normalMap, roughnessMap };
}

/**
 * Booth-side metal plate PBR stack: albedo + normal + roughness + seam emissive mask.
 * Shared across booth platforms, truss, and DJ hardware so spawn stages read as bolted
 * club steel with glowing edge seams instead of flat emissive plastic.
 *
 * @returns {{
 *   map: THREE.CanvasTexture,
 *   normalMap: THREE.CanvasTexture,
 *   roughnessMap: THREE.CanvasTexture,
 *   emissiveMap: THREE.CanvasTexture,
 * }}
 */
function buildBoothMetalTextures() {
  const size = isLowQualityMode() ? 256 : 512;
  const rng = makeArenaRng(0x4b007419);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = staticTextureContext(canvas);

  const nCanvas = document.createElement("canvas");
  nCanvas.width = nCanvas.height = size;
  const nCtx = staticTextureContext(nCanvas);

  const rCanvas = document.createElement("canvas");
  rCanvas.width = rCanvas.height = size;
  const rCtx = staticTextureContext(rCanvas);

  const eCanvas = document.createElement("canvas");
  eCanvas.width = eCanvas.height = size;
  const eCtx = staticTextureContext(eCanvas);

  if (ctx && nCtx && rCtx && eCtx) {
    ctx.fillStyle = "#242432";
    ctx.fillRect(0, 0, size, size);
    nCtx.fillStyle = "#8080ff";
    nCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#6e6e6e";
    rCtx.fillRect(0, 0, size, size);
    eCtx.fillStyle = "#000000";
    eCtx.fillRect(0, 0, size, size);

    const cells = 4;
    const cell = size / cells;
    const bevel = Math.max(4, Math.round(size * 0.016));
    const inset = Math.max(6, Math.round(size * 0.022));

    for (let gy = 0; gy < cells; gy += 1) {
      for (let gx = 0; gx < cells; gx += 1) {
        const x0 = gx * cell;
        const y0 = gy * cell;
        const shade = 34 + ((gx * 13 + gy * 19) % 18);
        ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 10})`;
        ctx.fillRect(x0 + 2, y0 + 2, cell - 4, cell - 4);

        // * Raised inset tread plate.
        ctx.fillStyle = `rgb(${shade + 10},${shade + 11},${shade + 20})`;
        ctx.fillRect(x0 + inset, y0 + inset, cell - inset * 2, cell - inset * 2);

        // * Subtle diamond-plate micro ribs across panel interior.
        const step = Math.max(12, Math.round(cell / 5));
        ctx.strokeStyle = "rgba(180,190,220,0.09)";
        ctx.lineWidth = Math.max(1, size / 256);
        nCtx.strokeStyle = "rgba(176,176,255,0.45)";
        nCtx.lineWidth = Math.max(1.2, size / 256);
        for (let py = y0 + inset + 6; py < y0 + cell - inset - 4; py += step) {
          for (let px = x0 + inset + 6; px < x0 + cell - inset - 4; px += step) {
            const diag = ((Math.round(px / step) + Math.round(py / step)) % 2 === 0) ? 1 : -1;
            const len = step * 0.28;
            ctx.beginPath();
            ctx.moveTo(px - len, py - len * diag);
            ctx.lineTo(px + len, py + len * diag);
            ctx.stroke();
            nCtx.beginPath();
            nCtx.moveTo(px - len, py - len * diag);
            nCtx.lineTo(px + len, py + len * diag);
            nCtx.stroke();
          }
        }

        // * Normal bevels along panel borders.
        const gL = nCtx.createLinearGradient(x0, y0, x0 + bevel, y0);
        gL.addColorStop(0, "#4646ff");
        gL.addColorStop(1, "#8080ff");
        nCtx.fillStyle = gL;
        nCtx.fillRect(x0, y0, bevel, cell);
        const gR = nCtx.createLinearGradient(x0 + cell - bevel, y0, x0 + cell, y0);
        gR.addColorStop(0, "#8080ff");
        gR.addColorStop(1, "#babaff");
        nCtx.fillStyle = gR;
        nCtx.fillRect(x0 + cell - bevel, y0, bevel, cell);
        const gT = nCtx.createLinearGradient(x0, y0, x0, y0 + bevel);
        gT.addColorStop(0, "#80baff");
        gT.addColorStop(1, "#8080ff");
        nCtx.fillStyle = gT;
        nCtx.fillRect(x0, y0, cell, bevel);
        const gB = nCtx.createLinearGradient(x0, y0 + cell - bevel, x0, y0 + cell);
        gB.addColorStop(0, "#8080ff");
        gB.addColorStop(1, "#8046ff");
        nCtx.fillStyle = gB;
        nCtx.fillRect(x0, y0 + cell - bevel, cell, bevel);

        // * Roughness: smoother plate center, grittier recessed seams.
        rCtx.fillStyle = "#a2a2a2";
        rCtx.fillRect(x0, y0, cell, 4);
        rCtx.fillRect(x0, y0 + cell - 4, cell, 4);
        rCtx.fillRect(x0, y0, 4, cell);
        rCtx.fillRect(x0 + cell - 4, y0, 4, cell);
        rCtx.fillStyle = "#484848";
        rCtx.fillRect(x0 + inset, y0 + inset, cell - inset * 2, cell - inset * 2);

        // * Corner bolts (albedo + raised normal bump).
        const boltOff = Math.max(8, Math.round(cell * 0.1));
        const boltR = size * 0.011;
        for (const [bx, by] of [
          [x0 + boltOff, y0 + boltOff],
          [x0 + cell - boltOff, y0 + boltOff],
          [x0 + boltOff, y0 + cell - boltOff],
          [x0 + cell - boltOff, y0 + cell - boltOff],
        ]) {
          ctx.fillStyle = "rgba(0,0,0,0.52)";
          ctx.beginPath();
          ctx.arc(bx, by, boltR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(175,180,205,0.45)";
          ctx.beginPath();
          ctx.arc(bx - 1, by - 1, boltR * 0.55, 0, Math.PI * 2);
          ctx.fill();

          nCtx.fillStyle = "#98a8ff";
          nCtx.beginPath();
          nCtx.arc(bx, by, boltR * 0.9, 0, Math.PI * 2);
          nCtx.fill();
        }
      }
    }

    // * Panel seams + recessed glowing LED channels in emissiveMask (keeps deck hue without washing steel).
    ctx.strokeStyle = "rgba(0,0,0,0.58)";
    ctx.lineWidth = 2;
    eCtx.strokeStyle = "rgba(255,255,255,0.82)";
    eCtx.lineWidth = Math.max(2, size / 160);
    for (let i = 0; i <= cells; i += 1) {
      const pos = i * cell;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();

      eCtx.beginPath();
      eCtx.moveTo(pos, 0);
      eCtx.lineTo(pos, size);
      eCtx.stroke();
      eCtx.beginPath();
      eCtx.moveTo(0, pos);
      eCtx.lineTo(size, pos);
      eCtx.stroke();
    }
    // * Subtle ambient floor-panel bounce in emissiveMask so booth color reads clearly at distance.
    eCtx.fillStyle = "rgba(255,255,255,0.12)";
    eCtx.fillRect(0, 0, size, size);

    // * Deterministic launch scuffs & cart wear.
    for (let i = 0; i < 44; i += 1) {
      ctx.strokeStyle = `rgba(205,210,230,${(0.05 + rng() * 0.08).toFixed(3)})`;
      ctx.lineWidth = 1 + rng() * 1.2;
      const x = rng() * size;
      const y = rng() * size;
      const dx = (rng() - 0.5) * 44;
      const dy = (rng() - 0.5) * 20;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
      rCtx.strokeStyle = "#b8b8b8";
      rCtx.lineWidth = 1.4;
      rCtx.beginPath();
      rCtx.moveTo(x, y);
      rCtx.lineTo(x + dx, y + dy);
      rCtx.stroke();
    }

    // * Deterministic vertical grime streaks.
    for (let i = 0; i < 12; i += 1) {
      const x = rng() * size;
      const w = 2 + rng() * 4;
      ctx.fillStyle = `rgba(0,0,0,${(0.09 + rng() * 0.1).toFixed(3)})`;
      ctx.fillRect(x, 0, w, size);
      rCtx.fillStyle = "#c0c0c0";
      rCtx.fillRect(x, 0, w, size);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.repeat.set(2, 2);
  map.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 4;
  normalMap.repeat.set(2, 2);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = 4;
  emissiveMap.repeat.set(2, 2);
  emissiveMap.needsUpdate = true;

  return { map, normalMap, roughnessMap, emissiveMap };
}

/**
 * Speaker grille / perforated mesh fabric — dark diamond weave with anisotropy 4.
 * @returns {THREE.CanvasTexture}
 */
function buildBoothGrilleTexture(detailed = false) {
  // Tile a smaller patch at the same hole spacing and speck density.
  const size = detailed ? 128 : 256;
  const rng = makeArenaRng(0x9a11e702);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = staticTextureContext(canvas);
  if (ctx) {
    ctx.fillStyle = detailed ? "#282836" : "#10101a";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = detailed ? "#090910" : "#1c1c2c";
    const step = detailed ? 8 : 6;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size + (detailed ? 1 : 0); x += step) {
        const off = ((y / step) % 2) * (step / 2);
        // Bake a narrow lip below each punched hole into the existing grille.
        if (detailed) {
          ctx.fillStyle = "#515264";
          ctx.beginPath();
          ctx.arc(x + off, y + step * 0.5 + 0.7, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#090910";
        }
        ctx.beginPath();
        ctx.arc(x + off, y + step * 0.5, detailed ? 2.4 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < (detailed ? 80 : 320); i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${(rng() * 0.055).toFixed(3)})`;
      ctx.fillRect(rng() * size, rng() * size, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.repeat.set(detailed ? 4 : 3, detailed ? 8 : 5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pebbled dark touring-case tolex / matte road-ply enclosure texture for speaker cabinets.
 * Replaces speaker cloth wrapping all 6 sides of the cabinets.
 * @returns {{ map: THREE.CanvasTexture, roughnessMap: THREE.CanvasTexture }}
 */
function buildSpeakerTolexTextures() {
  const size = 256;
  const rng = makeArenaRng(0x63f0c411);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = staticTextureContext(canvas);
  const rCanvas = document.createElement("canvas");
  rCanvas.width = rCanvas.height = size;
  const rCtx = staticTextureContext(rCanvas);
  if (ctx && rCtx) {
    ctx.fillStyle = "#171722";
    ctx.fillRect(0, 0, size, size);
    rCtx.fillStyle = "#989898";
    rCtx.fillRect(0, 0, size, size);
    // * Pebbled grain.
    for (let i = 0; i < 1200; i += 1) {
      const x = rng() * size;
      const y = rng() * size;
      const v = 18 + Math.floor(rng() * 20);
      ctx.fillStyle = `rgb(${v},${v},${v + 8})`;
      ctx.fillRect(x, y, 2, 2);
      const rv = 125 + Math.floor(rng() * 65);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }
    // * Edge rub & seam border.
    ctx.strokeStyle = "rgba(110,115,140,0.22)";
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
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
 * Backlit DJ mixer console face (channel strips, fader tracks, VU LED ladders, hot-cue pads)
 * + paired emissiveMask so only LEDs & pads glow on the spawn-booth console.
 * @returns {{ map: THREE.CanvasTexture, emissiveMap: THREE.CanvasTexture }}
 */
function buildMixerConsoleTextures() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = staticTextureContext(canvas);

  const eCanvas = document.createElement("canvas");
  eCanvas.width = w;
  eCanvas.height = h;
  const eCtx = staticTextureContext(eCanvas);

  if (ctx && eCtx) {
    ctx.fillStyle = "#181826";
    ctx.fillRect(0, 0, w, h);
    eCtx.fillStyle = "#000000";
    eCtx.fillRect(0, 0, w, h);

    // * Outer faceplate bevel.
    ctx.strokeStyle = "#3a3d56";
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // * 4 central mixer channel strips (x: 156..356).
    const stripXs = [174, 224, 288, 338];
    for (let s = 0; s < stripXs.length; s += 1) {
      const sx = stripXs[s];
      ctx.strokeStyle = "rgba(140,150,185,0.22)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx - 20, 20, 40, 174);

      // * 3 EQ dial rings at top.
      for (let q = 0; q < 3; q += 1) {
        const qy = 40 + q * 28;
        ctx.strokeStyle = "#5c6282";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, qy, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      // * Vertical fader slot + scale ticks.
      ctx.fillStyle = "#080810";
      ctx.fillRect(sx - 3, 120, 6, 66);
      ctx.fillStyle = "#8a92b8";
      for (let tk = 0; tk < 7; tk += 1) {
        ctx.fillRect(sx - 12, 122 + tk * 10, 6, 1.5);
        ctx.fillRect(sx + 6, 122 + tk * 10, 6, 1.5);
      }
      // * Glowing CUE button under fader.
      ctx.fillStyle = "#ff2bd6";
      ctx.fillRect(sx - 7, 198, 14, 9);
      eCtx.fillStyle = "#ff2bd6";
      eCtx.fillRect(sx - 7, 198, 14, 9);
    }

    // * Twin vertical LED VU meter ladders down the center.
    for (const vx of [249, 263]) {
      for (let seg = 0; seg < 12; seg += 1) {
        const sy = 178 - seg * 12;
        const segCol = seg >= 10 ? "#ff2bd6" : (seg >= 7 ? "#ffe53d" : "#2bff6e");
        ctx.fillStyle = segCol;
        ctx.fillRect(vx - 4, sy, 8, 7);
        eCtx.fillStyle = segCol;
        eCtx.fillRect(vx - 4, sy, 8, 7);
      }
    }

    // * Crossfader bay at bottom center.
    ctx.fillStyle = "#0a0a14";
    ctx.fillRect(204, 222, 104, 14);
    ctx.strokeStyle = "#62688a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(204, 222, 104, 14);
    ctx.fillStyle = "#d4d8ec";
    ctx.fillRect(250, 219, 12, 20);

    // * Left & right hot-cue pad banks (8 pads per side) + BPM status strip.
    for (const sideX of [24, 378]) {
      ctx.fillStyle = "#111220";
      ctx.fillRect(sideX, 24, 110, 206);
      ctx.strokeStyle = "#363a54";
      ctx.lineWidth = 2;
      ctx.strokeRect(sideX, 24, 110, 206);

      // * Top mini waveform/BPM display strip.
      ctx.fillStyle = "#081420";
      ctx.fillRect(sideX + 10, 36, 90, 28);
      ctx.fillStyle = "#22e6ff";
      eCtx.fillStyle = "#22e6ff";
      for (let b = 0; b < 14; b += 1) {
        const bh = 6 + ((b * 13 + sideX) % 16);
        ctx.fillRect(sideX + 14 + b * 6, 60 - bh, 4, bh);
        eCtx.fillRect(sideX + 14 + b * 6, 60 - bh, 4, bh);
      }

      // * 2×4 glowing performance pads.
      const padColors = ["#ff2bd6", "#22e6ff", "#ffe53d", "#2bff6e"];
      for (let r = 0; r < 2; r += 1) {
        for (let col = 0; col < 4; col += 1) {
          const px = sideX + 10 + col * 23;
          const py = 166 + r * 28;
          const pCol = padColors[(r * 4 + col) % padColors.length];
          ctx.fillStyle = pCol;
          ctx.fillRect(px, py, 19, 20);
          eCtx.fillStyle = pCol;
          eCtx.fillRect(px, py, 19, 20);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;
  emissiveMap.needsUpdate = true;

  return { map, emissiveMap };
}

/**
 * Perforated acoustic stage scrim with subtle woven mesh + central club wave emblem.
 * Replaces the bare uniform additive side quad and raw rotated rectangle diamond.
 * @returns {THREE.CanvasTexture}
 */
function buildBoothScrimTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    // * Dark translucent woven mesh field fading gently inside borders.
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "rgba(255,255,255,0.06)");
    grad.addColorStop(0.12, "rgba(255,255,255,0.28)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.38)");
    grad.addColorStop(0.88, "rgba(255,255,255,0.28)");
    grad.addColorStop(1, "rgba(255,255,255,0.06)");
    ctx.fillStyle = grad;
    ctx.fillRect(6, 6, w - 12, h - 12);

    // * Diagonal acoustic scrim weave lines.
    ctx.strokeStyle = "rgba(0,0,0,0.48)";
    ctx.lineWidth = 1.5;
    for (let x = -h; x < w + h; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, 6);
      ctx.lineTo(x + h, h - 6);
      ctx.stroke();
    }
    // * Corner grommets & tension border.
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 3;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    for (const [gx, gy] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]]) {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.arc(gx, gy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // * Stylized equalizer chevron wave across center.
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    const bars = 9;
    const heights = [18, 32, 48, 62, 74, 62, 48, 32, 18];
    for (let i = 0; i < bars; i += 1) {
      const bx = w * 0.5 + (i - 4) * 18 - 5;
      const bh = heights[i];
      ctx.fillRect(bx, h * 0.5 - bh * 0.5, 10, bh);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Graphic-only club neon EQ / soundwave light panel texture for the pit shaft
 * (zero text — fits the Cart Rave audio-club aesthetic).
 * @returns {THREE.CanvasTexture}
 */
function buildPitDepthMarkerTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = staticTextureContext(canvas);
  if (ctx) {
    // * Recessed dark-steel housing & dark LED glass cavity.
    ctx.fillStyle = "#120b20";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#080412";
    ctx.fillRect(10, 10, w - 20, h - 20);

    // * Dual-tone thin perimeter frame (magenta outer, subtle cyan inner ticks).
    ctx.strokeStyle = "rgba(255, 43, 214, 0.85)";
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.strokeStyle = "rgba(34, 230, 255, 0.45)";
    ctx.lineWidth = 2;
    ctx.strokeRect(13, 13, w - 26, h - 26);

    // * Subtle corner mounting bolts.
    ctx.fillStyle = "#3a2e58";
    for (const [bx, by] of [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // * Symmetric 11-bar segmented neon equalizer graphic (cyan -> magenta -> yellow peaks).
    const bars = 11;
    const levels = [3, 5, 7, 6, 8, 9, 8, 6, 7, 5, 3];
    const barW = 12;
    const gap = 6;
    const totalW = bars * barW + (bars - 1) * gap;
    const startX = (w - totalW) * 0.5;
    const segH = 6;
    const segGap = 3;
    const baseY = h - 22;
    for (let i = 0; i < bars; i += 1) {
      const bx = startX + i * (barW + gap);
      const count = levels[i];
      for (let s = 0; s < count; s += 1) {
        const sy = baseY - (s + 1) * (segH + segGap);
        if (s >= count - 1 && count >= 7) {
          ctx.fillStyle = "#ffe53d";
        } else if (s >= 4) {
          ctx.fillStyle = "#ff2bd6";
        } else {
          ctx.fillStyle = "#22e6ff";
        }
        ctx.fillRect(bx, sy, barW, segH);
      }
    }

    // * Fine horizontal oscilloscope / stereo baseline across center.
    ctx.fillStyle = "rgba(242, 232, 255, 0.25)";
    ctx.fillRect(20, Math.floor(h * 0.5), w - 40, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * * Deck record — the 12" on each turntable. CylinderGeometry caps take a disc UV in
 * * [0,1], so a radial design maps straight onto the top face without any UV work.
 * * Small canvas on purpose: eight of these sit at 0.36m radius and are never the
 * * subject of a shot, they are the detail that makes a DJ booth read as in-use.
 * @returns {THREE.CanvasTexture}
 */
function buildDeckRecordTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const c = size / 2;
  const rng = makeArenaRng(0xdec0de);

  // * Cap UVs put the disc edge at r = size/2, so draw to that radius, not the corner.
  ctx.fillStyle = "#07060c";
  ctx.fillRect(0, 0, size, size);

  // * Grooves — dense concentric hairlines from the label edge out to the rim.
  for (let i = 0; i < 54; i += 1) {
    const t = (i + 0.5) / 54;
    const r = c * (0.34 + t * 0.63);
    ctx.strokeStyle = i % 2 === 0
      ? `rgba(96, 78, 128, ${0.05 + (i % 5) * 0.006})`
      : "rgba(2, 1, 6, 0.16)";
    ctx.lineWidth = i % 2 === 0 ? 1.1 : 0.8;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // * Sheen band — a record catches one highlight arc, never an even shine.
  const sheen = ctx.createLinearGradient(0, 0, size, size);
  sheen.addColorStop(0, "rgba(150, 120, 210, 0)");
  sheen.addColorStop(0.42, "rgba(150, 120, 210, 0.09)");
  sheen.addColorStop(0.6, "rgba(150, 120, 210, 0)");
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.97, 0, Math.PI * 2);
  ctx.fill();
  // Sparse radial pressing scratches catch booth light without flattening the grooves.
  ctx.strokeStyle = "rgba(150, 130, 180, 0.13)";
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 14; i += 1) {
    const a = rng() * Math.PI * 2;
    const r0 = c * (0.36 + rng() * 0.25);
    const r1 = Math.min(c * 0.96, r0 + c * (0.08 + rng() * 0.22));
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a + 0.015) * r1, c + Math.sin(a + 0.015) * r1);
    ctx.stroke();
  }

  // * Paper label + run-out ring. Warm off-white so the booth neon tints it.
  ctx.fillStyle = "#d8cfc2";
  ctx.beginPath();
  ctx.arc(c, c, c * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, c * 0.32, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#51435f";
  ctx.font = "bold 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CART", c, c - 15);
  ctx.fillText("RAVE", c, c + 15);
  for (let i = 0; i < 150; i += 1) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * c * 0.32;
    ctx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.18)" : "rgba(45,32,55,0.10)";
    ctx.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, 1 + rng() * 2, 1);
  }
  ctx.restore();

  // * Spindle hole.
  ctx.fillStyle = "#0a0810";
  ctx.beginPath();
  ctx.arc(c, c, c * 0.035, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * * Platter wear — grayscale roughness break-up so the chrome stops reading as a
 * * perfect mirror. Handled prints and dust, not damage.
 * @returns {THREE.CanvasTexture}
 */
function buildPlatterWearTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = staticTextureContext(canvas);
  const c = size / 2;

  // * Mid-dark base = fairly smooth; every mark below only ever ADDS roughness.
  ctx.fillStyle = "#2e2e2e";
  ctx.fillRect(0, 0, size, size);

  // * Concentric machining rings on the platter face.
  for (let i = 0; i < 22; i += 1) {
    ctx.strokeStyle = `rgba(140,140,140,${0.05 + (i % 3) * 0.02})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c, c, c * (0.12 + (i / 22) * 0.85), 0, Math.PI * 2);
    ctx.stroke();
  }

  // * Smudges — soft blobs where hands land.
  for (let i = 0; i < 14; i += 1) {
    const ang = (i * 2.399) % (Math.PI * 2);
    const rad = c * (0.2 + ((i * 37) % 60) / 100);
    const x = c + Math.cos(ang) * rad;
    const y = c + Math.sin(ang) * rad;
    const r = 6 + ((i * 13) % 14);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(190,190,190,0.5)");
    g.addColorStop(1, "rgba(190,190,190,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildRecordRingGeometry({
  outerRadius,
  innerRadius,
  thickness,
  curveSegments,
  bevelThickness = 0.15,
  bevelSize = 0.15,
}) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);

  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  // * ExtrudeGeometry's default WorldUVGenerator emits UVs straight from SHAPE
  // * COORDINATES — for a 26.4m record that is roughly -26..+26, not 0..1. The vinyl maps
  // * set no wrapS/wrapT, so they default to ClampToEdge and every one of those UVs
  // * resolved to the canvas edge pixel: the body rendered as flat #0c0818.
  // * Adding RepeatWrapping instead would be WORSE — UVs of +/-26 tile the radial groove
  // * design ~52x across the record, a grid of tiny records.
  // * This projects x,y into 0..1 across the outer diameter, which is exactly
  // * RingGeometry's own convention, so the body and the vinyl detail ring stacked on top
  // * of it finally agree about where the grooves are.
  // * Side walls (outer rim, inner hole) get the same projection: all four corners of a
  // * wall quad share x,y and differ only in depth, so each samples the texture at its own
  // * radius — the rim reads as the edge of the pressing, which is what it is.
  const uvScale = 1 / (2 * outerRadius);
  /** @param {number[]} v @param {number} i @returns {THREE.Vector2} */
  const shapeUV = (v, i) => new THREE.Vector2(v[i * 3] * uvScale + 0.5, v[i * 3 + 1] * uvScale + 0.5);
  const recordUVGenerator = {
    generateTopUV: (_geometry, vertices, a, b, c) => [
      shapeUV(vertices, a), shapeUV(vertices, b), shapeUV(vertices, c),
    ],
    generateSideWallUV: (_geometry, vertices, a, b, c, d) => [
      shapeUV(vertices, a), shapeUV(vertices, b), shapeUV(vertices, c), shapeUV(vertices, d),
    ],
  };

  // Three adds the bevel beyond both ends of the extrusion depth. Keep the
  // finished slab within the thickness used to position the floor overlays.
  const coreDepth = thickness - 2 * bevelThickness;
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelOffset: 0,
    bevelSegments: 3,
    curveSegments,
    UVGenerator: recordUVGenerator,
  });

  // Center the extrusion and rotate its depth onto the vertical axis.
  geo.translate(0, 0, -coreDepth / 2);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function buildRecordSurfaceGrooves(parentMesh, config, surfaceLocalY) {
  const surf = config.record.surface;
  const yBase = surfaceLocalY;

  const rings = surf.concentricRings;
  const rMin = rings.innerRadius;
  const rMax = rings.outerRadius;

  const grooveGeometries = [];
  // * Sparse geometric accents — vinyl texture owns density; these catch specular.
  const ringColorA = new THREE.Color(0x4a3560);
  const ringColorB = new THREE.Color(0x181420);
  const ringColorC = new THREE.Color(0x3a2460);
  const step = Math.max(1, Math.floor(rings.count / 48));

  for (let i = 0; i < rings.count; i += step) {
    const t = (i + 0.5) / rings.count;
    const rCenter = rMin + (rMax - rMin) * t;
    const halfW = rings.lineWidth * 0.7;
    let inner = rCenter - halfW;
    let outer = rCenter + halfW;
    inner = Math.max(inner, rMin + 0.001);
    outer = Math.min(outer, rMax - 0.001);
    if (outer - inner < 0.002) continue;

    const ringGeo = new THREE.RingGeometry(inner, outer, 64);
    ringGeo.rotateX(-Math.PI / 2);

    const ringColor = i % (step * 5) === 0 ? ringColorC : (i % (step * 2) === 0 ? ringColorA : ringColorB);
    const pos = ringGeo.attributes.position;
    const colorArray = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v += 1) {
      colorArray[v * 3] = ringColor.r;
      colorArray[v * 3 + 1] = ringColor.g;
      colorArray[v * 3 + 2] = ringColor.b;
    }
    ringGeo.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));
    grooveGeometries.push(ringGeo);
  }

  if (grooveGeometries.length === 0) {
    return null;
  }

  const mergedGrooves = BufferGeometryUtils.mergeGeometries(grooveGeometries, false);
  grooveGeometries.forEach((g) => g.dispose());

  // * Thin metallic groove accents over the reflective vinyl layer.
  const ringMat = createPhysicalMaterial({
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.72,
    depthWrite: false,
    transparent: true,
    opacity: 0.38,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
  });
  const ringMesh = new THREE.Mesh(mergedGrooves, ringMat);
  ringMesh.userData.recordSurfacePart = "groove";
  // * Measured from the record's top face (`surfaceLocalY`), never from a config "height above
  // * floor" — concentricRings.yOffset is a groove spacing value, not a plane height.
  ringMesh.position.y = yBase + 0.007;
  ringMesh.renderOrder = 1;
  parentMesh.add(ringMesh);
  return { ringMesh, ringMat, mergedGrooves };
}

/**
 * Light rave dancefloor polish — a pair of race tracks + label dance circle.
 * Vinyl material + Reflector carry the surface; neon is accent only (not groove filler).
 *
 * @param {THREE.Mesh} recordMesh
 * @param {any} config
 * @param {number} surfaceLocalY The record's top face in record-local space — the play plane.
 * @returns {{
 *   group: THREE.Group,
 *   wearGroup: THREE.Group | null,
 *   geos: THREE.BufferGeometry[],
 *   mats: THREE.Material[],
 *   textures: THREE.Texture[],
 *   update: (timeMs: number) => void,
 * }}
 */
export function buildDancefloorRaveDecor(recordMesh, config, surfaceLocalY) {
  const group = new THREE.Group();
  group.name = "raveDancefloorDecor";
  /** @type {THREE.BufferGeometry[]} */
  const geos = [];
  /** @type {THREE.Material[]} */
  const mats = [];
  /** @type {THREE.Texture[]} */
  const textures = [];
  /** @type {THREE.Material[]} */
  const pulseMats = [];

  const y = surfaceLocalY + 0.018;
  // --- Two neon race tracks (mid + outer) — vinyl grooves fill the rest ---
  const raceRadii = [14.2, 22.6];
  const raceRingColors = [0xff2bd6, 0x22e6ff];
  for (let i = 0; i < raceRadii.length; i += 1) {
    const geo = new THREE.TorusGeometry(raceRadii[i], 0.038, 6, 96);
    geos.push(geo);
    const mat = new THREE.MeshBasicMaterial({
      color: raceRingColors[i % 2],
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    mat.userData.baseOpacity = 0.48;
    mat.userData.pulsePhase = i * 1.1;
    mats.push(mat);
    pulseMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = y + 0.002 * i;
    mesh.renderOrder = 2;
    group.add(mesh);
  }

  // --- Dance circle around the label (double ring) ---
  {
    const innerGeo = new THREE.TorusGeometry(8.15, 0.06, 6, 64);
    const outerGeo = new THREE.TorusGeometry(8.55, 0.035, 6, 64);
    geos.push(innerGeo, outerGeo);
    const matA = new THREE.MeshBasicMaterial({
      color: 0xff2bd6,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const matB = new THREE.MeshBasicMaterial({
      color: 0x22e6ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    matA.userData.baseOpacity = 0.62;
    matA.userData.pulsePhase = 0.2;
    matB.userData.baseOpacity = 0.48;
    matB.userData.pulsePhase = 1.7;
    mats.push(matA, matB);
    pulseMats.push(matA, matB);
    for (const [geo, mat, dy] of /** @type {const} */ ([
      [innerGeo, matA, 0.01],
      [outerGeo, matB, 0.012],
    ])) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = y + dy;
      mesh.renderOrder = 2;
      group.add(mesh);
    }
  }

  // --- Authored playfield structure: segmented EQ inlays + booth approach ticks ---
  // These are flush vinyl lighting, not pads or pickups. One merged mesh carries all of the
  // colored geometry, so the extra orientation cues cost one draw call on every quality tier.
  const ledParts = [];
  const colorPart = (geometry, hex, intensity = 1) => {
    const color = new THREE.Color(hex).multiplyScalar(intensity);
    const positions = geometry.getAttribute("position");
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i += 1) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
  };

  const EQ_INLAY_SEGMENTS = 24;
  for (let i = 0; i < EQ_INLAY_SEGMENTS; i += 1) {
    const sector = (Math.PI * 2) / EQ_INLAY_SEGMENTS;
    const geometry = new THREE.RingGeometry(
      17.75,
      18.16,
      5,
      1,
      i * sector + sector * 0.12,
      sector * 0.76,
    );
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, y + 0.016, 0);
    const accent = i % 4 < 2 ? CART_COLORS.pink.hex : CART_COLORS.blue.hex;
    ledParts.push(colorPart(geometry, accent, i % 3 === 0 ? 0.62 : 0.42));
  }

  // Three short radial ticks lead in from each booth. Their colors come from the same roster
  // as the booth/cart neon; the gaps and low intensity keep them from reading as boost arrows.
  const boothColors = [
    CART_COLORS.pink.hex,
    CART_COLORS.blue.hex,
    CART_COLORS.green.hex,
    CART_COLORS.yellow.hex,
  ];
  for (let booth = 0; booth < 4; booth += 1) {
    const angle = booth * Math.PI * 0.5 + (config.cart.spawnAngleOffset ?? 0);
    for (let tick = 0; tick < 3; tick += 1) {
      const radius = 23.55 + tick * 0.72;
      const geometry = new THREE.BoxGeometry(0.48, 0.009, 0.095);
      geometry.rotateY(-angle);
      geometry.translate(Math.cos(angle) * radius, y + 0.024, Math.sin(angle) * radius);
      ledParts.push(colorPart(geometry, boothColors[booth], 0.64 - tick * 0.1));
    }
  }

  const ledGeometry = BufferGeometryUtils.mergeGeometries(ledParts, false);
  ledParts.forEach((geometry) => geometry.dispose());
  if (ledGeometry) {
    const ledMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    ledMaterial.userData.baseOpacity = 0.34;
    ledMaterial.userData.pulsePhase = 0.65;
    const ledMesh = new THREE.Mesh(ledGeometry, ledMaterial);
    ledMesh.name = "raveDancefloorEqInlays";
    ledMesh.renderOrder = 2;
    ledMesh.userData.inlaySegments = EQ_INLAY_SEGMENTS;
    ledMesh.userData.approachTicks = 12;
    group.add(ledMesh);
    geos.push(ledGeometry);
    mats.push(ledMaterial);
    pulseMats.push(ledMaterial);
  }

  // * RAVE-WORLDWEAR-1 — the floor's wear, in its own group so it can be WORLD-locked.
  // * It used to hang off `recordMesh`, which spins at CONFIG.record.rotationSpeedRadPerSec
  // * (0.35 rad/s), so every skid and stain crawled out from under the carts that made it: a
  // * one-off event became a smear travelling 8.8 cm/s across a floor where carts read 24 m/s
  // * speeds as motion. Wear belongs to the world, not to the pressing.
  // * Everything here is one merged vertex-coloured mesh (one draw call, non-additive, all of
  // * it below the brightness of any cart), and its radii are anchored to the two neon race
  // * tracks (14.2 / 22.6 m) instead of an arbitrary 10.4 + 3.05 n ladder.
  const wearParts = [];
  const WEAR_RACE_INNER = 14.2;
  const WEAR_RACE_OUTER = 22.6;
  for (let i = 0; i < 14; i += 1) {
    const radius = WEAR_RACE_INNER + (i % 5) * ((WEAR_RACE_OUTER - WEAR_RACE_INNER) / 4);
    const width = 0.025 + (i % 3) * 0.012;
    const start = i * 2.399963 + (i % 2) * 0.18;
    const geometry = new THREE.RingGeometry(
      radius,
      radius + width,
      9,
      1,
      start,
      0.2 + (i % 4) * 0.09,
    );
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, y + 0.009, 0);
    wearParts.push(colorPart(geometry, i % 3 === 0 ? 0x75677f : 0x51495c, 0.8));
  }
  // Six spilled-drink rings inside the inner race track: closed, thin, and much fainter than a
  // skid — the difference between rubber and dried sugar water is that one has a hard edge.
  for (let i = 0; i < 6; i += 1) {
    const radius = 6.2 + i * 1.28;
    const geometry = new THREE.RingGeometry(radius, radius + 0.03 + (i % 3) * 0.01, 40, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, y + 0.008, 0);
    wearParts.push(colorPart(geometry, 0x6b5a56, 0.55));
  }
  // Three damp patches hugging the outer rim: the arena's edge is where a mop never reaches.
  for (let i = 0; i < 3; i += 1) {
    const radius = 24.1 + i * 0.62;
    const geometry = new THREE.RingGeometry(radius, radius + 1.1, 22, 1, i * 2.1, 1.5);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, y + 0.007, 0);
    wearParts.push(colorPart(geometry, 0x2f3a44, 0.6));
  }
  // Four gaffer strips running in from the rim, where cable was taped down and lifted again.
  for (let i = 0; i < 4; i += 1) {
    const angle = 0.7 + i * 1.63;
    const strip = new THREE.PlaneGeometry(0.055, 1.5);
    strip.rotateX(-Math.PI / 2);
    strip.rotateY(-angle);
    strip.translate(
      Math.cos(angle) * 23.4,
      y + 0.008,
      Math.sin(angle) * 23.4,
    );
    wearParts.push(colorPart(strip, 0x8a8478, 0.5));
  }
  const wearGeometry = BufferGeometryUtils.mergeGeometries(wearParts, false);
  wearParts.forEach((geometry) => geometry.dispose());
  /** @type {THREE.Group | null} */
  let wearGroup = null;
  if (wearGeometry) {
    const wearMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      toneMapped: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const wearMesh = new THREE.Mesh(wearGeometry, wearMaterial);
    wearMesh.name = "raveDancefloorTrafficScuffs";
    wearMesh.renderOrder = 1;
    wearGroup = new THREE.Group();
    wearGroup.name = "raveDancefloorWear";
    wearGroup.add(wearMesh);
    geos.push(wearGeometry);
    mats.push(wearMaterial);
  }

  recordMesh.add(group);

  return {
    group,
    /** World-locked wear — the caller adds this to the scene, NOT to the spinning record. */
    wearGroup,
    geos,
    mats,
    textures,
    update(timeMs) {
      const t = timeMs * 0.001;
      for (let i = 0; i < pulseMats.length; i += 1) {
        const mat = pulseMats[i];
        const base = typeof mat.userData.baseOpacity === "number" ? mat.userData.baseOpacity : 0.5;
        const phase = typeof mat.userData.pulsePhase === "number" ? mat.userData.pulsePhase : 0;
        mat.opacity = base * (0.72 + 0.28 * Math.sin(t * 2.4 + phase));
      }
    },
  };
}

/**
 * Sculpted par-can / moving-head housing + yoke + truss clamp (merged, single draw).
 * Local origin sits at truss top; barrel points slightly forward/inward (-Z).
 * @returns {THREE.BufferGeometry}
 */
function buildTrussParCanGeometry() {
  const parts = [];
  // * Base clamp plate on truss cap.
  const base = new THREE.BoxGeometry(0.46, 0.08, 0.46);
  base.translate(0, 0.04, 0);
  parts.push(base);
  // * U-yoke arms.
  for (const sx of [-0.22, 0.22]) {
    const arm = new THREE.BoxGeometry(0.06, 0.34, 0.1);
    arm.translate(sx, 0.24, 0);
    parts.push(arm);
  }
  // * Tilted par-can cylindrical barrel + rear cap + front snoot collar.
  const barrel = new THREE.CylinderGeometry(0.16, 0.19, 0.42, 12);
  barrel.rotateX(Math.PI * 0.42);
  barrel.translate(0, 0.36, -0.04);
  parts.push(barrel);
  // The lip faces the floor. Its back is buried in the barrel.
  const bezel = new THREE.LatheGeometry([
    [0.212, 0], [0.201, 0.027], [0.16, 0.027], [0.148, 0],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  bezel.rotateX(-Math.PI * 0.58);
  bezel.translate(0, 0.31, -0.24);
  parts.push(bezel);
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged ?? new THREE.BoxGeometry(0.42, 0.36, 0.42);
}

/**
 * Revolve one continuous speaker face around +Y. Keep the cone above the
 * grille (5 mm behind the origin) and face the listener after the -90° turn.
 * @param {number} radius
 * @returns {THREE.BufferGeometry}
 */
function buildSpeakerDriverGeometry(radius) {
  // Radius and depth in units of the driver radius, from the mounting flange inward.
  const profile = [
    [1.14, 0], [1.14, 0.07], [1.09, 0.17], [1, 0.22],
    [0.91, 0.17], [0.86, 0.07], [0.8, 0.09], [0.39, 0],
    [0.35, 0.02], [0.28, 0.14], [0.16, 0.2], [0, 0.22],
  ];
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r * radius, y * radius)),
    20,
  );
}

/** Molded PA cabinet with a wide baffle and a narrower rear shell. */
function buildSpeakerCabinetGeometry() {
  const depth = 0.9;
  const geometry = new RoundedBoxGeometry(0.9, 1.6, depth, 2, 0.075);
  const { position, normal } = geometry.attributes;
  const n = new THREE.Vector3();
  const taper = 0.27 / depth;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const scale = 1 - taper * (position.getZ(i) + depth / 2);
    position.setX(i, x * scale);
    const nx = normal.getX(i) / scale;
    n.set(nx, normal.getY(i), normal.getZ(i) + nx * taper * x).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** A touring cabinet's recessed side handle and the tape used to mark its channel. */
function buildSpeakerSideTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.fillStyle = "#687184";
    ctx.beginPath();
    ctx.roundRect(13, 52, 102, 91, 15);
    ctx.fill();
    const inset = ctx.createLinearGradient(0, 62, 0, 134);
    inset.addColorStop(0, "#090a12");
    inset.addColorStop(1, "#353a4b");
    ctx.fillStyle = inset;
    ctx.beginPath();
    ctx.roundRect(20, 59, 88, 77, 12);
    ctx.fill();
    ctx.fillStyle = "#838b9d";
    ctx.beginPath();
    ctx.roundRect(27, 91, 74, 13, 6);
    ctx.fill();
    ctx.fillStyle = "#c7b79b";
    ctx.beginPath();
    ctx.moveTo(20, 171);
    ctx.lineTo(108, 166);
    ctx.lineTo(104, 195);
    ctx.lineTo(17, 200);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#34303d";
    ctx.textAlign = "center";
    ctx.font = "bold 19px monospace";
    ctx.fillText("SUB", 63, 190);
    ctx.fillStyle = "#c0a388";
    for (const x of [21, 102]) {
      ctx.fillRect(x, 65, 4, 2);
      ctx.fillRect(x, 128, 4, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Sculpted DJ turntable tonearm assembly (gimbal base + counterweight + S-arm + headshell).
 * Local origin sits at turntable center on the plinth top.
 * @returns {THREE.BufferGeometry}
 */
function buildTonearmGeometry() {
  const parts = [];
  // * Gimbal pedestal in rear-right corner of the turntable plinth.
  const base = new THREE.CylinderGeometry(0.08, 0.095, 0.07, 12);
  base.translate(0.38, 0.035, 0.28);
  parts.push(base);
  // * Counterweight behind pivot.
  const weight = new THREE.CylinderGeometry(0.042, 0.042, 0.09, 10);
  weight.rotateX(Math.PI / 2);
  weight.translate(0.39, 0.085, 0.38);
  parts.push(weight);
  // * Main tonearm tube reaching across platter edge toward the groove.
  const arm = new THREE.CylinderGeometry(0.014, 0.016, 0.54, 8);
  arm.rotateX(Math.PI / 2);
  arm.rotateY(0.24);
  arm.translate(0.32, 0.085, 0.06);
  parts.push(arm);
  // * Angled cartridge headshell riding over the vinyl disc.
  const shell = new THREE.BoxGeometry(0.055, 0.028, 0.11);
  shell.rotateY(0.48);
  shell.translate(0.23, 0.075, -0.2);
  parts.push(shell);
  // * Pitch fader bezel rail beside platter.
  const pitch = new THREE.BoxGeometry(0.07, 0.018, 0.36);
  pitch.translate(0.44, 0.01, -0.08);
  parts.push(pitch);
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged ?? new THREE.BoxGeometry(0.1, 0.08, 0.4);
}

function buildBooths(scene, world, config, boothNeonMeshes, boothColliderHandles, pitRadius, detailed = false) {
  const B = config.booth;
  const arenaR = config.record.radius;

  const boothCenterDist = arenaR + B.gapDistance + B.rampLength + B.platformDepth / 2;
  const angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

  const boothColors = [
    0xff2bd6,
    0x2bff6e,
    0x2bd6ff,
    0xff6b2b,
  ];

  // * Shared deterministic booth PBR maps — plate steel, speaker tolex/grille, mixer, scrim.
  const panels = buildBoothPanels(B, boothCenterDist, boothColors);
  scene.add(panels);
  const boothMetal = buildBoothMetalTextures();
  const boothGrilleTex = buildBoothGrilleTexture(detailed);
  const speakerTolex = buildSpeakerTolexTextures();
  const mixerTex = buildMixerConsoleTextures();
  const scrimTex = buildBoothScrimTexture();
  const deckRecordTex = buildDeckRecordTexture();
  const platterWearTex = buildPlatterWearTexture();
  const boothRng = makeArenaRng(0x88f06a1d);

  // * RAVE-TEXEL-1: the truss gets its OWN clones of the plate maps. On the shared set every
  // * consumer inherited `repeat.set(2, 2)`, and the truss is built from unit boxes scaled to
  // * real size: a 0.18 m leg face 6.2 m tall drew two plate cells over 0.18 m and two over
  // * 6.2 m — a ~50:1 cell stretch with bolts below a pixel. 0.18 m ÷ 0.5 m per cell across and
  // * 6.2 m ÷ 0.5 m up puts the cells within 30% of square, which is the best one clone set can
  // * do for a truss whose braces and legs differ in length (a per-instance UV scale would need
  // * per-instance geometry).
  const trussPlateRepeatX = 0.36; // 0.18 m leg face / 0.5 m plate cell
  const trussPlateRepeatY = 12.4; // 6.2 m leg / 0.5 m plate cell
  const trussMetal = {
    map: cloneTextureWithRepeat(boothMetal.map, trussPlateRepeatX, trussPlateRepeatY),
    normalMap: cloneTextureWithRepeat(boothMetal.normalMap, trussPlateRepeatX, trussPlateRepeatY),
    roughnessMap: cloneTextureWithRepeat(boothMetal.roughnessMap, trussPlateRepeatX, trussPlateRepeatY),
  };

  // * Booth truss & structural chassis — full normal + roughness steel PBR.
  const trussLegMat = createPhysicalMaterial({
    map: trussMetal.map,
    normalMap: trussMetal.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: trussMetal.roughnessMap,
    color: 0xaab0c6,
    roughness: 0.42,
    metalness: 0.85,
  });
  const trussCrossMat = createPhysicalMaterial({
    map: trussMetal.map,
    normalMap: trussMetal.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: trussMetal.roughnessMap,
    color: 0x8e94aa,
    roughness: 0.48,
    metalness: 0.78,
  });
  const chassisMat = createPhysicalMaterial({
    map: boothMetal.map,
    normalMap: boothMetal.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: boothMetal.roughnessMap,
    color: 0x484b62,
    roughness: 0.58,
    metalness: 0.68,
  });
  const parCanGeo = buildTrussParCanGeometry();
  const trussLensGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.04, 14);
  trussLensGeo.rotateX(Math.PI * 0.42);
  const mixerGeo = new RoundedBoxGeometry(3.0, 0.5, 1.2, 1, 0.065);
  const mixerMat = createPhysicalMaterial({
    map: boothMetal.map,
    normalMap: boothMetal.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: boothMetal.roughnessMap,
    color: 0x363850,
    roughness: 0.55,
    metalness: 0.6,
  });
  const mixerPanelGeo = new THREE.BoxGeometry(2.6, 0.07, 0.86);
  const deckPlinthGeo = new THREE.BoxGeometry(1.04, 0.11, 0.88);
  const deckGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.05, 24);
  const tonearmGeo = buildTonearmGeometry();
  const deckMat = createPhysicalMaterial({
    map: boothMetal.map,
    normalMap: boothMetal.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: boothMetal.roughnessMap,
    color: 0x26283a,
    roughness: 0.36,
    metalness: 0.82,
  });
  // * Touring speaker enclosures — pebbled black tolex body + front-only perforated steel grille.
  const spkGeo = buildSpeakerCabinetGeometry();
  const spkSideGeo = new THREE.PlaneGeometry(0.72, 1.38);
  const spkSideTexture = buildSpeakerSideTexture();
  const spkSideMat = new THREE.MeshStandardMaterial({
    map: spkSideTexture, alphaTest: 0.5, roughness: 0.75,
  });
  const spkTolexMat = createPhysicalMaterial({
    map: speakerTolex.map,
    roughnessMap: speakerTolex.roughnessMap,
    color: 0xffffff,
    bumpMap: detailed ? speakerTolex.roughnessMap : null,
    bumpScale: 0.003,
    roughness: 0.82,
    metalness: detailed ? 0 : 0.18,
  });
  const spkGrilleGeo = new THREE.PlaneGeometry(0.8, 1.48);
  const spkGrilleMat = createPhysicalMaterial({
    map: boothGrilleTex,
    // Bake a little cool stage fill into the inset faces under the booth roof.
    emissiveMap: detailed ? boothGrilleTex : null,
    emissive: detailed ? 0xdfe5ff : 0,
    emissiveIntensity: 1.3,
    color: 0x626684,
    roughness: 0.62,
    metalness: 0.48,
  });
  const coneGeo = buildSpeakerDriverGeometry(0.3);
  const wooferGeo = buildSpeakerDriverGeometry(0.21);
  const coneMat = createPhysicalMaterial({
    map: speakerTolex.map,
    roughnessMap: speakerTolex.roughnessMap,
    emissiveMap: detailed ? speakerTolex.map : null,
    emissive: detailed ? 0xbfcae2 : 0,
    emissiveIntensity: 0.9,
    color: 0x3b3d50,
    roughness: 0.65,
    metalness: detailed ? 0.04 : 0.32,
  });
  const platterGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.02, 24);
  const platterMat = createPhysicalMaterial({
    color: 0x222222,
    roughness: 0.3,
    metalness: 0.9,
    roughnessMap: platterWearTex,
  });
  const deckRecordGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.006, 32);
  const deckRecordMat = createPhysicalMaterial({
    map: deckRecordTex,
    emissiveMap: deckRecordTex,
    roughnessMap: detailed ? platterWearTex : null,
    emissive: 0xffffff,
    emissiveIntensity: 0.32,
    color: 0xffffff,
    roughness: detailed ? 0.95 : 0.44,
    metalness: detailed ? 0 : 0.2,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  });
  const knobGeo = new THREE.CylinderGeometry(0.036, 0.044, 0.065, 6);
  const faderCapGeo = new THREE.BoxGeometry(0.06, 0.035, 0.09);
  const knobMat = createPhysicalMaterial({
    color: 0xbcc2d8,
    roughness: 0.32,
    metalness: 0.82,
  });
  const sidePanelGeo = new THREE.PlaneGeometry(B.platformDepth * 0.84, 1.15);
  const platGeo = new THREE.BoxGeometry(B.platformWidth, B.platformThickness, B.platformDepth);
  const chassisBellyGeo = new RoundedBoxGeometry(B.platformWidth * 0.94, 0.36, B.platformDepth * 0.92, 1, 0.14);
  const gussetProfile = new THREE.Shape();
  gussetProfile.moveTo(-0.46, 0.22);
  gussetProfile.lineTo(0.46, 0.22);
  gussetProfile.lineTo(0.29, 0.035);
  gussetProfile.lineTo(-0.33, -0.27);
  gussetProfile.lineTo(-0.46, -0.27);
  gussetProfile.closePath();
  const gussetGeo = new THREE.ExtrudeGeometry(gussetProfile, { depth: 0.22, bevelEnabled: false });
  gussetGeo.rotateY(-Math.PI / 2).translate(0.11, 0, 0);
  const bumperGeo = new THREE.BoxGeometry(0.34, B.platformThickness + 0.14, 0.34);
  const spkCornerGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
  // Eight sides keep the thin neon tubes round under bloom.
  const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 8);

  /**
   * Caps emissive intensity for high-luma booth hues. Rec.709 (and UnrealBloom's
   * luma high-pass) weight green ~3.4× red, so the green spawn booth's
   * toneMapped:false beacons used to bloom into a pure-white floor sheet while
   * pink/orange booths looked fine. Low-luma hues keep full base intensity.
   * @param {number} hex
   * @param {number} baseIntensity
   * @param {number} [refLuma=0.42] ~ pink booth 0xff2bd6
   * @returns {number}
   */
  function boothEmissiveIntensity(hex, baseIntensity, refLuma = 0.42) {
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma <= refLuma) return baseIntensity;
    return baseIntensity * (refLuma / luma);
  }

  // * Per-booth neon hue is sticky: the frame loop pulses emissiveIntensity only
  // * (see main.js). Overwriting color/emissive every frame used to collapse all
  // * four spawn corners into one pink↔cyan wash.
  const neonMats = boothColors.map((color, boothIndex) => {
    const ei = boothEmissiveIntensity(color, 1.5);
    const mat = createPhysicalMaterial({
      color,
      emissive: color,
      emissiveIntensity: ei,
      roughness: 0.25,
      metalness: 0.85,
      toneMapped: false,
    });
    mat.userData.baseEmissiveIntensity = ei;
    // * 90° phase offsets so adjacent booths breathe out of sync.
    mat.userData.neonPulsePhase = boothIndex * (Math.PI / 2);
    return mat;
  });
  const trussLightMats = boothColors.map((color, boothIndex) => {
    const ei = boothEmissiveIntensity(color, 2.0);
    const mat = createPhysicalMaterial({
      color,
      emissive: color,
      emissiveIntensity: ei,
      roughness: 0.2,
      metalness: 0.7,
      toneMapped: false,
    });
    mat.userData.baseEmissiveIntensity = ei;
    mat.userData.neonPulsePhase = boothIndex * (Math.PI / 2) + 0.4;
    return mat;
  });
  // * Booth deck slab — full PBR plate steel + seam-masked emissiveMap so bolts/seams read
  // * instead of washing the whole platform into a flat glowing green/pink brick.
  const platMats = boothColors.map((color) => createPhysicalMaterial({
    map: boothMetal.map,
    normalMap: boothMetal.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: boothMetal.roughnessMap,
    emissiveMap: boothMetal.emissiveMap,
    color: 0x6c728a,
    roughness: 0.56,
    metalness: 0.62,
    emissive: color,
    emissiveIntensity: boothEmissiveIntensity(color, 0.55),
  }));
  // Additive panels do not depend on front/back order. Keep both faces in one draw.
  const sidePanelMats = boothColors.map((color) => new THREE.MeshBasicMaterial({
    map: scrimTex,
    color,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    forceSinglePass: true,
    side: THREE.DoubleSide,
  }));
  const mixerPanelMat = createPhysicalMaterial({
    map: mixerTex.map,
    emissiveMap: mixerTex.emissiveMap,
    roughnessMap: detailed ? boothMetal.roughnessMap : null,
    color: 0xd8dcf0,
    roughness: 0.42,
    metalness: 0.45,
    emissive: 0xffffff,
    emissiveIntensity: 0.85,
  });
  const dotMats = boothColors.map((color) => new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
  }));

  const neonAxis = new THREE.Vector3(0, 1, 0);
  const neonDir = new THREE.Vector3();
  const neonMid = new THREE.Vector3();
  const dotGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.025, 12);

  function makeNeonTube(p1, p2, radius, neonMat) {
    neonDir.subVectors(p2, p1);
    const len = neonDir.length();
    const mesh = new THREE.Mesh(UNIT_CYL, neonMat);
    mesh.scale.set(radius, len, radius);
    neonMid.addVectors(p1, p2).multiplyScalar(0.5);
    mesh.position.copy(neonMid);
    mesh.quaternion.setFromUnitVectors(neonAxis, neonDir.normalize());
    return mesh;
  }

  // * Truss towers — InstancedMesh legs + horizontal rungs + diagonal lattice webbing across
  // * all 16 towers (4 booths × 4 corners). Still exactly 2 draw calls total!
  const TRUSS_HEIGHT = 6;
  const TRUSS_LEG_W = 0.12;
  const TRUSS_W = 0.45;
  const TRUSS_BRACE_H = 0.075;
  const TRUSS_BAYS = 3;
  const TRUSS_BRACE_LEVELS = TRUSS_BAYS + 1;
  const TRUSS_LEG_OFFSETS = [
    [-TRUSS_W / 2, -TRUSS_W / 2],
    [TRUSS_W / 2, -TRUSS_W / 2],
    [-TRUSS_W / 2, TRUSS_W / 2],
    [TRUSS_W / 2, TRUSS_W / 2],
  ];
  const TRUSSES_PER_BOOTH = 4;
  const BOOTH_COUNT = 4;
  const totalTrusses = BOOTH_COUNT * TRUSSES_PER_BOOTH;
  const totalLegs = totalTrusses * TRUSS_LEG_OFFSETS.length;
  // * 4 horizontal rungs per level + 4 diagonal lattice struts per bay.
  const totalBraces = totalTrusses * (TRUSS_BRACE_LEVELS * 4 + TRUSS_BAYS * 4);
  const rearStays = BOOTH_COUNT * 2;
  const trussLegMesh = new THREE.InstancedMesh(UNIT_BOX, trussLegMat, totalLegs);
  const trussBraceMesh = new THREE.InstancedMesh(UNIT_BOX, trussCrossMat, totalBraces + rearStays);
  trussLegMesh.name = "classicBoothTrussLegs";
  trussBraceMesh.name = "classicBoothTrussBraces";
  trussLegMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  trussBraceMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  trussLegMesh.frustumCulled = true;
  trussBraceMesh.frustumCulled = true;
  let trussLegIdx = 0;
  let trussBraceIdx = 0;
  const trussDummy = new THREE.Object3D();
  const trussYAxis = new THREE.Vector3(0, 1, 0);
  const trussYawQuat = new THREE.Quaternion();
  const trussSegA = new THREE.Vector3();
  const trussSegB = new THREE.Vector3();
  const trussSegDir = new THREE.Vector3();
  const trussSegMid = new THREE.Vector3();
  const trussAlignQuat = new THREE.Quaternion();

  /**
   * Places one axis-aligned truss box instance in world space from booth-local coordinates.
   */
  function setTrussInstance(mesh, index, lx, ly, lz, sx, sy, sz, cx, cz, yaw) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    trussDummy.position.set(cx + lx * cos + lz * sin, ly, cz - lx * sin + lz * cos);
    trussDummy.quaternion.setFromAxisAngle(trussYAxis, yaw);
    trussDummy.scale.set(sx, sy, sz);
    trussDummy.updateMatrix();
    mesh.setMatrixAt(index, trussDummy.matrix);
  }

  /**
   * Places one diagonal truss strut connecting booth-local points (ax,ay,az) → (bx,by,bz).
   */
  function setTrussDiagonalInstance(mesh, index, ax, ay, az, bx, by, bz, thickness, cx, cz, yaw) {
    trussSegA.set(ax, ay, az);
    trussSegB.set(bx, by, bz);
    trussSegDir.subVectors(trussSegB, trussSegA);
    const len = trussSegDir.length();
    trussSegMid.addVectors(trussSegA, trussSegB).multiplyScalar(0.5);
    trussSegDir.divideScalar(Math.max(0.0001, len));

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    trussDummy.position.set(
      cx + trussSegMid.x * cos + trussSegMid.z * sin,
      trussSegMid.y,
      cz - trussSegMid.x * sin + trussSegMid.z * cos,
    );
    trussYawQuat.setFromAxisAngle(trussYAxis, yaw);
    trussAlignQuat.setFromUnitVectors(trussYAxis, trussSegDir);
    trussDummy.quaternion.multiplyQuaternions(trussYawQuat, trussAlignQuat);
    trussDummy.scale.set(thickness, len, thickness);
    trussDummy.updateMatrix();
    mesh.setMatrixAt(index, trussDummy.matrix);
  }

  // All forty additive puffs per booth share a draw. Expand them in camera
  // space so both the main view and the record see camera-facing quads.
  const fogPuffCount = 40;
  const fogPuffCanvas = document.createElement("canvas");
  fogPuffCanvas.width = 64;
  fogPuffCanvas.height = 64;
  const fogPuffCtx = staticTextureContext(fogPuffCanvas);
  if (fogPuffCtx) {
    const fogPuffGrad = fogPuffCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    fogPuffGrad.addColorStop(0, "rgba(255,255,255,0.3)");
    fogPuffGrad.addColorStop(0.5, "rgba(255,255,255,0.08)");
    fogPuffGrad.addColorStop(1, "rgba(255,255,255,0)");
    fogPuffCtx.fillStyle = fogPuffGrad;
    fogPuffCtx.fillRect(0, 0, 64, 64);
  }
  const fogPuffTex = new THREE.CanvasTexture(fogPuffCanvas);
  const fogPuffMats = boothColors.map((color, boothIndex) => {
    const params = {
      map: fogPuffTex,
      color,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    };
    const tsl = getWebGpuTsl();
    const mat = tsl ? tsl.createBoothFogTsl(params) : new THREE.MeshBasicMaterial(params);
    if (!tsl) {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = "attribute vec4 puff;\n" + shader.vertexShader.replace(
          "#include <project_vertex>",
          `vec4 mvPosition = modelViewMatrix * vec4(puff.xyz, 1.0);
           mvPosition.xy += position.xy * vec2(1.0, 0.3) * puff.w;
           gl_Position = projectionMatrix * mvPosition;`,
        );
      };
    }
    mat.userData.baseOpacity = 0.3;
    mat.userData.fogPulsePhase = boothIndex * (Math.PI / 2);
    return mat;
  });
  const boothGroups = [];
  const fogBatches = [];
  const boothBodies = [];
  /** @type {THREE.BufferGeometry[]} */
  const chevronGeometries = [];

  for (let i = 0; i < 4; i += 1) {
    const angle = angles[i];
    const neonMat = neonMats[i];

    const cx = boothCenterDist * Math.cos(angle);
    const cz = boothCenterDist * Math.sin(angle);
    const topY = B.platformY;

    const yaw = Math.PI / 2 - angle;

    const boothGroup = new THREE.Group();
    boothGroup.name = `classicBooth_${i}`;
    boothGroup.position.set(cx, 0, cz);
    boothGroup.rotation.y = yaw;

    // ===== PLATFORM SLAB & STRUCTURAL UNDER-CHASSIS =====
    const platMesh = new THREE.Mesh(platGeo, platMats[i]);
    platMesh.position.set(0, topY, 0);
    boothGroup.add(platMesh);

    const pw = B.platformWidth / 2;
    const pd = B.platformDepth / 2;

    // * Tapered under-chassis hull, 4 structural cantilever gusset ribs & armored corner bumpers
    // * (strictly below/around the deck — zero intrusion onto the driveable launch face).
    const belly = new THREE.Mesh(chassisBellyGeo, chassisMat);
    belly.position.set(0, topY - B.platformThickness * 0.5 - 0.18, 0);
    boothGroup.add(belly);

    for (const gx of [-pw * 0.72, -pw * 0.25, pw * 0.25, pw * 0.72]) {
      const gusset = new THREE.Mesh(gussetGeo, chassisMat);
      gusset.position.set(gx, topY - B.platformThickness * 0.5 - 0.36, -pd * 0.38);
      boothGroup.add(gusset);
    }
    for (const [bx, bz] of [[-pw, -pd], [pw, -pd], [-pw, pd], [pw, pd]]) {
      const bumper = new THREE.Mesh(bumperGeo, chassisMat);
      bumper.position.set(bx, topY - 0.04, bz);
      boothGroup.add(bumper);
    }

    // Protective casework below the lip and side headers between the
    // suspended tower heads. Reuse the chassis, truss and lamp batches.
    const trim = (mat, x, y, z, w, h, d) => {
      const piece = new THREE.Mesh(UNIT_BOX, mat);
      piece.position.set(x, y, z);
      piece.scale.set(w, h, d);
      boothGroup.add(piece);
    };
    trim(chassisMat, 0, topY - 0.44, -pd + 0.18, B.platformWidth - 0.42, 0.56, 0.4);
    trim(trussLegMat, 0, topY - 0.66, -pd - 0.02, B.platformWidth - 0.4, 0.12, 0.14);
    for (const side of [-1, 1]) {
      const tx = side * (pw - 0.5);
      const ty = topY + B.platformThickness / 2 + TRUSS_HEIGHT;
      trim(chassisMat, tx, ty - 0.34, 0, 0.5, 0.66, B.platformDepth - 1);
      trim(neonMat, tx + side * 0.25, ty - 0.54, 0, 0.075, 0.1, B.platformDepth - 1.36);
      trim(trussLegMat, tx, topY - 0.68, 0, 0.32, 0.24, B.platformDepth - 0.35);
      trim(neonMat, tx, topY - 0.8, 0, 0.12, 0.06, B.platformDepth - 0.75);
      for (const tz of [-pd + 0.5, pd - 0.5]) {
        trim(trussLegMat, tx, ty - 0.05, tz, 0.71, 0.2, 0.71);
        trim(chassisMat, tx, topY + 0.35, tz, 0.74, 0.24, 0.74);
      }
      const driver = new THREE.Mesh(coneGeo, coneMat);
      driver.rotation.x = Math.PI;
      driver.scale.setScalar(2.8);
      driver.position.set(side * 1.55, topY - 0.661, 0.57);
      boothGroup.add(driver);
      for (const tz of [-1.4, 1.4]) {
        trim(trussLegMat, tx + side * 0.34, topY - 0.18, tz, 0.42, 0.88, 0.26);
      }
    }

    // * Subtle under-lip neon accent strip along the front drop-off.
    const underLipNeon = makeNeonTube(
      new THREE.Vector3(-pw * 0.88, topY - B.platformThickness * 0.5 - 0.06, -pd + 0.04),
      new THREE.Vector3(pw * 0.88, topY - B.platformThickness * 0.5 - 0.06, -pd + 0.04),
      0.028,
      neonMat,
    );
    boothGroup.add(underLipNeon);
    boothNeonMeshes.push(underLipNeon);

    // Platform collider (world space — untouched invariant)
    const platBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, topY, cz),
    );
    const halfYaw = yaw / 2;
    platBody.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }, true);
    const boothCollider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(B.platformWidth / 2, B.platformThickness / 2, B.platformDepth / 2)
        .setFriction(B.friction)
        .setRestitution(B.restitution),
      platBody,
    );
    boothColliderHandles.push(boothCollider.handle);
    boothBodies.push(platBody);

    // ===== NEON EDGE STRIPS (platform perimeter) =====
    const edgeY = topY + B.platformThickness / 2 + 0.02;
    const edgeR = 0.035;

    const platformEdges = [
      [new THREE.Vector3(-pw, edgeY, -pd), new THREE.Vector3(pw, edgeY, -pd)],
      [new THREE.Vector3(-pw, edgeY, pd), new THREE.Vector3(pw, edgeY, pd)],
      [new THREE.Vector3(-pw, edgeY, -pd), new THREE.Vector3(-pw, edgeY, pd)],
      [new THREE.Vector3(pw, edgeY, -pd), new THREE.Vector3(pw, edgeY, pd)],
    ];
    for (const [a, b] of platformEdges) {
      const tube = makeNeonTube(a, b, edgeR, neonMat);
      boothGroup.add(tube);
      boothNeonMeshes.push(tube);
    }

    // * Runway chevrons on the deck — point toward the dancefloor (local -Z).
    if (!isLowQualityMode()) {
      for (let c = 0; c < 4; c += 1) {
        const chevGeo = new THREE.BoxGeometry(1.0 - c * 0.14, 0.05, 0.16);
        chevronGeometries.push(chevGeo);
        const chev = new THREE.Mesh(
          chevGeo,
          neonMat,
        );
        chev.position.set(0, edgeY + 0.02, -pd * 0.2 - c * 0.5);
        boothGroup.add(chev);
        boothNeonMeshes.push(chev);
      }
    }

    // ===== SIDE RAILINGS (platform only) =====
    const rh = B.railHeight;
    const railBaseY = topY + B.platformThickness / 2;
    const railTopY = railBaseY + rh;
    const tubeR = B.railThickness / 2;

    for (const ry of [railBaseY, railTopY]) {
      const t = makeNeonTube(
        new THREE.Vector3(-pw, ry, pd),
        new THREE.Vector3(pw, ry, pd),
        tubeR, neonMat,
      );
      boothGroup.add(t);
      boothNeonMeshes.push(t);
    }

    for (const sz of [-pd, pd]) {
      const t = makeNeonTube(
        new THREE.Vector3(-pw, railBaseY, sz),
        new THREE.Vector3(-pw, railTopY, sz),
        tubeR, neonMat,
      );
      boothGroup.add(t);
      boothNeonMeshes.push(t);
    }
    const ltop = makeNeonTube(
      new THREE.Vector3(-pw, railTopY, -pd),
      new THREE.Vector3(-pw, railTopY, pd),
      tubeR, neonMat,
    );
    boothGroup.add(ltop);
    boothNeonMeshes.push(ltop);

    for (const sz of [-pd, pd]) {
      const t = makeNeonTube(
        new THREE.Vector3(pw, railBaseY, sz),
        new THREE.Vector3(pw, railTopY, sz),
        tubeR, neonMat,
      );
      boothGroup.add(t);
      boothNeonMeshes.push(t);
    }
    const rtop = makeNeonTube(
      new THREE.Vector3(pw, railTopY, -pd),
      new THREE.Vector3(pw, railTopY, pd),
      tubeR, neonMat,
    );
    boothGroup.add(rtop);
    boothNeonMeshes.push(rtop);

    // ===== TRUSS TOWERS (4 corners — instanced legs + horizontal + diagonal lattice) =====
    const trussBaseY = railBaseY;
    const bayH = TRUSS_HEIGHT / TRUSS_BAYS;
    const halfW = TRUSS_W / 2;
    const trussOffsets = [
      [-pw + 0.5, -pd + 0.5],
      [pw - 0.5, -pd + 0.5],
      [-pw + 0.5, pd - 0.5],
      [pw - 0.5, pd - 0.5],
    ];
    // The rear bridles terminate on the high bowl masts, even on Low where
    // the forward stays and spotlight track are absent. Keep the launch sightline clear.
    const mastR = pitRadius + 79.7;
    for (const side of [-1, 1]) {
      setTrussDiagonalInstance(trussBraceMesh, trussBraceIdx++,
        side * (pw - 0.28), trussBaseY + TRUSS_HEIGHT, pd - 0.28,
        side * Math.sin(Math.PI / 8) * mastR, 49.3, Math.cos(Math.PI / 8) * mastR - boothCenterDist,
        0.11, cx, cz, yaw);
    }
    for (const [tx, tz] of trussOffsets) {
      for (const [ox, oz] of TRUSS_LEG_OFFSETS) {
        setTrussInstance(
          trussLegMesh, trussLegIdx,
          tx + ox, trussBaseY + TRUSS_HEIGHT / 2, tz + oz,
          TRUSS_LEG_W, TRUSS_HEIGHT, TRUSS_LEG_W,
          cx, cz, yaw,
        );
        trussLegIdx += 1;
      }
      for (let b = 0; b < TRUSS_BRACE_LEVELS; b += 1) {
        const by = trussBaseY + b * bayH;
        setTrussInstance(
          trussBraceMesh, trussBraceIdx,
          tx, by, tz - halfW,
          TRUSS_W, TRUSS_BRACE_H, TRUSS_BRACE_H,
          cx, cz, yaw,
        );
        trussBraceIdx += 1;
        setTrussInstance(
          trussBraceMesh, trussBraceIdx,
          tx, by, tz + halfW,
          TRUSS_W, TRUSS_BRACE_H, TRUSS_BRACE_H,
          cx, cz, yaw,
        );
        trussBraceIdx += 1;
        setTrussInstance(
          trussBraceMesh, trussBraceIdx,
          tx - halfW, by, tz,
          TRUSS_BRACE_H, TRUSS_BRACE_H, TRUSS_W,
          cx, cz, yaw,
        );
        trussBraceIdx += 1;
        setTrussInstance(
          trussBraceMesh, trussBraceIdx,
          tx + halfW, by, tz,
          TRUSS_BRACE_H, TRUSS_BRACE_H, TRUSS_W,
          cx, cz, yaw,
        );
        trussBraceIdx += 1;
      }
      // * Alternating diagonal lattice web struts on all 4 faces of every bay.
      for (let b = 0; b < TRUSS_BAYS; b += 1) {
        const y0 = trussBaseY + b * bayH;
        const y1 = y0 + bayH;
        const flip = b % 2 === 0 ? 1 : -1;
        // Front face (-Z)
        setTrussDiagonalInstance(
          trussBraceMesh, trussBraceIdx,
          tx - halfW * flip, y0, tz - halfW,
          tx + halfW * flip, y1, tz - halfW,
          0.06, cx, cz, yaw,
        );
        trussBraceIdx += 1;
        // Back face (+Z)
        setTrussDiagonalInstance(
          trussBraceMesh, trussBraceIdx,
          tx + halfW * flip, y0, tz + halfW,
          tx - halfW * flip, y1, tz + halfW,
          0.06, cx, cz, yaw,
        );
        trussBraceIdx += 1;
        // Left face (-X)
        setTrussDiagonalInstance(
          trussBraceMesh, trussBraceIdx,
          tx - halfW, y0, tz - halfW * flip,
          tx - halfW, y1, tz + halfW * flip,
          0.06, cx, cz, yaw,
        );
        trussBraceIdx += 1;
        // Right face (+X)
        setTrussDiagonalInstance(
          trussBraceMesh, trussBraceIdx,
          tx + halfW, y0, tz + halfW * flip,
          tx + halfW, y1, tz - halfW * flip,
          0.06, cx, cz, yaw,
        );
        trussBraceIdx += 1;
      }

      // * Sculpted par-can housing + glowing emissive lens (replaces bare floating brick).
      const parCan = new THREE.Mesh(parCanGeo, trussLegMat);
      parCan.position.set(tx, trussBaseY + TRUSS_HEIGHT, tz);
      boothGroup.add(parCan);

      const lens = new THREE.Mesh(trussLensGeo, trussLightMats[i]);
      lens.position.set(tx, trussBaseY + TRUSS_HEIGHT + 0.31, tz - 0.24);
      boothGroup.add(lens);
      boothNeonMeshes.push(lens);
    }

    // ===== FRAMED ACOUSTIC SCRIM SIDE PANELS =====
    for (const side of [-1, 1]) {
      const sx = side * (pw + 0.02);
      const panel = new THREE.Mesh(sidePanelGeo, sidePanelMats[i]);
      panel.position.set(sx, topY + 1.22, 0);
      panel.rotation.y = side * Math.PI / 2;
      boothGroup.add(panel);

      // * Dark steel vertical frame stanchions anchoring the scrim to the rails.
      for (const fz of [-pd * 0.42, 0, pd * 0.42]) {
        const stanchion = new THREE.Mesh(UNIT_BOX, chassisMat);
        stanchion.scale.set(0.06, rh * 0.96, 0.08);
        stanchion.position.set(side * (pw + 0.01), railBaseY + rh * 0.48, fz);
        boothGroup.add(stanchion);
      }

      // * Horizontal neon accent strips framing top & bottom of the scrim.
      for (const stripY of [topY + 0.68, topY + 1.76]) {
        const strip = makeNeonTube(
          new THREE.Vector3(side * (pw + 0.04), stripY, -pd * 0.42),
          new THREE.Vector3(side * (pw + 0.04), stripY, pd * 0.42),
          0.022, neonMat,
        );
        boothGroup.add(strip);
        boothNeonMeshes.push(strip);
      }
    }

    // ===== DJ GEAR (behind cart spawn, local +Z = away from arena) =====
    if (B.gearEnabled) {
      const gearGroup = new THREE.Group();
      gearGroup.position.set(0, topY + B.platformThickness / 2, pd - 0.6);

      // * Console table + front kick-plate.
      const mixer = new THREE.Mesh(mixerGeo, mixerMat);
      mixer.position.set(0, 0.25, 0);
      gearGroup.add(mixer);

      // * Backlit DJ mixer console face (channel strips, VU ladders, hot-cue pads).
      const panel = new THREE.Mesh(mixerPanelGeo, mixerPanelMat);
      panel.position.set(0, 0.525, 0);
      gearGroup.add(panel);

      // * Twin sculpted turntables (plinth + worn platter + 12" vinyl + tonearm + target LED).
      for (const dx of [-0.9, 0.9]) {
        const plinth = new THREE.Mesh(deckPlinthGeo, deckMat);
        plinth.position.set(dx, 0.565, 0);
        gearGroup.add(plinth);

        const deckWell = new THREE.Mesh(deckGeo, deckMat);
        deckWell.position.set(dx, 0.605, 0);
        gearGroup.add(deckWell);

        const platter = new THREE.Mesh(platterGeo, platterMat);
        platter.position.set(dx, 0.635, 0);
        gearGroup.add(platter);

        const deckRecord = new THREE.Mesh(deckRecordGeo, deckRecordMat);
        deckRecord.position.set(dx, 0.648, 0);
        deckRecord.rotation.y = i * 0.9 + (dx > 0 ? 0.45 : 0);
        gearGroup.add(deckRecord);

        const dot = new THREE.Mesh(dotGeo, dotMats[i]);
        dot.position.set(dx, 0.656, 0);
        gearGroup.add(dot);

        const tonearm = new THREE.Mesh(tonearmGeo, trussLegMat);
        tonearm.position.set(dx, 0.62, 0);
        gearGroup.add(tonearm);
      }

      // * Full-width mixer EQ knobs + 4 channel fader caps + crossfader tab.
      for (let k = 0; k < 6; k += 1) {
        const kx = -0.34 + (k % 3) * 0.34;
        const kz = k < 3 ? -0.18 : -0.02;
        const knob = new THREE.Mesh(knobGeo, knobMat);
        knob.position.set(kx, 0.585, kz);
        gearGroup.add(knob);
      }
      for (let f = 0; f < 4; f += 1) {
        const fx = -0.3 + f * 0.2;
        const fz = 0.14 + ((f + i) % 3) * 0.05;
        const fader = new THREE.Mesh(faderCapGeo, knobMat);
        fader.position.set(fx, 0.575, fz);
        gearGroup.add(fader);
      }
      const xFader = new THREE.Mesh(faderCapGeo, dotMats[i]);
      xFader.position.set(0, 0.575, 0.34);
      gearGroup.add(xFader);

      // * Touring speaker stacks — pebbled tolex cabinet + corner protectors + front grille
      // * + sculpted recessed woofer/mid driver assemblies + neon perimeter frame.
      for (const sx of [-2.2, 2.2]) {
        const spk = new THREE.Mesh(spkGeo, spkTolexMat);
        spk.position.set(sx, 0.8, 0.2);
        gearGroup.add(spk);

        // Match the side panel to the cabinet's taper so it sits flush with the tolex.
        for (const side of [-1, 1]) {
          const panel = new THREE.Mesh(spkSideGeo, spkSideMat);
          panel.rotation.y = side * Math.atan2(1, 0.135);
          panel.position.set(sx + side * 0.394, 0.8, 0.2);
          gearGroup.add(panel);
        }

        // * Front-face perforated steel grille inset (no cloth wrapping back/sides/top!).
        const grille = new THREE.Mesh(spkGrilleGeo, spkGrilleMat);
        grille.position.set(sx, 0.8, -0.255);
        grille.rotation.y = Math.PI;
        gearGroup.add(grille);

        // * Armored corner protectors (top & bottom front corners).
        for (const cy of [0.06, 1.54]) {
          for (const cxOff of [-0.4, 0.4]) {
            const corner = new THREE.Mesh(spkCornerGeo, chassisMat);
            corner.position.set(sx + cxOff, cy, -0.21);
            gearGroup.add(corner);
          }
        }

        // * Upper mid-driver + lower sub-woofer (sculpted surround + recessed cone + dust cap).
        const upperDriver = new THREE.Mesh(coneGeo, coneMat);
        upperDriver.rotation.x = -Math.PI / 2;
        upperDriver.position.set(sx, 1.06, -0.26);
        gearGroup.add(upperDriver);

        const lowerDriver = new THREE.Mesh(wooferGeo, coneMat);
        lowerDriver.rotation.x = -Math.PI / 2;
        lowerDriver.position.set(sx, 0.44, -0.26);
        gearGroup.add(lowerDriver);

        const spkEdges = [
          [new THREE.Vector3(sx - 0.45, 0.0, -0.26), new THREE.Vector3(sx + 0.45, 0.0, -0.26)],
          [new THREE.Vector3(sx - 0.45, 1.6, -0.26), new THREE.Vector3(sx + 0.45, 1.6, -0.26)],
          [new THREE.Vector3(sx - 0.45, 0.0, -0.26), new THREE.Vector3(sx - 0.45, 1.6, -0.26)],
          [new THREE.Vector3(sx + 0.45, 0.0, -0.26), new THREE.Vector3(sx + 0.45, 1.6, -0.26)],
        ];
        for (const [a, b] of spkEdges) {
          const edge = makeNeonTube(a, b, 0.015, neonMat);
          gearGroup.add(edge);
          boothNeonMeshes.push(edge);
        }
      }

      const ledStrip = makeNeonTube(
        new THREE.Vector3(-1.35, 0.32, -0.62),
        new THREE.Vector3(1.35, 0.32, -0.62),
        0.026, neonMat,
      );
      gearGroup.add(ledStrip);
      boothNeonMeshes.push(ledStrip);

      boothGroup.add(gearGroup);
    }

    scene.add(boothGroup);
    boothGroups.push(boothGroup);

    if (!isLowQualityMode()) {
      const plane = new THREE.PlaneGeometry();
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setIndex(plane.index);
      for (const [key, attr] of Object.entries(plane.attributes)) geometry.setAttribute(key, attr);
      const data = new THREE.InstancedBufferAttribute(new Float32Array(fogPuffCount * 4), 4);
      data.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute("puff", data);
      geometry.instanceCount = fogPuffCount;
      const mesh = new THREE.Mesh(geometry, fogPuffMats[i]);
      mesh.name = "classicBoothFog_" + i;
      mesh.position.set(cx, B.platformY, cz);
      const spread = B.platformWidth * 1.5;
      // Half the square diagonal, plus drift, vertical bob and the largest puff.
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), spread * Math.SQRT1_2 + 6);
      const motions = [];
      scene.add(mesh);
      fogBatches.push({ mesh, data, motions });
      for (let f = 0; f < fogPuffCount; f += 1) {
        const puffScale = 4 + boothRng() * 4;
        const baseX = (boothRng() - 0.5) * spread;
        const baseY = 0.05 + boothRng() * 0.3;
        const baseZ = (boothRng() - 0.5) * spread;
        data.setXYZW(f, baseX, baseY, baseZ, puffScale);
        motions.push({
          baseX,
          baseY,
          baseZ,
          baseScaleX: puffScale,
          phase: boothRng() * Math.PI * 2,
          speed: 0.35 + boothRng() * 0.45,
          driftX: 0.18 + boothRng() * 0.35,
          driftZ: 0.18 + boothRng() * 0.35,
          bob: 0.06 + boothRng() * 0.12,
        });
      }
    }
  }

  trussLegMesh.instanceMatrix.needsUpdate = true;
  trussBraceMesh.instanceMatrix.needsUpdate = true;
  trussLegMesh.count = trussLegIdx;
  trussBraceMesh.count = trussBraceIdx;
  scene.add(trussLegMesh);
  scene.add(trussBraceMesh);

  // * Collapse per-booth neon rails / gear / chassis / panels into one draw per material.
  for (let bi = 0; bi < boothGroups.length; bi += 1) {
    mergeStaticMeshesByMaterial(boothGroups[bi], { deep: true, disposeSourceGeometry: false });
  }

  /**
   * Drifts booth fog sprites and breathes shared fog material opacity.
   * @param {number} timeMs
   */
  function updateFog(timeMs) {
    if (fogBatches.length === 0) return;
    const t = timeMs * 0.001;
    for (let m = 0; m < fogPuffMats.length; m += 1) {
      const mat = fogPuffMats[m];
      const base = mat.userData.baseOpacity ?? 0.3;
      const phase = mat.userData.fogPulsePhase ?? 0;
      mat.opacity = base * (0.78 + 0.28 * Math.sin(t * 0.85 + phase));
    }
    for (const { data, motions } of fogBatches) {
      for (let i = 0; i < motions.length; i++) {
        const a = motions[i];
        const w = t * a.speed + a.phase;
        data.setXYZW(i,
          a.baseX + Math.sin(w) * a.driftX,
          a.baseY + Math.sin(w * 1.3) * a.bob,
          a.baseZ + Math.cos(w * 0.85) * a.driftZ,
          a.baseScaleX * (1 + 0.14 * Math.sin(w * 1.1)),
        );
      }
      data.needsUpdate = true;
    }
  }

  return {
    boothGroups,
    fogMeshes: fogBatches.map(({ mesh }) => mesh),
    boothBodies,
    chevronGeometries,
    trussMeshes: [trussLegMesh, trussBraceMesh, panels],
    updateFog,
    sharedGeometries: [
      UNIT_BOX, UNIT_CYL, parCanGeo, trussLensGeo, platGeo, chassisBellyGeo, gussetGeo,
      bumperGeo, spkCornerGeo, sidePanelGeo, dotGeo, mixerGeo, mixerPanelGeo, deckPlinthGeo,
      deckGeo, tonearmGeo, spkGeo, spkSideGeo, spkGrilleGeo, coneGeo, wooferGeo, platterGeo, knobGeo,
      faderCapGeo, deckRecordGeo,
    ],
    sharedMaterials: [
      trussLegMat, trussCrossMat, chassisMat, mixerMat, deckMat, spkTolexMat, spkSideMat, spkGrilleMat,
      coneMat, platterMat, knobMat, deckRecordMat,
      panels.material.map, fogPuffTex, boothMetal.map, boothMetal.normalMap, boothMetal.roughnessMap,
      trussMetal.map, trussMetal.normalMap, trussMetal.roughnessMap,
      boothMetal.emissiveMap, boothGrilleTex, speakerTolex.map, speakerTolex.roughnessMap, spkSideTexture,
      mixerTex.map, mixerTex.emissiveMap, scrimTex, deckRecordTex, platterWearTex,
      ...fogPuffMats, ...neonMats, ...trussLightMats, ...platMats, ...sidePanelMats,
      mixerPanelMat, ...dotMats,
    ],
  };
}

/** Classic record floor ring tessellation. Shared with the CART-POP-1 repro. */
export const CLASSIC_RECORD_RING_SEGMENTS = 72;

/**
 * One thick annulus trimesh: top, bottom, inner hole wall, outer rim.
 * No radial side faces between segments — those faces on the old 16 hulls
 * launched supported carts at speed (CART-POP-1 cap-394).
 *
 * @param {{ radius: number, innerRadius: number, thickness: number, y: number, friction: number, restitution: number }} record
 * @returns {{
 *   vertices: Float32Array,
 *   indices: Uint32Array,
 *   centerY: number,
 *   halfHeight: number,
 *   friction: number,
 *   restitution: number,
 *   segments: number,
 *   innerRadius: number,
 *   outerRadius: number,
 * }}
 */
export function getClassicRecordColliderSpec(record) {
  const segments = CLASSIC_RECORD_RING_SEGMENTS;
  const R_out = record.radius;
  const R_in = record.innerRadius;
  const halfT = record.thickness / 2;
  const vertices = new Float32Array(segments * 4 * 3);
  let w = 0;
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    vertices[w++] = R_in * c;
    vertices[w++] = halfT;
    vertices[w++] = R_in * s;
    vertices[w++] = R_out * c;
    vertices[w++] = halfT;
    vertices[w++] = R_out * s;
    vertices[w++] = R_in * c;
    vertices[w++] = -halfT;
    vertices[w++] = R_in * s;
    vertices[w++] = R_out * c;
    vertices[w++] = -halfT;
    vertices[w++] = R_out * s;
  }
  const indices = [];
  const IT = 0;
  const OT = 1;
  const IB = 2;
  const OB = 3;
  const vert = (i, k) => ((i % segments) * 4 + k);
  const quad = (a, b, c, d) => {
    indices.push(a, b, c, a, c, d);
  };
  for (let i = 0; i < segments; i += 1) {
    const n = i + 1;
    quad(vert(i, IT), vert(n, IT), vert(n, OT), vert(i, OT));
    quad(vert(i, IB), vert(i, OB), vert(n, OB), vert(n, IB));
    quad(vert(i, IT), vert(i, IB), vert(n, IB), vert(n, IT));
    quad(vert(i, OT), vert(n, OT), vert(n, OB), vert(i, OB));
  }
  return {
    vertices,
    indices: new Uint32Array(indices),
    centerY: record.y,
    halfHeight: halfT,
    friction: record.friction,
    restitution: record.restitution,
    segments,
    innerRadius: R_in,
    outerRadius: R_out,
  };
}

/** Matched convex sections for the Cart Rave shaft and its inward-leaning lip. */
export function getClassicPitWallSpec(recordRadius) {
  const pitInnerRadius = (recordRadius + 2) * 1.30 * 1.20;
  const segments = 32;
  const halfAngle = Math.PI / segments;
  // Wheels can project 0.9 m past the collider when the cart tips. Reserve
  // 1 m even at the corners. The flat faces sit at most 0.21 m farther in.
  const radius = (pitInnerRadius - 1) * Math.cos(halfAngle);
  const outer = radius + 4; // Keep the thick backing for hard hits.
  const top = radius - 1.5;
  const jointY = -4;
  const bottomY = -64;
  const span = Math.tan(halfAngle);
  const pair = (r, y, z = r * span) => [r, y, -z, r, y, z];
  // Extend both faces past their intersection. A fast, tipped cart can
  // penetrate the lip slightly during a step and strike the shaft's flat
  // top. Bury each end behind the other face, about 46 cm at this slope.
  const overlap = 4;
  const lipTopY = 9;
  const lipBase = radius + overlap * (radius - top) / (lipTopY - jointY);
  const lipBaseY = jointY - overlap;
  const wallVertices = new Float32Array([
    ...pair(radius, jointY + overlap), ...pair(radius, bottomY),
    ...pair(outer, jointY + overlap), ...pair(outer, bottomY),
  ]);
  const lipVertices = new Float32Array([
    ...pair(lipBase, lipBaseY), ...pair(top, lipTopY),
    // Taper to a narrow peak above the overhang. No flat top to land on.
    ...pair(lipBase + 1.5, lipBaseY, lipBase * span), ...pair(top + 0.2, lipTopY + 2, top * span),
  ]);
  return { pitInnerRadius, segments, jointY, bottomY, wallVertices, lipVertices };
}

/**
 * Builds the dancefloor record (visual + physics), center pit wall, and four spawn booths.
 * Adds all meshes to the scene and registers Rapier colliders on the supplied world.
 *
 * @param {THREE.Scene} scene Root Three.js scene.
 * @param {import("@dimforge/rapier3d").World} world Active Rapier physics world.
 * @param {any} config Full game CONFIG (record, booth, debug sections).
 * @returns {Promise<{
 *   recordMesh: THREE.Mesh,
 *   recordColliderHandles: number[],
 *   pitWallColliderHandle: number,
 *   boothColliderHandles: number[],
 *   bollardColliderHandles: number[],
 *   boothNeonMeshes: THREE.Mesh[],
 *   spindleLight: THREE.PointLight,
 *   pitInnerRadius: number,
 *   applyQualityTier: (knobs: import("../utils/qualityTiers.js").QualityKnobs) => void,
 *   dispose: () => void,
 * }>}
 */
export async function initArena(scene, world, config, options = {}) {
  // * Classic Record uses a deep death threshold: the knockout shaft is a straight
  // * vertical drop (walls give a live cart nothing to rest or drive on), so carts
  // * fall long and dramatic — ricocheting off the shaft walls — before the KO
  // * fires. Free-fall from platform level to -30 is ~1.6s, safely inside the 2.5s
  // * kill-attribution window (wall bounces only redirect laterally, they don't
  // * slow the vertical fall).
  const prevFallYThreshold = config.fall.yThreshold;
  config.fall.yThreshold = -30;

  const reflectorTextureSize = options.reflectorTextureSize ?? REFLECTOR_TEXTURE_SIZE_FULL;
  const visualRecordThickness = VISUAL_RECORD_THICKNESS;
  const boothNeonMeshes = [];
  const boothColliderHandles = [];

  const perfOn = isArenaPerfOn();
  const pnow = () => (typeof performance !== "undefined" ? performance.now() : 0);
  /** @type {Record<string, number>} */
  const perfPhase = {};
  let pMark = pnow();
  const lap = (name) => {
    if (!perfOn) return;
    const t = pnow();
    perfPhase[name] = +(t - pMark).toFixed(1);
    pMark = t;
  };

  // * BOOT-TBT-1: one rAF between the measured slabs so Classic init is not one
  // * long task. Hull loops are cheap (2–3 ms here); do not yield inside them.
  await yieldForPaint();
  pMark = pnow();

  // --- Record platform (visual rotates; physics ring collider stays world-fixed) ---
  // * Centre: top face on the play plane, underside at the old −0.60 (see VISUAL_RECORD_THICKNESS).
  const visualRecordY = -0.31;
  const recordGeo = buildRecordRingGeometry({
    outerRadius: config.record.radius,
    innerRadius: config.record.innerRadius,
    thickness: visualRecordThickness,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    curveSegments: 64,
  });
  // * Vinyl body — High path is translucent so the Reflector carries the live mirror;
  // * a separate vinyl detail ring (maps) sells grooves. Shipped profile is jam OG
  // * (matte, no clearcoat, dark Reflector tint) — fixed the green-booth white pool.
  // * Escape hatch: ?floor=v2 restores the prior Physical clearcoat stack.
  const vinylTex = buildVinylSurfaceTextures(options.detailedDeck);
  const lowQ = isLowQualityMode();
  const floorProfile = lowQ ? "v2" : getDebugParams().floor;
  const useOgFloor = floorProfile === "og";
  // * High body opacity when Reflector is on — og matches jam (0.7); v2 was 0.55.
  const recordBodyOpacityHigh = useOgFloor ? 0.7 : 0.55;
  // * High path: scalar roughness only (Reflector sells the shine). Low path:
  // * keep the roughness map so the opaque floor still reads as vinyl grain.
  // * Do not pass roughnessMap: undefined — Three logs a material warning.
  const recordMat = createPhysicalMaterial({
    color: useOgFloor ? 0x050006 : 0x0c0818,
    map: vinylTex.map,
    roughness: lowQ ? 0.55 : useOgFloor ? 0.72 : 0.38,
    metalness: lowQ ? 0.25 : useOgFloor ? 0.35 : 0.48,
    clearcoat: lowQ ? 0.2 : useOgFloor ? 0 : 0.72,
    clearcoatRoughness: lowQ ? 0.35 : useOgFloor ? 1 : 0.12,
    transparent: !lowQ,
    opacity: lowQ ? 1.0 : recordBodyOpacityHigh,
    ...(lowQ ? { roughnessMap: vinylTex.roughnessMap } : {}),
  });
  recordMat.depthWrite = lowQ;
  if (!lowQ) {
    recordMat.normalMap = vinylTex.normalMap;
    // * OG had no normal map; keep a light groove read so maps still earn their keep.
    recordMat.normalScale = new THREE.Vector2(
      useOgFloor ? 0.35 : 0.55,
      useOgFloor ? 0.35 : 0.55,
    );
  }
  // * `recordMesh.material` is intentionally union-typed: the `?ablate=recordbody` probe
  // * (PERF-PASS-1 Wave 5) swaps it Physical→Standard in place, so the declared type must
  // * admit both rather than pin the Physical default.
  /** @type {THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial>} */
  const recordMesh = new THREE.Mesh(recordGeo, recordMat);
  if (import.meta.env.DEV && !lowQ) {
    // eslint-disable-next-line no-console
    console.log(`[floor] Classic High profile=${floorProfile} (?floor=og|v2)`);
  }

  /**
   * Classic floor env clamp — kills the white pool in front of the green booth.
   *
   * Root cause (isolated 2026-07-12 via mesh/light/env bisection): the RoomEnvironment
   * probe's bright window sits at world +Z; at grazing angles the clearcoat floor stack
   * (record body + vinyl detail) reflects it as a hot white sheet exactly where the
   * camera faces the green booth. It is IBL, not a lamp: zeroing all 25 scene lights
   * left it untouched; scene.environmentIntensity=0 (and rotating the env) removed it.
   *
   * material.envMapIntensity is a NO-OP for scene.environment in this three version —
   * the per-material clamp only works when the material owns its envMap reference. So
   * the floor materials get scene.environment as their own envMap at a low intensity.
   * Floor-only: the record Reflector (the live mirror) and every other material keep
   * full scene IBL, per the "reduce only that contribution" rule.
   *
   * @param {THREE.MeshPhysicalMaterial} mat
   */
  function clampFloorEnv(mat) {
    if (!mat) return;
    const FLOOR_ENV_SCALE = 0.25; // × getMaterialEnvMapIntensity() (0.24) ⇒ ~0.06
    // * Register the scale + intensity unconditionally so the clamp survives the deferred
    // * PMREM bake: refreshSceneEnvironmentMaterials reapplies base × this scale when the
    // * IBL lands (and on GUI tweaks). Only the direct envMap assignment needs the env.
    mat.userData.envMapIntensityScale = FLOOR_ENV_SCALE;
    mat.envMapIntensity = getMaterialEnvMapIntensity() * FLOOR_ENV_SCALE;
    if (scene.environment) mat.envMap = scene.environment;
  }
  clampFloorEnv(recordMat);
  recordMesh.position.set(0, visualRecordY, 0);
  recordMesh.receiveShadow = false;
  scene.add(recordMesh);

  // ! Debug export — expose record mesh for Tweakpane export buttons.
  window.recordMesh = recordMesh;

  // * Spindle accent light: slowly cycles pink <-> cyan in the render loop.
  // * SPINDLE-COLOR-DEAD-1: the pink/cyan Color pair used to be declared and returned here
  // * too, but nothing ever read them through the shared level-result shape — Classic's live
  // * reactive path uses `reactive.accentColor` instead (see the return object below).
  const SPINDLE_LIGHT_BASE_INTENSITY = 144;
  const spindleLight = new THREE.PointLight(0xff2bd6, SPINDLE_LIGHT_BASE_INTENSITY, 30, 2);
  spindleLight.name = "classicSpindleLight";
  spindleLight.position.set(0, 1.5, 0);
  spindleLight.userData.fixedRaveRadius = 0;
  scene.add(spindleLight);

  // * The play plane in record-local space: the slab's top face. It used to be spelled
  // * `visualRecordTopY + concentricRings.yOffset`, which is exactly how a groove height (0.3 m
  // * "above floor top") came to be read as a floor-plane height and produced the 0.30 m gap.
  // * Everything decorative now measures from the surface itself.
  const visualRecordTopY = visualRecordThickness / 2;
  const reflectorYOffset = visualRecordTopY + 0.001;

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const waveEnabled = !(import.meta.env.DEV && typeof location !== "undefined" &&
    new URLSearchParams(location.search).get("beatWave") === "0");

  const cartReflections = createRecordCartReflections(scene);
  function createRecordReflector(textureSize) {
    const geo = new THREE.RingGeometry(
      config.record.innerRadius,
      config.record.radius,
      128,
      1,
    );
    const tintHex = useOgFloor ? 0x111111 : 0x1c1528;
    const vinylGain = import.meta.env.DEV && typeof location !== "undefined" &&
      new URLSearchParams(location.search).get("vinyl") === "0" ? 0 : 1;
    const diffraction = Number(shaderTrial("vinyl"));
    const tsl = getWebGpuTsl();
    if (tsl) {
      return /** @type {Reflector} */ (/** @type {unknown} */ (tsl.createRecordReflectorTsl(geo, {
        textureSize,
        colorHex: tintHex,
        vinylGain,
        diffraction,
        yOffset: reflectorYOffset,
        getExcludeRoots: getMirrorExcludeRoots,
        cartReflections,
      })));
    }
    const reflector = new Reflector(geo, {
      clipBias: 0.003,
      textureWidth: textureSize,
      textureHeight: textureSize,
      // * og: jam 0x111111 dark tint (crushes hot spindle/IBL in the mirror).
      // * v2: slightly lifted purple so booths/carts read a bit brighter.
      color: tintHex,
    });
    // Use the existing mirror pass. Match createRecordReflectorTsl and keep
    // the label dark. Fade unresolved grooves before they shimmer in motion.
    const mirror = /** @type {THREE.ShaderMaterial} */ (reflector.material);
    mirror.uniforms.vinylGain = { value: vinylGain };
    mirror.uniforms.diffraction = { value: diffraction };
    mirror.uniforms.waveRadius = { value: -1 };
    mirror.vertexShader = "varying vec2 vinylXZ;\n" + mirror.vertexShader.replace(
      "vUv = textureMatrix", "vinylXZ = (modelMatrix * vec4(position, 1.0)).xz;\n vUv = textureMatrix",
    );
    mirror.fragmentShader = "varying vec2 vinylXZ; uniform float vinylGain, waveRadius, diffraction;\n" + mirror.fragmentShader.replace(
      "#include <tonemapping_fragment>", `
      float radius = length(vinylXZ);
      vec2 radial = vinylXZ / max(radius, 0.001);
      vec2 eye = cameraPosition.xz - vinylXZ;
      float alignment = abs(dot(radial, eye / max(length(eye), 0.001)));
      float phase = radius * 40.0;
      float ridge = 0.5 + 0.5 * cos(phase) * (1.0 - smoothstep(0.5, 3.0, fwidth(phase)));
      float gloss = (0.015 + 0.17 * pow(alignment, 12.0)) * (0.2 + 0.8 * ridge);
      vec3 hue = mix(vec3(0.08, 0.6, 1.0), vec3(0.94, 0.08, 0.6), 0.5 + 0.5 * radial.x);
      float distanceToWave = radius - waveRadius;
      float wave = exp(-0.68 * distanceToWave * distanceToWave) * (1.0 - smoothstep(22.5, 25.8, radius));
      gl_FragColor.rgb += hue * (vinylGain * gloss + 0.16 * wave) * smoothstep(7.2, 10.2, radius);
      // Pressed vinyl catches one silver highlight across the grooves. Its
      // soft edge picks up a trace of the violet stage light.
      vec2 ray = eye / max(length(vec3(eye, cameraPosition.y)), 0.001) + vec2(0.28, -0.19);
      float along = dot(ray, vec2(-radial.y, radial.x));
      float fan = exp(-9.0 * along * along) * smoothstep(0.34, 0.82, abs(dot(ray, radial)));
      vec3 sheen = mix(vec3(0.28, 0.22, 0.43), vec3(0.82, 0.85, 0.96), fan * fan);
      float grooves = smoothstep(7.2, 10.2, radius) * (1.0 - smoothstep(23.8, 26.3, radius));
      gl_FragColor.rgb += sheen * fan * grooves * (0.105 + 0.36 * ridge) * vinylGain * diffraction;
      #include <tonemapping_fragment>`,
    );
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.y = reflectorYOffset;
    reflector.renderOrder = 0;
    reflector.userData._cartRaveTextureSize = textureSize;
    // * Cart-first mirror: hide crowd/stadium/lasers for this pass only (no frame skip).
    installCheapMirrorPass(reflector, cartReflections);
    return reflector;
  }

  // * Reflector — always created so quality toggle can show/hide it without a world rebuild.
  const recordReflector = createRecordReflector(reflectorTextureSize);
  // * Visibility is re-applied from knobs in setReflectorVisible / rebuildForQualityChange;
  // * seed from knobs so Medium (reflector off, not Low) does not flash mirror-on.
  recordReflector.visible = getQualityKnobs().reflector;
  recordMesh.add(recordReflector);

  // * Vinyl detail layer ON the reflective floor — maps sell grooves without killing the
  // * mirror. Hidden in low-quality (solid floor carries maps). og: no clearcoat so this
  // * layer is dust/groove only; v2: Physical clearcoat sheen on top of the Reflector.
  const vinylDetailGeo = new THREE.RingGeometry(
    config.record.innerRadius,
    config.record.radius,
    128,
    1,
  );
  // A flat ring shows only one face to each camera, including the mirror.
  const vinylDetailMat = createPhysicalMaterial({
    map: vinylTex.map,
    normalMap: vinylTex.normalMap,
    normalScale: new THREE.Vector2(useOgFloor ? 0.45 : 0.7, useOgFloor ? 0.45 : 0.7),
    roughnessMap: vinylTex.roughnessMap,
    color: 0xffffff,
    roughness: useOgFloor ? 0.68 : 0.42,
    metalness: useOgFloor ? 0.35 : 0.55,
    clearcoat: useOgFloor ? 0 : 0.65,
    clearcoatRoughness: useOgFloor ? 1 : 0.14,
    transparent: true,
    opacity: useOgFloor ? 0.38 : 0.42,
    depthWrite: false,
    forceSinglePass: true,
    side: THREE.DoubleSide,
  });
  clampFloorEnv(vinylDetailMat);
  const vinylDetailMesh = new THREE.Mesh(vinylDetailGeo, vinylDetailMat);
  vinylDetailMesh.rotation.x = -Math.PI / 2;
  vinylDetailMesh.position.y = reflectorYOffset + 0.002;
  vinylDetailMesh.renderOrder = 1;
  vinylDetailMesh.visible = getQualityKnobs().reflector;
  vinylDetailMesh.userData.isVinylDetail = true;
  recordMesh.add(vinylDetailMesh);

  // A shadow-only light keeps the vinyl reflections and booth colors unchanged.
  // Reuse the detail ring so the mask ends at the spindle and outer rim.
  const shadowKey = new THREE.DirectionalLight(0xffffff, 0);
  shadowKey.position.set(-49, 53, 26);
  const shadows = arenaShadows("classicRecord", shadowKey, options);
  const shadowRing = new THREE.Mesh(vinylDetailGeo, new THREE.ShadowMaterial({
    opacity: 0.56,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -5,
  }));
  shadowRing.rotation.x = -Math.PI / 2;
  // Sit above the opaque depth-writing recordLabelMesh (+0.022) so cart shadows land across
  // the center label without clipping, while remaining below spindleRingMesh (+0.026).
  shadowRing.position.y = visualRecordTopY + 0.025;
  shadowRing.receiveShadow = true;
  shadowRing.renderOrder = 2;

  // * Solid opaque floor ring — covers the record surface when the Reflector is hidden
  // * (Low + Medium; QUALITY_KNOBS.*.reflector). Medium keeps postFx/bloom; a clearcoat-shiny
  // * solid floor was feeding the neon bloom bright-pass and washing the center label white
  // * (RECORD-MED-1: Medium label mean L≈198 vs High≈115 / Medium+nobloom≈114 on classic shot).
  // * Keep this stack matte enough to survive Medium bloom; Low has no composer so it only
  // * gains a slightly flatter vinyl read.
  const solidFloorGeo = new THREE.RingGeometry(
    config.record.innerRadius,
    config.record.radius,
    128,
    1,
  );
  const solidFloorMat = createPhysicalMaterial({
    map: vinylTex.map,
    normalMap: vinylTex.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: vinylTex.roughnessMap,
    // * Darker base than pure white: Medium bloom was lifting the solid plane (RECORD-MED-1).
    // * Keep metalness high enough that black vinyl still reads dark under fill lights.
    color: 0x6a6a72,
    roughness: 0.58,
    metalness: 0.32,
    clearcoat: 0.12,
    clearcoatRoughness: 0.5,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  // * Medium + Low use this opaque floor (reflector knob off on both tiers), so it needs
  // * the same IBL clamp as the reflective vinyl. Without it the shinier solid floor takes
  // * full-intensity env (~0.24 vs the reflective floor's ~0.06) and blows out — the
  // * "Medium/Low floor light is blown out" from the playtest report.
  clampFloorEnv(solidFloorMat);
  const recordSolidFloor = new THREE.Mesh(solidFloorGeo, solidFloorMat);
  recordSolidFloor.rotation.x = -Math.PI / 2;
  recordSolidFloor.position.y = reflectorYOffset;
  // * Knobs, not isLowQualityMode — Medium is not Low but still reflector-off.
  const reflectorOnAtBuild = getQualityKnobs().reflector;
  recordSolidFloor.visible = !reflectorOnAtBuild;
  recordSolidFloor.renderOrder = 0;
  recordSolidFloor.userData.isRecordSolidFloor = true;
  recordMesh.add(recordSolidFloor);
  lap("recordFloor");
  await yieldForPaint();
  pMark = pnow();

  function upgradeRecordReflector() {
    if (!recordReflector) return;
    if (recordReflector.userData._cartRaveTextureSize >= REFLECTOR_TEXTURE_SIZE_FULL) return;
    if (recordReflector.userData.resizeReflection) {
      recordReflector.userData.resizeReflection(Math.max(
        0.5,
        Math.min(0.85, (REFLECTOR_TEXTURE_SIZE_FULL / 1024) * 1.5),
      ));
      recordReflector.userData._cartRaveTextureSize = REFLECTOR_TEXTURE_SIZE_FULL;
      return;
    }
    // The idle upgrade can land while the mirror shader is linking.
    // Resize its target in place so the first draw uses that same program.
    recordReflector.getRenderTarget().setSize(REFLECTOR_TEXTURE_SIZE_FULL, REFLECTOR_TEXTURE_SIZE_FULL);
    recordReflector.userData._cartRaveTextureSize = REFLECTOR_TEXTURE_SIZE_FULL;
  }

  /**
   * Toggles the Reflector and solid-floor replacement for quality changes.
   * Call with `true` to show the reflective floor, `false` for the opaque solid-floor path
   * (Low + Medium). Also retunes the center label so it does not soft-blend over the solid
   * floor under Medium bloom (RECORD-MED-1).
   * @param {boolean} visible
   */
  function setReflectorVisible(visible) {
    if (recordReflector) recordReflector.visible = visible;
    if (visible) {
      const mirror = /** @type {THREE.ShaderMaterial} */ (recordReflector.material);
      mirror.uniforms.diffraction.value = Number(shaderTrial("vinyl"));
    }
    if (recordSolidFloor) recordSolidFloor.visible = !visible;
    if (vinylDetailMesh) vinylDetailMesh.visible = visible;
    // Toggle record material transparency to match.
    if (recordMat) {
      recordMat.transparent = visible;
      recordMat.opacity = visible ? recordBodyOpacityHigh : 1.0;
      recordMat.depthWrite = !visible;
      recordMat.needsUpdate = true;
    }
    // * Dim label/spindle only on solid+postFx (Medium). Low is solid without bloom.
    const solidBloom = !visible && getQualityKnobs().postFx;
    if (recordLabelMat) {
      // * Paper label stays an opaque alpha-cutout die-cut ring on every tier (R15).
      // * Never re-enable mirror bleed-through or lower floor overlays on quality toggles.
      recordLabelMat.transparent = false;
      recordLabelMat.alphaTest = 0.5;
      recordLabelMat.opacity = 1;
      recordLabelMat.depthWrite = true;
      recordLabelMat.color.setHex(solidBloom ? 0x9a9aa4 : 0xffffff);
      recordLabelMat.needsUpdate = true;
    }
    if (spindleRingMat) {
      spindleRingMat.emissiveIntensity = visible ? 1.35 : solidBloom ? 0.85 : 1.35;
      spindleRingMat.needsUpdate = true;
    }
  }

  // --- Record center label (branded vinyl label; material.color cycles tint) ---
  // * Single source of truth for the label ring. Both the canvas layout (labelInnerPx)
  // * and the RingGeometry below read these, so the drawn art and the mesh can never
  // * disagree about where the visible band starts. LABEL_RING_INNER_M is paired with the
  // * spindle ring's default outerRadius — changing it needs that checked too.
  const LABEL_RING_INNER_M = 3.7;
  const LABEL_RING_OUTER_M = 7.0;
  const recordLabelCanvas = document.createElement("canvas");
  recordLabelCanvas.width = 512;
  recordLabelCanvas.height = 512;
  const recordLabelCtx = recordLabelCanvas.getContext("2d");
  recordLabelCtx.clearRect(0, 0, 512, 512);

  const labelCx = 256;
  const labelCy = 256;
  const labelR = 256;

  // * The label mesh is an ANNULUS, not a disc — the middle of this record is the kill
  // * pit, so there is no centre to put a wordmark in. RingGeometry normalises UVs by the
  // * OUTER radius, so the ring's inner edge lands at canvas radius
  // * (inner / (2 * outer)) * width. Anything drawn inside that is NEVER RENDERED: the
  // * previous disc-style layout put the CART RAVE wordmark (max ~92px), its divider, the
  // * spindle-hole cut and grooves 1-3 of 7 in there, so the arena's namesake shipped as a
  // * blank tinted gradient. Derived from the same constants the geometry uses below —
  // * do not hardcode, or the two drift apart again.
  const labelInnerPx =
    (LABEL_RING_INNER_M / (2 * LABEL_RING_OUTER_M)) * recordLabelCanvas.width;

  // * Paper label body, feathered only at the outer 5% of each edge so the annulus reads
  // * as a printed ring with a clean die-cut margin. Interior alpha is 1.0: the material
  // * renders at opacity 1 and writes depth, so mirror clip-plane slices and lower floor
  // * overlays never bleed through the label. Base sRGB 214 (~0.68 linear) preserves the
  // * previous 0.72-opacity perceived paper brightness under the label tint cycle.
  const labelBodyGrad = recordLabelCtx.createRadialGradient(
    labelCx, labelCy, labelInnerPx,
    labelCx, labelCy, labelR,
  );
  labelBodyGrad.addColorStop(0, "rgba(214,214,214,0)");
  labelBodyGrad.addColorStop(0.05, "rgba(214,214,214,1)");
  labelBodyGrad.addColorStop(0.95, "rgba(214,214,214,1)");
  labelBodyGrad.addColorStop(1, "rgba(214,214,214,0)");
  recordLabelCtx.fillStyle = labelBodyGrad;
  recordLabelCtx.beginPath();
  recordLabelCtx.arc(labelCx, labelCy, labelR, 0, Math.PI * 2);
  recordLabelCtx.fill();

  // * Fine runout grooves — concentric hairlines in the INNER third of the visible band,
  // * where a real label's run-in grooves sit relative to its printing.
  recordLabelCtx.strokeStyle = "rgba(0,0,0,0.18)";
  recordLabelCtx.lineWidth = 1.2;
  const grooveInnerR = labelInnerPx + 8;
  const grooveOuterR = labelInnerPx + 38;
  for (let g = 0; g < 5; g += 1) {
    const gr = grooveInnerR + (g * (grooveOuterR - grooveInnerR)) / 4;
    recordLabelCtx.beginPath();
    recordLabelCtx.arc(labelCx, labelCy, gr, 0, Math.PI * 2);
    recordLabelCtx.stroke();
  }

  // * Outer pinstripe ring (classic vinyl label edge).
  recordLabelCtx.strokeStyle = "rgba(0,0,0,0.28)";
  recordLabelCtx.lineWidth = 3;
  recordLabelCtx.beginPath();
  recordLabelCtx.arc(labelCx, labelCy, labelR * 0.9, 0, Math.PI * 2);
  recordLabelCtx.stroke();
  recordLabelCtx.strokeStyle = "rgba(255,255,255,0.55)";
  recordLabelCtx.lineWidth = 1.5;
  recordLabelCtx.beginPath();
  recordLabelCtx.arc(labelCx, labelCy, labelR * 0.86, 0, Math.PI * 2);
  recordLabelCtx.stroke();

  // 5-point star path helper.
  const drawStar = (cx, cy, outerR, innerR, rotationRad) => {
    recordLabelCtx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = rotationRad + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outerR : innerR;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) recordLabelCtx.moveTo(x, y);
      else recordLabelCtx.lineTo(x, y);
    }
    recordLabelCtx.closePath();
    recordLabelCtx.fill();
  };

  /**
   * Draws text along a circular arc, one glyph at a time, centred on `centerAngle`.
   * A straight wordmark cannot work here — the printable area is an annulus, so the
   * brand has to follow the band the way real record labels do.
   *
   * @param {string} text
   * @param {number} radius Canvas px from label centre.
   * @param {number} centerAngle Radians; -PI/2 is canvas-up.
   * @param {number} tracking Extra px between glyph advances.
   */
  const drawArcText = (text, radius, centerAngle, tracking) => {
    const advances = Array.from(text, (ch) => recordLabelCtx.measureText(ch).width + tracking);
    const totalAngle = advances.reduce((sum, w) => sum + w, 0) / radius;
    let a = centerAngle - totalAngle / 2;
    for (let i = 0; i < text.length; i += 1) {
      const glyphAngle = advances[i] / radius;
      const mid = a + glyphAngle / 2;
      recordLabelCtx.save();
      recordLabelCtx.translate(labelCx + Math.cos(mid) * radius, labelCy + Math.sin(mid) * radius);
      // * +PI/2 stands each glyph up on the tangent, feet toward the centre.
      recordLabelCtx.rotate(mid + Math.PI / 2);
      recordLabelCtx.strokeText(text[i], 0, 0);
      recordLabelCtx.fillText(text[i], 0, 0);
      recordLabelCtx.restore();
      a += glyphAngle;
    }
  };

  // * Brand wordmark, curved along the band and printed TWICE at opposite ends. The
  // * record's visual spins, so two repetitions keep the name readable through most of
  // * the rotation instead of only when one side faces the camera.
  const labelTextR = 196;
  recordLabelCtx.save();
  recordLabelCtx.textAlign = "center";
  recordLabelCtx.textBaseline = "middle";
  recordLabelCtx.font = "bold 34px system-ui, Segoe UI, sans-serif";
  recordLabelCtx.lineWidth = 5;
  recordLabelCtx.strokeStyle = "rgba(0,0,0,0.45)";
  recordLabelCtx.fillStyle = "rgba(255,255,255,0.95)";
  drawArcText("CART RAVE", labelTextR, -Math.PI / 2, 3);
  drawArcText("CART RAVE", labelTextR, Math.PI / 2, 3);
  recordLabelCtx.font = "bold 15px system-ui, Segoe UI, sans-serif";
  recordLabelCtx.lineWidth = 2;
  recordLabelCtx.strokeStyle = "rgba(255,255,255,0.25)";
  recordLabelCtx.fillStyle = "rgba(0,0,0,0.58)";
  drawArcText("33 RPM", labelTextR, Math.PI * 0.75, 1.5);
  recordLabelCtx.restore();

  // * Two stars as separators in the wordmark ring, filling the gaps the text leaves.
  recordLabelCtx.fillStyle = "rgba(0,0,0,0.35)";
  const starOuter = labelR * 0.05;
  const starInner = starOuter * 0.42;
  for (let i = 0; i < 2; i += 1) {
    const a = i * Math.PI;
    const sx = labelCx + Math.cos(a) * labelTextR;
    const sy = labelCy + Math.sin(a) * labelTextR;
    drawStar(sx, sy, starOuter, starInner, a);
  }
  const labelWearRng = makeArenaRng(0x1abe1);
  const labelInnerSq = labelInnerPx * labelInnerPx;
  const labelRadialSpan = labelR * labelR - labelInnerSq;
  recordLabelCtx.save();
  recordLabelCtx.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 1200; i += 1) {
    const a = labelWearRng() * Math.PI * 2;
    const r = Math.sqrt(labelInnerSq + labelWearRng() * labelRadialSpan);
    recordLabelCtx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.12)" : "rgba(30,20,40,0.055)";
    recordLabelCtx.fillRect(
      labelCx + Math.cos(a) * r, labelCy + Math.sin(a) * r, 1 + labelWearRng() * 2.5, 1,
    );
  }
  recordLabelCtx.strokeStyle = "rgba(20,12,28,0.10)";
  for (let i = 0; i < 18; i += 1) {
    const r = labelInnerPx + labelWearRng() * (labelR - labelInnerPx);
    const a = labelWearRng() * Math.PI * 2;
    recordLabelCtx.lineWidth = 0.8 + labelWearRng() * 1.4;
    recordLabelCtx.beginPath();
    recordLabelCtx.arc(labelCx, labelCy, r, a, a + 0.025 + labelWearRng() * 0.09);
    recordLabelCtx.stroke();
  }
  recordLabelCtx.restore();

  // Reuse the same printing plate and distress on both sides.
  const plate = document.createElement("canvas");
  plate.width = plate.height = recordLabelCanvas.width;
  plate.getContext("2d").drawImage(recordLabelCanvas, 0, 0);
  recordLabelCtx.textAlign = "center";
  recordLabelCtx.textBaseline = "middle";
  recordLabelCtx.font = "bold 15px system-ui, Segoe UI, sans-serif";
  recordLabelCtx.lineWidth = 2;
  recordLabelCtx.strokeStyle = "rgba(255,255,255,0.25)";
  recordLabelCtx.fillStyle = "rgba(0,0,0,0.58)";
  drawArcText("SIDE B", labelTextR, -Math.PI / 4, 1.5);
  const back = buildPlatterBack(config.record.radius, config.record.innerRadius,
    LABEL_RING_OUTER_M, recordLabelCanvas, lowQ);
  back.position.y = -visualRecordTopY;
  recordMesh.add(back);
  registerMirrorExclude(back);
  recordLabelCtx.clearRect(0, 0, plate.width, plate.height);
  recordLabelCtx.drawImage(plate, 0, 0);
  drawArcText("SIDE A", labelTextR, -Math.PI / 4, 1.5);
  const recordLabelTex = new THREE.CanvasTexture(recordLabelCanvas);
  // Keep the print legible at shallow camera angles, like the adjoining vinyl.
  recordLabelTex.anisotropy = 4;
  recordLabelTex.needsUpdate = true;
  recordLabelTex.colorSpace = THREE.SRGBColorSpace;
  const recordLabelGeo = new THREE.RingGeometry(LABEL_RING_INNER_M, LABEL_RING_OUTER_M, 96);
  // * Label + spindle sit in the neon bloom bright-pass. Mirror path (High) has a dark
  // * Reflector underlayer; solid+postFx (Medium) does not — Medium's composer washed the
  // * brand label pure white (RECORD-MED-1: label mean L≈198 vs High≈115). Low is solid
  // * but composer-bypassed, so it keeps full label brightness.
  const labelKnobs = getQualityKnobs();
  const labelSolidBloom = !labelKnobs.reflector && labelKnobs.postFx;
  const recordLabelMat = new THREE.MeshBasicMaterial({
    map: recordLabelTex,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    transparent: false,
    alphaTest: 0.5,
    depthWrite: true,
    opacity: 1,
    blending: THREE.NormalBlending,
    color: labelSolidBloom ? 0x9a9aa4 : 0xffffff,
    forceSinglePass: true,
    side: THREE.DoubleSide,
  });
  recordLabelMat.depthTest = true;
  const recordLabelMesh = new THREE.Mesh(recordLabelGeo, recordLabelMat);
  recordLabelMesh.rotation.x = -Math.PI / 2;
  recordLabelMesh.position.y = visualRecordTopY + 0.022;
  recordLabelMesh.renderOrder = -1;
  recordMesh.add(recordLabelMesh);
  // * Never reflect the coplanar paper label into the floor mirror (prevents oblique
  // * clip-plane slicing from bleeding through the semi-transparent label at far angles).
  registerMirrorExclude(recordLabelMesh);

  // * Spindle ring — bright lip at the hole edge (config.surface.spindleRing; was dead).
  /** @type {THREE.Mesh | null} */
  let spindleRingMesh = null;
  /** @type {THREE.BufferGeometry | null} */
  let spindleRingGeo = null;
  /** @type {THREE.MeshPhysicalMaterial | null} */
  let spindleRingMat = null;
  const spindleCfg = config.record.surface?.spindleRing;
  if (spindleCfg?.enabled !== false) {
    const sInner = spindleCfg?.innerRadius ?? config.record.innerRadius * 0.91;
    const sOuter = spindleCfg?.outerRadius ?? 3.7;
    spindleRingGeo = new THREE.RingGeometry(sInner, sOuter, 64);
    // * toneMapped:false + emissive is a bloom bomb next to the label. Solid+postFx
    // * (Medium) has no dark Reflector under it — pull emissive down so the lip still reads
    // * pink without white-washing the label (RECORD-MED-1). Low has no bloom → full 1.35.
    const spindleKnobs = getQualityKnobs();
    const spindleSolidBloom = !spindleKnobs.reflector && spindleKnobs.postFx;
    // The white spindle washes out the WebGPU rim. Tint it with the same club pink.
    const spindleColor = getWebGpuTsl() ? config.record.rimColor : (spindleCfg?.color ?? 0xffffff);
    spindleRingMat = createPhysicalMaterial({
      color: spindleColor,
      emissive: spindleColor,
      emissiveIntensity: spindleSolidBloom ? 0.85 : 1.35,
      roughness: 0.35,
      metalness: 0.55,
      toneMapped: false,
    });
    spindleRingMesh = new THREE.Mesh(spindleRingGeo, spindleRingMat);
    spindleRingMesh.rotation.x = -Math.PI / 2;
    spindleRingMesh.position.y = visualRecordTopY + 0.026;
    spindleRingMesh.renderOrder = 0;
    recordMesh.add(spindleRingMesh);
    registerMirrorExclude(spindleRingMesh);
  }

  // The scuffs and grooves are flat, upward-facing decals. The reflected
  // camera only sees their culled backs. Keep the double-sided vinyl visible.
  const grooveResult = buildRecordSurfaceGrooves(recordMesh, config, visualRecordTopY);
  if (grooveResult) registerMirrorExclude(grooveResult.ringMesh);
  const raveDecor = buildDancefloorRaveDecor(recordMesh, config, visualRecordTopY);
  // * RAVE-WORLDWEAR-1: the floor wear goes into the SCENE at the record's height, not into the
  // * record — the record spins, and wear that spins with it crawls away from the carts that
  // * made it. The group carries the record's y offset so the marks sit on the same surface.
  if (raveDecor.wearGroup) {
    raveDecor.wearGroup.position.y = recordMesh.position.y;
    scene.add(raveDecor.wearGroup);
    registerMirrorExclude(raveDecor.wearGroup);
  }

  // Neon rim (visual only).
  // * Record neon rim — Physical emissive: emissiveIntensity 2.2, metalness 0, roughness 0.45
  const rimMat = createPhysicalMaterial({
    color: config.record.rimColor,
    emissive: config.record.rimColor,
    emissiveIntensity: 2.45,
    roughness: 0.4,
    metalness: 0.0,
    depthWrite: false,
    toneMapped: false,
  });
  // * Beveled ExtrudeGeometry extends past nominal outerRadius — inset torus (0.985*r) sits inside the floor mesh and
  // * disappears; place slightly outside the nominal edge (mirrors inner rim * 1.015) so the neon ring stays visible.
  const rimGeo = new THREE.TorusGeometry(config.record.radius * 1.015, 0.14, 10, 96);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.position.set(0, config.record.y + config.record.thickness / 2 + 0.02, 0);
  rimMesh.rotation.x = Math.PI / 2;
  scene.add(rimMesh);

  // * Secondary cyan edge ring — dual-tone rim reads more "club vinyl" than single magenta.
  const edgeRingGeo = new THREE.TorusGeometry(config.record.radius * 1.028, 0.055, 10, 96);
  const edgeRingMat = new THREE.MeshBasicMaterial({
    color: 0x22e6ff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const edgeRingMesh = new THREE.Mesh(edgeRingGeo, edgeRingMat);
  edgeRingMesh.position.set(0, config.record.y + config.record.thickness / 2 + 0.024, 0);
  edgeRingMesh.rotation.x = Math.PI / 2;
  scene.add(edgeRingMesh);

  // Inner neon rim (visual only): sells the hole edge.
  const innerRimGeo = new THREE.TorusGeometry(config.record.innerRadius * 1.02, 0.12, 10, 72);
  const innerRimMesh = new THREE.Mesh(innerRimGeo, rimMat);
  innerRimMesh.position.set(0, config.record.y + config.record.thickness / 2 + 0.03, 0);
  innerRimMesh.rotation.x = Math.PI / 2;
  scene.add(innerRimMesh);

  // * Extra hot-pink lip just outside the inner hole for a double-rim "portal" look.
  const innerEdgeGeo = new THREE.TorusGeometry(config.record.innerRadius * 1.055, 0.045, 8, 64);
  const innerEdgeMat = new THREE.MeshBasicMaterial({
    color: 0xffe53d,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const innerEdgeMesh = new THREE.Mesh(innerEdgeGeo, innerEdgeMat);
  innerEdgeMesh.position.set(0, config.record.y + config.record.thickness / 2 + 0.035, 0);
  innerEdgeMesh.rotation.x = Math.PI / 2;
  scene.add(innerEdgeMesh);

  lap("recordDress");
  await yieldForPaint();
  pMark = pnow();

  // Only the visible record spins. A kinematic floor adds lift and roll during rams.
  const recordBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, config.record.y, 0),
  );
  const yAxis = new THREE.Vector3(0, 1, 0);

  // * CART-POP-1: one annulus trimesh with FIX_INTERNAL_EDGES. The previous 16
  // * convex-hull wedges shared radial side faces; a supported cart at ~24 m/s
  // * took a tilted manifold (nY 0.80–0.89) and rose +4 vy (cap-394).
  const spec = getClassicRecordColliderSpec(config.record);
  const floorFlags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED;
  const floorDesc = RAPIER.ColliderDesc.trimesh(spec.vertices, spec.indices, floorFlags)
    .setFriction(spec.friction)
    .setRestitution(spec.restitution);
  const floorCollider = world.createCollider(floorDesc, recordBody);
  /** @type {number[]} */
  const recordColliderHandles = [floorCollider.handle];

  let recordPhysicsGeo = null;
  if (config.debug.arenaTrimesh) {
    recordPhysicsGeo = new THREE.BufferGeometry();
    recordPhysicsGeo.setAttribute("position", new THREE.Float32BufferAttribute(spec.vertices, 3));
    recordPhysicsGeo.setIndex(Array.from(spec.indices));
    recordPhysicsGeo.computeVertexNormals();
  }

  let debugMesh = null;
  let debugMat = null;
  if (config.debug.arenaTrimesh && recordPhysicsGeo) {
    debugMat = new THREE.MeshBasicMaterial({
      color: 0x00ff88,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      depthTest: false,
    });
    debugMesh = new THREE.Mesh(recordPhysicsGeo.clone(), debugMat);
    debugMesh.position.set(0, config.record.y, 0);
    scene.add(debugMesh);
  }

  lap("recordColliders");

  // DJ spawn booths (4x, N/S/E/W)
  const pit = getClassicPitWallSpec(config.record.radius);
  const { pitInnerRadius } = pit;
  const boothBuild = buildBooths(scene, world, config, boothNeonMeshes, boothColliderHandles, pitInnerRadius, options.detailedDeck);
  lap("booths");
  await yieldForPaint();
  pMark = pnow();

  // * 69.6m, not 600m. The fall kill fires at y=-30, the vertex gradient dies 32m below
  // * the rim, and the deepest thing anyone can touch is the backstop cap at y=-64 — so
  // * the old shaft spent ~530m below the last observable surface. The floor on this
  // * number is the backstop at pitWallPhysicsTopY (-64): its half-height is derived
  // * from this depth and goes NEGATIVE below 61m. 69.6 clears that and keeps the
  // * plating tile square at an integer V=8 (see buildPitSurfaceTextures).
  const pitWallDepth = 69.6;
  const pitWallTopY = -3;
  const pitWallCenterY = pitWallTopY - pitWallDepth / 2;
  // * Higher radial density so panel UVs + structural ribs land cleanly.
  const pitWallGeo = new THREE.CylinderGeometry(
    pitInnerRadius,
    pitInnerRadius,
    pitWallDepth,
    96,
    64,
    true,
  );
  {
    const pos = pitWallGeo.attributes.position;
    const pitWallColorArray = new Float32Array(pos.count * 3);
    // * Short falloff — black takes over higher in the shaft (creepier void read).
    const GRADIENT_DEPTH_M = 32;
    const TOP_R = 0.52;
    const TOP_G = 0.07;
    const TOP_B = 0.88;
    const RIM_BAND_CENTER = 0.05;
    const RIM_BAND_WIDTH = 1.5;

    for (let i = 0; i < pos.count; i += 1) {
      const localY = pos.getY(i);
      const worldY = localY + pitWallCenterY;
      const depthBelowRim = Math.max(0, pitWallTopY - worldY);
      const tLin = Math.max(0, Math.min(1, 1 - depthBelowRim / GRADIENT_DEPTH_M));
      const t = tLin * tLin * (3 - 2 * tLin);
      const eased = Math.pow(t, 1.65);
      const rimGlow = Math.exp(
        -Math.pow((depthBelowRim - RIM_BAND_CENTER) / RIM_BAND_WIDTH, 2),
      );
      // * Tiny azimuthal noise so the gradient isn't a perfect cartoon band.
      const ang = Math.atan2(pos.getZ(i), pos.getX(i));
      const grain = 0.92 + 0.08 * Math.sin(ang * 11.0 + localY * 0.07);

      pitWallColorArray[i * 3] = (TOP_R * eased + 0.14 * rimGlow) * grain;
      pitWallColorArray[i * 3 + 1] = (TOP_G * eased + 0.025 * rimGlow) * grain;
      pitWallColorArray[i * 3 + 2] = (TOP_B * eased + 0.2 * rimGlow) * grain;
    }
    pitWallGeo.setAttribute("color", new THREE.BufferAttribute(pitWallColorArray, 3));
  }

  const pitSurfaceTex = buildPitSurfaceTextures();
  const { map: bayMap, cabinets } = buildServiceBays(pitWallTopY, pitWallDepth, pitInnerRadius, lowQ);
  // * Reflective plated shaft — panel maps break up the smooth-tube silhouette;
  // * metal + clearcoat catch arena neon as warped reflections.
  // The wall, beams, ribs and pipes share a narrow band around the shaft.
  const pitTsl = getWebGpuTsl();
  const pitMaterial = (params) => pitTsl
    ? pitTsl.createPitMaterialTsl({ envMapIntensity: getMaterialEnvMapIntensity(), ...params }, pitInnerRadius)
    : createPhysicalMaterial(params);
  const pitWallMat = pitMaterial({
    color: 0xffffff,
    map: pitSurfaceTex.map,
    emissiveMap: bayMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.85,
    normalMap: pitSurfaceTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: pitSurfaceTex.roughnessMap,
    vertexColors: true,
    metalness: 0.9,
    roughness: 0.38,
    clearcoat: 0.45,
    clearcoatRoughness: 0.35,
    side: THREE.BackSide,
    fog: false,
  });
  pitWallMat.userData.envMapIntensityScale = 1.45;
  const pitWall = new THREE.Mesh(pitWallGeo, pitWallMat);
  pitWall.position.y = pitWallCenterY;
  pitWall.add(cabinets);
  // * ARENA-PERF-01: pitWall and all its shaft/haze children live at y <= -3 m (strictly below
  // * the y = +0.001 m floor Reflector plane), so excluding it from the mirror pass is pixel-identical.
  registerMirrorExclude(pitWall);
  scene.add(pitWall);
  lap("pitWall");
  await yieldForPaint();
  pMark = pnow();

  // * Structural detail in the lit throat (top ~45m) — ribs, ring beams, service
  // * pipes. Local Y: rim is at +pitWallDepth/2 on the centered cylinder mesh.
  const pitDetailMats = [];
  const pitDetailGeos = [];
  /** @type {THREE.Texture[]} */
  const pitDetailTextures = [];
  {
    // Extinguish the shaft details before the physics backstop comes into view.
    const fadeGeo = new THREE.CylinderGeometry(pitInnerRadius - 1, pitInnerRadius - 1, 48, 72, 24);
    const pos = fadeGeo.attributes.position;
    const rgba = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      rgba[4*i+3] = THREE.MathUtils.smoothstep(24 - pos.getY(i), 0, 23);
    }
    fadeGeo.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
    const fadeMat = new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    });
    const fade = new THREE.Mesh(fadeGeo, fadeMat);
    fade.position.y = -30 - pitWallCenterY;
    fade.renderOrder = 5;
    pitWall.add(fade);
    pitDetailGeos.push(fadeGeo);
    pitDetailMats.push(fadeMat);
    const rimLocalY = pitWallDepth * 0.5;
    const worldToLocalY = (worldY) => worldY - pitWallCenterY;

    // * Run-5 "purple light around the pit needs to be softened like the sundial":
    // * the haze discs and throat cylinder were flat-opacity surfaces whose geometry
    // * rims drew hard purple lines under ACES — the same failure the sundial cross
    // * had. Same cure (dabdb6b technique): canvas-gradient alpha that reaches 0
    // * before the geometry edge, with peak opacity nudged up since only the center
    // * hits full alpha now.
    const makePitFadeTex = (radial) => {
      const c = document.createElement("canvas");
      c.width = radial ? 128 : 2;
      c.height = 128;
      const g = staticTextureContext(c);
      if (g) {
        const grad = radial
          ? g.createRadialGradient(64, 64, 0, 64, 64, 64)
          : g.createLinearGradient(0, 0, 0, 128);
        if (radial) {
          grad.addColorStop(0, "rgba(255,255,255,1)");
          grad.addColorStop(0.62, "rgba(255,255,255,0.78)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
        } else {
          // * Symmetric so the cylinder's top AND bottom edges melt regardless of UV flip.
          grad.addColorStop(0, "rgba(255,255,255,0)");
          grad.addColorStop(0.45, "rgba(255,255,255,1)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
        }
        g.fillStyle = grad;
        g.fillRect(0, 0, c.width, c.height);
      }
      const tex = new THREE.CanvasTexture(c);
      pitDetailTextures.push(tex);
      return tex;
    };
    const hazeFadeTex = makePitFadeTex(true);
    const throatFadeTex = makePitFadeTex(false);

    // * RAVE-PIT-ALBEDO-1: the three pit structures had normal + roughness maps and no colour of
    // * their own, so 40 m of ribbing read as one flat purple in front of a wall that has an
    // * authored depth gradient. Albedo now comes from the same plated-steel canvas the wall
    // * uses — cloned so the ribs are not forced onto the wall's 8.7 m panel tiling — and a
    // * vertical value gradient is baked into the merged geometry (see bakeVerticalValueGradient).
    const ribTex = cloneTextureWithRepeat(pitSurfaceTex.map, 0.6, 5);
    pitDetailTextures.push(ribTex);
    const ribMat = pitMaterial({
      color: 0x8f7fbb, // lightened: the albedo map multiplies, so the authored purple must survive it
      map: ribTex,
      normalMap: pitSurfaceTex.normalMap,
      vertexColors: true,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: pitSurfaceTex.roughnessMap,
      metalness: 0.78,
      roughness: 0.48,
      side: THREE.DoubleSide,
      fog: false,
    });
    ribMat.userData.envMapIntensityScale = 1.2;
    pitDetailMats.push(ribMat);

    const ringBeamTex = cloneTextureWithRepeat(pitSurfaceTex.map, 28, 0.8);
    pitDetailTextures.push(ringBeamTex);
    const ringBeamMat = pitMaterial({
      color: 0x9a86c4,
      map: ringBeamTex,
      normalMap: pitSurfaceTex.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: pitSurfaceTex.roughnessMap,
      metalness: 0.82,
      roughness: 0.44,
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: false,
    });
    ringBeamMat.userData.envMapIntensityScale = 1.25;
    pitDetailMats.push(ringBeamMat);

    const pipeTex = cloneTextureWithRepeat(pitSurfaceTex.map, 1.6, 7);
    pitDetailTextures.push(pipeTex);
    const pipeMat = pitMaterial({
      color: 0x9b86b8,
      map: pipeTex,
      normalMap: pitSurfaceTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: pitSurfaceTex.roughnessMap,
      metalness: 0.82,
      roughness: 0.46,
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: false,
    });
    pipeMat.userData.envMapIntensityScale = 1.3;
    pitDetailMats.push(pipeMat);

    const pitDummy = new THREE.Object3D();

    // * Vertical flanged I-beam ribs — 16 instances in 1 InstancedMesh (was 16 draws).
    const RIB_COUNT = 16;
    const ribH = 42;
    const ribParts = [];
    const ribWeb = new THREE.BoxGeometry(0.42, ribH, 0.24);
    ribParts.push(ribWeb);
    const ribInnerFlange = new THREE.BoxGeometry(0.16, ribH, 0.52);
    ribInnerFlange.translate(-0.22, 0, 0);
    ribParts.push(ribInnerFlange);
    const ribTopCap = new THREE.BoxGeometry(0.7, 0.6, 0.64);
    ribTopCap.translate(-0.08, ribH * 0.5 - 0.3, 0);
    ribParts.push(ribTopCap);
    const ribGeo = BufferGeometryUtils.mergeGeometries(ribParts, false) ?? new THREE.BoxGeometry(0.55, ribH, 0.35);
    ribParts.forEach((g) => g.dispose());
    // * Top of the shaft catches the mouth glow; 40 m down there is nothing but fog.
    bakeVerticalValueGradient(ribGeo, 0x6a5a92, 0x120d1e);
    pitDetailGeos.push(ribGeo);

    const ribR = pitInnerRadius - 0.3;
    const pitRibMesh = new THREE.InstancedMesh(ribGeo, ribMat, RIB_COUNT);
    pitRibMesh.name = "classicPitRibs";
    pitRibMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (let i = 0; i < RIB_COUNT; i += 1) {
      const a = (i / RIB_COUNT) * Math.PI * 2;
      pitDummy.position.set(
        Math.cos(a) * ribR,
        rimLocalY - ribH * 0.5 - 0.8,
        Math.sin(a) * ribR,
      );
      pitDummy.rotation.set(0, -a, 0);
      pitDummy.scale.setScalar(1);
      pitDummy.updateMatrix();
      pitRibMesh.setMatrixAt(i, pitDummy.matrix);
    }
    pitRibMesh.instanceMatrix.needsUpdate = true;
    pitWall.add(pitRibMesh);

    // * Horizontal ring beams — 5 beams merged into 1 draw (was 5 draws).
    const ringBeamWorldYs = [-5.5, -11, -18, -27, -38];
    const ringBeamParts = [];
    for (let i = 0; i < ringBeamWorldYs.length; i += 1) {
      const tube = Math.max(0.11, 0.23 - i * 0.02);
      const rg = new THREE.TorusGeometry(pitInnerRadius - 0.2, tube, 6, 72);
      rg.rotateX(Math.PI / 2);
      rg.translate(0, worldToLocalY(ringBeamWorldYs[i]), 0);
      ringBeamParts.push(rg);
    }
    // Bolt the meter backs to the wall and run shallow cable loops
    // between ribs. Keep the curves behind the face of the steel.
    for (let i = 0; i < RIB_COUNT; i++) {
      const angle = (i + 0.5) * Math.PI / 8;
      const at = (offset, y) => {
        const r = pitInnerRadius - 0.28;
        return new THREE.Vector3(Math.cos(angle + offset) * r, worldToLocalY(y), Math.sin(angle + offset) * r);
      };
      const cable = new THREE.CatmullRomCurve3([
        at(-0.195, -3.94), at(-0.095, -4.42), at(0, i % 2 ? -5.17 : -4.81),
        at(0.095, -4.5), at(0.195, -3.94),
      ]);
      ringBeamParts.push(new THREE.TubeGeometry(cable, 12, 0.085, 5, false));
      if (i % 2 === 0) {
        for (const y of [-5.5, -11]) {
          const plate = new THREE.BoxGeometry(0.57, 1.04, 1.95);
          plate.translate(pitInnerRadius - 0.21, worldToLocalY(y + 0.55), 0).rotateY(-angle);
          ringBeamParts.push(plate);
        }
      }
    }
    const mergedRingBeams = BufferGeometryUtils.mergeGeometries(ringBeamParts, false);
    ringBeamParts.forEach((g) => g.dispose());
    if (mergedRingBeams) bakeVerticalValueGradient(mergedRingBeams, 0x6a5a92, 0x120d1e);
    if (mergedRingBeams) {
      pitDetailGeos.push(mergedRingBeams);
      const pitRingBeamMesh = new THREE.Mesh(mergedRingBeams, ringBeamMat);
      pitRingBeamMesh.name = "classicPitRingBeams";
      pitWall.add(pitRingBeamMesh);
    }

    // * Service pipes with top feed-in elbows & bolted ring-beam collars — 8 instances in 1 draw
    // * (was 16 draws + 8 per-loop stubGeo allocations).
    const PIPE_COUNT = 8;
    const pipeH = 36;
    const pipeTopLocalY = rimLocalY - 2.5;
    const pipeCenterLocalY = pipeTopLocalY - pipeH * 0.5;
    const pipeParts = [];
    const mainPipe = new THREE.CylinderGeometry(0.13, 0.13, pipeH, 10);
    pipeParts.push(mainPipe);
    const feedStub = new THREE.CylinderGeometry(0.11, 0.11, 1.35, 10);
    feedStub.rotateZ(Math.PI / 2);
    feedStub.translate(0.55, pipeH * 0.5, 0);
    pipeParts.push(feedStub);
    // * Bolted collar flanges at each ring-beam crossing along the pipe.
    for (let b = 0; b < ringBeamWorldYs.length; b += 1) {
      const collarY = worldToLocalY(ringBeamWorldYs[b]) - pipeCenterLocalY;
      if (Math.abs(collarY) > pipeH * 0.48) continue;
      const collar = new THREE.CylinderGeometry(0.21, 0.21, 0.28, 10);
      collar.translate(0, collarY, 0);
      pipeParts.push(collar);
    }
    const pipeAssemblyGeo = BufferGeometryUtils.mergeGeometries(pipeParts, false)
      ?? new THREE.CylinderGeometry(0.12, 0.12, pipeH, 10);
    pipeParts.forEach((g) => g.dispose());
    bakeVerticalValueGradient(pipeAssemblyGeo, 0x6a5a92, 0x120d1e);
    pitDetailGeos.push(pipeAssemblyGeo);

    const pipeR = pitInnerRadius - 0.45;
    const pitPipeMesh = new THREE.InstancedMesh(pipeAssemblyGeo, pipeMat, PIPE_COUNT);
    pitPipeMesh.name = "classicPitServicePipes";
    pitPipeMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (let i = 0; i < PIPE_COUNT; i += 1) {
      // Halfway between ribs in the bay opposite each meter.
      const a = ((i + 0.75) / PIPE_COUNT) * Math.PI * 2;
      pitDummy.position.set(
        Math.cos(a) * pipeR,
        pipeCenterLocalY,
        Math.sin(a) * pipeR,
      );
      pitDummy.rotation.set(0, -a, 0);
      pitDummy.scale.setScalar(1);
      pitDummy.updateMatrix();
      pitPipeMesh.setMatrixAt(i, pitDummy.matrix);
    }
    pitPipeMesh.instanceMatrix.needsUpdate = true;
    pitWall.add(pitPipeMesh);

    // * Neon glow rings — thinner accent on the structural ring beams.
    const glowRingDefs = [
      { worldY: -5.5, opacity: 0.34, color: 0xc43dff },
      { worldY: -11, opacity: 0.22, color: 0xa229e6 },
      { worldY: -18, opacity: 0.14, color: 0x22e6ff },
      { worldY: -27, opacity: 0.09, color: 0xa229e6 },
      { worldY: -38, opacity: 0.05, color: 0x6611aa },
    ];
    for (const def of glowRingDefs) {
      const ringGeo = new THREE.CylinderGeometry(
        pitInnerRadius - 0.12,
        pitInnerRadius - 0.12,
        0.42,
        64,
        1,
        true,
      );
      pitDetailGeos.push(ringGeo);
      const ringMat = new THREE.MeshBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: def.opacity,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      pitDetailMats.push(ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = worldToLocalY(def.worldY);
      pitWall.add(ring);
    }

    // * Layered void haze discs — stacked translucent planes sell infinite depth
    // * without more shaft geometry (cheaper than extra cylinder segments).
    const hazeDefs = [
      { worldY: -8, opacity: 0.13, scale: 0.92, color: 0x4a1480 },
      { worldY: -16, opacity: 0.18, scale: 0.86, color: 0x2a0a50 },
      { worldY: -28, opacity: 0.23, scale: 0.78, color: 0x120428 },
      { worldY: -42, opacity: 0.28, scale: 0.68, color: 0x080214 },
    ];
    const hazeGeo = new THREE.CircleGeometry(pitInnerRadius, 64);
    pitDetailGeos.push(hazeGeo);
    for (const def of hazeDefs) {
      const hazeMat = new THREE.MeshBasicMaterial({
        color: def.color,
        // * Radial alpha fade kills the 64-seg circle rim line (run-5); opacities
        // * bumped ~1.3× to keep the same perceived center density.
        map: hazeFadeTex,
        transparent: true,
        opacity: def.opacity,
        depthWrite: false,
        forceSinglePass: true,
        side: THREE.DoubleSide,
        fog: false,
        blending: THREE.NormalBlending,
      });
      pitDetailMats.push(hazeMat);
      const haze = new THREE.Mesh(hazeGeo, hazeMat);
      haze.rotation.x = -Math.PI / 2;
      haze.position.y = worldToLocalY(def.worldY);
      haze.scale.setScalar(def.scale);
      haze.renderOrder = -2;
      pitWall.add(haze);
    }

    // * Soft throat fog cylinder at the mouth — violet club haze just under the rim.
    {
      const throatH = 14;
      const throatGeo = new THREE.CylinderGeometry(
        pitInnerRadius * 0.98,
        pitInnerRadius * 0.92,
        throatH,
        48,
        1,
        true,
      );
      pitDetailGeos.push(throatGeo);
      const throatMat = new THREE.MeshBasicMaterial({
        color: 0x7a22cc,
        // * Vertical alpha fade melts the cylinder's hard top edge at the pit mouth
        // * (run-5) — the sundial horizon-haze treatment. Peak nudged 0.07 → 0.09.
        map: throatFadeTex,
        transparent: true,
        opacity: 0.09,
        blending: THREE.AdditiveBlending,
        forceSinglePass: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      pitDetailMats.push(throatMat);
      const throat = new THREE.Mesh(throatGeo, throatMat);
      throat.position.y = rimLocalY - throatH * 0.5 - 1.2;
      pitWall.add(throat);
    }

    // * Graphic-only club neon EQ / soundwave light panels — 16 instances across upper two
    // * ring beams in 1 InstancedMesh (zero text; replaces bare floating pink dashes).
    const markerTex = buildPitDepthMarkerTexture();
    pitDetailTextures.push(markerTex);
    const markerGeo = new THREE.PlaneGeometry(1.7, 0.85);
    pitDetailGeos.push(markerGeo);
    const markerMat = new THREE.MeshBasicMaterial({
      map: markerTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false,
    });
    pitDetailMats.push(markerMat);
    const markerRingYs = [-5.5, -11];
    const markersPerRing = 8;
    const pitMarkerMesh = new THREE.InstancedMesh(
      markerGeo,
      markerMat,
      markerRingYs.length * markersPerRing,
    );
    pitMarkerMesh.name = "classicPitDepthMarkers";
    pitMarkerMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    let mIdx = 0;
    const markerR = pitInnerRadius - 0.52;
    for (let r = 0; r < markerRingYs.length; r += 1) {
      const ly = worldToLocalY(markerRingYs[r]) + 0.55;
      for (let i = 0; i < markersPerRing; i += 1) {
        // Mid-bay, alternating with the service pipes.
        const a = ((i + 0.25) / markersPerRing) * Math.PI * 2;
        pitDummy.position.set(Math.cos(a) * markerR, ly, Math.sin(a) * markerR);
        pitDummy.lookAt(0, ly, 0);
        pitDummy.scale.setScalar(1);
        pitDummy.updateMatrix();
        pitMarkerMesh.setMatrixAt(mIdx, pitDummy.matrix);
        mIdx += 1;
      }
    }
    pitMarkerMesh.instanceMatrix.needsUpdate = true;
    pitWall.add(pitMarkerMesh);
  }

  // * Deep void uplight — magenta/violet from below so the shaft isn't pure black
  // * when carts fall; intensity low so it stays creepy, not rave-floor.
  const pitLightScale = 1.18;
  const pitUplight = new THREE.PointLight(0x9911ff, 42 * pitLightScale, 55, 2);
  pitUplight.position.set(0, -22, 0);
  scene.add(pitUplight);
  const pitRimFill = new THREE.PointLight(0x22e6ff, 18 * pitLightScale, 28, 2);
  pitRimFill.position.set(0, -4.5, 0);
  pitRimFill.userData.fixedRaveRadius = 0;
  scene.add(pitRimFill);

  // * Top cap sits below the drain throat (-61.5) so the solid cylinder never
  // * overlaps the funnel interior; it's the final bounce for corpses that fall
  // * through the throat.
  lap("pitDetail");
  await yieldForPaint();
  pMark = pnow();

  const pitWallPhysicsTopY = pit.bottomY;
  const pitWallPhysicsBottomY = pitWallCenterY - pitWallDepth / 2;
  const pitWallPhysicsHalfHeight = (pitWallPhysicsTopY - pitWallPhysicsBottomY) / 2;
  const pitWallPhysicsCenterY = (pitWallPhysicsTopY + pitWallPhysicsBottomY) / 2;
  const pitWallBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, pitWallPhysicsCenterY, 0),
  );
  // * Native cylinder collider — smooth wall, no tri-seam jitter. Solid, so the top
  // * cap doubles as the shaft floor for anything that clears the drain throat.
  const pitWallCollider = world.createCollider(
    RAPIER.ColliderDesc.cylinder(pitWallPhysicsHalfHeight, pitInnerRadius)
      .setFriction(0.2)
      .setRestitution(0.8),
    pitWallBody,
  );
  const pitWallColliderHandle = pitWallCollider.handle;

  // --- Shaft walls and containment lip share the same angle at every joint.
  // Low friction lets the cart fall after contact. Keep the cart's bounce cap.
  const shaftBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (let i = 0; i < pit.segments; i++) {
    const angle = (i / pit.segments) * Math.PI * 2;
    const quat = new THREE.Quaternion().setFromAxisAngle(yAxis, angle);
    const wallDesc = RAPIER.ColliderDesc.convexHull(pit.wallVertices)
      .setRotation(quat)
      .setFriction(0.05)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.6);
    const lipDesc = RAPIER.ColliderDesc.convexHull(pit.lipVertices)
      .setRotation(quat)
      .setFriction(0.02)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.5);
    boothColliderHandles.push(world.createCollider(wallDesc, shaftBody).handle);
    boothColliderHandles.push(world.createCollider(lipDesc, shaftBody).handle);
  }

  // * Shatter debris ricochets off the inside of the shaft wall (analytic,
  // * client-local) so explosion parts rain down the shaft instead of flying
  // * out through the visual wall.
  // * Keep the debris bounce at the visible wall.
  lap("pitColliders");
  setShatterEnvironment({ wallR: pitInnerRadius, topY: pit.jointY, arenaTheme: "classicRecord" });

  const sceneRoots = [
    recordMesh, rimMesh, edgeRingMesh, innerRimMesh, innerEdgeMesh, pitWall, spindleLight,
    pitUplight, pitRimFill,
    ...boothBuild.boothGroups,
    ...boothBuild.fogMeshes,
    ...(boothBuild.trussMeshes || []),
    recordSolidFloor,
  ];
  if (debugMesh) {
    sceneRoots.push(debugMesh);
  }
  // * The wear group is added to the SCENE (not the record), so it is not reachable from any
  // * other scene root — dispose() only removes sceneRoots entries, so it must be listed here.
  if (raveDecor.wearGroup) {
    sceneRoots.push(raveDecor.wearGroup);
  }

  /** @type {THREE.BufferGeometry[]} */
  const ownedGeometries = [
    recordGeo, recordLabelGeo, rimGeo, edgeRingGeo, innerRimGeo, innerEdgeGeo, pitWallGeo,
    solidFloorGeo, vinylDetailGeo,
    ...pitDetailGeos,
    ...raveDecor.geos,
    ...(boothBuild.chevronGeometries || []),
  ];
  if (recordPhysicsGeo) {
    ownedGeometries.push(recordPhysicsGeo);
  }
  if (grooveResult) {
    ownedGeometries.push(grooveResult.mergedGrooves);
  }
  if (spindleRingGeo) {
    ownedGeometries.push(spindleRingGeo);
  }

  const ownedMaterials = [
    recordMat, recordLabelMat, rimMat, edgeRingMat, innerEdgeMat, pitWallMat, solidFloorMat,
    vinylDetailMat,
    ...pitDetailMats,
    ...raveDecor.mats,
  ];
  if (grooveResult) {
    ownedMaterials.push(grooveResult.ringMat);
  }
  if (spindleRingMat) {
    ownedMaterials.push(spindleRingMat);
  }
  if (debugMat) {
    ownedMaterials.push(debugMat);
  }
  /** @type {THREE.Texture[]} */
  const ownedTextures = [
    pitSurfaceTex.map,
    bayMap,
    back.material.map,
    pitSurfaceTex.normalMap,
    pitSurfaceTex.roughnessMap,
    vinylTex.map,
    vinylTex.normalMap,
    vinylTex.roughnessMap,
    ...pitDetailTextures,
    ...raveDecor.textures,
  ];

  function disposeMaterial(material) {
    if (!material) return;
    if (Array.isArray(material)) {
      material.forEach(disposeMaterial);
      return;
    }
    if (typeof material.dispose === "function") material.dispose();
  }

  function dispose() {
    shadows.dispose();
    shadowKey.removeFromParent();
    shadowRing.removeFromParent();
    shadowRing.material.dispose();
    getWebGpuUltraFx()?.disposeCartRaveUltraFx();
    cartReflections.dispose();
    if (grooveResult) unregisterMirrorExclude(grooveResult.ringMesh);
    if (raveDecor.wearGroup) unregisterMirrorExclude(raveDecor.wearGroup);
    unregisterMirrorExclude(recordLabelMesh);
    unregisterMirrorExclude(back);
    unregisterMirrorExclude(spindleRingMesh);
    unregisterMirrorExclude(pitWall);
    const sharedGeos = new Set(boothBuild.sharedGeometries);
    const sharedMats = new Set(boothBuild.sharedMaterials);
    const ownedGeoSet = new Set(ownedGeometries);
    const ownedMatSet = new Set(ownedMaterials);

    for (const root of sceneRoots) {
      if (scene) scene.remove(root);
      root.traverse((child) => {
        if (!(child instanceof THREE.Mesh) && !(child instanceof THREE.Sprite)) return;
        const target = /** @type {THREE.Mesh | THREE.Sprite} */ (child);
        if (target.geometry && !sharedGeos.has(/** @type {any} */ (target.geometry)) && !ownedGeoSet.has(/** @type {any} */ (target.geometry))) {
          target.geometry.dispose();
        }
        const mats = Array.isArray(target.material) ? target.material : [target.material];
        mats.forEach((mat) => {
          if (mat && !sharedMats.has(/** @type {any} */ (mat)) && !ownedMatSet.has(/** @type {any} */ (mat))) disposeMaterial(mat);
        });
      });
    }

    if (scene && spindleLight) scene.remove(spindleLight);
    if (scene && pitUplight) scene.remove(pitUplight);
    if (scene && pitRimFill) scene.remove(pitRimFill);
    if (scene && boothNeonMeshes) {
      for (const mesh of boothNeonMeshes) {
        if (scene) scene.remove(mesh);
        if (mesh.parent) mesh.parent.remove(mesh);
      }
    }

    ownedGeometries.forEach((geo) => geo.dispose());
    ownedMaterials.forEach((mat) => disposeMaterial(mat));
    ownedTextures.forEach((tex) => tex.dispose());
    recordLabelTex.dispose();
    boothBuild.sharedGeometries.forEach((geo) => geo.dispose());
    boothBuild.sharedMaterials.forEach((item) => {
      // @ts-expect-error THREE duck-typing suppress
      if (item && item.isTexture) item.dispose();
      else disposeMaterial(item);
    });

    if (recordReflector) {
      if (typeof recordReflector.dispose === "function") {
        recordReflector.dispose();
      } else {
        // @ts-expect-error THREE duck-typing suppress
        if (recordReflector.renderTarget) {
          // @ts-expect-error THREE duck-typing suppress
          recordReflector.renderTarget.dispose();
        }
        if (recordReflector.material) {
          disposeMaterial(recordReflector.material);
        }
      }
      recordReflector.geometry?.dispose?.();
    }

    if (window.recordMesh === recordMesh) {
      window.recordMesh = undefined;
    }

    if (world && recordBody && world.getRigidBody(recordBody.handle)) world.removeRigidBody(recordBody);
    if (world && pitWallBody && world.getRigidBody(pitWallBody.handle)) world.removeRigidBody(pitWallBody);
    if (world && shaftBody && world.getRigidBody(shaftBody.handle)) world.removeRigidBody(shaftBody);
    setShatterEnvironment(null);
    if (world && boothBuild.boothBodies) {
      for (const body of boothBuild.boothBodies) {
        if (world.getRigidBody(body.handle)) {
          world.removeRigidBody(body);
        }
      }
    }

    config.fall.yThreshold = prevFallYThreshold;
  }

  const RIM_BASE_EMISSIVE = 2.2;
  const SPINDLE_RING_BASE_EMISSIVE = 1.35;

  /**
   * Per-frame Classic Record visual tick (booth fog, leader/KO rim + spindle).
   * @param {number} timeMs
   */
  function update(timeMs) {
    shadows.update();
    boothBuild.updateFog?.(timeMs);
    raveDecor.update?.(timeMs);
    if (recordReflector.visible) {
      const mirror = /** @type {THREE.ShaderMaterial} */ (recordReflector.material);
      mirror.uniforms.waveRadius.value = vinylWaveRadius(
        timeMs, reducedMotion?.matches, waveEnabled && settingsStore.getState().impactFlashesEnabled !== false,
      );
    }

    // * Ambient club pulse on dual rims (play-reactive leader/KO is disabled globally).
    const reactive = sampleArenaReactive(timeMs);
    if (spindleLight) {
      spindleLight.color.copy(reactive.accentColor);
      spindleLight.intensity = SPINDLE_LIGHT_BASE_INTENSITY * reactive.intensityMul;
    }
    if (rimMat && typeof rimMat.emissiveIntensity === "number") {
      // * Keep magenta rim identity; only breathe intensity with the ambient sample.
      rimMat.emissiveIntensity = RIM_BASE_EMISSIVE * (0.9 + 0.15 * Math.sin(timeMs * 0.002));
    }
    if (edgeRingMat && typeof edgeRingMat.opacity === "number") {
      edgeRingMat.opacity = 0.75 + 0.2 * Math.sin(timeMs * 0.0025 + 1.2);
    }
    if (innerEdgeMat && typeof innerEdgeMat.opacity === "number") {
      innerEdgeMat.opacity = 0.55 + 0.25 * Math.sin(timeMs * 0.003 + 0.4);
    }
    if (spindleRingMat && typeof spindleRingMat.emissiveIntensity === "number") {
      spindleRingMat.emissiveIntensity =
        SPINDLE_RING_BASE_EMISSIVE * (0.85 + 0.2 * Math.sin(timeMs * 0.0018));
    }
    // * Pit void breathe — subtle so falls feel alive without washing the shaft.
    if (pitUplight) {
      pitUplight.intensity = (36 + 12 * Math.sin(timeMs * 0.0011)) * pitLightScale;
    }
    if (pitRimFill) {
      pitRimFill.intensity = (14 + 6 * Math.sin(timeMs * 0.0014 + 1.0)) * pitLightScale;
    }
  }

  /**
   * PERF-PASS-1: drops the two pit fill lights at LOW. An invisible light leaves the render
   * list entirely, which is the point — it shortens the standard-material light loop in every
   * fragment shader, and that (not triangle count) is what the 08-04 sweep found to pay.
   *
   * `spindleLight` is deliberately untouched: Wyatt kept the record's pink/cyan accent as a
   * look-identity element. The `update` closure below writes these lights' *intensity* every
   * frame but never their visibility, so there is no fight.
   *
   * Safe to call repeatedly — main.js calls it after every level load and on every live tier
   * change (the `levelApplyQualityTier` hook).
   * @param {import("../utils/qualityTiers.js").QualityKnobs} knobs
   */
  function applyQualityTier(knobs) {
    shadows.applyQualityTier(knobs);
    shadowRing.visible = !!knobs.dynamicShadowSize;
    if (shadowKey.castShadow && !shadowKey.parent) {
      scene.add(shadowKey);
      recordMesh.add(shadowRing);
    } else if (!shadowKey.castShadow) {
      shadowKey.removeFromParent();
      shadowRing.removeFromParent();
    }
    const on = knobs.arenaFillLights;
    pitUplight.visible = on;
    pitRimFill.visible = on;

    // * Ablation LAST — same rule as effects.js. Without this, a live tier change re-shows
    // * the lights and silently un-ablates a ?ablate= session, which reads as "this cut is
    // * worthless" rather than "the probe was overwritten".
    // * `pitlights` = all three (swept 08-04: −2.88 ms); `pitfill` = the shipped two-light cut.
    applySceneAblation({
      pitlights: [spindleLight, pitUplight, pitRimFill],
      pitfill: [pitUplight, pitRimFill],
    });

    // * ?ablate=recordbody — PERF-PASS-1 Wave 5 probe. Prices the Low ship lever (record body
    // * Physical→Standard, dropping the clearcoat lobe on the largest screen-fill) WITHOUT hiding
    // * the floor, so the bracketed cell measures the real cut. Idempotent: swaps only while the
    // * body is still Physical, so a live tier re-apply cannot double-clone.
    const p = getDebugParams();
    const recordMat0 = recordMesh.material;
    if (
      p.ablate.has("recordbody") &&
      recordMat0 &&
      recordMat0.type === "MeshPhysicalMaterial"
    ) {
      recordMesh.material = new THREE.MeshStandardMaterial({
        color: recordMat0.color ?? 0x0c0818,
        map: recordMat0.map ?? null,
        roughnessMap: recordMat0.roughnessMap ?? null,
        roughness: recordMat0.roughness ?? 0.55,
        metalness: recordMat0.metalness ?? 0.25,
        transparent: false,
        depthWrite: true,
      });
    }
  }
  applyQualityTier(getQualityKnobs());
  getWebGpuUltraFx()?.initCartRaveUltraFx(scene);
  lap("qualityTier");
  if (perfOn) {
    const total = +Object.values(perfPhase).reduce((a, b) => a + b, 0).toFixed(1);
    // eslint-disable-next-line no-console
    console.log(`[perf] initArena total=${total}ms ${JSON.stringify(perfPhase)}`);
  }

  return {
    applyQualityTier,
    recordMesh,
    recordColliderHandles,
    pitWallColliderHandle,
    boothColliderHandles,
    bollardColliderHandles: [],
    boothNeonMeshes,
    spindleLight,
    pitInnerRadius,
    // @ts-expect-error THREE duck-typing suppress
    recordLabelMat,
    upgradeRecordReflector,
    setReflectorVisible,
    update,
    dispose,
  };
}
