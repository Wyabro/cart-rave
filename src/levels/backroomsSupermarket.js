// backroomsSupermarket.js — Backrooms Supermarket arena (reworked, liminal direction)
//
// A large, open square room dressed as classic "Backrooms" liminal space: yellowed
// wallpaper walls set far back, waxed industrial tile, concrete support pillars, a few
// aged store shelves, and a dropped ceiling lit by overhead fluorescent panels (several
// dead or dimmed). Four square voids near the corners drop straight into blackness, and a
// fully-enclosed black pit surrounds the play floor on all sides — both are fall-kill
// vectors that read as intentional darkness rather than a broken seam. Neon/rave dressing
// is stripped to almost nothing.
//
// The Backrooms level is self-contained: main.js disables the Classic space skybox /
// colored spotlights (sceneExtras) and hides the crowd / stage / lasers / billboard
// (effects) while this level is active, so no Classic Record elements bleed through.
//
// Returns the same level contract as initArena()/initClassicRecord() so main.js consumes
// it unchanged.

import * as THREE from "three";
import { isLiveQualityStep } from "../utils/qualityMode.js";
import { buildServiceStructure, buildServiceAtlas, shelfShipment, SHAFT_REVEAL } from "./storeService.js";
import { makeRng, buildStoreRoughness, buildBoothStagingAtlasTexture, storeCrateGeometry, remapGeometryUvV, shippingLabelGeometry } from "./storeStaging.js";
export { buildBoothStagingAtlasTexture };
import { buildStoreCartonMap, buildStoreTileTexture, createStoreEffects } from "./storeEffects.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { createPhysicalMaterial, getMaterialEnvMapIntensity, getWebGpuTsl } from "../scene.js";
import { createContactShadowBuilder } from "../contactShadows.js";
import { setShatterEnvironment } from "../cartShatter.js";
import { registerLevelLodNode } from "../utils/levelLod.js";
import { arenaShadows } from "./arenaShadows.js";
import { getQualityKnobs, QUALITY_KNOBS } from "../utils/qualityTiers.js";
import { loadStockBatches } from "./stockProps.js";

// ===== Tunable layout constants =====

// * Floor: large waxed tile play surface centered on the origin. The spawn booths
// * (SPAWN-BACKROOMS-2 ring 38.15m) sit on the floor lip; the back of each deck
// * hangs over the pit.
const ARENA_HALF = 38; // meters — floor half-extent (full square = 76 x 76)
const FLOOR_TOP_Y = 0; // meters — flat playing-surface height
const FLOOR_FRICTION = 0.55; // unitless — lower than Classic record; high friction catches trimesh seams
/** Play-quality floor visual grid (vertices ≈ cells+1 per axis, ~0.9m step). */
const FLOOR_GRID_CELLS_PLAY = 84;
/**
 * Menu-preview floor grid — ~½ the cells → ~¼ the vertices/faces. Physics uses
 * one hole-cut trimesh (not this grid), so preview LOD only affects visuals.
 */
const FLOOR_GRID_CELLS_PREVIEW = 44;
const FLOOR_UV_METRES = 3.0; // The tile map scales the original UVs to four metres per repeat.

// * Four square corner voids (interior fall hazards), inset from each corner.
const HOLE_SIZE = 8.5; // meters — square void side length
const HOLE_HALF = HOLE_SIZE / 2;
const HOLE_CENTER = 20; // meters — |x| and |z| of each void center
const HOLE_DEPTH = 26; // meters — shaft depth; bottoms out exactly at the PIT_FLOOR_Y backstop
// * Suction band width (meters) outside each void's floor lip — carts in it are pulled toward
// * the void (simulation.js applySquareHoleSuction). Also drives the danger-ring decal radius
// * and the NPC keep-out margins in aiHazards below. (playtest 2026-07-15)
const HOLE_SUCTION_BAND = 2.6;
// * STOREROOMS-NPC-SELFKO-2 L1: keep-out must sit past suction or bots self-feed the vortex.
// * half + NPC_AVOID_MARGIN (7.25) > half + suctionBand (6.85). Exported so the safety
// * test locks the live numbers instead of a fixture copy.
export const STOREROOMS_NPC_AVOID_MARGIN = 3.0;
// * Per-level fall KO depth (restored on dispose). Deep enough for a dramatic ~1.2s drop
// * down a shaft, still well inside scoring's 2.5s kill-attribution window.
const FALL_Y_THRESHOLD = -18;

const HOLE_CENTERS = [
  { x: HOLE_CENTER, z: HOLE_CENTER },
  { x: -HOLE_CENTER, z: HOLE_CENTER },
  { x: HOLE_CENTER, z: -HOLE_CENTER },
  { x: -HOLE_CENTER, z: -HOLE_CENTER },
];

// * Chamfered hazard lips — sloped convex-hull prisms (buildChamferColliders) slope carts
// * inward (holes) or outward (perimeter); the visual mesh renders the same surface.
const CHAMFER_DEPTH = 0.55; // meters — vertical drop across each lip band
const HOLE_CHAMFER_W = 1.05; // meters — inward ramp width around each square void
const OUTER_CHAMFER_W = 1.25; // meters — outward ramp width at the arena perimeter
const FLOOR_BOTTOM_Y = FLOOR_TOP_Y - CHAMFER_DEPTH;

// * Perimeter walls set well back from the floor so the room reads as open. The ring
// * between the floor edge and the walls is the surrounding pit (see buildPit).
const WALL_HALF = 56; // meters — inner wall face distance from origin
const WALL_SPAN = 124; // meters — wall length (overlaps corners)
const PIT_FLOOR_Y = -26; // meters — visual bottom of the surrounding void
const WALL_HEIGHT = 17; // meters — wall top (above dropped ceiling)
const WALL_BOTTOM_Y = PIT_FLOOR_Y; // meters — wallpaper extends to void floor
const CEILING_Y = 14.5; // meters — dropped-ceiling height
const WALL_DECOR_INSET = 0.1; // meters — shelves/pillars sit inside the inner wall face
// * Half-depth of the perimeter wall's physics slab. Shared with getBackroomsPitDressingSpec()
// * so the pit band knows where its outer boundary actually is (STORE-PIT-WEDGE-1).
const WALL_PHYSICS_HALF_DEPTH = 0.75; // meters

// * Pit: black void filling the gap between the floor edge and the far walls. Carts
// * rammed off the floor edge fall into it and respawn.

// * STORE-PLAT-WALL-1: thickness of the cliff skirt that drops from the floor edge to the pit
// * floor. Shared by the visual ring (buildPit → addCliffRing) and the collider ring
// * (getBackroomsPitWallSpec) so the two cannot drift apart — the whole bug was physics that
// * did not exist behind a wall the player could see.
const PIT_CLIFF_SKIRT_THICKNESS = 1.0; // meters

// * Kept for the level contract; consumed by scene extras / effects radii (those are
// * disabled for this level, but the value still feeds any startup-time placement).
const PIT_INNER_RADIUS = 66; // meters

// * Ceiling fixture grid — shared by buildCeiling() and floor light-pool baking.
const CEILING_FIXTURE_GRID = 5;
const CEILING_FIXTURE_SPAN = ARENA_HALF * 1.75; // meters
const CEILING_FIXTURE_Y = CEILING_Y - 0.22; // meters — troffer underside reference
const CEILING_PANEL_W = 4.5; // meters — fluorescent diffuser width along X
const CEILING_PANEL_H = 0.1; // meters — diffuser slab thickness
const CEILING_PANEL_D = 1.85; // meters — fluorescent diffuser depth along Z
const CEILING_GAP_SIZE = 1.9; // meters — missing acoustic tile opening width/depth
const CEILING_PLENUM_DEPTH = 1.35; // meters — recessed plenum pocket height above CEILING_Y
// * Hero light anchors (STORE-GFX-CEILING-1): every special light maps to a real fixture or gap.
const CENTER_FIXTURE_CELL = /** @type {const} */ ([2, 2]);
const HERO_BUZZ_CELL = /** @type {const} */ ([1, 3]);
const HERO_SICK_CELL = /** @type {const} */ ([3, 1]);
const HERO_COOL_GAP_INDEX = 2;
// * Missing-tile openings (world XZ). Floor drip stains bake under every entry.
const CEILING_GAP_SPOTS = [
  [-15, 24], [-24, 17], [-20, 9], [-6, 20], [10, -22], [26, -6], [4, 27.5],
];
const CEILING_SAG_SPOTS = [[-18, 13, 0.22], [8, 19, 0.16]];

// ===== Deterministic helpers =====

/**
 * Deterministic fluorescent state for grid cell (gx, gz). Matches buildCeiling().
 * @param {number} gx
 * @param {number} gz
 * @returns {"lit" | "dimA" | "dimB" | "dead"}
 */
function getFixtureState(gx, gz) {
  const h = (gx * 7 + gz * 13) % 20;
  if (gx <= 1 && gz >= 3) return "dead";
  if (h < 4) return "dead";
  if (h < 9) return h % 2 === 0 ? "dimA" : "dimB";
  return "lit";
}

/**
 * @param {number} gx
 * @param {number} gz
 * @returns {{ x: number, z: number }}
 */
function fixtureWorldXZ(gx, gz) {
  const span = CEILING_FIXTURE_SPAN;
  const grid = CEILING_FIXTURE_GRID;
  return {
    x: -span / 2 + (gx + 0.5) * (span / grid),
    z: -span / 2 + (gz + 0.5) * (span / grid),
  };
}

// ===== Procedural textures =====

/**
 * Worn commercial loop-pile carpet-TILE texture: a 2×2 block of 1.5 m broadloom carpet
 * tiles per repeat with subtle quarter-turn pile direction (90° alternating tufted loop
 * rows, high-frequency heathered nylon yarn speckle, soft butt-seamed joints instead of
 * ceramic grout, and zero repeating coffee rings). Deterministically seeded with makeRng.
 *
 * @returns {THREE.CanvasTexture}
 */
/**
 * Samples a deterministically seeded `n × n` periodic value-noise grid with smooth
 * cubic Hermite interpolation so textures tile seamlessly with zero moiré periodicity.
 *
 * @param {Float32Array} grid
 * @param {number} n Power-of-two grid dimension.
 * @param {number} u Normalized coordinate in `[0, 1)`.
 * @param {number} v Normalized coordinate in `[0, 1)`.
 * @returns {number} Value in `[-1, 1]`.
 */
function samplePeriodicNoise(grid, n, u, v) {
  const mask = n - 1;
  const x = u * n;
  const y = v * n;
  const x0 = Math.floor(x) & mask;
  const y0 = Math.floor(y) & mask;
  const x1 = (x0 + 1) & mask;
  const y1 = (y0 + 1) & mask;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = grid[y0 * n + x0];
  const b = grid[y0 * n + x1];
  const c = grid[y1 * n + x0];
  const d = grid[y1 * n + x1];
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

/**
 * Generates a seeded `n × n` grid of values in `[-1, 1]` for seamless FBM carpet pile.
 *
 * @param {number} n
 * @param {() => number} rng
 * @returns {Float32Array}
 */
function makeNoiseGrid(n, rng) {
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i += 1) g[i] = rng() * 2 - 1;
  return g;
}

/**
 * Seamless commercial broadloom carpet texture (Backrooms Level 0 style): coarse-to-medium
 * organic nap clouds, matted pile patches, and soft woven broadloom clusters (8+ texels wide)
 * with ZERO 1-pixel white noise or salt-and-pepper grain so it stays smooth and tactile
 * under the CRT/VHS scanline post-FX filter. Seeded with makeRng.
 *
 * @returns {THREE.CanvasTexture}
 */
export function buildCarpetTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xca29e701);

  const gNap = makeNoiseGrid(4, rng); // broad worn foot-traffic & vacuum nap clouds (~0.75 m)
  const gPile = makeNoiseGrid(16, rng); // medium matted carpet-pile patches (~19 cm)
  const gWeave = makeNoiseGrid(64, rng); // soft woven broadloom tuft clusters (~4.7 cm, 8 px wide)

  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Base sRGB calibrated for SRGBColorSpace parity with the arena's Rule 3 luma floor (~83 med).
  const baseR = 179;
  const baseG = 175;
  const baseB = 144;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;

      // Coarse-to-medium smooth FBM nap & woven pile (zero fine 1-px CRT-aliasing grain).
      const nap = samplePeriodicNoise(gNap, 4, u, v) * 10.5;
      const pile = samplePeriodicNoise(gPile, 16, u, v) * 7.8;
      const weave = samplePeriodicNoise(gWeave, 64, u, (v * 1.25) % 1) * 6.5;

      // Whisper-faint broadloom roll seam once per 3 m width (no square checkerboard).
      const rollSeam = x < 2 ? -4.0 : 0.0;

      const delta = nap + pile + weave + rollSeam;
      const warmShift = samplePeriodicNoise(gNap, 4, (u + 0.37) % 1, (v + 0.61) % 1) * 4.2;
      const o = (y * size + x) * 4;
      data[o] = Math.max(0, Math.min(255, Math.round(baseR + delta + warmShift)));
      data[o + 1] = Math.max(0, Math.min(255, Math.round(baseG + delta * 0.98 + warmShift * 0.5)));
      data[o + 2] = Math.max(0, Math.min(255, Math.round(baseB + delta * 0.85 - warmShift * 0.4)));
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Soft, broader woven broadloom pile dashes (low opacity, multi-pixel width — never noisy).
  for (let i = 0; i < 1400; i += 1) {
    const sx = rng() * size;
    const sy = rng() * size;
    const dark = rng() < 0.55;
    ctx.fillStyle = dark
      ? `rgba(92,86,60,${0.035 + rng() * 0.035})`
      : `rgba(232,226,192,${0.03 + rng() * 0.03})`;
    const len = 5 + rng() * 5;
    const thick = 2.2 + rng() * 1.0;
    const horiz = rng() < 0.65;
    ctx.fillRect(sx, sy, horiz ? len : thick, horiz ? thick : len);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Matching seamless tangent-space normal map for `buildCarpetTexture()`: encodes smooth
 * coarse-to-medium broadloom nap & woven pile undulations with ZERO per-pixel white noise
 * so overhead fluorescents sculpt soft velvety carpet relief cleanly under CRT/VHS filters.
 *
 * @returns {THREE.DataTexture}
 */
export function buildCarpetNormalTexture() {
  const size = 256;
  const rng = makeRng(0xca29e702);
  const gNap = makeNoiseGrid(8, rng);
  const gPile = makeNoiseGrid(32, rng);
  const gWeave = makeNoiseGrid(64, rng);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const nap = samplePeriodicNoise(gNap, 8, u, v) * 0.35;
      const pile = samplePeriodicNoise(gPile, 32, u, v) * 0.45;
      const weave = samplePeriodicNoise(gWeave, 64, u, (v * 1.25) % 1) * 0.48;
      heights[y * size + x] = nap + pile + weave;
    }
  }

  const rgba = new Uint8Array(size * size * 4);
  const strength = 1.6;
  for (let y = 0; y < size; y += 1) {
    const ym = (y - 1 + size) & (size - 1);
    const yp = (y + 1) & (size - 1);
    for (let x = 0; x < size; x += 1) {
      const xm = (x - 1 + size) & (size - 1);
      const xp = (x + 1) & (size - 1);
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(-dx, -dy, 1);
      const o = (y * size + x) * 4;
      rgba[o] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      rgba[o + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      rgba[o + 2] = Math.round(((invLen) * 0.5 + 0.5) * 255);
      rgba[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Classic Backrooms yellowed-wallpaper: de-latticed (repeating blotches and mid-air gravity
 * drips removed — large-scale grime and ceiling-down moisture fade are vertex-baked onto
 * each horizontally subdivided wall in buildWallpaperPlaneGeometry). Keeps crisp vintage
 * damask motif, vertical stripes, wallpaper roll seams, and paper fiber grain.
 *
 * @returns {THREE.CanvasTexture}
 */
function buildWallpaperTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xb4c4a001);

  // Albedo-calibrated for SRGBColorSpace parity with prior desaturated Backrooms yellow.
  ctx.fillStyle = "#d2c57e";
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical striped damask wallpaper bands.
  for (let x = 0; x < size; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? "rgba(132,114,48,0.06)" : "rgba(232,216,136,0.04)";
    ctx.fillRect(x, 0, 16, size);
  }

  // Low-frequency vintage damask / diamond-floral wallpaper motif.
  for (let y = 8; y < size; y += 16) {
    for (let x = 8; x < size; x += 16) {
      const ox = (Math.floor(y / 16) % 2) * 8;
      const px = x + ox;
      const pulse = 0.5 + 0.5 * Math.sin(px * 0.09) * Math.cos(y * 0.07);
      ctx.fillStyle = `rgba(116,96,36,${0.05 + pulse * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(px, y, 2.2 + pulse, 3.6 + pulse * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(196,174,84,${0.03 + pulse * 0.05})`;
      ctx.fillRect(px - 1, y - 4, 2, 8);
    }
  }

  // Subtle paper-fiber speckle (legitimately periodic micro-texture).
  for (let i = 0; i < 2400; i += 1) {
    const dark = rng() < 0.6;
    ctx.fillStyle = dark
      ? `rgba(82,68,26,${0.03 + rng() * 0.05})`
      : `rgba(238,224,150,${0.02 + rng() * 0.04})`;
    ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
  }

  // Vertical roll seams (~every 0.75–1.5 m at tileM = 6) with subtle peeled-edge highlight.
  for (let x = 0; x <= size; x += 64) {
    ctx.strokeStyle = "rgba(92,74,26,0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, size);
    ctx.stroke();
    ctx.strokeStyle = "rgba(224,206,120,0.11)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 2.5, 0);
    ctx.lineTo(x + 2.5, size);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(156,136,72,0.08)";
  ctx.lineWidth = 1;
  for (let y = 0; y <= size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(size, y + 0.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dropped-ceiling acoustic-tile texture with clean mineral-fiber pinhole texture, subtle
 * 2×2 tile tone variation, and crisp recessed T-bar grout lines. Repeating water rings are
 * intentionally omitted here (world-anchored leak stains are vertex-baked onto the
 * subdivided ceiling plane in buildStoreroomsCeilingGeometry so they never tile).
 *
 * @returns {THREE.CanvasTexture}
 */
function buildCeilingTexture() {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xce11a001);

  // Subtle tile-to-tile tonal variation across the 2×2 acoustic tiles (avoids sterile flatness).
  const tileTones = ["#d2ccb4", "#cbc5ad", "#cec8b0", "#c9c3aa"];
  for (let ty = 0; ty < 2; ty += 1) {
    for (let tx = 0; tx < 2; tx += 1) {
      ctx.fillStyle = tileTones[ty * 2 + tx];
      ctx.fillRect(tx * half, ty * half, half, half);
    }
  }

  // Acoustic mineral-fiber pinholes & short fissured worm-tracks.
  for (let i = 0; i < 2200; i += 1) {
    const px = rng() * size;
    const py = rng() * size;
    const dark = rng() < 0.72;
    ctx.fillStyle = dark
      ? `rgba(56,50,36,${0.05 + rng() * 0.08})`
      : `rgba(240,234,212,${0.03 + rng() * 0.04})`;
    const w = rng() < 0.14 ? 2.4 + rng() * 2.5 : 1.3;
    const h = rng() < 0.14 ? 1.2 : 1.3;
    ctx.fillRect(px, py, w, h);
  }

  // Soft edge-dust vignette inside each 1 m acoustic tile so T-bar recesses read cleanly.
  for (let ty = 0; ty < 2; ty += 1) {
    for (let tx = 0; tx < 2; tx += 1) {
      const x0 = tx * half;
      const y0 = ty * half;
      const g = ctx.createRadialGradient(
        x0 + half * 0.5, y0 + half * 0.5, half * 0.18,
        x0 + half * 0.5, y0 + half * 0.5, half * 0.78,
      );
      g.addColorStop(0, "rgba(255,250,234,0.03)");
      g.addColorStop(1, "rgba(48,42,30,0.09)");
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, half, half);
    }
  }

  // Recessed metallic T-bar grid + subtle highlight shoulder.
  ctx.strokeStyle = "rgba(54,48,36,0.72)";
  ctx.lineWidth = 3.5;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();

  ctx.strokeStyle = "rgba(232,224,200,0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(half + 2.5, 0);
  ctx.lineTo(half + 2.5, size);
  ctx.moveTo(0, half + 2.5);
  ctx.lineTo(size, half + 2.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seeded prismatic acrylic fluorescent-diffuser texture (256×128, matches the 4.5×1.85 m
 * troffer aspect). Twin internal tube luminance bands with aged cathode darkening at each
 * end, fine diamond prism ribs, dust/trapped-speck grime, and a dark troffer gasket edge.
 * Shared as `emissiveMap` on working/flickering panels and `map` on dead panels.
 *
 * @returns {THREE.CanvasTexture}
 */
export function buildFluorescentDiffuserTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xf100d1ff);

  // Mid-tone translucent aged acrylic lens base (dead panels stay readable, lit tubes pop).
  ctx.fillStyle = "#8a8576";
  ctx.fillRect(0, 0, w, h);

  // Twin internal fluorescent tube bands running along X (v ≈ 0.30 and 0.70).
  for (const cy of [h * 0.31, h * 0.69]) {
    const tubeGrad = ctx.createLinearGradient(0, cy - 26, 0, cy + 26);
    tubeGrad.addColorStop(0, "rgba(255,252,240,0)");
    tubeGrad.addColorStop(0.28, "rgba(246,240,220,0.48)");
    tubeGrad.addColorStop(0.5, "rgba(255,254,248,0.96)");
    tubeGrad.addColorStop(0.72, "rgba(246,240,220,0.48)");
    tubeGrad.addColorStop(1, "rgba(255,252,240,0)");
    ctx.fillStyle = tubeGrad;
    ctx.fillRect(0, cy - 26, w, 52);
  }

  // Aged cathode darkening near the left/right tombstones (classic failing fluorescent tell).
  const leftEnd = ctx.createLinearGradient(0, 0, 38, 0);
  leftEnd.addColorStop(0, "rgba(28,25,18,0.68)");
  leftEnd.addColorStop(0.55, "rgba(38,34,24,0.22)");
  leftEnd.addColorStop(1, "rgba(38,34,24,0)");
  ctx.fillStyle = leftEnd;
  ctx.fillRect(0, 0, 38, h);

  const rightEnd = ctx.createLinearGradient(w, 0, w - 38, 0);
  rightEnd.addColorStop(0, "rgba(28,25,18,0.68)");
  rightEnd.addColorStop(0.55, "rgba(38,34,24,0.22)");
  rightEnd.addColorStop(1, "rgba(38,34,24,0)");
  ctx.fillStyle = rightEnd;
  ctx.fillRect(w - 38, 0, 38, h);

  // Fine prismatic diamond lens ribs (crisp acrylic micro-texture).
  ctx.strokeStyle = "rgba(42,38,28,0.12)";
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }

  // Subtle trapped dust smudges & ballast age specks inside the diffuser tray.
  for (let i = 0; i < 16; i += 1) {
    const sx = 18 + rng() * (w - 36);
    const sy = 12 + rng() * (h - 24);
    const r = 4 + rng() * 14;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, "rgba(44,38,26,0.22)");
    g.addColorStop(1, "rgba(44,38,26,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 45; i += 1) {
    ctx.fillStyle = `rgba(26,22,16,${0.18 + rng() * 0.3})`;
    ctx.fillRect(10 + rng() * (w - 20), 8 + rng() * (h - 16), 1.4, 1.4);
  }

  // Dark perimeter gasket seating inside the troffer housing.
  ctx.strokeStyle = "rgba(22,20,16,0.85)";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cheap cardboard / carton face for crates and shelf boxes.
 * @param {"cardboard" | "carton"} kind
 * @returns {THREE.CanvasTexture}
 */
function buildPropSurfaceTexture(kind) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(kind === "cardboard" ? 0xca2db0a5 : 0xca27001);

  if (kind === "cardboard") {
    ctx.fillStyle = "#c4a06a";
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 3) {
      ctx.fillStyle = `rgba(80,55,25,${0.04 + rng() * 0.05})`;
      ctx.fillRect(x, 0, 1, size);
    }
    ctx.strokeStyle = "rgba(220,205,160,0.55)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.lineTo(size - 12, size - 12);
    ctx.moveTo(size - 12, 12);
    ctx.lineTo(12, size - 12);
    ctx.stroke();
    ctx.strokeStyle = "rgba(40,30,15,0.12)";
    ctx.lineWidth = 1;
    ctx.strokeRect(6, 6, size - 12, size - 12);
  } else {
    ctx.fillStyle = "#d8d0b8";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "rgba(40,45,55,0.14)";
    ctx.fillRect(14, 18, size - 28, size - 44);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(20, 26, size - 40, 14);
    for (let i = 0; i < 18; i += 1) {
      const w = 1 + (rng() > 0.6 ? 2 : 0);
      ctx.fillStyle = "rgba(20,20,22,0.35)";
      ctx.fillRect(22 + i * 5, size - 36, w, 16);
    }
    for (let i = 0; i < 40; i += 1) {
      ctx.fillStyle = `rgba(50,40,25,${0.05 + rng() * 0.08})`;
      ctx.fillRect(rng() * size, rng() < 0.5 ? 0 : size - 3, 3 + rng() * 6, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Furniture surface maps — worn oak wood, dusty upholstery fabric, scratched painted
 * cabinet steel, and stippled charcoal office plastic. Keeps the centerpiece pile tactile
 * and worn under the center ceiling fluorescent (`SRGBColorSpace`, `anisotropy = 4`).
 *
 * @param {"wood" | "fabric" | "metal" | "plastic"} kind
 * @returns {THREE.CanvasTexture}
 */
function buildFurnitureTexture(kind) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(
    kind === "wood" ? 0xf00d0001
      : kind === "fabric" ? 0xfab70001
        : kind === "metal" ? 0x7e7a1001
          : 0xda700001,
  );

  if (kind === "wood") {
    // Albedo-calibrated for SRGBColorSpace so oak desks stay warm and rich, never dark mud.
    ctx.fillStyle = "#a27d50";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 56; i += 1) {
      const y = rng() * size;
      const wobble = 4 + rng() * 10;
      ctx.strokeStyle = `rgba(${48 + rng() * 32},${32 + rng() * 20},${14},${0.08 + rng() * 0.13})`;
      ctx.lineWidth = 1 + rng() * 2.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 16) {
        ctx.lineTo(x, y + Math.sin(x * 0.04 + i) * wobble * 0.15);
      }
      ctx.stroke();
    }
    // Wood knots.
    for (let i = 0; i < 5; i += 1) {
      const sx = rng() * size;
      const sy = rng() * size;
      const r = 4 + rng() * 8;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, "rgba(52,34,14,0.38)");
      g.addColorStop(1, "rgba(52,34,14,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Office desk wear: faint coffee mug rings + pale surface scratches.
    for (let i = 0; i < 3; i += 1) {
      ctx.strokeStyle = "rgba(54,36,18,0.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(36 + rng() * (size - 72), 36 + rng() * (size - 72), 11 + rng() * 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 18; i += 1) {
      const sx = rng() * size;
      const sy = rng() * size;
      ctx.strokeStyle = "rgba(218,192,146,0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rng() - 0.5) * 32, sy + (rng() - 0.5) * 14);
      ctx.stroke();
    }
  } else if (kind === "fabric") {
    ctx.fillStyle = "#7e7164";
    ctx.fillRect(0, 0, size, size);
    // Cross-hatch upholstery weave.
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle = `rgba(24,20,16,${0.06 + (y % 6 === 0 ? 0.05 : 0)})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 3) {
      ctx.fillStyle = `rgba(34,28,22,${0.05 + (x % 6 === 0 ? 0.04 : 0)})`;
      ctx.fillRect(x, 0, 1, size);
    }
    // Pilling / wear flecks.
    for (let i = 0; i < 950; i += 1) {
      const v = 52 + Math.floor(rng() * 90);
      ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},${0.05 + rng() * 0.07})`;
      ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
    }
    // Soft cushion seam & edge wear bands.
    const band = ctx.createLinearGradient(0, 0, 0, size);
    band.addColorStop(0, "rgba(30,26,20,0.22)");
    band.addColorStop(0.16, "rgba(30,26,20,0)");
    band.addColorStop(0.84, "rgba(30,26,20,0)");
    band.addColorStop(1, "rgba(30,26,20,0.24)");
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, size, size);
  } else if (kind === "metal") {
    // Painted warehouse/office enamel steel — clean world-tileable wear without oversized corner rivets.
    ctx.fillStyle = "#92968e";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 1) {
      const a = 0.03 + rng() * 0.05;
      ctx.fillStyle = rng() < 0.5 ? `rgba(255,255,250,${a})` : `rgba(22,24,20,${a})`;
      ctx.fillRect(0, y, size, 1);
    }
    // Chipped paint flecks & handling scuffs.
    for (let i = 0; i < 36; i += 1) {
      const sx = rng() * size;
      const sy = rng() * size;
      const sw = 4 + rng() * 18;
      const sh = 1.5 + rng() * 3.5;
      ctx.fillStyle = rng() < 0.55
        ? `rgba(48,46,40,${0.12 + rng() * 0.14})`
        : `rgba(218,220,210,${0.08 + rng() * 0.1})`;
      ctx.fillRect(sx, sy, sw, sh);
    }
    // Faint vertical grime streaks.
    for (let i = 0; i < 12; i += 1) {
      const sx = rng() * size;
      const sy = rng() * size * 0.5;
      const len = 24 + rng() * 64;
      const g = ctx.createLinearGradient(sx, sy, sx, sy + len);
      g.addColorStop(0, "rgba(58,48,32,0.12)");
      g.addColorStop(1, "rgba(58,48,32,0)");
      ctx.fillStyle = g;
      ctx.fillRect(sx, sy, 3 + rng() * 5, len);
    }
  } else {
    // Charcoal office plastic / drawer fronts / CRT bezel — lifted out of crushed black so
    // filing-cabinet drawers and monitor housings remain clearly legible under the spotlight.
    ctx.fillStyle = "#5c5953";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 700; i += 1) {
      const bright = rng() < 0.5;
      ctx.fillStyle = bright
        ? `rgba(255,252,242,${0.02 + rng() * 0.04})`
        : `rgba(18,16,14,${0.03 + rng() * 0.05})`;
      ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
    }
    // Faint peeled asset-tag sticker ghost.
    ctx.fillStyle = "rgba(185,178,158,0.14)";
    ctx.fillRect(34, 42, 46, 20);
    ctx.strokeStyle = "rgba(28,26,22,0.22)";
    ctx.lineWidth = 1;
    ctx.strokeRect(34, 42, 46, 20);
    // Subtle molded edge highlight & bevel shadow.
    const edge = ctx.createLinearGradient(0, 0, size, size);
    edge.addColorStop(0, "rgba(255,252,242,0.08)");
    edge.addColorStop(0.5, "rgba(0,0,0,0)");
    edge.addColorStop(1, "rgba(0,0,0,0.22)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seeded dead 1990s CRT monitor glass texture: dark olive-grey phosphor tube face,
 * subtle inner tube vignette, faint phosphor scanlines, and dusty bezel corners.
 * @returns {THREE.CanvasTexture}
 */
function buildCrtScreenTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xc275c2ee);

  ctx.fillStyle = "#1c2420";
  ctx.fillRect(0, 0, size, size);

  // Subtle curved phosphor dome sheen in the center of the dead glass tube.
  const dome = ctx.createRadialGradient(
    size * 0.44, size * 0.40, 6,
    size * 0.5, size * 0.5, size * 0.62,
  );
  dome.addColorStop(0, "rgba(92,112,100,0.42)");
  dome.addColorStop(0.55, "rgba(42,54,48,0.22)");
  dome.addColorStop(1, "rgba(10,12,11,0.75)");
  ctx.fillStyle = dome;
  ctx.fillRect(0, 0, size, size);

  // Faint dead CRT horizontal scanline mask + corner dust specks.
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < size; y += 3) {
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 60; i += 1) {
    ctx.fillStyle = `rgba(170,165,148,${0.03 + rng() * 0.05})`;
    ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
  }

  // Dark inner glass recess bezel border.
  ctx.strokeStyle = "rgba(8,10,9,0.9)";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Painted wood for the shelf bays (STORE-PT-1). Replaces the old rack-steel map —
 * Wyatt's call: boards should read as painted warehouse wood, not detailed metal.
 * Authored at LOW spatial frequency: walls sit at 56 m, play floor ends at 38, so this
 * is never closer than ~18 m and fog has already eaten a quarter of it. Soft grain under
 * cream paint + light scuffs only; no punched slots, no rust bands. Tiles at 1 m square
 * via pushFadeBox's uvMeters. Separate from buildFurnitureTexture("wood") — that one is
 * raw brown prop-pile grain and must not be reused as-is for these boards.
 *
 * @returns {THREE.CanvasTexture}
 */
function buildShelfPaintedWoodTexture() {
  const size = 256;
  const rng = makeRng(0x5e1f5733);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Pale warehouse cream paint (albedo-calibrated for SRGBColorSpace parity).
  ctx.fillStyle = "#e4dcc6";
  ctx.fillRect(0, 0, size, size);

  // Soft horizontal grain under the paint — low contrast so it does not read as busy metal.
  for (let i = 0; i < 36; i += 1) {
    const y = rng() * size;
    const a = 0.03 + rng() * 0.06;
    ctx.strokeStyle = rng() < 0.5
      ? `rgba(90,72,48,${a})`
      : `rgba(255,250,238,${a})`;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 16) {
      ctx.lineTo(x, y + Math.sin(x * 0.035 + i) * (2 + rng() * 3));
    }
    ctx.stroke();
  }
  // Broad paint losses and handling streaks remain readable at driving distance.
  for (let i = 0; i < 16; i += 1) {
    const x = rng() * size, y = rng() * size;
    const w = 10 + rng() * 24, h = 5 + rng() * 12;
    ctx.fillStyle = `rgba(88,72,52,${0.20 + rng() * 0.16})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * 0.85, y + rng() * 2);
    ctx.lineTo(x + w, y + h * 0.65);
    ctx.lineTo(x + w * 0.55, y + h);
    ctx.lineTo(x - rng() * 2, y + h * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,250,238,0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  for (let i = 0; i < 12; i += 1) {
    ctx.fillStyle = `rgba(75,62,45,${0.09 + rng() * 0.08})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 14 + rng() * 38);
  }
  const edgeWear = ctx.createLinearGradient(0, 0, size, 0);
  edgeWear.addColorStop(0, "rgba(70,58,42,0.20)");
  edgeWear.addColorStop(0.05, "rgba(70,58,42,0)");
  edgeWear.addColorStop(0.95, "rgba(70,58,42,0)");
  edgeWear.addColorStop(1, "rgba(70,58,42,0.20)");
  ctx.fillStyle = edgeWear;
  ctx.fillRect(0, 0, size, size);

  // Light scuffs / edge wear — value only, no rust or chalk metal language.
  for (let i = 0; i < 18; i += 1) {
    const sx = 8 + rng() * (size - 16);
    const sy = 8 + rng() * (size - 16);
    const sw = 12 + rng() * 40;
    const sh = 2 + rng() * 5;
    ctx.fillStyle = `rgba(70,58,40,${0.04 + rng() * 0.07})`;
    ctx.fillRect(sx, sy, sw, sh);
  }
  for (let i = 0; i < 80; i += 1) {
    ctx.fillStyle = `rgba(50,42,30,${0.03 + rng() * 0.08})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * World-tileable poured-concrete pillar texture: aggregate pores, formwork pour seams,
 * and tie-rod dimples (removed the repeating base-dust gradient that used to band 4× up
 * the 43 m shaft). Consumed via `pushFadeBox(..., 2.0)` so pores never stretch vertically.
 *
 * @returns {THREE.CanvasTexture}
 */
function buildConcreteTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xc0ec2e7e);

  ctx.fillStyle = "#b4aea0";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i += 1) {
    const v = 76 + Math.floor(rng() * 58);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},${0.05 + rng() * 0.07})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }
  // Horizontal concrete formwork lift seams & tie-rod cone holes.
  for (let y = 44; y < size; y += 64) {
    ctx.strokeStyle = "rgba(44,40,32,0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rng() - 0.5) * 3);
    ctx.stroke();
    ctx.strokeStyle = "rgba(235,226,204,0.08)";
    ctx.beginPath();
    ctx.moveTo(0, y + 2);
    ctx.lineTo(size, y + 2);
    ctx.stroke();
    for (const tx of [48, 176]) {
      ctx.fillStyle = "rgba(38,34,26,0.28)";
      ctx.beginPath();
      ctx.arc(tx, y - 22, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seeded faded off-white warehouse signage & shelf-edge price channel atlas (512×128).
 * Strictly drab, low-contrast facility stencil ink — zero orange, zero neon, unlit.
 * - Top 75% (`v ∈ [0.28, 0.96]`): 4 quarter-width aisle bay placards (`A-01`, `B-04`, `C-02`, `D-07`).
 * - Bottom 25% (`v ∈ [0.04, 0.22]`): faded off-white shelf-edge ticket channel strip.
 *
 * @returns {THREE.CanvasTexture}
 */
export function buildBaySignageAtlasTexture() {
  const w = 512;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0x5169a6e1);

  // Top 96 px: 4 faded off-white metal bay placards (128 px each).
  const codes = ["A-01", "B-04", "C-02", "D-07"];
  for (let i = 0; i < 4; i += 1) {
    const x0 = i * 128;
    ctx.fillStyle = "#c8c2ae";
    ctx.fillRect(x0 + 2, 2, 124, 90);
    ctx.strokeStyle = "rgba(48,44,36,0.65)";
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + 6, 6, 116, 82);
    // Dark top header band + bold stencil bay code.
    ctx.fillStyle = "rgba(44,40,34,0.75)";
    ctx.fillRect(x0 + 10, 10, 108, 18);
    ctx.fillStyle = "rgba(218,212,194,0.82)";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText("STORAGE BAY", x0 + 64, 23);
    ctx.fillStyle = "rgba(38,34,28,0.82)";
    ctx.font = "bold 36px monospace";
    ctx.fillText(codes[i], x0 + 64, 68);
  }

  // Bottom 32 px: drab faded off-white shelf-edge price-channel ticket strip.
  ctx.fillStyle = "#cbc6b4";
  ctx.fillRect(0, 98, w, 30);
  for (let x = 8; x < w; x += 28) {
    ctx.fillStyle = "rgba(48,44,36,0.22)";
    ctx.fillRect(x, 104, 18, 10);
    ctx.fillStyle = "rgba(48,44,36,0.16)";
    ctx.fillRect(x, 117, 11, 5);
  }

  // Sun-bleached aging & grime wash across entire atlas so signage never reads as fresh markers.
  for (let i = 0; i < 180; i += 1) {
    ctx.fillStyle = `rgba(54,46,32,${0.06 + rng() * 0.12})`;
    ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 14, 1.5 + rng() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seeded faded "STAFF ONLY" transom placard for the lit Backrooms hallway doorway.
 * Unlit, drab, scuffed metal/plastic sign — zero neon.
 *
 * @returns {THREE.CanvasTexture}
 */
function buildStaffOnlySignTexture() {
  const w = 256;
  const h = 64;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0x57a44001);

  ctx.fillStyle = "#bfb8a2";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(44,40,34,0.78)";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = "rgba(38,34,28,0.84)";
  ctx.font = "bold 28px monospace";
  ctx.textAlign = "center";
  ctx.fillText("STAFF ONLY", w * 0.5, 42);
  for (let i = 0; i < 60; i += 1) {
    ctx.fillStyle = `rgba(52,44,30,${0.08 + rng() * 0.12})`;
    ctx.fillRect(rng() * w, rng() * h, 3 + rng() * 12, 2 + rng() * 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ===== Floor geometry (square voids cut from a shared trimesh) =====

/**
 * Chebyshev (L∞) distance from a point to the axis-aligned square centered at (cx, cz).
 *
 * @param {number} x World X.
 * @param {number} z World Z.
 * @param {number} cx Square center X.
 * @param {number} cz Square center Z.
 * @returns {number}
 */
function distToSquareHole(x, z, cx, cz) {
  return Math.max(Math.abs(x - cx), Math.abs(z - cz));
}

/**
 * @param {number} x World X.
 * @param {number} z World Z.
 * @returns {boolean} True when the point lies inside any open void (past the chamfer lip).
 */
function isInSquareHole(x, z) {
  for (const h of HOLE_CENTERS) {
    if (distToSquareHole(x, z, h.x, h.z) <= HOLE_HALF) return true;
  }
  return false;
}

/**
 * Distance from a point to the nearest arena edge along the square perimeter (L∞ metric).
 *
 * @param {number} x World X.
 * @param {number} z World Z.
 * @returns {number}
 */
function distToArenaEdge(x, z) {
  return Math.min(ARENA_HALF - Math.abs(x), ARENA_HALF - Math.abs(z));
}

/**
 * Computes the physics/visual floor height at (x, z), including chamfered hazard lips.
 * Returns null inside an open void where no collider surface exists.
 * Exported for tests (floor physics/visual lockstep invariant).
 *
 * @param {number} x World X.
 * @param {number} z World Z.
 * @returns {number|null}
 */
export function getFloorSurfaceY(x, z) {
  if (isInSquareHole(x, z)) return null;

  let y = FLOOR_TOP_Y;

  for (const h of HOLE_CENTERS) {
    const d = distToSquareHole(x, z, h.x, h.z);
    if (d < HOLE_HALF + HOLE_CHAMFER_W) {
      const t = (d - HOLE_HALF) / HOLE_CHAMFER_W;
      y = Math.min(y, FLOOR_BOTTOM_Y + t * (FLOOR_TOP_Y - FLOOR_BOTTOM_Y));
    }
  }

  const edgeDist = distToArenaEdge(x, z);
  if (edgeDist < OUTER_CHAMFER_W) {
    const t = Math.max(0, edgeDist) / OUTER_CHAMFER_W;
    y = Math.min(y, FLOOR_BOTTOM_Y + t * (FLOOR_TOP_Y - FLOOR_BOTTOM_Y));
  }

  return y;
}

/**
 * Returns 0–1 darkening for chamfer/hazard zones (0 = full tile, 1 = void lip).
 *
 * @param {number} x World X.
 * @param {number} z World Z.
 * @returns {number}
 */
function getChamferDarkenFactor(x, z) {
  let darken = 0;

  // Soft worn-dark approach rings widen the hazard read beyond the sharp chamfer band —
  // voids and the floor edge announce themselves from a distance instead of appearing
  // as an abrupt line.
  const HOLE_APPROACH_W = 2.6; // meters — from the void lip
  const EDGE_APPROACH_W = 3.4; // meters — from the floor edge

  for (const h of HOLE_CENTERS) {
    const d = distToSquareHole(x, z, h.x, h.z);
    if (d <= HOLE_HALF) return 1;
    if (d < HOLE_HALF + HOLE_CHAMFER_W) {
      const t = 1 - (d - HOLE_HALF) / HOLE_CHAMFER_W;
      darken = Math.max(darken, t);
    } else if (d < HOLE_HALF + HOLE_APPROACH_W) {
      const t = 1 - (d - HOLE_HALF - HOLE_CHAMFER_W) / (HOLE_APPROACH_W - HOLE_CHAMFER_W);
      darken = Math.max(darken, 0.28 * smooth01(t));
    }
  }

  const edgeDist = distToArenaEdge(x, z);
  if (edgeDist < OUTER_CHAMFER_W) {
    const t = 1 - Math.max(0, edgeDist) / OUTER_CHAMFER_W;
    darken = Math.max(darken, t);
  } else if (edgeDist < EDGE_APPROACH_W) {
    const t = 1 - (edgeDist - OUTER_CHAMFER_W) / (EDGE_APPROACH_W - OUTER_CHAMFER_W);
    darken = Math.max(darken, 0.3 * smooth01(t));
  }

  return darken;
}

/** Clamped smoothstep 0→1. */
function smooth01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Returns 0–1 traffic-wear factor at (x, z): worn walking lanes from each spawn booth
 * toward the center and a scuffed ring around the furniture-pile base — foot traffic
 * that no longer happens. Deterministic (baked into vertex colors on all clients).
 *
 * @param {number} x World X.
 * @param {number} z World Z.
 * @returns {number}
 */
function getTrafficWearFactor(x, z) {
  // Booth approach lanes run along both axes (booths sit on ±X/±Z at ~38.15m).
  const lane = (along, across) => {
    if (along < 7 || along > 38.5) return 0;
    const width = 1 - smooth01((across - 1.1) / 1.5);
    const ends = Math.min(smooth01((along - 7) / 3), smooth01((38.5 - along) / 3));
    return width * ends;
  };
  let wear = Math.max(lane(Math.abs(x), Math.abs(z)), lane(Math.abs(z), Math.abs(x)));

  // Scuffed ring where the pile gets circled.
  const r = Math.hypot(x, z);
  wear = Math.max(wear, 1 - Math.min(1, Math.abs(r - 5.5) / 1.4));

  return wear;
}

/**
 * Ceiling-gap drip stains on the tile (0–1). Continues the water-damage story from
 * missing acoustic tiles down onto the play surface.
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function getCeilingDripFactor(x, z) {
  let best = 0;
  for (const [gx, gz] of CEILING_GAP_SPOTS) {
    const d = Math.hypot(x - gx, z - gz);
    // Soft blotch ~1.8m radius + faint elongated trail toward +X (gravity smear).
    const blotch = 1 - smooth01(d / 1.85);
    const trail = 1 - smooth01(Math.hypot(x - gx - 0.9, z - gz) / 2.4);
    best = Math.max(best, blotch, trail * 0.55);
  }
  for (const [sx, sz] of CEILING_SAG_SPOTS) {
    const d = Math.hypot(x - sx, z - sz);
    best = Math.max(best, (1 - smooth01(d / 1.4)) * 0.65);
  }
  return best;
}

/**
 * Soft fluorescent wash under lit/dim ceiling fixtures (0–1 brighten).
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function getLightPoolFactor(x, z) {
  let best = 0;
  for (let gx = 0; gx < CEILING_FIXTURE_GRID; gx += 1) {
    for (let gz = 0; gz < CEILING_FIXTURE_GRID; gz += 1) {
      const state = getFixtureState(gx, gz);
      if (state === "dead") continue;
      const { x: fx, z: fz } = fixtureWorldXZ(gx, gz);
      const d = Math.hypot(x - fx, z - fz);
      const radius = state === "lit" ? 5.8 : 4.2;
      const strength = state === "lit" ? 1 : 0.45;
      best = Math.max(best, (1 - smooth01(d / radius)) * strength);
    }
  }
  return best;
}

/**
 * Extra darkening under the dead fluorescent quadrant (−X / +Z).
 *
 * @param {number} x
 * @param {number} z
 * @returns {number} 0–1
 */
function getDeadZoneDarken(x, z) {
  // Approximate footprint of gx≤1, gz≥3 cells on the fixture grid.
  const nx = smooth01((-x - 4) / 18); // stronger toward −X
  const pz = smooth01((z - 4) / 18); // stronger toward +Z
  return nx * pz;
}

/**
 * Dark scuff rings approaching each corner void (0–1) — visual hazard telegraph + floor story.
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function getHoleApproachScuff(x, z) {
  let best = 0;
  for (const h of HOLE_CENTERS) {
    // * STORE-EDGE-1: Chebyshev, matching the square voids — `Math.hypot` drew a CIRCULAR ring
    // * around a SQUARE hole, so it hugged the four corners and bowed ~2.2 m off each face
    // * midpoint. Same metric the floor, the collider and the suction band already use.
    const d = distToSquareHole(x, z, h.x, h.z);
    // Soft annulus just outside the hole lip.
    const ring = 1 - smooth01(Math.abs(d - (HOLE_HALF + 2.2)) / 1.6);
    const near = 1 - smooth01((d - HOLE_HALF) / 3.5);
    best = Math.max(best, ring * 0.85, near * 0.35);
  }
  return best;
}

/**
 * The exposed slab edge — the thing every floor that ENDS has and this one did not: a section
 * of slab below the tile lip, a dark tile-backing line along its top, and therefore a hard
 * horizontal line at the exact commit point. Built for the perimeter and for all four void
 * mouths (20 faces total), with world-scaled UVs so the concrete tiles at the same 2 m as the
 * pillars. Both bands are inset 0.02 m toward the void so neither goes coplanar with the pit
 * cliff, which starts at the same `FLOOR_BOTTOM_Y` and is drawn in near-black.
 *
 * Returns two merged geometries (concrete band + backing line) so each keeps its own material.
 *
 * @returns {{ band: THREE.BufferGeometry, backing: THREE.BufferGeometry }}
 */
export function buildFloorSlabEdgeGeometry() {
  const BAND_H = 0.12; // meters of slab section visible below the chamfer lip
  const BACKING_H = 0.035; // dark tile-backing line along its top
  const INSET = 0.02; // meters toward the void, off the pit cliff plane
  const UV_METERS = 2.0; // matches CONCRETE_UV_METERS on the pillars
  const topY = FLOOR_BOTTOM_Y;
  const bottomY = topY - BAND_H;

  /** @type {number[]} */ const bandPos = [];
  /** @type {number[]} */ const bandUv = [];
  /** @type {number[]} */ const bandIdx = [];
  /** @type {number[]} */ const backPos = [];
  /** @type {number[]} */ const backUv = [];
  /** @type {number[]} */ const backIdx = [];

  /**
   * One vertical face from (x0,z0) to (x1,z1), wound so its front normal points at the void.
   *
   * @param {number} x0
   * @param {number} z0
   * @param {number} x1
   * @param {number} z1
   */
  const pushFace = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const u = len / UV_METERS;
    const v = BAND_H / UV_METERS;
    let base = bandPos.length / 3;
    bandPos.push(x0, topY, z0, x1, topY, z1, x1, bottomY, z1, x0, bottomY, z0);
    bandUv.push(0, 1, u, 1, u, 1 - v, 0, 1 - v);
    bandIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);

    // Backing line, offset 6 mm along the face's own normal so it never fights the band it
    // caps. A perpendicular, not a scale about the origin — that would have pushed the void
    // mouths the wrong way and left the perimeter bands splayed.
    const nx = ((z1 - z0) / len) * 0.006;
    const nz = (-(x1 - x0) / len) * 0.006;
    base = backPos.length / 3;
    backPos.push(
      x0 + nx, topY + 0.002, z0 + nz,
      x1 + nx, topY + 0.002, z1 + nz,
      x1 + nx, topY - BACKING_H, z1 + nz,
      x0 + nx, topY - BACKING_H, z0 + nz,
    );
    backUv.push(0, 1, len / UV_METERS, 1, len / UV_METERS, 0, 0, 0);
    backIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const A = ARENA_HALF - INSET;
  // Perimeter: four sides, each spanning the full floor edge.
  pushFace(-A, A, A, A);
  pushFace(A, A, A, -A);
  pushFace(A, -A, -A, -A);
  pushFace(-A, -A, -A, A);

  // Void mouths: each square hole's four inner faces, sunk into the shaft.
  for (const h of HOLE_CENTERS) {
    const e = HOLE_HALF - INSET;
    pushFace(h.x - e, h.z - e, h.x + e, h.z - e);
    pushFace(h.x + e, h.z - e, h.x + e, h.z + e);
    pushFace(h.x + e, h.z + e, h.x - e, h.z + e);
    pushFace(h.x - e, h.z + e, h.x - e, h.z - e);
  }

  const build = (pos, uv, idx) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  return { band: build(bandPos, bandUv, bandIdx), backing: build(backPos, backUv, backIdx) };
}

/**
 * Builds the square floor visual mesh (physics uses one hole-cut trimesh).
 * Square corner voids have inward-sloping chamfer lips; the perimeter has an
 * outward-sloping drop-off. Open void vertices are omitted so the mesh matches kill zones.
 *
 * @param {number} [cells=FLOOR_GRID_CELLS_PLAY] Grid resolution per axis.
 * @returns {THREE.BufferGeometry}
 */
function buildFloorGeometry(cells = FLOOR_GRID_CELLS_PLAY) {
  const verts = cells + 1;
  const step = (ARENA_HALF * 2) / cells;

  const positions = new Float32Array(verts * verts * 3);
  const uvs = new Float32Array(verts * verts * 2);
  const colors = new Float32Array(verts * verts * 3);
  const inVoid = new Uint8Array(verts * verts);

  // Cooler khaki tile tint (cart neon contrast) lerped toward worn concrete at hazard lips.
  // Kept dim so ceiling spots don't read as a glowing floor at close range.
  const baseR = 0.76;
  const baseG = 0.74;
  const baseB = 0.64;
  const lipR = 0.2;
  const lipG = 0.19;
  const lipB = 0.16;

  for (let j = 0; j <= cells; j += 1) {
    const gz = -ARENA_HALF + j * step;
    for (let i = 0; i <= cells; i += 1) {
      const gx = -ARENA_HALF + i * step;
      // * Snap vertices near a void boundary onto the exact hole edge (uniform Chebyshev
      // * scaling maps a point onto the square) so the opening is a crisp 8.5m square
      // * instead of a ragged grid-step outline with black bleeding past it.
      let x = gx;
      let z = gz;
      for (const h of HOLE_CENTERS) {
        const d = distToSquareHole(gx, gz, h.x, h.z);
        if (d > 0.001 && Math.abs(d - HOLE_HALF) < step * 0.75) {
          const k = (HOLE_HALF + 0.001) / d;
          x = h.x + (gx - h.x) * k;
          z = h.z + (gz - h.z) * k;
          break;
        }
      }
      const idx = j * verts + i;
      const surfaceY = getFloorSurfaceY(x, z);
      inVoid[idx] = surfaceY === null ? 1 : 0;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = surfaceY ?? FLOOR_BOTTOM_Y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = x / FLOOR_UV_METRES;
      uvs[idx * 2 + 1] = z / FLOOR_UV_METRES;
      const darken = getChamferDarkenFactor(x, z);
      // Traffic wear + ceiling drip + dead-zone murk + hole-approach scuffs, then light-pool lift.
      const wearMul = 1 - 0.14 * getTrafficWearFactor(x, z);
      const drip = getCeilingDripFactor(x, z);
      const dead = getDeadZoneDarken(x, z);
      const pool = getLightPoolFactor(x, z);
      const holeApproach = getHoleApproachScuff(x, z);
      const dripMul = 1 - 0.28 * drip;
      const deadMul = 1 - 0.14 * dead;
      // * STORE-EDGE-1: 0.12 was authored at the visibility threshold — a 0.12 × 0.85 peak is
      // * ~10% darkening on a tile whose own bake already spans 14% wear + 28% drip. At 0.3
      // * the approach ring is a read, not a rumour, and it is the band that warns a player the
      // * floor is about to stop.
      const scuffMul = 1 - 0.3 * holeApproach;
      // Leave the outer aisles alone. Deepen the gaps between the center fluorescents.
      const center = 1 - smooth01(Math.hypot(x, z) / 14);
      const poolMul = 1 + 0.09 * pool + center * (0.68 * pool - 0.24);
      const mul = wearMul * dripMul * deadMul * scuffMul * poolMul;
      // * Slight cool bias in light pools so warm carts get a cooler ground plate under them.
      colors[idx * 3] = (baseR * mul * (1 - 0.03 * pool)) * (1 - darken) + lipR * darken;
      colors[idx * 3 + 1] = (baseG * mul) * (1 - darken) + lipG * darken;
      colors[idx * 3 + 2] = (baseB * mul * (1 + 0.04 * pool)) * (1 - darken) + lipB * darken;
    }
  }

  const indices = [];
  for (let j = 0; j < cells; j += 1) {
    for (let i = 0; i < cells; i += 1) {
      const a = j * verts + i;
      const b = j * verts + (i + 1);
      const c = (j + 1) * verts + i;
      const d = (j + 1) * verts + (i + 1);
      // * Drop any quad touching an open void so carts fall straight through.
      if (inVoid[a] || inVoid[b] || inVoid[c] || inVoid[d]) continue;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ===== Floor physics layout (shared by collider construction and tests) =====

// * Hull tops meet the flat floor this far below its top face — a step small
// * enough to never catch a cart, large enough to avoid coplanar-face contact jitter.
const CHAMFER_TUCK = 0.02;
/** Flat-floor prism thickness. Same occupancy as the old 9 cuboid slices (half 0.3). */
const FLOOR_COLLIDER_THICKNESS = 0.6;

/**
 * The 9 flat floor slices as axis-aligned rects (half-extents + centers). These are the
 * 2D union of the one floor trimesh, not separate colliders. The flat floor stops where
 * the sloped chamfer lips begin; the lips are covered by the convex-hull prisms from
 * buildChamferColliders(). Derived from the SAME constants the visual mesh uses (single
 * source of truth) — the original bug here was hand-written INNER/OUTER/EDGE numbers that
 * excluded the chamfer bands entirely, leaving visually-solid sloped tile with no collider.
 *
 * @returns {Array<{ hx: number, hz: number, px: number, pz: number }>}
 */
function computeFloorSliceRects() {
  const INNER = HOLE_CENTER - HOLE_HALF - HOLE_CHAMFER_W;
  const OUTER = HOLE_CENTER + HOLE_HALF + HOLE_CHAMFER_W;
  const EDGE = ARENA_HALF - OUTER_CHAMFER_W;
  const stripHX = (OUTER - INNER) / 2;
  const stripPX = -((OUTER + INNER) / 2);
  return [
    // 3 solid full-length strips (Left-Outer, Center, Right-Outer).
    { hx: (EDGE - OUTER) / 2, hz: EDGE, px: -(OUTER + EDGE) / 2, pz: 0 },
    { hx: INNER, hz: EDGE, px: 0, pz: 0 },
    { hx: (EDGE - OUTER) / 2, hz: EDGE, px: (OUTER + EDGE) / 2, pz: 0 },
    // Left-inner strip framed around the two -X holes.
    { hx: stripHX, hz: (EDGE - OUTER) / 2, px: stripPX, pz: (OUTER + EDGE) / 2 },
    { hx: stripHX, hz: INNER, px: stripPX, pz: 0 },
    { hx: stripHX, hz: (EDGE - OUTER) / 2, px: stripPX, pz: -((OUTER + EDGE) / 2) },
    // Right-inner strip framed around the two +X holes.
    { hx: stripHX, hz: (EDGE - OUTER) / 2, px: -stripPX, pz: (OUTER + EDGE) / 2 },
    { hx: stripHX, hz: INNER, px: -stripPX, pz: 0 },
    { hx: stripHX, hz: (EDGE - OUTER) / 2, px: -stripPX, pz: -((OUTER + EDGE) / 2) },
  ];
}

/**
 * One floor-prism trimesh: top, bottom, outer walls, four square hole walls.
 * No internal seam faces between the old 9 slices. Shared with the CART-POP-1
 * Storerooms repro (duplicate the vertex order there; do not import this file).
 *
 * Top winding is (BL, TL, TR, BR) so the Y-up cross product is +Y. Wrong winding
 * with ORIENTED drops a cart through the floor.
 *
 * @returns {{
 *   vertices: Float32Array,
 *   indices: Uint32Array,
 *   yTop: number,
 *   yBottom: number,
 *   edge: number,
 *   holeHalf: number,
 *   holeCenters: Array<{ x: number, z: number }>,
 *   sliceCount: number,
 * }}
 */
function buildStoreroomsFloorTrimesh() {
  const yTop = 0;
  const yBot = -FLOOR_COLLIDER_THICKNESS;
  const rects = computeFloorSliceRects();
  const verts = [];
  const indexOf = new Map();
  const add = (x, y, z) => {
    const key = `${x.toFixed(7)},${y.toFixed(7)},${z.toFixed(7)}`;
    const existing = indexOf.get(key);
    if (existing !== undefined) return existing;
    const i = verts.length / 3;
    verts.push(x, y, z);
    indexOf.set(key, i);
    return i;
  };
  const indices = [];
  const quad = (a, b, c, d) => {
    indices.push(a, b, c, a, c, d);
  };

  for (const r of rects) {
    const x0 = r.px - r.hx;
    const x1 = r.px + r.hx;
    const z0 = r.pz - r.hz;
    const z1 = r.pz + r.hz;
    const tBL = add(x0, yTop, z0);
    const tTL = add(x0, yTop, z1);
    const tTR = add(x1, yTop, z1);
    const tBR = add(x1, yTop, z0);
    quad(tBL, tTL, tTR, tBR);
    const bBL = add(x0, yBot, z0);
    const bTL = add(x0, yBot, z1);
    const bTR = add(x1, yBot, z1);
    const bBR = add(x1, yBot, z0);
    quad(bBL, bBR, bTR, bTL);
  }

  const edge = ARENA_HALF - OUTER_CHAMFER_W;
  const outer = [
    [edge, edge],
    [-edge, edge],
    [-edge, -edge],
    [edge, -edge],
  ];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const t0 = add(outer[i][0], yTop, outer[i][1]);
    const t1 = add(outer[j][0], yTop, outer[j][1]);
    const b1 = add(outer[j][0], yBot, outer[j][1]);
    const b0 = add(outer[i][0], yBot, outer[i][1]);
    quad(t0, t1, b1, b0);
  }

  const holeHalf = HOLE_HALF + HOLE_CHAMFER_W;
  for (const h of HOLE_CENTERS) {
    const ring = [
      [h.x + holeHalf, h.z + holeHalf],
      [h.x + holeHalf, h.z - holeHalf],
      [h.x - holeHalf, h.z - holeHalf],
      [h.x - holeHalf, h.z + holeHalf],
    ];
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      const t0 = add(ring[i][0], yTop, ring[i][1]);
      const t1 = add(ring[j][0], yTop, ring[j][1]);
      const b1 = add(ring[j][0], yBot, ring[j][1]);
      const b0 = add(ring[i][0], yBot, ring[i][1]);
      quad(t0, t1, b1, b0);
    }
  }

  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(indices),
    yTop,
    yBottom: yBot,
    edge,
    holeHalf,
    holeCenters: HOLE_CENTERS.map((h) => ({ x: h.x, z: h.z })),
    sliceCount: rects.length,
  };
}

/**
 * Full flat-floor collider layout. Exported for the floor regression test.
 * Chamfer hulls and pit walls stay separate — they are sloped lips and pits.
 *
 * @returns {ReturnType<typeof buildStoreroomsFloorTrimesh> & {
 *   friction: number,
 *   thickness: number,
 * }}
 */
export function getBackroomsFloorColliderSpec() {
  return {
    ...buildStoreroomsFloorTrimesh(),
    friction: FLOOR_FRICTION,
    thickness: FLOOR_COLLIDER_THICKNESS,
  };
}

/**
 * Pure physics-floor support height at (x, z): the surface a cart stands on, combining
 * the flat slice rects with the sloped chamfer-prism tops. Exported for tests, which
 * assert this stays in lockstep with getFloorSurfaceY() everywhere — physics must cover
 * exactly what the tile shows (within CHAMFER_TUCK).
 *
 * @param {number} x World X.
 * @param {number} z World Z.
 * @returns {number|null} Support height, or null where a cart falls (voids, past edge).
 */
export function computeFloorPhysicsY(x, z) {
  // Chamfer prism tops around each void (Chebyshev band, sloping into the shaft).
  for (const h of HOLE_CENTERS) {
    const d = distToSquareHole(x, z, h.x, h.z);
    if (d <= HOLE_HALF) return null; // open void
    if (d < HOLE_HALF + HOLE_CHAMFER_W) {
      const t = (d - HOLE_HALF) / HOLE_CHAMFER_W;
      return FLOOR_BOTTOM_Y + t * (FLOOR_TOP_Y - CHAMFER_TUCK - FLOOR_BOTTOM_Y);
    }
  }
  // Perimeter chamfer prisms (sloping toward the pit).
  const edgeDist = distToArenaEdge(x, z);
  if (edgeDist < 0) return null; // past the floor edge
  if (edgeDist < OUTER_CHAMFER_W) {
    const t = edgeDist / OUTER_CHAMFER_W;
    return FLOOR_BOTTOM_Y + t * (FLOOR_TOP_Y - CHAMFER_TUCK - FLOOR_BOTTOM_Y);
  }
  // Flat slices — coverage comes from the real collider rect list, so tiling gaps fail tests.
  for (const r of computeFloorSliceRects()) {
    if (Math.abs(x - r.px) <= r.hx && Math.abs(z - r.pz) <= r.hz) return FLOOR_TOP_Y;
  }
  return null;
}

// ===== Chamfer lip colliders (sloped lips are real ground, not empty air) =====

/**
 * Registers convex-hull prisms backing every sloped chamfer lip, so the sloped tile the
 * floor mesh renders is driveable ground: one mitered trapezoid prism per side of each
 * square void (sloping down into the shaft) and per arena edge (sloping down toward the
 * pit). The 45° mitered ends tile exactly with their neighbours (same tangent-fit-hull
 * idea as the Classic Record ring collider), and the up-slope edge meets the flat floor
 * 2cm below its top — a step small enough to never catch a cart, avoiding both historical
 * failure modes here (visual-grid trimesh bounce/tunnel, roundCuboid shrink gaps).
 *
 * @param {import("@dimforge/rapier3d").World} world
 * @param {number} friction Matches the flat floor.
 * @param {number} restitution Matches the flat floor.
 * @returns {any[]} Rigid bodies to remove on dispose.
 */
function buildChamferColliders(world, friction, restitution) {
  const TUCK = CHAMFER_TUCK; // meters — hull top sits this far below the flat floor top
  const PRISM_H = 0.5; // meters — prism thickness, extruded straight down

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0));

  // Maps the canonical "+Z side" prism onto each side of an axis-aligned square.
  const sideTransforms = [
    (x, z) => [x, z], // +Z
    (x, z) => [x, -z], // -Z
    (x, z) => [z, x], // +X
    (x, z) => [-z, x], // -X
  ];

  // Canonical prism: trapezoid band between Chebyshev distances dNear→dFar (half-widths
  // equal the distances → exact 45° miters), top sloping yNear→yFar, extruded down.
  const pushPrism = (toWorld, dNear, yNear, dFar, yFar, ox, oz) => {
    const pts = [];
    for (const [d, y] of [[dNear, yNear], [dFar, yFar]]) {
      for (const sx of [-1, 1]) {
        const [wx, wz] = toWorld(sx * d, d);
        pts.push(ox + wx, y, oz + wz);
        pts.push(ox + wx, y - PRISM_H, oz + wz);
      }
    }
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
    if (desc) {
      world.createCollider(desc.setFriction(friction).setRestitution(restitution), body);
    }
  };

  for (const toWorld of sideTransforms) {
    // Void lips: floor level at the outer edge, void-lip depth at the opening.
    for (const h of HOLE_CENTERS) {
      pushPrism(toWorld, HOLE_HALF, FLOOR_BOTTOM_Y, HOLE_HALF + HOLE_CHAMFER_W, -TUCK, h.x, h.z);
    }
    // Perimeter lip: floor level on the inside, drop-off depth at the true floor edge.
    pushPrism(toWorld, ARENA_HALF - OUTER_CHAMFER_W, -TUCK, ARENA_HALF, FLOOR_BOTTOM_Y, 0, 0);
  }

  return [body];
}

// ===== Fall containment (Cart Rave-style shaft treatment) =====

/**
 * STORE-PLAT-WALL-1 — the collider ring backing the arena's cliff face.
 *
 * The pit was sealed on three sides and open on the fourth: the backstop cap covers the pit
 * floor, the perimeter walls span the full height down to it, and each corner-void shaft has
 * ricochet walls — but the 26 m cliff dropping from the floor edge to the pit floor was
 * rendered by `buildPit` as four plain meshes with no physics at all. A cart down in the pit
 * drove straight through the side of the arena and ended up underneath the playfield.
 *
 * Geometry mirrors `addCliffRing(ARENA_HALF)` exactly, from the same constants, so the
 * collider cannot drift from the wall the player sees:
 *   - inner face lands on ARENA_HALF (centre ARENA_HALF + skirt/2, half-depth skirt/2), so
 *     the ring never intrudes into the playfield and become an invisible edge barrier;
 *   - half-length ARENA_HALF + skirt overruns each corner by a full skirt thickness, the same
 *     seam-free overlap the shaft walls use;
 *   - the top sits CHAMFER_TUCK *above* FLOOR_BOTTOM_Y so it overlaps the perimeter chamfer
 *     prism rather than sharing a plane with it. Exactly coplanar faces flip contact ownership
 *     frame to frame — the CHAMFER_TUCK lesson from the Zanzibar floor work. A touch is not
 *     enough; the overlap has to be real, which is why the test pins this Y exactly.
 *
 * Exported pure so tests can assert the geometry — Rapier is stubbed in unit tests, so there is
 * no headless world to inspect. Same pattern as getZanzibarFloorColliderSpec.
 *
 * @returns {{
 *   walls: Array<{ px: number, py: number, pz: number, hx: number, hy: number, hz: number }>,
 *   arenaHalf: number, floorBottomY: number, pitFloorY: number, topY: number, skirt: number,
 * }}
 */
export function getBackroomsPitWallSpec() {
  const skirt = PIT_CLIFF_SKIRT_THICKNESS;
  const topY = FLOOR_BOTTOM_Y + CHAMFER_TUCK;
  const hy = (topY - PIT_FLOOR_Y) / 2;
  const py = (topY + PIT_FLOOR_Y) / 2;
  const off = ARENA_HALF + skirt / 2; // centre line of the skirt — inner face on ARENA_HALF
  const halfThick = skirt / 2;
  const halfLong = ARENA_HALF + skirt; // overruns the corners by one skirt thickness
  return {
    walls: [
      { px: 0, py, pz: off, hx: halfLong, hy, hz: halfThick }, // +Z
      { px: 0, py, pz: -off, hx: halfLong, hy, hz: halfThick }, // -Z
      { px: off, py, pz: 0, hx: halfThick, hy, hz: halfLong }, // +X
      { px: -off, py, pz: 0, hx: halfThick, hy, hz: halfLong }, // -X
    ],
    arenaHalf: ARENA_HALF,
    floorBottomY: FLOOR_BOTTOM_Y,
    pitFloorY: PIT_FLOOR_Y,
    topY,
    skirt,
  };
}

/**
 * Adds the physical under-floor the Classic Record pit has and this level lacked:
 * a springy backstop cap at the pit floor (the "final bounce" a KO'd cart lands on)
 * and low-friction vertical ricochet walls lining each corner-void shaft so falling
 * carts carom down the shaft with nothing to rest on. Everything sits below
 * FALL_Y_THRESHOLD gameplay-wise — this is presentation for the fall, not play space.
 *
 * @param {import("@dimforge/rapier3d").World} world
 * @returns {any[]} Rigid bodies to remove on dispose.
 */
function buildFallContainment(world) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0));

  // Backstop cap spanning the whole room footprint; top face flush with the visual pit floor.
  const capHalfY = 0.5;
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(WALL_HALF, capHalfY, WALL_HALF)
      .setTranslation(0, PIT_FLOOR_Y - capHalfY, 0)
      .setFriction(0.2)
      .setRestitution(0.8),
    body,
  );

  // Void shaft ricochet walls — inner faces just outside the visual opening, overlapped
  // at the corners so there are no seams to slip through.
  const wallTopY = -1.0; // below the chamfer lip bottom
  const wallHalfY = (wallTopY - PIT_FLOOR_Y) / 2;
  const wallMidY = (wallTopY + PIT_FLOOR_Y) / 2;
  // * Inner faces flush with the true hole edge — the visual shaft now hugs the opening
  // * (half ≈ 4.3), so ricochets must stay inside it or falling carts clip the walls.
  const shaftHalf = HOLE_HALF;
  const t = 0.3;
  for (const h of HOLE_CENTERS) {
    const faces = [
      [0, shaftHalf + t, shaftHalf + 2 * t, t],
      [0, -(shaftHalf + t), shaftHalf + 2 * t, t],
      [shaftHalf + t, 0, t, shaftHalf + 2 * t],
      [-(shaftHalf + t), 0, t, shaftHalf + 2 * t],
    ];
    for (const [ox, oz, hx, hz] of faces) {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, wallHalfY, hz)
          .setTranslation(h.x + ox, wallMidY, h.z + oz)
          .setFriction(0.05)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min) // STORE-WALL-SLIDE-1
          .setRestitution(0.6),
        body,
      );
    }
  }

  // * STORE-PLAT-WALL-1: the arena's own cliff face. Same friction/restitution as the shaft
  // * walls above, so a cart caroms off the underside of the arena exactly like it caroms
  // * down a void shaft — one consistent fall feel. Deliberately NOT pushed into
  // * boothColliderHandles: that list is the "edge" wall-clang FX classification, scanned
  // * linearly on every environment contact, and a pit wall is not a clang surface.
  // *
  // * STORE-WALL-SLIDE-1 — FrictionCombineRule.Min on every VERTICAL surface in this file.
  // * Rapier's default is Average, and the cart carries friction 1.1 (CONFIG.cart.friction),
  // * so a wall set to 0.05 was really acting like 0.575 and the perimeter walls (0.4) like
  // * 0.75. Wyatt's report was walls that grab instead of letting a cart scrape past. This is
  // * the friction twin of the bug Sundial already fixed on the restitution side, where
  // * Average "produced a phantom ~0.175 bounce" (zanzibarPlatform.js:25). With Min, the
  // * number written here is the number a cart feels.
  // *
  // * FLOORS DELIBERATELY KEEP AVERAGE — the chamfer prisms, the backstop cap, the tile
  // * slices and the booth decks are rest/drive surfaces whose grip is what makes driving
  // * feel right. Do not "make it consistent" by applying Min to those.
  for (const w of getBackroomsPitWallSpec().walls) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(w.hx, w.hy, w.hz)
        .setTranslation(w.px, w.py, w.pz)
        .setFriction(0.05)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min) // STORE-WALL-SLIDE-1
        .setRestitution(0.6),
      body,
    );
  }

  return [body];
}

// The four shafts use one open lining. Removing the lid also keeps the
// ceiling and the suction rim visible when a cart looks back up.
export function buildShaftLining() {
  const width = HOLE_SIZE + SHAFT_REVEAL * 2;
  const shaft = new THREE.BoxGeometry(width, HOLE_DEPTH, width, 1, 16, 1);
  const lid = shaft.groups[2]; // BoxGeometry +Y face
  const index = Array.from(shaft.index.array);
  index.splice(lid.start, lid.count);
  shaft.clearGroups();
  shaft.setIndex(index);
  shadeDrop(shaft, width, HOLE_DEPTH, 0.24);
  shaft.translate(0, FLOOR_BOTTOM_Y + 0.01 - HOLE_DEPTH / 2, 0);
  return shaft;
}

// ===== Surrounding void pit (fills the floor → wall gap with darkness) =====

function shadeDrop(geometry, width, height, strength) {
  // The first few metres catch spill from the room. Avoid a visible floor in the haze.
  const { position, uv, normal } = geometry.attributes;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const depth = height / 2 - position.getY(i);
    const light = normal.getY(i) === 0 ? strength * Math.exp(-depth / 3.8) : 0;
    colors.fill(light, i * 3, i * 3 + 3);
    uv.setXY(i, uv.getX(i) * width / 3, uv.getY(i) * height / 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/**
 * Builds the black pit that surrounds the play floor: a deep dark floor plane, an inner
 * cliff dropping from the floor edge, and an outer skirt rising to the perimeter walls.
 * Reads as an intentional dangerous void rather than a broken seam. What makes carts fall is
 * the absence of a *floor* collider beyond ARENA_HALF — nothing here holds them up.
 *
 * * Mostly visual, but not entirely, and the difference matters: the inner cliff ring this
 * * builds is backed by real colliders (STORE-PLAT-WALL-1), created in buildFallContainment
 * * from getBackroomsPitWallSpec() off the shared PIT_CLIFF_SKIRT_THICKNESS. Before that this
 * * comment said "entirely visual" and it was true — a cart on the pit floor drove straight
 * * through the side of the arena. Do not re-file that; do keep the two rings in lockstep.
 *
 * @param {THREE.Texture} concreteTex
 * @returns {{ group: THREE.Group, geometries: THREE.BufferGeometry[], materials: THREE.Material[], textures: THREE.Texture[] }}
 */
function buildPit(concreteTex) {
  const group = new THREE.Group();
  const geometries = [];

  const darkMat = new THREE.MeshBasicMaterial({
    color: 0x000000, map: concreteTex, fog: false, side: THREE.DoubleSide,
  });
  const cliffMat = new THREE.MeshBasicMaterial({
    map: concreteTex, vertexColors: true, fog: false, side: THREE.DoubleSide,
  });
  const materials = [darkMat, cliffMat];

  // Deep dark pit floor spanning the whole room footprint.
  const floorGeo = new THREE.PlaneGeometry(WALL_HALF * 2, WALL_HALF * 2);
  geometries.push(floorGeo);
  const pitFloor = new THREE.Mesh(floorGeo, darkMat);
  pitFloor.rotation.x = -Math.PI / 2;
  pitFloor.position.y = PIT_FLOOR_Y;
  group.add(pitFloor);

  // * Shared with the collider ring — see getBackroomsPitWallSpec().
  const skirtThickness = PIT_CLIFF_SKIRT_THICKNESS;

  // Vertical inner cliff below the tile chamfer lip + outer skirt at the perimeter wall.
  // Slopes are rendered by the floor trimesh; only the drop below the lip is duplicated here.
  // * Flush with the lip bottom — the old 0.08 gap showed a sliver of pit floor
  // * through the seam at grazing angles.
  const cliffTop = FLOOR_BOTTOM_Y;
  const cliffHeight = cliffTop - PIT_FLOOR_Y;
  const cliffMidY = (cliffTop + PIT_FLOOR_Y) / 2;
  const cliffGeo = new THREE.BoxGeometry(1, cliffHeight, skirtThickness, 1, 16, 1);
  shadeDrop(cliffGeo, ARENA_HALF * 2 + skirtThickness * 2, cliffHeight, 0.32);
  // A worn ochre coping replaces the unlit strip at the tile edge.
  for (let i = 0; i < cliffGeo.attributes.normal.count; i++) {
    if (cliffGeo.attributes.normal.getY(i) > 0) {
      cliffGeo.attributes.color.setXYZ(i, 0.78, 0.51, 0.19);
      cliffGeo.attributes.uv.setY(i, cliffGeo.attributes.uv.getY(i) / cliffHeight);
    }
  }
  geometries.push(cliffGeo);

  const addCliffRing = (half) => {
    const sideOff = skirtThickness / 2;
    const lenAlong = half * 2 + skirtThickness * 2;
    const edges = [
      { x: 0, z: half + sideOff, sx: lenAlong, rot: 0 },
      { x: 0, z: -(half + sideOff), sx: lenAlong, rot: 0 },
      { x: half + sideOff, z: 0, sx: lenAlong, rot: Math.PI / 2 },
      { x: -(half + sideOff), z: 0, sx: lenAlong, rot: Math.PI / 2 },
    ];
    for (const e of edges) {
      const m = new THREE.Mesh(cliffGeo, cliffMat);
      m.scale.set(e.sx, 1, 1);
      m.position.set(e.x, cliffMidY, e.z);
      m.rotation.y = e.rot;
      group.add(m);
    }
  };

  addCliffRing(ARENA_HALF);
  return { group, geometries, materials, textures: [] };
}

// ===== Perimeter walls (drywall + baseboard + pillars + worn shelves) =====

/**
 * Per-wall coordinate frame. `along` runs the wall length, `out` points away from the room
 * center, `up` is world Y. Returns the world position and whether `along` maps to X.
 *
 * @param {number} side 0=North(+Z), 1=South(-Z), 2=East(+X), 3=West(-X)
 * @returns {{ toWorld: (a:number,u:number,o:number)=>[number,number,number], alongIsX: boolean }}
 */
function wallFrame(side) {
  switch (side) {
    case 0: return { toWorld: (a, u, o) => [a, u, WALL_HALF + o], alongIsX: true };
    case 1: return { toWorld: (a, u, o) => [-a, u, -WALL_HALF - o], alongIsX: true };
    case 2: return { toWorld: (a, u, o) => [WALL_HALF + o, u, -a], alongIsX: false };
    default: return { toWorld: (a, u, o) => [-WALL_HALF - o, u, a], alongIsX: false };
  }
}

// * Scratch objects reused by pushBox / pushFadeBox during wall geometry merges (avoids GC spikes).
const _pushM = new THREE.Matrix4();
const _pushV = new THREE.Vector3();
const _pushQ = new THREE.Quaternion();
const _pushS = new THREE.Vector3();

/**
 * Adds a unit box clone scaled + translated into world space to a geometry list for merging.
 */
function pushBox(list, sx, sy, sz, px, py, pz, unitBox) {
  _pushV.set(px, py, pz);
  _pushS.set(sx, sy, sz);
  _pushM.compose(_pushV, _pushQ.identity(), _pushS);
  list.push(unitBox.clone().applyMatrix4(_pushM));
}

/**
 * Returns 0–1 brightness for the void fade at a world Y (matches wallpaper smoothstep).
 *
 * @param {number} worldY
 * @returns {number}
 */
function getVoidFadeBrightness(worldY) {
  const vNorm = (worldY - WALL_BOTTOM_Y) / (WALL_HEIGHT - WALL_BOTTOM_Y);
  const t = Math.max(0, Math.min(1, vNorm));
  return t * t * (3 - 2 * t);
}

/**
 * Pushes a box with per-vertex colors that darken toward the pit floor (void fade).
 *
 * @param {THREE.BufferGeometry[]} list
 * @param {number} sx
 * @param {number} sy
 * @param {number} sz
 * @param {number} px
 * @param {number} py
 * @param {number} pz
 * @param {THREE.BoxGeometry} unitBox
 * @param {[number, number, number]} baseRgb Linear RGB multipliers at full brightness (0–1).
 */
function pushFadeBox(list, sx, sy, sz, px, py, pz, unitBox, baseRgb, uvMeters = 0) {
  _pushV.set(px, py, pz);
  _pushS.set(sx, sy, sz);
  _pushM.compose(_pushV, _pushQ.identity(), _pushS);
  const geo = unitBox.clone().applyMatrix4(_pushM);
  const pos = geo.attributes.position;

  // * World-scaled UVs. A unit-box clone keeps 0..1 UVs per face however big the box gets, so
  // * one shared map lands at wildly different physical sizes on a 0.16 m upright and a 114 m
  // * board. When uvMeters is given, rescale so one tile covers that many metres on every
  // * face. BoxGeometry face order is +X, -X, +Y, -Y, +Z, -Z, four verts each.
  if (uvMeters > 0 && geo.attributes.uv) {
    const uv = geo.attributes.uv;
    const spans = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let i = 0; i < uv.count; i += 1) {
      const [spanU, spanV] = spans[Math.min(5, Math.floor(i / 4))];
      uv.setXY(i, uv.getX(i) * (spanU / uvMeters), uv.getY(i) * (spanV / uvMeters));
    }
    uv.needsUpdate = true;
  }
  const colors = new Float32Array(pos.count * 3);
  const [br, bg, bb] = baseRgb;
  const dark = 0.03;

  for (let i = 0; i < pos.count; i += 1) {
    const bright = getVoidFadeBrightness(pos.getY(i));
    colors[i * 3] = dark + (br - dark) * bright;
    colors[i * 3 + 1] = dark + (bg - dark) * bright;
    colors[i * 3 + 2] = dark + (bb - dark) * bright;
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  list.push(geo);
}

/**
 * Inner wallpaper face spanning from the void floor up to the wall top. Subdivided along
 * both X and Y so each wall carries non-repeating ceiling-down damp stains, subtle
 * horizontal aging waves, corner AO, and the pit void fade (replacing repeating tile
 * blotches/drips). Exported for focused unit tests.
 *
 * @param {number} spanW Wall length in meters.
 * @param {number} bottomY World Y of the pit floor (wall bottom).
 * @param {number} topY World Y of the wall top.
 * @param {number} [vSegments=24] Vertical subdivisions for darkness gradient & damp runs.
 * @param {number} [xSegments=24] Horizontal subdivisions for corner AO & organic grime.
 * @param {number} [sideSeed=0] Per-wall seed so all four walls age uniquely.
 * @returns {THREE.BufferGeometry}
 */
export function buildWallpaperPlaneGeometry(
  spanW,
  bottomY,
  topY,
  vSegments = 24,
  xSegments = 24,
  sideSeed = 0,
) {
  const height = topY - bottomY;
  const halfW = spanW / 2;
  const halfH = height / 2;
  const tileM = 6; // meters — wallpaper repeat (matches buildWallpaperTexture scale)

  // Deterministic ceiling-down leak spots along this wall (water starts at CEILING_Y and runs down once).
  const rng = makeRng((0x7a11b401 + sideSeed * 7919) >>> 0);
  const leakSpots = [];
  for (let k = 0; k < 5; k += 1) {
    leakSpots.push({
      x: -halfW + 10 + rng() * (spanW - 20),
      width: 3.5 + rng() * 6.0,
      drop: 3.2 + rng() * 5.8,
      strength: 0.14 + rng() * 0.14,
    });
  }

  const vertCount = (xSegments + 1) * (vSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices = [];

  let ptr = 0;
  for (let j = 0; j <= vSegments; j += 1) {
    const vNorm = j / vSegments;
    const localY = -halfH + vNorm * height;
    const worldY = bottomY + vNorm * height;
    const bright = getVoidFadeBrightness(worldY);
    const ceilDrop = Math.max(0, CEILING_Y - worldY);
    const nearCeil = worldY <= CEILING_Y + 0.5 ? 1 - smooth01(ceilDrop / 2.2) : 0;

    for (let i = 0; i <= xSegments; i += 1) {
      const uNorm = i / xSegments;
      const localX = -halfW + uNorm * spanW;

      // Corner AO darkening near both ends of the wall so L-corners blend smoothly.
      const distCorner = Math.min(localX + halfW, halfW - localX);
      const cornerAo = 1 - 0.24 * (1 - smooth01(distCorner / 10.5));

      // Gentle non-repeating horizontal grime wave + ceiling-down damp streaks.
      const wave = 0.94 + 0.06 * Math.sin(localX * 0.085 + sideSeed * 1.9) * Math.cos(worldY * 0.14 + sideSeed);
      let damp = nearCeil * 0.08;
      if (worldY <= CEILING_Y + 0.6 && worldY >= 2.0) {
        for (const leak of leakSpots) {
          const dx = Math.abs(localX - leak.x) / leak.width;
          if (dx >= 1) continue;
          const dy = ceilDrop / leak.drop;
          if (dy >= 1) continue;
          const hFall = 1 - smooth01(dx);
          const vFall = 1 - smooth01(dy);
          damp = Math.max(damp, leak.strength * hFall * vFall);
        }
      }

      const shade = cornerAo * wave * (1 - damp);
      const r = (0.025 + 0.975 * bright) * shade * (1 + damp * 0.05);
      const g = (0.02 + 0.92 * bright) * shade * (1 - damp * 0.04);
      const b = (0.015 + 0.75 * bright) * shade * (1 - damp * 0.16);

      positions[ptr * 3] = localX;
      positions[ptr * 3 + 1] = localY;
      positions[ptr * 3 + 2] = 0;
      uvs[ptr * 2] = (localX + halfW) / tileM;
      uvs[ptr * 2 + 1] = (localY + halfH) / tileM;
      colors[ptr * 3] = r;
      colors[ptr * 3 + 1] = g;
      colors[ptr * 3 + 2] = b;
      ptr += 1;
    }
  }

  for (let j = 0; j < vSegments; j += 1) {
    for (let i = 0; i < xSegments; i += 1) {
      const a = j * (xSegments + 1) + i;
      const b = a + 1;
      const c = a + (xSegments + 1);
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a chaotic, climbable pile of office furniture in the center of the Backrooms
 * arena: desks, chairs, couches, filing cabinets, monitors, and cardboard boxes. All
 * visual geometry is merged into one mesh per material for performance.
 *
 * Physics is a SINGLE convex-hull mound rather than one collider per piece. A convex shape
 * has no concave pockets, so carts ram it and slide off instead of wedging permanently into
 * the V-shaped gaps that per-piece angled cuboids created.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @returns {{
 *   group: THREE.Group,
 *   bodies: any[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
/**
 * Builds the merged wood, fabric, metal, plastic, glass, and inventory-label geometry
 * for The Storerooms centerpiece office-furniture pile: 5-star swivel chairs, pedestal
 * desks with modesty panels, segmented 3-cushion couches, detailed filing cabinets with
 * readable drawer fronts & brushed-metal label pulls, and boxy 1990s CRT monitors with
 * recessed dark-glass screens. Applies world-scaled UVs and multi-field vertex wear
 * (height dirt + radial crevice AO + upward-facing dust + per-piece tonal variation).
 *
 * Instanced furniture uses these same seeded placements. Missing models fall
 * back independently, so the mound never loses a layer or changes its shape.
 *
 * @returns {{
 *   wood: THREE.BufferGeometry | null,
 *   fabric: THREE.BufferGeometry | null,
 *   metal: THREE.BufferGeometry,
 *   dark: THREE.BufferGeometry,
 *   screen: THREE.BufferGeometry,
 *   labels: THREE.BufferGeometry,
 * }}
 */
export function buildStoreroomsFurniturePileGeometries(stock = {}) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // ~50% larger pieces than the old 0.85-group layout (1.5 / 0.85 ≈ 1.76× that look).
  // PACK pulls origins inward so pieces nest/overlap instead of floating in a sparse lattice.
  const PIECE_SCALE = 1.5;
  const PACK = 0.68;
  const UV_METERS = 0.85;

  /** @type {Record<"wood" | "fabric" | "metal" | "dark" | "screen" | "labels", THREE.BufferGeometry[]>} */
  const parts = { wood: [], fabric: [], metal: [], dark: [], screen: [], labels: [] };
  const rng = makeRng(0x911e0ff1);
  let pieceToneR = 1;
  let pieceToneG = 1;
  let pieceToneB = 1;

  const nextPieceTone = (hueSpread = 0.04) => {
    const base = 0.88 + rng() * 0.24; // 0.88..1.12 per-piece value variation
    const warm = (rng() - 0.5) * hueSpread;
    pieceToneR = base * (1 + warm);
    pieceToneG = base;
    pieceToneB = base * (1 - warm);
  };

  // Emit one box into a material bucket with world-scaled UVs (fixing the 11× texel stretch
  // on chair legs) and per-piece tonal seed baked into vertex colors.
  const addBox = (bucket, parent, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, uvMeters = UV_METERS, radius = 0) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
      radius > 0 ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(sx, sy, sz),
    );
    let geo;
    if (radius > 0) {
      const rounded = new RoundedBoxGeometry(sx, sy, sz, 2, radius);
      geo = BufferGeometryUtils.mergeVertices(rounded);
      rounded.dispose();
    } else {
      geo = unitBox.clone();
    }
    if (uvMeters > 0 && geo.attributes.uv) {
      const uv = geo.attributes.uv;
      const wsx = sx * PIECE_SCALE;
      const wsy = sy * PIECE_SCALE;
      const wsz = sz * PIECE_SCALE;
      const normal = geo.attributes.normal;
      for (let i = 0; i < uv.count; i += 1) {
        const nx = Math.abs(normal.getX(i));
        const ny = Math.abs(normal.getY(i));
        const nz = Math.abs(normal.getZ(i));
        const spanU = nx >= ny && nx >= nz ? wsz : wsx;
        const spanV = ny > nx && ny >= nz ? wsz : wsy;
        uv.setXY(i, uv.getX(i) * (spanU / uvMeters), uv.getY(i) * (spanV / uvMeters));
      }
      uv.needsUpdate = true;
    }
    geo.applyMatrix4(parent.clone().multiply(local));
    const count = geo.attributes.position.count;
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      col[i * 3] = pieceToneR;
      col[i * 3 + 1] = pieceToneG;
      col[i * 3 + 2] = pieceToneB;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    bucket.push(geo);
  };

  // Piece-local → world transform (packed position + yaw/tilt/roll + uniform piece scale).
  const piece = (px, py, pz, yaw = 0, tilt = 0, roll = 0) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(px * PACK, py * PACK, pz * PACK),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, roll, "YXZ")),
      new THREE.Vector3(PIECE_SCALE, PIECE_SCALE, PIECE_SCALE),
    );

  function wearAt(x, y, z) {
    const heightDirt = 0.67 + 0.29 * Math.max(0, Math.min(1, y / 5.5));
    const envR = Math.max(0.8, 3.2 - y * 0.44);
    const exposed = Math.min(1, Math.hypot(x, z) / envR);
    return heightDirt * (0.49 + 0.51 * smooth01(exposed));
  }

  // Chair faces +Z. The other three models face +X and have their long
  // dimension on Z. Align the unit-centred models to each tilted floor pivot.
  const place = (kind, m, w, h, d, finish) => {
    const centre = new THREE.Vector3(0, h / 2, 0).applyMatrix4(m);
    const tint = new THREE.Color(pieceToneR * 0.98, pieceToneG * 0.95, pieceToneB * 0.90);
    tint.multiply(finish).multiplyScalar(wearAt(centre.x, centre.y, centre.z));
    const turn = kind !== "chair";
    stock[kind](0, h / 2, 0, turn ? d : w, h, turn ? w : d, turn ? -Math.PI / 2 : 0, tint, m);
  };

  // ----- Sculpted office furniture archetypes (local origin at floor footprint) -----

  const desk = (m, w = 1.8, d = 1.0) => {
    nextPieceTone(0.06);
    const legH = 0.72;
    const topT = 0.075;
    // Narrow the straight-edged tabletops to clear the tilted cabinet backs.
    if (stock.desk) return place("desk", m, w * 0.86, legH + topT, d * 0.8, new THREE.Color(0xe3ad78));
    // Oak desktop + recessed dark rubber bumper edge trim underneath.
    addBox(parts.wood, m, w, topT, d, 0, legH + topT * 0.5, 0, 0, 0, 0, UV_METERS, 0.03);
    addBox(parts.dark, m, w - 0.04, 0.035, d - 0.04, 0, legH - 0.015, 0);
    // Steel modesty panel across the back.
    addBox(parts.metal, m, w - 0.18, 0.38, 0.035, 0, legH - 0.21, -d * 0.5 + 0.11);
    // Side 2-drawer hanging steel pedestal on +X side with readable drawer fronts & metal pulls.
    const pedW = Math.min(0.46, w * 0.28);
    const pedH = 0.48;
    const pedD = d - 0.16;
    const pedX = w * 0.5 - pedW * 0.5 - 0.1;
    addBox(parts.metal, m, pedW, pedH, pedD, pedX, legH - pedH * 0.5 - 0.02, 0.02);
    for (let di = 0; di < 2; di += 1) {
      const dy = legH - 0.14 - di * 0.22;
      addBox(parts.dark, m, pedW - 0.06, 0.18, 0.03, pedX, dy, pedD * 0.5 + 0.025);
      addBox(parts.metal, m, 0.14, 0.025, 0.04, pedX, dy + 0.02, pedD * 0.5 + 0.05);
    }
    // 4 tubular steel legs + side stretcher bars + dark foot glides.
    for (const sx of [-1, 1]) {
      const lx = sx * (w * 0.5 - 0.09);
      for (const sz of [-1, 1]) {
        const lz = sz * (d * 0.5 - 0.09);
        addBox(parts.metal, m, 0.065, legH, 0.065, lx, legH * 0.5, lz);
        addBox(parts.dark, m, 0.08, 0.04, 0.08, lx, 0.02, lz);
      }
      addBox(parts.metal, m, 0.045, 0.045, d - 0.2, lx, 0.16, 0);
    }
  };

  const chair = (m) => {
    nextPieceTone(0.08);
    if (stock.chair) return place("chair", m, 0.67, 1.16, 0.64, new THREE.Color(0xffebd6));
    const seatY = 0.5;
    const sw = 0.56;
    const sd = 0.54;
    // 5-star swivel caster base + central pneumatic lift cylinder (replaces 4 stick legs).
    addBox(parts.metal, m, 0.085, 0.36, 0.085, 0, 0.28, 0);
    addBox(parts.dark, m, 0.11, 0.12, 0.11, 0, 0.11, 0);
    for (let li = 0; li < 5; li += 1) {
      const ang = (li / 5) * Math.PI * 2 + 0.25;
      const legLen = 0.3;
      const rMid = legLen * 0.52;
      addBox(
        parts.dark, m, 0.05, 0.045, legLen,
        Math.sin(ang) * rMid, 0.09, Math.cos(ang) * rMid,
        0.14, ang, 0,
      );
      const rWheel = legLen * 0.94;
      addBox(
        parts.dark, m, 0.055, 0.06, 0.055,
        Math.sin(ang) * rWheel, 0.03, Math.cos(ang) * rWheel,
      );
    }
    // Molded plastic underside pan + upholstered seat cushion.
    addBox(parts.dark, m, sw - 0.04, 0.04, sd - 0.04, 0, seatY - 0.045, 0);
    addBox(parts.fabric, m, sw, 0.095, sd, 0, seatY + 0.015, 0, 0, 0, 0, UV_METERS, 0.044);
    // Steel backrest spine + tilted contoured upholstered backrest.
    addBox(parts.metal, m, 0.08, 0.38, 0.04, 0, seatY + 0.16, -sd * 0.5 - 0.01, -0.14, 0, 0);
    addBox(parts.fabric, m, sw - 0.04, 0.54, 0.095, 0, seatY + 0.38, -sd * 0.5 + 0.04, -0.12, 0, 0, UV_METERS, 0.044);
    // Dual T-shaped armrests.
    for (const sx of [-1, 1]) {
      const ax = sx * (sw * 0.5 + 0.02);
      addBox(parts.metal, m, 0.04, 0.22, 0.05, ax, seatY + 0.11, -0.02);
      addBox(parts.dark, m, 0.07, 0.04, 0.34, ax, seatY + 0.23, 0.01);
    }
  };

  const couch = (m, len = 2.6) => {
    nextPieceTone(0.08);
    const baseH = 0.36;
    const depth = 1.02;
    if (stock.couch) return place("couch", m, len, 1.08, depth, new THREE.Color(0xffceb4));
    const armW = 0.26;
    const innerLen = len - armW * 2;
    // 4 stubby tapered dark feet + upholstered lower base deck.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(parts.dark, m, 0.1, 0.09, 0.1, sx * (len * 0.5 - 0.14), 0.045, sz * (depth * 0.5 - 0.14));
      }
    }
    addBox(parts.fabric, m, len - 0.06, baseH, depth - 0.04, 0, 0.09 + baseH * 0.5, 0);
    // 3 individually segmented seat cushions & reclined back bolsters with shadow seams.
    const cushions = 3;
    const gap = 0.035;
    const cw = (innerLen - gap * (cushions + 1)) / cushions;
    for (let ci = 0; ci < cushions; ci += 1) {
      const cx = -innerLen * 0.5 + gap + cw * 0.5 + ci * (cw + gap);
      addBox(parts.fabric, m, cw, 0.18, depth - 0.22, cx, 0.09 + baseH + 0.09, 0.07, 0, 0, 0, UV_METERS, 0.062);
      addBox(parts.fabric, m, cw, 0.52, 0.22, cx, 0.09 + baseH + 0.35, -depth * 0.5 + 0.18, -0.14, 0, 0, UV_METERS, 0.09);
    }
    // Solid back frame + tiered rolled armrests.
    addBox(parts.fabric, m, len, 0.64, 0.16, 0, 0.09 + baseH + 0.24, -depth * 0.5 + 0.08);
    for (const sx of [-1, 1]) {
      const ax = sx * (len * 0.5 - armW * 0.5);
      addBox(parts.fabric, m, armW, 0.56, depth, ax, 0.09 + 0.28, 0, 0, 0, 0, UV_METERS, 0.085);
      addBox(parts.fabric, m, armW - 0.05, 0.1, depth - 0.04, ax, 0.09 + 0.60, 0, 0, 0, 0, UV_METERS, 0.047);
    }
  };

  const cabinet = (m, h = 1.5) => {
    nextPieceTone(0.05);
    const w = 0.92;
    const d = 1.1;
    // Fit each torn stockroom tag to the top drawer, clear of the pull.
    if (stock.cabinet) {
      const depth = 0.82;
      addBox(parts.labels, m, 0.24, 0.106, 0.006, -0.27, (h + 0.038) * 0.91, depth / 2 + 0.006,
        0, 0, -0.08, 0);
      return place("cabinet", m, w, h + 0.038, depth, new THREE.Color(0x869393));
    }
    addBox(parts.labels, m, 0.38, 0.17, 0.006, -0.18, h - 0.18, d * 0.5 + 0.036,
      0, 0, -0.08, 0);
    // Steel carcass + overhanging top cap lip + recessed dark toe-kick plinth.
    addBox(parts.dark, m, w - 0.06, 0.08, d - 0.08, 0, 0.04, -0.02);
    addBox(parts.metal, m, w, h - 0.06, d, 0, 0.06 + (h - 0.06) * 0.5, 0);
    addBox(parts.metal, m, w + 0.035, 0.045, d + 0.035, 0, h + 0.015, 0);
    const n = Math.max(2, Math.round(h / 0.52));
    const usableH = h - 0.14;
    const dh = usableH / n;
    for (let i = 0; i < n; i += 1) {
      const cy = 0.1 + dh * 0.5 + i * dh;
      // Recessed drawer front with a return at each end of the pull.
      addBox(parts.dark, m, w - 0.1, dh - 0.05, 0.045, 0, cy, d * 0.5 + 0.01);
      addBox(parts.metal, m, 0.32, 0.05, 0.026, 0, cy - dh * 0.11, d * 0.5 + 0.086);
      for (const x of [-0.13, 0.13]) {
        addBox(parts.metal, m, 0.047, 0.052, 0.07, x, cy - dh * 0.11, d * 0.5 + 0.053);
      }
    }
  };

  const monitor = (m) => {
    nextPieceTone(0.04);
    const bw = 0.9;
    const bh = 0.72;
    const bd = 0.28;
    const cy = 0.58;
    const frameT = 0.09;
    // Swivel tilt-stand base + cylindrical-feel neck.
    addBox(parts.dark, m, 0.46, 0.06, 0.42, 0, 0.03, -0.02);
    addBox(parts.dark, m, 0.22, 0.18, 0.22, 0, 0.15, -0.02);
    // Front CRT housing bezel (4 perimeter bars around a true recessed glass pocket).
    addBox(parts.dark, m, bw, frameT, bd, 0, cy + bh * 0.5 - frameT * 0.5, 0);
    addBox(parts.dark, m, bw, frameT + 0.03, bd, 0, cy - bh * 0.5 + (frameT + 0.03) * 0.5, 0);
    addBox(parts.dark, m, frameT, bh - frameT * 2, bd, -bw * 0.5 + frameT * 0.5, cy, 0);
    addBox(parts.dark, m, frameT, bh - frameT * 2, bd, bw * 0.5 - frameT * 0.5, cy, 0);
    // Recessed glossy dead CRT glass tube face (+Z, 0..1 UVs preserved for tube vignette).
    addBox(
      parts.screen, m,
      bw - frameT * 2 + 0.02, bh - frameT * 2 - 0.02, 0.04,
      0, cy + 0.015, bd * 0.5 - 0.05,
      0, 0, 0, 0,
    );
    // Molded tube bulge and ridges above its recessed ventilation grille.
    addBox(parts.dark, m, bw * 0.76, bh * 0.79, 0.32, 0, cy, -bd * 0.5 - 0.12, 0, 0, 0, UV_METERS, 0.11);
    addBox(parts.dark, m, bw * 0.53, bh * 0.56, 0.23, 0, cy, -bd * 0.5 - 0.34, 0, 0, 0, UV_METERS, 0.105);
    const ventY = cy + bh * 0.395;
    addBox(parts.dark, m, 0.43, 0.012, 0.22, 0, ventY, -0.26);
    for (const x of [-0.156, -0.104, -0.052, 0, 0.052, 0.104, 0.156]) {
      addBox(parts.metal, m, 0.023, 0.019, 0.19, x, ventY + 0.012, -0.26);
    }
    addBox(parts.metal, m, 0.08, 0.03, 0.04, bw * 0.34, cy - bh * 0.5 + 0.06, bd * 0.5 + 0.01);
  };

  // ----- Messy stacked layout (exact original footprint & ~6.5 m peak inside hullRings) -----
  // Base ring (y≈0) — packed full around the footprint.
  couch(piece(-1.9, 0.0, 1.4, 0.5, 0.02, 0.0));
  couch(piece(1.7, 0.0, 1.9, 2.5, 0.0, 0.05), 2.4);
  desk(piece(1.8, 0.0, -1.2, -0.5), 2.0, 1.1);
  desk(piece(-1.6, 0.0, -1.8, 0.7), 1.8, 1.0);
  desk(piece(-2.6, 0.0, 0.3, stock.desk ? 0.5 : 1.5), 1.7, 1.0);
  // Fan out the shallower stock cabinets so adjacent drawer faces stay clear.
  cabinet(piece(2.7, 0.0, 1.0, stock.cabinet ? 1.46 : 0.4), 1.6);
  cabinet(piece(0.4, 0.0, 2.7, -0.3), 1.4);
  cabinet(piece(2.5, 0.0, -2.0, stock.cabinet ? 2.6 : 0.9), 1.5);
  cabinet(piece(-2.9, 0.0, -1.4, stock.cabinet ? -1.98 : 2.2), 1.3);
  chair(piece(-0.4, 0.0, 0.2, 0.5));
  chair(piece(1.0, 0.0, 0.0, -0.6));
  chair(piece(3.0, 0.0, -0.3, 0.4));
  desk(piece(0.1, 0.0, -2.5, -0.2), 1.5, 0.9);

  // Mid layer (~0.8–1.8m) — resting on base tops, filling the gaps.
  couch(piece(0.6, 1.15, -0.5, 2.2, 0.14, 0.08), 2.4);
  desk(piece(-1.4, 1.0, 0.7, stock.desk ? -0.8 : 0.2, -0.16, 0.1), 1.9, 1.0);
  desk(piece(1.5, 1.05, 1.3, 1.1, 0.1, -0.08), 1.7, 0.95);
  cabinet(piece(1.7, 1.1, 1.6, stock.cabinet ? 0.4 : 1.1, 0.16, 0.0), 1.5);
  cabinet(piece(-1.9, 1.0, -1.1, 0.5, 0.12, 0.0), 1.2);
  chair(piece(-2.2, 0.85, -0.6, 0.6, 0.1, 0.2));
  chair(piece(2.3, 0.9, 0.2, 1.6, 0.08, 0.15));
  chair(piece(2.0, 1.15, -1.2, 0.5, 0.12, 0.1));
  desk(piece(-0.4, 1.15, 1.9, stock.desk ? -0.55 : -0.4, 0.08, 0), 1.4, 0.85);
  cabinet(piece(0.7, 1.2, 1.1, 0.2, 0.1, 0), 1.0);
  chair(piece(-1.0, 1.2, -1.9, 0.7, 0.1, 0.15));

  // Upper layer (~1.9–3.4m).
  // * FORMS: the upper layers sit dead centre and the pile reads as a smooth cone at 15 m.
  // * Pushing them off-axis breaks the outline into overhangs a player can read as furniture.
  couch(piece(-0.98, 2.5, -0.72, 1.15, 0.22, 0.12), 2.0);
  desk(piece(0.62, 2.3, 1.02, 1.5, 0.26, -0.18), 1.7, 0.95);
  cabinet(piece(-1.44, 2.4, 1.06, stock.cabinet ? -0.8 : 0.8, 0.35, 0.1), 1.2);
  cabinet(piece(1.52, 2.5, -0.78, 2.0, 0.28, 0.0), 1.1);
  chair(piece(1.38, 2.7, -0.56, 2.0, 0.28, 0.22));
  chair(piece(-1.18, 2.9, -0.16, -0.5, -0.18, 0.28));
  chair(piece(0.95, 2.6, 1.4, 0.9, 0.2, -0.2));
  desk(piece(-0.34, 2.9, -1.16, 0.2, 0.15, 0.1), 1.3, 0.8);
  chair(piece(0.04, 2.75, 0.18, 0.4, 0.2, 0.15));

  // Top layer (~3.5–5.0m).
  desk(piece(-0.52, 3.7, 0.34, 0.6, 0.24, 0.14), 1.6, 0.9);
  chair(piece(0.34, 4.1, 0.06, 0.7, 0.36, 0.28));
  chair(piece(-0.86, 4.0, -0.62, 1.8, -0.24, 0.3));
  cabinet(piece(0.82, 3.8, -0.72, 1.3, 0.4, 0.0), 1.0);
  chair(piece(-0.62, 4.2, -0.1, 0.5, 0.2, 0.1));
  monitor(piece(0.08, 4.0, 0.82, 0.3, 0.15, 0));

  // Peak (~5.0–6.5m).
  monitor(piece(0.02, 5.0, 0.14, 0.4, 0.18, 0.0));
  chair(piece(-0.44, 5.3, 0.04, 1.2, 0.45, 0.38));
  chair(piece(0.28, 5.35, -0.22, 0.6, 0.3, 0.2));

  unitBox.dispose();

  /**
   * Multi-field pile wear bake: combines per-piece tonal variation with height grime,
   * radial crevice AO (deeper interior faces darken cleanly), and subtle upward-facing
   * settled dust on horizontal surfaces.
   *
   * @param {THREE.BufferGeometry} geo
   * @param {boolean} isScreen
   */
  const bakePileWear = (geo, isScreen) => {
    geo.computeVertexNormals();
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const col = geo.attributes.color;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const mul = wearAt(x, y, z);
      // Upward-facing dust settling on desk tops, cabinet roofs, and cushions.
      const ny = norm ? Math.max(0, norm.getY(i)) : 0;
      const dust = isScreen ? 0 : 0.065 * ny * ny;

      const baseR = col ? col.getX(i) : 1;
      const baseG = col ? col.getY(i) : 1;
      const baseB = col ? col.getZ(i) : 1;
      col.setXYZ(
        i,
        Math.min(1.08, baseR * mul * 0.98 + dust),
        Math.min(1.08, baseG * mul * 0.95 + dust * 0.96),
        Math.min(1.08, baseB * mul * 0.90 + dust * 0.88),
      );
    }
    col.needsUpdate = true;
  };

  const mergeBucket = (bucket, isScreen = false) => {
    const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
    bucket.forEach((g) => g.dispose());
    bakePileWear(merged, isScreen);
    return merged;
  };

  return {
    wood: parts.wood.length ? mergeBucket(parts.wood) : null,
    fabric: parts.fabric.length ? mergeBucket(parts.fabric) : null,
    metal: mergeBucket(parts.metal),
    dark: mergeBucket(parts.dark),
    screen: mergeBucket(parts.screen, true),
    labels: mergeBucket(parts.labels),
  };
}

function buildPileInventoryTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#d0b58c";
    ctx.beginPath();
    ctx.moveTo(6, 4);
    ctx.lineTo(116, 5);
    ctx.lineTo(124, 48);
    ctx.lineTo(109, 47);
    ctx.lineTo(109, 59);
    ctx.lineTo(3, 58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#4e5141";
    ctx.font = "bold 20px monospace";
    ctx.fillText("HOLD", 14, 24);
    for (let x = 15; x < 101; x += 5) {
      ctx.fillRect(x, 31, x % 3 + 1, 16 - x % 4);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildCenterFurniturePile(scene, metalTex, world, stock, buildShadows) {
  const group = new THREE.Group();
  const pileVisualGroup = new THREE.Group();
  pileVisualGroup.scale.setScalar(1);
  group.add(pileVisualGroup);

  const pileGeos = buildStoreroomsFurniturePileGeometries(stock);

  // ----- Physics: stacked convex-hull layers (no concave traps, tighter than one big dome) -----
  const hullRings = [
    { y: 0.05, r: 3.315, n: 10 },
    { y: 1.53, r: 2.89, n: 10 },
    { y: 2.805, r: 2.21, n: 8 },
    { y: 3.995, r: 1.36, n: 8 },
    { y: 5.27, r: 0.595, n: 6 },
  ];

  const bodies = [];
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0));
  const hullFriction = 0.45;
  const hullRestitution = 0.45;

  for (let ri = 0; ri < hullRings.length - 1; ri += 1) {
    const base = hullRings[ri];
    const top = hullRings[ri + 1];
    const layerPts = [];
    const basePhase = ri * 0.35;
    const topPhase = (ri + 1) * 0.35;
    for (let j = 0; j < base.n; j += 1) {
      const a = basePhase + (j / base.n) * Math.PI * 2;
      layerPts.push(Math.cos(a) * base.r, base.y, Math.sin(a) * base.r);
    }
    for (let j = 0; j < top.n; j += 1) {
      const a = topPhase + (j / top.n) * Math.PI * 2;
      layerPts.push(Math.cos(a) * top.r, top.y, Math.sin(a) * top.r);
    }
    const hullDesc = RAPIER.ColliderDesc.convexHull(new Float32Array(layerPts));
    if (hullDesc) {
      world.createCollider(
        hullDesc.setFriction(hullFriction).setRestitution(hullRestitution),
        body,
      );
    }
  }

  // * Apex cap — small hull so carts cannot clip through the pile peak.
  const apexRing = hullRings[hullRings.length - 1];
  const apexPts = [0, 5.695, 0];
  const apexPhase = (hullRings.length - 1) * 0.35;
  for (let j = 0; j < apexRing.n; j += 1) {
    const a = apexPhase + (j / apexRing.n) * Math.PI * 2;
    apexPts.push(Math.cos(a) * apexRing.r, apexRing.y, Math.sin(a) * apexRing.r);
  }
  const apexDesc = RAPIER.ColliderDesc.convexHull(new Float32Array(apexPts));
  if (apexDesc) {
    world.createCollider(
      apexDesc.setFriction(hullFriction).setRestitution(hullRestitution),
      body,
    );
  }
  // * Ball cap at the very peak — ensures carts landing on the top of the pile
  // * hit a smooth surface instead of slipping into a convex-hull gap at [0, 5.695, 0].
  world.createCollider(
    RAPIER.ColliderDesc.ball(0.51)
      .setTranslation(0, 5.695, 0)
      .setFriction(hullFriction)
      .setRestitution(hullRestitution),
    body,
  );
  bodies.push(body);

  // ----- Materials + per-material merge (UVs already world-scaled in geometry) -----
  const woodTex = pileGeos.wood && buildFurnitureTexture("wood");
  const fabricTex = pileGeos.fabric && buildFurnitureTexture("fabric");
  const plasticTex = buildFurnitureTexture("plastic");
  const screenTex = buildCrtScreenTexture();
  const inventoryTex = buildPileInventoryTexture();

  const woodMat = woodTex && new THREE.MeshStandardMaterial({
    map: woodTex,
    bumpMap: woodTex,
    bumpScale: 0.012,
    color: 0xe6c79a,
    roughness: 0.84,
    metalness: 0.02,
    vertexColors: true,
  });
  const fabricMat = fabricTex && new THREE.MeshStandardMaterial({
    map: fabricTex,
    color: 0x97897b,
    roughness: 0.97,
    metalness: 0.0,
    vertexColors: true,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    bumpMap: metalTex,
    bumpScale: 0.01,
    color: 0xd6dcd4,
    roughness: 0.6,
    metalness: 0.52,
    vertexColors: true,
  });
  // * FORMS: the pile is one grey mass at 15 m because four material families sat inside a
  // * 10 % value band. Oak light, upholstery dark warm, steel light cool, plastic near-black
  // * make the silhouette break into couches, desks, cabinets and chair bases before detail.
  const darkMat = new THREE.MeshStandardMaterial({
    map: plasticTex,
    color: 0x6b665f,
    roughness: 0.84,
    metalness: 0.1,
    vertexColors: true,
  });
  const screenMat = new THREE.MeshStandardMaterial({
    map: screenTex,
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0.12,
    vertexColors: true,
  });
  const inventoryMat = new THREE.MeshStandardMaterial({
    map: inventoryTex, alphaTest: 0.55, roughness: 1, vertexColors: true,
  });

  const ownedGeometries = Object.values(pileGeos).filter(Boolean);
  const ownedMaterials = [woodMat, fabricMat, metalMat, darkMat, screenMat, inventoryMat].filter(Boolean);
  const ownedTextures = [woodTex, fabricTex, plasticTex, screenTex, inventoryTex].filter(Boolean);

  if (woodMat) pileVisualGroup.add(new THREE.Mesh(pileGeos.wood, woodMat));
  if (fabricMat) pileVisualGroup.add(new THREE.Mesh(pileGeos.fabric, fabricMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.metal, metalMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.dark, darkMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.screen, screenMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.labels, inventoryMat));

  const pileShadows = buildShadows([
    { x: 0, z: 0.1, radiusX: 3.42, radiusZ: 3.1, opacity: 0.55 },
    { x: -0.68, z: -0.425, radiusX: 2.21, radiusZ: 1.955, opacity: 0.36 },
  ]);
  pileVisualGroup.add(pileShadows.group);

  scene.add(group);
  return {
    group,
    bodies,
    ownedGeometries: [...ownedGeometries, ...pileShadows.ownedGeometries],
    ownedMaterials: [...ownedMaterials, ...pileShadows.ownedMaterials],
    ownedTextures,
  };
}

// ===== Flickering spotlight over center furniture pile =====

/**
 * Drives the center ceiling fixture (cell 2,2 at origin) as a working, slowly flickering
 * fluorescent casting a warm spotlight straight down onto the furniture pile — occasional
 * dips and rare blinks, smoothed so it reads as a dying ceiling ballast, not a glitch.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} diffuserTex Shared prismatic fluorescent diffuser map.
 * @returns {{
 *   spot: THREE.SpotLight,
 *   fixture: THREE.Mesh,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   update: (timeMs: number, steady?: boolean) => void,
 * }}
 */
function buildFurniturePileSpotlight(scene, diffuserTex) {
  const pileTargetX = 0;
  const pileTargetZ = 0;
  const pileTargetY = 4.8;
  // * STORE-GFX-CEILING-1 (Wyatt note): the original full-size center ceiling fixture
  // * (cell 2,2) works directly inside its troffer frame and casts the spotlight down
  // * onto the pile — no mini work-light hanging underneath a dead panel.
  const panelY = CEILING_FIXTURE_Y - 0.06;
  // * STORE-GFX-LIGHT-1: reach the center pile (~9.3m down) and surrounding tile (~14.1m)
  // * from the 14.5m ceiling (decay 2.4 + distance 17 starved the pile to <0.14 irradiance).
  const baseIntensity = 148;

  const spot = new THREE.SpotLight(
    0xfff0cf,
    baseIntensity,
    22,
    Math.PI / 7.2,
    0.68,
    1.8,
  );
  spot.position.set(pileTargetX, CEILING_FIXTURE_Y - 0.14, pileTargetZ);
  spot.target.position.set(pileTargetX, pileTargetY, pileTargetZ);

  const fixtureGeo = new THREE.BoxGeometry(CEILING_PANEL_W, CEILING_PANEL_H, CEILING_PANEL_D);
  const fixtureMat = new THREE.MeshStandardMaterial({
    map: diffuserTex,
    emissiveMap: diffuserTex,
    color: 0xfff8e6,
    emissive: 0xfff2d2,
    emissiveIntensity: 1.85,
    roughness: 0.48,
    metalness: 0.0,
  });
  const fixture = new THREE.Mesh(fixtureGeo, fixtureMat);
  fixture.position.set(pileTargetX, panelY, pileTargetZ);

  scene.add(spot.target);
  scene.add(spot);
  scene.add(fixture);

  const rng = makeRng(0xf11c4e01);
  let lastTimeMs = 0;
  let currentIntensity = baseIntensity;
  let goalIntensity = baseIntensity;
  /** @type {"idle" | "dipping" | "blink" | "recovering"} */
  let eventPhase = "idle";
  let phaseUntil = 0;
  let nextEventAt = 2500 + rng() * 4000;

  function scheduleIdleGap(timeMs) {
    eventPhase = "idle";
    nextEventAt = timeMs + 5000 + rng() * 9000;
  }

  function update(timeMs, steady = false) {
    if (steady) {
      spot.intensity = baseIntensity;
      fixtureMat.emissiveIntensity = 1.85;
      return;
    }
    // * syncedNow can jump backward on host-clock correction (LOD-CLOCK-1) — a negative
    // * dt makes exp(-k*dt) > 1, smooth < 0, and intensity overshoot. Floor at 0.
    const dt = lastTimeMs && timeMs >= lastTimeMs
      ? Math.min((timeMs - lastTimeMs) * 0.001, 0.05)
      : 0.016;
    lastTimeMs = timeMs;

    if (timeMs >= phaseUntil) {
      if (eventPhase === "idle" && timeMs >= nextEventAt) {
        const roll = rng();
        if (roll < 0.42) {
          eventPhase = "dipping";
          goalIntensity = baseIntensity * (0.52 + rng() * 0.22);
          phaseUntil = timeMs + 280 + rng() * 520;
        } else if (roll < 0.52) {
          eventPhase = "blink";
          goalIntensity = baseIntensity * 0.06;
          phaseUntil = timeMs + 110 + rng() * 90;
        } else {
          scheduleIdleGap(timeMs);
        }
      } else if (eventPhase === "dipping" || eventPhase === "blink") {
        eventPhase = "recovering";
        goalIntensity = baseIntensity;
        phaseUntil = timeMs + 320 + rng() * 480;
      } else if (eventPhase === "recovering") {
        scheduleIdleGap(timeMs);
      }
    }

    const smooth = 1 - Math.exp(-3.2 * dt);
    currentIntensity += (goalIntensity - currentIntensity) * smooth;
    spot.intensity = currentIntensity;
    fixtureMat.emissiveIntensity = 0.14 + (currentIntensity / baseIntensity) * 1.71;
  }

  return {
    spot,
    fixture,
    ownedGeometries: [fixtureGeo],
    ownedMaterials: [fixtureMat],
    update,
  };
}

/**
 * Builds the four perimeter walls: yellowed drywall, dark baseboards, concrete support
 * pillars, and a few aged store-shelf bays (worn metal + faded boxes) mixed in. Visual
 * geometry is merged per-material; thin tall cuboid colliders back the inner face.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} metalTex
 * @param {import("@dimforge/rapier3d").World} world
 * @param {THREE.Texture} wallpaperTex
 * @param {THREE.Texture} concreteTex
 * @param {boolean} [detailed]
 * @returns {{
 *   group: THREE.Group,
 *   wallBodies: any[],
 *   wallColliderHandles: number[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
function buildWalls(scene, metalTex, world, wallpaperTex, concreteTex, detailed = false, stock = {}) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const baseboardParts = [];
  const voidLipParts = [];
  const pillarParts = [];
  const shelfWoodParts = [];
  const shelfBoxRedParts = [];
  const shelfBoxBlueParts = [];
  const shelfBoxBeigeParts = [];
  const signageParts = [];
  const rackLamps = [[], [], [], []];
  const shelfStock = [];

  const group = new THREE.Group();
  const ownedGeometries = [];
  const ownedTextures = [];
  const wallBodies = [];
  const wallColliderHandles = [];

  // Drywall faces use the de-latticed wallpaper texture directly; each wall carries its
  // own horizontally subdivided vertex-color grime & corner-AO bake.
  // Dead-adjacent walls (−X / +Z) get a slightly murkier tint — local decay.
  const drywallMat = new THREE.MeshStandardMaterial({
    map: wallpaperTex, color: 0xe8e2c8, roughness: 0.96, metalness: 0.0,
    vertexColors: true, side: THREE.DoubleSide,
  });
  const drywallMatDead = drywallMat.clone();
  drywallMatDead.color.setHex(0xb8b090);
  const wallCenterY = (WALL_HEIGHT + WALL_BOTTOM_Y) / 2;
  const wallFullHeight = WALL_HEIGHT - WALL_BOTTOM_Y;

  ownedTextures.push(concreteTex);
  const cartonTex = buildPropSurfaceTexture("carton");
  cartonTex.repeat.set(1, 1);
  const cartonMaps = [0, 1, 2].map(i => buildStoreCartonMap(cartonTex, i));
  ownedTextures.push(cartonTex, ...cartonMaps);
  const shelfWoodTex = buildShelfPaintedWoodTexture();
  ownedTextures.push(shelfWoodTex);
  const baySignTex = buildBaySignageAtlasTexture();
  ownedTextures.push(baySignTex);

  const pillarBaseRgb = /** @type {[number, number, number]} */ ([0.62, 0.60, 0.54]);
  const pillarTrimRgb = /** @type {[number, number, number]} */ ([0.52, 0.50, 0.45]);
  // Pale painted-board vertex-color base — old steel fade [0.42,0.4,0.35] muddies cream paint.
  const shelfWoodBaseRgb = /** @type {[number, number, number]} */ ([0.84, 0.80, 0.70]);

  // Helper: emits a rotated box into a non-vertex-colored bucket (for jittered cartons & tipped endcap).
  const pushOrientedBox = (list, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0) => {
    _pushV.set(px, py, pz);
    _pushQ.setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ"));
    _pushS.set(sx, sy, sz);
    _pushM.compose(_pushV, _pushQ, _pushS);
    list.push(unitBox.clone().applyMatrix4(_pushM));
  };

  // Helper: emits a thin sign quad mapped to [u0..u1, v0..v1] of `baySignTex`.
  const pushSignQuad = (w, h, px, py, pz, faceYaw, u0, u1, v0, v1) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    uv.needsUpdate = true;
    g.rotateY(faceYaw);
    g.translate(px, py, pz);
    signageParts.push(g);
  };

  // All four walls get shelf language; sides 0/2 are full bays, 1/3 are sparse/broken.
  const FULL_SHELF_SIDES = new Set([0, 2]);
  const SPARSE_SHELF_SIDES = new Set([1, 3]);
  // +Z (0) and −X (3) face the dead fluorescent quadrant.
  const DEAD_SIDES = new Set([0, 3]);
  const SHELF_LEVELS_FULL = 5;
  const SHELF_LEVELS_SPARSE = 3;
  const SHELF_DEPTH = 2.0;
  // * One paint-wood tile per metre of real surface, so grain scale matches on a 0.16 m
  // * upright and on a 114 m board. Concrete pillars tile at 2.0 m square (fixes 8.3:1 stretch).
  const SHELF_UV_METERS = 1.0;
  const CONCRETE_UV_METERS = 2.0;
  const boardThickness = 0.12;
  const levelGapFull = (WALL_HEIGHT * 0.62 - 1.0) / SHELF_LEVELS_FULL;
  const levelGapSparse = (WALL_HEIGHT * 0.45 - 1.0) / SHELF_LEVELS_SPARSE;
  const SHELF_BOX_SPACING = 1.7;

  for (let side = 0; side < 4; side += 1) {
    const { toWorld, alongIsX } = wallFrame(side);
    const wDim = (along, depth) => (alongIsX ? [along, depth] : [depth, along]);
    const faceYaw = side === 0 ? Math.PI : side === 1 ? 0 : side === 2 ? -Math.PI / 2 : Math.PI / 2;

    // Drywall face (horizontally & vertically subdivided with unique per-wall grime/corner AO).
    {
      const drywallGeo = buildWallpaperPlaneGeometry(WALL_SPAN, WALL_BOTTOM_Y, WALL_HEIGHT, 24, 24, side);
      ownedGeometries.push(drywallGeo);
      const mat = DEAD_SIDES.has(side) ? drywallMatDead : drywallMat;
      const wall = new THREE.Mesh(drywallGeo, mat);
      const [px, , pz] = toWorld(0, wallCenterY, -0.04);
      wall.position.set(px, wallCenterY, pz);
      wall.rotation.y = faceYaw;
      group.add(wall);
    }

    // Dark baseboard strip along the floor (inside the wall plane).
    {
      const [sx, sz] = wDim(WALL_SPAN, 0.4);
      const [px, py, pz] = toWorld(0, 0.4, -(0.4 / 2 + WALL_DECOR_INSET));
      pushBox(baseboardParts, sx, 0.8, sz, px, py, pz, unitBox);
    }
    // Upper-wall horizontal utility electrical conduit runs + junction boxes (0 extra draw calls).
    for (const cy of [11.6, 12.15]) {
      const [csx, csz] = wDim(WALL_SPAN - 4, 0.12);
      const [cpx, , cpz] = toWorld(0, cy, -(0.12 / 2 + WALL_DECOR_INSET + 0.04));
      pushBox(baseboardParts, csx, 0.10, csz, cpx, cy, cpz, unitBox);
    }
    for (let a = -WALL_SPAN / 2 + 16; a <= WALL_SPAN / 2 - 16; a += 24) {
      const [jsx, jsz] = wDim(0.52, 0.24);
      const [jpx, , jpz] = toWorld(a, 11.88, -(0.24 / 2 + WALL_DECOR_INSET + 0.04));
      pushBox(baseboardParts, jsx, 0.68, jsz, jpx, 11.88, jpz, unitBox);
    }
    // Recessed shadow line under the baseboard.
    {
      const [sx, sz] = wDim(WALL_SPAN, 0.55);
      const lipH = 0.44;
      const [px, , pz] = toWorld(0, -lipH / 2, -(0.55 / 2 + WALL_DECOR_INSET));
      pushBox(voidLipParts, sx, lipH, sz, px, -lipH / 2, pz, unitBox);
    }

    // Concrete support pillars — world-scaled UVs (2 m), base plinth collars, top capitals,
    // and faded drab off-white bay stencil placards on alternating columns.
    let pillarIdx = 0;
    for (let a = -WALL_SPAN / 2 + 8; a <= WALL_SPAN / 2 - 8; a += 16) {
      const [sx, sz] = wDim(1.3, 1.3);
      const [px, py, pz] = toWorld(a, wallCenterY, -(1.3 / 2 + WALL_DECOR_INSET));
      pushFadeBox(pillarParts, sx, wallFullHeight, sz, px, py, pz, unitBox, pillarBaseRgb, CONCRETE_UV_METERS);

      // Base plinth collar & top column capital right beneath CEILING_Y.
      const [psx, psz] = wDim(1.56, 1.52);
      const [ppx, , ppz] = toWorld(a, 0.55, -(1.52 / 2 + WALL_DECOR_INSET));
      pushFadeBox(pillarParts, psx, 1.1, psz, ppx, 0.55, ppz, unitBox, pillarTrimRgb, CONCRETE_UV_METERS);
      const [csx, csz] = wDim(1.64, 1.58);
      const [cpx, , cpz] = toWorld(a, CEILING_Y - 0.35, -(1.58 / 2 + WALL_DECOR_INSET));
      pushFadeBox(pillarParts, csx, 0.58, csz, cpx, CEILING_Y - 0.35, cpz, unitBox, pillarTrimRgb, CONCRETE_UV_METERS);

      // Faded drab off-white storage bay stencil placard on alternating pillars.
      if (pillarIdx % 2 === 1) {
        const codeSlot = (side + Math.floor(pillarIdx / 2)) % 4;
        const u0 = codeSlot * 0.25 + 0.006;
        const u1 = (codeSlot + 1) * 0.25 - 0.006;
        const [spx, , spz] = toWorld(a, 9.2, -(1.3 + WALL_DECOR_INSET + 0.04));
        pushSignQuad(1.18, 0.88, spx, 9.2, spz, faceYaw, u0, u1, 0.28, 0.96);
      }
      pillarIdx += 1;
    }

    // Aged store-shelf bays — full density on two walls, sparse/broken on the other two.
    // Doorway clearances on sparse walls keep recessed service doors unobstructed.
    const DOORWAY_CUTOUTS = new Map([
      [1, [{ a: -18, halfW: 1.95 }, { a: 34, halfW: 1.95 }]],
      [3, [{ a: 6, halfW: 1.95 }]],
    ]);
    const cutouts = DOORWAY_CUTOUTS.get(side) ?? [];

    const fullBay = FULL_SHELF_SIDES.has(side);
    const sparseBay = SPARSE_SHELF_SIDES.has(side);
    if (fullBay || sparseBay) {
      const shelfLevels = fullBay ? SHELF_LEVELS_FULL : SHELF_LEVELS_SPARSE;
      const levelGap = fullBay ? levelGapFull : levelGapSparse;
      const shelfDepth = fullBay ? SHELF_DEPTH : SHELF_DEPTH * 0.75;
      const shelfCenterOut = -(shelfDepth / 2 + WALL_DECOR_INSET);
      const uprightStep = fullBay ? SHELF_BOX_SPACING * 3 : SHELF_BOX_SPACING * 4.5;
      const trim = (x, y, out, w, h, depth, tint) => {
        const [sx, sz] = wDim(w, depth);
        const [px, , pz] = toWorld(x, y, -out);
        pushFadeBox(shelfWoodParts, sx, h, sz, px, y, pz, unitBox, tint, SHELF_UV_METERS);
      };
      const steel = [0.17, 0.18, 0.16];
      const ochre = [0.87, 0.48, 0.16];
      const edge = shelfDepth + WALL_DECOR_INSET;
      const posted = new Map();
      // Continue the aged departmental stripe behind the racks. Leave
      // the upper wallpaper and its ceiling leaks exposed.
      const band = fullBay ? [0.21, 0.29, 0.27] : [0.35, 0.23, 0.17];
      trim(0, 10.73, 0.063, WALL_HALF * 2, 0.62, 0.026, band);
      trim(0, 10.22, 0.063, WALL_HALF * 2, 0.11, 0.026, ochre);
      // Both jambs take the same kick guards as the end of a pallet rack.
      for (const door of cutouts) {
        for (const offset of [-1.57, 1.57]) {
          trim(door.a + offset, 2.56, 0.52, 0.28, 5.12, 0.94, steel);
          trim(door.a + offset, 0.69, 1.02, 0.31, 1.36, 0.16, ochre);
        }
        trim(door.a, 5.24, 0.62, 3.72, 0.33, 1.18, steel);
        trim(door.a, 5.12, 1.23, 3.45, 0.085, 0.08, ochre);
      }

      // Vary the skyline in groups, but run each post up to the taller
      // neighbour so the ends of every shelf have real bearing.
      const tiers = b => shelfLevels - (Math.floor(b / 2 + side) % 4 === 1 ? 1 : 0);
      function dressBay(b, lo, hi) {
        const mid = (lo + hi) / 2, span = hi - lo;
        const top = 1 + (tiers(b) - 1) * levelGap + 1.68;
        const frame = (b + side) % 5 < 2 ? [0.29, 0.34, 0.32] : [0.46, 0.39, 0.27];
        for (const a of [lo, hi]) {
          const key = Math.round(a * 4);
          const post = posted.get(key);
          if (!post || top > post.height) posted.set(key, { a, height: top });
        }
        trim(mid, 0.49, edge - 0.26, span, 0.91, 0.14, steel);
        trim(mid, top, edge - 0.32, span, 0.4, 0.66, frame);
        trim(mid, top - 0.15, edge + 0.035, span, 0.09, 0.07, ochre);
        if ((b + side) % 3 !== 0) {
          // Faded fibreboard backing. Bake a dark shadow at the top
          // beneath the cap, leaving open bays against the wallpaper.
          trim(mid, top / 2, 0.16, span, top, 0.14, frame);
          const g = shelfWoodParts.at(-1);
          const { position, color } = g.attributes;
          for (let i = 0; i < position.count; i++) {
            if (position.getY(i) > top - 0.1) color.setXYZ(i, 0.09, 0.08, 0.065);
          }
        }
        if (span > 3 && (b + side) % 4 === 2) {
          const width = Math.min(3.26, span - 0.6);
          // Recessed fixture under the rolled cap. Its spill is baked
          // into the nearest stock below, without another scene light.
          trim(mid, top - 0.29, edge - 0.06, width + 0.26, 0.22, 0.58, steel);
          trim(mid, top - 0.37, edge + 0.19, width, 0.105, 0.12, [3.2, 3.1, 2.6]);
          rackLamps[side].push({ mid, top, span });
        }
        if (span > 3 && (b + side) % 3 === 1 && (b + side) % 4 !== 2) {
          const slot = (Math.floor(b / 3) + side) % 4;
          trim(mid, top, edge + 0.1, 1.72, 1.11, 0.1, steel);
          const [px, , pz] = toWorld(mid, top, -edge - 0.165);
          pushSignQuad(1.65, 1.03, px, top, pz, faceYaw, slot / 4 + 0.006, slot / 4 + 0.244, 0.28, 0.96);
        }
      }

      function stockBay(b, level, lo, hi, boardY) {
        const cartons = [shelfBoxRedParts, shelfBoxBlueParts, shelfBoxBeigeParts];
        for (const load of shelfShipment(side, b, level, lo, hi)) {
          const { a, width, height, depth, kind, color, yaw } = load;
          const [sx, sz] = wDim(width, depth);
          const [x, , z] = toWorld(a, 0, shelfCenterOut);
          const base = boardY + boardThickness / 2;
          const skid = kind === "skid";
          const boxY = base + (skid ? 0.18 : 0);
          // The open lattice replaces both the Clearance carton and its
          // lid. Use the same local bay coordinates on both sparse walls.
          if (kind === "tray" && stock.crate) {
            const tint = new THREE.Color(color ? 0xb0d9f3 : 0xf6e1b9);
            stock.crate(x, base + height / 2, z, width, height, depth, faceYaw + yaw, tint);
            continue;
          }
          // Keep the archive lids. Receiving and Overstock share a batch
          // of taped cartons with the booths.
          const carton = (w, h, d, y, angle) => {
            if (stock.carton && kind !== "file" && kind !== "tray") {
              const tint = new THREE.Color([0xe79785, 0x9ab9db, 0xfff3df][color]);
              shelfStock.push({ x, y, z, w, h, d, angle, tint });
              // Reuse the outward department strip and bay barcode from
              // buildStoreCartonMap, leaving the textured tape exposed.
              const span = alongIsX ? w : d;
              const front = (alongIsX ? d : w) / 2 + 0.004;
              const sticker = (u, v, du, dv, dx, dy) => {
                const label = new THREE.PlaneGeometry(du * span, dv * h);
                const uv = label.attributes.uv;
                for (let i = 0; i < uv.count; i++) {
                  uv.setXY(i, u + du * uv.getX(i), v + dv * uv.getY(i));
                }
                label.translate(dx * span, dy * h, front).rotateY(faceYaw + angle).translate(x, y, z);
                cartons[color].push(label);
              };
              sticker(0.01, 0.705, 0.98, 0.18, 0, 0.285);
              sticker(0.08, 0.195, 0.49, 0.38, -0.17, -0.17);
            } else {
              pushOrientedBox(cartons[color], w, h, d, x, y, z, 0, angle, 0);
            }
          };
          carton(sx, height, sz, boxY + height / 2, skid ? 0 : yaw);
          if (kind === "pair") {
            carton(sx * 0.94, height, sz * 0.96, base + height * 1.5, -yaw);
          } else if (skid) {
            if (stock.pallet) {
              const [w, d] = wDim(width + 0.12, depth + 0.16);
              stock.pallet(x, base + 0.09, z, w, 0.18, d);
            } else {
              trim(a, base + 0.09, -shelfCenterOut, width + 0.12, 0.18, depth + 0.16, [0.54, 0.37, 0.2]);
            }
            for (const sign of [-1, 1]) {
              trim(a + sign * width * 0.31, boxY + height / 2, -shelfCenterOut, 0.085, height + 0.02, depth + 0.04, steel);
            }
          } else if (kind === "file" || kind === "tray") {
            trim(a, base + height, -shelfCenterOut, width + 0.09, 0.12, depth + 0.09, kind === "file" ? shelfWoodBaseRgb : steel);
          }
        }
      }

      // Compute clean horizontal shelf board segments trimmed around any doorway cutouts.
      const subtractCutouts = (segMin, segMax) => {
        let segs = [[Math.max(-53.6, segMin), Math.min(53.6, segMax)]];
        for (const c of cutouts) {
          const next = [];
          const cMin = c.a - c.halfW;
          const cMax = c.a + c.halfW;
          for (const [s0, s1] of segs) {
            if (s1 <= cMin || s0 >= cMax) {
              next.push([s0, s1]);
            } else {
              if (s0 < cMin - 0.25) next.push([s0, cMin]);
              if (s1 > cMax + 0.25) next.push([cMax, s1]);
            }
          }
          segs = next;
        }
        return segs;
      };

      // Horizontal boards + faded product boxes per level.
      // * SHELF-RAIL-1: each 114 m board reads as bolted sections — split into bays
      // * with a 4 cm seam gap (sub-visual itself; the per-bay UV restart is what
      // * reads at distance). Bay count tracks the upright rhythm so sections land
      // * between posts. Same shelfWoodParts bucket → still one merged geometry.
      const boardLen = WALL_SPAN - 10;
      const boardSeamGap = 0.04;
      const bayCount = Math.max(2, Math.round(boardLen / uprightStep));
      const bayLen = (boardLen - boardSeamGap * (bayCount - 1)) / bayCount;
      for (let lvl = 0; lvl < shelfLevels; lvl += 1) {
        const boardY = 1.0 + lvl * levelGap;
        for (let b = 0; b < bayCount; b += 1) {
          if (lvl >= tiers(b)) continue;
          const b0 = -boardLen / 2 + b * (bayLen + boardSeamGap);
          const b1 = b0 + bayLen;
          for (const [s0, s1] of subtractCutouts(b0, b1)) {
            const segLen = s1 - s0;
            if (segLen < 0.53) continue;
            const segMid = (s0 + s1) * 0.5;
            const [bsx, bsz] = wDim(segLen, shelfDepth);
            const [bpx, bpy, bpz] = toWorld(segMid, boardY, shelfCenterOut);
            pushFadeBox(shelfWoodParts, bsx, boardThickness, bsz, bpx, bpy, bpz, unitBox, shelfWoodBaseRgb, SHELF_UV_METERS);
            // Subtle faded off-white shelf-edge price channel along each unobstructed board lip.
            const [tpx, , tpz] = toWorld(segMid, boardY, -(shelfDepth + WALL_DECOR_INSET + 0.02));
            pushSignQuad(segLen, 0.09, tpx, boardY, tpz, faceYaw, 0.02, 0.98, 0.04, 0.22);
            if (lvl === 0) dressBay(b, s0, s1);
            stockBay(b, lvl, s0, s1, boardY);
          }
        }
      }
      for (const { a, height } of posted.values()) {
        trim(a, height / 2, -shelfCenterOut, 0.19, height, shelfDepth, steel);
        trim(a, 0.62, edge - 0.04, 0.32, 1.24, 0.34, ochre);
        if (detailed) trim(a, height / 2, edge + 0.02, 0.075, height, 0.06, shelfWoodBaseRgb);
      }

      // Sparse walls: one genuinely slumped shelf plank resting solidly on a tipped carton
      // sitting ON the lowest y = 1.0 shelf board (nothing hangs in air over the pit void).
      if (sparseBay) {
        const tipA = side === 1 ? -28 : 18;
        const [tsx, tsz] = wDim(1.45, shelfDepth * 0.86);
        const [tpx, , tpz] = toWorld(tipA, 1.922, shelfCenterOut + 0.08);
        const plank = unitBox.clone();
        plank.scale(tsx, 0.12, tsz);
        if (alongIsX) plank.rotateZ(0.24);
        else plank.rotateX(0.24);
        plank.translate(tpx, 1.922, tpz);
        const pPos = plank.attributes.position;
        const pCol = new Float32Array(pPos.count * 3);
        for (let vi = 0; vi < pPos.count; vi += 1) {
          const br = getVoidFadeBrightness(pPos.getY(vi));
          pCol[vi * 3] = 0.03 + (shelfWoodBaseRgb[0] - 0.03) * br;
          pCol[vi * 3 + 1] = 0.03 + (shelfWoodBaseRgb[1] - 0.03) * br;
          pCol[vi * 3 + 2] = 0.03 + (shelfWoodBaseRgb[2] - 0.03) * br;
        }
        plank.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
        shelfWoodParts.push(plank);
        // Tipped carton seated cleanly atop the y = 1.0 bottom shelf supporting the slumped plank.
        const [bpx, , bpz] = toWorld(tipA + 0.35, 1.38, shelfCenterOut + 0.16);
        if (stock.carton) stock.carton(bpx, 1.38, bpz, 0.84, 0.64, 0.64, 0.22);
        else pushOrientedBox(shelfBoxBeigeParts, 0.84, 0.64, 0.64, bpx, 1.38, bpz, 0, 0.22, 0);
      }
    }

    // Physics wall: thin tall cuboid just inside the inner face (visual backstop; carts
    // fall into the surrounding pit before they reach it). Must span the full visual
    // height (pit floor → wall top) — the old WALL_HEIGHT/2 center only covered y∈[0,17].
    {
      const wallHalfDepth = WALL_PHYSICS_HALF_DEPTH;
      const [hx, hz] = wDim(WALL_SPAN / 2, wallHalfDepth);
      const [px, py, pz] = toWorld(0, wallCenterY, -(wallHalfDepth + WALL_DECOR_INSET));
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(px, py, pz),
      );
      // * STORE-WALL-SLIDE-1: 0.4 → 0.15 AND FrictionCombineRule.Min. These two go together —
      // * under Rapier's default Average the 0.4 was really 0.75 against the cart's 1.1, which
      // * is what made the perimeter grab. Min alone would still leave 0.4, enough to drag.
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, wallFullHeight / 2, hz)
          .setFriction(0.15)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(0.2),
        body,
      );
      wallBodies.push(body);
      wallColliderHandles.push(collider.handle);
    }
  }

  // * Corner filler cubes seal the L-joint gaps where thin north/south/east/west slabs meet.
  const cornerHalf = 1.35;
  const cornerInset = WALL_HALF - (0.75 + WALL_DECOR_INSET) - cornerHalf;
  const cornerPairs = [
    [cornerInset, cornerInset],
    [-cornerInset, cornerInset],
    [cornerInset, -cornerInset],
    [-cornerInset, -cornerInset],
  ];
  for (const [cx, cz] of cornerPairs) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, wallCenterY, cz),
    );
    // * STORE-WALL-SLIDE-1: matches the wall slabs above — a corner that grips harder than the
    // * wall it seals would be worse than the seam it exists to close.
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(cornerHalf, wallFullHeight / 2, cornerHalf)
        .setFriction(0.15)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.2),
      body,
    );
    wallBodies.push(body);
    wallColliderHandles.push(collider.handle);
  }

  unitBox.dispose();

  const baseboardMat = new THREE.MeshStandardMaterial({ map: metalTex,
    color: 0x2c2820, roughness: 0.85, metalness: 0.05,
  });
  const voidLipMat = new THREE.MeshStandardMaterial({ map: concreteTex,
    color: 0x12110f, roughness: 0.95, metalness: 0.0,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    vertexColors: true,
  });
  const shelfWoodMat = new THREE.MeshStandardMaterial({
    map: shelfWoodTex,
    bumpMap: shelfWoodTex,
    bumpScale: 0.012,
    color: 0xffffff, roughness: 0.92, metalness: 0.02, vertexColors: true,
  });
  // Bake the nearest outer fluorescent pool into each shelf before merging.
  // Leave the tile, wall and pit alone. Dim fixtures cast weaker spill.
  const spacing = CEILING_FIXTURE_SPAN / CEILING_FIXTURE_GRID;
  const last = CEILING_FIXTURE_GRID - 1;
  const cell = (v) => THREE.MathUtils.clamp(Math.round(v / spacing + last / 2), 0, last);
  function shelfLight(x, y, z) {
    const gx = cell(x), gz = cell(z);
    const kind = getCeilingPanelKind(gx, gz);
    const lamp = fixtureWorldXZ(gx, gz);
    const offset = Math.abs(z) > Math.abs(x) ? x - lamp.x : z - lamp.z;
    const strength = kind === "dead" ? 0 : kind === "lit" ? 1 : 0.42;
    const light = strength * (1 - THREE.MathUtils.smoothstep(Math.abs(offset), 1, spacing / 2));
    let gain = light * (0.55 + Math.min(1, y / 9));
    const alongX = Math.abs(z) > Math.abs(x);
    const side = alongX ? (z > 0 ? 0 : 1) : (x > 0 ? 2 : 3);
    const a = alongX ? Math.sign(z) * x : -Math.sign(x) * z;
    for (const fixture of rackLamps[side]) {
      if (fixture.top < y) continue;
      const dist = Math.abs(a - fixture.mid) / (fixture.span / 2);
      if (dist < 1) gain += (1 - dist * dist) * Math.exp((y - fixture.top) / 2.35) * 1.48;
    }
    return { light, gain };
  }
  for (const { x, y, z, w, h, d, angle, tint } of shelfStock) {
    stock.carton(x, y, z, w, h, d, angle, tint.multiplyScalar(0.85 + shelfLight(x, y, z).gain * 2));
  }
  /** @param {THREE.BufferGeometry} part */
  function shadeShelf(part) {
    const { position, normal, color } = part.attributes;
    const tint = color ?? new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    let midY = 0;
    if (!color) {
      // Cartons have no previous tint. Shade the contact edge against the board.
      part.setAttribute("color", tint);
      let low = Infinity, high = -Infinity;
      for (let i = 0; i < position.count; i++) {
        low = Math.min(low, position.getY(i));
        high = Math.max(high, position.getY(i));
      }
      midY = (low + high) / 2;
    }
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (y <= 0) continue;
      const { light, gain } = shelfLight(x, y, z);
      const top = normal.getY(i);
      if (color) {
        // Keep the existing painted wood tint and fade into the void.
        const edge = top < -0.5 ? 0.55 : 0.82 + gain * 1.65;
        tint.setXYZ(i, color.getX(i) * edge, color.getY(i) * edge, color.getZ(i) * edge);
      } else {
        const face = y > midY ? 1 + gain * (top > 0.5 ? 6 : 4) : 0.48 + gain * 0.55;
        tint.setXYZ(i, face, face * (1 + light * 0.12), face * (1 + light * 0.22));
      }
    }
  }
  for (const parts of [shelfWoodParts, shelfBoxRedParts, shelfBoxBlueParts, shelfBoxBeigeParts]) {
    parts.forEach(shadeShelf);
  }

  const cartonFinish = detailed ? buildStoreRoughness(false) : null;
  if (cartonFinish) ownedTextures.push(cartonFinish);
  const shelfRedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: cartonMaps[0], roughnessMap: cartonFinish, color: 0xb56a5c, roughness: 0.88, metalness: detailed ? 0 : 0.05,
  });
  const shelfBlueMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: cartonMaps[1], roughnessMap: cartonFinish, color: 0x6a7a90, roughness: 0.88, metalness: detailed ? 0 : 0.05,
  });
  const shelfBeigeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: cartonMaps[2], roughnessMap: cartonFinish, color: 0xc4b998, roughness: 0.9, metalness: detailed ? 0 : 0.03,
  });
  const signageMat = new THREE.MeshStandardMaterial({
    map: baySignTex,
    color: 0xd4cebc,
    roughness: 0.92,
    metalness: 0.04,
  });

  const ownedMaterials = [
    drywallMat, drywallMatDead, baseboardMat, voidLipMat, pillarMat,
    shelfWoodMat, shelfRedMat, shelfBlueMat, shelfBeigeMat, signageMat,
  ];

  const mergeAdd = (parts, mat) => {
    if (parts.length === 0) return;
    const merged = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    group.add(new THREE.Mesh(merged, mat));
    ownedGeometries.push(merged);
  };

  // * STORE-EDGE-1 — the play floor used to just STOP. The tile ran to the chamfer lip and
  // * terminated against black with no edge condition at the perimeter or at any of the four
  // * void mouths, so the one line that kills players was a texture that simply ended. A floor
  // * that ends has a slab section, an exposed backing and a bent edge strip: one merged
  // * concrete band (4 perimeter + 16 void-mouth faces) plus a dark backing line along its top,
  // * both inset toward the void so neither is coplanar with the pit cliff that starts at the
  // * same FLOOR_BOTTOM_Y. Lives here because this builder owns `concreteTex` and the 2 m
  // * world-UV convention the pillars use.
  {
    const slabEdges = buildFloorSlabEdgeGeometry();
    ownedGeometries.push(slabEdges.band, slabEdges.backing);
    const slabBandMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0x8d8a82,
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const slabBackingMat = new THREE.MeshStandardMaterial({ map: concreteTex,
      color: 0x0d0c0b,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(slabBandMat, slabBackingMat);
    group.add(new THREE.Mesh(slabEdges.band, slabBandMat));
    group.add(new THREE.Mesh(slabEdges.backing, slabBackingMat));
  }

  mergeAdd(baseboardParts, baseboardMat);
  mergeAdd(voidLipParts, voidLipMat);
  mergeAdd(pillarParts, pillarMat);
  mergeAdd(shelfWoodParts, shelfWoodMat);
  mergeAdd(shelfBoxRedParts, shelfRedMat);
  mergeAdd(shelfBoxBlueParts, shelfBlueMat);
  mergeAdd(shelfBoxBeigeParts, shelfBeigeMat);
  mergeAdd(signageParts, signageMat);

  scene.add(group);
  return {
    group, wallBodies, wallColliderHandles, ownedGeometries, ownedMaterials, ownedTextures,
  };
}

// ===== Pit-ring dressing (the store continues, abandoned) =====

// * STORE-PIT-WEDGE-1 — the pit band is a corridor with a solid wall on BOTH sides: the arena
// * cliff at 39.0 (inner) and the perimeter wall's physics slab at 54.4 (outer). The gondola
// * rows stand between them, so BOTH gaps have to stay wider than a cart can bridge or a cart
// * that lands in the band gets pinned and cannot rotate out.
// *
// * The bug that produced these numbers: the gondolas were a 9 m row at 45.5, which left only
// * 2.0 m of inner gap once STORE-PLAT-WALL-1 gave the cliff a collider. A cart is 1.47 x 2.42
// * with its skin — it fits into 2.0 m sideways but its 2.83 m diagonal will not turn there.
// *
// * Shortening the row and recentring gives 4.2 m on EACH side. Note the symmetry is the point:
// * simply pushing the band outward (the first instinct) trades the inner wedge for an identical
// * outer one against the room wall. getBackroomsPitDressingSpec() exports the result and
// * tests/backroomsPitWall.test.js pins both clearances against the real cart size.
const PIT_DRESSING_OUT = 46.7; // meters — band center: clears the floor edge (38) and the walls
const PIT_DRESSING_GONDOLA_LEN = 7; // meters — gondola row length, radial

/**
 * Radial extents of the pit-ring dressing band, with the two boundaries it has to stay clear of.
 * Exported pure for the clearance regression test — Rapier is stubbed in unit tests, so the
 * geometry is asserted from the numbers rather than from a built world. Companion to
 * getBackroomsPitWallSpec(); the whole point is that the two builders' numbers are checked
 * against each other instead of drifting independently, which is how the wedge appeared.
 *
 * @returns {{
 *   out: number, gondolaLen: number,
 *   innerFace: number, outerFace: number,
 *   cliffOuterFace: number, wallInnerFace: number,
 * }}
 */
export function getBackroomsPitDressingSpec() {
  const halfLen = PIT_DRESSING_GONDOLA_LEN / 2;
  return {
    out: PIT_DRESSING_OUT,
    gondolaLen: PIT_DRESSING_GONDOLA_LEN,
    innerFace: PIT_DRESSING_OUT - halfLen,
    outerFace: PIT_DRESSING_OUT + halfLen,
    cliffOuterFace: ARENA_HALF + PIT_CLIFF_SKIRT_THICKNESS,
    wallInnerFace: WALL_HALF - (WALL_PHYSICS_HALF_DEPTH + WALL_DECOR_INSET) - WALL_PHYSICS_HALF_DEPTH,
  };
}

/**
 * Builds the merged vertex-colored pit-ring dressing geometry strictly inside the
 * `getBackroomsPitDressingSpec()` radial band (`[43.2, 50.2]` m): four sculpted
 * multi-tier retail gondolas (central spine, 4 stepped shelf decks, endcaps, sparse
 * looted stock boxes), two double-stacked wooden-skid pallet clumps, and one detailed
 * dead checkout lane (belt deck, scanner hood, pole-mounted CRT register, dead lane-number
 * light cube, and leaning queue stanchion). Exported pure for bounds/clearance unit tests.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsPitDressingGeometry(stock = {}) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];

  const OUT = PIT_DRESSING_OUT;
  const BOTTOM = PIT_FLOOR_Y;
  // True silhouettes — dark enough that they read as shapes in the fog, not lit walls.
  const gondolaBaseRgb = /** @type {[number, number, number]} */ ([0.155, 0.15, 0.135]);
  const gondolaShelfRgb = /** @type {[number, number, number]} */ ([0.215, 0.205, 0.185]);
  const gondolaBoxRgb = /** @type {[number, number, number]} */ ([0.52, 0.36, 0.21]);
  const palletWoodRgb = /** @type {[number, number, number]} */ ([0.23, 0.195, 0.15]);
  const palletWrapRgb = /** @type {[number, number, number]} */ ([0.20, 0.22, 0.26]);
  const checkoutRgb = /** @type {[number, number, number]} */ ([0.15, 0.145, 0.135]);
  const beltRgb = /** @type {[number, number, number]} */ ([0.095, 0.095, 0.10]);
  const registerRgb = /** @type {[number, number, number]} */ ([0.40, 0.36, 0.29]);
  const metalRgb = /** @type {[number, number, number]} */ ([0.22, 0.22, 0.21]);

  const endRgb = /** @type {[number, number, number]} */ ([0.62, 0.55, 0.38]);
  const surfaces = new Map([
    [gondolaBaseRgb, 0], [gondolaShelfRgb, 0], [checkoutRgb, 0], [metalRgb, 0],
    [gondolaBoxRgb, 1], [palletWoodRgb, 2], [palletWrapRgb, 3],
    [beltRgb, 4], [registerRgb, 5], [endRgb, 6],
  ]);
  const mapPart = (g, rgb) => {
    const tile = surfaces.get(rgb) ?? 0;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      // Four texels of inset keep the neighbouring surface out of small mip levels.
      uv.setXY(i, (tile % 4 + (4 + 120 * uv.getX(i)) / 128) / 4,
        1 - (Math.floor(tile / 4) + (124 - 120 * uv.getY(i)) / 128) / 2);
    }
  };
  const addPart = (sx, sy, sz, px, py, pz, rgb) => {
    pushFadeBox(parts, sx, sy, sz, px, py, pz, unitBox, rgb);
    mapPart(parts[parts.length - 1], rgb);
  };

  const pushTitledFadeBox = (sx, sy, sz, px, py, pz, rx, ry, rz, rgb) => {
    _pushV.set(px, py, pz);
    _pushQ.setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ"));
    _pushS.set(sx, sy, sz);
    _pushM.compose(_pushV, _pushQ, _pushS);
    const g = unitBox.clone().applyMatrix4(_pushM);
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const dark = 0.03;
    for (let i = 0; i < pos.count; i += 1) {
      const br = getVoidFadeBrightness(pos.getY(i));
      cols[i * 3] = dark + (rgb[0] - dark) * br;
      cols[i * 3 + 1] = dark + (rgb[1] - dark) * br;
      cols[i * 3 + 2] = dark + (rgb[2] - dark) * br;
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    mapPart(g, rgb);
    parts.push(g);
  };

  for (let side = 0; side < 4; side += 1) {
    const { toWorld, alongIsX } = wallFrame(side);
    const o = OUT - WALL_HALF; // negative — toward room center
    const dim = (along, radial) => (alongIsX ? [along, radial] : [radial, along]);
    const sideRng = makeRng(0x917d2001 + side * 97);

    // Sculpted multi-tier supermarket gondola row, radial length 7.0 m ([43.2, 50.2]).
    {
      const gondolaA = -4;
      const gLen = PIT_DRESSING_GONDOLA_LEN;
      const [px, , pz] = toWorld(gondolaA, 0, o);

      // Recess the solid core behind the steel uprights. Keep the collision envelope solid.
      const [bsx, bsz] = dim(1.12, gLen - 0.04);
      addPart(bsx, 0.34, bsz, px, 0.17, pz, gondolaBaseRgb);
      const [coreX, coreZ] = dim(0.77, gLen - 0.46);
      addPart(coreX, -BOTTOM, coreZ, px, BOTTOM / 2, pz, gondolaBaseRgb);
      const [beamX, beamZ] = dim(1.14, gLen - 0.02);
      for (const y of [-0.13, -3, -6, -9, -12, -15, -18, -21]) {
        addPart(beamX, 0.16, beamZ, px, y, pz, metalRgb);
      }
      for (const wing of [-1, 1]) {
        for (const bay of [-3.38, 0, 3.38]) {
          const [x, , z] = toWorld(gondolaA + wing * 0.47, 0, o + bay);
          addPart(0.16, -BOTTOM, 0.16, x, BOTTOM / 2, z, metalRgb);
        }
      }
      // Twin service risers on the end facing the aisle, held by each cross member.
      for (const offset of [-0.24, -0.08]) {
        const [x, , z] = toWorld(gondolaA + offset, 0, o - 3.36);
        addPart(0.09, -BOTTOM, 0.09, x, BOTTOM / 2, z, gondolaShelfRgb);
      }

      // Central pegboard spine rising to y = 2.02.
      const [ssx, ssz] = dim(0.18, gLen - 0.12);
      addPart(ssx, 1.66, ssz, px, 0.34 + 0.83, pz, gondolaBaseRgb);

      // Top fascia header rail along the spine.
      const [hsx, hsz] = dim(0.32, gLen - 0.04);
      addPart(hsx, 0.11, hsz, px, 2.02, pz, gondolaShelfRgb);

      // Endcap upright frames & caps at both radial ends (innermost 43.25, outermost 50.15).
      for (const endOff of [-(gLen / 2 - 0.06), gLen / 2 - 0.06]) {
        const [ex, , ez] = toWorld(gondolaA, 0, o + endOff);
        const [esx, esz] = dim(1.12, 0.1);
        addPart(esx, 1.72, esz, ex, 0.34 + 0.86, ez, endRgb);
      }

      // 4 stepped retail shelf decks (tapered bottom→top like real store gondolas).
      const tierSpecs = [
        { y: 0.36, w: 1.15 },
        { y: 0.84, w: 1.04 },
        { y: 1.32, w: 0.92 },
        { y: 1.76, w: 0.80 },
      ];
      for (const tier of tierSpecs) {
        const [tsx, tsz] = dim(tier.w, gLen - 0.06);
        addPart(tsx, 0.07, tsz, px, tier.y, pz, gondolaShelfRgb);

        // Sparse looted silhouette cartons resting on both sides of the central spine.
        for (const wing of [-1, 1]) {
          for (let k = 0; k < 5; k += 1) {
            if (sideRng() < 0.42) continue;
            const rOff = -2.65 + k * 1.32 + (sideRng() - 0.5) * 0.25;
            const bLen = 0.52 + sideRng() * 0.42;
            const bW = Math.min(0.36, (tier.w - 0.24) * 0.46);
            const bH = 0.24 + sideRng() * 0.18;
            const aOff = wing * (0.12 + bW * 0.5);
            const [bx, , bz] = toWorld(gondolaA + aOff, 0, o + rOff);
            const [boxSx, boxSz] = dim(bW, bLen);
            const by = tier.y + 0.035 + bH * 0.5;
            if (stock.carton) stock.carton(bx, by, bz, boxSx, bH, boxSz);
            else addPart(boxSx, bH, boxSz, bx, by, bz, gondolaBoxRgb);
          }
        }
      }
    }

    // Double-stacked shipping pallets on wooden skids (sides 0 & 2).
    if (side === 0 || side === 2) {
      const palA = 30;
      const [px, , pz] = toWorld(palA, 0, o);
      // Dark pit plinth beneath the skid.
      const [csx, csz] = dim(1.22, 1.22);
      addPart(csx, -BOTTOM, csz, px, BOTTOM / 2, pz, gondolaBaseRgb);
      for (const y of [-0.22, -6, -12, -18]) {
        addPart(1.25, 0.36, 1.25, px, y, pz, gondolaShelfRgb);
      }

      if (stock.pallet) {
        stock.pallet(px, 0.085, pz, 1.25, 0.17, 1.25);
      } else {
        for (const rOff of [-0.52, 0, 0.52]) {
          const [rx, , rz] = toWorld(palA + rOff, 0, o);
          const [rsx, rsz] = dim(0.12, 1.24);
          addPart(rsx, 0.12, rsz, rx, 0.06, rz, palletWoodRgb);
        }
        addPart(1.25, 0.05, 1.25, px, 0.145, pz, palletWoodRgb);
      }

      // Lower shrink-wrapped cargo tier + waist strapping band.
      const [s1x, s1z] = dim(1.2, 1.2);
      addPart(s1x, 1.14, s1z, px, 0.17 + 0.57, pz, palletWrapRgb);
      const [b1x, b1z] = dim(1.24, 1.24);
      addPart(b1x, 0.06, b1z, px, 0.74, pz, gondolaBaseRgb);

      // Mid wooden divider skid + upper narrower cargo tier.
      const [d2x, d2z] = dim(1.14, 1.14);
      if (stock.pallet) stock.pallet(px, 1.35, pz, d2x, 0.08, d2z);
      else addPart(d2x, 0.08, d2z, px, 1.35, pz, palletWoodRgb);
      const [s2x, s2z] = dim(1.06, 1.06);
      addPart(s2x, 0.98, s2z, px, 1.39 + 0.49, pz, palletWrapRgb);

      // Small skewed lone box resting atop the stack.
      if (stock.carton) stock.carton(px + 0.08, 2.51, pz - 0.06, 0.56, 0.28, 0.48, 0.22);
      else pushTitledFadeBox(0.56, 0.28, 0.48, px + 0.08, 2.51, pz - 0.06, 0, 0.22, 0, gondolaBoxRgb);
    }
  }

  // The one dead checkout lane (side 1, -Z): conveyor, belt deck, scanner hood,
  // pole-mounted CRT register, dead lane-number light cube, and leaning stanchion.
  {
    const { toWorld } = wallFrame(1);
    const o = OUT - WALL_HALF;
    const [cx, , cz] = toWorld(30, 0, o);

    // Conveyor cabinet base (reaches down to BOTTOM).
    addPart(3.2, 0.9, 0.8, cx, 0.45, cz, checkoutRgb);
    addPart(3.03, -BOTTOM, 0.66, cx, BOTTOM / 2, cz, checkoutRgb);
    for (const x of [-1.51, 0, 1.51]) {
      addPart(0.17, -BOTTOM, 0.77, cx + x, BOTTOM / 2, cz, metalRgb);
    }
    for (const y of [-0.15, -3, -6, -9, -12, -15, -18]) {
      addPart(3.2, 0.26, 0.80, cx, y, cz, gondolaShelfRgb);
    }
    // Dark recessed conveyor belt deck + raised side curb rails.
    addPart(2.08, 0.06, 0.60, cx + 0.48, 0.93, cz, beltRgb);
    for (const zOff of [-0.36, 0.36]) {
      addPart(2.16, 0.09, 0.07, cx + 0.48, 0.945, cz + zOff, metalRgb);
    }
    // Scanner / bagging deck at the checkout end (-X) + metallic bag-rack loop.
    addPart(0.98, 0.08, 0.78, cx - 1.08, 0.94, cz, gondolaShelfRgb);
    for (const zOff of [-0.28, 0.28]) {
      addPart(0.05, 0.42, 0.05, cx - 1.50, 1.19, cz + zOff, metalRgb);
    }
    addPart(0.05, 0.05, 0.60, cx - 1.50, 1.40, cz, metalRgb);

    // Both units sit on the original bagging deck, between the bag
    // loop and belt. The tilted customer display faces the floor.
    if (stock.terminal) {
      const tillX = cx - 1.17;
      stock.terminal(tillX, 1.24, cz, 0.5, 0.52, 0.37);
      // Carry the old checkout's brushed metal across the drawer and
      // its recessed hand pull, hiding the simplified register fascia.
      addPart(0.50, 0.13, 0.06, tillX, 1.045, cz + 0.166, beltRgb);
      addPart(0.47, 0.098, 0.016, tillX, 1.045, cz + 0.199, metalRgb);
      addPart(0.16, 0.022, 0.009, tillX, 1.062, cz + 0.21, beltRgb);
    } else {
      addPart(0.14, 0.26, 0.14, cx - 1.12, 1.10, cz - 0.10, metalRgb);
      addPart(0.48, 0.42, 0.44, cx - 1.12, 1.42, cz - 0.10, registerRgb);
      addPart(0.36, 0.28, 0.04, cx - 1.12, 1.44, cz + 0.11, beltRgb);
      addPart(0.44, 0.09, 0.26, cx - 1.12, 1.03, cz + 0.18, registerRgb);
    }
    stock.scanner?.(cx - 0.75, 1.09, cz, 0.26, 0.22, 0.65, 0.05);

    // Dead supermarket lane-number pole + frosted cube beacon on top.
    addPart(0.06, 1.45, 0.06, cx - 1.46, 1.70, cz - 0.28, metalRgb);
    addPart(0.24, 0.26, 0.24, cx - 1.46, 2.52, cz - 0.28, registerRgb);

    // Folded footplate for the queue post, cantilevered off the register plinth.
    addPart(0.8, 0.12, 0.34, cx + 1.96, -0.06, cz + 0.23, metalRgb);
    addPart(0.5, 0.16, 0.18, cx + 1.8, -0.20, cz + 0.25, checkoutRgb);
    // Leaning queue stanchion with weighted base disc + top retractable-belt reel cap
    // (rotateZ(+0.55) leans the top toward -X against the conveyor edge: dx = -sin(0.55)*0.54).
    addPart(0.28, 0.08, 0.28, cx + 2.16, 0.04, cz + 0.24, metalRgb);
    pushTitledFadeBox(0.07, 1.08, 0.07, cx + 1.88, 0.52, cz + 0.24, 0, 0, 0.55, metalRgb);
    pushTitledFadeBox(0.13, 0.15, 0.13, cx + 1.60, 0.98, cz + 0.24, 0, 0, 0.55, gondolaBaseRgb);
  }

  unitBox.dispose();
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Fills the fog-readable band of the surrounding pit (just past the floor edge) with a
 * sparse set of abandoned-storage silhouettes: one sculpted multi-tier gondola row per
 * side receding into the fog, two wooden-skid pallet stacks, and one detailed dead
 * checkout lane — the 90/10 rule: machine-repeated dressing with a single human anomaly.
 * Every silhouette is backed by a cuboid collider (launched carts hit them instead of
 * ghosting through), vertex-color faded to black below the lip, and merged into ONE draw call.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @returns {{
 *   group: THREE.Group,
 *   bodies: any[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
function buildPitRingDressing(scene, world, stock) {
  const group = new THREE.Group();
  const OUT = PIT_DRESSING_OUT;

  // Colliders for every silhouette — a launched cart hits them instead of ghosting
  // through. One fixed body; cuboids reach down to the pit so nothing can slip under.
  // * STORE-PIT-WEDGE-1: friction matches the void-shaft walls and the arena cliff (0.05) —
  // * one rule, nothing out in the pit grips. These tops sit ABOVE the arena floor (gondolas
  // * +2.0, pallets +2.4) and run solid to the pit floor, while the fall KO only fires below
  // * y −18, so a gripping top is a ledge that holds a live cart 20 m above the kill line. Every
  // * top is under 1.25 m in its short axis — narrower than the 1.47 m cart — so with the grip
  // * gone a cart slides off instead of balancing. They stay solid: the clang on the way past
  // * is deliberate, and removing it would just re-create the ghost-through complaint.
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0));
  const addCollider = (hx, topY, hz, px, pz) => {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, (topY - PIT_FLOOR_Y) / 2, hz)
        .setTranslation(px, (topY + PIT_FLOOR_Y) / 2, pz)
        .setFriction(0.05)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min) // STORE-WALL-SLIDE-1
        .setRestitution(0.3),
      body,
    );
  };

  for (let side = 0; side < 4; side += 1) {
    const { toWorld, alongIsX } = wallFrame(side);
    const o = OUT - WALL_HALF;
    const dim = (along, radial) => (alongIsX ? [along, radial] : [radial, along]);

    {
      const [sx, sz] = dim(1.15, PIT_DRESSING_GONDOLA_LEN);
      const [px, , pz] = toWorld(-4, 0, o);
      addCollider(sx / 2, 2.0, sz / 2, px, pz);
    }

    if (side === 0 || side === 2) {
      const [px, , pz] = toWorld(30, 0, o);
      const [s1x, s1z] = dim(1.25, 1.25);
      addCollider(s1x / 2, 2.4, s1z / 2, px, pz);
    }
  }

  {
    const { toWorld } = wallFrame(1);
    const o = OUT - WALL_HALF;
    const [cx, , cz] = toWorld(30, 0, o);
    addCollider(1.6, 1.5, 0.4, cx, cz);
  }

  const map = buildPitSurfaceAtlas();
  const mat = new THREE.MeshStandardMaterial({
    map, roughness: 0.86, metalness: 0.02, vertexColors: true,
  });
  const merged = buildStoreroomsPitDressingGeometry(stock);
  group.add(new THREE.Mesh(merged, mat));

  scene.add(group);
  return { group, bodies: [body], ownedGeometries: [merged], ownedMaterials: [mat], ownedTextures: [map] };
}

// One sheet for the entire perimeter. Keep the shelf ends legible from the floor.
function buildPitSurfaceAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0x5a1e);
  const rect = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  for (let tile = 0; tile < 7; tile++) {
    ctx.save();
    ctx.translate(tile % 4 * 128, Math.floor(tile / 4) * 128);
    rect("#eee9df", 0, 0, 128, 128);
    if (tile === 0) { // Rolled steel edges and rust chips
      for (const y of [7, 120]) rect("#756a58", 0, y, 128, 2);
      for (let i = 0; i < 40; i++) rect("#91573288", rng() * 120, 6 + rng() * 6, 3, 1);
    } else if (tile === 1) { // Packing tape, shipping label and barcode
      rect("#cab283", 54, 0, 20, 128);
      rect("#fffefa", 15, 53, 36, 28);
      for (let x = 19; x < 47; x += 3) rect("#312a24", x, 62, 1 + rng(), 13);
    } else if (tile === 2) {
      for (let i = 0; i < 90; i++) rect("#80511d33", rng() * 120, rng() * 128, rng() * 72, 1);
    } else if (tile === 3) {
      for (let y = 4; y < 124; y += 9) {
        rect("#83919f66", 0, y, 128, 2);
        rect("#ffffff", 0, y + 2, 128, 2);
      }
    } else if (tile === 4) {
      for (let x = 0; x < 128; x += 4) rect("#989898", x, 0, 1, 128);
    } else if (tile === 5) {
      for (let y = 81; y < 106; y += 5) rect("#3e372c", 25, y, 78, 2);
    } else { // Repeated, obsolete aisle marker on a perforated end panel
      for (let y = 8; y < 124; y += 5) {
        for (let x = 9; x < 124; x += 7) rect("#594f41", x, y, 2, 1.5);
      }
      rect("#44392a", 9, 12, 110, 34);
      rect("#d89437", 9, 46, 110, 4);
      ctx.font = "bold 32px sans-serif";
      ctx.fillStyle = "#fff5cf";
      ctx.fillText("07", 44, 40);
      for (const y of [68, 96, 119]) rect("#66594a", 5, y, 118, 3);
    }
    for (let i = 0; i < 1600; i++) rect("#392e2326", rng() * 128, rng() * 128, 1, 1);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ===== Quiet uncanny details (EXIT to nowhere, stopped clock, painted arrows) =====

/**
 * Quiet wrongnesses: a failing EXIT on a freestanding post (readable in match) plus a
 * few faded tile arrows at the edge band. Keeps the hole-side set clean.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @returns {{
 *   group: THREE.Group,
 *   bodies: any[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
function buildUncannyDetails(scene, world) {
  const group = new THREE.Group();
  const bodies = [];
  const ownedGeometries = [];
  const ownedMaterials = [];
  const ownedTextures = [];
  const arrowRng = makeRng(0xa2207001);

  // * The freestanding EXIT sign + post were removed entirely (run-5: "exit sign on
  // * storerooms needs to be removed"). History: it originally lived on drivable
  // * tile with a collider and wedged carts (playtest 2026-07-15), was demoted to
  // * background dressing past the floor edge, and never earned its keep.

  // Faded painted arrows on the tile edge band (away from the EXIT hole).
  const arrowCanvas = document.createElement("canvas");
  arrowCanvas.width = 128;
  arrowCanvas.height = 128;
  {
    const ctx = arrowCanvas.getContext("2d");
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(232,228,214,0.9)";
    ctx.beginPath();
    ctx.moveTo(64, 14);
    ctx.lineTo(104, 62);
    ctx.lineTo(82, 62);
    ctx.lineTo(82, 112);
    ctx.lineTo(46, 112);
    ctx.lineTo(46, 62);
    ctx.lineTo(24, 62);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 46; i += 1) {
      ctx.beginPath();
      ctx.arc(arrowRng() * 128, arrowRng() * 128, 2 + arrowRng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }
  const arrowTex = new THREE.CanvasTexture(arrowCanvas);
  ownedTextures.push(arrowTex);
  const arrowGeo = new THREE.PlaneGeometry(1.45, 1.45);
  const arrowMat = new THREE.MeshStandardMaterial({
    map: arrowTex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  ownedGeometries.push(arrowGeo);
  ownedMaterials.push(arrowMat);

  const arrowSpots = [
    [33.5, 6, Math.PI / 2],
    [-8, 33.5, 0],
    [27, 27, Math.PI + Math.PI / 4],
  ];
  for (const [ax, az, yaw] of arrowSpots) {
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.name = "storerooms-floor-arrow";
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = yaw;
    arrow.position.set(ax, 0.02, az);
    group.add(arrow);
  }

  scene.add(group);
  return { group, bodies, ownedGeometries, ownedMaterials, ownedTextures };
}

// ===== Floor storytelling decals (play surface only) =====

// * Decal quad size in metres. `getWetStainPlacements` needs the same half-extent the mesh
// * builder below renders, so the plane is built from this one constant rather than a literal.
const WET_STAIN_QUAD_M = 3.2;
// * A flat quad may only cover one planar floor patch: every footprint corner must sample the
// * centre's height within this much, else the quad bridges a chamfer lip or a void mouth.
const WET_STAIN_FLAT_EPS = 1e-3;

/**
 * Where the wet stains go and — the point of this function — how high they sit.
 *
 * Exported pure because the placement is the bug this card exists to fix: a stain is a flat quad
 * over a floor with chamfered lips, so its height has to come from `getFloorSurfaceY`, and its
 * whole footprint has to belong to one planar patch. The old code hardcoded `0.018` and sampled
 * the surface only as a `=== null` test, which floated the (−15, 24) stain 0.175 m over the
 * (−20, 20) void's chamfer ramp (tile at −0.157 there) with its quad overhanging the hole;
 * sampling the centre alone still allowed a quad to straddle the lip. A stain is now rejected
 * unless the centre and all four footprint corners (`sx`/`sz`-scaled) sample the same height
 * within `WET_STAIN_FLAT_EPS` — one flat patch, never a ramp and never a ramp plus a hole.
 *
 * @returns {Array<{ x: number, z: number, y: number, sx: number, sz: number }>}
 */
export function getWetStainPlacements() {
  /** @type {Array<{ x: number, z: number, y: number, sx: number, sz: number }>} */
  const out = [];
  const quadHalf = WET_STAIN_QUAD_M / 2;
  for (const [gx, gz] of CEILING_GAP_SPOTS) {
    // Only stains on the play floor (inside arena half).
    if (Math.abs(gx) > ARENA_HALF - 2 || Math.abs(gz) > ARENA_HALF - 2) continue;
    const y = getFloorSurfaceY(gx, gz);
    if (y === null) continue;
    const sx = 0.85 + (Math.abs(gx) % 3) * 0.08;
    const sz = 0.9 + (Math.abs(gz) % 2) * 0.1;
    const hx = quadHalf * sx;
    const hz = quadHalf * sz;
    let planar = true;
    for (const [ox, oz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
      const cornerY = getFloorSurfaceY(gx + ox, gz + oz);
      if (cornerY === null || Math.abs(cornerY - y) > WET_STAIN_FLAT_EPS) {
        planar = false;
        break;
      }
    }
    if (!planar) continue;
    out.push({
      x: gx,
      z: gz,
      y: y + 0.012, // * proud of the flat deck the footprint was checked against
      sx,
      sz,
    });
  }
  return out;
}

/**
 * World-space tile decals: wet patches under ceiling gaps, caster tracks toward voids,
 * and faded hazard tape near hole lips. Pure visual, no physics.
 *
 * @param {THREE.Scene} scene
 * @returns {{
 *   group: THREE.Group,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
function buildFloorStoryDecals(scene) {
  const group = new THREE.Group();
  const ownedGeometries = [];
  const ownedMaterials = [];
  const ownedTextures = [];

  // --- Wet stain maps: albedo (mineral tide line) + roughness (the water itself) ---
  // * STORE-WETFLOOR-1. Two canvases, one footprint, because wetness is a ROUGHNESS phenomenon
  // * and the old single MeshBasicMaterial plate structurally could not express it: unlit at a
  // * fixed alpha, a stain can even read BRIGHTER than the tile in the dead quadrant. Core
  // * roughness ~0.26 against the tile's 0.45 lets the flickering troffers throw a moving
  // * sheen across it; the albedo stays a dark mineral ring with a hard tide line at the edge,
  // * which is the single detail that separates water damage from a spill.
  const WET_SIZE = 256;
  /** @type {Array<[number, number, number, number]>} u, v, radius, weight */
  const WET_LOBES = [
    [0.50, 0.52, 0.30, 1.0],
    [0.33, 0.44, 0.19, 0.85],
    [0.65, 0.61, 0.21, 0.8],
    [0.45, 0.35, 0.14, 0.7],
    [0.58, 0.70, 0.12, 0.6],
  ];

  const wetCanvas = document.createElement("canvas");
  wetCanvas.width = wetCanvas.height = WET_SIZE;
  {
    const ctx = wetCanvas.getContext("2d");
    ctx.clearRect(0, 0, WET_SIZE, WET_SIZE);
    for (const [u, v, r, w] of WET_LOBES) {
      const cx = u * WET_SIZE;
      const cy = v * WET_SIZE;
      const rad = r * WET_SIZE;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      g.addColorStop(0, `rgba(14, 17, 22, ${0.82 * w})`);
      g.addColorStop(0.62, `rgba(18, 22, 28, ${0.62 * w})`);
      g.addColorStop(0.9, `rgba(30, 34, 40, ${0.26 * w})`);
      g.addColorStop(1, "rgba(48, 50, 52, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, WET_SIZE, WET_SIZE);
    }
    // Hard mineral tide line, irregular because no industrial floor is level.
    ctx.strokeStyle = "rgba(18, 20, 24, 0.5)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 72; i += 1) {
      const a = (i / 72) * Math.PI * 2;
      const rr = WET_SIZE * (0.335 + 0.022 * Math.sin(a * 3 + 0.7) + 0.014 * Math.cos(a * 5 - 1.1));
      const x = WET_SIZE * 0.5 + Math.cos(a) * rr;
      const y = WET_SIZE * 0.52 + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const wetTex = new THREE.CanvasTexture(wetCanvas);
  // * Albedo, so sRGB — the sibling roughness canvas below is data and stays NoColorSpace.
  wetTex.colorSpace = THREE.SRGBColorSpace;
  ownedTextures.push(wetTex);

  const wetRoughCanvas = document.createElement("canvas");
  wetRoughCanvas.width = wetRoughCanvas.height = WET_SIZE;
  {
    const ctx = wetRoughCanvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; // rough everywhere the water is not
    ctx.fillRect(0, 0, WET_SIZE, WET_SIZE);
    for (const [u, v, r, w] of WET_LOBES) {
      const cx = u * WET_SIZE;
      const cy = v * WET_SIZE;
      const rad = r * WET_SIZE;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      // * Green channel is what three samples: 0.26 wet core → 1.0 dry tile at the rim.
      const core = Math.round(255 * (1 - 0.66 * w));
      g.addColorStop(0, `rgb(${core}, ${core}, ${core})`);
      g.addColorStop(0.72, `rgb(${Math.min(255, core + 70)}, ${Math.min(255, core + 70)}, ${Math.min(255, core + 70)})`);
      g.addColorStop(1, "rgb(255, 255, 255)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, WET_SIZE, WET_SIZE);
    }
  }
  const wetRoughTex = new THREE.CanvasTexture(wetRoughCanvas);
  // * Vector-ish data, never colour: an sRGB decode would bend the wet core.
  wetRoughTex.colorSpace = THREE.NoColorSpace;
  ownedTextures.push(wetRoughTex);

  const wetMat = new THREE.MeshStandardMaterial({
    map: wetTex,
    roughnessMap: wetRoughTex,
    roughness: 1.0,
    metalness: 0.0,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  ownedMaterials.push(wetMat);
  const wetGeo = new THREE.PlaneGeometry(WET_STAIN_QUAD_M, WET_STAIN_QUAD_M);
  ownedGeometries.push(wetGeo);

  for (const stain of getWetStainPlacements()) {
    const m = new THREE.Mesh(wetGeo, wetMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(stain.x, stain.y, stain.z);
    m.scale.set(stain.sx, stain.sz, 1);
    group.add(m);
  }

  // --- Caster wheel tracks (thin dark strips between center and holes) ---
  const trackCanvas = document.createElement("canvas");
  trackCanvas.width = 32;
  trackCanvas.height = 128;
  const ink = trackCanvas.getContext("2d");
  const rubber = makeRng(0xc457);
  for (let y = 0; y < 128; y++) {
    ink.fillStyle = "rgba(255,255,255," + (0.4 + rubber() * 0.6) + ")";
    ink.fillRect(rubber() * 4, y, 25 + rubber() * 3, 1);
  }
  const trackTex = new THREE.CanvasTexture(trackCanvas);
  ownedTextures.push(trackTex);
  const trackMat = new THREE.MeshBasicMaterial({ map: trackTex,
    color: 0x1a1814,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  ownedMaterials.push(trackMat);
  const trackGeo = new THREE.PlaneGeometry(1, 1);
  ownedGeometries.push(trackGeo);

  const trackPaths = [
    { x0: 0, z0: 6, x1: HOLE_CENTER - 5, z1: HOLE_CENTER - 5 },
    { x0: 0, z0: -6, x1: -HOLE_CENTER + 5, z1: -HOLE_CENTER + 5 },
    { x0: 8, z0: 0, x1: HOLE_CENTER - 5, z1: -HOLE_CENTER + 5 },
    { x0: -8, z0: 0, x1: -HOLE_CENTER + 5, z1: HOLE_CENTER - 5 },
  ];
  for (const p of trackPaths) {
    const mx = (p.x0 + p.x1) / 2;
    const mz = (p.z0 + p.z1) / 2;
    const dx = p.x1 - p.x0;
    const dz = p.z1 - p.z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    // Twin wheel ruts.
    for (const side of [-0.35, 0.35]) {
      const m = new THREE.Mesh(trackGeo, trackMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = yaw;
      m.position.set(mx + Math.cos(yaw) * side, 0.015, mz - Math.sin(yaw) * side);
      m.scale.set(0.14, len, 1);
      group.add(m);
    }
  }

  // --- Hazard tape chevrons near each hole lip (yellow/black stripe plane) ---
  const tapeCanvas = document.createElement("canvas");
  tapeCanvas.width = 128;
  tapeCanvas.height = 32;
  {
    const ctx = tapeCanvas.getContext("2d");
    for (let i = 0; i < 8; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? "#c9a010" : "#1a1810";
      ctx.fillRect(i * 16, 0, 16, 32);
    }
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 128, 32);
  }
  const tapeTex = new THREE.CanvasTexture(tapeCanvas);
  tapeTex.wrapS = THREE.RepeatWrapping;
  tapeTex.repeat.set(2, 1);
  ownedTextures.push(tapeTex);
  const tapeMat = new THREE.MeshBasicMaterial({
    map: tapeTex,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  ownedMaterials.push(tapeMat);
  const tapeGeo = new THREE.PlaneGeometry(2.4, 0.35);
  ownedGeometries.push(tapeGeo);

  // * Square voids: a circular offset from the hole center still lands INSIDE the square
  // * (Chebyshev edge is HOLE_HALF·√2 along the diagonal). Step axis-aligned past the
  // * hole half-extent + chamfer lip onto flat tile, on the two faces toward center.
  const tapeClear = HOLE_HALF + HOLE_CHAMFER_W + 0.45;
  for (const h of HOLE_CENTERS) {
    const sx = Math.sign(h.x) || 1;
    const sz = Math.sign(h.z) || 1;
    // West/east inward face (strip runs along Z) + south/north inward face (along X).
    const faces = [
      { tx: h.x - sx * tapeClear, tz: h.z, yaw: Math.PI / 2 },
      { tx: h.x, tz: h.z - sz * tapeClear, yaw: 0 },
    ];
    for (const f of faces) {
      const surfaceY = getFloorSurfaceY(f.tx, f.tz);
      if (surfaceY === null) continue; // still in a void — skip
      const m = new THREE.Mesh(tapeGeo, tapeMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = f.yaw;
      m.position.set(f.tx, surfaceY + 0.02, f.tz);
      group.add(m);
    }
  }

  scene.add(group);
  return { group, ownedGeometries, ownedMaterials, ownedTextures };
}

// ===== Doorways to nowhere =====

/**
 * Recessed architectural doorways on the walls: two deepened dark corridor alcoves (one
 * with a dim recessed hallway fluorescent strip + faded "STAFF ONLY" transom sign) and one
 * wallpapered-over sealed door with its molded steel frame left behind. All parts are
 * merged per material (5 draw calls total, down from 13). Pure visuals; nothing collides.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} metalTex
 * @param {THREE.Texture} diffuserTex
 * @param {THREE.Texture} wallpaperTex Shared wallpaper map for the sealed door fill.
 * @returns {{
 *   group: THREE.Group,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
function buildDoorways(scene, metalTex, diffuserTex, wallpaperTex) {
  const group = new THREE.Group();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // Human-scale commercial door openings with 0.46 m deep recessed steel surround
  // (back plane at o = -0.50 clears the -0.48 baseboard lip; outer casing at o = -0.96
  // stays cleanly inside the 1.5 m sparse shelf reveal and 2.6 m clear of the physics wall).
  const openW = 2.3;
  const openH = 4.4;
  const jambT = 0.20;
  const headerH = 0.24;
  const revealDepth = 0.46;
  const backOut = -0.50;
  const casingCenterOut = backOut - revealDepth * 0.5;
  const outerFaceOut = backOut - revealDepth;
  const jambHalf = openW / 2 + jambT * 0.5;

  const openingParts = [];
  const sealedParts = [];
  const frameParts = [];
  const stripParts = [];
  const signParts = [];

  const staffSignTex = buildStaffOnlySignTexture();

  const openingMat = new THREE.MeshBasicMaterial({ map: wallpaperTex, color: 0x050506 });
  // Sealed fill uses the real wallpaper so it reads as plastered/papered over.
  const sealedMat = new THREE.MeshStandardMaterial({
    map: wallpaperTex,
    color: 0xd8d0b6,
    roughness: 0.96,
    metalness: 0.0,
  });
  const frameMat = new THREE.MeshStandardMaterial({ map: metalTex,
    color: 0x4a4339,
    roughness: 0.78,
    metalness: 0.22,
  });
  // Warm recessed fluorescent strip — MeshBasic so it punches through fog as a "hallway continues".
  const stripMat = new THREE.MeshBasicMaterial({ map: diffuserTex, color: 0xffe9b0 });
  const staffSignMat = new THREE.MeshStandardMaterial({
    map: staffSignTex,
    color: 0xd4cebc,
    roughness: 0.9,
    metalness: 0.06,
  });

  // [side, along, variant] — sides 1 (-Z) and 3 (-X); all 3 clear concrete pillars (-54..-6,10,26,42).
  /** @type {Array<[number, number, "lit" | "sealed" | "dark"]>} */
  const doors = [
    [3, 6, "lit"], // recessed dark hallway with dim fluorescent strip + STAFF ONLY transom
    [1, -18, "sealed"], // wallpapered over, molded steel frame left behind
    [1, 34, "dark"], // plain deep dark corridor opening (shifted off pillar at a = 26)
  ];

  const pushPart = (list, geo, px, py, pz, ry = 0) => {
    if (ry !== 0) geo.rotateY(ry);
    geo.translate(px, py, pz);
    list.push(geo);
  };

  const midY = openH / 2;
  for (const [side, along, variant] of doors) {
    const { toWorld, alongIsX } = wallFrame(side);
    const dDim = (aSpan, oSpan) => (alongIsX ? [aSpan, oSpan] : [oSpan, aSpan]);
    const faceYaw = side === 1 ? 0 : Math.PI / 2;

    if (variant === "sealed") {
      // Recessed wallpapered fill with world-matching 2.5 m UV scale so stripes line up.
      const fillGeo = new THREE.PlaneGeometry(openW, openH);
      const uv = fillGeo.attributes.uv;
      for (let i = 0; i < uv.count; i += 1) {
        uv.setXY(i, uv.getX(i) * (openW / 2.5), uv.getY(i) * (openH / 2.5));
      }
      uv.needsUpdate = true;
      const [ox, , oz] = toWorld(along, 0, backOut - 0.04);
      pushPart(sealedParts, fillGeo, ox, midY, oz, faceYaw);
    } else {
      // Dark back-plane + recessed interior shadow jambs & soffit for real oblique depth.
      const backGeo = new THREE.PlaneGeometry(openW, openH);
      const [ox, , oz] = toWorld(along, 0, backOut);
      pushPart(openingParts, backGeo, ox, midY, oz, faceYaw);

      for (const sgn of [-1, 1]) {
        const revealGeo = new THREE.PlaneGeometry(revealDepth - 0.02, openH);
        const [rx, , rz] = toWorld(along + sgn * (openW * 0.5 - 0.01), 0, casingCenterOut);
        pushPart(openingParts, revealGeo, rx, midY, rz, faceYaw - sgn * (Math.PI / 2));
      }
      const soffitGeo = new THREE.PlaneGeometry(openW, revealDepth - 0.02);
      soffitGeo.rotateX(Math.PI / 2);
      const [tx, , tz] = toWorld(along, 0, casingCenterOut);
      pushPart(openingParts, soffitGeo, tx, openH - 0.01, tz, faceYaw);
    }

    if (variant === "lit") {
      // Warm recessed vertical fluorescent strip tucked deep inside the right corridor wall.
      const stripGeo = new THREE.PlaneGeometry(0.11, openH * 0.88);
      const [sx, , sz] = toWorld(along + openW * 0.34, 0, backOut - 0.03);
      pushPart(stripParts, stripGeo, sx, midY, sz, faceYaw);

      // Subtle perpendicular light spill strip along the inner right reveal.
      const spillGeo = new THREE.PlaneGeometry(0.16, openH * 0.82);
      const [lx, , lz] = toWorld(along + openW * 0.5 - 0.03, 0, backOut - 0.14);
      pushPart(stripParts, spillGeo, lx, midY, lz, faceYaw - Math.PI / 2);

      // Faded "STAFF ONLY" transom placard mounted cleanly above the lintel (y = 4.96, clears 4.5 m shelf).
      const signGeo = new THREE.PlaneGeometry(1.48, 0.37);
      const [px, , pz] = toWorld(along, 0, outerFaceOut - 0.05);
      pushPart(signParts, signGeo, px, openH + 0.56, pz, faceYaw);
    }

    // Deep molded steel door frame: left/right jambs, lintel header, outer trim flanges,
    // steel kick-plate threshold, and top-right hydraulic door-closer box + arm.
    for (const jambOff of [-jambHalf, jambHalf]) {
      const [jx, , jz] = toWorld(along + jambOff, 0, casingCenterOut);
      const [jsx, jsz] = dDim(jambT, revealDepth);
      pushBox(frameParts, jsx, openH + headerH, jsz, jx, midY + headerH * 0.5, jz, unitBox);
      // Outer architectural casing trim molding on the arena face.
      const [mx, , mz] = toWorld(along + jambOff + Math.sign(jambOff) * 0.04, 0, outerFaceOut - 0.03);
      const [msx, msz] = dDim(0.10, 0.06);
      pushBox(frameParts, msx, openH + headerH + 0.08, msz, mx, midY + headerH * 0.5, mz, unitBox);
    }
    // Lintel header + outer brow molding.
    {
      const [hx, , hz] = toWorld(along, 0, casingCenterOut);
      const [hsx, hsz] = dDim(openW + jambT * 2.0, revealDepth);
      pushBox(frameParts, hsx, headerH, hsz, hx, openH + headerH * 0.5, hz, unitBox);
      const [bx, , bz] = toWorld(along, 0, outerFaceOut - 0.03);
      const [bsx, bsz] = dDim(openW + jambT * 2.28, 0.07);
      pushBox(frameParts, bsx, 0.10, bsz, bx, openH + headerH + 0.03, bz, unitBox);
    }
    // Floor threshold kick-plate bar.
    {
      const [kx, , kz] = toWorld(along, 0, casingCenterOut);
      const [ksx, ksz] = dDim(openW + jambT * 2.0, revealDepth + 0.06);
      pushBox(frameParts, ksx, 0.08, ksz, kx, 0.04, kz, unitBox);
    }
    // Hydraulic door-closer housing on the top lintel face (not on the sealed door).
    if (variant !== "sealed") {
      const [cx, , cz] = toWorld(along + openW * 0.24, 0, outerFaceOut - 0.05);
      const [csx, csz] = dDim(0.42, 0.10);
      pushBox(frameParts, csx, 0.11, csz, cx, openH - 0.08, cz, unitBox);
    }
  }

  unitBox.dispose();

  const ownedGeometries = [];
  const ownedMaterials = [openingMat, sealedMat, frameMat, stripMat, staffSignMat];
  const ownedTextures = [staffSignTex];

  const mergeDoorBucket = (parts, mat) => {
    if (parts.length === 0) return;
    const merged = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    group.add(new THREE.Mesh(merged, mat));
    ownedGeometries.push(merged);
  };

  mergeDoorBucket(openingParts, openingMat);
  mergeDoorBucket(sealedParts, sealedMat);
  mergeDoorBucket(frameParts, frameMat);
  mergeDoorBucket(stripParts, stripMat);
  mergeDoorBucket(signParts, staffSignMat);

  scene.add(group);
  return { group, ownedGeometries, ownedMaterials, ownedTextures };
}

// ===== Dropped ceiling + fluorescent panels =====

/**
 * Ceiling-only visual panel classification. Keeps `getFixtureState()` untouched so the
 * frozen floor light-pool vertex bake stays bit-identical, while giving the center cell
 * `(2,2)` and the two fixture-anchored hero lights (`heroBuzz`, `heroSick`) their own
 * dedicated ceiling diffusers.
 *
 * @param {number} gx
 * @param {number} gz
 * @returns {"lit" | "dimA" | "dimB" | "dead" | "center" | "buzz" | "sick"}
 */
function getCeilingPanelKind(gx, gz) {
  if (gx === CENTER_FIXTURE_CELL[0] && gz === CENTER_FIXTURE_CELL[1]) return "center";
  if (gx === HERO_BUZZ_CELL[0] && gz === HERO_BUZZ_CELL[1]) return "buzz";
  if (gx === HERO_SICK_CELL[0] && gz === HERO_SICK_CELL[1]) return "sick";
  return getFixtureState(gx, gz);
}

/**
 * Single source of truth for anchored Storerooms ceiling hero fixtures/lights.
 * Exported for focused unit tests.
 */
export function getStoreroomsCeilingHeroLayout() {
  const centerXZ = fixtureWorldXZ(CENTER_FIXTURE_CELL[0], CENTER_FIXTURE_CELL[1]);
  const buzzXZ = fixtureWorldXZ(HERO_BUZZ_CELL[0], HERO_BUZZ_CELL[1]);
  const sickXZ = fixtureWorldXZ(HERO_SICK_CELL[0], HERO_SICK_CELL[1]);
  const [coolX, coolZ] = CEILING_GAP_SPOTS[HERO_COOL_GAP_INDEX] ?? [-20, 9];
  return {
    ceilingY: CEILING_Y,
    fixtureY: CEILING_FIXTURE_Y,
    panelW: CEILING_PANEL_W,
    panelD: CEILING_PANEL_D,
    gapSize: CEILING_GAP_SIZE,
    center: { x: centerXZ.x, y: CEILING_FIXTURE_Y - 0.06, z: centerXZ.z },
    heroBuzz: { x: buzzXZ.x, y: CEILING_FIXTURE_Y - 1.65, z: buzzXZ.z },
    heroSick: { x: sickXZ.x, y: CEILING_FIXTURE_Y - 1.65, z: sickXZ.z },
    heroCool: { x: coolX, y: CEILING_Y - 1.65, z: coolZ },
  };
}

/**
 * Patches a ceiling `MeshStandardMaterial` so fragments inside the 7 `CEILING_GAP_SPOTS`
 * openings are cleanly discarded, exposing the 3D recessed plenum pockets above `CEILING_Y`.
 * Safely chains onto any existing `onBeforeCompile` / `customProgramCacheKey`.
 *
 * @param {THREE.MeshStandardMaterial} material
 */
export function patchStoreroomsCeilingGapCutout(material) {
  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = typeof material.customProgramCacheKey === "function"
    ? material.customProgramCacheKey.bind(material)
    : null;
  material.customProgramCacheKey = () =>
    `${prevCacheKey ? prevCacheKey() : ""}|storeroomsCeilingGapCutoutV1`;

  const gapHalf = (CEILING_GAP_SIZE * 0.5).toFixed(3);
  const gapChecks = CEILING_GAP_SPOTS
    .map(([gx, gz]) => `max(abs(vStoreroomsCeilXZ.x - (${gx.toFixed(2)})), abs(vStoreroomsCeilXZ.y - (${gz.toFixed(2)}))) < ${gapHalf}`)
    .join(" ||\n        ");

  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === "function") prevCompile.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vStoreroomsCeilXZ;",
      )
      .replace(
        "#include <project_vertex>",
        [
          "#include <project_vertex>",
          "vec4 storeroomsCeilWorld = modelMatrix * vec4( transformed, 1.0 );",
          "vStoreroomsCeilXZ = storeroomsCeilWorld.xz;",
        ].join("\n"),
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vStoreroomsCeilXZ;",
      )
      .replace(
        "#include <clipping_planes_fragment>",
        [
          "#include <clipping_planes_fragment>",
          `if (${gapChecks}) discard;`,
        ].join("\n"),
      );
  };
  material.userData.storeroomsCeilingGapPatched = true;
  material.needsUpdate = true;
}

/**
 * Builds the subdivided dropped-ceiling acoustic plane (facing -Y, world XZ already baked
 * in local coordinates) with deterministic vertex-baked light pools around working fixtures,
 * dead-quadrant murk, world-anchored water stains at gap/sag spots, and wall-junction AO.
 * Exported for focused unit tests.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsCeilingGeometry() {
  const ceilSpan = WALL_HALF * 2;
  const segs = 48;
  const geo = new THREE.PlaneGeometry(ceilSpan, ceilSpan, segs, segs);
  geo.rotateX(Math.PI / 2); // face straight down (-Y); vertex X/Z are exact world XZ
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    // Upward soft bounce halo around active ceiling fixtures (including center 2,2 & sick 3,1).
    let bounce = 0;
    let sickTint = 0;
    for (let gx = 0; gx < CEILING_FIXTURE_GRID; gx += 1) {
      for (let gz = 0; gz < CEILING_FIXTURE_GRID; gz += 1) {
        const kind = getCeilingPanelKind(gx, gz);
        if (kind === "dead") continue;
        const { x: fx, z: fz } = fixtureWorldXZ(gx, gz);
        const d = Math.hypot((x - fx) * 0.72, z - fz);
        const radius = kind === "lit" || kind === "center" || kind === "sick" ? 5.6 : 4.2;
        const strength = kind === "lit" || kind === "center" ? 1.0 : kind === "sick" ? 0.85 : 0.45;
        const w = (1 - smooth01(d / radius)) * strength;
        bounce = Math.max(bounce, w);
        if (kind === "sick") sickTint = Math.max(sickTint, w);
      }
    }

    // Dead-quadrant murk (-X / +Z) and perimeter wall-junction AO.
    const deadMurk = getDeadZoneDarken(x, z);
    const edgeDist = Math.min(WALL_HALF - Math.abs(x), WALL_HALF - Math.abs(z));
    const wallAo = 1 - smooth01(edgeDist / 4.2);

    // World-anchored water-damage staining around ceiling gaps and sagging tiles (replaces
    // the 3,100 repeating water rings that used to be baked into the 2 m tile texture).
    let leak = 0;
    let leakRim = 0;
    for (const [gx, gz] of CEILING_GAP_SPOTS) {
      const d = Math.hypot(x - gx, z - gz);
      leak = Math.max(leak, (1 - smooth01(d / 3.8)) * 0.85);
      leakRim = Math.max(leakRim, Math.max(0, 1 - Math.abs(d - 2.85) / 0.55) * 0.65);
    }
    for (const [sx, sz] of CEILING_SAG_SPOTS) {
      const d = Math.hypot(x - sx, z - sz);
      leak = Math.max(leak, 1 - smooth01(d / 3.4));
      leakRim = Math.max(leakRim, Math.max(0, 1 - Math.abs(d - 2.55) / 0.50) * 0.55);
    }

    const lum = (0.94 + 0.18 * bounce) * (1 - 0.16 * deadMurk) * (1 - 0.15 * wallAo)
      * (1 - 0.38 * leak - 0.12 * leakRim);
    colors[i * 3] = Math.min(1.18, lum * (1 + 0.08 * leak + 0.05 * leakRim - 0.05 * sickTint));
    colors[i * 3 + 1] = Math.min(1.18, lum * (1 - 0.035 * leak - 0.03 * leakRim + 0.05 * sickTint));
    colors[i * 3 + 2] = Math.min(1.18, lum * (1 - 0.24 * leak - 0.12 * leakRim - 0.04 * sickTint));
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds one properly proportioned recessed commercial fluorescent troffer frame in local
 * space (`y = 0` at `CEILING_FIXTURE_Y`): outer housing collar seated flush to `CEILING_Y`,
 * mitered ceiling T-bar flange, and slim 3-bay underside louver ribs — zero protruding
 * 4.8 m end-rail ears. Exported for focused unit tests.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsTrofferFrameGeometry() {
  const parts = [];
  const add = (sx, sy, sz, px, py, pz) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(px, py, pz);
    parts.push(g);
  };

  const railT = 0.14;
  const collarH = 0.28; // spans y ∈ [-0.05, +0.23], seating cleanly against CEILING_Y (+0.22)
  const collarY = 0.09;
  const longLen = CEILING_PANEL_W + railT * 2; // 4.78 m
  const shortLen = CEILING_PANEL_D; // 1.85 m — meets inner face of long rails flush
  const longZ = CEILING_PANEL_D * 0.5 + railT * 0.5;
  const shortX = CEILING_PANEL_W * 0.5 + railT * 0.5;

  // Outer troffer housing collar (2 long + 2 properly sized short ends).
  add(longLen, collarH, railT, 0, collarY, longZ);
  add(longLen, collarH, railT, 0, collarY, -longZ);
  add(railT, collarH, shortLen, shortX, collarY, 0);
  add(railT, collarH, shortLen, -shortX, collarY, 0);

  // Subtle ceiling-plane T-bar flange seated right at the acoustic tiles.
  const flangeH = 0.04;
  const flangeW = 0.07;
  const flangeY = 0.20;
  add(longLen + flangeW * 2, flangeH, flangeW, 0, flangeY, longZ + railT * 0.5 + flangeW * 0.5);
  add(longLen + flangeW * 2, flangeH, flangeW, 0, flangeY, -(longZ + railT * 0.5 + flangeW * 0.5));
  add(flangeW, flangeH, shortLen + railT * 2, shortX + railT * 0.5 + flangeW * 0.5, flangeY, 0);
  add(flangeW, flangeH, shortLen + railT * 2, -(shortX + railT * 0.5 + flangeW * 0.5), flangeY, 0);

  // Slim underside louver dividers (clear of diffuser bottom at y = -0.11).
  const ribY = -0.118;
  add(0.045, 0.028, CEILING_PANEL_D + 0.02, -0.78, ribY, 0);
  add(0.045, 0.028, CEILING_PANEL_D + 0.02, 0.78, ribY, 0);
  add(CEILING_PANEL_W + 0.02, 0.024, 0.04, 0, ribY, 0);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a single merged 4-blade pitched exhaust-fan impeller + cylindrical motor hub
 * (1 draw call instead of 3). Exported for focused unit tests.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsFanImpellerGeometry() {
  const parts = [];
  const hub = new THREE.CylinderGeometry(0.18, 0.20, 0.24, 12);
  parts.push(hub);
  const cap = new THREE.CylinderGeometry(0.12, 0.14, 0.06, 10);
  cap.translate(0, -0.14, 0);
  parts.push(cap);

  for (let i = 0; i < 4; i += 1) {
    const blade = new THREE.BoxGeometry(0.68, 0.024, 0.24);
    blade.rotateX(0.24); // aerodynamic pitch
    blade.translate(0.45, 0, 0);
    blade.rotateY((i * Math.PI) / 2);
    parts.push(blade);
  }

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds one merged tapered air-haze frustum mesh positioned beneath every active lit
 * fluorescent fixture (including center 2,2). Rendered with Fresnel-softened NormalBlending
 * well below bloom threshold on High/Medium and hidden on Low. Exported for tests.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsCeilingAirHazeGeometry() {
  const parts = [];
  const coneH = 4.6;
  const topY = CEILING_FIXTURE_Y - 0.16;
  const midY = topY - coneH * 0.5;
  const template = new THREE.CylinderGeometry(1.55, 2.75, coneH, 12, 1, true);

  for (let gx = 0; gx < CEILING_FIXTURE_GRID; gx += 1) {
    for (let gz = 0; gz < CEILING_FIXTURE_GRID; gz += 1) {
      const kind = getCeilingPanelKind(gx, gz);
      if (kind !== "lit" && kind !== "center") continue;
      const { x: fx, z: fz } = fixtureWorldXZ(gx, gz);
      const cone = template.clone();
      // Elongate along X to match the 4.5 × 1.85 m rectangular troffer footprint.
      cone.scale(1.38, 1.0, 0.68);
      cone.translate(fx, midY, fz);
      parts.push(cone);
    }
  }

  template.dispose();
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds the dropped acoustic-tile ceiling and an overhead grid of recessed fluorescent
 * fixtures, recessed 3D plenum gaps, sculpted exhaust fan, wall cornice trim, and subtle
 * fluorescent air-haze cones. Lit panels use prismatic diffuser maps + bloom for fixture
 * glow and downward SpotLights so active fluorescents wash the arena below.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} metalTex
 * @param {import("@dimforge/rapier3d").World} world
 * @param {THREE.Texture} ceilingTex
 * @param {THREE.Texture} diffuserTex
 * @param {number} [fogDensity]
 * @returns {{
 *   group: THREE.Group,
 *   body: any,
 *   airHazeMesh: THREE.Mesh,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   update: (timeMs: number, steady?: boolean) => void,
 *   spots: Array<{ gx: number, gz: number, light: THREE.SpotLight }>,
 * }}
 */
function buildCeiling(scene, metalTex, world, ceilingTex, diffuserTex, fogDensity = 0.021) {
  const group = new THREE.Group();
  const ownedGeometries = [];
  const ownedMaterials = [];

  // Subdivided ceiling plane with vertex-baked light pools, dead-quadrant murk, leak
  // staining, and crisp shader cutouts at the 7 CEILING_GAP_SPOTS openings.
  const ceilSpan = WALL_HALF * 2;
  const ceilGeo = buildStoreroomsCeilingGeometry();
  ceilingTex.repeat.set(ceilSpan / 2, ceilSpan / 2); // ~2m acoustic tiles
  const ceilMatRaw = new THREE.MeshStandardMaterial({
    map: ceilingTex,
    color: 0xd8d2be, // SRGBColorSpace albedo-parity with prior untagged canvas
    roughness: 0.95,
    metalness: 0.0,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  const webGpuTsl = getWebGpuTsl();
  let ceilMat;
  if (webGpuTsl?.createStoreroomsCeilingTsl) {
    ceilMat = webGpuTsl.createStoreroomsCeilingTsl(ceilMatRaw, CEILING_GAP_SPOTS, CEILING_GAP_SIZE * 0.5);
    ceilMatRaw.dispose();
  } else {
    ceilMat = ceilMatRaw;
    patchStoreroomsCeilingGapCutout(ceilMat);
  }
  ownedGeometries.push(ceilGeo);
  ownedMaterials.push(ceilMat);
  const ceiling = new THREE.Mesh(ceilGeo, ceilMat);
  ceiling.position.y = CEILING_Y;
  group.add(ceiling);

  // Recessed commercial troffer frame & prismatic diffuser materials.
  const frameMat = new THREE.MeshStandardMaterial({ map: metalTex,
    color: 0x3a382f, roughness: 0.7, metalness: 0.3,
  });
  const litMat = new THREE.MeshStandardMaterial({
    map: diffuserTex,
    emissiveMap: diffuserTex,
    color: 0xfff8e6,
    emissive: 0xfff2d2,
    emissiveIntensity: 1.85,
    roughness: 0.48,
    metalness: 0.0,
  });
  // * Two dim buckets with independent arrhythmic flicker (driven from update()) — the
  // * building's fixtures failing out of sync with each other, at zero light cost.
  const dimMatA = new THREE.MeshStandardMaterial({
    map: diffuserTex,
    emissiveMap: diffuserTex,
    color: 0xb7ad8e,
    emissive: 0xb7a87a,
    emissiveIntensity: 0.56,
    roughness: 0.58,
    metalness: 0.0,
  });
  const dimMatB = dimMatA.clone();
  // * Buzzing fixture in the dead quadrant (cell 1,3) — drives heroBuzz visually.
  const buzzMat = new THREE.MeshStandardMaterial({
    map: diffuserTex,
    emissiveMap: diffuserTex,
    color: 0xd6caa0,
    emissive: 0xffe2a8,
    emissiveIntensity: 1.15,
    roughness: 0.56,
    metalness: 0.0,
  });
  // * Sickly green-yellow supermarket fixture (cell 3,1) — drives heroSick visually.
  const sickMat = new THREE.MeshStandardMaterial({
    map: diffuserTex,
    emissiveMap: diffuserTex,
    color: 0xc2d0a8,
    emissive: 0xb8cf96,
    emissiveIntensity: 1.48,
    roughness: 0.52,
    metalness: 0.0,
  });
  const deadMat = new THREE.MeshStandardMaterial({
    map: diffuserTex,
    color: 0x6c685a,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    roughness: 0.78,
    metalness: 0.0,
  });
  ownedMaterials.push(frameMat, litMat, dimMatA, dimMatB, buzzMat, sickMat, deadMat);

  const trofferTemplate = buildStoreroomsTrofferFrameGeometry();
  const panelGeo = new THREE.BoxGeometry(CEILING_PANEL_W, CEILING_PANEL_H, CEILING_PANEL_D);

  /** @type {THREE.BufferGeometry[]} */
  const railParts = [];
  /** @type {Record<"lit" | "dimA" | "dimB" | "buzz" | "sick" | "dead", THREE.BufferGeometry[]>} */
  const panelParts = { lit: [], dimA: [], dimB: [], buzz: [], sick: [], dead: [] };

  // * Collected for applyQualityTier() (initBackroomsSupermarket).
  /** @type {Array<{ gx: number, gz: number, light: THREE.SpotLight }>} */
  const spots = [];

  const grid = CEILING_FIXTURE_GRID;
  const fixtureY = CEILING_FIXTURE_Y;
  // * Soft cones aimed lower so visible elliptical pools land on tile and carts
  // * from the 14.5m ceiling while dead quadrants stay darker (STORE-GFX-LIGHT-1).
  const spotIntensity = 28;
  const spotDistance = 34;
  const spotAngle = Math.PI / 4.8;
  const spotPenumbra = 0.82;
  const spotDecay = 1.75;
  const spotTargetY = 1.6;

  // Two specific dead diffusers sit slightly askew in their frames (subtle lived-in decay).
  const askewDeadCells = new Set(["0,3", "1,1"]);

  for (let gx = 0; gx < grid; gx += 1) {
    for (let gz = 0; gz < grid; gz += 1) {
      const { x: px, z: pz } = fixtureWorldXZ(gx, gz);
      const kind = getCeilingPanelKind(gx, gz);

      // Every cell gets a properly proportioned recessed troffer frame.
      const tf = trofferTemplate.clone();
      tf.translate(px, fixtureY, pz);
      railParts.push(tf);

      // Cell (2,2) ("center") is built and animated by buildFurniturePileSpotlight().
      if (kind !== "center") {
        const pg = panelGeo.clone();
        if (kind === "dead" && askewDeadCells.has(`${gx},${gz}`)) {
          pg.rotateX(0.085);
          pg.rotateZ(gx === 0 ? 0.04 : -0.035);
          pg.translate(px, fixtureY - 0.14, pz + 0.04);
        } else {
          pg.translate(px, fixtureY - 0.06, pz);
        }
        panelParts[kind].push(pg);
      }

      // Preserve the exact 7 grid SpotLights driven by getFixtureState === "lit" (including 3,1).
      if (getFixtureState(gx, gz) === "lit") {
        const spotColor = kind === "sick" ? 0xdce8be : 0xfff0cf;
        const spot = new THREE.SpotLight(
          spotColor,
          spotIntensity,
          spotDistance,
          spotAngle,
          spotPenumbra,
          spotDecay,
        );
        spot.position.set(px, fixtureY - 0.14, pz);
        spot.target.position.set(px, spotTargetY, pz);
        group.add(spot.target);
        group.add(spot);
        spots.push({ gx, gz, light: spot });
      }
    }
  }

  // Wall-ceiling perimeter cornice angle-trim molding (closes the raw drywall/ceiling seam).
  {
    const corniceH = 0.24;
    const corniceD = 0.22;
    const corniceY = CEILING_Y - corniceH * 0.5;
    const span = WALL_HALF * 2 - 0.2;
    const off = WALL_HALF - corniceD * 0.5 - 0.05;
    for (const sz of [off, -off]) {
      const strip = new THREE.BoxGeometry(span, corniceH, corniceD);
      strip.translate(0, corniceY, sz);
      railParts.push(strip);
    }
    for (const sx of [off, -off]) {
      const strip = new THREE.BoxGeometry(corniceD, corniceH, span);
      strip.translate(sx, corniceY, 0);
      railParts.push(strip);
    }
  }

  // ----- Decay dressing: recessed 3D plenum openings (joists, HVAC ducts, conduit, cables)
  // ----- and water-stained textured sagging tiles. All merged into shared buckets.
  const gapMat = new THREE.MeshBasicMaterial({ map: metalTex,
    color: 0xffffff,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  const sagMat = new THREE.MeshStandardMaterial({
    map: ceilingTex,
    color: 0xd2c9b0,
    roughness: 0.96,
    metalness: 0.0,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  ownedMaterials.push(gapMat, sagMat);

  /** @type {THREE.BufferGeometry[]} */
  const gapParts = [];
  /** @type {THREE.BufferGeometry[]} */
  const sagParts = [];

  const pushColoredPlane = (list, w, h, posX, posY, posZ, rotX, rotY, topRgb, botRgb) => {
    const g = new THREE.PlaneGeometry(w, h);
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    for (let vi = 0; vi < p.count; vi += 1) {
      const isTop = p.getY(vi) >= 0;
      const rgb = isTop ? topRgb : botRgb;
      c[vi * 3] = rgb[0];
      c[vi * 3 + 1] = rgb[1];
      c[vi * 3 + 2] = rgb[2];
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    if (rotX) g.rotateX(rotX);
    if (rotY) g.rotateY(rotY);
    g.translate(posX, posY, posZ);
    list.push(g);
  };

  const gapSpots = CEILING_GAP_SPOTS;
  const gapHalf = CEILING_GAP_SIZE * 0.5;
  const plenumH = CEILING_PLENUM_DEPTH;
  const plenumMidY = CEILING_Y + plenumH * 0.5;
  const plenumTopY = CEILING_Y + plenumH;
  const cableGeo = new THREE.BoxGeometry(0.045, 1, 0.045);

  for (let i = 0; i < gapSpots.length; i += 1) {
    const [gx2, gz2] = gapSpots[i];
    const isCoolPlenum = i === HERO_COOL_GAP_INDEX;

    // 4 inward-facing plenum walls + overhead plenum roof inside the shader-cut opening.
    const wallTopRgb = isCoolPlenum ? [0.10, 0.14, 0.21] : [0.025, 0.024, 0.028];
    const wallBotRgb = isCoolPlenum ? [0.05, 0.07, 0.10] : [0.032, 0.030, 0.032];
    const roofRgb = isCoolPlenum ? [0.20, 0.30, 0.44] : [0.018, 0.018, 0.022];

    pushColoredPlane(gapParts, CEILING_GAP_SIZE, plenumH, gx2, plenumMidY, gz2 - gapHalf, 0, 0, wallTopRgb, wallBotRgb);
    pushColoredPlane(gapParts, CEILING_GAP_SIZE, plenumH, gx2, plenumMidY, gz2 + gapHalf, 0, Math.PI, wallTopRgb, wallBotRgb);
    pushColoredPlane(gapParts, CEILING_GAP_SIZE, plenumH, gx2 - gapHalf, plenumMidY, gz2, 0, Math.PI / 2, wallTopRgb, wallBotRgb);
    pushColoredPlane(gapParts, CEILING_GAP_SIZE, plenumH, gx2 + gapHalf, plenumMidY, gz2, 0, -Math.PI / 2, wallTopRgb, wallBotRgb);
    pushColoredPlane(gapParts, CEILING_GAP_SIZE, CEILING_GAP_SIZE, gx2, plenumTopY, gz2, Math.PI / 2, 0, roofRgb, roofRgb);

    if (isCoolPlenum) {
      // Faint cool maintenance strip tucked high inside the open plenum (visual source for heroCool).
      const stripRgb = [0.55, 0.72, 0.92];
      pushColoredPlane(gapParts, 1.25, 0.22, gx2, plenumTopY - 0.12, gz2 - 0.18, Math.PI / 2, 0, stripRgb, stripRgb);
    }

    // Exposed T-bar rim bezel around the removed tile.
    const rimOffsets = [
      [0, gapHalf + 0.055, CEILING_GAP_SIZE + 0.22, 0.11],
      [0, -(gapHalf + 0.055), CEILING_GAP_SIZE + 0.22, 0.11],
      [gapHalf + 0.055, 0, 0.11, CEILING_GAP_SIZE],
      [-(gapHalf + 0.055), 0, 0.11, CEILING_GAP_SIZE],
    ];
    for (const [ox, oz, sx, sz] of rimOffsets) {
      const rim = new THREE.BoxGeometry(sx, 0.07, sz);
      rim.translate(gx2 + ox, CEILING_Y - 0.035, gz2 + oz);
      railParts.push(rim);
    }

    // Overhead plenum hardware: steel I-beam joist + galvanized HVAC duct / conduit pipe.
    if (i === 0) {
      // Octagonal fan housing collar seated inside the exhaust-fan opening.
      const collarR = 0.86;
      for (let s = 0; s < 8; s += 1) {
        const ang = (s / 8) * Math.PI * 2;
        const seg = new THREE.BoxGeometry(0.72, 0.28, 0.07);
        seg.rotateY(-ang + Math.PI / 2);
        seg.translate(gx2 + Math.cos(ang) * collarR, CEILING_Y + 0.06, gz2 + Math.sin(ang) * collarR);
        railParts.push(seg);
      }
      // Support crossbar holding the exhaust motor hub inside the plenum.
      const brace = new THREE.BoxGeometry(CEILING_GAP_SIZE - 0.08, 0.08, 0.12);
      brace.translate(gx2, CEILING_Y + 0.28, gz2);
      railParts.push(brace);
    } else {
      const alongX = i % 2 === 0;
      const joistOff = (i % 3 - 1) * 0.24;
      const web = new THREE.BoxGeometry(
        alongX ? CEILING_GAP_SIZE - 0.04 : 0.05,
        0.24,
        alongX ? 0.05 : CEILING_GAP_SIZE - 0.04,
      );
      web.translate(gx2 + (alongX ? 0 : joistOff), CEILING_Y + 0.56, gz2 + (alongX ? joistOff : 0));
      railParts.push(web);

      const flange = new THREE.BoxGeometry(
        alongX ? CEILING_GAP_SIZE - 0.04 : 0.18,
        0.04,
        alongX ? 0.18 : CEILING_GAP_SIZE - 0.04,
      );
      flange.translate(gx2 + (alongX ? 0 : joistOff), CEILING_Y + 0.44, gz2 + (alongX ? joistOff : 0));
      railParts.push(flange);

      // Transverse galvanized HVAC duct stub or conduit pipe higher in the plenum.
      const duct = new THREE.BoxGeometry(
        alongX ? 0.42 : CEILING_GAP_SIZE - 0.06,
        0.26,
        alongX ? CEILING_GAP_SIZE - 0.06 : 0.42,
      );
      duct.translate(gx2 + (alongX ? -0.32 : 0), CEILING_Y + 0.92, gz2 + (alongX ? 0 : 0.28));
      railParts.push(duct);
    }

    // Frayed electrical conduit/cable drooping down from odd gaps (never on the fan gap).
    if (i > 0 && i % 2 === 1) {
      const len = 0.95 + (i % 3) * 0.35;
      const cable = cableGeo.clone();
      cable.scale(1, len, 1);
      cable.rotateZ(0.09 * (i % 4 === 1 ? 1 : -1));
      cable.translate(gx2 + 0.62, CEILING_Y + 0.25 - len * 0.5, gz2 - 0.52);
      railParts.push(cable);
    }
  }
  cableGeo.dispose();

  // Sagging, water-stained acoustic tiles: 4×4 bowed planes carrying real ceilingTex +
  // radial tea-brown leak tide-line vertex darkening (no more bare brown squares).
  for (const [sx2, sz2, sag] of CEILING_SAG_SPOTS) {
    const sagGeo = new THREE.PlaneGeometry(2, 2, 4, 4);
    const pos = sagGeo.attributes.position;
    const uv = sagGeo.attributes.uv;
    const col = new Float32Array(pos.count * 3);
    for (let vi = 0; vi < pos.count; vi += 1) {
      const lx = pos.getX(vi);
      const ly = pos.getY(vi);
      const r = Math.min(1, Math.hypot(lx, ly));
      // Smooth bell sag strongest at center, zero at perimeter so edges meet the T-bar grid.
      const bow = Math.max(0, 1 - r * r);
      pos.setZ(vi, sag * bow);
      // Match ceilGeo world-space UVs (ceilingTex already carries repeat = ceilSpan / 2).
      uv.setXY(vi, (sx2 + lx + ceilSpan * 0.5) / ceilSpan, (sz2 + ly + ceilSpan * 0.5) / ceilSpan);
      // Tea-brown water stain core + darker mineral tide-line ring around r ≈ 0.65.
      const tideRing = Math.exp(-Math.pow((r - 0.64) / 0.16, 2)) * 0.26;
      const stain = 0.42 * bow + tideRing;
      col[vi * 3] = Math.max(0.32, 0.88 - stain * 0.48);
      col[vi * 3 + 1] = Math.max(0.26, 0.82 - stain * 0.62);
      col[vi * 3 + 2] = Math.max(0.18, 0.68 - stain * 0.78);
    }
    sagGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    sagGeo.rotateX(Math.PI / 2);
    sagGeo.translate(sx2, CEILING_Y - 0.03, sz2);
    sagGeo.computeVertexNormals();
    sagParts.push(sagGeo);
  }

  const mergeCeilingParts = (parts, mat) => {
    if (parts.length === 0) return;
    const merged = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    ownedGeometries.push(merged);
    group.add(new THREE.Mesh(merged, mat));
  };

  mergeCeilingParts(railParts, frameMat);
  mergeCeilingParts(panelParts.lit, litMat);
  mergeCeilingParts(panelParts.dimA, dimMatA);
  mergeCeilingParts(panelParts.dimB, dimMatB);
  mergeCeilingParts(panelParts.buzz, buzzMat);
  mergeCeilingParts(panelParts.sick, sickMat);
  mergeCeilingParts(panelParts.dead, deadMat);
  mergeCeilingParts(gapParts, gapMat);
  mergeCeilingParts(sagParts, sagMat);
  trofferTemplate.dispose();
  panelGeo.dispose();

  // ----- Sculpted 4-blade exhaust impeller in the first ceiling gap (1 draw call, was 3) -----
  const fanMat = new THREE.MeshStandardMaterial({ map: metalTex,
    color: 0x22201b, roughness: 0.78, metalness: 0.28,
  });
  ownedMaterials.push(fanMat);
  const fanGeo = buildStoreroomsFanImpellerGeometry();
  ownedGeometries.push(fanGeo);
  const fanMesh = new THREE.Mesh(fanGeo, fanMat);
  const [fanX, fanZ] = gapSpots[0];
  fanMesh.position.set(fanX, CEILING_Y + 0.04, fanZ);
  group.add(fanMesh);

  // ----- Subtle fluorescent air-haze cones (NormalBlending, toneMapped, non-blooming) -----
  const airHazeGeo = buildStoreroomsCeilingAirHazeGeometry();
  const airHazeMat = webGpuTsl?.createStoreroomsAirHazeTsl
    ? webGpuTsl.createStoreroomsAirHazeTsl(fogDensity)
    : new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
    uniforms: {
      uFogDensity: { value: fogDensity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndv = abs(dot(normalize(vWorldNormal), viewDir));
        float edgeFade = pow(ndv, 1.75);
        // Smooth vertical bell: fades out cleanly at both top bezel (vUv.y=1) and bottom (vUv.y=0).
        float vertFade = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float dist = length(cameraPosition - vWorldPos);
        float fogAtten = exp(-(uFogDensity * dist) * (uFogDensity * dist));
        float alpha = edgeFade * vertFade * fogAtten * 0.036;
        if (alpha <= 0.001) discard;
        // Soft dusty fluorescent haze — well below 0.62 bloom threshold, never lifts blacks.
        gl_FragColor = vec4(vec3(0.84, 0.79, 0.64), alpha);
      }
    `,
  });
  ownedGeometries.push(airHazeGeo);
  ownedMaterials.push(airHazeMat);
  const airHazeMesh = new THREE.Mesh(airHazeGeo, airHazeMat);
  airHazeMesh.renderOrder = 3;
  group.add(airHazeMesh);

  // ----- Anchored hero light moments (all 3 seated under real fixtures/plenum, well clear
  // ----- of the ceiling tiles so none blow clipped orbs onto bare acoustic grid) -----
  const heroLayout = getStoreroomsCeilingHeroLayout();

  // * Cool leak pouring from the recessed cool-lit maintenance plenum in gapSpots[2].
  const heroCool = new THREE.PointLight(0x9eb8d8, 8.5, 16, 2);
  heroCool.position.set(heroLayout.heroCool.x, heroLayout.heroCool.y, heroLayout.heroCool.z);
  group.add(heroCool);

  // * Sick buzzing tube anchored directly beneath cell (1,3) in the dead quadrant.
  const heroBuzz = new THREE.PointLight(0xffe2a8, 11.5, 20, 2);
  heroBuzz.position.set(heroLayout.heroBuzz.x, heroLayout.heroBuzz.y, heroLayout.heroBuzz.z);
  group.add(heroBuzz);

  // * Lone green-sick spill anchored directly beneath cell (3,1)'s sick-green diffuser.
  const heroSick = new THREE.PointLight(0xb8c9a0, 6.5, 15, 2);
  heroSick.position.set(heroLayout.heroSick.x, heroLayout.heroSick.y, heroLayout.heroSick.z);
  group.add(heroSick);

  // ----- Per-frame ceiling life: fan rotation + out-of-sync dim-panel flicker + hero buzz.
  const FAN_RAD_PER_SEC = (Math.PI * 2) / 5.2;
  function update(timeMs, steady = false) {
    fanMesh.rotation.y = timeMs * 0.001 * FAN_RAD_PER_SEC;
    const t = steady ? 0 : timeMs * 0.001;
    // Arrhythmic slow LFOs (incommensurate frequencies) with rare near-dropouts.
    const a = 0.82 + 0.18 * Math.sin(t * 0.9) * Math.sin(t * 0.53 + 1.7);
    const b = 0.85 + 0.15 * Math.sin(t * 0.71 + 4.2) * Math.sin(t * 0.41);
    dimMatA.emissiveIntensity = 0.56 * (Math.sin(t * 0.161) > 0.997 ? 0.14 : a);
    dimMatB.emissiveIntensity = 0.56 * (Math.sin(t * 0.127 + 2.1) > 0.997 ? 0.14 : b);
    // * Hero buzz: mostly stable, occasional hard brownout — panel & light move in lockstep.
    const buzz =
      Math.sin(t * 0.37) > 0.992
        ? 0.15
        : 0.88 + 0.12 * Math.sin(t * 11.3) * Math.sin(t * 3.7 + 0.4);
    heroBuzz.intensity = 11.5 * buzz;
    buzzMat.emissiveIntensity = 0.14 + 1.12 * buzz;
    heroCool.intensity = 7.5 + 1.8 * Math.sin(t * 0.55);
    const sickWave = 0.90 + 0.10 * Math.sin(t * 0.8 + 2.0);
    heroSick.intensity = 6.5 * sickWave;
    sickMat.emissiveIntensity = 1.48 * sickWave;
  }

  // * Thin overhead slab — carts that hop high enough hit the acoustic tiles and bounce back.
  const ceilHalf = ceilSpan / 2;
  const ceilColliderHalfY = 0.25;
  const ceilingBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, CEILING_Y + ceilColliderHalfY, 0),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(ceilHalf, ceilColliderHalfY, ceilHalf)
      .setFriction(0.35)
      .setRestitution(0.42),
    ceilingBody,
  );

  scene.add(group);
  return { group, body: ceilingBody, airHazeMesh, ownedGeometries, ownedMaterials, update, spots };
}

// ===== Liminal / office spawn booths (replace neon DJ booths) =====

/**
 * Builds four drab office-staging spawn platforms at the same positions, sizes, and deck
 * height as the standard DJ booths, so carts spawn on them identically. Re-skinned with
 * grey/beige slabs, cubicle dividers, dull metal rails, and a worn cardboard-box prop —
 * no neon. Platform colliders are registered and their handles pushed onto
 * `boothColliderHandles`.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @param {any} config Full game CONFIG.
 * @param {number[]} boothColliderHandles Out param — platform collider handles.
 * @returns {{
 *   group: THREE.Group,
 *   bodies: any[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
/**
 * STORE-DECK-1 / STORE-GFX-BOOTH-1 — worn mezzanine steel plate for spawn booth slabs.
 * Same canvas-as-map+bump idiom as the tile floor. The stripe is its own mesh
 * (BoxGeometry UVs would stamp it on every face).
 * @returns {THREE.CanvasTexture}
 */
function buildBoothDeckTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xdec7b007);

  // Cool industrial plate base (albedo-balanced for SRGBColorSpace so carts neon-pop cleanly).
  ctx.fillStyle = "#8a867c";
  ctx.fillRect(0, 0, size, size);

  // Subtle tread-plate diamond micro-pebble so grazing light catches worn warehouse steel.
  for (let y = 6; y < size; y += 12) {
    for (let x = 6; x < size; x += 12) {
      const ox = (Math.floor(y / 12) % 2) * 6;
      ctx.fillStyle = "rgba(230,224,205,0.06)";
      ctx.fillRect((x + ox) % size, y, 3, 1.5);
      ctx.fillStyle = "rgba(24,22,18,0.07)";
      ctx.fillRect((x + ox + 1) % size, y + 1.5, 3, 1.5);
    }
  }

  // Plate panel seams (2×2 bolted mezzanine plates) + corner fastener rivets.
  const half = size / 2;
  ctx.strokeStyle = "rgba(26,24,20,0.52)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();
  ctx.strokeStyle = "rgba(225,218,195,0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(half + 2.5, 0);
  ctx.lineTo(half + 2.5, size);
  ctx.moveTo(0, half + 2.5);
  ctx.lineTo(size, half + 2.5);
  ctx.stroke();

  ctx.fillStyle = "rgba(32,30,24,0.48)";
  for (let p = 16; p < size; p += 32) {
    for (const off of [-7, 7]) {
      ctx.beginPath();
      ctx.arc(half + off, p, 1.8, 0, Math.PI * 2);
      ctx.arc(p, half + off, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Caster scuffs through the launch lane + grime at rail bases.
  for (let i = 0; i < 110; i += 1) {
    const x = rng() * size;
    const y = size * 0.24 + rng() * size * 0.52;
    const len = 8 + rng() * 38;
    ctx.strokeStyle = `rgba(20,18,14,${0.05 + rng() * 0.09})`;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * (rng() > 0.5 ? 1 : -1), y + (rng() - 0.5) * 6);
    ctx.stroke();
  }
  for (let i = 0; i < 48; i += 1) {
    const x = rng() * size;
    const y = rng() < 0.5 ? rng() * 30 : size - 30 + rng() * 30;
    ctx.fillStyle = `rgba(38,34,26,${0.06 + rng() * 0.11})`;
    ctx.beginPath();
    ctx.arc(x, y, 3 + rng() * 11, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft plate sheen variation.
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "rgba(255,250,230,0.05)");
  grad.addColorStop(0.5, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(20,18,12,0.1)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seeded faded diagonal yellow/black hazard stripe for the arena-facing booth lip
 * (drab 0.35-alpha industrial wash so it marks the drop edge without reading as bright neon).
 * @returns {THREE.CanvasTexture}
 */
function buildBoothStripeTexture() {
  const w = 128;
  const h = 32;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0x57219e01);

  // Diagonal 45° safety stripes repeating cleanly across 128 px (period 32 px).
  ctx.fillStyle = "rgba(18, 16, 12, 0.38)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(196, 168, 64, 0.36)";
  for (let x = -h; x < w + h; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 16, h);
    ctx.lineTo(x + 16 + h, 0);
    ctx.lineTo(x + h, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Scuff + caster-wear breaks so it reads as aged facility tape.
  for (let i = 0; i < 32; i += 1) {
    ctx.fillStyle = `rgba(34,30,24,${0.12 + rng() * 0.14})`;
    ctx.fillRect(rng() * w, rng() * h, 4 + rng() * 12, 1.5 + rng() * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seeded 1990s acoustic office cubicle-divider fabric weave with anodized trim border,
 * lower kick grime, and one small faded off-white pinned memo slip.
 * @returns {THREE.CanvasTexture}
 */
export function buildCubicleDividerTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xc0b1c1e1);

  // Drab grey-taupe office cubicle panel base.
  ctx.fillStyle = "#989282";
  ctx.fillRect(0, 0, size, size);

  // Fine horizontal/vertical textile weave.
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = `rgba(28,25,20,${0.05 + (y % 6 === 0 ? 0.04 : 0)})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = `rgba(235,228,208,${0.03 + (x % 6 === 0 ? 0.03 : 0)})`;
    ctx.fillRect(x, 0, 1, size);
  }

  // Pilling / fiber speckle.
  for (let i = 0; i < 950; i += 1) {
    const v = 50 + Math.floor(rng() * 90);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},${0.04 + rng() * 0.06})`;
    ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
  }

  // Vertical fabric panel seam near center.
  ctx.fillStyle = "rgba(38,34,26,0.28)";
  ctx.fillRect(size * 0.5 - 1, 8, 2, size - 16);

  // Lower scuff / kick grime along base.
  const grime = ctx.createLinearGradient(0, size * 0.65, 0, size);
  grime.addColorStop(0, "rgba(36,32,24,0)");
  grime.addColorStop(1, "rgba(36,32,24,0.30)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, size * 0.65, size, size * 0.35);

  // One tiny faded off-white pinned memo slip (low-contrast warehouse storytelling).
  ctx.save();
  ctx.translate(64, 72);
  ctx.rotate(-0.07);
  ctx.fillStyle = "rgba(210,204,186,0.72)";
  ctx.fillRect(-14, -18, 28, 36);
  ctx.fillStyle = "rgba(62,58,48,0.35)";
  for (let ly = -10; ly <= 10; ly += 6) {
    ctx.fillRect(-10, ly, 16 + (ly % 4), 2);
  }
  ctx.restore();

  // Dark anodized aluminum perimeter trim channel.
  ctx.strokeStyle = "rgba(52,50,44,0.85)";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper: attaches uniform or void-faded RGB vertex colors to a geometry in place.
 * @param {THREE.BufferGeometry} geo
 * @param {[number, number, number]} rgb
 * @param {boolean} voidFade When true, attenuates RGB toward dark pit floor by world Y.
 */
function paintBoothVertexColors(geo, rgb, voidFade) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const dark = 0.03;
  for (let i = 0; i < pos.count; i += 1) {
    const bright = voidFade ? getVoidFadeBrightness(pos.getY(i)) : 1.0;
    colors[i * 3] = voidFade ? dark + (rgb[0] - dark) * bright : rgb[0];
    colors[i * 3 + 1] = voidFade ? dark + (rgb[1] - dark) * bright : rgb[1];
    colors[i * 3 + 2] = voidFade ? dark + (rgb[2] - dark) * bright : rgb[2];
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}


/**
 * Builds the grounded steel mezzanine support structure for one Storerooms spawn booth in
 * booth-local space (local -Z faces the arena, local +Z overhangs the pit):
 * - C-channel perimeter fascia trim & corner bumper gussets hugging the deck slab
 * - Under-deck steel I-beam girders & transverse cross-joists
 * - Twin 3-part H-columns at `z = +pd - 0.65` (world radial `40.0 m`, strictly outside the
 *   `39.0 m` arena cliff and clear of the `43.2 m` pit-ring gondolas), dropping to `y = -18`
 *   with smooth void-fade vertex colors
 * - Horizontal pit tie-beams & diagonal X-bracing between the columns
 * - High-clearance cantilevered knee-braces supporting the arena-side overhang (`y >= 2.3 m`
 *   over the drivable floor so carts never touch or visually clip them)
 *
 * Exported pure for focused unit tests.
 *
 * @param {{ platformWidth: number, platformDepth: number, platformY: number, platformThickness: number }} B
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsBoothStructureGeometry(B) {
  const parts = [];
  const pw = B.platformWidth * 0.5;
  const pd = B.platformDepth * 0.5;
  const topY = B.platformY;
  const deckBotY = topY - B.platformThickness * 0.5;
  const structRgb = /** @type {[number, number, number]} */ ([0.58, 0.56, 0.52]);

  const addBox = (sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, rgb = structRgb) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(px, py, pz);
    paintBoothVertexColors(g, rgb, true);
    parts.push(g);
  };

  // Perimeter C-channel fascia trim around the deck slab + 4 corner bumper brackets.
  const fasciaH = B.platformThickness + 0.06;
  const fasciaT = 0.08;
  addBox(B.platformWidth + fasciaT * 2, fasciaH, fasciaT, 0, topY, -pd - fasciaT * 0.45);
  addBox(B.platformWidth + fasciaT * 2, fasciaH, fasciaT, 0, topY, pd + fasciaT * 0.45);
  addBox(fasciaT, fasciaH, B.platformDepth, -pw - fasciaT * 0.45, topY, 0);
  addBox(fasciaT, fasciaH, B.platformDepth, pw + fasciaT * 0.45, topY, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(0.24, fasciaH + 0.06, 0.24, sx * (pw + 0.02), topY, sz * (pd + 0.02), 0, 0, 0, [0.46, 0.44, 0.40]);
    }
  }

  // Under-deck longitudinal girders & transverse cross-joists.
  const colX = pw - 0.55;
  const colZ = pd - 0.65; // +1.85 local → world radial 40.0 m (cleanly inside pit corridor)
  const girderH = 0.28;
  const girderY = deckBotY - girderH * 0.5;
  for (const sx of [-colX, colX]) {
    addBox(0.22, girderH, B.platformDepth - 0.35, sx, girderY, 0);
  }
  for (const jz of [-pd + 0.48, 0, colZ]) {
    addBox(B.platformWidth - 0.6, 0.22, 0.18, 0, deckBotY - 0.11, jz);
  }

  // Twin rear H-columns dropping into the pit (segmented vertically for smooth void-fade).
  const pierBottomY = -18.0;
  const segCount = 6;
  const segH = (deckBotY - pierBottomY) / segCount;
  for (const sx of [-colX, colX]) {
    for (let s = 0; s < segCount; s += 1) {
      const sy = deckBotY - (s + 0.5) * segH;
      // H-section web + front & rear flanges.
      addBox(0.12, segH, 0.34, sx, sy, colZ);
      addBox(0.36, segH, 0.07, sx, sy, colZ - 0.16);
      addBox(0.36, segH, 0.07, sx, sy, colZ + 0.16);
    }
    // High-clearance cantilevered steel knee-brace supporting the arena-side deck overhang.
    // Runs from (colZ, 0.95) up to (-1.85, deckBotY - 0.08): stays >= 2.35 m above tile.
    const z0 = colZ;
    const y0 = 0.95;
    const z1 = -pd + 0.65; // -1.85
    const y1 = deckBotY - 0.08;
    const dz = z1 - z0;
    const dy = y1 - y0;
    const braceLen = Math.hypot(dz, dy);
    const pitch = Math.atan2(dy, -dz); // tilts forward (-Z) and upward (+Y)
    addBox(0.16, 0.18, braceLen, sx, (y0 + y1) * 0.5, (z0 + z1) * 0.5, pitch, 0, 0);
    // Bolted gusset bracket at the column knee joint.
    addBox(0.26, 0.44, 0.32, sx, y0 + 0.12, z0 - 0.14);
  }

  // Horizontal tie-beams + pit X-bracing between the two rear columns (strictly over the pit).
  const colSpan = colX * 2;
  addBox(colSpan, 0.22, 0.20, 0, 0.95, colZ);
  addBox(colSpan, 0.22, 0.20, 0, -4.5, colZ);
  const xSpanY = 0.95 - (-4.5);
  const xBraceLen = Math.hypot(colSpan - 0.3, xSpanY);
  const xAngle = Math.atan2(xSpanY, colSpan - 0.3);
  addBox(xBraceLen, 0.12, 0.10, 0, (0.95 - 4.5) * 0.5, colZ, 0, 0, xAngle);
  addBox(xBraceLen, 0.12, 0.10, 0, (0.95 - 4.5) * 0.5, colZ, 0, 0, -xAngle);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds the multi-part industrial safety guardrails, toe-board kickplates, bolted stanchion
 * base flanges, and cubicle divider trim frame for one Storerooms spawn booth in local space.
 * Respects `skipRail` (booth 2 missing rear post anomaly). Exported for unit tests.
 *
 * @param {{ platformWidth: number, platformDepth: number, platformY: number, platformThickness: number, railHeight: number, railThickness: number }} B
 * @param {{ skipRail?: boolean, dividerH?: number }} [opts]
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsBoothRailingGeometry(B, opts = {}) {
  const skipRail = opts.skipRail === true;
  const dividerH = opts.dividerH ?? 1.15;
  const parts = [];
  const pw = B.platformWidth * 0.5;
  const pd = B.platformDepth * 0.5;
  const deckTopY = B.platformY + B.platformThickness * 0.5;
  const railRgb = /** @type {[number, number, number]} */ ([1.0, 1.0, 1.0]);
  const trimRgb = /** @type {[number, number, number]} */ ([0.78, 0.76, 0.72]);

  const addBox = (sx, sy, sz, px, py, pz, rgb = railRgb) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(px, py, pz);
    paintBoothVertexColors(g, rgb, false);
    parts.push(g);
  };
  const addCyl = (r, len, px, py, pz, rx = 0, rz = 0, rgb = railRgb) => {
    const g = new THREE.CylinderGeometry(r, r, len, 8);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.translate(px, py, pz);
    paintBoothVertexColors(g, rgb, false);
    parts.push(g);
  };

  const rMain = B.railThickness * 0.5;
  const rMid = rMain * 0.74;
  const railLenZ = B.platformDepth - 0.36;
  const midY = deckTopY + B.railHeight * 0.52;
  const topRailY = deckTopY + B.railHeight;

  // Industrial side guardrails: top handrail, mid-rail, toe-board kickplate, 3 stanchions + base plates.
  for (const sx of [-pw + 0.1, pw - 0.1]) {
    addCyl(rMain, railLenZ, sx, topRailY, 0, Math.PI / 2, 0);
    addCyl(rMid, railLenZ, sx, midY, 0, Math.PI / 2, 0);
    // Lower safety toe-board kickplate.
    addBox(0.05, 0.18, railLenZ, sx, deckTopY + 0.09, 0, trimRgb);
    for (const rz of [-pd + 0.2, 0, pd - 0.2]) {
      if (skipRail && sx > 0 && rz > 0) continue; // preserve booth 2 missing rear post
      addCyl(rMain, B.railHeight, sx, deckTopY + B.railHeight * 0.5, rz);
      addBox(0.24, 0.045, 0.24, sx, deckTopY + 0.0225, rz, trimRgb);
    }
  }

  // Rear safety guard (local +Z = away from arena): solid toe-board + mid/top rails + balusters.
  const backZ = pd - 0.08;
  const backW = B.platformWidth - 0.08;
  addBox(B.platformWidth + B.railThickness, 0.34, 0.12, 0, deckTopY + 0.17, backZ, trimRgb);
  addCyl(rMain, backW, 0, topRailY * 0.5 + (deckTopY + 0.55) * 0.5, backZ, 0, Math.PI / 2);
  addCyl(rMid, backW, 0, deckTopY + 0.68, backZ, 0, Math.PI / 2);
  const backTopY = topRailY * 0.5 + (deckTopY + 0.55) * 0.5;
  const balusterH = backTopY - deckTopY;
  for (const bx of [-pw * 0.52, 0, pw * 0.52]) {
    addCyl(rMid, balusterH, bx, deckTopY + balusterH * 0.5, backZ);
    addBox(0.20, 0.04, 0.20, bx, deckTopY + 0.02, backZ, trimRgb);
  }

  // Brushed-metal cap & side trim channels framing the cubicle divider.
  const divX = -pw + 0.35;
  const divZ = 0.15;
  const divDepth = B.platformDepth * 0.55;
  addBox(0.11, 0.055, divDepth + 0.04, divX, deckTopY + dividerH + 0.02, divZ, trimRgb);
  addBox(0.11, dividerH, 0.05, divX, deckTopY + dividerH * 0.5, divZ - divDepth * 0.5, trimRgb);
  addBox(0.11, dividerH, 0.05, divX, deckTopY + dividerH * 0.5, divZ + divDepth * 0.5, trimRgb);

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds one slatted wooden shipping pallet (`1.28 × 0.14 × 1.28 m`) mapped into the bottom
 * weathered-pine band of `buildBoothStagingAtlasTexture()`. Exported for unit tests.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildStoreroomsBoothPalletGeometry() {
  const parts = [];
  const size = 1.28;
  const runnerH = 0.095;
  const slatH = 0.045;
  const add = (sx, sy, sz, px, py, pz) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(px, py, pz);
    remapGeometryUvV(g, 0.03, 0.46); // pine wood band of staging atlas
    parts.push(g);
  };
  // 3 longitudinal bottom stringers.
  for (const rx of [-0.52, 0, 0.52]) {
    add(0.12, runnerH, size, rx, runnerH * 0.5, 0);
  }
  // 5 slatted top deck boards with authentic gaps.
  for (let i = 0; i < 5; i += 1) {
    const tz = -0.52 + i * 0.26;
    add(size, slatH, 0.19, 0, runnerH + slatH * 0.5, tz);
  }

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

function buildBackroomsBooths(scene, world, config, boothColliderHandles, buildShadows, detailed = false, stock = {}) {
  const B = config.booth;
  // * Night Shift pattern: decks follow the live spawn ring so a
  // * spawnRingRadiusByLevel override cannot strand carts off the slab
  // * (SPAWN-BACKROOMS-2). loadLevel applies the override before init.
  const boothCenterDist = config.cart.spawnRingRadius;
  const angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

  const group = new THREE.Group();
  const bodies = [];

  const stagingFinish = detailed ? buildStoreRoughness(true) : null;
  const stagingTex = buildBoothStagingAtlasTexture();
  const deckTex = buildBoothDeckTexture();
  const stripeTex = buildBoothStripeTexture();
  const dividerTex = buildCubicleDividerTexture();
  // * STORE-DECK-1: plate map + bump on the slab (audit target).
  const slabMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    bumpMap: deckTex,
    bumpScale: 0.02,
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.08,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    map: stripeTex,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
    transparent: true,
    depthWrite: false,
  });
  // * SHELF-RAIL-1 + STORE-GFX-BOOTH-1: painted warehouse steel (0.72/0.3) with vertexColors
  // * so guardrails above deck stay 0x6c6a62 while under-deck piers/trusses fade into the pit
  // * in the exact same draw call.
  const railMat = createPhysicalMaterial({
    color: 0x6c6a62, roughness: 0.72, metalness: 0.3, vertexColors: true,
  });
  const boxMat = new THREE.MeshStandardMaterial({
    map: stagingTex, roughnessMap: stagingFinish, color: 0xffffff, roughness: 0.92, metalness: 0.0,
  });
  // Acoustic cubicle divider panels with seeded fabric-weave map + subtle bump.
  const dividerMat = new THREE.MeshStandardMaterial({
    map: dividerTex,
    bumpMap: dividerTex,
    bumpScale: 0.012,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
  });

  const platGeo = new THREE.BoxGeometry(B.platformWidth, B.platformThickness, B.platformDepth);
  const cardboardGeo = stock.carton ? null : storeCrateGeometry();
  const labels = stock.carton ? [0, Math.PI / 2, Math.PI, -Math.PI / 2].map(
    yaw => shippingLabelGeometry().rotateY(yaw),
  ) : [];
  const palletGeo = stock.pallet ? null : buildStoreroomsBoothPalletGeometry();
  const structureGeo = buildStoreroomsBoothStructureGeometry(B);
  const dividerGeo = new THREE.BoxGeometry(0.08, 1, B.platformDepth * 0.55);
  // * Arena-facing lip stripe (local −Z). The stencilled A–D bay letter that used to
  // * sit on the deck top was cut 08-03 on Wyatt's playtest call (STORE-DECK-1).
  const stripeGeo = new THREE.BoxGeometry(B.platformWidth * 0.92, 0.03, 0.22);

  const ownedMaterials = [slabMat, stripeMat, railMat, boxMat, dividerMat];
  /** @type {THREE.Texture[]} */
  const ownedTextures = [stagingTex, deckTex, stripeTex, dividerTex];
  if (stagingFinish) ownedTextures.push(stagingFinish);

  const pw = B.platformWidth / 2;
  const pd = B.platformDepth / 2;

  // Booth structures are merged. Detailed parcels share the arena's stock batches.
  /** @type {Record<"slab" | "stripe" | "rail" | "box" | "divider", THREE.BufferGeometry[]>} */
  const parts = { slab: [], stripe: [], rail: [], box: [], divider: [] };
  /** @type {THREE.BufferGeometry[]} */
  const ownedGeometries = [];
  const boothMatrix = new THREE.Matrix4();
  const localMatrix = new THREE.Matrix4();
  const scratchPos = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchEuler = new THREE.Euler();
  const scratchScale = new THREE.Vector3();
  const pushPart = (bucket, template, px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    scratchPos.set(px, py, pz);
    scratchQuat.setFromEuler(scratchEuler.set(rx, ry, rz));
    scratchScale.set(sx, sy, sz);
    localMatrix.compose(scratchPos, scratchQuat, scratchScale);
    parts[bucket].push(template.clone().applyMatrix4(localMatrix.premultiply(boothMatrix)));
  };

  /** @type {Array<{ x: number, z: number, radiusX: number, radiusZ: number, opacity?: number }>} */
  const shadowPlacements = [];

  // Per-booth micro variation (deterministic): crate count, divider height, missing rail.
  const boothVariants = [
    { crates: 1, dividerH: 1.15, skipRail: false, crateYaw: 0.3, topParcel: false },
    { crates: 2, dividerH: 1.45, skipRail: false, crateYaw: -0.45, topParcel: true },
    { crates: 1, dividerH: 0.95, skipRail: true, crateYaw: 0.55, topParcel: false }, // missing one post
    { crates: 3, dividerH: 1.3, skipRail: false, crateYaw: 0.15, topParcel: true },
  ];

  const palletH = 0.14;
  const addPallet = (x, y, z, yaw) => {
    if (stock.pallet) stock.pallet(x, y + palletH / 2, z, 1.28, palletH, 1.28, yaw, undefined, boothMatrix);
    else pushPart("box", palletGeo, x, y, z, 0, yaw);
  };
  const addCarton = (x, y, z, yaw, scale) => {
    const size = 1.1 * scale;
    if (stock.carton) {
      stock.carton(x, y, z, size, size, size, yaw, undefined, boothMatrix);
      for (const label of labels) pushPart("box", label, x, y, z, 0, yaw, 0, size, size, size);
    } else {
      pushPart("box", cardboardGeo, x, y, z, 0, yaw, 0, scale, scale, scale);
    }
  };

  for (let i = 0; i < 4; i += 1) {
    const angle = angles[i];
    const cx = boothCenterDist * Math.cos(angle);
    const cz = boothCenterDist * Math.sin(angle);
    const topY = B.platformY;
    const yaw = Math.PI / 2 - angle;
    const v = boothVariants[i];

    scratchPos.set(cx, 0, cz);
    scratchQuat.setFromEuler(scratchEuler.set(0, yaw, 0));
    scratchScale.set(1, 1, 1);
    boothMatrix.compose(scratchPos, scratchQuat, scratchScale);

    // Platform slab.
    pushPart("slab", platGeo, 0, topY, 0);

    // Platform collider (world space, matches buildBooths exactly — 100% invariant).
    const platBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(cx, topY, cz),
    );
    const halfYaw = yaw / 2;
    platBody.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }, true);
    const boothCollider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(pw, B.platformThickness / 2, pd)
        .setFriction(B.friction)
        .setRestitution(B.restitution),
      platBody,
    );
    boothColliderHandles.push(boothCollider.handle);
    bodies.push(platBody);

    const deckTopY = topY + B.platformThickness / 2;

    // * STORE-DECK-1: safety stripe on arena-facing lip (local −Z).
    pushPart("stripe", stripeGeo, 0, deckTopY + 0.02, -pd + 0.12);

    // Grounded under-deck mezzanine structure (H-columns, pit X-bracing, girders, knee-braces, fascia).
    parts.rail.push(structureGeo.clone().applyMatrix4(boothMatrix));

    // Multi-rail industrial safety guardrails, toe-boards, flanges & cubicle divider frame.
    const railBundle = buildStoreroomsBoothRailingGeometry(B, {
      skipRail: v.skipRail,
      dividerH: v.dividerH,
    });
    parts.rail.push(railBundle.applyMatrix4(boothMatrix));

    // Textured cubicle divider — height varies per booth.
    pushPart(
      "divider",
      dividerGeo,
      -pw + 0.35,
      deckTopY + v.dividerH / 2,
      0.15,
      0, 0, 0,
      1, v.dividerH, 1,
    );

    // Park the jacks on the two decks facing Receiving. The handle
    // stays alongside the cartons, clear of the middle launch lane.
    const jack = i < 2 && stock.pallet && stock.jack;
    const skidYaw = v.crateYaw * 0.45;
    // Pallet runners follow its X axis. Turn them parallel to the forks.
    addPallet(pw - 1.0, deckTopY, pd - 1.0, skidYaw + (jack ? Math.PI / 2 : 0));
    if (jack) {
      jack(pw - 1.0 - 0.39 * Math.sin(skidYaw), deckTopY + 0.69,
        pd - 1.0 - 0.39 * Math.cos(skidYaw), 0.82, 1.38, 1.98, skidYaw, null, boothMatrix);
    }

    // Worn cardboard crates — count/placement varies, clear of center cart spawn.
    const crateLayouts = [
      [pw - 1.0, pd - 1.0, v.crateYaw, 1, palletH],
      [pw - 2.15, pd - 0.85, v.crateYaw + 0.7, 0.92, 0],
      [-pw + 1.1, pd - 1.15, -v.crateYaw, 0.85, palletH],
    ];
    if (v.crates >= 3) {
      addPallet(-pw + 1.1, deckTopY, pd - 1.15, -v.crateYaw * 0.4);
    }
    for (let c = 0; c < v.crates; c += 1) {
      const [bx, bz, byaw, scale, baseLift] = crateLayouts[c];
      addCarton(bx, deckTopY + baseLift + 0.55 * scale, bz, byaw, scale);
    }
    if (v.topParcel) {
      addCarton(pw - 0.96, deckTopY + palletH + 1.1 + 0.34, pd - 0.98, v.crateYaw - 0.42, 0.62);
    }

    shadowPlacements.push({
      x: cx,
      z: cz,
      radiusX: B.platformWidth * 0.48,
      radiusZ: B.platformDepth * 0.48,
      opacity: 0.34,
    });
  }

  const mergeAdd = (bucket, mat) => {
    if (bucket.length === 0) return;
    const merged = BufferGeometryUtils.mergeGeometries(bucket, false);
    bucket.forEach((g) => g.dispose());
    ownedGeometries.push(merged);
    group.add(new THREE.Mesh(merged, mat));
  };
  mergeAdd(parts.slab, slabMat);
  mergeAdd(parts.stripe, stripeMat);
  mergeAdd(parts.rail, railMat);
  mergeAdd(parts.box, boxMat);
  mergeAdd(parts.divider, dividerMat);
  platGeo.dispose();
  cardboardGeo?.dispose();
  labels.forEach(label => label.dispose());
  palletGeo?.dispose();
  structureGeo.dispose();
  dividerGeo.dispose();
  stripeGeo.dispose();

  const boothShadows = buildShadows(shadowPlacements);
  group.add(boothShadows.group);

  scene.add(group);
  return {
    group,
    bodies,
    ownedGeometries: [...ownedGeometries, ...boothShadows.ownedGeometries],
    ownedMaterials: [...ownedMaterials, ...boothShadows.ownedMaterials],
    ownedTextures,
  };
}

// ===== Department landmarks + suction drift (STORE-LANDMARKS-1) =====

const DEPARTMENT_SIGN_WIDTH = 6.72;
const DEPARTMENT_SIGN_HEIGHT = 1.44;
const DEPARTMENT_SIGN_Y = 7.1;
const SUCTION_DRIFT_PER_HOLE = 40;

/**
 * Four persistent visual anchors for the otherwise symmetrical room. Signs hover over the
 * outer corner approaches, high enough to stay above carts and the chase camera's action.
 * Exported pure so placement, facing, and clearance can be regression-tested without WebGL.
 */
export function getStoreroomsDepartmentLayout() {
  const departments = [
    { label: "RECEIVING", code: "01", accent: "#647b78", seed: 0x51a10001 },
    { label: "RETURNS", code: "02", accent: "#8c6f60", seed: 0x51a10002 },
    { label: "OVERSTOCK", code: "03", accent: "#8a805b", seed: 0x51a10003 },
    { label: "CLEARANCE", code: "04", accent: "#737b88", seed: 0x51a10004 },
  ];
  return HOLE_CENTERS.map((hole, i) => ({
    ...departments[i],
    x: hole.x * 1.35,
    z: hole.z * 1.35,
    y: DEPARTMENT_SIGN_Y,
    // PlaneGeometry's front is +Z. Aim it toward the arena centre, with a second
    // correctly-oriented face on the back so the label never appears mirrored.
    yaw: Math.atan2(-hole.x, -hole.z),
    width: DEPARTMENT_SIGN_WIDTH,
    height: DEPARTMENT_SIGN_HEIGHT,
  }));
}

/**
 * Seeded, faded enamel department placard. Large label + code are navigational landmarks,
 * not objective UI: non-emissive materials and muted departmental colours keep them in-world.
 * @param {ReturnType<typeof getStoreroomsDepartmentLayout>[number]} department
 */
function buildDepartmentSignTexture(department) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(department.seed);
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = "#bdb7a3";
  ctx.fillRect(0, 0, w, h);
  // Broad enamel fading and a dark rolled edge, readable without adding light or bloom.
  const age = ctx.createLinearGradient(0, 0, 0, h);
  age.addColorStop(0, "rgba(240,234,210,0.13)");
  age.addColorStop(0.55, "rgba(0,0,0,0)");
  age.addColorStop(1, "rgba(38,34,26,0.20)");
  ctx.fillStyle = age;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = department.accent;
  ctx.fillRect(0, 0, 34, h);
  ctx.fillRect(34, h - 24, w - 34, 24);
  ctx.strokeStyle = "rgba(40,38,32,0.72)";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  // Oversized bay number survives fog and peripheral reading better than small wayfinding copy.
  ctx.fillStyle = "rgba(38,40,36,0.88)";
  ctx.font = "700 142px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(department.code, 145, 124);
  ctx.fillStyle = "rgba(48,46,39,0.38)";
  ctx.fillRect(250, 42, 3, 142);

  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(34,36,32,0.90)";
  let fontSize = 82;
  do {
    ctx.font = `700 ${fontSize}px Arial, sans-serif`;
    fontSize -= 2;
  } while (ctx.measureText(department.label).width > 690 && fontSize > 48);
  ctx.fillText(department.label, 292, 105);
  if (department.label === "CLEARANCE") {
    ctx.fillStyle = "#862621";
    ctx.fillRect(285, 150, 510, 55);
    ctx.fillStyle = "#c33525";
    ctx.fillRect(312, 141, 454, 58);
    ctx.fillStyle = "#fff4cf";
    ctx.font = "italic 900 40px Arial, sans-serif";
    ctx.fillText("Everything must go!", 339, 183);
  } else {
    ctx.font = "600 30px monospace";
    ctx.fillStyle = "rgba(43,43,37,0.58)";
  ctx.fillText(`STOREROOMS  /  DEPARTMENT ${department.code}`, 296, 170);
  }

  // Chipped enamel, drag scratches, and fastener shadows. Seeded for identical client renders.
  for (let i = 0; i < 150; i += 1) {
    const x = 42 + rng() * (w - 52);
    const y = 12 + rng() * (h - 30);
    ctx.fillStyle = rng() < 0.62
      ? `rgba(42,39,31,${0.05 + rng() * 0.13})`
      : `rgba(229,222,199,${0.06 + rng() * 0.12})`;
    ctx.fillRect(x, y, 2 + rng() * 16, 1 + rng() * 4);
  }
  for (const x of [58, w - 58]) {
    for (const y of [34, h - 48]) {
      ctx.beginPath();
      ctx.fillStyle = "rgba(38,36,30,0.52)";
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = "rgba(220,213,190,0.32)";
      ctx.arc(x - 1.5, y - 1.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * One merged mesh for all four sign backs, border rails, and ceiling suspension rods.
 * No colliders: the lowest point is above 6 m, far over carts and normal jump arcs.
 */
export function buildStoreroomsDepartmentFrameGeometry() {
  const parts = [];
  const layout = getStoreroomsDepartmentLayout();
  const addBox = (spec, sx, sy, sz, lx, ly, lz) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(lx, ly, lz);
    g.rotateY(spec.yaw);
    g.translate(spec.x, spec.y, spec.z);
    parts.push(g);
  };

  for (const spec of layout) {
    addBox(spec, spec.width + 0.18, spec.height + 0.18, 0.14, 0, 0, 0);
    addBox(spec, spec.width + 0.30, 0.10, 0.22, 0, spec.height * 0.5 + 0.08, 0);
    addBox(spec, spec.width + 0.30, 0.10, 0.22, 0, -spec.height * 0.5 - 0.08, 0);
    const signTop = spec.y + spec.height * 0.5 + 0.13;
    const rodTop = CEILING_Y - 0.10;
    const rodLen = rodTop - signTop;
    for (const lx of [-spec.width * 0.34, spec.width * 0.34]) {
      const rod = new THREE.CylinderGeometry(0.028, 0.028, rodLen, 6);
      rod.translate(lx, signTop - spec.y + rodLen * 0.5, 0);
      rod.rotateY(spec.yaw);
      rod.translate(spec.x, spec.y, spec.z);
      parts.push(rod);
    }
  }

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Interleaved square-band dust motes. Prefix draw ranges retain an equal number of particles
 * at every hole on every quality tier; the vertex shader moves them inward along the same
 * Chebyshev footprint as the suction force. No floor geometry or physics is touched.
 */
export function buildStoreroomsSuctionDriftGeometry(perHole = SUCTION_DRIFT_PER_HOLE, quads = false) {
  const count = Math.max(1, Math.floor(perHole)) * HOLE_CENTERS.length;
  // WebGPU guarantees eight vertex buffers. Share one for the seven per-mote
  // attributes so the quad's positions and UVs fit alongside them.
  const data = quads ? new THREE.InstancedInterleavedBuffer(new Float32Array(count * 10), 10) : null;
  const attribute = (size, offset) => data
    ? new THREE.InterleavedBufferAttribute(data, size, offset)
    : new THREE.BufferAttribute(new Float32Array(count * size), size);
  const positions = attribute(3, 0);
  const normals = attribute(2, 3);
  const lanes = attribute(1, 5);
  const phases = attribute(1, 6);
  const speeds = attribute(1, 7);
  const lifts = attribute(1, 8);
  const sizes = attribute(1, 9);
  const rng = makeRng(0x5dc71001);
  let ptr = 0;

  // Interleave holes so a quality-tier prefix never strips dust from the later quadrants.
  for (let i = 0; i < count / HOLE_CENTERS.length; i += 1) {
    for (let h = 0; h < HOLE_CENTERS.length; h += 1) {
      const hole = HOLE_CENTERS[h];
      const side = (i + h) % 4;
      const nx = side === 0 ? -1 : side === 2 ? 1 : 0;
      const nz = side === 1 ? -1 : side === 3 ? 1 : 0;
      positions.setXYZ(ptr, hole.x, 0, hole.z);
      normals.setXY(ptr, nx, nz);
      lanes.setX(ptr, (rng() * 2 - 1) * 0.92);
      phases.setX(ptr, rng());
      speeds.setX(ptr, 0.24 + rng() * 0.16);
      lifts.setX(ptr, 0.30 + rng() * 0.70);
      sizes.setX(ptr, 0.19 + rng() * 0.12);
      ptr += 1;
    }
  }

  const geo = quads ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  if (geo instanceof THREE.InstancedBufferGeometry) {
    // WebGPU point primitives are fixed at 1 px and have no per-fragment UVs.
    // PointsNodeMaterial sizes each quad around its moving centre.
    const quad = new THREE.PlaneGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    geo.setAttribute("uv", quad.attributes.uv);
    geo.instanceCount = count;
  }
  geo.setAttribute(quads ? "aHoleCenter" : "position", positions);
  geo.setAttribute("aFlowNormal", normals);
  geo.setAttribute("aLane", lanes);
  geo.setAttribute("aPhase", phases);
  geo.setAttribute("aSpeed", speeds);
  geo.setAttribute("aLift", lifts);
  geo.setAttribute("aSize", sizes);
  // Bound every animated position across the four suction bands.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.SQRT2 * (HOLE_CENTER + HOLE_HALF + HOLE_SUCTION_BAND + 2));
  return geo;
}

/**
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} metalTex
 * @returns {{
 *   group: THREE.Group,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 *   update: (timeMs: number) => void,
 *   applyQualityTier: (knobs: import("../utils/qualityTiers.js").QualityKnobs) => void,
 * }}
 */
function buildStoreroomsDepartmentLandmarks(scene, metalTex) {
  const group = new THREE.Group();
  const layout = getStoreroomsDepartmentLayout();
  const ownedTextures = [];
  const ownedGeometries = [];
  const frameGeo = buildStoreroomsDepartmentFrameGeometry();
  const frameMat = new THREE.MeshStandardMaterial({ map: metalTex,
    color: 0x3d3d36,
    roughness: 0.78,
    metalness: 0.30,
  });
  group.add(new THREE.Mesh(frameGeo, frameMat));
  ownedGeometries.push(frameGeo);

  const signMaterials = [];
  for (const spec of layout) {
    const tex = buildDepartmentSignTexture(spec);
    ownedTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.FrontSide,
    });
    signMaterials.push(mat);
    const front = new THREE.PlaneGeometry(spec.width, spec.height);
    front.translate(0, 0, 0.076);
    const back = new THREE.PlaneGeometry(spec.width, spec.height);
    back.rotateY(Math.PI);
    back.translate(0, 0, -0.076);
    const faces = BufferGeometryUtils.mergeGeometries([front, back], false);
    front.dispose();
    back.dispose();
    faces.rotateY(spec.yaw);
    faces.translate(spec.x, spec.y, spec.z);
    group.add(new THREE.Mesh(faces, mat));
    ownedGeometries.push(faces);
  }

  const { drift, applyQualityTier } = createStoreroomsSuctionDrift();
  group.add(drift);
  ownedGeometries.push(drift.geometry);
  scene.add(group);
  return {
    group,
    ownedGeometries,
    ownedMaterials: [frameMat, ...signMaterials, drift.material],
    ownedTextures,
    update: (timeMs) => {
      drift.material.uniforms.uTime.value = timeMs * 0.001;
    },
    applyQualityTier,
  };
}

export function createStoreroomsSuctionDrift(tsl = getWebGpuTsl()) {
  const sprite = tsl?.createStoreroomsSuctionDriftTsl?.(HOLE_HALF + 0.12, HOLE_HALF + HOLE_SUCTION_BAND);
  const driftGeo = buildStoreroomsSuctionDriftGeometry(SUCTION_DRIFT_PER_HOLE, !!sprite);
  const driftMat = sprite ?? new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: true,
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: HOLE_HALF + 0.12 },
      uOuter: { value: HOLE_HALF + HOLE_SUCTION_BAND },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uInner;
      uniform float uOuter;
      attribute vec2 aFlowNormal;
      attribute float aLane;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aLift;
      attribute float aSize;
      varying float vAlpha;
      varying vec2 vOutward;

      void main() {
        float travel = fract(aPhase + uTime * aSpeed);
        float cheb = mix(uOuter, uInner, travel);
        vec2 tangent = vec2(-aFlowNormal.y, aFlowNormal.x);
        vec2 xz = position.xz + aFlowNormal * cheb + tangent * aLane * cheb;
        xz += tangent * sin(uTime * 0.7 + aPhase * 6.28318) * 0.08;
        float y = aLift + sin(uTime * 0.9 + aPhase * 12.56636) * 0.07;
        vec4 mvPosition = modelViewMatrix * vec4(xz.x, y, xz.y, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        // Project the outward path so the faint tail trails the bright inward tip.
        vec2 radial = aFlowNormal + tangent * aLane;
        vec4 delta = projectionMatrix * modelViewMatrix * vec4(radial.x, 0.0, radial.y, 0.0);
        vec2 axis = (delta.xy * gl_Position.w - gl_Position.xy * delta.w) * vec2(1.0, -1.0);
        vOutward = length(axis) > 0.0001 ? normalize(axis) : vec2(1.0, 0.0);
        gl_PointSize = clamp(aSize * (840.0 / max(1.0, -mvPosition.z)), 5.0, 24.0);
        vAlpha = smoothstep(0.0, 0.18, travel) * (1.0 - smoothstep(0.72, 1.0, travel));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec2 vOutward;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float along = dot(uv, vOutward);
        float across = dot(uv, vec2(-vOutward.y, vOutward.x));
        float d = length(vec2(along, across * 2.5));
        float soft = (1.0 - smoothstep(0.22, 1.0, d)) * (1.0 - smoothstep(-0.28, 0.95, along));
        if (soft <= 0.01) discard;
        gl_FragColor = vec4(vec3(1.5, 1.12, 0.48), soft * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const drift = sprite ? new THREE.Mesh(driftGeo, driftMat) : new THREE.Points(driftGeo, driftMat);
  drift.renderOrder = 1;
  return {
    drift,
    applyQualityTier: (knobs) => {
      // Signs are gameplay landmarks and never drop out. Only the supplementary motes scale.
      const moteCount = Math.floor(driftGeo.attributes.aPhase.count * knobs.dustMul);
      const count = Math.max(HOLE_CENTERS.length * 24, moteCount);
      if (driftGeo instanceof THREE.InstancedBufferGeometry) driftGeo.instanceCount = count;
      else driftGeo.setDrawRange(0, count);
    },
  };
}

// ===== Level entry point =====

/**
 * Builds the reworked Backrooms Supermarket arena: waxed tile floor with four
 * square corner voids, a surrounding black pit, yellowed drywall + pillar + aged-shelf
 * walls set well back, a dropped fluorescent ceiling, and liminal office spawn booths.
 * Returns the standard level contract.
 *
 * @param {THREE.Scene} scene Root Three.js scene.
 * @param {import("@dimforge/rapier3d").World} world Active Rapier physics world.
 * @param {any} config Full game CONFIG.
 * @returns {{
 *   recordMesh: THREE.Object3D,
 *   recordCollider: import("@dimforge/rapier3d").Collider,
 *   recordColliderHandles: number[],
 *   pitWallColliderHandle: number,
 *   boothColliderHandles: number[],
 *   boothNeonMeshes: THREE.Mesh[],
 *   spindleLight: THREE.PointLight,
 *   spindleLightColorPink: THREE.Color,
 *   spindleLightColorCyan: THREE.Color,
 *   pitInnerRadius: number,
 *   recordLabelMat: null,
 *   aiHazards: any,
 *   update: (timeMs: number) => void,
 *   applyQualityTier: (knobs: import("../utils/qualityTiers.js").QualityKnobs) => void,
 *   dispose: () => void,
 * }}
 * @param {{ menuPreview?: boolean, detailedDeck?: boolean, reflectorTextureSize?: number }} [options]
 */
/**
 * Danger telegraph for the void suction bands — a pulsing neon annulus on the floor around
 * each void, marking the zone where carts get dragged in (simulation.js applySquareHoleSuction).
 * Unlit + additive so it reads on Low tier and glows against the dark tile; one shared
 * geometry + material across the four voids. Play + preview (cheap: 4 meshes, no collider).
 *
 * @returns {{ group: THREE.Group, ownedGeometries: THREE.BufferGeometry[], ownedMaterials: THREE.Material[], update: (timeMs: number) => void }}
 */
function buildSuctionHazardRings() {
  const group = new THREE.Group();
  const outer = HOLE_HALF + HOLE_SUCTION_BAND;
  const inner = HOLE_HALF + 0.05; // hug the lip, a hair out so it never pokes into the open void

  // * Tessellated square annulus that FOLLOWS THE FLOOR. The old ShapeGeometry was 8 vertices
  // * on one flat plane at a constant y, while the tile ramps down across HOLE_CHAMFER_W to
  // * the lip — so the ring floated ~0.5 m over the surface it is painted on at its inner edge.
  // * That was invisible only because the inner fade zeroed the alpha exactly there; fixing the
  // * fade without this would have exposed the float. Baked ONCE in hole-local space and shared
  // * by all four meshes: the chamfer profile is hole-relative and the voids are symmetric.
  const SIDE_SEGMENTS = 16;
  const RING_STEPS = SIDE_SEGMENTS * 4;
  const BAND_ROWS = 10;
  const [refHole] = HOLE_CENTERS;
  const positions = [];
  for (let row = 0; row <= BAND_ROWS; row += 1) {
    const r = inner + (outer - inner) * (row / BAND_ROWS);
    for (let k = 0; k < RING_STEPS; k += 1) {
      const t = (k / RING_STEPS) * 4;
      const side = Math.floor(t);
      const f = t - side;
      let x;
      let z;
      if (side === 0) { x = r; z = -r + 2 * r * f; }
      else if (side === 1) { z = r; x = r - 2 * r * f; }
      else if (side === 2) { x = -r; z = r - 2 * r * f; }
      else { z = -r; x = -r + 2 * r * f; }
      const surfaceY = getFloorSurfaceY(refHole.x + x, refHole.z + z);
      positions.push(x, (surfaceY === null ? FLOOR_TOP_Y : surfaceY) + 0.03, z);
    }
  }
  const indices = [];
  for (let row = 0; row < BAND_ROWS; row += 1) {
    for (let k = 0; k < RING_STEPS; k += 1) {
      const kNext = (k + 1) % RING_STEPS;
      const a = row * RING_STEPS + k;
      const b = row * RING_STEPS + kNext;
      const c = (row + 1) * RING_STEPS + k;
      const d = (row + 1) * RING_STEPS + kNext;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);

  // * Animated suction vortex (playtest 2026-07-16: the flat red fill read as a debug
  // * square and stood out too much). Spiral streaks flow INWARD toward the void so the
  // * band reads as "pull", with the motion carrying the danger signal at a lower overall
  // * brightness. Pure fragment math — no textures, cheap enough for Low tier (4 small
  // * annulus meshes). Chebyshev band mask matches the square suction band exactly.
  const vortexTsl = getWebGpuTsl();
  const mat = vortexTsl?.createStoreroomsSuctionVortexTsl
    ? vortexTsl.createStoreroomsSuctionVortexTsl(inner, outer)
    : new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: inner },
      uOuter: { value: outer },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uInner;
      uniform float uOuter;
      varying vec2 vPos;

      void main() {
        // * Band strength: 1.0 at the void lip fading to 0 at the suction band's outer
        // * edge — Chebyshev so it hugs the square hole like the physics does.
        float cheb = max(abs(vPos.x), abs(vPos.y));
        float band = 1.0 - smoothstep(uInner, uOuter, cheb);
        // * Fade back OUT toward the void lip too (run-6: the full-strength inner edge
        // * drew a hard amber square against the black hole interior) — peak sits
        // * mid-band, zero at both boundaries.
        // * ...but do NOT fade to zero: the 0.9 m it used to erase is where suction runs
        // * 63-100% of SUCTION_PEAK_ACCEL, so the last metre before a cart is committed was
        // * the one metre with no marking on it. Floor the fade at half strength instead.
        band *= mix(0.50, 1.0, smoothstep(uInner, uInner + 0.25, cheb));
        if (band <= 0.003) discard;
        band = pow(band, 1.35);

        float r = length(vPos);
        float theta = atan(vPos.y, vPos.x);

        // * Primary spiral: crests migrate toward the void as uTime advances (arg
        // * constant => r shrinking). Secondary counter-spiral adds turbulence depth.
        // * Crest exponents pay for the lip floor above: narrowing the fade adds glow the ring
        // * did not carry, and the telegraph must not get BRIGHTER overall — only redistributed
        // * inward. Tightened here rather than via pow(band, ·), which would preferentially
        // * darken the lip (0.50^x falls away far faster than mid-band ~1.0) and undo the fix.
        float spiral = 0.5 + 0.5 * sin(theta * 5.0 + r * 2.8 + uTime * 2.1);
        spiral = pow(spiral, 3.35);
        float counter = 0.5 + 0.5 * sin(-theta * 3.0 + r * 4.6 + uTime * 1.25);
        counter = counter * counter * 0.23;

        // * Slow breathe so the standing hazard reads as alive, not strobing.
        float breathe = 0.82 + 0.18 * sin(uTime * 0.66);

        float glow = band * (spiral * 0.6 + counter + 0.07) * breathe;

        // * Run-5: the magenta-red hazard read off-palette for the Storerooms (its
        // * world is sodium fluorescents / sickly green / olive tile — no rave
        // * neon). Recolored into that family: dim sickly-olive base → hot sodium
        // * amber crest, and the whole effect pulled ~20% softer — the motion still
        // * carries the danger signal.
        vec3 col = mix(vec3(0.14, 0.12, 0.03), vec3(1.0, 0.62, 0.18), spiral);
        // * Alpha 0.40 -> 0.36 is the second half of that payment (measured: frame mean luma
        // * +0.22% against a 0.02% capture-to-capture noise floor; strict parity would cost
        // * ~a third of the ring's output and gut the mid-band that already worked).
        gl_FragColor = vec4(col * glow * 0.85, glow * 0.36);
      }
    `,
  });

  for (const h of HOLE_CENTERS) {
    const ring = new THREE.Mesh(geo, mat);
    // * y = 0: the +0.03 float and the chamfer ramp are baked into the vertices now.
    ring.position.set(h.x, 0, h.z);
    ring.renderOrder = 2; // over the baked tile decals
    group.add(ring);
  }

  return {
    group,
    ownedGeometries: [geo],
    ownedMaterials: [mat],
    update: (timeMs) => {
      mat.uniforms.uTime.value = timeMs * 0.001;
    },
  };
}

export async function initBackroomsSupermarket(scene, world, config, options = {}) {
  const shadowSurface = {
    squareHoles: HOLE_CENTERS.map((h) => ({ x: h.x, z: h.z })),
    half: HOLE_HALF,
    arenaHalf: ARENA_HALF,
  };
  const buildShadows = createContactShadowBuilder(shadowSurface);
  const menuPreview = options.menuPreview === true;
  const stockResources = new Set();
  // On smaller GPUs reserve detailed props for the spawn platforms.
  const detailedStock = [QUALITY_KNOBS.high, QUALITY_KNOBS.ultra].includes(getQualityKnobs());
  const kinds = ["carton", "pallet"];
  if (detailedStock) kinds.push("chair", "desk", "couch", "cabinet", "jack", "crate", "terminal", "scanner");
  const stock = !menuPreview && world && typeof document !== "undefined"
    ? await loadStockBatches(resource => stockResources.add(resource), kinds) : {};
  try {
  const distantStock = detailedStock ? stock : {};
  const floorCells = menuPreview ? FLOOR_GRID_CELLS_PREVIEW : FLOOR_GRID_CELLS_PLAY;

  // * Disable the Classic Record center-hole suck — this arena is solid at the origin.
  const prevCenterHole = config.record.centerHole;
  config.record.centerHole = { enabled: false };

  // * Deepen the fall KO threshold while this level is loaded (same save/restore pattern
  // * as centerHole above; Classic Record does the same with -30 in arena.js). Falls now
  // * ricochet down a shaft before the KO fires instead of cutting off almost immediately.
  const prevFallYThreshold = config.fall.yThreshold;
  config.fall.yThreshold = FALL_Y_THRESHOLD;

  const prevFog = scene.fog;
  const backroomsFog = config.postFx.fog.backrooms;
  // * Thick, musty warm fog — oppressive haze that swallows far walls and pit depth.
  scene.fog = new THREE.FogExp2(backroomsFog.color, backroomsFog.density);

  // ===== Floor visual (grid LOD) + trimesh physics (always full precision) =====
  const floorGeo = buildFloorGeometry(floorCells);
  // Preserve the neutral environment probe and the baked vertex shading.
  const tileTex = buildStoreTileTexture(options.detailedDeck);
  const floorEnvScale = 0.08;
  const floorMat = createPhysicalMaterial({
    map: tileTex,
    color: 0xffffff,
    roughness: options.detailedDeck ? 0.37 : 0.45,
    metalness: 0,
    envMapIntensity: getMaterialEnvMapIntensity() * floorEnvScale,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  floorMat.userData.envMapIntensityScale = floorEnvScale;
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = "store-tiles";
  floorMesh.receiveShadow = false;
  scene.add(floorMesh);

  // * CART-POP-1: one floor trimesh with FIX_INTERNAL_EDGES. The previous 9
  // * abutting cuboids shared internal seam faces; a supported cart at ~24 m/s
  // * took a tilted manifold (nY 0.961) and rose +0.84 vy. Do not resurrect the
  // * old visual-grid trimesh (bounce / tunnel). Chamfer hulls stay separate.
  const floorBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
  );
  const floorSpec = getBackroomsFloorColliderSpec();
  const floorFlags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED;
  const recordCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(floorSpec.vertices, floorSpec.indices, floorFlags)
      .setFriction(FLOOR_FRICTION)
      .setRestitution(config.record.restitution),
    floorBody,
  );
  const recordColliderHandles = [recordCollider.handle];

  // Sloped chamfer-lip colliders (the bands the flat slices deliberately stop short of)
  // + Cart Rave-style fall containment (shaft ricochet walls, pit backstop cap).
  const chamferBodies = buildChamferColliders(world, FLOOR_FRICTION, config.record.restitution);
  const containmentBodies = buildFallContainment(world);

  // ===== Square voids =====
  // * fog: false preserves Rule 3 genuine-black void shafts even when distant warm haze is active.
  const metalTex = buildFurnitureTexture("metal");
  const diffuserTex = buildFluorescentDiffuserTexture();
  const concreteTex = buildConcreteTexture(); // Shared by the drops and pillars. Walls own disposal.
  const voidShaftMat = new THREE.MeshBasicMaterial({ map: concreteTex, vertexColors: true, side: THREE.BackSide, fog: false });
  const voidGroup = new THREE.Group();
  const lining = buildShaftLining();
  const voidGeometries = [lining];
  for (const h of HOLE_CENTERS) {
    const shaft = new THREE.Mesh(lining, voidShaftMat);
    shaft.position.set(h.x, 0, h.z);
    voidGroup.add(shaft);
  }
  scene.add(voidGroup);

  // ===== Suction danger rings (telegraph for the void pull-in bands) =====
  const suctionRings = buildSuctionHazardRings();
  scene.add(suctionRings.group);

  // Quadrant landmarks + inward dust — visual navigation only, no colliders or force changes.
  const departmentLandmarks = buildStoreroomsDepartmentLandmarks(scene, metalTex);

  // ===== Surrounding void pit (fills floor → wall gap with darkness) =====
  const pit = buildPit(concreteTex);
  if (!menuPreview) {
    const { frame, panels } = buildServiceStructure({
      wallHalf: WALL_HALF, cliff: ARENA_HALF + PIT_CLIFF_SKIRT_THICKNESS,
      holes: HOLE_CENTERS, half: HOLE_HALF, bottom: FLOOR_BOTTOM_Y, detailed: !!options.detailedDeck,
    });
    // The facade needs the same haze as its shelves at spawn distance.
    // The underlying unlit pit and open shaft linings stay fog-free.
    const frameMat = new THREE.MeshBasicMaterial({ map: concreteTex, vertexColors: true });
    pit.group.add(new THREE.Mesh(frame, frameMat));
    const map = buildServiceAtlas();
    const panelMat = new THREE.MeshBasicMaterial({ map, vertexColors: true });
    pit.group.add(new THREE.Mesh(panels, panelMat));
    pit.geometries.push(frame, panels);
    pit.materials.push(frameMat, panelMat);
    pit.textures.push(map);
  }
  scene.add(pit.group);

  // ===== Walls (drywall + baseboards + pillars + aged shelves) =====
  const wallpaperTex = buildWallpaperTexture();
  wallpaperTex.repeat.set(1, 1);
  const walls = buildWalls(scene, metalTex, world, wallpaperTex, concreteTex, options.detailedDeck, distantStock);

  // ===== Dropped ceiling + fluorescent panels =====
  const ceilingTex = buildCeilingTexture();
  const ceiling = buildCeiling(scene, metalTex, world, ceilingTex, diffuserTex, backroomsFog.density);

  // ===== Atmosphere dressing (pit silhouettes, uncanny props, doorways) =====
  // * Menu preview skips these — they allocate merged geos + fixed colliders and dominate
  // * menu level-flip hitch. Play entry force-rebuilds full quality (previewNeedsFullRebuild).
  /** @returns {{ group: THREE.Group, bodies: any[], ownedGeometries: THREE.BufferGeometry[], ownedMaterials: THREE.Material[], ownedTextures: THREE.Texture[] }} */
  const emptyDressing = () => {
    const group = new THREE.Group();
    scene.add(group);
    return {
      group,
      bodies: [],
      ownedGeometries: [],
      ownedMaterials: [],
      ownedTextures: [],
    };
  };
  const pitDressing = menuPreview ? emptyDressing() : buildPitRingDressing(scene, world, distantStock);
  const uncanny = menuPreview ? emptyDressing() : buildUncannyDetails(scene, world);
  const doorways = menuPreview ? emptyDressing() : buildDoorways(scene, metalTex, diffuserTex, wallpaperTex);
  const floorDecals = menuPreview ? emptyDressing() : buildFloorStoryDecals(scene);

  // * Runtime distance LOD — atmosphere props only (no physics rebuild).
  if (!menuPreview) {
    // * LOD-PITRING-1: the pit-ring dressing is NOT registered. It is one merged
    // * mesh whose vertices carry world coords inside a group left at the origin, so
    // * a group-level far:48 measured camera-to-arena-CENTRE and culled the ring
    // * exactly when the chase camera crossed the band (46.7 m) — the moment it is
    // * right next to a gondola. Per-side clusters would be 4 draw calls for a
    // * fogged background band; leaving it unregistered is one always-correct mesh.
    // * LOD-DOORWAY-1: the three wall doorways are also NOT registered. Each
    // * doorGroup carries world coords (~56–61 m out) inside a group left at the
    // * origin, so a group-level far:55 measured camera-to-arena-CENTRE and culled
    // * every doorway exactly when the chase camera reached a wall. Per-child +
    // * far:55 would invert the look (the doors sit outside 55 m of origin, so
    // * they would vanish from the floor). Three small clusters are cheaper
    // * always-on than a wrong cull.
    // * Floor markings register PER MESH, not as the group. updateLevelLod measures
    // * getWorldPosition of the registered object, and these groups sit at the origin
    // * while every child carries world coords — so registering the group tested
    // * camera-to-arena-CENTRE and blinked all ~22 markings (hazard tape, ruts,
    // * blotches) in and out together, at the exact moment a cart nears a corner void
    // * and the chase camera passes 38 m from centre. Same far, correct anchor.
    for (const decal of floorDecals.group.children) {
      registerLevelLodNode(decal, { far: 38 });
    }
    // * The painted arrows are the same defect and the same readability argument —
    // * they are positive fall markings sitting on a ~34 m radius around a group left
    // * at the origin. buildUncannyDetails owns no physics bodies (the EXIT sign that
    // * did was deleted in run-5), so every child here is a plain mesh.
    for (const arrow of uncanny.group.children) {
      registerLevelLodNode(arrow, { far: 42 });
    }
  }

  // ===== Ambient fill lighting (warm; compensates for thick fog while staying dim/liminal) =====
  const hemiLight = new THREE.HemisphereLight(0xc8c0a0, 0x2a3028, 1.38);
  scene.add(hemiLight);
  const ambient = new THREE.AmbientLight(0x6e6c58, 0.7);
  scene.add(ambient);

  // * Steel-blue rim — stronger after cooler tile/wallpaper retune so carts (esp. yellow/
  // * orange) keep a readable cool edge without washing the floor blue.
  // * Near-grazing angle keeps the rim on vertical cart surfaces; tile up-normal barely sees it.
  const coolRimLight = new THREE.DirectionalLight(0x8aa0c8, 0.28);
  coolRimLight.position.set(-ARENA_HALF * 0.6, 7, ARENA_HALF * 0.5);
  coolRimLight.target.position.set(ARENA_HALF * 0.3, 1.2, -ARENA_HALF * 0.2);
  scene.add(coolRimLight);
  scene.add(coolRimLight.target);

  // Redirect part of the warm ceiling fill to keep unshadowed tiles at the same brightness.
  const ceilingKey = new THREE.DirectionalLight(hemiLight.color, 0);
  ceilingKey.position.set(-40, 85, 27);
  const shadows = arenaShadows("backrooms", ceilingKey, options);
  const fill = hemiLight.intensity;

  // ===== Spawn booths (liminal office re-skin) =====
  const boothNeonMeshes = []; // * Intentionally empty — no rave neon to color-cycle.
  const boothColliderHandles = [];
  const booths = buildBackroomsBooths(scene, world, config, boothColliderHandles, buildShadows, options.detailedDeck, stock);

  // ===== Center furniture pile (Backrooms-only obstacle) =====
  const furniturePile = buildCenterFurniturePile(scene, metalTex, world, distantStock, buildShadows);
  stock.addTo?.(booths.group);
  // Recover the warm, faded upholstery under the weak fluorescent light.
  // Chairs have a near-black base colour, sofas a charcoal woven map.
  // Change only these arena-owned fabric materials, keeping their chrome intact.
  for (const part of stockResources) {
    if (!part.material?.name.includes("__fabric__")) continue;
    if (part.name === "StockProp:chair") part.material.color.setHex(0x98674e);
    if (part.name === "StockProp:couch") part.material.color.setRGB(24, 16, 12);
  }
  const furnitureSpotlight = buildFurniturePileSpotlight(scene, diffuserTex);
  let spotlightUpdateFn = furnitureSpotlight.update;
  let ceilingUpdateFn = ceiling.update;
  let storeEffects = menuPreview ? null : createStoreEffects(scene, floorMesh, {
    fixtureWorldXZ, getCeilingPanelKind, CEILING_FIXTURE_Y, size: CEILING_FIXTURE_GRID,
    belowFloor: [voidGroup, pit.group],
  }, getWebGpuTsl());

  // ===== Real-time SpotLight budget (quality tiers) =====
  // * This level's dominant GPU cost is its real-time SpotLights: the 7 lit ceiling-grid
  // * cells (ceiling.spots, built deterministically by getFixtureState) plus the 1
  // * furniture-pile spot below — 8 total, matching QUALITY_KNOBS.high.ceilingSpots. Panel
  // * emissive materials are baked into per-state merged meshes (buildCeiling) and never
  // * reference these light objects, so toggling `.visible` here only removes the
  // * real-time light contribution — the fixtures keep reading as lit at every tier.
  //
  // * Priority order was chosen by farthest-point sampling over the 7 lit grid cells (so
  // * any budget prefix stays spread across the room instead of clustering in one corner),
  // * with the furniture-pile spot inserted at priority 3 — it anchors the center setpiece,
  // * so it survives medium (budget 4) and only drops out at low (budget 2).
  const CEILING_SPOT_PRIORITY_ORDER = [
    [3, 4], [0, 1], /* furniture */ null, [3, 1], [1, 2], [2, 0], [2, 3], [4, 2],
  ];
  const spotByGridKey = new Map(ceiling.spots.map((s) => [`${s.gx},${s.gz}`, s.light]));
  const prioritizedSpots = CEILING_SPOT_PRIORITY_ORDER.map((entry) => (
    entry === null ? furnitureSpotlight.spot : spotByGridKey.get(`${entry[0]},${entry[1]}`)
  )).filter((light) => light != null);

  /**
   * Enables the first `knobs.ceilingSpots` lights (priority order above) and disables the
   * rest. Safe to call repeatedly (main.js calls it after every level load and on every
   * live tier change).
   * @param {import("../utils/qualityTiers.js").QualityKnobs} knobs
   */
  function applyQualityTier(knobs) {
    shadows.applyQualityTier(knobs);
    const active = ceilingKey.castShadow;
    if (active && !ceilingKey.parent) scene.add(ceilingKey);
    if (!active) ceilingKey.removeFromParent();
    floorMesh.receiveShadow = active;
    const redirected = active ? 0.72 : 0;
    hemiLight.intensity = fill - redirected;
    ceilingKey.intensity = redirected * ceilingKey.position.length() / ceilingKey.position.y;
    const budget = knobs.ceilingSpots;
    if (!isLiveQualityStep()) prioritizedSpots.forEach((light, i) => {
      light.visible = i < budget;
    });
    // * Subtle fluorescent air-haze cones run on High/Medium and drop out on Low.
    if (ceiling.airHazeMesh) {
      ceiling.airHazeMesh.visible = budget >= 3;
    }
    departmentLandmarks.applyQualityTier(knobs);
    storeEffects?.applyQualityTier(knobs);
  }
  applyQualityTier(getQualityKnobs());

  // ===== Contract stand-ins =====
  // * spindleLight is a stand-in so this level satisfies the shared level-result shape.
  // * It is a dim warm ambient presence and nothing animates it.
  // *
  // * The line here used to say main.js "lerps its color each frame". It never did — main.js
  // * destructured the two colours into locals and never read them, which is why the pair
  // * below is inert. They are kept only for API shape with Classic, whose own spindle cycle
  // * is real; do not build a cycle here on their account, and do not assume any caller is
  // * reading them.
  const spindleLight = new THREE.PointLight(0x3a3526, 6, 40, 2);
  const spindleLightColorPink = new THREE.Color(0x3a3526);
  const spindleLightColorCyan = new THREE.Color(0x2f2c20);
  spindleLight.position.set(0, 9, 0);
  scene.add(spindleLight);

  // * Dummy stand-in for the rotating Classic record — main.js spins recordMesh each
  // * frame; an empty detached group makes that harmless for this static floor.
  const recordMesh = new THREE.Group();

  // * pitWallColliderHandle classifies edge FX; reuse a perimeter wall handle.
  const pitWallColliderHandle = walls.wallColliderHandles[0] ?? -1;

  if (!menuPreview) {
    setShatterEnvironment({ arenaTheme: "backrooms" });
  }

  const sceneRoots = [
    floorMesh, voidGroup, pit.group, walls.group, ceiling.group, booths.group,
    pitDressing.group, uncanny.group, doorways.group, floorDecals.group,
    departmentLandmarks.group,
    furniturePile.group,
    furnitureSpotlight.spot, furnitureSpotlight.spot.target, furnitureSpotlight.fixture,
    hemiLight, ambient, coolRimLight, coolRimLight.target, spindleLight,
    // ! suctionRings.group was missing here — its materials got disposed but the meshes
    // ! stayed in the scene, so the hazard squares haunted every later arena (playtest
    // ! 2026-07-16 "red squares persist and appear on other levels").
    suctionRings.group,
  ];

  const ownedGeometries = [
    floorGeo, ...voidGeometries, ...suctionRings.ownedGeometries, ...pit.geometries,
    ...walls.ownedGeometries, ...ceiling.ownedGeometries, ...booths.ownedGeometries,
    ...pitDressing.ownedGeometries, ...uncanny.ownedGeometries, ...doorways.ownedGeometries,
    ...floorDecals.ownedGeometries, ...departmentLandmarks.ownedGeometries,
    ...furniturePile.ownedGeometries, ...furnitureSpotlight.ownedGeometries,
  ];
  const ownedMaterials = [
    floorMat, voidShaftMat, ...suctionRings.ownedMaterials,
    ...pit.materials,
    ...walls.ownedMaterials, ...ceiling.ownedMaterials, ...booths.ownedMaterials,
    ...pitDressing.ownedMaterials, ...uncanny.ownedMaterials, ...doorways.ownedMaterials,
    ...floorDecals.ownedMaterials, ...departmentLandmarks.ownedMaterials,
    ...furniturePile.ownedMaterials, ...furnitureSpotlight.ownedMaterials,
  ];
  const ownedTextures = [
    tileTex, wallpaperTex, ceilingTex, diffuserTex, metalTex,
    ...pit.textures, ...pitDressing.ownedTextures, ...uncanny.ownedTextures, ...departmentLandmarks.ownedTextures,
    ...(floorDecals.ownedTextures ?? []),
    ...(walls.ownedTextures ?? []),
    ...(booths.ownedTextures ?? []),
    ...(furniturePile.ownedTextures ?? []),
    ...(doorways.ownedTextures ?? []),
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
    if (!menuPreview) setShatterEnvironment(null);
    for (const resource of stockResources) resource.dispose();
    stockResources.clear();
    // * Neutralize the update closures so subsequent calls are no-ops,
    // * preventing any captured material references from being resurrected.
    spotlightUpdateFn = () => { };
    ceilingUpdateFn = () => { };
    shadows.dispose();
    ceilingKey.removeFromParent();
    storeEffects?.dispose();
    storeEffects = null;

    for (const root of sceneRoots) {
      if (scene) scene.remove(root);
    }

    if (scene && spindleLight) scene.remove(spindleLight);
    if (scene && boothNeonMeshes) {
      for (const mesh of boothNeonMeshes) {
        if (scene) scene.remove(mesh);
        if (mesh.parent) mesh.parent.remove(mesh);
      }
    }

    // Dedupe before disposing — booth/pit meshes share a small geometry/material pool.
    for (const geo of new Set(ownedGeometries)) geo.dispose();
    for (const mat of new Set(ownedMaterials)) disposeMaterial(mat);
    for (const tex of ownedTextures) tex.dispose();

    if (world && floorBody && world.getRigidBody(floorBody.handle)) world.removeRigidBody(floorBody);
    for (const body of [...chamferBodies, ...containmentBodies]) {
      if (world && world.getRigidBody(body.handle)) world.removeRigidBody(body);
    }
    if (world && walls.wallBodies) {
      for (const body of walls.wallBodies) {
        if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
      }
    }
    if (world && ceiling.body && world.getRigidBody(ceiling.body.handle)) world.removeRigidBody(ceiling.body);
    if (world && booths.bodies) {
      for (const body of booths.bodies) {
        if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
      }
    }
    if (world && furniturePile.bodies) {
      for (const body of furniturePile.bodies) {
        if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
      }
    }
    if (world && uncanny.bodies) {
      for (const body of uncanny.bodies) {
        if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
      }
    }
    if (world && pitDressing.bodies) {
      for (const body of pitDressing.bodies) {
        if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
      }
    }

    if (scene) scene.fog = prevFog;
    config.record.centerHole = prevCenterHole;
    config.fall.yThreshold = prevFallYThreshold;
  }

  return {
    recordMesh,
    recordCollider,
    recordColliderHandles,
    pitWallColliderHandle,
    boothColliderHandles,
    bollardColliderHandles: [],
    boothNeonMeshes,
    spindleLight,
    spindleLightColorPink,
    spindleLightColorCyan,
    pitInnerRadius: PIT_INNER_RADIUS,
    recordLabelMat: null,
    // * NPC AI hazard model for this level — the four square corner voids. Consumed by
    // * main.js → Simulation.setLevelHazards() so NPCs avoid them like the Classic center hole.
    aiHazards: {
      ...shadowSurface,
      holeCenter: HOLE_CENTER,
      // * STOREROOMS-NPC-SELFKO-2 L1: keep-out past suction so a goal cannot sit inside
      // * the pull. half + avoidMargin = 7.25 m vs suction outer edge half + suctionBand = 6.85 m.
      avoidMargin: STOREROOMS_NPC_AVOID_MARGIN,
      // * Inward-pull band width (meters) outside the floor lip. Consumed by simulation.js
      // * applySquareHoleSuction; makes the four voids dangerous by proximity, not just contact.
      suctionBand: HOLE_SUCTION_BAND,
      // * Center furniture pile — keep NPC patrol targets outside the convex-hull footprint.
      // * solid: center furniture is a hard obstacle, not a void.
      // * wall: the hull sides rise ~74° from the floor, so unlike Sundial's drivable
      // * podium this is un-climbable geometry. The bots' map treats it as a wall and
      // * carts that press into it get shoved back out (simulation.js wall keep-out).
      circularKeepOuts: [{ x: 0, z: 0, radius: 3.4, margin: 1.7, solid: true, wall: true }],
    },
    update: (timeMs) => {
      const steady = storeEffects?.steady ?? false;
      spotlightUpdateFn(timeMs, steady);
      ceilingUpdateFn(storeEffects?.reducedMotion ? 0 : timeMs, steady);
      shadows.update();
      storeEffects?.update(timeMs);
      suctionRings.update(timeMs);
      departmentLandmarks.update(timeMs);
    },
    applyQualityTier,
    dispose,
  };
  } catch (error) {
    for (const resource of stockResources) resource.dispose();
    stockResources.clear();
    throw error;
  }
}
