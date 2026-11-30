// backroomsSupermarket.js — Backrooms Supermarket arena (reworked, liminal direction)
//
// A large, open square room dressed as classic "Backrooms" liminal space: yellowed
// wallpaper walls set far back, worn industrial carpet, concrete support pillars, a few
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
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { createPhysicalMaterial, getMaterialEnvMapIntensity } from "../scene.js";
import { createStaticContactShadowCluster } from "../contactShadows.js";
import { registerLevelLodNode } from "../utils/levelLod.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";

// ===== Tunable layout constants =====

// * Floor: large worn-carpet play surface centered on the origin. The spawn booths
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
const CARPET_TILE_M = 3.0; // meters — carpet texture world repeat (2×2 carpet tiles per repeat)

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
export const STOREROOMS_NPC_INFLUENCE_BAND = 2.0;
// * Per-level fall KO depth (restored on dispose). Deep enough for a dramatic ~1.2s drop
// * down a shaft, still well inside scoring's 2.5s kill-attribution window.
const FALL_Y_THRESHOLD = -18;

const HOLE_CENTERS = [
  { x: HOLE_CENTER, z: HOLE_CENTER },
  { x: -HOLE_CENTER, z: HOLE_CENTER },
  { x: HOLE_CENTER, z: -HOLE_CENTER },
  { x: -HOLE_CENTER, z: -HOLE_CENTER },
];

// * Surface description for props this level grounds during construction. main.js only calls
// * setContactShadowHazards *after* loadLevel returns, so builders that omit it are tested
// * against the previous arena (warm swap) or the circular CONFIG.record.radius fallback
// * (cold load) — which silently drops the booth blobs at r ~= 31.15 m. Mirrors the aiHazards
// * square-floor shape returned below; keep the two in sync.
const CONTACT_SHADOW_HAZARDS = {
  squareHoles: HOLE_CENTERS.map((h) => ({ x: h.x, z: h.z })),
  half: HOLE_HALF,
  arenaHalf: ARENA_HALF,
};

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
 * Mulberry32-style seeded RNG so procedural textures match across clients / reloads.
 * @param {number} seed
 * @returns {() => number}
 */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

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
 * Worn commercial carpet-TILE texture: a 2×2 block of 1.5m carpet tiles per repeat with
 * quarter-turn pile direction (alternating tiles subtly lighter/darker with fiber combing
 * rotated 90° — the classic office carpet-tile checkerboard), tight fiber speckle, tile
 * seams, and sparse coffee/water stains. Mid-tone and low-contrast on purpose: gameplay
 * readability comes first, the tile grid just gives the floor scale and motion cues.
 *
 * @returns {THREE.CanvasTexture}
 */
function buildCarpetTexture() {
  const size = 512;
  const tile = size / 2; // 2×2 carpet tiles per canvas (1.5m each at CARPET_TILE_M = 3)
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  for (let ty = 0; ty < 2; ty += 1) {
    for (let tx = 0; tx < 2; tx += 1) {
      const x0 = tx * tile;
      const y0 = ty * tile;
      const lightTile = (tx + ty) % 2 === 0;

      // Quarter-turn checkerboard: ±4% lightness between neighbouring tiles.
      // * Cooler olive-khaki (less mustard) so cart neon pops against the carpet.
      // * Still dark enough that ceiling spots don't read as a glowing floor.
      ctx.fillStyle = lightTile ? "#7a7860" : "#6f6d57";
      ctx.fillRect(x0, y0, tile, tile);

      // Directional fiber combing — short dashes along the tile's pile direction
      // (horizontal on light tiles, vertical on dark: the 90° quarter-turn cue).
      for (let i = 0; i < 1100; i += 1) {
        const px = x0 + Math.random() * tile;
        const py = y0 + Math.random() * tile;
        const len = 2.5 + Math.random() * 4;
        const shade = Math.random() < 0.55 ? 0 : 255;
        ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.015 + Math.random() * 0.03})`;
        if (lightTile) ctx.fillRect(px, py, len, 1.2);
        else ctx.fillRect(px, py, 1.2, len);
      }

      // Soft per-tile shading toward one corner (pile catching light unevenly).
      const grad = ctx.createLinearGradient(
        x0, y0,
        lightTile ? x0 + tile : x0, lightTile ? y0 : y0 + tile,
      );
      grad.addColorStop(0, "rgba(35,30,18,0.06)");
      grad.addColorStop(1, "rgba(255,250,230,0.015)");
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, tile, tile);
    }
  }

  // Sparse stains: a couple of water blotches and one faint coffee ring per repeat.
  for (let i = 0; i < 14; i += 1) {
    const r = 10 + Math.random() * 30;
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    const grad = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r);
    grad.addColorStop(0, "rgba(48,40,24,0.06)");
    grad.addColorStop(1, "rgba(48,40,24,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 2; i += 1) {
    ctx.strokeStyle = "rgba(58,44,22,0.14)";
    ctx.lineWidth = 2 + Math.random() * 2;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, 7 + Math.random() * 8, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Tile seams: dark line + light bevel hint on the far side, on every 1.5m boundary.
  for (const p of [0, tile, size - 1]) {
    ctx.fillStyle = "rgba(40,34,22,0.4)";
    ctx.fillRect(p === size - 1 ? size - 2 : p, 0, 1.5, size);
    ctx.fillRect(0, p === size - 1 ? size - 2 : p, size, 1.5);
    ctx.fillStyle = "rgba(235,225,190,0.05)";
    ctx.fillRect((p === size - 1 ? size - 2 : p) + 1.5, 0, 1, size);
    ctx.fillRect(0, (p === size - 1 ? size - 2 : p) + 1.5, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Classic Backrooms yellowed-wallpaper: mono-yellow base, soft damask dots, roll seams,
 * horizontal banding, and localized brown water-stain blotches (seeded, single-center).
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

  // * Slightly desaturated yellow — less competing with yellow/orange cart neon at wall height.
  ctx.fillStyle = "#a89a52";
  ctx.fillRect(0, 0, size, size);

  // Low-frequency damask / floral-ish dots.
  for (let y = 8; y < size; y += 16) {
    for (let x = 8; x < size; x += 16) {
      const ox = (Math.floor(y / 16) % 2) * 8;
      const px = x + ox;
      const pulse = 0.5 + 0.5 * Math.sin(px * 0.09) * Math.cos(y * 0.07);
      ctx.fillStyle = `rgba(105,88,32,${0.04 + pulse * 0.07})`;
      ctx.beginPath();
      ctx.ellipse(px, y, 2.2 + pulse, 3.4 + pulse * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(175,155,70,${0.03 + pulse * 0.04})`;
      ctx.fillRect(px - 1, y - 4, 2, 8);
    }
  }

  // Vertical roll seams (~every 1–1.5m at tileM = 6).
  for (let x = 0; x <= size; x += 64) {
    ctx.strokeStyle = "rgba(95,78,28,0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, size);
    ctx.stroke();
    ctx.strokeStyle = "rgba(210,190,100,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 2.5, 0);
    ctx.lineTo(x + 2.5, size);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(150,130,70,0.1)";
  ctx.lineWidth = 1;
  for (let y = 0; y <= size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(size, y + 0.5);
    ctx.stroke();
  }

  // Localized stains (single-center radials — not whole-canvas mud).
  for (let i = 0; i < 28; i += 1) {
    const r = 8 + rng() * 32;
    const sx = rng() * size;
    const sy = rng() * size;
    const grad = ctx.createRadialGradient(sx, sy, r * 0.12, sx, sy, r);
    grad.addColorStop(0, "rgba(70,50,20,0.2)");
    grad.addColorStop(0.45, "rgba(70,50,20,0.08)");
    grad.addColorStop(1, "rgba(70,50,20,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 6; i += 1) {
    const sx = rng() * size;
    const len = 40 + rng() * 90;
    const grad = ctx.createLinearGradient(sx, 0, sx, len);
    grad.addColorStop(0, "rgba(55,42,18,0.18)");
    grad.addColorStop(1, "rgba(55,42,18,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(sx - 3 - rng() * 4, 0, 6 + rng() * 5, len);
  }

  const tex = new THREE.CanvasTexture(canvas);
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

  // Pale warehouse cream paint (not galvanised grey, not furniture brown).
  ctx.fillStyle = "#d8cfb8";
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
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Concrete pillar face: dusty base + faint pour seams + pore noise.
 * @returns {THREE.CanvasTexture}
 */
function buildConcreteTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xc0ec2e7e);

  ctx.fillStyle = "#9a9488";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2200; i += 1) {
    const v = 70 + Math.floor(rng() * 50);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},${0.04 + rng() * 0.06})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2, 1 + rng() * 2);
  }
  for (let y = 40; y < size; y += 48 + Math.floor(rng() * 12)) {
    ctx.strokeStyle = "rgba(40,36,28,0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rng() - 0.5) * 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(230,220,200,0.06)";
    ctx.beginPath();
    ctx.moveTo(0, y + 2);
    ctx.lineTo(size, y + 2);
    ctx.stroke();
  }
  const dust = ctx.createLinearGradient(0, size * 0.55, 0, size);
  dust.addColorStop(0, "rgba(40,35,25,0)");
  dust.addColorStop(1, "rgba(40,35,25,0.22)");
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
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
 * Returns 0–1 darkening for chamfer/hazard zones (0 = full carpet, 1 = void lip).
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
 * Ceiling-gap drip stains on the carpet (0–1). Continues the water-damage story from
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
function getHoleApproachScuff(x, z) {
  let best = 0;
  for (const h of HOLE_CENTERS) {
    const d = Math.hypot(x - h.x, z - h.z);
    // Soft annulus just outside the hole lip.
    const ring = 1 - smooth01(Math.abs(d - (HOLE_HALF + 2.2)) / 1.6);
    const near = 1 - smooth01((d - HOLE_HALF) / 3.5);
    best = Math.max(best, ring * 0.85, near * 0.35);
  }
  return best;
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

  // Cooler khaki carpet tint (cart neon contrast) lerped toward worn concrete at hazard lips.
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
      uvs[idx * 2] = x / CARPET_TILE_M;
      uvs[idx * 2 + 1] = z / CARPET_TILE_M;
      const darken = getChamferDarkenFactor(x, z);
      // Traffic wear + ceiling drip + dead-zone murk + hole-approach scuffs, then light-pool lift.
      const wearMul = 1 - 0.14 * getTrafficWearFactor(x, z);
      const drip = getCeilingDripFactor(x, z);
      const dead = getDeadZoneDarken(x, z);
      const pool = getLightPoolFactor(x, z);
      const holeApproach = getHoleApproachScuff(x, z);
      const dripMul = 1 - 0.28 * drip;
      const deadMul = 1 - 0.14 * dead;
      const scuffMul = 1 - 0.12 * holeApproach;
      const poolMul = 1 + 0.09 * pool;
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
 * excluded the chamfer bands entirely, leaving visually-solid sloped carpet with no collider.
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
 * exactly what the carpet shows (within CHAMFER_TUCK).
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
 * Registers convex-hull prisms backing every sloped chamfer lip, so the sloped carpet the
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
 * @returns {object[]} Rigid bodies to remove on dispose.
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
 * @returns {object[]} Rigid bodies to remove on dispose.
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
  // * FLOORS DELIBERATELY KEEP AVERAGE — the chamfer prisms, the backstop cap, the carpet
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

/**
 * Builds one square corner void: black shaft + unique sub-room beat per hole.
 * Looking down (and falling in) should feel wrong in four different ways.
 *
 * Variants (by hole index):
 *   0 — shelf unit + pillar (classic liminal)
 *   1 — endless shelf corridor receding into black
 *   2 — floating dead cart silhouette (comedy horror)
 *   3 — broken escalator steps + lonely bright tube
 *
 * @param {number} cx Void center X.
 * @param {number} cz Void center Z.
 * @param {THREE.Material} shaftMat Shared black shaft material.
 * @param {{
 *   floor: THREE.Material,
 *   glow: THREE.Material,
 *   glowHot: THREE.Material,
 *   silhouette: THREE.Material,
 *   nearSilhouette: THREE.Material,
 * }} subRoomMats Shared sub-room materials.
 * @param {number} [variant=0] 0–3
 * @returns {{ group: THREE.Group, geometries: THREE.BufferGeometry[] }}
 */
function buildSquareVoid(cx, cz, shaftMat, subRoomMats, variant = 0) {
  const group = new THREE.Group();
  const geometries = [];
  const v = ((variant % 4) + 4) % 4;

  // Shaft hugs the opening: floor vertices snap onto the exact hole square (see
  // buildFloorGeometry), so the shaft only needs a small margin — and its top tucks
  // below the chamfer lip so black never bleeds over the carpet at grazing angles.
  const shaftOuter = HOLE_SIZE + 0.1;
  const shaftTopY = FLOOR_BOTTOM_Y + 0.01;
  const shaftGeo = new THREE.BoxGeometry(shaftOuter, HOLE_DEPTH, shaftOuter);
  geometries.push(shaftGeo);
  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.position.set(cx, shaftTopY - HOLE_DEPTH / 2, cz);
  group.add(shaft);

  const bottomY = FLOOR_TOP_Y - HOLE_DEPTH;
  const inner = shaftOuter - 0.12;

  const subFloorGeo = new THREE.PlaneGeometry(inner, inner);
  geometries.push(subFloorGeo);
  const subFloor = new THREE.Mesh(subFloorGeo, subRoomMats.floor);
  subFloor.rotation.x = -Math.PI / 2;
  subFloor.position.set(cx, bottomY + 0.06, cz);
  group.add(subFloor);

  // --- Deep sub-room beats (visible during KO fall) ---
  if (v === 0) {
    const glowGeo = new THREE.PlaneGeometry(2.4, 0.16);
    geometries.push(glowGeo);
    const glow = new THREE.Mesh(glowGeo, subRoomMats.glow);
    glow.position.set(cx, bottomY + 3.4, cz - inner / 2 + 0.1);
    group.add(glow);

    const shelfGeo = new THREE.BoxGeometry(1.0, 2.1, 0.5);
    const stubGeo = new THREE.BoxGeometry(0.8, 3.2, 0.8);
    geometries.push(shelfGeo, stubGeo);
    const shelf = new THREE.Mesh(shelfGeo, subRoomMats.silhouette);
    shelf.position.set(cx - 1.6, bottomY + 1.05, cz + 1.2);
    shelf.rotation.y = 0.35;
    group.add(shelf);
    const stub = new THREE.Mesh(stubGeo, subRoomMats.silhouette);
    stub.position.set(cx + 1.7, bottomY + 1.6, cz - 1.4);
    group.add(stub);
  } else if (v === 1) {
    // Endless aisle: stacked shelves receding toward −Z of the shaft.
    const shelfGeo = new THREE.BoxGeometry(2.8, 2.4, 0.45);
    geometries.push(shelfGeo);
    for (let i = 0; i < 5; i += 1) {
      const s = new THREE.Mesh(shelfGeo, subRoomMats.silhouette);
      const depth = -inner * 0.15 - i * 0.85;
      s.position.set(cx - 1.5 + (i % 2) * 3.0, bottomY + 1.2, cz + depth);
      s.scale.set(1, 1, 1 - i * 0.08);
      group.add(s);
    }
    const glowGeo = new THREE.PlaneGeometry(1.6, 0.12);
    geometries.push(glowGeo);
    const glow = new THREE.Mesh(glowGeo, subRoomMats.glow);
    glow.position.set(cx, bottomY + 4.2, cz - inner / 2 + 0.08);
    group.add(glow);
  } else if (v === 2) {
    // Floating dead cart — basket silhouette mid-shaft.
    const bodyGeo = new THREE.BoxGeometry(1.4, 0.85, 1.9);
    const basketGeo = new THREE.BoxGeometry(1.15, 0.55, 1.5);
    const wheelGeo = new THREE.BoxGeometry(0.22, 0.22, 0.08);
    geometries.push(bodyGeo, basketGeo, wheelGeo);
    const floatY = bottomY + 8.5;
    const body = new THREE.Mesh(bodyGeo, subRoomMats.silhouette);
    body.position.set(cx + 0.3, floatY, cz - 0.2);
    body.rotation.set(0.35, 0.6, 0.15);
    group.add(body);
    const basket = new THREE.Mesh(basketGeo, subRoomMats.nearSilhouette);
    basket.position.set(cx + 0.3, floatY + 0.35, cz - 0.2);
    basket.rotation.copy(body.rotation);
    group.add(basket);
    for (const [ox, oz] of [[-0.5, -0.7], [0.5, -0.7], [-0.5, 0.7], [0.5, 0.7]]) {
      const w = new THREE.Mesh(wheelGeo, subRoomMats.silhouette);
      w.position.set(cx + 0.3 + ox, floatY - 0.5, cz - 0.2 + oz);
      group.add(w);
    }
    const glowGeo = new THREE.PlaneGeometry(2.0, 0.14);
    geometries.push(glowGeo);
    const glow = new THREE.Mesh(glowGeo, subRoomMats.glow);
    glow.position.set(cx - inner / 2 + 0.1, floatY + 1.2, cz);
    glow.rotation.y = Math.PI / 2;
    group.add(glow);
  } else {
    // Broken escalator: staggered steps + one hot lonely tube.
    const stepGeo = new THREE.BoxGeometry(2.6, 0.22, 0.55);
    geometries.push(stepGeo);
    for (let i = 0; i < 7; i += 1) {
      const step = new THREE.Mesh(stepGeo, subRoomMats.silhouette);
      step.position.set(
        cx - 0.4,
        bottomY + 0.4 + i * 0.55,
        cz + 1.6 - i * 0.7,
      );
      step.rotation.x = -0.12;
      group.add(step);
    }
    const glowGeo = new THREE.PlaneGeometry(3.2, 0.22);
    geometries.push(glowGeo);
    const glow = new THREE.Mesh(glowGeo, subRoomMats.glowHot);
    glow.position.set(cx, bottomY + 5.5, cz - inner / 2 + 0.1);
    group.add(glow);
  }

  // Near-lip silhouettes — variant-tinted so looking *down* from play level previews the beat.
  const nearY = FLOOR_TOP_Y - 2.4;
  if (v === 0) {
    const nearShelfGeo = new THREE.BoxGeometry(1.15, 1.4, 0.45);
    const nearStubGeo = new THREE.BoxGeometry(0.55, 1.9, 0.55);
    geometries.push(nearShelfGeo, nearStubGeo);
    const nearShelf = new THREE.Mesh(nearShelfGeo, subRoomMats.nearSilhouette);
    nearShelf.position.set(cx + 1.4, nearY, cz - 1.1);
    nearShelf.rotation.y = -0.4;
    group.add(nearShelf);
    const nearStub = new THREE.Mesh(nearStubGeo, subRoomMats.nearSilhouette);
    nearStub.position.set(cx - 1.5, nearY - 0.2, cz + 1.3);
    group.add(nearStub);
  } else if (v === 1) {
    const nearShelfGeo = new THREE.BoxGeometry(1.3, 1.5, 0.4);
    geometries.push(nearShelfGeo);
    for (let i = 0; i < 3; i += 1) {
      const s = new THREE.Mesh(nearShelfGeo, subRoomMats.nearSilhouette);
      s.position.set(cx - 1.2 + i * 1.2, nearY - 0.1, cz - 0.8 - i * 0.35);
      group.add(s);
    }
  } else if (v === 2) {
    const cartGeo = new THREE.BoxGeometry(0.9, 0.55, 1.1);
    geometries.push(cartGeo);
    const cart = new THREE.Mesh(cartGeo, subRoomMats.nearSilhouette);
    cart.position.set(cx, nearY - 0.3, cz);
    cart.rotation.set(0.4, 0.5, 0.2);
    group.add(cart);
  } else {
    const stepGeo = new THREE.BoxGeometry(1.4, 0.18, 0.45);
    geometries.push(stepGeo);
    for (let i = 0; i < 3; i += 1) {
      const step = new THREE.Mesh(stepGeo, subRoomMats.nearSilhouette);
      step.position.set(cx, nearY - 0.5 - i * 0.35, cz + 0.6 - i * 0.4);
      group.add(step);
    }
  }

  return { group, geometries };
}

// ===== Surrounding void pit (fills the floor → wall gap with darkness) =====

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
 * @returns {{ group: THREE.Group, geometries: THREE.BufferGeometry[], materials: THREE.Material[] }}
 */
function buildPit() {
  const group = new THREE.Group();
  const geometries = [];

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x070708, roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide,
  });
  const materials = [darkMat];

  // Deep dark pit floor spanning the whole room footprint.
  const floorGeo = new THREE.PlaneGeometry(WALL_HALF * 2, WALL_HALF * 2);
  geometries.push(floorGeo);
  const pitFloor = new THREE.Mesh(floorGeo, darkMat);
  pitFloor.rotation.x = -Math.PI / 2;
  pitFloor.position.y = PIT_FLOOR_Y;
  group.add(pitFloor);

  // * Shared with the collider ring — see getBackroomsPitWallSpec().
  const skirtThickness = PIT_CLIFF_SKIRT_THICKNESS;

  // Vertical inner cliff below the carpet chamfer lip + outer skirt at the perimeter wall.
  // Slopes are rendered by the floor trimesh; only the drop below the lip is duplicated here.
  // * Flush with the lip bottom — the old 0.08 gap showed a sliver of pit floor
  // * through the seam at grazing angles.
  const cliffTop = FLOOR_BOTTOM_Y;
  const cliffHeight = cliffTop - PIT_FLOOR_Y;
  const cliffMidY = (cliffTop + PIT_FLOOR_Y) / 2;
  const cliffGeo = new THREE.BoxGeometry(1, cliffHeight, skirtThickness);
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
      const m = new THREE.Mesh(cliffGeo, darkMat);
      m.scale.set(e.sx, 1, 1);
      m.position.set(e.x, cliffMidY, e.z);
      m.rotation.y = e.rot;
      group.add(m);
    }
  };

  addCliffRing(ARENA_HALF);

  return { group, geometries, materials };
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
 * Inner wallpaper face spanning from the void floor up to the wall top. UVs tile the
 * wallpaper; vertex colors fade from full brightness at the top to black at the pit bottom.
 *
 * @param {number} spanW Wall length in meters.
 * @param {number} bottomY World Y of the pit floor (wall bottom).
 * @param {number} topY World Y of the wall top.
 * @param {number} [vSegments] Vertical subdivisions for a smooth darkness gradient.
 * @returns {THREE.BufferGeometry}
 */
function buildWallpaperPlaneGeometry(spanW, bottomY, topY, vSegments = 24) {
  const height = topY - bottomY;
  const halfW = spanW / 2;
  const halfH = height / 2;
  const xSegments = 1;
  const tileM = 6; // meters — wallpaper repeat (matches buildWallpaperTexture scale)

  const vertCount = (xSegments + 1) * (vSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices = [];

  let ptr = 0;
  for (let j = 0; j <= vSegments; j += 1) {
    const vNorm = j / vSegments;
    const localY = -halfH + vNorm * height;
    const bright = getVoidFadeBrightness(WALL_BOTTOM_Y + vNorm * height);
    const r = 0.025 + 0.975 * bright;
    const g = 0.02 + 0.92 * bright;
    const b = 0.015 + 0.75 * bright;

    for (let i = 0; i <= xSegments; i += 1) {
      const uNorm = i / xSegments;
      const localX = -halfW + uNorm * spanW;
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
 *   bodies: object[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
/**
 * Builds the five merged visual geometries (`wood`, `fabric`, `metal`, `dark`, `screen`)
 * for The Storerooms centerpiece office-furniture pile: 5-star swivel chairs, pedestal
 * desks with modesty panels, segmented 3-cushion couches, detailed filing cabinets with
 * readable drawer fronts & brushed-metal label pulls, and boxy 1990s CRT monitors with
 * recessed dark-glass screens. Applies world-scaled UVs and multi-field vertex wear
 * (height dirt + radial crevice AO + upward-facing dust + per-piece tonal variation).
 *
 * Exported pure for focused unit tests.
 *
 * @returns {{
 *   wood: THREE.BufferGeometry,
 *   fabric: THREE.BufferGeometry,
 *   metal: THREE.BufferGeometry,
 *   dark: THREE.BufferGeometry,
 *   screen: THREE.BufferGeometry,
 * }}
 */
export function buildStoreroomsFurniturePileGeometries() {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // ~50% larger pieces than the old 0.85-group layout (1.5 / 0.85 ≈ 1.76× that look).
  // PACK pulls origins inward so pieces nest/overlap instead of floating in a sparse lattice.
  const PIECE_SCALE = 1.5;
  const PACK = 0.68;
  const UV_METERS = 0.85;

  /** @type {Record<"wood" | "fabric" | "metal" | "dark" | "screen", THREE.BufferGeometry[]>} */
  const parts = { wood: [], fabric: [], metal: [], dark: [], screen: [] };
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
  const addBox = (bucket, parent, sx, sy, sz, px, py, pz, rx = 0, ry = 0, rz = 0, uvMeters = UV_METERS) => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
      new THREE.Vector3(sx, sy, sz),
    );
    const geo = unitBox.clone();
    if (uvMeters > 0 && geo.attributes.uv) {
      const uv = geo.attributes.uv;
      const wsx = sx * PIECE_SCALE;
      const wsy = sy * PIECE_SCALE;
      const wsz = sz * PIECE_SCALE;
      const spans = [[wsz, wsy], [wsz, wsy], [wsx, wsz], [wsx, wsz], [wsx, wsy], [wsx, wsy]];
      for (let i = 0; i < uv.count; i += 1) {
        const [spanU, spanV] = spans[Math.min(5, Math.floor(i / 4))];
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

  // ----- Sculpted office furniture archetypes (local origin at floor footprint) -----

  const desk = (m, w = 1.8, d = 1.0) => {
    nextPieceTone(0.06);
    const legH = 0.72;
    const topT = 0.075;
    // Oak desktop + recessed dark rubber bumper edge trim underneath.
    addBox(parts.wood, m, w, topT, d, 0, legH + topT * 0.5, 0);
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
    addBox(parts.fabric, m, sw, 0.095, sd, 0, seatY + 0.015, 0);
    // Steel backrest spine + tilted contoured upholstered backrest.
    addBox(parts.metal, m, 0.08, 0.38, 0.04, 0, seatY + 0.16, -sd * 0.5 - 0.01, -0.14, 0, 0);
    addBox(parts.fabric, m, sw - 0.04, 0.54, 0.095, 0, seatY + 0.38, -sd * 0.5 + 0.04, -0.12, 0, 0);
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
      addBox(parts.fabric, m, cw, 0.18, depth - 0.22, cx, 0.09 + baseH + 0.09, 0.07);
      addBox(parts.fabric, m, cw, 0.52, 0.22, cx, 0.09 + baseH + 0.35, -depth * 0.5 + 0.18, -0.14, 0, 0);
    }
    // Solid back frame + tiered rolled armrests.
    addBox(parts.fabric, m, len, 0.64, 0.16, 0, 0.09 + baseH + 0.24, -depth * 0.5 + 0.08);
    for (const sx of [-1, 1]) {
      const ax = sx * (len * 0.5 - armW * 0.5);
      addBox(parts.fabric, m, armW, 0.56, depth, ax, 0.09 + 0.28, 0);
      addBox(parts.fabric, m, armW - 0.05, 0.1, depth - 0.04, ax, 0.09 + 0.60, 0);
    }
  };

  const cabinet = (m, h = 1.5) => {
    nextPieceTone(0.05);
    const w = 0.92;
    const d = 1.1;
    // Steel carcass + overhanging top cap lip + recessed dark toe-kick plinth.
    addBox(parts.dark, m, w - 0.06, 0.08, d - 0.08, 0, 0.04, -0.02);
    addBox(parts.metal, m, w, h - 0.06, d, 0, 0.06 + (h - 0.06) * 0.5, 0);
    addBox(parts.metal, m, w + 0.035, 0.045, d + 0.035, 0, h + 0.015, 0);
    const n = Math.max(2, Math.round(h / 0.52));
    const usableH = h - 0.14;
    const dh = usableH / n;
    for (let i = 0; i < n; i += 1) {
      const cy = 0.1 + dh * 0.5 + i * dh;
      // Readable charcoal drawer front + brushed-metal label holder + steel pull bar.
      addBox(parts.dark, m, w - 0.1, dh - 0.05, 0.045, 0, cy, d * 0.5 + 0.01);
      addBox(parts.metal, m, 0.24, 0.09, 0.025, 0, cy + dh * 0.18, d * 0.5 + 0.038);
      addBox(parts.metal, m, 0.3, 0.035, 0.055, 0, cy - dh * 0.06, d * 0.5 + 0.052);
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
    // Tapered boxy rear cathode-tube bulge & top heat-vent block.
    addBox(parts.dark, m, bw * 0.72, bh * 0.74, 0.32, 0, cy, -bd * 0.5 - 0.14);
    addBox(parts.dark, m, bw * 0.46, bh * 0.48, 0.22, 0, cy, -bd * 0.5 - 0.36);
    addBox(parts.metal, m, 0.08, 0.03, 0.04, bw * 0.34, cy - bh * 0.5 + 0.06, bd * 0.5 + 0.01);
  };

  // ----- Messy stacked layout (exact original footprint & ~6.5 m peak inside hullRings) -----
  // Base ring (y≈0) — packed full around the footprint.
  couch(piece(-1.9, 0.0, 1.4, 0.5, 0.02, 0.0));
  couch(piece(1.7, 0.0, 1.9, 2.5, 0.0, 0.05), 2.4);
  desk(piece(1.8, 0.0, -1.2, -0.5), 2.0, 1.1);
  desk(piece(-1.6, 0.0, -1.8, 0.7), 1.8, 1.0);
  desk(piece(-2.6, 0.0, 0.3, 1.5), 1.7, 1.0);
  cabinet(piece(2.7, 0.0, 1.0, 0.4), 1.6);
  cabinet(piece(0.4, 0.0, 2.7, -0.3), 1.4);
  cabinet(piece(2.5, 0.0, -2.0, 0.9), 1.5);
  cabinet(piece(-2.9, 0.0, -1.4, 2.2), 1.3);
  chair(piece(-0.4, 0.0, 0.2, 0.5));
  chair(piece(1.0, 0.0, 0.0, -0.6));
  chair(piece(3.0, 0.0, -0.3, 0.4));
  desk(piece(0.1, 0.0, -2.5, -0.2), 1.5, 0.9);

  // Mid layer (~0.8–1.8m) — resting on base tops, filling the gaps.
  couch(piece(0.6, 1.15, -0.5, 2.2, 0.14, 0.08), 2.4);
  desk(piece(-1.4, 1.0, 0.7, 0.2, -0.16, 0.1), 1.9, 1.0);
  desk(piece(1.5, 1.05, 1.3, 1.1, 0.1, -0.08), 1.7, 0.95);
  cabinet(piece(1.7, 1.1, 1.6, 1.1, 0.16, 0.0), 1.5);
  cabinet(piece(-1.9, 1.0, -1.1, 0.5, 0.12, 0.0), 1.2);
  chair(piece(-2.2, 0.85, -0.6, 0.6, 0.1, 0.2));
  chair(piece(2.3, 0.9, 0.2, 1.6, 0.08, 0.15));
  chair(piece(2.0, 1.15, -1.2, 0.5, 0.12, 0.1));
  desk(piece(-0.4, 1.15, 1.9, -0.4, 0.08, 0), 1.4, 0.85);
  cabinet(piece(0.7, 1.2, 1.1, 0.2, 0.1, 0), 1.0);
  chair(piece(-1.0, 1.2, -1.9, 0.7, 0.1, 0.15));

  // Upper layer (~1.9–3.4m).
  couch(piece(-0.7, 2.5, -0.5, 1.0, 0.18, 0.1), 2.0);
  desk(piece(0.4, 2.3, 0.8, 1.4, 0.22, -0.16), 1.7, 0.95);
  cabinet(piece(-1.3, 2.4, 1.0, 0.8, 0.35, 0.1), 1.2);
  cabinet(piece(1.4, 2.5, -0.7, 2.0, 0.28, 0.0), 1.1);
  chair(piece(1.2, 2.7, -0.5, 2.0, 0.28, 0.22));
  chair(piece(-1.0, 2.9, -0.2, -0.5, -0.18, 0.28));
  chair(piece(0.9, 2.6, 1.2, 0.9, 0.2, -0.2));
  desk(piece(-0.2, 2.9, -1.0, 0.2, 0.15, 0.1), 1.3, 0.8);
  chair(piece(0.0, 2.75, 0.1, 0.4, 0.2, 0.15));

  // Top layer (~3.5–5.0m).
  desk(piece(-0.2, 3.7, 0.2, 0.6, 0.24, 0.14), 1.6, 0.9);
  chair(piece(0.4, 4.1, 0.1, 0.7, 0.36, 0.28));
  chair(piece(-0.7, 4.0, -0.5, 1.8, -0.24, 0.3));
  cabinet(piece(0.7, 3.8, -0.6, 1.3, 0.4, 0.0), 1.0);
  chair(piece(-0.5, 4.2, -0.15, 0.5, 0.2, 0.1));
  monitor(piece(0.15, 4.0, 0.7, 0.3, 0.15, 0));

  // Peak (~5.0–6.5m).
  monitor(piece(0.1, 5.0, 0.2, 0.4, 0.18, 0.0));
  chair(piece(-0.3, 5.3, 0.1, 1.2, 0.45, 0.38));
  chair(piece(0.35, 5.35, -0.15, 0.6, 0.3, 0.2));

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
      const t = Math.max(0, Math.min(1, y / 5.5));
      // 0.60 floor grime → 0.94 peak (conservative under the center ceiling light).
      const heightDirt = 0.60 + 0.34 * t;
      // Radial crevice AO: vertices buried deeper inside the mound envelope darken cleanly.
      const r = Math.hypot(x, z);
      const envR = Math.max(0.85, 3.45 - y * 0.46);
      const exposed = Math.min(1, r / envR);
      const creviceAo = 0.74 + 0.26 * smooth01(exposed);
      // Upward-facing dust settling on desk tops, cabinet roofs, and cushions.
      const ny = norm ? Math.max(0, norm.getY(i)) : 0;
      const dust = isScreen ? 0 : 0.065 * ny * ny;

      const baseR = col ? col.getX(i) : 1;
      const baseG = col ? col.getY(i) : 1;
      const baseB = col ? col.getZ(i) : 1;
      const mul = heightDirt * creviceAo;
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
    wood: mergeBucket(parts.wood),
    fabric: mergeBucket(parts.fabric),
    metal: mergeBucket(parts.metal),
    dark: mergeBucket(parts.dark),
    screen: mergeBucket(parts.screen, true),
  };
}

function buildCenterFurniturePile(scene, world) {
  const group = new THREE.Group();
  const pileVisualGroup = new THREE.Group();
  pileVisualGroup.scale.setScalar(1);
  group.add(pileVisualGroup);

  const pileGeos = buildStoreroomsFurniturePileGeometries();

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
  const woodTex = buildFurnitureTexture("wood");
  const fabricTex = buildFurnitureTexture("fabric");
  const metalTex = buildFurnitureTexture("metal");
  const plasticTex = buildFurnitureTexture("plastic");
  const screenTex = buildCrtScreenTexture();

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    bumpMap: woodTex,
    bumpScale: 0.012,
    color: 0xd8ba8c,
    roughness: 0.86,
    metalness: 0.02,
    vertexColors: true,
  });
  const fabricMat = new THREE.MeshStandardMaterial({
    map: fabricTex,
    color: 0xb6aca0,
    roughness: 0.96,
    metalness: 0.0,
    vertexColors: true,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    bumpMap: metalTex,
    bumpScale: 0.01,
    color: 0xc2c6be,
    roughness: 0.68,
    metalness: 0.44,
    vertexColors: true,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    map: plasticTex,
    color: 0xb0aba2,
    roughness: 0.86,
    metalness: 0.08,
    vertexColors: true,
  });
  const screenMat = new THREE.MeshStandardMaterial({
    map: screenTex,
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0.12,
    vertexColors: true,
  });

  const ownedGeometries = [
    pileGeos.wood, pileGeos.fabric, pileGeos.metal, pileGeos.dark, pileGeos.screen,
  ];
  const ownedMaterials = [woodMat, fabricMat, metalMat, darkMat, screenMat];
  const ownedTextures = [woodTex, fabricTex, metalTex, plasticTex, screenTex];

  pileVisualGroup.add(new THREE.Mesh(pileGeos.wood, woodMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.fabric, fabricMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.metal, metalMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.dark, darkMat));
  pileVisualGroup.add(new THREE.Mesh(pileGeos.screen, screenMat));

  const pileShadows = createStaticContactShadowCluster(
    [
      { x: 0, z: 0.1, radiusX: 2.975, radiusZ: 2.635 },
      { x: -0.68, z: -0.425, radiusX: 2.21, radiusZ: 1.955, opacity: 0.36 },
    ],
    { hazards: CONTACT_SHADOW_HAZARDS },
  );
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
 *   update: (timeMs: number) => void,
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
  const baseIntensity = 34;

  const spot = new THREE.SpotLight(
    0xfff0cf,
    baseIntensity,
    17,
    Math.PI / 6.2,
    0.68,
    2.4,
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

  function update(timeMs) {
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
 * @param {import("@dimforge/rapier3d").World} world
 * @param {THREE.Texture} wallpaperTex
 * @returns {{
 *   group: THREE.Group,
 *   wallBodies: object[],
 *   wallColliderHandles: number[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
function buildWalls(scene, world, wallpaperTex) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const baseboardParts = [];
  const voidLipParts = [];
  const pillarParts = [];
  const shelfWoodParts = [];
  const shelfBoxRedParts = [];
  const shelfBoxBlueParts = [];
  const shelfBoxBeigeParts = [];

  const group = new THREE.Group();
  const ownedGeometries = [];
  const ownedTextures = [];
  const wallBodies = [];
  const wallColliderHandles = [];

  // Drywall faces use the wallpaper texture directly (not merged, so UVs tile cleanly).
  // Dead-adjacent walls (−X / +Z) get a slightly murkier tint — local decay.
  const drywallMat = new THREE.MeshStandardMaterial({
    map: wallpaperTex, color: 0xe8e2c8, roughness: 0.96, metalness: 0.0,
    vertexColors: true, side: THREE.DoubleSide,
  });
  const drywallMatDead = drywallMat.clone();
  drywallMatDead.color.setHex(0xb8b090);
  const wallCenterY = (WALL_HEIGHT + WALL_BOTTOM_Y) / 2;
  const wallFullHeight = WALL_HEIGHT - WALL_BOTTOM_Y;
  const drywallGeo = buildWallpaperPlaneGeometry(WALL_SPAN, WALL_BOTTOM_Y, WALL_HEIGHT);
  ownedGeometries.push(drywallGeo);

  const concreteTex = buildConcreteTexture();
  concreteTex.repeat.set(1, 4);
  ownedTextures.push(concreteTex);
  const cartonTex = buildPropSurfaceTexture("carton");
  cartonTex.repeat.set(1, 1);
  ownedTextures.push(cartonTex);
  const shelfWoodTex = buildShelfPaintedWoodTexture();
  ownedTextures.push(shelfWoodTex);

  const pillarBaseRgb = /** @type {[number, number, number]} */ ([0.56, 0.54, 0.48]);
  // Pale painted-board vertex-color base — old steel fade [0.42,0.4,0.35] muddies cream paint.
  const shelfWoodBaseRgb = /** @type {[number, number, number]} */ ([0.82, 0.78, 0.68]);

  // All four walls get shelf language; sides 0/2 are full bays, 1/3 are sparse/broken.
  const FULL_SHELF_SIDES = new Set([0, 2]);
  const SPARSE_SHELF_SIDES = new Set([1, 3]);
  // +Z (0) and −X (3) face the dead fluorescent quadrant.
  const DEAD_SIDES = new Set([0, 3]);
  const SHELF_LEVELS_FULL = 5;
  const SHELF_LEVELS_SPARSE = 3;
  const SHELF_DEPTH = 2.0;
  // * One paint-wood tile per metre of real surface, so grain scale matches on a 0.16 m
  // * upright and on a 114 m board.
  const SHELF_UV_METERS = 1.0;
  const boardThickness = 0.12;
  const boxH = 0.9;
  const levelGapFull = (WALL_HEIGHT * 0.62 - 1.0) / SHELF_LEVELS_FULL;
  const levelGapSparse = (WALL_HEIGHT * 0.45 - 1.0) / SHELF_LEVELS_SPARSE;
  const SHELF_BOX_SPACING = 1.7;

  for (let side = 0; side < 4; side += 1) {
    const { toWorld, alongIsX } = wallFrame(side);
    const wDim = (along, depth) => (alongIsX ? [along, depth] : [depth, along]);

    // Drywall face (textured plane on the inner side, facing the room).
    {
      const mat = DEAD_SIDES.has(side) ? drywallMatDead : drywallMat;
      const wall = new THREE.Mesh(drywallGeo, mat);
      const [px, , pz] = toWorld(0, wallCenterY, -0.04);
      wall.position.set(px, wallCenterY, pz);
      // Plane normal must face the room center (inward).
      if (side === 0) wall.rotation.y = Math.PI;
      else if (side === 1) wall.rotation.y = 0;
      else if (side === 2) wall.rotation.y = -Math.PI / 2;
      else wall.rotation.y = Math.PI / 2;
      group.add(wall);
    }

    // Dark baseboard strip along the floor (inside the wall plane).
    {
      const [sx, sz] = wDim(WALL_SPAN, 0.4);
      const [px, py, pz] = toWorld(0, 0.4, -(0.4 / 2 + WALL_DECOR_INSET));
      pushBox(baseboardParts, sx, 0.8, sz, px, py, pz, unitBox);
    }
    // Thicker void-lip band under the baseboard — reinforces the walls dropping into black.
    {
      const [sx, sz] = wDim(WALL_SPAN, 0.55);
      const lipH = 1.6;
      const [px, , pz] = toWorld(0, -lipH / 2, -(0.55 / 2 + WALL_DECOR_INSET));
      pushBox(voidLipParts, sx, lipH, sz, px, -lipH / 2, pz, unitBox);
    }

    // Concrete support pillars — full wall height, fading into the void at the pit floor.
    for (let a = -WALL_SPAN / 2 + 8; a <= WALL_SPAN / 2 - 8; a += 16) {
      const [sx, sz] = wDim(1.3, 1.3);
      const [px, py, pz] = toWorld(a, wallCenterY, -(1.3 / 2 + WALL_DECOR_INSET));
      pushFadeBox(pillarParts, sx, wallFullHeight, sz, px, py, pz, unitBox, pillarBaseRgb);
    }

    // Aged store-shelf bays — full density on two walls, sparse/broken on the other two.
    const fullBay = FULL_SHELF_SIDES.has(side);
    const sparseBay = SPARSE_SHELF_SIDES.has(side);
    if (fullBay || sparseBay) {
      const shelfLevels = fullBay ? SHELF_LEVELS_FULL : SHELF_LEVELS_SPARSE;
      const levelGap = fullBay ? levelGapFull : levelGapSparse;
      const shelfDepth = fullBay ? SHELF_DEPTH : SHELF_DEPTH * 0.75;
      const shelfCenterOut = -(shelfDepth / 2 + WALL_DECOR_INSET);
      const uprightStep = fullBay ? SHELF_BOX_SPACING * 3 : SHELF_BOX_SPACING * 4.5;
      const skipThreshold = fullBay ? 3 : 6; // sparse: more empty slots

      // Vertical uprights — full height, void fade at bottom.
      for (let a = -WALL_SPAN / 2 + 6; a <= WALL_SPAN / 2 - 6; a += uprightStep) {
        const [sx, sz] = wDim(0.16, shelfDepth);
        const [px, py, pz] = toWorld(a, wallCenterY, shelfCenterOut);
        pushFadeBox(shelfWoodParts, sx, wallFullHeight, sz, px, py, pz, unitBox, shelfWoodBaseRgb, SHELF_UV_METERS);
      }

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
          const along = -boardLen / 2 + b * (bayLen + boardSeamGap) + bayLen / 2;
          const [bsx, bsz] = wDim(bayLen, shelfDepth);
          const [bpx, bpy, bpz] = toWorld(along, boardY, shelfCenterOut);
          pushFadeBox(shelfWoodParts, bsx, boardThickness, bsz, bpx, bpy, bpz, unitBox, shelfWoodBaseRgb, SHELF_UV_METERS);
        }

        const boxY = boardY + boardThickness / 2 + boxH / 2;
        for (let a = -WALL_SPAN / 2 + 7; a <= WALL_SPAN / 2 - 7; a += SHELF_BOX_SPACING) {
          // Leave gaps so shelves read as half-empty / abandoned.
          // * TRUE modulo, not `%`. `a` starts negative (-WALL_SPAN/2 + 7), so for the
          // * whole first half of every wall the expression went negative — and JS `%`
          // * keeps the dividend's sign, so `negative < skipThreshold` was ALWAYS true.
          // * Those slots were unstockable at any threshold: ~40% of every wall came out
          // * empty in a pinwheel (the sign flips with both `a` and `side`), which reads
          // * as a bug, not as abandonment. skipThreshold is only meaningful over 0..9.
          const slotHash = (((lvl * 7 + Math.round(a) * 13 + side * 41) % 10) + 10) % 10;
          if (slotHash < skipThreshold) continue;
          const [sx, sz] = wDim(1.1, fullBay ? 0.95 : 0.7);
          const [px, py, pz] = toWorld(a, boxY, shelfCenterOut + 0.15);
          // * Same trap as slotHash above, on the colour hash: `%` kept the dividend's sign,
          // * so wherever `lvl + Math.round(a)` went negative the result was 0/-1/-2 and only
          // * 0 matched red — every negative remainder fell through to beige, so blue cartons
          // * were absent from all but a narrow band of every wall (SHELF-PICK-1).
          const pick = (((lvl + Math.round(a)) % 3) + 3) % 3;
          const list = pick === 0
            ? shelfBoxRedParts
            : pick === 1 ? shelfBoxBlueParts : shelfBoxBeigeParts;
          pushBox(list, sx, boxH, sz, px, py, pz, unitBox);
        }
      }

      // Sparse walls: one slumped endcap as a human anomaly (must use pushFadeBox so
      // shelfWoodParts keep matching vertex-color attributes for merge).
      if (sparseBay) {
        const tipA = side === 1 ? -18 : 14;
        const [tsx, tsz] = wDim(0.95, shelfDepth * 0.9);
        const [tpx, , tpz] = toWorld(tipA, 1.1, shelfCenterOut + 0.4);
        pushFadeBox(shelfWoodParts, tsx, 0.14, tsz, tpx, 1.1, tpz, unitBox, shelfWoodBaseRgb, SHELF_UV_METERS);
        pushBox(shelfBoxBeigeParts, 0.9, 0.7, 0.7, tpx, 0.55, tpz + (alongIsX ? 0.3 : 0), unitBox);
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

  const baseboardMat = new THREE.MeshStandardMaterial({
    color: 0x2c2820, roughness: 0.85, metalness: 0.05,
  });
  const voidLipMat = new THREE.MeshStandardMaterial({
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
    bumpScale: 0.006,
    color: 0xffffff, roughness: 0.92, metalness: 0.02, vertexColors: true,
  });
  const shelfRedMat = new THREE.MeshStandardMaterial({
    map: cartonTex, color: 0xb56a5c, roughness: 0.88, metalness: 0.05,
  });
  const shelfBlueMat = new THREE.MeshStandardMaterial({
    map: cartonTex, color: 0x6a7a90, roughness: 0.88, metalness: 0.05,
  });
  const shelfBeigeMat = new THREE.MeshStandardMaterial({
    map: cartonTex, color: 0xc4b998, roughness: 0.9, metalness: 0.03,
  });

  const ownedMaterials = [
    drywallMat, drywallMatDead, baseboardMat, voidLipMat, pillarMat,
    shelfWoodMat, shelfRedMat, shelfBlueMat, shelfBeigeMat,
  ];

  const mergeAdd = (parts, mat) => {
    if (parts.length === 0) return;
    const merged = BufferGeometryUtils.mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    group.add(new THREE.Mesh(merged, mat));
    ownedGeometries.push(merged);
  };

  mergeAdd(baseboardParts, baseboardMat);
  mergeAdd(voidLipParts, voidLipMat);
  mergeAdd(pillarParts, pillarMat);
  mergeAdd(shelfWoodParts, shelfWoodMat);
  mergeAdd(shelfBoxRedParts, shelfRedMat);
  mergeAdd(shelfBoxBlueParts, shelfBlueMat);
  mergeAdd(shelfBoxBeigeParts, shelfBeigeMat);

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
 * Fills the fog-readable band of the surrounding pit (just past the floor edge) with a
 * sparse set of abandoned-storage silhouettes: one shelf-gondola row per side receding
 * into the fog, two shrink-wrapped pallet clumps, and exactly one dead checkout lane —
 * the 90/10 rule: machine-repeated dressing with a single human anomaly. Every
 * silhouette is backed by a cuboid collider (launched carts hit them instead of
 * ghosting through), vertex-color faded to black below the lip via pushFadeBox, and
 * merged into ONE draw call.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @returns {{
 *   group: THREE.Group,
 *   bodies: object[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 * }}
 */
function buildPitRingDressing(scene, world) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const group = new THREE.Group();
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];

  const OUT = PIT_DRESSING_OUT; // meters — band center; see the STORE-PIT-WEDGE-1 note above
  const BOTTOM = -16; // meters — silhouettes fade to near-black by here, melting into the pit
  // True silhouettes — dark enough that they read as shapes in the fog, not lit walls.
  const gondolaRgb = /** @type {[number, number, number]} */ ([0.17, 0.165, 0.15]);
  const palletRgb = /** @type {[number, number, number]} */ ([0.20, 0.22, 0.26]);
  const checkoutRgb = /** @type {[number, number, number]} */ ([0.15, 0.145, 0.135]);
  const registerRgb = /** @type {[number, number, number]} */ ([0.40, 0.36, 0.29]);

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
    const o = OUT - WALL_HALF; // negative — toward the room center
    const dim = (along, radial) => (alongIsX ? [along, radial] : [radial, along]);

    // One shelf-gondola row per side, long axis radial (receding into the fog).
    {
      const [sx, sz] = dim(1.15, PIT_DRESSING_GONDOLA_LEN);
      const topY = 2.0;
      const [px, , pz] = toWorld(-4, 0, o);
      pushFadeBox(parts, sx, topY - BOTTOM, sz, px, (topY + BOTTOM) / 2, pz, unitBox, gondolaRgb);
      addCollider(sx / 2, topY, sz / 2, px, pz);
    }

    // Pallet clumps on two sides only; the checkout lane owns side 1.
    if (side === 0 || side === 2) {
      const [px, , pz] = toWorld(30, 0, o);
      const [s1x, s1z] = dim(1.25, 1.25);
      pushFadeBox(parts, s1x, 1.3 - BOTTOM, s1z, px, (1.3 + BOTTOM) / 2, pz, unitBox, palletRgb);
      const [s2x, s2z] = dim(1.1, 1.1);
      pushFadeBox(parts, s2x, 1.1, s2z, px, 1.3 + 0.55, pz, unitBox, palletRgb);
      addCollider(s1x / 2, 2.4, s1z / 2, px, pz);
    }
  }

  // The one dead checkout lane (side 1, -Z): conveyor, register, slumped stanchion.
  {
    const { toWorld } = wallFrame(1);
    const o = OUT - WALL_HALF;
    const [cx, , cz] = toWorld(30, 0, o);
    // Conveyor bed.
    pushFadeBox(parts, 3.2, 0.95 - BOTTOM, 0.8, cx, (0.95 + BOTTOM) / 2, cz, unitBox, checkoutRgb);
    // Register on one end of the belt.
    pushFadeBox(parts, 0.6, 0.55, 0.6, cx - 1.2, 0.95 + 0.28, cz, unitBox, registerRgb);
    addCollider(1.6, 1.5, 0.4, cx, cz);
    // Slumped queue stanchion leaning against the conveyor.
    const stanchion = unitBox.clone();
    stanchion.scale(0.08, 1.1, 0.08);
    stanchion.rotateZ(0.55);
    stanchion.translate(cx + 1.9, 0.45, cz + 0.3);
    const stanchionColors = new Float32Array(stanchion.attributes.position.count * 3);
    stanchionColors.fill(0.18);
    stanchion.setAttribute("color", new THREE.BufferAttribute(stanchionColors, 3));
    parts.push(stanchion);
  }

  unitBox.dispose();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.92, metalness: 0.05, vertexColors: true,
  });
  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  group.add(new THREE.Mesh(merged, mat));

  scene.add(group);
  return { group, bodies: [body], ownedGeometries: [merged], ownedMaterials: [mat] };
}

// ===== Quiet uncanny details (EXIT to nowhere, stopped clock, painted arrows) =====

/**
 * Quiet wrongnesses: a failing EXIT on a freestanding post (readable in match) plus a
 * few faded carpet arrows at the edge band. Keeps the hole-side set clean.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @returns {{
 *   group: THREE.Group,
 *   bodies: object[],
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
  // * carpet with a collider and wedged carts (playtest 2026-07-15), was demoted to
  // * background dressing past the floor edge, and never earned its keep.

  // Faded painted arrows on the carpet edge band (away from the EXIT hole).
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
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = yaw;
    arrow.position.set(ax, 0.02, az);
    group.add(arrow);
  }

  scene.add(group);
  return { group, bodies, ownedGeometries, ownedMaterials, ownedTextures };
}

// ===== Floor storytelling decals (play surface only) =====

/**
 * World-space carpet decals: wet patches under ceiling gaps, caster tracks toward voids,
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

  // --- Wet blotch texture (soft dark stain) ---
  const wetCanvas = document.createElement("canvas");
  wetCanvas.width = wetCanvas.height = 128;
  {
    const ctx = wetCanvas.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, "rgba(28, 32, 40, 0.55)");
    g.addColorStop(0.45, "rgba(35, 40, 48, 0.28)");
    g.addColorStop(1, "rgba(35, 40, 48, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const wetTex = new THREE.CanvasTexture(wetCanvas);
  ownedTextures.push(wetTex);
  const wetMat = new THREE.MeshBasicMaterial({
    map: wetTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  ownedMaterials.push(wetMat);
  const wetGeo = new THREE.PlaneGeometry(3.2, 3.2);
  ownedGeometries.push(wetGeo);

  for (const [gx, gz] of CEILING_GAP_SPOTS) {
    // Only stains on the play floor (inside arena half).
    if (Math.abs(gx) > ARENA_HALF - 2 || Math.abs(gz) > ARENA_HALF - 2) continue;
    if (getFloorSurfaceY(gx, gz) === null) continue;
    const m = new THREE.Mesh(wetGeo, wetMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(gx, 0.018, gz);
    m.scale.set(0.85 + (Math.abs(gx) % 3) * 0.08, 1, 0.9 + (Math.abs(gz) % 2) * 0.1);
    group.add(m);
  }

  // --- Caster wheel tracks (thin dark strips between center and holes) ---
  const trackMat = new THREE.MeshBasicMaterial({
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
      m.scale.set(0.14, 1, len);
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
  // * hole half-extent + chamfer lip onto flat carpet, on the two faces toward center.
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
 * Shallow fake doorways on the walls: two dark openings — one with a
 * single dim hallway light strip receding inside — and one that has been wallpapered
 * over with only the frame left. Implies the maze continues and this room is one cell
 * of many. Pure visuals on the far side of the pit; nothing collides.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.Texture} wallpaperTex Shared wallpaper map for the sealed door fill.
 * @returns {{ group: THREE.Group, ownedGeometries: THREE.BufferGeometry[], ownedMaterials: THREE.Material[] }}
 */
function buildDoorways(scene, wallpaperTex) {
  const group = new THREE.Group();

  // Human-scale openings (~2× previous) — commercial door proportions at distance.
  const openW = 2.3;
  const openH = 4.4;
  const jambT = 0.18;
  const headerH = 0.2;
  const frameDepth = 0.12;
  const jambHalf = openW / 2 + jambT * 0.35;

  const openingGeo = new THREE.PlaneGeometry(openW, openH);
  const stripGeo = new THREE.PlaneGeometry(0.12, openH * 0.88);
  const jambGeo = new THREE.BoxGeometry(jambT, openH + headerH * 0.5, frameDepth);
  const headerGeo = new THREE.BoxGeometry(openW + jambT * 2.2, headerH, frameDepth);

  const openingMat = new THREE.MeshBasicMaterial({ color: 0x050506 });
  // Sealed fill uses the real wallpaper so it doesn't read as a different material.
  const sealedMat = new THREE.MeshStandardMaterial({
    map: wallpaperTex,
    color: 0xd4c48a,
    roughness: 0.96,
    metalness: 0.0,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 0.85 });
  // Warm fluorescent strip — MeshBasic so it punches through fog as a "hallway continues".
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffe9b0 });

  const ownedGeometries = [openingGeo, stripGeo, jambGeo, headerGeo];
  const ownedMaterials = [openingMat, sealedMat, frameMat, stripMat];

  // [side, along, variant] — sides 1 (-Z) and 3 (-X) are the plain drywall walls.
  /** @type {Array<[number, number, "lit" | "sealed" | "dark"]>} */
  const doors = [
    [3, 6, "lit"], // dark opening with a dim hallway strip inside
    [1, -18, "sealed"], // wallpapered over, frame left behind
    [1, 26, "dark"], // plain dark opening
  ];

  const midY = openH / 2;
  for (const [side, along, variant] of doors) {
    const { toWorld } = wallFrame(side);
    const faceYaw = side === 1 ? 0 : Math.PI / 2; // plane normal toward the room
    const doorGroup = new THREE.Group();

    // * Offsets sit proud of the protruding baseboard strip so the doorway
    // * cuts through it visually instead of being half-buried behind it.
    const opening = new THREE.Mesh(openingGeo, variant === "sealed" ? sealedMat : openingMat);
    const [ox, , oz] = toWorld(along, 0, -0.34);
    opening.position.set(ox, midY, oz);
    opening.rotation.y = faceYaw;
    doorGroup.add(opening);

    if (variant === "lit") {
      const strip = new THREE.Mesh(stripGeo, stripMat);
      const [sx, , sz] = toWorld(along + openW * 0.32, 0, -0.36);
      strip.position.set(sx, midY, sz);
      strip.rotation.y = faceYaw;
      doorGroup.add(strip);
    }

    for (const jambOff of [-jambHalf, jambHalf]) {
      const jamb = new THREE.Mesh(jambGeo, frameMat);
      const [jx, , jz] = toWorld(along + jambOff, 0, -0.38);
      jamb.position.set(jx, midY + headerH * 0.15, jz);
      jamb.rotation.y = faceYaw;
      doorGroup.add(jamb);
    }
    const header = new THREE.Mesh(headerGeo, frameMat);
    const [hx, , hz] = toWorld(along, 0, -0.38);
    header.position.set(hx, openH + headerH * 0.35, hz);
    header.rotation.y = faceYaw;
    doorGroup.add(header);

    group.add(doorGroup);
  }

  scene.add(group);
  return { group, ownedGeometries, ownedMaterials };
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
    for (const [gx, gz] of CEILING_GAP_SPOTS) {
      const d = Math.hypot(x - gx, z - gz);
      leak = Math.max(leak, (1 - smooth01(d / 3.8)) * 0.85);
    }
    for (const [sx, sz] of CEILING_SAG_SPOTS) {
      const d = Math.hypot(x - sx, z - sz);
      leak = Math.max(leak, 1 - smooth01(d / 3.4));
    }

    const lum = (0.94 + 0.18 * bounce) * (1 - 0.16 * deadMurk) * (1 - 0.15 * wallAo) * (1 - 0.24 * leak);
    colors[i * 3] = Math.min(1.18, lum * (1 + 0.04 * leak - 0.05 * sickTint));
    colors[i * 3 + 1] = Math.min(1.18, lum * (1 - 0.02 * leak + 0.05 * sickTint));
    colors[i * 3 + 2] = Math.min(1.18, lum * (1 - 0.14 * leak - 0.04 * sickTint));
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
 * @param {import("@dimforge/rapier3d").World} world
 * @param {THREE.Texture} ceilingTex
 * @param {THREE.Texture} diffuserTex
 * @returns {{
 *   group: THREE.Group,
 *   body: object,
 *   airHazeMesh: THREE.Mesh,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   update: (timeMs: number) => void,
 *   spots: Array<{ gx: number, gz: number, light: THREE.SpotLight }>,
 * }}
 */
function buildCeiling(scene, world, ceilingTex, diffuserTex) {
  const group = new THREE.Group();
  const ownedGeometries = [];
  const ownedMaterials = [];

  // Subdivided ceiling plane with vertex-baked light pools, dead-quadrant murk, leak
  // staining, and crisp shader cutouts at the 7 CEILING_GAP_SPOTS openings.
  const ceilSpan = WALL_HALF * 2;
  const ceilGeo = buildStoreroomsCeilingGeometry();
  ceilingTex.repeat.set(ceilSpan / 2, ceilSpan / 2); // ~2m acoustic tiles
  const ceilMat = new THREE.MeshStandardMaterial({
    map: ceilingTex,
    color: 0xd8d2be, // SRGBColorSpace albedo-parity with prior untagged canvas
    roughness: 0.95,
    metalness: 0.0,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  patchStoreroomsCeilingGapCutout(ceilMat);
  ownedGeometries.push(ceilGeo);
  ownedMaterials.push(ceilMat);
  const ceiling = new THREE.Mesh(ceilGeo, ceilMat);
  ceiling.position.y = CEILING_Y;
  group.add(ceiling);

  // Recessed commercial troffer frame & prismatic diffuser materials.
  const frameMat = new THREE.MeshStandardMaterial({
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
  // * Soft cones aimed lower so faint elliptical pools land on carpet without hotspots.
  const spotIntensity = 11;
  const spotDistance = 34;
  const spotAngle = Math.PI / 4.8;
  const spotPenumbra = 0.82;
  const spotDecay = 2.25;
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
  const gapMat = new THREE.MeshBasicMaterial({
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
  const fanMat = new THREE.MeshStandardMaterial({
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
  const airHazeMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
    uniforms: {
      uFogDensity: { value: 0.029 },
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
  function update(timeMs) {
    const t = timeMs * 0.001;
    fanMesh.rotation.y = t * FAN_RAD_PER_SEC;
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
 * @param {object} config Full game CONFIG.
 * @param {number[]} boothColliderHandles Out param — platform collider handles.
 * @returns {{
 *   group: THREE.Group,
 *   bodies: object[],
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[],
 * }}
 */
/**
 * STORE-DECK-1 / STORE-GFX-BOOTH-1 — worn mezzanine steel plate for spawn booth slabs.
 * Same canvas-as-map+bump idiom as the carpet floor. The stripe is its own mesh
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
 * Seeded 2-band staging atlas (256×256) so cardboard crates and slatted wooden pallets
 * share a single material & draw call:
 * - Top half (`v ∈ [0.52, 0.98]`): corrugated cardboard with packing tape & shipping label.
 * - Bottom half (`v ∈ [0.02, 0.48]`): weathered warehouse pine pallet slats & nail heads.
 *
 * @returns {THREE.CanvasTexture}
 */
export function buildBoothStagingAtlasTexture() {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xca27a71a);

  // --- Top half (canvas y ∈ [0..127], UV v ∈ [0.5..1.0]): corrugated shipping crate ---
  ctx.fillStyle = "#c8a670";
  ctx.fillRect(0, 0, size, half);
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = `rgba(78,54,24,${0.04 + rng() * 0.06})`;
    ctx.fillRect(x, 0, 1, half);
  }
  // Box flap seam + reinforced tan packing tape cross.
  ctx.fillStyle = "rgba(218,200,152,0.58)";
  ctx.fillRect(0, half * 0.46, size, 12);
  ctx.fillRect(size * 0.47, 0, 14, half);
  // Subtle shipping label + barcode lines (upper-left corner).
  ctx.fillStyle = "rgba(226,218,196,0.72)";
  ctx.fillRect(22, 18, 62, 34);
  ctx.fillStyle = "rgba(38,34,26,0.45)";
  for (let i = 0; i < 12; i += 1) {
    ctx.fillRect(26 + i * 4.5, 34, i % 3 === 0 ? 2.5 : 1.2, 12);
  }
  // Handling scuffs + crease border.
  for (let i = 0; i < 55; i += 1) {
    ctx.fillStyle = `rgba(48,36,20,${0.05 + rng() * 0.09})`;
    ctx.fillRect(rng() * size, rng() * half, 4 + rng() * 14, 2 + rng() * 4);
  }
  ctx.strokeStyle = "rgba(44,32,16,0.28)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, half - 4);

  // --- Bottom half (canvas y ∈ [128..255], UV v ∈ [0.0..0.5]): weathered pine pallet ---
  ctx.fillStyle = "#9c8258";
  ctx.fillRect(0, half, size, half);
  for (let i = 0; i < 54; i += 1) {
    const y = half + rng() * half;
    ctx.strokeStyle = rng() < 0.6
      ? `rgba(54,40,20,${0.08 + rng() * 0.12})`
      : `rgba(210,190,145,${0.04 + rng() * 0.06})`;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rng() - 0.5) * 4);
    ctx.stroke();
  }
  // Plank grooves & nail-head dots.
  ctx.fillStyle = "rgba(34,26,14,0.42)";
  for (let y = half + 32; y < size; y += 32) {
    ctx.fillRect(0, y, size, 2);
  }
  for (const nx of [20, size * 0.5, size - 20]) {
    for (let ny = half + 16; ny < size; ny += 32) {
      ctx.beginPath();
      ctx.arc(nx, ny, 2.2, 0, Math.PI * 2);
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
 * Helper: remaps a geometry's V coordinates into `[vMin, vMax]` (for 2-band staging atlas).
 * @param {THREE.BufferGeometry} geo
 * @param {number} vMin
 * @param {number} vMax
 */
function remapGeometryUvV(geo, vMin, vMax) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const span = vMax - vMin;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setY(i, vMin + uv.getY(i) * span);
  }
  uv.needsUpdate = true;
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
    // Runs from (colZ, 0.95) up to (-1.85, deckBotY - 0.08): stays >= 2.35 m above carpet.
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

function buildBackroomsBooths(scene, world, config, boothColliderHandles) {
  const B = config.booth;
  // * Night Shift pattern: decks follow the live spawn ring so a
  // * spawnRingRadiusByLevel override cannot strand carts off the slab
  // * (SPAWN-BACKROOMS-2). loadLevel applies the override before init.
  const boothCenterDist = config.cart.spawnRingRadius;
  const angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

  const group = new THREE.Group();
  const bodies = [];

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
    map: stagingTex, color: 0xffffff, roughness: 0.92, metalness: 0.0,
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
  const cardboardGeo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
  remapGeometryUvV(cardboardGeo, 0.53, 0.96); // corrugated crate band of staging atlas
  const palletGeo = buildStoreroomsBoothPalletGeometry();
  const structureGeo = buildStoreroomsBoothStructureGeometry(B);
  const dividerGeo = new THREE.BoxGeometry(0.08, 1, B.platformDepth * 0.55);
  // * Arena-facing lip stripe (local −Z). The stencilled A–D bay letter that used to
  // * sit on the deck top was cut 08-03 on Wyatt's playtest call (STORE-DECK-1).
  const stripeGeo = new THREE.BoxGeometry(B.platformWidth * 0.92, 0.03, 0.22);

  const ownedMaterials = [slabMat, stripeMat, railMat, boxMat, dividerMat];
  const ownedTextures = [stagingTex, deckTex, stripeTex, dividerTex];

  const pw = B.platformWidth / 2;
  const pd = B.platformDepth / 2;

  // * Booths never move — bake parts into merged static meshes (still 5 draw calls total).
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

    // Slatted wooden shipping pallet under primary right-rear crate cluster.
    pushPart("box", palletGeo, pw - 1.0, deckTopY, pd - 1.0, 0, v.crateYaw * 0.45, 0);

    // Worn cardboard crates — count/placement varies, clear of center cart spawn.
    const crateLayouts = [
      [pw - 1.0, pd - 1.0, v.crateYaw, 1, palletH],
      [pw - 2.15, pd - 0.85, v.crateYaw + 0.7, 0.92, 0],
      [-pw + 1.1, pd - 1.15, -v.crateYaw, 0.85, palletH],
    ];
    if (v.crates >= 3) {
      pushPart("box", palletGeo, -pw + 1.1, deckTopY, pd - 1.15, 0, -v.crateYaw * 0.4, 0);
    }
    for (let c = 0; c < v.crates; c += 1) {
      const [bx, bz, byaw, scale, baseLift] = crateLayouts[c];
      pushPart(
        "box",
        cardboardGeo,
        bx,
        deckTopY + baseLift + 0.55 * scale,
        bz,
        0,
        byaw,
        0,
        scale,
        scale,
        scale,
      );
    }
    if (v.topParcel) {
      // Smaller top parcel stacked askew on the primary pallet crate.
      pushPart(
        "box",
        cardboardGeo,
        pw - 0.96,
        deckTopY + palletH + 1.1 + 0.34,
        pd - 0.98,
        0,
        v.crateYaw - 0.42,
        0,
        0.62,
        0.62,
        0.62,
      );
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
  cardboardGeo.dispose();
  palletGeo.dispose();
  structureGeo.dispose();
  dividerGeo.dispose();
  stripeGeo.dispose();

  const boothShadows = createStaticContactShadowCluster(shadowPlacements, {
    hazards: CONTACT_SHADOW_HAZARDS,
  });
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

// ===== Level entry point =====

/**
 * Builds the reworked Backrooms Supermarket arena: worn-carpet square floor with four
 * square corner voids, a surrounding black pit, yellowed drywall + pillar + aged-shelf
 * walls set well back, a dropped fluorescent ceiling, and liminal office spawn booths.
 * Returns the standard level contract.
 *
 * @param {THREE.Scene} scene Root Three.js scene.
 * @param {import("@dimforge/rapier3d").World} world Active Rapier physics world.
 * @param {object} config Full game CONFIG.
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
 *   aiHazards: object,
 *   update: (timeMs: number) => void,
 *   applyQualityTier: (knobs: import("../utils/qualityTiers.js").QualityKnobs) => void,
 *   dispose: () => void,
 * }}
 * @param {{ menuPreview?: boolean, reflectorTextureSize?: number }} [options]
 */
/**
 * Danger telegraph for the void suction bands — a pulsing neon annulus on the floor around
 * each void, marking the zone where carts get dragged in (simulation.js applySquareHoleSuction).
 * Unlit + additive so it reads on Low tier and glows against the dark carpet; one shared
 * geometry + material across the four voids. Play + preview (cheap: 4 meshes, no collider).
 *
 * @returns {{ group: THREE.Group, ownedGeometries: THREE.BufferGeometry[], ownedMaterials: THREE.Material[], update: (timeMs: number) => void }}
 */
function buildSuctionHazardRings() {
  const group = new THREE.Group();
  const outer = HOLE_HALF + HOLE_SUCTION_BAND;
  const inner = HOLE_HALF + 0.05; // hug the lip, a hair out so it never pokes into the open void

  // * Tessellated square annulus that FOLLOWS THE FLOOR. The old ShapeGeometry was 8 vertices
  // * on one flat plane at a constant y, while the carpet ramps down across HOLE_CHAMFER_W to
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
  const mat = new THREE.ShaderMaterial({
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
        // * world is sodium fluorescents / sickly green / olive carpet — no rave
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
    ring.renderOrder = 2; // over the baked carpet decals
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

export function initBackroomsSupermarket(scene, world, config, options = {}) {
  const menuPreview = options.menuPreview === true;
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
  const carpetTex = buildCarpetTexture();
  carpetTex.repeat.set(1, 1); // UVs already scaled in geometry by CARPET_TILE_M
  // * Matte worn carpet — roughness 0.98, no sheen, minimal IBL (envMapIntensityScale 0.08)
  const carpetEnvScale = 0.08;
  const floorMat = createPhysicalMaterial({
    map: carpetTex,
    // * Same canvas reused as a bump map — fiber dashes/seams catch the ceiling
    // * spotlights so the pile reads as texture, not paint. Near-free.
    bumpMap: carpetTex,
    bumpScale: 0.015,
    color: 0xffffff,
    roughness: 0.98,
    metalness: 0.0,
    sheen: 0.0,
    envMapIntensity: getMaterialEnvMapIntensity() * carpetEnvScale,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  floorMat.userData.envMapIntensityScale = carpetEnvScale;
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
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

  // ===== Square voids (black shafts w/ dim repeating sub-rooms at the bottom) =====
  const voidShaftMat = new THREE.MeshBasicMaterial({ color: 0x040406, side: THREE.BackSide });
  // Dim copy of the carpet — ~18% brightness so the room below reads, but stays a hint.
  // Cloned texture: the sub-floor planes use 0–1 UVs, so tiling lives on the texture.
  const subCarpetTex = carpetTex.clone();
  subCarpetTex.repeat.set(3.6, 3.6);
  subCarpetTex.needsUpdate = true;
  const subRoomMats = {
    floor: new THREE.MeshBasicMaterial({ map: subCarpetTex, color: 0x2e2a20 }),
    glow: new THREE.MeshBasicMaterial({ color: 0x5c5544, side: THREE.DoubleSide }),
    // * Hot lonely tube (escalator hole) — brighter than the shared dim glow.
    glowHot: new THREE.MeshBasicMaterial({ color: 0xd4c8a0, side: THREE.DoubleSide }),
    silhouette: new THREE.MeshBasicMaterial({ color: 0x0b0a09 }),
    // Slightly lighter than deep silhouettes so looking-down hints read before a KO fall.
    nearSilhouette: new THREE.MeshBasicMaterial({ color: 0x12110f }),
  };
  const voidGroup = new THREE.Group();
  const voidGeometries = [];
  for (let hi = 0; hi < HOLE_CENTERS.length; hi += 1) {
    const h = HOLE_CENTERS[hi];
    const v = buildSquareVoid(h.x, h.z, voidShaftMat, subRoomMats, hi);
    voidGroup.add(v.group);
    voidGeometries.push(...v.geometries);
  }
  scene.add(voidGroup);

  // ===== Suction danger rings (telegraph for the void pull-in bands) =====
  const suctionRings = buildSuctionHazardRings();
  scene.add(suctionRings.group);

  // ===== Surrounding void pit (fills floor → wall gap with darkness) =====
  const pit = buildPit();
  scene.add(pit.group);

  // ===== Walls (drywall + baseboards + pillars + aged shelves) =====
  const wallpaperTex = buildWallpaperTexture();
  wallpaperTex.repeat.set(1, 1);
  const walls = buildWalls(scene, world, wallpaperTex);

  // ===== Dropped ceiling + fluorescent panels =====
  const ceilingTex = buildCeilingTexture();
  const diffuserTex = buildFluorescentDiffuserTexture();
  const ceiling = buildCeiling(scene, world, ceilingTex, diffuserTex);

  // ===== Atmosphere dressing (pit silhouettes, uncanny props, doorways) =====
  // * Menu preview skips these — they allocate merged geos + fixed colliders and dominate
  // * menu level-flip hitch. Play entry force-rebuilds full quality (previewNeedsFullRebuild).
  /** @returns {{ group: THREE.Group, bodies: object[], ownedGeometries: THREE.BufferGeometry[], ownedMaterials: THREE.Material[], ownedTextures: THREE.Texture[] }} */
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
  const pitDressing = menuPreview ? emptyDressing() : buildPitRingDressing(scene, world);
  const uncanny = menuPreview ? emptyDressing() : buildUncannyDetails(scene, world);
  const doorways = menuPreview ? emptyDressing() : buildDoorways(scene, wallpaperTex);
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

  // * Steel-blue rim — stronger after cooler carpet/wallpaper retune so carts (esp. yellow/
  // * orange) keep a readable cool edge without washing the floor blue.
  // * Near-grazing angle keeps the rim on vertical cart surfaces; carpet up-normal barely sees it.
  const coolRimLight = new THREE.DirectionalLight(0x8aa0c8, 0.28);
  coolRimLight.position.set(-ARENA_HALF * 0.6, 7, ARENA_HALF * 0.5);
  coolRimLight.target.position.set(ARENA_HALF * 0.3, 1.2, -ARENA_HALF * 0.2);
  scene.add(coolRimLight);
  scene.add(coolRimLight.target);

  // ===== Spawn booths (liminal office re-skin) =====
  const boothNeonMeshes = []; // * Intentionally empty — no rave neon to color-cycle.
  const boothColliderHandles = [];
  const booths = buildBackroomsBooths(scene, world, config, boothColliderHandles);

  // ===== Center furniture pile (Backrooms-only obstacle) =====
  const furniturePile = buildCenterFurniturePile(scene, world);
  const furnitureSpotlight = buildFurniturePileSpotlight(scene, diffuserTex);
  let spotlightUpdateFn = furnitureSpotlight.update;
  let ceilingUpdateFn = ceiling.update;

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
    const budget = knobs.ceilingSpots;
    prioritizedSpots.forEach((light, i) => {
      light.visible = i < budget;
    });
    // * Subtle fluorescent air-haze cones run on High/Medium and drop out on Low.
    if (ceiling.airHazeMesh) {
      ceiling.airHazeMesh.visible = budget >= 3;
    }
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

  const sceneRoots = [
    floorMesh, voidGroup, pit.group, walls.group, ceiling.group, booths.group,
    pitDressing.group, uncanny.group, doorways.group, floorDecals.group,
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
    ...floorDecals.ownedGeometries,
    ...furniturePile.ownedGeometries, ...furnitureSpotlight.ownedGeometries,
  ];
  const ownedMaterials = [
    floorMat, voidShaftMat, ...suctionRings.ownedMaterials,
    subRoomMats.floor, subRoomMats.glow, subRoomMats.glowHot,
    subRoomMats.silhouette, subRoomMats.nearSilhouette,
    ...pit.materials,
    ...walls.ownedMaterials, ...ceiling.ownedMaterials, ...booths.ownedMaterials,
    ...pitDressing.ownedMaterials, ...uncanny.ownedMaterials, ...doorways.ownedMaterials,
    ...floorDecals.ownedMaterials,
    ...furniturePile.ownedMaterials, ...furnitureSpotlight.ownedMaterials,
  ];
  const ownedTextures = [
    carpetTex, subCarpetTex, wallpaperTex, ceilingTex, diffuserTex,
    ...uncanny.ownedTextures,
    ...(floorDecals.ownedTextures ?? []),
    ...(walls.ownedTextures ?? []),
    ...(booths.ownedTextures ?? []),
    ...(furniturePile.ownedTextures ?? []),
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
    // * Neutralize the update closures so subsequent calls are no-ops,
    // * preventing any captured material references from being resurrected.
    spotlightUpdateFn = () => {};
    ceilingUpdateFn = () => {};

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
      squareHoles: HOLE_CENTERS.map((h) => ({ x: h.x, z: h.z })),
      half: HOLE_HALF,
      holeCenter: HOLE_CENTER,
      arenaHalf: ARENA_HALF,
      // * STOREROOMS-NPC-SELFKO-2 L1: keep-out past suction so routing cannot place a
      // * target inside the pull. Reach = half + avoidMargin + influenceBand = 9.25 m
      // * vs suction outer edge half + suctionBand = 6.85 m.
      avoidMargin: STOREROOMS_NPC_AVOID_MARGIN,
      influenceBand: STOREROOMS_NPC_INFLUENCE_BAND,
      // * Inward-pull band width (meters) outside the floor lip. Consumed by simulation.js
      // * applySquareHoleSuction; makes the four voids dangerous by proximity, not just contact.
      suctionBand: HOLE_SUCTION_BAND,
      // * Center furniture pile — keep NPC patrol targets outside the convex-hull footprint.
      // * solid: center furniture is a hard obstacle, not a void — the AI-2 wedge
      // * fix (reverse-off + tangent escape) keys off this semantic, and the
      // * backrooms no-reverse gate already excludes it structurally.
      // * wall: the hull sides rise ~74° from the floor, so unlike Sundial's drivable
      // * podium this is un-climbable geometry. Bots steer around it tangentially and
      // * carts that press into it get shoved back out (simulation.js wall keep-out).
      circularKeepOuts: [{ x: 0, z: 0, radius: 3.4, margin: 1.7, solid: true, wall: true }],
    },
    update: (timeMs) => {
      spotlightUpdateFn(timeMs);
      ceilingUpdateFn(timeMs);
      suctionRings.update(timeMs);
    },
    applyQualityTier,
    dispose,
  };
}
