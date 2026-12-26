// zanzibarPlatform.js — SUNDIAL STATION (level id: "zanzibar"): offshore octagonal
// research/sport platform at permanent golden hour. The deck is the dial plate, the
// center podium its gnomon, and the low drifting sun sweeps long shadows across it.
//
// Design intent (third arena — fills the slot the first two don't):
//   Classic Record  = circular, TWO kill directions (center pit + outer void), rave extras.
//   The Storerooms  = walled box, four corner holes, center obstacle, no outer fall.
//   Sundial Station = OPEN octagon — no walls, no holes. Every one of the eight edges is a
//                     kill zone, and a low drivable center podium adds verticality.
//
// Physics philosophy:
//   Deck + podium caps = ONE octagon-prism trimesh each, FIX_INTERNAL_EDGES (CART-POP-1).
//            The previous four overlapping cuboids per flat were coplanar double solids.
//            A supported cart on a 24 m/s circle took a tilted manifold (nY 0.919) and
//            rose +4 vy. Convex hulls jitter at rest (2026-07-09); do not go back to a hull.
//   Podium ramp = ONE convex hull, tucked below the cap plane and the deck plane
//            (PODIUM_CREST_TUCK / PODIUM_TUCK) so it is never coplanar with a flat.
//   Corner bollards = 8 cylinder colliders. Booths = 4 cuboids.
//   Floor colliders use RestitutionCombineRule.Min so the deck's tuned 0.05 restitution
//   wins over the cart's 0.3 (Rapier's default Average produced a phantom ~0.175 bounce).

import { finishStation, createStationWind } from "./sundialFinish.js";
import { buildBoothRoofEquipment, buildStationServices, buildSundialCoast } from "./sundialArt.js";
import { arenaShadows } from "./arenaShadows.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import * as BufferGeometryUtils from "three/examples/jsm/utils/BufferGeometryUtils.js";
// * SAMPLE ONLY. This module reads intensityMul and koT and never writes back, and it
// * deliberately never reads `accentColor` — that is the cycling hue driving arena.js's
// * spindle and effects.js's crowd glow, and Sundial's whole palette is a fixed amber dusk.
// * arena.js:2753 copies accentColor onto its spindle; that is the line NOT to copy here.
import { sampleArenaReactive } from "./arenaReactiveLights.js";
import { CONFIG } from "../config.js";
import { createStaticContactShadowCluster } from "../contactShadows.js";
import { setWaterDeathEnvironment } from "../effects/waterDeathFx.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { createPhysicalMaterial, getMaterialEnvMapIntensity, getWebGpuTsl } from "../scene.js";
import { isLowQualityMode } from "../utils.js";

// ===== Layout constants =====

const OCT_SIDES = 8;
const HALF_ANGLE = Math.PI / OCT_SIDES; // 22.5°
const COS_HALF = Math.cos(HALF_ANGLE); // 0.9238795…
// * Flats face the four booth angles (0, π/2, π, 3π/2): first vertex at +22.5°.
const VERTEX_OFFSET = HALF_ANGLE;

const DECK_THICKNESS = 0.6; // meters — matches Classic + Storerooms floor thickness
const DECK_FRICTION = 0.62; // unitless — grippy steel; between Classic vinyl and carpet

// * Podium +20% (stabilization pass, 2026-07-11): base 7.2→8.6, top 5.0→6.0.
// * ART-4 (2026-07-14): +~10% more — base 8.6→9.5, top 6.0→6.6 (both scaled ~×1.1).
// * Rise (PODIUM_HEIGHT) is unchanged, so the run grows 2.6→2.9 m and the ramp gets
// * slightly GENTLER (~11°→~9.8°) — still fully drivable. Bigger contested zone for
// * king-of-the-hill; ONE knob (base) cascades to visual (frustum + decor rings),
// * scoring (base + 0.5, simulation.js isOnPodiumHighGround), and AI keep-out
// * (setLevelHazards circularKeepOuts radius) — all read PODIUM_BASE_R.
const PODIUM_BASE_R = 9.5; // meters — circumradius of frustum base
const PODIUM_TOP_R = 6.6; // meters — circumradius of frustum top
const PODIUM_HEIGHT = 0.5; // meters — 0.5 rise over 2.9 run ≈ 9.8°, fully drivable
// * Collider-only recess of the ramp hull's base below the deck top plane. A hull face
// * exactly coplanar with another collider makes Rapier's narrow-phase flip contact
// * ownership frame-to-frame — visible as resting-cart jitter. Mirrors CHAMFER_TUCK.
const PODIUM_TUCK = 0.02;
// * Hologram base hover above the podium. Raised 2.85 → 3.75 (run-4 playtest): carts kept
// * driving through the dial plate on podium contests — keep the lowest band clear of cart tops.
const HOLO_HOVER_Y = 3.75;
// * The ramp hull's crest sits this far below the flat cap trimesh top plane, so carts
// * parked on the podium rest on the cap, never on the hull. The 2 cm step at the crest
// * is far below the cart's 8 cm roundCuboid radius (never catches).
const PODIUM_CREST_TUCK = 0.02;
const PODIUM_CAP_THICKNESS = 0.12; // meters — thin flat cap plate on the podium crown

// * Standing gnomon blade — the piece that makes "this arena is a sundial" legible. The dial
// * face and the SUN_AZIMUTH datum bar are what it reads against; before this there was only
// * the flat noon line lying on the dial, which is a marking, not a gnomon.
const GNOMON_BASE_Y = PODIUM_HEIGHT + 0.012; // meters — stands ON the cap plate, not in it
// * Clears the hologram's tallest part, which is NOT the glyph band — it is the tilted orbital
// * ring, moving with both its own ±0.08 wobble and holoGroup's ±0.16 bob. Deriving that on
// * paper got it wrong by 0.37 m, so this number is MEASURED: sampling holoGroup's world AABB
// * across 60 frames puts the top of the projection at 6.04 m. The tip stands 0.71 m clear, so
// * the gnomon reads as emerging from the hologram rather than being swallowed by the ring.
const GNOMON_TIP_Y = 6.75; // meters
// * A gnomon is a TRIANGLE seen from the side, and the first pass got that wrong: a 0.31 m base
// * over 6.24 m of height read as an antenna, not a style. What sells it is a long base ALONG
// * the sun line tapering to a point while staying knife-thin ACROSS. Depth grew 2.7×; the
// * across-blade thickness is essentially unchanged (0.087 → 0.085 m).
// * BEWARE: CylinderGeometry's radius is the CIRCUMRADIUS of the section, so with the
// * thetaStart π/4 below the square's full side is R·√2 — NOT R, and not 2R. Getting that
// * wrong is what made the first pass a third of its intended depth. Resulting blade:
// *   base  0.849 m along the sun line × 0.085 m across   (0.6 · √2, then × FLATTEN)
// *   tip   0.085 m × 0.0085 m                            (0.06 · √2, then × FLATTEN)
// *   height 6.238 m                                      (GNOMON_TIP_Y − GNOMON_BASE_Y)
const GNOMON_BASE_R = 0.6; // meters — CIRCUMRADIUS of the base section, before flattening
const GNOMON_TIP_R = 0.06; // meters — CIRCUMRADIUS at the tip; the taper runs base → this
const GNOMON_FLATTEN = 0.1; // × across the sun line
// * Height above the blade's base at which its collider's cross-section is matched — i.e.
// * roughly where a cart standing on the crown actually meets it. See the collider itself.
const GNOMON_COLLIDER_MATCH_Y = 0.8; // meters

// * Projector beam — the cone of light that makes the hologram read as PROJECTED from the
// * podium instead of parked above it. Aperture on the crown, spreading up to meet the dial.
const BEAM_BASE_R = 0.75; // meters — aperture radius on the crown
const BEAM_TOP_R = 2.7; // meters — stops just inside the dial plate's 2.9 m
const BEAM_TOP_Y = 4.1; // meters — the dial plate's resting height (holoGroup 4.25 − 0.15)
// * Both of these are the AUTHORED opacity and both are also stashed in the material's
// * userData at build time, because update() overwrites opacity every frame. This file has
// * already paid for that mistake once: the god-ray shafts shipped at ~47% of their authored
// * value for months because a constructor was raised and the animator kept writing the old
// * number. One value, one home, read back through userData.
const BEAM_OPACITY = 0.085;
const HOLO_SCAN_OPACITY = 0.26;
// * Baseline lateral slip of the whole projection. Item 24 scales this with koT; on its own
// * it is the idle instability that stops the holo reading as a solid object bolted to the air.
const HOLO_JITTER_BASE = 0.012; // meters
// * KO shudder. koT drives instability AMPLITUDE only — never a second brightness term, since
// * intensityMul already carries the flash.
// * Note koT, NOT koStrength, is what scales this: koStrength only feeds intensityMul, while
// * koT ramps to ~1 over the flash regardless. So the per-axis slip coefficient goes 1.2 cm →
// * 1.2 × 13 ≈ 15.6 cm at the peak. Measured peak displacement during a real 320 ms flash was
// * 11.5 cm, since the two sine products rarely peak together. A clear shudder, still a
// * projection rather than an explosion.
const HOLO_KO_JITTER_MUL = 12;
// * Projection dropout. Every temporal term in this hologram is periodic, which is what made
// * it read as a glass sculpture rather than a projection. These four values schedule a rare,
// * short collapse: one window every ~12 s, ~3 rendered frames at 60 fps, 85% of the light
// * gone and the slip multiplied up so the image jumps as it fails.
const HOLO_GLITCH_BUCKET_S = 1.1; // seconds per hash bucket
const HOLO_GLITCH_RATE = 0.09; // fraction of buckets that carry a dropout
const HOLO_GLITCH_DURATION_S = 0.05; // length of one collapse
const HOLO_GLITCH_DEPTH = 0.85; // fraction of opacity lost at the bottom of it
// * Slip multiplier during a dropout. The image does not just dim — it jumps, which is what
// * reads as electronics rather than as someone turning a lamp down.
const HOLO_GLITCH_JITTER_MUL = 6;

const BOLT_PITCH_M = 2.4; // meters between deck bolts along a seam — fixed pitch, not count
const PODIUM_PANEL_TILE_M = 1.5; // meters of real steel per panelTex tile on the podium crown
// * Arena-wide default for the same steel, so a pylon, a pillar and a booth slab all wear the
// * panel grid at one physical size. Matches PODIUM_PANEL_TILE_M on purpose — the crown just
// * got there first and keeps its own name.
const PANEL_TILE_M = 1.5; // meters of real steel per panelTex tile
// * Inset of the polished cap plate inside the crown octagon's apothem. The plate used to be
// * CircleGeometry(PODIUM_TOP_R - 0.45, 32) = a 6.15 m circle on an octagon whose apothem is
// * PODIUM_TOP_R * COS_HALF = 6.0976 m, so it overhung the crown by 5.24 cm at every flat mid
// * and floated over nothing.
const CAP_PLATE_INSET_M = 0.07; // meters
const BOLLARD_RADIUS = 0.55; // meters
const BOLLARD_HEIGHT = 1.6; // meters
const BOLLARD_RING_SCALE = 0.97; // fraction of circumradius — fully on deck

const WATER_Y = -6.0; // meters — carts sink ~4 m before the global -10 fall respawn

/** Session-cached sunset equirect env — see the note in initZanzibarPlatform. @type {THREE.CanvasTexture | null} */
let _sunsetEnvTex = null;

/**
 * Run-6: pre-bakes the sunset environment's cubeUV (PMREM) during menu idle. The
 * renderer converts an equirect environment lazily inside the first compile/render
 * that references it, cached BY TEXTURE INSTANCE — so the first Sundial browse of a
 * session paid the bake inside a synchronous multi-second main-thread stall (the
 * 3.5–4.3s lobby longframes in the run-6 captures). A 4×4 offscreen render of a
 * one-quad scene referencing the shared texture seeds the same renderer cache.
 * @param {import("three").WebGLRenderer} renderer
 */
export function warmSunsetEnv(renderer) {
  if (!USE_SUNSET_ENV || !renderer) return;
  _sunsetEnvTex ??= buildSunsetEnvTexture();
  const scene = new THREE.Scene();
  scene.environment = _sunsetEnvTex;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial());
  scene.add(mesh);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
  cam.position.z = 2;
  const rt = new THREE.WebGLRenderTarget(4, 4);
  const prevTarget = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
  } finally {
    renderer.setRenderTarget(prevTarget);
    rt.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
    scene.environment = null;
  }
}
const WATER_SIZE = 900; // meters — fog swallows the far edge

const SKY_RADIUS = 480; // meters
const SUN_DISTANCE = 430; // meters
// * Single-sourced in CONFIG, not here. main.js needs this same number at :2488 to give the
// * ambient dust its sun lobe, and it must not import this lazily-chunked level to get it —
// * that would pull the arena into main's eager graph and defeat prefetchLevelChunks. Reading
// * it back keeps every call site below unchanged while there is only one copy of the value.
const SUN_AZIMUTH = CONFIG.postFx.sunAzimuthByLevel.zanzibar; // radians
const SUN_HEIGHT = 14; // meters — low over the water
// * Horizontal distance the KEY light is placed at. With SUN_HEIGHT that fixes the key's
// * elevation at atan(14/80) = 9.93°, which is the angle every raking effect must agree
// * with. Single-sourced so the light and the god-ray tilt cannot drift apart. NOTE: the sun
// * DISC sits at 1.87° (SUN_DISTANCE 430) — that 8° disagreement is OQ8, still Wyatt's call;
// * this constant records the key's angle, it does not resolve the mismatch.
const SUN_KEY_DISTANCE = 80; // meters
const SUN_DRIFT_AMPLITUDE_RAD = 0.015; // radians (~0.9°) — barely-perceptible sunset wobble
const SUN_DRIFT_SPEED = 0.00006; // rad/ms — full drift cycle ≈ 105 s

/** Matches the Storerooms convention: nominal FX radius for anything pit-scaled. */
const PIT_INNER_RADIUS = 66;

const ISLAND_HAZE_DIST_OFFSET = 35; // meters — a ridge's haze layer sits this much farther out
// meters — keeps every island (incl. its haze layer) well inside the WATER_SIZE ocean plane's
// edge, so fog swallows the plane's true edge before any silhouette appears to float past it.
const ISLAND_MAX_DIST = WATER_SIZE / 2 - 50;

// * Sunset IBL — replaces the neutral RoomEnvironment on scene.environment while this
// * level is loaded, so metals reflect ember/teal instead of a gray room. Revert switch:
// * flip to false to restore the startup environment untouched (kept trivially revertible
// * while the post-FX black-frame investigation is open — this is the only new
// * render-target-adjacent usage this level adds, and it is a one-time bake at load).
const USE_SUNSET_ENV = true;

// * Shared scratch for instanced-matrix building (construction + per-frame gull updates).
const _dummy = new THREE.Object3D();

/**
 * Walks the perimeter of the deck octagon of a given circumradius, calling back at a fixed
 * arc pitch in METERS. Used for bolt rows, which were previously laid on a circle of the
 * same radius while the seam they follow is an octagon — so every bolt drifted outboard of
 * its seam except the eight that happened to land on a vertex.
 *
 * @param {number} circumRadiusM Octagon circumradius in meters.
 * @param {number} pitchM Spacing along the edge, meters. Rounded per edge so the row starts
 *   and ends inset from each vertex by half a gap instead of doubling up at the corners.
 * @param {(x: number, z: number, edgeIndex: number) => void} visit Called in meters.
 */
function walkOctPerimeter(circumRadiusM, pitchM, visit) {
  const edgeLen = 2 * circumRadiusM * Math.sin(HALF_ANGLE);
  const perEdge = Math.max(1, Math.round(edgeLen / pitchM));
  for (let e = 0; e < OCT_SIDES; e += 1) {
    const a0 = VERTEX_OFFSET + e * (Math.PI / 4);
    const a1 = VERTEX_OFFSET + (e + 1) * (Math.PI / 4);
    const x0 = Math.cos(a0) * circumRadiusM;
    const z0 = Math.sin(a0) * circumRadiusM;
    const x1 = Math.cos(a1) * circumRadiusM;
    const z1 = Math.sin(a1) * circumRadiusM;
    for (let k = 0; k < perEdge; k += 1) {
      const t = (k + 0.5) / perEdge;
      visit(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, e);
    }
  }
}

// ===== Canvas texture builders =====

/**
 * @param {"glass"|"window"|"weathering"} kind
 * @param {HTMLCanvasElement} [steelRoughness] Paired linear map for detailed service steel.
 */
function buildCoastalFinish(kind, steelRoughness) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const rand = makeCityRng(0x710a);
  ctx.fillStyle = "#fffaf6";
  ctx.fillRect(0, 0, 128, 128);
  if (kind === "weathering") {
    if (steelRoughness) steelRoughness.width = steelRoughness.height = 128;
    const rough = steelRoughness?.getContext("2d");
    if (rough) {
      rough.fillStyle = "#b0b0b0";
      rough.fillRect(0, 0, 128, 128);
    }
    // Generate each stroke once so paint and roughness stay registered.
    for (let i = 0; i < 850; i++) {
      const x = rand() * 128, y = rand() * 128;
      const width = 1 + rand() * 4, height = 2 + rand() ** 3 * 18;
      ctx.fillStyle = i % 4 ? "rgba(44,35,55,0.10)" : "rgba(161,63,27,0.28)";
      ctx.fillRect(x, y, width, height);
      if (rough) {
        rough.fillStyle = i % 4 ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.62)";
        rough.fillRect(x, y, width, height);
      }
    }
    if (rough) {
      for (let i = 0; i < 48; i++) {
        const x = rand() * 128, y = rand() * 128;
        const width = 2 + rand() * 10, height = 2 + rand() * 8;
        ctx.fillStyle = "rgba(255,255,255,.74)";
        ctx.fillRect(x, y, width, .75);
        ctx.fillStyle = "rgba(86,45,31,.45)";
        ctx.fillRect(x, y + 1, 1.25, height);
        rough.fillStyle = "#737373";
        rough.fillRect(x, y, width, .75);
        rough.fillStyle = "#fafafa";
        rough.fillRect(x, y + 1, 1.25, height);
      }
    }
  } else {
    for (let x = 0; x < 128; x += 16) {
      ctx.fillStyle = kind === "window" ? "#391f32" : "#877787";
      ctx.fillRect(x, 0, kind === "window" ? 4 : 2, 128);
      if (kind === "glass") {
        for (let y = 0; y < 128; y += 8) {
          ctx.fillStyle = rand() < 0.6 ? "#bdadbe" : "#efe0d7";
          ctx.fillRect(x + 2, y, 14, 6);
        }
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

// Repeat the same metre-space strokes on the color and roughness canvases.
// Work below the runoff and markings so wet spots and lane paint stay intact.
function paintPlateWear(ctx, size, circumR, roughness) {
  const rand = makeCityRng(0x527a);
  const scale = size / (2 * circumR);
  const outer = circumR * COS_HALF;
  // All eight sectors use the same edge profile in local coordinates.
  const rings = [];
  for (const radius of [8.5, 14.5, 20.5, 26.5]) {
    if (radius >= outer - 2.5) continue;
    const x = radius * COS_HALF;
    const half = x * Math.tan(HALF_ANGLE);
    // Salt dulls the joint. The exposed lip catches the setting sun.
    const edge = ctx.createLinearGradient(x - 0.32, 0, x + 0.36, 0);
    edge.addColorStop(0, "transparent");
    edge.addColorStop(0.36, roughness ? "#ccc" : "rgba(45,32,27,0.36)");
    edge.addColorStop(0.66, roughness ? "#484848" : "rgba(240,223,192,0.33)");
    edge.addColorStop(1, "transparent");
    rings.push({ x, half, edge });
  }
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);
  for (let sector = 0; sector < 8; sector++) {
    ctx.rotate(Math.PI / 4);
    for (const { x, half, edge } of rings) {
      ctx.fillStyle = edge;
      ctx.fillRect(x - 0.32, -half, 0.68, half * 2);
      // Interrupted tangential brushing on the traffic side of each plate.
      ctx.fillStyle = roughness ? "rgba(50,50,50,0.48)" : "rgba(219,230,240,0.16)";
      for (let i = 0; i < 34; i++) {
        const offset = rand() * 4.8;
        const y = (rand() - 0.5) * (2 * half - 2);
        const length = 0.25 + rand() * 1.7;
        ctx.fillRect(x + offset, y - length / 2, 0.045 + rand() * 0.11, length);
      }
    }
    for (const side of [-1, 1]) {
      ctx.fillStyle = roughness ? "#d8d8d8" : "rgba(25,31,39,0.18)";
      ctx.fillRect(outer - 4.15, side * 6.3 - 2.5, 1.1, 5);
      ctx.fillStyle = roughness ? "#616161" : "rgba(226,218,195,0.28)";
      for (let j = 0; j < 14; j++) {
        ctx.fillRect(outer - 4.06, side * 6.3 + j * 0.35 - 2.4, 0.92, 0.14);
      }
    }
  }
  ctx.restore();
}

// Use the same outlines on the color and roughness maps at either resolution.
function paintDeckRunoff(ctx, size, circumR, roughness) {
  const rand = makeCityRng(0x5a17);
  const scale = size / (2 * circumR);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);
  for (let sector = 0; sector < 8; sector++) {
    ctx.rotate(Math.PI / 4);
    for (let i = 0; i < 8; i++) {
      const x = i < 2 ? circumR * COS_HALF - 4.6 : 11 + rand() * 15;
      const y = i < 2 ? (i ? 6.3 : -6.3) : (rand() - 0.5) * x * 0.65;
      const width = 0.34 + rand() * 1.16;
      const length = 1.0 + rand() * 2.4;
      ctx.beginPath();
      for (let k = 0; k < 40; k++) {
        const a = k * Math.PI / 20;
        const edge = 0.82 + 0.18 * Math.sin(5 * a + i) + rand() * 0.27;
        ctx.lineTo(x + Math.cos(a) * width * edge, y + Math.sin(a) * length * edge);
      }
      ctx.closePath();
      ctx.fillStyle = roughness ? "rgba(42,42,42,0.79)" : "rgba(12,29,54,0.26)";
      ctx.fill();
      ctx.strokeStyle = roughness ? "#aaa" : "rgba(214,187,147,0.25)";
      ctx.lineWidth = 0.07;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Steel deck top: plate seams, bolt rings, wear scuffs, rust streaks, amber energy-conduit
 * traces, hazard-yellow perimeter band traced as a true octagon (aligned to the collider
 * flats), and helipad-style podium markings.
 *
 * @param {number} circumR Deck circumradius in meters.
 * @param {boolean} detailed Enable deck wear.
 * @returns {THREE.CanvasTexture}
 */
function buildDeckTexture(circumR, detailed) {
  const rand = makeCityRng(931);
  const size = isLowQualityMode() ? 512 : 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  const pxPerM = c / circumR;
  const apothem = circumR * COS_HALF;

  // Base steel.
  ctx.fillStyle = "#667388";
  ctx.fillRect(0, 0, size, size);

  // Salt and polished steel. Fade the edges of each patch.
  for (let i = 0; i < 90; i += 1) {
    const x = rand() * size, y = rand() * size, r = (0.012 + rand() * 0.065) * size;
    const patch = ctx.createRadialGradient(x, y, 0, x, y, r);
    patch.addColorStop(0, i % 3 ? "rgba(15,26,39,0.23)" : "rgba(231,214,192,0.2)");
    patch.addColorStop(1, "rgba(55,64,75,0)");
    ctx.fillStyle = patch;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  // Traffic wear — pale scuff arcs in the main driving band between podium and rim.
  for (let i = 0; i < 46; i += 1) {
    const rM = PODIUM_BASE_R + 2.5 + rand() * (apothem - PODIUM_BASE_R - 7);
    const a0 = rand() * Math.PI * 2;
    ctx.strokeStyle = `rgba(196, 202, 214, ${0.03 + rand() * 0.05})`;
    ctx.lineWidth = (0.12 + rand() * 0.24) * pxPerM;
    ctx.beginPath();
    ctx.arc(c, c, rM * pxPerM, a0, a0 + 0.15 + rand() * 0.5);
    ctx.stroke();
  }

  /** Trace the deck octagon path at a given radius (meters). */
  const octPath = (radiusM) => {
    ctx.beginPath();
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = VERTEX_OFFSET + i * (Math.PI / 4);
      const x = c + Math.cos(a) * radiusM * pxPerM;
      const y = c + Math.sin(a) * radiusM * pxPerM;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  if (detailed) paintPlateWear(ctx, size, circumR, false);
  paintDeckRunoff(ctx, size, circumR, false);
  // Painted maintenance bays follow the octagon. Keep the central driving
  // lanes clear and put the heaviest salt deposits by the drains.
  for (let i = 0; i < OCT_SIDES; i++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(i * Math.PI / 4);
    ctx.scale(pxPerM, pxPerM);
    for (let band = 0; band < 3; band++) {
      const r = (14.5 + 6 * band) * COS_HALF;
      const half = r * Math.tan(HALF_ANGLE);
      ctx.fillStyle = rand() > 0.5 ? "rgba(200,218,249,0.09)" : "rgba(14,30,48,0.11)";
      ctx.fillRect(r + 0.15, -half, 5.2, half * 2);
    }
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(apothem - 3.6, side * 6.3);
      ctx.fillStyle = "#374456";
      ctx.fillRect(-0.55, -2.5, 1.1, 5);
      ctx.fillStyle = "#909bac";
      for (let j = 0; j < 14; j++) ctx.fillRect(-0.46, j * 0.35 - 2.4, 0.92, 0.14);
      for (let j = 0; j < 56; j++) {
        ctx.fillStyle = j % 3 ? "rgba(232,218,185,0.23)" : "rgba(125,59,29,0.29)";
        ctx.fillRect(0.56, rand() * 5 - 2.5, rand() ** 3 * 1.65, 0.04 + rand() * 0.11);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Plate seams: concentric octagon rings + radial spokes to each vertex.
  // Ring list adapts to the deck size so plate density stays even after the +20% pass.
  const seamRings = [8.5, 14.5, 20.5, 26.5].filter((rM) => rM < apothem - 2.5);
  ctx.strokeStyle = "rgba(0,0,0,0.42)";
  ctx.lineWidth = Math.max(1, size * 0.0015);
  for (const rM of seamRings) {
    octPath(rM);
    ctx.stroke();
  }
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * PODIUM_BASE_R * pxPerM, c + Math.sin(a) * PODIUM_BASE_R * pxPerM);
    ctx.lineTo(c + Math.cos(a) * circumR * pxPerM, c + Math.sin(a) * circumR * pxPerM);
    ctx.stroke();
  }

  // Bolt dots + rust streaks along the two mid seam rings.
  const boltRings = seamRings.filter((rM) => rM > 10 && rM < apothem - 4);
  // * Bolts walk the seam's own octagon polyline at a fixed metre pitch. They used to be 48
  // * points on a CIRCLE of the seam radius while the seam itself is traced by octPath, so
  // * every bolt but the eight on vertices sat outboard of the seam it was supposed to
  // * fasten — by up to boltR * (1 - cos 22.5°) = 0.76 m of clear steel on the 20.5 m ring.
  // * Fixed pitch also makes bolt density consistent between rings instead of thinning
  // * outward, which is what a fixed COUNT per ring does.
  for (const boltR of boltRings) {
    walkOctPerimeter(boltR, BOLT_PITCH_M, (bxM, bzM) => {
      const bx = c + bxM * pxPerM;
      const by = c + bzM * pxPerM;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.beginPath();
      ctx.arc(bx, by, size * 0.0021, 0, Math.PI * 2);
      ctx.fill();
      // Occasional rust bleed running radially outward from a bolt.
      if (rand() < 0.3) {
        const outward = Math.atan2(bzM, bxM);
        const len = (0.35 + rand() * 0.6) * pxPerM;
        ctx.strokeStyle = "rgba(155, 66, 26, 0.64)";
        ctx.lineWidth = size * 0.0036;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(outward) * len, by + Math.sin(outward) * len);
        ctx.stroke();
      }
    });
  }

  // Energy-conduit traces: amber service lines along the eight flat-mid lanes, drawn as a
  // soft glow pass under a crisp core line, ending on square junction pads.
  // * Amber, not cyan — rgba(255,178,44) below. This comment said "cyan" for months over
  // * amber code; do not "correct" the code back to a hue the amber unification removed.
  const conduitInner = PODIUM_BASE_R + 2.0;
  const conduitOuter = apothem - 4.2;
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = i * (Math.PI / 4);
    const x0 = c + Math.cos(a) * conduitInner * pxPerM;
    const y0 = c + Math.sin(a) * conduitInner * pxPerM;
    const x1 = c + Math.cos(a) * conduitOuter * pxPerM;
    const y1 = c + Math.sin(a) * conduitOuter * pxPerM;
    ctx.strokeStyle = "rgba(255, 178, 44, 0.10)";
    ctx.lineWidth = 0.42 * pxPerM;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 178, 44, 0.28)";
    ctx.lineWidth = 0.14 * pxPerM;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    for (const [px, py] of [[x0, y0], [x1, y1]]) {
      ctx.fillStyle = "rgba(255, 178, 44, 0.30)";
      const pad = 0.5 * pxPerM;
      ctx.fillRect(px - pad / 2, py - pad / 2, pad, pad);
    }
  }

  // The booth number is also the count of dark cuts on its front fascia.
  // Cylinder cap UVs put world +Z down the canvas after flipY.
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(i * Math.PI / 2 - Math.PI / 2);
    ctx.scale(pxPerM, pxPerM);
    ctx.translate(0, 21.7);
    ctx.fillStyle = "rgba(240,225,183,0.72)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 4.6px Arial";
    for (const s of [-1, 1]) {
      ctx.fillText(s === -1 ? "0" : String(i + 1), s * 1.56, 0);
      ctx.fillRect(3.55 * s - 0.08, -1.65, 0.16, 3.3);
      ctx.fillRect(3.55 * s, -1.65, s * 1.26, 0.16);
      ctx.fillRect(3.55 * s, 1.49, s * 1.26, 0.16);
    }
    // Broken stencil bridges, abrasion across the paint in the driving direction.
    ctx.fillStyle = "#667388";
    ctx.fillRect(-3.1, -0.12, 6.2, 0.16);
    for (let j = 0; j < 160; j++) {
      ctx.fillRect(rand() * 7 - 3.5, rand() * 3.4 - 1.7, 0.08 + rand() ** 3 * 0.6, 0.06);
    }
    ctx.restore();
  }

  // Station name decals on two opposite flats, inside the hazard band (helipad read).
  ctx.fillStyle = "rgba(235, 220, 200, 0.30)";
  ctx.font = `600 ${Math.round(1.05 * pxPerM)}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const flatAngle of [Math.PI / 2, (3 * Math.PI) / 2]) {
    ctx.save();
    ctx.translate(c + Math.cos(flatAngle) * (apothem - 3.6) * pxPerM, c + Math.sin(flatAngle) * (apothem - 3.6) * pxPerM);
    ctx.rotate(flatAngle - Math.PI / 2);
    ctx.fillText("SUNDIAL STATION", 0, 0);
    ctx.restore();
  }

  // Cold-rolled plate grain. Bake into the existing map, with no transparent
  // overlay or additional shader sample.
  for (let j = 0; j < size * 8; j++) {
    ctx.fillStyle = j % 2 ? "rgba(216,226,236,0.12)" : "rgba(26,32,43,0.16)";
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() ** 3 * 25, 0.8);
  }

  // Hazard-yellow edge band (readability: the rim IS the kill zone).
  // * octPath() takes a CIRCUMRADIUS — the inset has to be divided back out by COS_HALF to
  // * be measured from the flats. `octPath(apothem - 1.7)` put the band's flats at 27.716 m
  // * instead of 30.0 m, leaving 3.98 m of bare steel outboard of the line that is supposed
  // * to warn you about the edge (the lit rim strips sit at apothem - 0.45).
  const BAND_INSET_M = 1.7;
  const BAND_WIDTH_M = 1.5;
  const bandCircumR = (apothem - BAND_INSET_M) / COS_HALF;
  ctx.strokeStyle = "#d9a614";
  ctx.lineWidth = BAND_WIDTH_M * pxPerM;
  octPath(bandCircumR);
  ctx.stroke();
  // Each flat has nine equal black/yellow pairs. Align both paint edges
  // to the octagon mitres so the pattern closes without a short last dash.
  const pairs = 9;
  const middle = apothem - BAND_INSET_M;
  const inner = middle - BAND_WIDTH_M / 2;
  const outer = middle + BAND_WIDTH_M / 2;
  const halfSpan = Math.tan(HALF_ANGLE);
  ctx.save();
  ctx.translate(c, c);
  ctx.scale(pxPerM, pxPerM);
  ctx.fillStyle = "rgba(10,10,12,0.85)";
  ctx.beginPath();
  for (let side = 0; side < OCT_SIDES; side++) {
    for (let i = 0; i < pairs; i++) {
      // Offset the inner edge by half a repeat for a consistent diagonal.
      const start = (2 * i / pairs - 1) * halfSpan;
      const mid = start + halfSpan / pairs;
      const end = mid + halfSpan / pairs;
      ctx.moveTo(outer, outer * start);
      ctx.lineTo(outer, outer * mid);
      ctx.lineTo(inner, inner * end);
      ctx.lineTo(inner, inner * mid);
      ctx.closePath();
    }
    ctx.rotate(2 * HALF_ANGLE);
  }
  ctx.fill();
  ctx.restore();

  // Keep tyre scuffs narrow so they cannot read as additional black stripes.
  const rubDashes = (count, onLo, onHi, offLo, offHi) => {
    const d = [];
    for (let i = 0; i < count; i += 1) {
      d.push((onLo + rand() * (onHi - onLo)) * pxPerM);
      d.push((offLo + rand() * (offHi - offLo)) * pxPerM);
    }
    return d;
  };
  ctx.strokeStyle = "rgba(38, 42, 49, 0.19)";
  ctx.lineWidth = BAND_WIDTH_M * 0.28 * pxPerM;
  ctx.setLineDash(rubDashes(24, 0.5, 2.2, 1.8, 5.5));
  ctx.lineDashOffset = rand() * 30 * pxPerM;
  octPath(bandCircumR);
  ctx.stroke();
  ctx.strokeStyle = "rgba(34, 38, 45, 0.36)";
  ctx.lineWidth = BAND_WIDTH_M * 0.10 * pxPerM;
  ctx.setLineDash(rubDashes(20, 0.2, 1.0, 3.0, 9.0));
  ctx.lineDashOffset = rand() * 30 * pxPerM;
  octPath(bandCircumR);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Podium apron markings: thin amber ring + tick marks (helipad read).
  // * octPath, not ctx.arc — a circle drawn on an octagonal deck, and the emissive dial ring
  // * built over it in buildDeck() is eight straight segments at this exact circumradius.
  // * The paint is only an underlay now: measured at luminance 3.3 against a 2.6 bare plate,
  // * it does not read on its own. The dial geometry is what a player actually sees.
  ctx.strokeStyle = "rgba(255,178,44,0.5)";
  ctx.lineWidth = Math.max(2, 0.22 * pxPerM);
  octPath(PODIUM_BASE_R + 1.1);
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * (PODIUM_BASE_R + 0.6) * pxPerM, c + Math.sin(a) * (PODIUM_BASE_R + 0.6) * pxPerM);
    ctx.lineTo(c + Math.cos(a) * (PODIUM_BASE_R + 1.6) * pxPerM, c + Math.sin(a) * (PODIUM_BASE_R + 1.6) * pxPerM);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Grayscale roughness variation for the deck top (linear space — roughnessMap multiplies
 * material.roughness, so the material sets roughness=1 and this map carries the value):
 * base brushed steel ≈0.58 with directional strokes, a smoother polished traffic band
 * where carts circulate, and rougher plate seams.
 *
 * @param {number} circumR Deck circumradius in meters.
 * @param {boolean} detailed Enable deck wear.
 * @returns {THREE.CanvasTexture}
 */
function buildDeckRoughnessTexture(circumR, detailed) {
  const rand = makeCityRng(932);
  const size = isLowQualityMode() ? 256 : 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  const pxPerM = c / circumR;
  const apothem = circumR * COS_HALF;

  // Base roughness ≈ 0.58.
  ctx.fillStyle = "rgb(148,148,148)";
  ctx.fillRect(0, 0, size, size);

  // Brushed-metal strokes — fine value noise in one dominant direction.
  for (let i = 0; i < 900; i += 1) {
    const v = 128 + Math.floor(rand() * 56);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.30)`;
    ctx.lineWidth = 1;
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 30;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }

  // Polished traffic band — carts burnish the main driving annulus smoother (darker).
  const bandInner = (PODIUM_BASE_R + 2.5) * pxPerM;
  const bandOuter = (apothem - 4) * pxPerM;
  const grad = ctx.createRadialGradient(c, c, bandInner, c, c, bandOuter);
  grad.addColorStop(0.0, "rgba(96,96,96,0.0)");
  grad.addColorStop(0.35, "rgba(96,96,96,0.38)");
  grad.addColorStop(0.7, "rgba(96,96,96,0.30)");
  grad.addColorStop(1.0, "rgba(96,96,96,0.0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, bandOuter, 0, Math.PI * 2);
  ctx.fill();

  if (detailed) paintPlateWear(ctx, size, circumR, true);
  paintDeckRunoff(ctx, size, circumR, true);
  // Rough weathered speckle.
  for (let i = 0; i < 320; i += 1) {
    const v = 175 + Math.floor(rand() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    const r = 1 + rand() * 3;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Converts a canvas height field (luminance = height, brighter = proud) into an OpenGL-style
 * tangent-space normal map.
 *
 * Sign convention, derived and then confirmed in a capture: `THREE.Texture.flipY` defaults to
 * **true**, so canvas row 0 samples at `v = 1` and increasing canvas y means *decreasing* v.
 * The tangent-space normal of a height field is `normalize(-dh/du, -dh/dv, 1)`, and
 * `dh/dv = -dh/dy_canvas`, so the green channel takes the **canvas** y-gradient unnegated
 * while red takes the x-gradient negated. Getting this backwards inverts every bump into a
 * dent, which is the same class of error that shipped backwards twice earlier in this pass.
 *
 * Sampling wraps, so a tileable source yields a tileable normal map.
 *
 * @param {HTMLCanvasElement} srcCanvas Square source canvas.
 * @param {number} [strength] Gradient gain — higher = steeper relief.
 * @returns {THREE.CanvasTexture}
 */
function buildNormalMapFromCanvas(srcCanvas, strength = 1) {
  const size = srcCanvas.width;
  const srcData = srcCanvas.getContext("2d").getImageData(0, 0, size, size).data;

  const out = document.createElement("canvas");
  out.width = size;
  out.height = size;
  const outCtx = out.getContext("2d");
  const img = outCtx.createImageData(size, size);

  /** Wrapped luminance lookup, 0..1. */
  const h = (x, y) => {
    const xi = ((x % size) + size) % size;
    const yi = ((y % size) + size) % size;
    const i = (yi * size + xi) * 4;
    return (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      img.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  outCtx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(out);
  // * Normal maps are vector data, never color — sRGB decode would bend every normal.
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Structural relief for the deck plate: plate seams and radial spokes as grooves, bolt heads
 * as bumps, the service conduits as raised strips. Deliberately mirrors the *structure* drawn
 * by `buildDeckTexture` and none of its grime — grime is albedo, not geometry, and pushing
 * stains into a normal map is how a deck starts reading as crumpled foil.
 *
 * @param {number} circumR Deck circumradius in meters.
 * @returns {THREE.CanvasTexture}
 */
function buildDeckNormalTexture(circumR) {
  const size = isLowQualityMode() ? 512 : 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  const pxPerM = c / circumR;
  const apothem = circumR * COS_HALF;

  // Neutral height — mid grey is "flat plate".
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  const octPath = (radiusM) => {
    ctx.beginPath();
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = VERTEX_OFFSET + i * (Math.PI / 4);
      ctx.lineTo(c + Math.cos(a) * radiusM * pxPerM, c + Math.sin(a) * radiusM * pxPerM);
    }
    ctx.closePath();
  };

  // Plate seams + radial spokes — recessed.
  const seamRings = [8.5, 14.5, 20.5, 26.5].filter((rM) => rM < apothem - 2.5);
  ctx.strokeStyle = "#4a4a4a";
  ctx.lineWidth = Math.max(1, size * 0.0015);
  for (const rM of seamRings) {
    octPath(rM);
    ctx.stroke();
  }
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * PODIUM_BASE_R * pxPerM, c + Math.sin(a) * PODIUM_BASE_R * pxPerM);
    ctx.lineTo(c + Math.cos(a) * circumR * pxPerM, c + Math.sin(a) * circumR * pxPerM);
    ctx.stroke();
  }

  // Bolt heads — proud, on the same rings buildDeckTexture dots.
  const boltRings = seamRings.filter((rM) => rM > 10 && rM < apothem - 4);
  // * Same polyline walk as the albedo, at the same pitch — the two maps have to agree or
  // * the relief lands next to the painted bolt instead of on it.
  ctx.fillStyle = "#c8c8c8";
  for (const boltR of boltRings) {
    walkOctPerimeter(boltR, BOLT_PITCH_M, (bxM, bzM) => {
      ctx.beginPath();
      ctx.arc(c + bxM * pxPerM, c + bzM * pxPerM, size * 0.0021, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Service conduits along the eight flat-mid lanes — raised strips.
  const conduitInner = PODIUM_BASE_R + 2.0;
  const conduitOuter = apothem - 4.2;
  ctx.strokeStyle = "#a6a6a6";
  ctx.lineWidth = 0.34 * pxPerM;
  ctx.lineCap = "round";
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = i * (Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * conduitInner * pxPerM, c + Math.sin(a) * conduitInner * pxPerM);
    ctx.lineTo(c + Math.cos(a) * conduitOuter * pxPerM, c + Math.sin(a) * conduitOuter * pxPerM);
    ctx.stroke();
  }
  ctx.lineCap = "butt";

  return buildNormalMapFromCanvas(canvas, 1.45);
}

/**
 * Tileable dark steel panel texture (beveled plate grid, rivets, value noise) shared by
 * booth slabs, pillars, and pylons — replaces the flat plastic-looking colors.
 * @returns {THREE.CanvasTexture}
 */
function buildPanelTexture() {
  const rand = makeCityRng(933);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#8492a7";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 120; i += 1) {
    const v = 92 + Math.floor(rand() * 38);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 8},0.35)`;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 4 + rand() * 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2×2 beveled panel grid with highlight/shadow edges and corner rivets.
  const cell = size / 2;
  for (let gx = 0; gx < 2; gx += 1) {
    for (let gy = 0; gy < 2; gy += 1) {
      const x = gx * cell;
      const y = gy * cell;
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
      ctx.strokeStyle = "rgba(160,170,185,0.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4, y + 4, cell - 8, cell - 8);
      ctx.fillStyle = "rgba(8,9,12,0.8)";
      for (const [rx, ry] of [[10, 10], [cell - 10, 10], [10, cell - 10], [cell - 10, cell - 10]]) {
        ctx.beginPath();
        ctx.arc(x + rx, y + ry, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // * SHIPPED UN-REPEATED, deliberately. This used to carry a global repeat(2,2) that every
  // * consumer inherited regardless of how big its faces were, so a 1.5 m pylon face and an
  // * 11.4 m conduit wore the same two tiles — 4.5:1 and 30:1 stretch, rivets pulled into
  // * ovals and the panel grid smeared into long streaks. Each call site now sets its own
  // * repeat from real metres (see panelSurface in buildDeck). Do not restore a global one.
  tex.anisotropy = 4;
  return tex;
}

/**
 * Surface set for the podium's drivable ramp: transverse anti-slip tread over the face, with
 * dark vent slats and a faint amber energy line confined to the lowest 20% where the frustum
 * meets the deck — so the podium still reads as a powered machine at its base without
 * pretending the part carts drive on is a wall.
 * * Amber, not cyan — the gradient is rgba(255,178,44,…). Do not "fix" it back.
 * * "Gnomon" used to mean the podium itself; the gnomon is now the standing blade on the
 * * level group (see GNOMON_TIP_Y), so this says podium to keep the two apart.
 * @returns {{ map: THREE.CanvasTexture, normalMap: THREE.CanvasTexture,
 *   roughnessMap: THREE.CanvasTexture }}
 */
function buildRampTexture() {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext("2d");

  // * SQUARE, and it has to stay square: buildNormalMapFromCanvas reads srcCanvas.width as
  // * the size for BOTH axes, so the old 256x64 grille could never have produced a normal.
  // * Canvas y runs top-down and UV v bottom-up (CanvasTexture flipY), so canvas TOP is the
  // * crown and canvas BOTTOM is where the frustum meets the deck.
  ctx.fillStyle = "#535d70";
  ctx.fillRect(0, 0, S, S);

  const SKIRT_TOP = Math.round(S * 0.8); // lowest 20% = the machine band

  // * TRANSVERSE ANTI-SLIP TREAD over the drivable face. Bars run around the perimeter,
  // * i.e. across the direction of travel, which is what tread is for — carts climb this
  // * radially. Height variation between bars keeps it from reading as a printed stripe.
  for (let y = 6; y < SKIRT_TOP - 4; y += 13) {
    const v = 108 + ((y / 13) % 3) * 7;
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 9})`;
    ctx.fillRect(0, y, S, 7);
    // Chamfer on the leading edge so the normal pass gets a real slope, not a step.
    ctx.fillStyle = "rgba(150,158,172,0.20)";
    ctx.fillRect(0, y, S, 2);
    ctx.fillStyle = "rgba(6,7,10,0.35)";
    ctx.fillRect(0, y + 7, S, 2);
  }

  // * VENT SLATS + GLOW LINE, confined to the lowest 20% where the frustum meets the deck.
  // * They used to run the full height of a surface players drive on, which is why this read
  // * as a wall: vent slats belong on machinery, not on a ramp.
  ctx.fillStyle = "#1b1e24";
  ctx.fillRect(0, SKIRT_TOP, S, S - SKIRT_TOP);
  ctx.fillStyle = "rgba(8,9,12,0.75)";
  for (let x = 4; x < S; x += 12) {
    ctx.fillRect(x, SKIRT_TOP + 6, 5, S - SKIRT_TOP - 12);
  }
  const grad = ctx.createLinearGradient(0, SKIRT_TOP + 8, 0, S - 2);
  grad.addColorStop(0, "rgba(255,178,44,0)");
  grad.addColorStop(0.55, "rgba(255,178,44,0.32)");
  grad.addColorStop(1, "rgba(255,178,44,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, SKIRT_TOP + 8, S, S - SKIRT_TOP - 10);

  // * NO top rail highlight. The old texture painted a 2 px "rail" highlight along the crest
  // * of a ramp that has no rail on it — a lit edge with nothing casting it.

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;

  // * Relief is the half that actually reads here. Measured 08-02: the ramp sits at a median
  // * of 12.2/255 against the flat deck's 2.4, because a 9.8 deg face catches the low sun the
  // * deck cannot — and toggling a normal on it moved 10.4% of the frame where the same test
  // * on the deck moved 0.86%, below the noise floor. Hence a normal map here and none on the
  // * deck (see the item 34 note by deckMesh).
  const normalMap = buildNormalMapFromCanvas(canvas, 1.8);

  // * Tyres burnish the tread tops; the gaps between bars stay rough.
  const rCanvas = document.createElement("canvas");
  rCanvas.width = S;
  rCanvas.height = S;
  const rctx = rCanvas.getContext("2d");
  // * Values are chosen so the AREA-WEIGHTED MEAN lands near the flat 0.45 this material used
  // * before, not above it. A first pass averaged ~0.65 and cost the ramp 24% of its
  // * luminance and 30% of its p95 — the low sun's specular is most of what lights this face,
  // * and roughening it globally is exactly the "make the raking light read -> take light
  // * away" failure the pass forbids. Variation is the point; a duller surface is not.
  // * Bars cover 7 px of every 13, so they carry ~54% of the drivable face and the plate
  // * value dominates the rest. Weighted mean here is ~0.35, i.e. GLOSSIER than the flat 0.45
  // * this surface had, which is what keeps the highlights.
  rctx.fillStyle = "#707070"; // 0.44 — plate between the bars
  rctx.fillRect(0, 0, S, S);
  for (let y = 6; y < SKIRT_TOP - 4; y += 13) {
    rctx.fillStyle = "#474747"; // 0.28 — bar tops, burnished by tyres
    rctx.fillRect(0, y, S, 7);
  }
  rctx.fillStyle = "#8f8f8f"; // 0.56 — the vent band never gets driven on
  rctx.fillRect(0, SKIRT_TOP, S, S - SKIRT_TOP);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);

  for (const t of [map, normalMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    // * 16, not the old 10. The frustum is an OCTAGON, so a repeat that is not a multiple of
    // * 8 phase-shifts the pattern at every facet seam and no two faces match — the old 10
    // * gave 1.25 tiles per facet. 16 is two tiles per facet, landing each seam on a tile
    // * boundary, and at ~3.1 m x 2.9 m per tile the texels stay square.
    t.repeat.set(16, 1);
    t.needsUpdate = true;
  }
  return { map, normalMap, roughnessMap };
}

/**
 * Radial soft-falloff texture for the sun disc and halos. The old flat-opacity
 * additive circles rendered their geometry rims as visible rings once ACES + the
 * arena exposure bump brightened the sky (07-17 run-2 photo: "circles behind the
 * sun"), and the hard flat-bright disc fed the bloom pass a saturated plate whose
 * separable blur streaks read as a cross flare. Gradient RGB multiplies the
 * material color, so each layer keeps its authored tint.
 *
 * @param {Array<[number, string]>} stops createRadialGradient color stops.
 * @returns {THREE.CanvasTexture}
 */
/**
 * Mulberry32-style seeded RNG for the alien city's window layout, so the skyline is the
 * same city on every load instead of rerolling. Same shape as backroomsSupermarket.js's
 * `makeRng`; kept local per that file's precedent — see the BACKLOG note about promoting
 * the three copies to a shared util.
 * @param {number} seed
 * @returns {() => number}
 */
function makeCityRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSoftDiscTexture(stops) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  for (const [t, color] of stops) grad.addColorStop(t, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Vertical soft-falloff strip texture (white, alpha-graded top→bottom) for the
 * horizon haze band and god-ray shafts. Same run-2 lesson as the sun/halos: any
 * flat-opacity additive plane renders its geometry edge as a visible line under
 * ACES + the arena exposure bump — Wyatt's run-2 "cross" was the untextured haze
 * cylinder (horizontal arm) and shaft planes (vertical arm) doing exactly that.
 *
 * @param {Array<[number, string]>} stops createLinearGradient stops, v=0 → v=1.
 * @returns {THREE.CanvasTexture}
 */
function buildSoftStripTexture(stops) {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  // * Canvas y runs top-down; UV v runs bottom-up. Flip so stop 0 = v 0 (bottom).
  const grad = ctx.createLinearGradient(0, 128, 0, 0);
  for (const [t, color] of stops) grad.addColorStop(t, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sunset gradient for the sky dome — deep indigo zenith → dusk magenta → ember horizon —
 * plus faint horizon haze bands, sparse high stars, and one fading jet contrail.
 * @returns {THREE.CanvasTexture}
 */
/**
 * Builds the 1024×512 seeded golden-hour sky dome texture: vertical indigo→plum→ember
 * gradient pinned to `#ff5a22` at the waterline (`t = 0.505`), azimuthal sunset warmth
 * aligned to `SUN_AZIMUTH`, layered sunlit stratocumulus + wispy cirrus decks, and
 * chase-FOV dusk stars on the anti-sun hemisphere.
 * @returns {THREE.CanvasTexture}
 */
function buildSkyTexture() {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // * Moodier golden-hour: deeper indigo zenith, longer dusk magenta, softer ember melt.
  // * The dome puts the HORIZON at t = 0.5, so the whole ramp has to finish by then —
  // * authored across the full canvas it ran the ember below the waterline where the
  // * ocean hides it, leaving an indigo night sky over a lit sea.
  // * Stops are NOT a uniform rescale: the three warm ones are packed into the last
  // * ~0.065 so the ember is a band hugging the water (+10.8° / +5.4° / +1.8°) instead
  // * of a wash. The chase camera tops out near +27°, so the upper half of the play
  // * frame keeps its plum and indigo — bright horizon, dark sky, which is the point.
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, "#060318"); // zenith — near-black indigo
  grad.addColorStop(0.3, "#2d2150");
  grad.addColorStop(0.395, "#4a1538");
  grad.addColorStop(0.44, "#8a2848");
  grad.addColorStop(0.47, "#c94a32");
  grad.addColorStop(0.49, "#e86830"); // ember band, tight to the waterline
  // * Must track CONFIG.postFx.fog.zanzibar.color — the ocean fogs to that hex at
  // * distance, so this is the colour the sky has to be AT the waterline (t = 0.5),
  // * not merely at the bottom of the canvas, or the two meet in a hard step.
  grad.addColorStop(0.505, "#ff5a22"); // horizon melt colour matching fog
  grad.addColorStop(1.0, "#ff5a22"); // held below the waterline — occluded by the ocean
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // * Three.js SphereGeometry maps u = ((PI - azimuth) / (2*PI)) mod 1 (verified numerically:
  // * u=0 -> -X, u=0.25 -> +Z, u=0.5 -> +X, u=0.75 -> -Z). All horizontal features wrap
  // * across [0, -w, +w] so the u=0/1 seam stays completely invisible.
  const sunU = ((((Math.PI - SUN_AZIMUTH) / (Math.PI * 2)) % 1) + 1) % 1;
  const sunX = sunU * w;
  const wrapOffsets = [0, -w, w];

  /** Shortest signed horizontal delta in [-0.5, 0.5] from sunU. */
  const sunDeltaU = (u) => {
    let d = u - sunU;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    return d;
  };

  // Azimuthal sunset glow — warmer molten apricot dome centered over SUN_AZIMUTH so
  // the sun hemisphere radiates dusk energy while the opposite horizon stays deeper plum.
  for (const ox of wrapOffsets) {
    ctx.save();
    ctx.translate(sunX + ox, h * 0.468);
    ctx.scale(2.8, 0.72);
    const glow = ctx.createRadialGradient(0, 0, 8, 0, 0, 128);
    glow.addColorStop(0.0, "rgba(255, 178, 96, 0.42)");
    glow.addColorStop(0.42, "rgba(255, 118, 56, 0.22)");
    glow.addColorStop(0.78, "rgba(210, 62, 64, 0.08)");
    glow.addColorStop(1.0, "rgba(210, 62, 64, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 128, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Seeded RNG so the sky dome never shifts between captures or reloads.
  const skyRng = makeCityRng(0x5ca1d03e);

  // Seamless periodic 2D value-noise FBM for organic sculpted sunset clouds (zero
  // airbrushed oval blobs, zero u=0/1 wrap seam). Evaluated on an offscreen cloud strip
  // covering the horizon-to-mid-sky band (+2°..+42° elevation) and composited once.
  {
    const cw = 512;
    const ch = 128; // covers y = h * 0.25 .. h * 0.50 (elevation +45° down to 0°)
    const cloudCanvas = document.createElement("canvas");
    cloudCanvas.width = cw;
    cloudCanvas.height = ch;
    const cctx = cloudCanvas.getContext("2d");
    const img = cctx.createImageData(cw, ch);
    const data = img.data;

    // Seeded 32×32 periodic permutation grid for fast tileable value noise.
    const GRID = 32;
    const grid = new Float32Array(GRID * GRID);
    for (let i = 0; i < grid.length; i += 1) grid[i] = skyRng();
    const smooth = (t) => t * t * (3 - 2 * t);
    const samplePeriodic = (x, y, px, py) => {
      const gx = ((x % px) + px) % px;
      const gy = ((y % py) + py) % py;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const x1 = (x0 + 1) % px;
      const y1 = (y0 + 1) % py;
      const fx = smooth(gx - x0);
      const fy = smooth(gy - y0);
      const ix0 = x0 % GRID;
      const ix1 = x1 % GRID;
      const iy0 = (y0 % GRID) * GRID;
      const iy1 = (y1 % GRID) * GRID;
      const a = grid[iy0 + ix0] + (grid[iy0 + ix1] - grid[iy0 + ix0]) * fx;
      const b = grid[iy1 + ix0] + (grid[iy1 + ix1] - grid[iy1 + ix0]) * fx;
      return a + (b - a) * fy;
    };
    const cloudFbm = (u, v) => {
      // Stretch horizontally more than vertically so clouds read as windswept ocean strata.
      const x = u * 8.0;
      const y = v * 4.5;
      // Two grid cells per x unit close the 16-cell warp exactly at the sky seam.
      const wx = samplePeriodic(x * 2.0 + 4.1, y * 1.4 + 2.3, 16, 16) - 0.5;
      const wy = samplePeriodic(x * 2.0 + 9.7, y * 1.4 + 6.8, 16, 16) - 0.5;
      const px = x + wx * 1.15;
      const py = y + wy * 0.55;
      let val = 0;
      val += samplePeriodic(px * 1.0, py * 1.0, 8, 8) * 0.50;
      val += samplePeriodic(px * 2.0, py * 2.0, 16, 16) * 0.27;
      val += samplePeriodic(px * 4.0, py * 4.0, 32, 32) * 0.14;
      val += samplePeriodic(px * 8.0, py * 8.0, 32, 32) * 0.09;
      return val;
    };

    for (let py = 0; py < ch; py += 1) {
      // v=0 at top of cloud strip (+45°), v=1 at horizon (0°).
      const v = py / (ch - 1);
      // Perspective foreshortening: lower clouds compress vertically into sleek horizon bands.
      const vPersp = Math.pow(v, 0.72) * 1.45;
      // Vertical envelope: fade out cleanly near top (+42°) and right above the waterline (+2.5°).
      const envTop = Math.min(1, Math.max(0, (v - 0.04) / 0.24));
      const envBot = Math.min(1, Math.max(0, (0.94 - v) / 0.16));
      const vEnv = smooth(envTop) * smooth(envBot);
      if (vEnv <= 0.001) continue;

      for (let px = 0; px < cw; px += 1) {
        const u = px / cw;
        const du = sunDeltaU(u);
        const sunAlign = Math.cos(du * Math.PI * 2) * 0.5 + 0.5;
        const n = cloudFbm(u, vPersp);
        // Sculpt crisp cloud silhouettes with open sky gaps between decks.
        const density = Math.min(1, Math.max(0, (n - 0.43) / 0.24)) * vEnv;
        if (density <= 0.004) continue;

        // Directional self-shadowing: sample slightly toward the sun and downward to find
        // sunlit undersides vs shaded cloud tops (real sunset rim-lighting).
        const stepU = -Math.sin(du * Math.PI * 2) * 0.0045;
        const nLower = cloudFbm((u + stepU + 1) % 1, vPersp + 0.055);
        const nUpper = cloudFbm(u, Math.max(0, vPersp - 0.065));
        const rimEdge = Math.min(1, Math.max(0, (n - nLower) * 3.8 + 0.28));
        const topShade = Math.min(1, Math.max(0, (nUpper - n) * 2.5 + 0.45));

        // Base shaded cloud body: deep dusk indigo-plum away from sun, warm burgundy near sun.
        const bodyR = 28 + sunAlign * 44;
        const bodyG = 9 + sunAlign * 14;
        const bodyB = 34 + (1 - sunAlign) * 20;

        // Sunlit rim color: fiery amber-coral near the sun, muted rose-coral away from sun.
        const rimPower = Math.pow(sunAlign, 1.8);
        const litR = 175 + rimPower * 80;
        const litG = 52 + rimPower * 112;
        const litB = 58 + rimPower * 22;

        // Thin hot gold silver-lining strictly on cloud edges facing the low sun.
        const silver = Math.pow(Math.max(0, rimEdge - 0.52) / 0.48, 2.0) * Math.pow(sunAlign, 2.8) * (0.4 + 0.6 * v);
        const litMix = Math.min(1, rimEdge * (0.46 + 0.52 * rimPower) * (1.0 - topShade * 0.42));

        let r = bodyR + (litR - bodyR) * litMix + silver * 75;
        let g = bodyG + (litG - bodyG) * litMix + silver * 82;
        let b = bodyB + (litB - bodyB) * litMix + silver * 42;

        // Subtle horizon atmospheric haze tinting low clouds toward warm ember.
        const lowHaze = Math.pow(Math.max(0, (v - 0.62) / 0.38), 1.6) * 0.55;
        r = r + (248 - r) * lowHaze;
        g = g + (96 - g) * lowHaze;
        b = b + (42 - b) * lowHaze;

        const idx = (py * cw + px) * 4;
        data[idx + 0] = Math.min(255, Math.max(0, Math.round(r)));
        data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
        data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
        data[idx + 3] = Math.min(255, Math.round(Math.pow(density, 0.85) * 218));
      }
    }
    cctx.putImageData(img, 0, 0);
    ctx.drawImage(cloudCanvas, 0, h * 0.25, w, h * 0.25);
  }

  // Subtle wispy high cirrus streaks (+18°..+38° elevation) catching warm sunset color.
  for (let i = 0; i < 16; i += 1) {
    const u = skyRng();
    const cx = u * w;
    const cy = h * (0.29 + skyRng() * 0.11);
    const len = 52 + skyRng() * 98;
    const thick = 2 + skyRng() * 4.5;
    const tilt = (skyRng() - 0.5) * 10;
    const sunAlign = Math.cos(sunDeltaU(u) * Math.PI * 2) * 0.5 + 0.5;
    const r = Math.round(170 + sunAlign * 85);
    const g = Math.round(68 + sunAlign * 92);
    const b = Math.round(92 + sunAlign * 18);
    const alpha = 0.05 + sunAlign * 0.09;
    for (const ox of wrapOffsets) {
      const gx = cx + ox;
      if (gx + len < -20 || gx - len > w + 20) continue;
      const cg = ctx.createLinearGradient(gx - len * 0.5, cy - tilt, gx + len * 0.5, cy + tilt);
      cg.addColorStop(0, `rgba(${r},${g},${b},0)`);
      cg.addColorStop(0.35, `rgba(${r},${g},${b},${alpha})`);
      cg.addColorStop(0.65, `rgba(${r},${g},${b},${alpha * 0.8})`);
      cg.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.strokeStyle = cg;
      ctx.lineWidth = thick;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(gx - len * 0.5, cy - tilt);
      ctx.quadraticCurveTo(gx, cy - thick * 0.7, gx + len * 0.5, cy + tilt);
      ctx.stroke();
    }
  }

  // Horizon ember melt veil — guarantees clouds feather cleanly into #ff5a22 before
  // the waterline (t = 0.505) so the ocean fog seam remains mathematically zero-step.
  const meltTop = Math.floor(h * 0.474);
  const meltBot = Math.ceil(h * 0.512);
  const meltGrad = ctx.createLinearGradient(0, meltTop, 0, meltBot);
  meltGrad.addColorStop(0.0, "rgba(255, 90, 34, 0)");
  meltGrad.addColorStop(0.65, "rgba(255, 90, 34, 0.55)");
  meltGrad.addColorStop(0.86, "rgba(255, 90, 34, 1)");
  meltGrad.addColorStop(1.0, "rgba(255, 90, 34, 1)");
  ctx.fillStyle = meltGrad;
  ctx.fillRect(0, meltTop, w, meltBot - meltTop);

  // Subtle dusk stars — upper sky + anti-sun chase-FOV stars (+15°..+40° elevation)
  // so twilight feels deep without competing with the golden sun glare.
  for (let i = 0; i < 92; i += 1) {
    const u = skyRng();
    const sunAlign = Math.cos(sunDeltaU(u) * Math.PI * 2) * 0.5 + 0.5;
    const inChaseBand = i >= 44;
    const cy = inChaseBand
      ? h * (0.28 + skyRng() * 0.13) // +16°..+40° elevation (visible in chase camera)
      : skyRng() * h * 0.28; // upper dome
    const glareMask = inChaseBand ? Math.max(0, 1 - sunAlign * 1.15) : 1 - sunAlign * 0.4;
    const alpha = (0.1 + skyRng() * 0.28) * glareMask;
    if (alpha < 0.04) continue;
    const warm = skyRng() < 0.35;
    const sz = skyRng() < 0.2 ? 2 : 1;
    ctx.fillStyle = warm
      ? `rgba(255, 224, 198, ${alpha})`
      : `rgba(218, 220, 255, ${alpha})`;
    ctx.fillRect(u * w, cy, sz, sz);
  }

  // One high contrail catching golden dusk light, faded at both ends.
  const trail = ctx.createLinearGradient(220, 152, 790, 196);
  trail.addColorStop(0, "rgba(255,196,154,0)");
  trail.addColorStop(0.42, "rgba(255,196,154,0.16)");
  trail.addColorStop(0.62, "rgba(255,196,154,0.10)");
  trail.addColorStop(1, "rgba(255,196,154,0)");
  ctx.strokeStyle = trail;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(220, 152);
  ctx.lineTo(790, 196);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Small equirect sunset environment texture for scene.environment while this level is
 * loaded: ember horizon over dark teal water under an indigo sky, with a hot blob at the
 * sun azimuth. Three.js PMREMs equirect environment textures internally — this is a
 * one-time bake at load, entirely outside the composer pipeline.
 * @returns {THREE.CanvasTexture}
 */
function buildSunsetEnvTexture() {
  const w = 128;
  const h = 64;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, "#40385f"); // zenith
  grad.addColorStop(0.34, "#815289");
  grad.addColorStop(0.46, "#a03a52");
  grad.addColorStop(0.5, "#ff7a36"); // horizon line
  grad.addColorStop(0.56, "#7a3a30"); // near water catching ember
  grad.addColorStop(0.75, "#31526c"); // teal water
  grad.addColorStop(1.0, "#081a22"); // nadir
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // * Hot sun blob on the horizon at the sun azimuth. Phase is NOT irrelevant — three's
  // * equirectUv() is `atan(dir.z, dir.x) * RECIPROCAL_PI2 + 0.5`, and dropping that +0.5
  // * put the blob at u = 0.390 when the sun is at u = 0.890: exactly 180° out, so every
  // * specular in the arena was lit from behind the camera instead of from the sun.
  const sunU = (((SUN_AZIMUTH / (Math.PI * 2)) + 0.5) % 1) * w;
  const blob = ctx.createRadialGradient(sunU, h / 2, 0, sunU, h / 2, 14);
  blob.addColorStop(0, "rgba(255, 226, 170, 0.95)");
  blob.addColorStop(0.35, "rgba(255, 150, 70, 0.55)");
  blob.addColorStop(1, "rgba(255, 110, 50, 0)");
  ctx.fillStyle = blob;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a deterministic 256×256 seamless RGBA ocean detail atlas (`DataTexture`, mipmapped):
 * - R, G: Analytic wave slope (dh/dx, dh/dz) synthesized from 20 periodic wind-aligned
 *   Fourier wave harmonics — crisp short-crested capillary & chop facets with zero tile seams.
 * - B: 4-octave periodic domain-warped FBM turbulent sea-foam cloud density.
 * - A: Organic lacy sea-foam web & aerated bubble breakup (replaces raw Voronoi polygons).
 *
 * Uses precomputed 1D sin/cos tables so generation runs in ~5 ms with zero per-pixel trig.
 * @returns {THREE.DataTexture}
 */
function buildOceanDetailTexture() {
  const rand = makeCityRng(9351);
  const size = 256;
  const twoPiOverN = (Math.PI * 2) / size;

  // 20 periodic directional wave modes spanning medium wind chop to fine capillary ripples.
  // Integer wave numbers (kx, ky) guarantee exact periodicity on [0, size).
  const modes = [];
  const windAngle = -0.57; // matches Sundial's coastal breeze (~(0.84, -0.54))
  for (let i = 0; i < 20; i += 1) {
    const tier = i / 19;
    const radius = 2 + Math.round(tier * tier * 16 + rand() * 2.5);
    // Anisotropic directional spread around wind axis + cross-wave scatter for diamond facets.
    const spread = (i % 3 === 0 ? 1.35 : 0.65) * (rand() - 0.5) * 2.0;
    const ang = windAngle + spread;
    let kx = Math.round(Math.cos(ang) * radius);
    let ky = Math.round(Math.sin(ang) * radius);
    if (kx === 0 && ky === 0) kx = 2;
    const kLen = Math.hypot(kx, ky);
    // Phillips-inspired slope amplitude weighting: crisp mid-high facets without white noise.
    const amp = (0.34 + 0.66 * rand()) / Math.pow(kLen, 0.72);
    const phase = rand() * Math.PI * 2;
    const cosX = new Float32Array(size);
    const sinX = new Float32Array(size);
    const cosY = new Float32Array(size);
    const sinY = new Float32Array(size);
    for (let p = 0; p < size; p += 1) {
      const ax = kx * p * twoPiOverN + phase;
      const ay = ky * p * twoPiOverN;
      cosX[p] = Math.cos(ax);
      sinX[p] = Math.sin(ax);
      cosY[p] = Math.cos(ay);
      sinY[p] = Math.sin(ay);
    }
    modes.push({ sx: kx * amp, sy: ky * amp, cosX, sinX, cosY, sinY });
  }

  // Periodic value-noise grids for organic turbulent sea-foam (B) and lacy breakup (A).
  const makeGrid = (g) => Float32Array.from({ length: g * g }, () => rand());
  const g8 = makeGrid(8);
  const g16 = makeGrid(16);
  const g32 = makeGrid(32);
  const g64 = makeGrid(64);
  const samplePeriodic = (grid, g, u, v) => {
    const x = (((u % 1) + 1) % 1) * g;
    const y = (((v % 1) + 1) % 1) * g;
    const x0 = Math.floor(x) & (g - 1);
    const y0 = Math.floor(y) & (g - 1);
    const x1 = (x0 + 1) & (g - 1);
    const y1 = (y0 + 1) & (g - 1);
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = grid[y0 * g + x0];
    const b = grid[y0 * g + x1];
    const c = grid[y1 * g + x0];
    const d = grid[y1 * g + x1];
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };
  const fbm = (u, v) =>
    samplePeriodic(g8, 8, u, v) * 0.46
    + samplePeriodic(g16, 16, u + 0.17, v + 0.31) * 0.28
    + samplePeriodic(g32, 32, u + 0.43, v + 0.11) * 0.17
    + samplePeriodic(g64, 64, u + 0.71, v + 0.59) * 0.09;

  const slopesX = new Float32Array(size * size);
  const slopesY = new Float32Array(size * size);
  let maxSlope = 1e-4;
  for (let y = 0; y < size; y += 1) {
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      let gx = 0;
      let gy = 0;
      for (let m = 0; m < modes.length; m += 1) {
        const md = modes[m];
        // d/dx [cos(kx*x + ky*y + ph)] = -kx * sin(kx*x + ky*y + ph)
        const s = md.sinX[x] * md.cosY[y] + md.cosX[x] * md.sinY[y];
        gx -= md.sx * s;
        gy -= md.sy * s;
      }
      const idx = row + x;
      slopesX[idx] = gx;
      slopesY[idx] = gy;
      const mag = Math.max(Math.abs(gx), Math.abs(gy));
      if (mag > maxSlope) maxSlope = mag;
    }
  }

  const invScale = 0.48 / maxSlope;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = row + x;
      // Domain-warped organic sea-foam cloud (B).
      const wx = samplePeriodic(g8, 8, u + 0.23, v + 0.61) - 0.5;
      const wy = samplePeriodic(g8, 8, u + 0.79, v + 0.19) - 0.5;
      const cloud = fbm(u + wx * 0.14, v + wy * 0.14);
      // Soft wispy lacy sea-foam filaments via ridged domain-warped FBM + fine bubbles (A).
      const n1 = samplePeriodic(g16, 16, u + wx * 0.22 + 0.37, v + wy * 0.22 + 0.13);
      const n2 = samplePeriodic(g32, 32, u - wy * 0.15 + 0.51, v + wx * 0.15 + 0.67);
      const n3 = samplePeriodic(g64, 64, u + 0.11, v + 0.83);
      const ridge1 = 1 - Math.abs(n1 * 2 - 1);
      const ridge2 = 1 - Math.abs(n2 * 2 - 1);
      const lace = Math.min(1, Math.max(0, ridge1 * ridge1 * 0.56 + ridge2 * ridge2 * 0.32 + n3 * 0.24));

      const o = idx * 4;
      data[o] = Math.round(Math.min(1, Math.max(0, 0.5 + slopesX[idx] * invScale)) * 255);
      data[o + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + slopesY[idx] * invScale)) * 255);
      data[o + 2] = Math.round(Math.min(1, Math.max(0, cloud)) * 255);
      data[o + 3] = Math.round(lace * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Diagonal hazard stripes for corner bollards — 256×256 seeded steel-paint wear with
 * top/bottom seam collars, rivets, and chipped scratches. Deterministic across loads.
 * @returns {THREE.CanvasTexture}
 */
function buildHazardStripeTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeCityRng(0x50d1a2);

  // Warm industrial amber-gold base with subtle vertical metallic gradient.
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0.0, "#c89212");
  baseGrad.addColorStop(0.5, "#dfa818");
  baseGrad.addColorStop(1.0, "#b6810e");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Bold diagonal charcoal hazard stripes.
  ctx.strokeStyle = "#14161c";
  ctx.lineWidth = 46;
  for (let x = -size; x < size * 2; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, size + 24);
    ctx.lineTo(x + size + 24, -24);
    ctx.stroke();
  }

  // Subtle horizontal metallic grain across the cylindrical drum.
  for (let y = 0; y < size; y += 3) {
    const bright = rng() < 0.5;
    ctx.fillStyle = bright ? "rgba(255,244,210,0.035)" : "rgba(10,12,18,0.05)";
    ctx.fillRect(0, y, size, 1);
  }

  // Recessed machined steel trim collars at top and bottom of the painted drum.
  ctx.fillStyle = "#1f232c";
  ctx.fillRect(0, 0, size, 16);
  ctx.fillRect(0, size - 16, size, 16);
  ctx.fillStyle = "rgba(255,220,145,0.22)";
  ctx.fillRect(0, 16, size, 2);
  ctx.fillRect(0, size - 18, size, 2);

  // Rivet dots along both collar bands.
  for (let rx = 16; rx < size; rx += 32) {
    for (const ry of [8, size - 8]) {
      ctx.fillStyle = "rgba(10,12,16,0.75)";
      ctx.beginPath();
      ctx.arc(rx + 1, ry + 1, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(185,192,205,0.5)";
      ctx.beginPath();
      ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Seeded impact scratches and chipped paint revealing bare steel underneath.
  for (let i = 0; i < 48; i += 1) {
    const bareSteel = rng() < 0.55;
    ctx.strokeStyle = bareSteel
      ? `rgba(210,216,226,${0.22 + rng() * 0.28})`
      : `rgba(18,20,26,${0.28 + rng() * 0.25})`;
    ctx.lineWidth = 1.0 + rng() * 2.2;
    const x = rng() * size;
    const y = 20 + rng() * (size - 40);
    const dx = (rng() - 0.5) * 34;
    const dy = (rng() - 0.5) * 20;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dense holographic glyph band for the podium core — 1024×256 seeded technical telemetry
 * with dual vernier rulers, solar-altitude sine trace, segmented data bars, and crisp
 * station callsigns (transparent for additive blending).
 * @returns {THREE.CanvasTexture}
 */
function buildHologlyphTexture() {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const rng = makeCityRng(0x501a491e);

  // Soft vertical wash so the band reads as projected volume, not a hard strip.
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, "rgba(255,178,44,0)");
  wash.addColorStop(0.18, "rgba(255,178,44,0.06)");
  wash.addColorStop(0.5, "rgba(255,200,90,0.12)");
  wash.addColorStop(0.82, "rgba(255,178,44,0.06)");
  wash.addColorStop(1, "rgba(255,178,44,0)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // Outer instrument ruler rails.
  ctx.strokeStyle = "rgba(255,224,148,0.85)";
  ctx.lineWidth = 2.5;
  for (const y of [18, h - 18]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // Inner dashed calibration rails.
  ctx.strokeStyle = "rgba(255,180,60,0.45)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([12, 9]);
  for (const y of [52, h - 52]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Vernier segment ticks (major / mid / minor).
  for (let x = 0; x < w; x += 12) {
    const major = x % 96 === 0;
    const mid = x % 48 === 0;
    ctx.fillStyle = major
      ? "rgba(255,240,196,0.92)"
      : mid
        ? "rgba(255,210,115,0.65)"
        : "rgba(255,185,65,0.38)";
    const th = major ? 26 : mid ? 16 : 9;
    const tw = major ? 3 : 1.5;
    ctx.fillRect(x, 18, tw, th);
    ctx.fillRect(x, h - 18 - th, tw, th);
  }

  // Smooth solar-altitude waveform trace spanning the band seamlessly (periodic over w).
  ctx.strokeStyle = "rgba(255,214,120,0.52)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 4) {
    const a = (x / w) * Math.PI * 2;
    const y = h * 0.5 + Math.sin(a * 3) * 28 + Math.cos(a * 7 + 0.8) * 11;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Seeded telemetry histogram bars.
  for (let x = 8; x < w; x += 14) {
    if (rng() < 0.28) continue;
    const bh = 14 + rng() * 82;
    const alpha = 0.24 + rng() * 0.48;
    ctx.fillStyle = `rgba(255,${158 + Math.floor(rng() * 64)},44,${alpha})`;
    ctx.fillRect(x, (h - bh) * 0.5, 6, bh);
  }

  // Seeded bit-packet clusters.
  for (let i = 0; i < 24; i += 1) {
    const bx = Math.floor(rng() * (w - 72));
    const by = 64 + Math.floor(rng() * 82);
    ctx.fillStyle = "rgba(255,242,202,0.52)";
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        if (rng() < 0.4) continue;
        ctx.fillRect(bx + c * 7, by + r * 7, 5, 5);
      }
    }
  }

  // Fine horizontal holographic scanlines.
  ctx.strokeStyle = "rgba(255,215,128,0.1)";
  ctx.lineWidth = 1;
  for (let y = 26; y < h - 26; y += 5) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Crisp station telemetry callsign chips framed by subtle corner brackets.
  ctx.font = "bold 20px monospace";
  ctx.textBaseline = "middle";
  /** @type {Array<[string, number]>} */
  const chips = [["SUNDIAL", 44], ["SOL-07", 272], ["AZIMUTH", 488], ["GNOMON", 712], ["SYNC", 916]];
  for (const [label, x] of chips) {
    ctx.fillStyle = "rgba(255,236,188,0.82)";
    ctx.fillText(label, x, h * 0.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Inner band — the SECOND register: live instrument data, not station identity.
 *
 * The two bands sit 0.7 m apart on the same axis and counter-rotate, so when the inner one was
 * `glyphTex.clone()` it carried the identical SUNDIAL / SOL-07 / AZIMUTH / GNOMON / SYNC calls,
 * histogram and packet grids at a 3.5× stretch — two copies of one instrument 0.7 m apart. This
 * register is what a station band would actually scroll *under* its own name: ephemeris index,
 * tide table, a numeric ruler, a solar-altitude readout.
 *
 * 1024 × 128 against a 9.74 m × 0.7 m band is 105 px/m across and 183 px/m up. A 256-tall
 * clone gives 105 × 366 on the same surface, i.e. 3.5× anisotropic smear on the only
 * self-describing text in the arena.
 *
 * @returns {THREE.CanvasTexture}
 */
export function buildHoloTelemetryTexture() {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const rng = makeCityRng(0x7c2e5b91);

  // Same wash vocabulary as the outer band, thinner — this register is data, not signage.
  const wash = ctx.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, "rgba(255,178,44,0)");
  wash.addColorStop(0.5, "rgba(255,200,90,0.09)");
  wash.addColorStop(1, "rgba(255,178,44,0)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // Numeric ruler rails, top and bottom.
  ctx.strokeStyle = "rgba(255,224,148,0.7)";
  ctx.lineWidth = 1.5;
  for (const y of [12, h - 12]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Ruler ticks off both rails: 8 px minor, 32 px major.
  for (let x = 0; x < w; x += 8) {
    const major = x % 32 === 0;
    ctx.fillStyle = major ? "rgba(255,240,196,0.8)" : "rgba(255,185,65,0.34)";
    ctx.fillRect(x, 12, major ? 2 : 1, major ? 10 : 5);
    ctx.fillRect(x, h - 12 - (major ? 10 : 5), major ? 2 : 1, major ? 10 : 5);
  }

  // Tide trace — a low, slow wave in the middle of the band, periodic over w so the seam hides.
  ctx.strokeStyle = "rgba(255,206,110,0.5)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 6) {
    const a = (x / w) * Math.PI * 2;
    const y = h * 0.5 + Math.sin(a * 2) * 9 + Math.sin(a * 5 + 1.7) * 3;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Ephemeris row: signed four-figure readings, the instrument's own numbers only.
  ctx.font = "12px monospace";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 26; i += 1) {
    const x = 10 + i * 39 + rng() * 5;
    const v = (rng() * 1.8 - 0.9).toFixed(2);
    ctx.fillStyle = `rgba(255,${196 + Math.floor(rng() * 44)},${96 + Math.floor(rng() * 48)},${0.4 + rng() * 0.34})`;
    ctx.fillText(v, x, rng() < 0.5 ? 30 : h - 30);
  }

  // Tide table columns: short stacked bars, the depth-of-water reading under the trace.
  for (let x = 18; x < w; x += 46) {
    const cols = 3 + Math.floor(rng() * 3);
    for (let c = 0; c < cols; c += 1) {
      const bh = 6 + rng() * 22;
      ctx.fillStyle = `rgba(255,${168 + Math.floor(rng() * 56)},52,${0.18 + rng() * 0.3})`;
      ctx.fillRect(x + c * 5, h * 0.5 - bh * 0.5, 3, bh);
    }
  }

  // Sparse bit packets on the lower rail, same vocabulary as the outer band at half density.
  for (let i = 0; i < 10; i += 1) {
    const bx = Math.floor(rng() * (w - 40));
    ctx.fillStyle = "rgba(255,242,202,0.45)";
    for (let c = 0; c < 5; c += 1) {
      if (rng() < 0.45) continue;
      ctx.fillRect(bx + c * 6, h - 30, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  // * The most grazing-angle surface in the hologram, and the only one carrying characters.
  tex.anisotropy = 8;
  return tex;
}

/**
 * Radial astrolabe dial face for the hologram gnomon plate — 512×512 with 64-degree
 * vernier ticks, segmented orbital arcs, concentric rings, and octagonal station frame.
 * @returns {THREE.CanvasTexture}
 */
function buildHoloDialTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Soft radial projection glow.
  const glow = ctx.createRadialGradient(c, c, 14, c, c, c - 8);
  glow.addColorStop(0, "rgba(255,205,98,0.3)");
  glow.addColorStop(0.55, "rgba(255,160,40,0.1)");
  glow.addColorStop(1, "rgba(255,140,30,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();

  // Concentric calibration rings.
  for (const [r, lw, alpha] of [[0.94, 2.5, 0.78], [0.84, 1.5, 0.42], [0.66, 2.0, 0.7], [0.42, 1.8, 0.62], [0.18, 2.0, 0.75]]) {
    ctx.strokeStyle = `rgba(255,222,144,${alpha})`;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(c, c, c * r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Segmented astrolabe arcs between rings.
  ctx.strokeStyle = "rgba(255,186,78,0.58)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i += 1) {
    const start = i * (Math.PI / 2) + 0.16;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.75, start, start + 0.78);
    ctx.stroke();
  }

  // 64 vernier ticks (8 major cardinal, 8 mid, 48 minor).
  for (let i = 0; i < 64; i += 1) {
    const a = (i / 64) * Math.PI * 2;
    const major = i % 8 === 0;
    const mid = i % 4 === 0;
    const r0 = c * (major ? 0.46 : mid ? 0.74 : 0.85);
    const r1 = c * 0.94;
    ctx.strokeStyle = major
      ? "rgba(255,240,196,0.92)"
      : mid
        ? "rgba(255,205,108,0.62)"
        : "rgba(255,176,68,0.36)";
    ctx.lineWidth = major ? 3.2 : mid ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Octagon outline matching the station deck language.
  ctx.strokeStyle = "rgba(255,206,112,0.72)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = Math.PI / 8 + i * (Math.PI / 4);
    const x = c + Math.cos(a) * c * 0.88;
    const y = c + Math.sin(a) * c * 0.88;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  // Center reticle ring.
  ctx.strokeStyle = "rgba(255,240,200,0.9)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(c, c, 12, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ===== Geometry helpers =====

/**
 * Octagonal prism convex-hull vertices (16 floats × 3), flats aligned to booth angles.
 *
 * @param {number} circumR Circumradius.
 * @param {number} yTop Top face Y.
 * @param {number} yBottom Bottom face Y.
 * @param {number} [topCircumR] Optional distinct top circumradius (frustum).
 * @returns {Float32Array}
 */
function buildOctHullVertices(circumR, yTop, yBottom, topCircumR = circumR) {
  const verts = new Float32Array(OCT_SIDES * 2 * 3);
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Top ring.
    verts[i * 3 + 0] = cos * topCircumR;
    verts[i * 3 + 1] = yTop;
    verts[i * 3 + 2] = sin * topCircumR;
    // Bottom ring.
    const j = OCT_SIDES + i;
    verts[j * 3 + 0] = cos * circumR;
    verts[j * 3 + 1] = yBottom;
    verts[j * 3 + 2] = sin * circumR;
  }
  return verts;
}

/**
 * One octagon-prism trimesh: top, bottom, eight outer walls.
 * No internal radial faces. Shared with the CART-POP-1 Sundial repro.
 *
 * Top winding is (0, i+1, i): increasing angle in XZ gives a -Y cross product, so
 * this order is +Y. Wrong winding with ORIENTED drops a cart through the floor.
 *
 * @param {number} circumR Circumradius in meters.
 * @param {number} yTop Top-face Y in body space.
 * @param {number} yBottom Bottom-face Y in body space.
 * @returns {{
 *   vertices: Float32Array,
 *   indices: Uint32Array,
 *   circumR: number,
 *   yTop: number,
 *   yBottom: number,
 *   sides: number,
 * }}
 */
export function buildOctagonPrismTrimesh(circumR, yTop, yBottom) {
  const n = OCT_SIDES;
  const vertices = new Float32Array(n * 2 * 3);
  for (let i = 0; i < n; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    const c = Math.cos(a) * circumR;
    const s = Math.sin(a) * circumR;
    vertices[i * 3 + 0] = c;
    vertices[i * 3 + 1] = yTop;
    vertices[i * 3 + 2] = s;
    vertices[(n + i) * 3 + 0] = c;
    vertices[(n + i) * 3 + 1] = yBottom;
    vertices[(n + i) * 3 + 2] = s;
  }
  const indices = [];
  const quad = (a, b, c, d) => {
    indices.push(a, b, c, a, c, d);
  };
  for (let i = 1; i < n - 1; i += 1) {
    indices.push(0, i + 1, i);
    indices.push(n, n + i, n + i + 1);
  }
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    quad(i, j, n + j, n + i);
  }
  return {
    vertices,
    indices: new Uint32Array(indices),
    circumR,
    yTop,
    yBottom,
    sides: n,
  };
}

/**
 * Full floor-collider layout for a given deck circumradius. Exported for the floor
 * regression test (tests/zanzibarFloor.test.js).
 *
 * Deck + podium caps: one octagon-prism trimesh each (CART-POP-1). The previous four
 * overlapping cuboids per flat launched supported carts at speed. The podium ramp
 * stays a convex hull, tucked below both planes it meets (PODIUM_TUCK / PODIUM_CREST_TUCK).
 *
 * @param {number} circumR Deck circumradius in meters.
 * @returns {{
 *   deckTrimesh: ReturnType<typeof buildOctagonPrismTrimesh>,
 *   podiumCapTrimesh: ReturnType<typeof buildOctagonPrismTrimesh>,
 *   podiumHull: Float32Array,
 * }}
 */
export function getZanzibarFloorColliderSpec(circumR) {
  return {
    deckTrimesh: buildOctagonPrismTrimesh(circumR, 0, -DECK_THICKNESS),
    podiumCapTrimesh: buildOctagonPrismTrimesh(
      PODIUM_TOP_R, PODIUM_HEIGHT, PODIUM_HEIGHT - PODIUM_CAP_THICKNESS,
    ),
    podiumHull: buildOctHullVertices(
      PODIUM_BASE_R, PODIUM_HEIGHT - PODIUM_CREST_TUCK, -PODIUM_TUCK, PODIUM_TOP_R,
    ),
  };
}

/**
 * Injects multi-directional crossing ocean swells, grazing golden-hour Fresnel sky
 * reflections, sparkling broken sun-path specular, and subtle waterline wave-lap foam
 * into Sundial's dielectric `waterMat`. Designed to compose cleanly BEFORE
 * `waterDeathFx.js`'s `patchWaterMaterialForRipples` — preserves `#include <normal_fragment_maps>`,
 * uses unique varying/uniform names, and chains any existing `onBeforeCompile` /
 * `customProgramCacheKey`.
 *
 * @param {THREE.Material} mat Ocean `MeshPhysicalMaterial` (or mock in tests).
 * @param {{
 *   sunDir: THREE.Vector3,
 *   detail: number,
 *   stationRadius: number,
 *   foamMap?: THREE.Texture,
 *   boothLegs?: THREE.Vector3,
 * }} options
 * @returns {{
 *   uOceanTime: { value: number },
 *   uOceanSunDir: { value: THREE.Vector3 },
 *   uOceanDetail: { value: number },
 *   uOceanStationRadius: { value: number },
 * }}
 */
export function patchSundialOceanMaterial(mat, { sunDir, detail, stationRadius, foamMap, boothLegs }) {
  const oceanUniforms = {
    uOceanTime: { value: 0 },
    uOceanSunDir: { value: sunDir },
    uOceanDetail: { value: detail },
    uOceanStationRadius: { value: stationRadius },
    uFoamCells: { value: foamMap ?? null },
    uHasOceanDetail: { value: foamMap ? 1.0 : 0.0 },
    uBoothLegs: { value: boothLegs ?? new THREE.Vector3() },
  };
  mat.userData.sundialOceanPatched = true;
  mat.userData.sundialOceanUniforms = oceanUniforms;

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === "function") prevOnBeforeCompile(shader, renderer);

    shader.uniforms.uFoamCells = oceanUniforms.uFoamCells;
    shader.uniforms.uHasOceanDetail = oceanUniforms.uHasOceanDetail;
    shader.uniforms.uBoothLegs = oceanUniforms.uBoothLegs;
    shader.uniforms.uOceanTime = oceanUniforms.uOceanTime;
    shader.uniforms.uOceanSunDir = oceanUniforms.uOceanSunDir;
    shader.uniforms.uOceanDetail = oceanUniforms.uOceanDetail;
    shader.uniforms.uOceanStationRadius = oceanUniforms.uOceanStationRadius;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uOceanTime;\nvarying vec3 vOceanWorldPos;",
      )
      .replace(
        "#include <project_vertex>",
        [
          // 4 physical Gerstner/trochoidal swells (local +Z maps to world +Y after -PI/2 X rotation).
          "vec2 seaP = vec2(transformed.x, -transformed.y);",
          "float seaDamp = 1.0 - smoothstep(62.0, 132.0, length(seaP));",
          "if (seaDamp > 0.001) {",
          "\tfloat ph1 = dot(seaP, vec2(0.8480, 0.5300)) * 0.165 + uOceanTime * 1.05;",
          "\tfloat ph2 = dot(seaP, vec2(-0.4650, 0.8853)) * 0.275 - uOceanTime * 1.32;",
          "\tfloat ph3 = dot(seaP, vec2(0.2420, -0.9703)) * 0.460 + uOceanTime * 1.72;",
          "\tfloat ph4 = dot(seaP, vec2(-0.8750, -0.4841)) * 0.780 - uOceanTime * 2.25;",
          "\tfloat w1 = exp(sin(ph1) - 1.0);",
          "\tfloat w2 = exp(sin(ph2) - 1.0);",
          "\tfloat w3 = exp(sin(ph3) - 1.0);",
          "\tfloat w4 = exp(sin(ph4) - 1.0);",
          "\tfloat lift = (w1 - 0.5) * 0.54 + (w2 - 0.5) * 0.34 + (w3 - 0.5) * 0.17 + (w4 - 0.5) * 0.08;",
          "\tvec2 pinch = vec2(0.8480, 0.5300) * (cos(ph1) * 0.16)",
          "\t\t+ vec2(-0.4650, 0.8853) * (cos(ph2) * 0.11)",
          "\t\t+ vec2(0.2420, -0.9703) * (cos(ph3) * 0.05);",
          "\ttransformed.x -= pinch.x * seaDamp;",
          "\ttransformed.y += pinch.y * seaDamp;",
          "\ttransformed.z += lift * seaDamp;",
          "}",
          "#include <project_vertex>",
          "\tvOceanWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
        ].join("\n"),
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform float uOceanTime;",
          "uniform vec3 uOceanSunDir;",
          "uniform float uOceanDetail;",
          "uniform float uOceanStationRadius;",
          "uniform sampler2D uFoamCells;",
          "uniform float uHasOceanDetail;",
          "uniform vec3 uBoothLegs;",
          "varying vec3 vOceanWorldPos;",
          "// Algebraic GGX normal distribution (zero pow(), 100% NaN-safe).",
          "float sundialGgx( float ndh, float alpha ) {",
          "\tfloat a2 = alpha * alpha;",
          "\tfloat d = ndh * ndh * ( a2 - 1.0 ) + 1.0;",
          "\treturn a2 / ( 3.14159265 * d * d + 1e-5 );",
          "}",
          "// 4-wave trochoidal swells with wave-on-wave slope advection + dual rotated spectral detail.",
          "vec3 evalSundialOceanWave( vec2 p, float t, float camDist, float detail, out vec2 microSlope, out vec2 foamNoise ) {",
          "\tfloat farDamp = 1.0 - smoothstep( 145.0, 425.0, camDist );",
          "\tfloat midFade = 1.0 - smoothstep( 110.0, 365.0, camDist );",
          "\tfloat nearFade = 1.0 - smoothstep( 42.0, 240.0, camDist );",
          "\tvec2 pw = p;",
          "\tvec2 slope = vec2( 0.0 );",
          "\tfloat crest = 0.0;",
          "\t// Wave 1 — primary long golden-hour swell",
          "\t{",
          "\t\tvec2 d1 = vec2( 0.8480, 0.5300 );",
          "\t\tfloat ph = dot( pw, d1 ) * 0.165 + t * 1.05;",
          "\t\tfloat w = exp( sin( ph ) - 1.0 );",
          "\t\tvec2 s1 = d1 * ( cos( ph ) * w * 0.235 );",
          "\t\tslope += s1;",
          "\t\tcrest += ( w - 0.44 ) * 0.72;",
          "\t\tpw -= s1 * 1.35;",
          "\t}",
          "\t// Wave 2 — oblique cross swell (creates crisp 3D diamond peaks)",
          "\t{",
          "\t\tvec2 d2 = vec2( -0.4650, 0.8853 );",
          "\t\tfloat ph = dot( pw, d2 ) * 0.275 - t * 1.32;",
          "\t\tfloat w = exp( sin( ph ) - 1.0 );",
          "\t\tvec2 s2 = d2 * ( cos( ph ) * w * 0.195 );",
          "\t\tslope += s2;",
          "\t\tcrest += ( w - 0.44 ) * 0.54;",
          "\t\tpw -= s2 * 1.15;",
          "\t}",
          "\t// Wave 3 — medium wind swell",
          "\t{",
          "\t\tvec2 d3 = vec2( 0.2420, -0.9703 );",
          "\t\tfloat ph = dot( pw, d3 ) * 0.460 + t * 1.72;",
          "\t\tfloat w = exp( sin( ph ) - 1.0 );",
          "\t\tvec2 s3 = d3 * ( cos( ph ) * w * 0.150 * midFade );",
          "\t\tslope += s3;",
          "\t\tcrest += ( w - 0.44 ) * 0.36 * midFade;",
          "\t\tpw -= s3 * 0.85;",
          "\t}",
          "\t// Wave 4 — brisk counter chop (skipped on Low)",
          "\tif ( detail > 0.5 ) {",
          "\t\tvec2 d4 = vec2( -0.8750, -0.4841 );",
          "\t\tfloat ph = dot( pw, d4 ) * 0.780 - t * 2.25;",
          "\t\tfloat w = exp( sin( ph ) - 1.0 );",
          "\t\tslope += d4 * ( cos( ph ) * w * 0.108 * midFade );",
          "\t\tcrest += ( w - 0.44 ) * 0.22 * midFade;",
          "\t}",
          "\t// Dual rotated periodic Fourier capillary normals + reusable organic foam channels.",
          "\tmicroSlope = vec2( 0.0 );",
          "\tfoamNoise = vec2( 0.5, 0.5 );",
          "\tif ( uHasOceanDetail > 0.5 ) {",
          "\t\tvec2 uvA = pw * 0.052 + vec2( 0.029, -0.017 ) * t;",
          "\t\tvec4 detA = texture2D( uFoamCells, uvA );",
          "\t\tvec2 nA = ( detA.rg - 0.5 ) * 2.0;",
          "\t\tvec2 detailS = nA * ( 0.255 * midFade );",
          "\t\tfoamNoise = detA.ba;",
          "\t\tif ( detail > 0.5 ) {",
          "\t\t\tvec2 pRot = vec2( pw.x * 0.7986 - pw.y * 0.6018, pw.x * 0.6018 + pw.y * 0.7986 );",
          "\t\t\tvec2 uvB = pRot * 0.162 + vec2( -0.044, 0.031 ) * t;",
          "\t\t\tvec4 detB = texture2D( uFoamCells, uvB );",
          "\t\t\tvec2 nB_rot = ( detB.rg - 0.5 ) * 2.0;",
          "\t\t\t// Rotate detail B gradient back to world XZ.",
          "\t\t\tvec2 nB = vec2( nB_rot.x * 0.7986 + nB_rot.y * 0.6018, -nB_rot.x * 0.6018 + nB_rot.y * 0.7986 );",
          "\t\t\tdetailS += nB * ( 0.195 * nearFade );",
          "\t\t\tmicroSlope = nB * ( 0.25 * nearFade ) + nA * ( 0.14 * midFade );",
          "\t\t\tfoamNoise = vec2( detA.b * 0.62 + detB.b * 0.38, detB.a * 0.65 + detA.a * 0.35 );",
          "\t\t} else {",
          "\t\t\tmicroSlope = nA * ( 0.14 * midFade );",
          "\t\t}",
          "\t\tslope += detailS;",
          "\t}",
          "\tfloat distScale = 0.30 + 0.70 * farDamp;",
          "\treturn vec3( slope * distScale, crest );",
          "}",
        ].join("\n"),
      )
      .replace(
        "#include <normal_fragment_maps>",
        [
          "#include <normal_fragment_maps>",
          "vec3 sundialOceanWorldN = vec3( 0.0, 1.0, 0.0 );",
          "vec3 sundialOceanMicroN = vec3( 0.0, 1.0, 0.0 );",
          "float sundialOceanCrest = 0.0;",
          "vec2 sundialOceanFoamNoise = vec2( 0.5, 0.5 );",
          "{",
          "\tfloat oceanCamDist = length( cameraPosition - vOceanWorldPos );",
          "\tvec2 oceanMicroSlope = vec2( 0.0 );",
          "\tvec3 oceanWave = evalSundialOceanWave( vOceanWorldPos.xz, uOceanTime, oceanCamDist, uOceanDetail, oceanMicroSlope, sundialOceanFoamNoise );",
          "\tsundialOceanCrest = oceanWave.z;",
          "\tvec3 oceanWorldTilt = vec3( -oceanWave.x, 0.0, -oceanWave.y );",
          "\tnormal = normalize( normal + mat3( viewMatrix ) * oceanWorldTilt );",
          "\tsundialOceanWorldN = normalize( transformDirectionByInverseViewMatrix( normal, viewMatrix ) );",
          "\tsundialOceanMicroN = normalize( sundialOceanWorldN + vec3( -oceanMicroSlope.x, 0.0, -oceanMicroSlope.y ) );",
          "}",
        ].join("\n"),
      )
      .replace(
        "#include <lights_fragment_end>",
        [
          "#include <lights_fragment_end>",
          "{",
          "\tvec3 oceanToCam = cameraPosition - vOceanWorldPos;",
          "\tfloat oceanDist = length( oceanToCam );",
          "\tvec3 oceanVw = oceanToCam / max( oceanDist, 1e-4 );",
          "\tvec2 p = vOceanWorldPos.xz;",
          "\t// Fold the eight corner piles and four booth leg groups into one octant.",
          "\tvec2 sector = vec2( max( abs( p.x ), abs( p.y ) ), min( abs( p.x ), abs( p.y ) ) );",
          "\tvec2 axis = vec2( 0.92387953, 0.38268343 );",
          "\tvec2 perpAxis = vec2( -0.38268343, 0.92387953 );",
          "\tvec2 pile = vec2( dot( sector, axis ) - ( uOceanStationRadius - 1.8 ), dot( sector, perpAxis ) );",
          "\tvec2 leg = vec2( abs( sector.x - uBoothLegs.x ) - uBoothLegs.y, sector.y - uBoothLegs.z );",
          "\tfloat dPile = length( max( abs( pile ) - 0.78, 0.0 ) );",
          "\tfloat dLeg = 1.38 * length( max( abs( leg ) - 0.28, 0.0 ) );",
          "\tfloat dSolid = min( dPile, dLeg );",
          "\t// Grounded octagonal deck shadow (slightly elongated away from the low sunset).",
          "\tvec2 pShad = p + uOceanSunDir.xz * 4.2;",
          "\tfloat octShad = max( max( abs( pShad.x ), abs( pShad.y ) ), ( abs( pShad.x ) + abs( pShad.y ) ) * 0.70710678 );",
          "\tfloat shade = 1.0 - smoothstep( 29.5, 35.5, octShad );",
          "\tfloat underDeck = 1.0 - smoothstep( 28.0, 32.5, max( sector.x, ( sector.x + sector.y ) * 0.70710678 ) );",
          "\tshade = max( shade * 0.85, underDeck );",
          "\t// Subtle concentric surge-wave normal tilt right around pilings & booth legs.",
          "\tvec3 oceanN = sundialOceanWorldN;",
          "\tvec3 microN = sundialOceanMicroN;",
          "\tif ( dSolid < 4.5 ) {",
          "\t\tfloat surgeEnv = ( 1.0 - smoothstep( 0.0, 4.5, dSolid ) ) * 0.24;",
          "\t\tfloat surgeCos = cos( dSolid * 3.4 - uOceanTime * 2.5 + sundialOceanFoamNoise.x * 2.4 );",
          "\t\tvec2 pileDelta = pile.x * axis + pile.y * perpAxis;",
          "\t\tvec2 legDelta = vec2( leg.x * sign( sector.x - uBoothLegs.x ), leg.y );",
          "\t\tvec2 nearD = dPile < dLeg ? pileDelta : legDelta;",
          "\t\tnearD = ( abs( p.x ) > abs( p.y ) ? nearD : nearD.yx ) * sign( p );",
          "\t\tvec2 rad = nearD / max( length( nearD ), 0.08 );",
          "\t\tvec3 surgeTilt = vec3( rad.x, 0.0, rad.y ) * ( surgeCos * surgeEnv );",
          "\t\toceanN = normalize( oceanN + surgeTilt );",
          "\t\tmicroN = normalize( microN + surgeTilt );",
          "\t}",
          "\tfloat oceanNdotV = clamp( dot( oceanN, oceanVw ), 0.0, 1.0 );",
          "\tfloat fresPow = 1.0 - oceanNdotV;",
          "\tfloat fresPow2 = fresPow * fresPow;",
          "\tfloat oceanFresnel = 0.02 + 0.98 * fresPow2 * fresPow2 * fresPow;",
          "\tfloat crestFactor = smoothstep( -0.52, 0.68, sundialOceanCrest );",
          "\t// True directional sun vector aligned to Sundial's low sunset disc.",
          "\tvec3 sunPosW = uOceanSunDir * " + SUN_DISTANCE.toFixed(1) + " + vec3( 0.0, " + SUN_HEIGHT.toFixed(1) + ", 0.0 );",
          "\tvec3 oceanSunL = normalize( sunPosW - vOceanWorldPos );",
          "\tvec2 oceanSunXZ = normalize( uOceanSunDir.xz + vec2( 1e-5 ) );",
          "\t// Replace flat stock PBR wash with physically-grounded marine light transport.",
          "\treflectedLight.indirectDiffuse *= 0.10;",
          "\treflectedLight.directDiffuse *= 0.10;",
          "\treflectedLight.indirectSpecular *= 0.16 * ( 1.0 - 0.65 * shade );",
          "\treflectedLight.directSpecular *= 0.16 * ( 1.0 - 0.80 * shade );",
          "\t// 1) Deep Beer-Lambert water absorption + backlit emerald-turquoise wave-crest SSS.",
          "\tvec3 deepWater = mix( vec3( 0.0025, 0.012, 0.025 ), vec3( 0.009, 0.048, 0.068 ), crestFactor );",
          "\tvec3 sssDir = normalize( oceanSunL + oceanN * 0.42 );",
          "\tfloat sssBack = max( dot( oceanVw, -sssDir ), 0.0 );",
          "\tsssBack = sssBack * sssBack * sssBack;",
          "\tfloat sssSide = max( dot( oceanN, oceanSunL ), 0.0 ) * 0.38 + 0.20;",
          "\tfloat sssDist = 1.0 - smoothstep( 130.0, 340.0, oceanDist );",
          "\tfloat sssAmt = smoothstep( 0.22, 0.94, crestFactor ) * ( sssBack * 1.38 + sssSide * 0.34 ) * sssDist * ( 1.0 - 0.84 * shade );",
          "\tvec3 sssTint = mix( vec3( 0.014, 0.175, 0.155 ), vec3( 0.090, 0.245, 0.145 ), sssBack );",
          "\tvec3 waterBody = ( deepWater + sssTint * sssAmt ) * ( 1.0 - 0.56 * shade );",
          "\treflectedLight.indirectDiffuse += waterBody * ( 1.0 - oceanFresnel * 0.86 );",
          "\t// 2) Elevation-aware cinematic golden-hour sky & sunlit cloud reflection.",
          "\tvec3 oceanRefl = reflect( -oceanVw, oceanN );",
          "\tfloat ry = clamp( oceanRefl.y, 0.0, 1.0 );",
          "\tfloat sunAlign = clamp( dot( normalize( oceanRefl.xz + vec2( 1e-5 ) ), oceanSunXZ ), -1.0, 1.0 ) * 0.5 + 0.5;",
          "\tfloat sa2 = sunAlign * sunAlign;",
          "\tfloat sunGlow = sa2 * sa2;",
          "\tfloat sa8 = sunGlow * sunGlow;",
          "\tfloat sunCore = sa8 * sa8 * sa2;",
          "\tvec3 skyZenith = vec3( 0.022, 0.044, 0.120 );",
          "\tvec3 skyMid = mix( vec3( 0.135, 0.072, 0.160 ), vec3( 0.50, 0.175, 0.105 ), sunGlow );",
          "\tvec3 skyHoriz = mix( vec3( 0.42, 0.140, 0.100 ), vec3( 1.06, 0.37, 0.110 ), sunGlow )",
          "\t\t+ vec3( 0.58, 0.24, 0.065 ) * sunCore * exp( -ry * 9.5 );",
          "\tvec3 skyRefl = mix( skyHoriz, skyMid, smoothstep( 0.0, 0.18, ry ) );",
          "\tskyRefl = mix( skyRefl, skyZenith, smoothstep( 0.14, 0.62, ry ) );",
          "\t// Reflected warm sunlit stratocumulus bands across mid-sky (single sin/cos pair).",
          "\tvec2 cloudUv = oceanRefl.xz / ( ry + 0.18 );",
          "\tfloat cloudBand = sin( cloudUv.x * 1.25 + cloudUv.y * 0.45 ) * cos( cloudUv.y * 0.95 - 0.4 );",
          "\tfloat cloudMask = smoothstep( 0.18, 0.78, cloudBand * 0.5 + 0.5 ) * smoothstep( 0.025, 0.14, ry ) * ( 1.0 - smoothstep( 0.34, 0.72, ry ) );",
          "\tvec3 cloudTint = mix( vec3( 0.20, 0.10, 0.17 ), vec3( 0.90, 0.40, 0.15 ), sunGlow );",
          "\tskyRefl = mix( skyRefl, cloudTint, cloudMask * 0.44 );",
          "\t// Subtle golden perimeter-rim bounce reflection under the station edge.",
          "\tfloat deckOct = max( sector.x, ( sector.x + sector.y ) * 0.70710678 );",
          "\tfloat rimGlow = exp( -abs( deckOct - ( uOceanStationRadius * 0.9239 - 0.5 ) ) * 0.45 ) * ( 1.0 - smoothstep( 55.0, 115.0, oceanDist ) );",
          "\tskyRefl += vec3( 0.32, 0.16, 0.032 ) * rimGlow * ( 0.45 + 0.55 * crestFactor );",
          "\treflectedLight.indirectSpecular += skyRefl * oceanFresnel * ( 0.60 + 0.36 * crestFactor ) * ( 1.0 - 0.78 * shade );",
          "\t// 3) Multi-lobe distance-AA GGX sun glitter column (broken liquid-gold wave facets + sparks).",
          "\tvec3 oceanH = normalize( oceanSunL + oceanVw );",
          "\tfloat oceanNdotH = max( dot( oceanN, oceanH ), 0.0 );",
          "\tfloat microNdotH = max( dot( microN, oceanH ), 0.0 );",
          "\tfloat sunFade = 1.0 - smoothstep( 295.0, 445.0, oceanDist );",
          "\tfloat aBroad = clamp( 0.095 + oceanDist * 0.00020, 0.095, 0.20 );",
          "\tfloat aSharp = clamp( 0.025 + oceanDist * 0.00012, 0.025, 0.082 );",
          "\tfloat aSpark = clamp( 0.012 + oceanDist * 0.00006, 0.012, 0.038 );",
          "\tfloat dBroad = sundialGgx( oceanNdotH, aBroad );",
          "\tfloat dSharp = sundialGgx( microNdotH, aSharp );",
          "\tfloat dSpark = uOceanDetail > 0.5 ? sundialGgx( microNdotH, aSpark ) : 0.0;",
          "\tfloat crestGlint = 0.35 + 0.85 * crestFactor;",
          "\tvec3 sunSpecular = vec3( 0.86, 0.27, 0.045 ) * ( dBroad * 0.055 )",
          "\t\t+ vec3( 1.15, 0.58, 0.16 ) * ( dSharp * ( 0.028 + 0.018 * uOceanDetail ) * crestGlint )",
          "\t\t+ vec3( 1.45, 1.12, 0.68 ) * ( dSpark * 0.0085 * crestGlint );",
          "\tsunSpecular = min( sunSpecular, vec3( 2.45 ) );",
          "\t// 4) Organic shoreline surge foam, grounded aerated wake & sparse open-sea whitecaps.",
          "\tfloat totalFroth = 0.0;",
          "\tfloat aeratedWake = 0.0;",
          "\tif ( dSolid < 7.8 && uHasOceanDetail > 0.5 ) {",
          "\t\tvec2 flow = vec2( -0.36, 0.23 ) * uOceanTime;",
          "\t\tvec4 eddy = texture2D( uFoamCells, ( p + flow + oceanN.xz * 0.8 ) / 14.0 );",
          "\t\tvec4 fineFoam = texture2D( uFoamCells, ( p - flow * 0.55 + ( eddy.rg - 0.5 ) * 1.4 ) / 3.8 );",
          "\t\t// Advect feathery foam trails down-current from the nearest piling or booth leg.",
          "\t\tvec2 pileDelta = pile.x * axis + pile.y * perpAxis;",
          "\t\tvec2 legDelta = vec2( leg.x * sign( sector.x - uBoothLegs.x ), leg.y );",
          "\t\tvec2 local = dPile < dLeg ? pileDelta : legDelta;",
          "\t\tlocal = ( abs( p.x ) > abs( p.y ) ? local : local.yx ) * sign( p );",
          "\t\tfloat drift = dot( local, vec2( 0.84, -0.54 ) );",
          "\t\tfloat across = dot( local, vec2( 0.54, 0.84 ) ) + ( eddy.b - 0.5 ) * 1.8;",
          "\t\tfloat trail = smoothstep( -0.1, 1.1, drift ) * ( 1.0 - smoothstep( 1.2, 5.4, drift ) );",
          "\t\ttrail *= ( 1.0 - smoothstep( 0.10, 1.45, abs( across ) ) ) * ( 0.35 + 0.85 * eddy.b );",
          "\t\tfloat breaker = 0.5 + 0.5 * sin( dSolid * 3.6 - uOceanTime * 2.5 + eddy.b * 3.6 + sundialOceanCrest );",
          "\t\tfloat reach = 0.90 + 1.55 * crestFactor + 1.15 * eddy.b;",
          "\t\tfloat surge = ( 1.0 - smoothstep( 0.0, reach, dSolid ) ) * ( 0.26 + 0.62 * breaker + 0.32 * eddy.b );",
          "\t\tfloat collar = exp( -dSolid * 3.1 ) * ( 0.78 + 0.42 * fineFoam.a );",
          "\t\tfloat organicBreakup = clamp( eddy.b * 0.45 + fineFoam.a * 0.70, 0.0, 1.0 );",
          "\t\tfloat nearMask = 1.0 - smoothstep( 3.8, 7.4, dSolid );",
          "\t\ttotalFroth = smoothstep( 0.30, 0.96, collar + surge * 0.74 + trail * 0.84 ) * smoothstep( 0.20, 0.88, organicBreakup + collar * 0.48 ) * nearMask;",
          "\t\taeratedWake = clamp( ( surge * 0.65 + trail * 0.78 + exp( -dSolid * 1.4 ) * 0.45 ) * nearMask, 0.0, 1.0 );",
          "\t}",
          "\t// Sparse sunlit wind-blown whitecaps on only the steepest breaking wave ridges (High/Ultra).",
          "\tfloat whitecap = 0.0;",
          "\tif ( uOceanDetail > 0.5 ) {",
          "\t\tfloat wcFade = 1.0 - smoothstep( 32.0, 145.0, oceanDist );",
          "\t\twhitecap = smoothstep( 0.76, 1.06, crestFactor + ( sundialOceanFoamNoise.x - 0.5 ) * 0.36 )",
          "\t\t\t* smoothstep( 0.56, 0.90, sundialOceanFoamNoise.y ) * wcFade * 0.22;",
          "\t}",
          "\ttotalFroth = clamp( totalFroth + whitecap * ( 1.0 - totalFroth ), 0.0, 0.92 );",
          "\t// Grounded submerged aerated turbulence (heavily attenuated under deck shadow — never bioluminescent).",
          "\treflectedLight.indirectDiffuse += vec3( 0.012, 0.068, 0.066 ) * aeratedWake * ( 1.0 - 0.86 * shade ) * ( 1.0 - totalFroth * 0.55 );",
          "\t// Directional golden-hour foam shading (warm sunset cream vs cool shadow slate).",
          "\tfloat foamSun = smoothstep( -0.25, 0.75, dot( oceanN, oceanSunL ) );",
          "\tvec3 litFoam = mix( vec3( 0.58, 0.40, 0.34 ), vec3( 1.02, 0.75, 0.53 ), foamSun );",
          "\tvec3 foamCol = mix( litFoam, vec3( 0.16, 0.19, 0.26 ), shade * 0.84 );",
          "\treflectedLight.directSpecular += sunSpecular * sunFade * ( 1.0 - 0.88 * shade ) * ( 1.0 - totalFroth );",
          "\treflectedLight.indirectSpecular *= 1.0 - totalFroth * 0.85;",
          "\treflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, foamCol, totalFroth );",
          "}",
        ].join("\n"),
      );
  };

  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => {
    const base = typeof prevKey === "function" ? prevKey() : "";
    return `${base}|sundialOceanV1`;
  };
  mat.needsUpdate = true;
  return oceanUniforms;
}

/**
 * Builds a low-poly V-wing gull silhouette (swept dihedral wings + slim central body)
 * for Sundial's instanced flock — replaces the old flat 2-triangle rectangle.
 * Forward flight direction is local `+Z`, wingspan along `±X`, dihedral lift along `+Y`.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialGullGeometry() {
  // 8 triangles total: 2-segment cambered swept wings (inner + outer tip) on each side
  // plus a slim dart fuselage. Zero allocations at runtime (shared by one InstancedMesh).
  const positions = new Float32Array([
    // Left inner wing (root → mid-bend, lifted +Y dihedral)
    0.0, 0.04, 0.24, -0.58, 0.22, 0.04, -0.46, 0.18, -0.22,
    0.0, 0.04, 0.24, -0.46, 0.18, -0.22, 0.0, 0.02, -0.26,
    // Left outer wing tip (tapered backward sweep, slight droop for natural gull arch)
    -0.58, 0.22, 0.04, -1.08, 0.10, -0.24, -0.46, 0.18, -0.22,
    // Right inner wing
    0.0, 0.04, 0.24, 0.46, 0.18, -0.22, 0.58, 0.22, 0.04,
    0.0, 0.04, 0.24, 0.0, 0.02, -0.26, 0.46, 0.18, -0.22,
    // Right outer wing tip
    0.58, 0.22, 0.04, 0.46, 0.18, -0.22, 1.08, 0.10, -0.24,
    // Slim fuselage / tail dart
    0.0, 0.05, 0.44, -0.10, 0.02, -0.34, 0.10, 0.02, -0.34,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Normalizes and merges an array of BufferGeometries into one non-indexed geometry
 * sharing `position`, `normal`, and `uv` attributes, then disposes all input parts.
 *
 * @param {THREE.BufferGeometry[]} parts
 * @returns {THREE.BufferGeometry}
 */
function mergeStationParts(parts) {
  /** @type {THREE.BufferGeometry[]} */
  const normalized = [];
  for (const part of parts) {
    const g = part.index ? part.toNonIndexed() : part.clone();
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv")) {
      const count = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    normalized.push(g);
    part.dispose();
  }
  const merged = BufferGeometryUtils.mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) throw new Error("mergeStationParts: mergeGeometries returned null");
  return merged;
}

/**
 * Helper to orient a beam/strut between two local 3D points (start → end).
 *
 * @param {number} x0 @param {number} y0 @param {number} z0
 * @param {number} x1 @param {number} y1 @param {number} z1
 * @param {number} w Cross-section width (X)
 * @param {number} d Cross-section depth (Z)
 * @returns {THREE.BufferGeometry}
 */
function makeStationStrut(x0, y0, z0, x1, y1, z1, w, d = w) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz);
  const g = new THREE.BoxGeometry(w, len, d);
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5),
    q,
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  return g;
}

/**
 * Builds sparse radial deck dashes that give carts a readable steel surface beneath them.
 * Four short marks per vertex lane leave the podium apron and kill edge visually distinct,
 * and clear the raised conduits occupying every flat-mid lane on High. One merged mesh serves
 * both quality tiers; these are visual-only deck markings.
 *
 * @param {number} apothem Deck apothem in meters.
 * @param {number} podiumR Podium base circumradius in meters.
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialDeckGuideGeometry(apothem, podiumR = PODIUM_BASE_R) {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const startR = podiumR + 3.4;
  const endR = apothem - 4.4;
  for (let lane = 0; lane < OCT_SIDES; lane += 1) {
    const a = VERTEX_OFFSET + lane * (Math.PI / 4);
    for (let dash = 0; dash < 4; dash += 1) {
      const r = startR + ((endR - startR) * (dash + 0.5)) / 4;
      const mark = new THREE.BoxGeometry(1.25, 0.025, 0.11);
      mark.rotateY(-a);
      // * Half the slab height, so the mark's underside is the deck plate's top face (y 0
      // * in level space — deckMesh sits at -DECK_THICKNESS / 2). At the old 0.035 the slab
      // * spanned 0.0225→0.0475 and hung 2.25 cm of air under every dash.
      mark.translate(Math.cos(a) * r, 0.0125, Math.sin(a) * r);
      parts.push(mark);
    }
  }
  return mergeStationParts(parts);
}

/**
 * Derives the gnomon's cast shadow from the blade and the key light instead of authoring a
 * length. The key sits at `atan2(SUN_HEIGHT, SUN_KEY_DISTANCE)` = 9.93°, so the blade tip at
 * `GNOMON_TIP_Y` throws its shadow `GNOMON_TIP_Y / tan(9.93°)` ≈ 38.6 m from the blade axis —
 * longer than the deck apothem (31.7 m). The real shadow is therefore clipped by the deck
 * edge, not by a number. The decal this replaces was a fixed 19.7 m: it started 1.2 m clear of
 * the podium base and stopped 1.3 m short of the rim, so the arena's title concept read as a
 * rectangle floating in the middle of the apron.
 *
 * Width grows with distance because a penumbra widens; the strip starts at the blade's own
 * 0.85 m section (`GNOMON_BASE_R · √2`) and ends roughly 3.5× wider.
 *
 * @param {number} apothem Deck apothem in meters.
 * @param {number} podiumR Podium base circumradius in meters.
 * @returns {{ nearR: number, farR: number, widthNear: number, widthFar: number,
 *   azimuth: number, lengthM: number }}
 */
export function computeSundialShadowExtent(apothem, podiumR = PODIUM_BASE_R) {
  // Away from the sun — the side a blade standing at the podium centre throws onto.
  const azimuth = SUN_AZIMUTH + Math.PI;
  // * Deck edge radius along an arbitrary azimuth is `apothem / cos(δ)`, δ measured off the
  // * nearest flat's normal. Same relationship the dial's own octagon edge uses.
  const edgeR = apothem / Math.cos(((azimuth + HALF_ANGLE) % (Math.PI / 4)) - HALF_ANGLE);
  const tipReach = GNOMON_TIP_Y / Math.tan(Math.atan2(SUN_HEIGHT, SUN_KEY_DISTANCE));
  // * 0.35 m of pad off the podium base, not the old 1.2 m gap. The frustum's own ~2.9 m
  // * shadow at 9.93° is what the dark near end also stands in for.
  const nearR = podiumR + 0.35;
  const farR = Math.max(nearR + 1, Math.min(tipReach, edgeR));
  const lengthM = farR - nearR;
  const widthNear = GNOMON_BASE_R * Math.SQRT2;
  return { nearR, farR, widthNear, widthFar: widthNear + lengthM * 0.13, azimuth, lengthM };
}

/**
 * Flat taper strip in deck coordinates (`y = 0`) from `extent.nearR` to `extent.farR` along
 * `extent.azimuth`, u across / v along. Built in deck space like the guide dashes above, so
 * no mesh rotation is involved — the quad this replaces encoded its long axis as local +Y
 * after `Rx(-90°)`, a convention that shipped 180° reversed once already.
 *
 * @param {{ nearR: number, farR: number, widthNear: number, widthFar: number, azimuth: number }} extent
 * @param {number} [segments] Length subdivisions for the width ramp.
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialShadowGeometry(extent, segments = 8) {
  const { nearR, farR, widthNear, widthFar, azimuth } = extent;
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  /** @type {number[]} */
  const positions = [];
  /** @type {number[]} */
  const uvs = [];
  /** @type {number[]} */
  const indices = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const r = nearR + (farR - nearR) * t;
    const halfW = (widthNear + (widthFar - widthNear) * t) * 0.5;
    positions.push(ca * r - sa * halfW, 0, sa * r + ca * halfW);
    positions.push(ca * r + sa * halfW, 0, sa * r - ca * halfW);
    uvs.push(0, t, 1, t);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Alpha envelope for the gnomon shadow decal: solid at the podium end (v 0) fading to nothing
 * at the rim (v 1), multiplied by a cross-axis falloff so the strip has no straight sides —
 * the defect the old flat-opacity quad shipped. White RGB so the material's `0x06080e` owns
 * the colour.
 *
 * @returns {THREE.CanvasTexture}
 */
function buildSundialShadowTexture() {
  const w = 64;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  // * Canvas y runs top-down and flipY maps v 0 to the bottom row, so stop 0 is the podium end.
  const length = ctx.createLinearGradient(0, h, 0, 0);
  length.addColorStop(0, "rgba(255,255,255,0.95)");
  length.addColorStop(0.4, "rgba(255,255,255,0.78)");
  length.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = length;
  ctx.fillRect(0, 0, w, h);
  // Cross-axis falloff, multiplied into what is already drawn.
  const cross = ctx.createLinearGradient(0, 0, w, 0);
  cross.addColorStop(0, "rgba(255,255,255,0)");
  cross.addColorStop(0.22, "rgba(255,255,255,0.72)");
  cross.addColorStop(0.5, "rgba(255,255,255,1)");
  cross.addColorStop(0.78, "rgba(255,255,255,0.72)");
  cross.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = cross;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the merged offshore navigation lattice-mast geometry for Sundial's four
 * perimeter aviation beacons. Local origin sits at fascia level `y = 0` (spanning
 * `-0.45 m` mount bracket up to `5.18 m` strobe guard cage); local `-Z` faces inward
 * toward the deck and `±X` spans tangentially along the rim.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialMastGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];

  // Fascia mounting shoe + inward clamp flange + diagonal knee gusset.
  const mountPlate = new THREE.BoxGeometry(0.56, 0.58, 0.34);
  mountPlate.translate(0, -0.18, -0.18);
  parts.push(mountPlate);

  const collarBase = new THREE.CylinderGeometry(0.28, 0.34, 0.22, 6);
  collarBase.translate(0, 0.08, 0);
  parts.push(collarBase);

  parts.push(makeStationStrut(0, -0.42, -0.28, 0, 0.52, 0.08, 0.1, 0.14));

  // Tapered 3-leg offshore lattice truss from y = 0.12 to y = 4.92.
  const legAngles = [Math.PI / 2, Math.PI / 2 + (Math.PI * 2) / 3, Math.PI / 2 + (Math.PI * 4) / 3];
  const baseR = 0.24;
  const topR = 0.095;
  const y0 = 0.12;
  const y1 = 4.92;
  const legPos = (idx, t) => {
    const r = baseR + (topR - baseR) * t;
    const a = legAngles[idx];
    return [Math.cos(a) * r, y0 + (y1 - y0) * t, Math.sin(a) * r];
  };
  for (let i = 0; i < 3; i += 1) {
    const p0 = legPos(i, 0);
    const p1 = legPos(i, 1);
    parts.push(makeStationStrut(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.055, 0.055));
  }

  // Horizontal ring collars + alternating diagonal cross-braces at 5 tiers.
  const tiers = [0.08, 0.28, 0.48, 0.68, 0.86, 0.99];
  for (let tIdx = 0; tIdx < tiers.length; tIdx += 1) {
    const t = tiers[tIdx];
    for (let i = 0; i < 3; i += 1) {
      const a = legPos(i, t);
      const b = legPos((i + 1) % 3, t);
      parts.push(makeStationStrut(a[0], a[1], a[2], b[0], b[1], b[2], 0.04, 0.04));
      if (tIdx + 1 < tiers.length) {
        const nextT = tiers[tIdx + 1];
        const nextB = legPos((i + 1) % 3, nextT);
        parts.push(makeStationStrut(a[0], a[1], a[2], nextB[0], nextB[1], nextB[2], 0.032, 0.032));
      }
    }
  }

  // Tangential upper cross-arms + vertical sensor whips at y = 3.85.
  const crossArm = new THREE.BoxGeometry(1.38, 0.075, 0.085);
  crossArm.translate(0, 3.88, 0);
  parts.push(crossArm);
  parts.push(makeStationStrut(-0.12, 3.45, 0, -0.58, 3.88, 0, 0.04, 0.04));
  parts.push(makeStationStrut(0.12, 3.45, 0, 0.58, 3.88, 0, 0.04, 0.04));
  for (const sx of [-0.66, 0.66]) {
    const whip = new THREE.CylinderGeometry(0.018, 0.028, 0.62, 6);
    whip.translate(sx, 4.18, 0);
    parts.push(whip);
  }

  // Lantern pedestal + protective 4-rib strobe cage around y = 5.05.
  const lanternBase = new THREE.CylinderGeometry(0.22, 0.16, 0.12, 8);
  lanternBase.translate(0, 4.92, 0);
  parts.push(lanternBase);
  const lanternCap = new THREE.CylinderGeometry(0.12, 0.18, 0.06, 8);
  lanternCap.translate(0, 5.26, 0);
  parts.push(lanternCap);
  for (let i = 0; i < 4; i += 1) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const cx = Math.cos(a) * 0.205;
    const cz = Math.sin(a) * 0.205;
    parts.push(makeStationStrut(cx, 4.94, cz, cx * 0.72, 5.26, cz * 0.72, 0.026, 0.026));
  }

  return mergeStationParts(parts);
}

/**
 * Builds the machined dark-steel hardware shell for Sundial's corner bollards:
 * bolted base flange with 6 gusset lugs, mid-height impact bumper ring, and beveled
 * crown cap (leaves a recessed collar groove at y = 1.49 for the 360° amber LED ring).
 * Visual-only — keeps exact `BOLLARD_RADIUS` (0.55 m) and `BOLLARD_HEIGHT` (1.6 m)
 * collider envelope untouched.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialBollardHardwareGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const segs = 18;

  // Chamfered bolted base flange resting flush on the deck.
  const flange = new THREE.CylinderGeometry(BOLLARD_RADIUS * 1.24, BOLLARD_RADIUS * 1.44, 0.11, segs);
  flange.translate(0, 0.055, 0);
  parts.push(flange);

  // 6 bolted gusset lugs around the foot.
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const lug = new THREE.BoxGeometry(0.12, 0.18, 0.22);
    lug.rotateY(-a);
    lug.translate(Math.cos(a) * (BOLLARD_RADIUS * 1.12), 0.12, Math.sin(a) * (BOLLARD_RADIUS * 1.12));
    parts.push(lug);
  }

  // Mid-body rubber/steel impact bumper band.
  const bumper = new THREE.CylinderGeometry(BOLLARD_RADIUS * 1.055, BOLLARD_RADIUS * 1.055, 0.14, segs);
  bumper.translate(0, 0.78, 0);
  parts.push(bumper);

  // Upper collar lip below the LED groove.
  const neckLip = new THREE.CylinderGeometry(BOLLARD_RADIUS * 1.03, BOLLARD_RADIUS * 1.0, 0.06, segs);
  neckLip.translate(0, 1.42, 0);
  parts.push(neckLip);

  // Heavy beveled steel crown cap sitting cleanly above the recessed amber LED ring.
  const crownCap = new THREE.CylinderGeometry(BOLLARD_RADIUS * 0.78, BOLLARD_RADIUS * 1.02, 0.11, segs);
  crownCap.translate(0, 1.59, 0);
  parts.push(crownCap);

  return mergeStationParts(parts);
}

/**
 * Amber crown collar, top stud and a fine flange-level foot ring. The foot ring reveals the
 * post's base at chase height without adding a light or another draw call; all pieces share
 * the existing instanced bollard LED mesh and stay inside the authored flange silhouette.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialBollardLedGeometry() {
  const crownRing = new THREE.CylinderGeometry(
    BOLLARD_RADIUS * 1.005, BOLLARD_RADIUS * 1.005, 0.09, 18,
  );
  crownRing.translate(0, 1.495, 0);
  const stud = new THREE.CylinderGeometry(BOLLARD_RADIUS * 0.34, BOLLARD_RADIUS * 0.42, 0.05, 12);
  stud.translate(0, 1.665, 0);
  // * Foot ring, seated ON the base flange rather than hung in the air above it. The flange
  // * is a frustum 0.11 m tall running r 0.792 (deck) → 0.682 (top face at y 0.11), so the
  // * ring's own outer edge has to stay inside 0.682: 0.55 · 1.18 = 0.649 centre + 0.026 tube
  // * = 0.675 outer, a 7 mm inset from the top rim. Centre y 0.125 puts the tube bottom at
  // * 0.099 — 11 mm into the flange face, so the ring reads as bedded into the chamfer — and
  // * its crown 41 mm proud of that face, where a foot ring at chase height should be. The old
  // * 1.38 / 0.135 pair was 77 mm outboard of the top rim at its centre line (outer edge
  // * 0.785, i.e. 103 mm past 0.682) with its underside 76 mm of air above the flange at that
  // * radius: floating, not seated.
  const footRing = new THREE.TorusGeometry(BOLLARD_RADIUS * 1.18, 0.026, 4, 18);
  footRing.rotateX(Math.PI / 2);
  footRing.translate(0, 0.125, 0);
  return mergeStationParts([crownRing, stud, footRing]);
}

/**
 * Builds one under-canopy amber practical with two short side returns. The shallow U makes
 * the launch bay readable from oblique chase views while retaining one instanced draw call.
 * Local origin matches the original light bar at `(0, canopyY - 0.14, -1.15)` in booth space.
 *
 * @param {{ platformWidth: number }} B Booth config dimensions.
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialBoothBayLightGeometry(B) {
  const front = new THREE.BoxGeometry(B.platformWidth * 0.72, 0.08, 0.16);
  /** @type {THREE.BufferGeometry[]} */
  const parts = [front];
  for (const sx of [-B.platformWidth * 0.34, B.platformWidth * 0.34]) {
    const side = new THREE.BoxGeometry(0.08, 0.08, 1.1);
    side.translate(sx, 0, 0.47);
    parts.push(side);
  }
  return mergeStationParts(parts);
}

/**
 * Builds the merged sculpted canopy hood for Sundial's spawn booths (wearing `slabMat`).
 * Local origin sits at `(0, canopyY, 0)` in booth space (`-Z` faces the arena deck).
 *
 * @param {{ platformWidth: number, platformDepth: number }} B Booth config dimensions.
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialBoothCanopyGeometry(B) {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const cw = B.platformWidth * 0.98;
  const cd = B.platformDepth * 0.82;

  // Main engineered roof deck slab.
  const deck = new THREE.BoxGeometry(cw, 0.18, cd);
  deck.translate(0, 0.0, 0.22);
  parts.push(deck);

  // Folded leading edge: sunlit upper face, pitched nose and a return below it.
  const visorProfile = new THREE.Shape();
  visorProfile.moveTo(-0.14, 0.085);
  visorProfile.lineTo(0.27, 0.075);
  visorProfile.lineTo(0.79, -0.078);
  visorProfile.lineTo(0.90, -0.165);
  visorProfile.lineTo(0.74, -0.196);
  visorProfile.lineTo(0.24, -0.056);
  visorProfile.lineTo(-0.14, -0.065);
  visorProfile.closePath();
  const visorWidth = cw * 0.98;
  const visor = new THREE.ExtrudeGeometry(visorProfile, { depth: visorWidth, bevelEnabled: false });
  visor.rotateY(Math.PI / 2).translate(-visorWidth / 2, 0, 0.22 - cd * 0.5);
  parts.push(visor);

  // Tapered side fascia cheeks wrapping the canopy edges.
  for (const sx of [-cw * 0.5 + 0.09, cw * 0.5 - 0.09]) {
    const cheek = new THREE.BoxGeometry(0.185, 0.36, cd + 0.36);
    cheek.translate(sx, -0.06, 0.12);
    parts.push(cheek);
  }

  // One pressed shell and a recessed service spine across the rear edge.
  const shell = new RoundedBoxGeometry(cw - 0.42, 0.35, cd - 0.28, 2, 0.16);
  shell.translate(0, 0.228, 0.22);
  parts.push(shell);
  const spine = new RoundedBoxGeometry(cw - 0.72, 0.29, 0.94, 2, 0.125);
  spine.translate(0, 0.51, 1.34);
  parts.push(spine);

  return mergeStationParts(parts);
}

/** Salt-dulled hardware on the booth canopy, inside the existing roof overhang. */
function buildSundialBoothFittingsGeometry(B) {
  const parts = [];
  const span = B.platformWidth * 0.98;
  const box = (w, h, d, x, y, z, color) => {
    const geo = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const tint = new THREE.Color(color);
    const values = new Float32Array(geo.getAttribute("position").count * 3);
    for (let i = 0; i < values.length; i += 3) tint.toArray(values, i);
    geo.setAttribute("color", new THREE.BufferAttribute(values, 3));
    parts.push(geo);
  };

  // Inset air return, brass edge and mast flange on a single service rail.
  box(span - 1.17, 0.29, 0.06, 0, 0.493, 0.87, 0x283d48);
  for (const y of [0.46, 0.53, 0.60]) box(span - 1.28, 0.029, 0.048, 0, y, 0.827, 0xa4aa9f);
  box(span - 1.1, 0.05, 0.135, 0, 0.65, 1.08, 0xe7a746);
  for (const side of [-1, 1]) {
    box(0.18, 0.05, 2.31, side * (span / 2 - 0.53), 0.416, -0.36, 0xe7a746);
    box(0.63, 0.075, 0.58, side * (span / 2 - 0.84), 0.68, 1.39, 0x697887);
  }
  return mergeStationParts(parts);
}

/**
 * Builds the merged structural steel frame for Sundial's spawn booths: rear canopy H-posts,
 * angled cantilever knee-struts supporting the overhang, leg collar sleeves, front lip
 * gussets, and under-deck X-bracing between the four legs (pure visual, zero collider edits).
 * Local origin sits at booth `(0, 0, 0)` (world Y = 0).
 *
 * @param {{ platformWidth: number, platformDepth: number, platformY: number, platformThickness: number }} B
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialBoothFrameGeometry(B) {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const pw = B.platformWidth * 0.5;
  const pd = B.platformDepth * 0.5;
  const topY = B.platformY;
  const deckTopY = topY + B.platformThickness * 0.5;
  const canopyY = deckTopY + 3.0;
  const legX = pw - 0.4;
  const legZ = pd - 0.4;

  // Rear heavy canopy columns + angled forward cantilever knee-struts (clears carts cleanly).
  for (const sx of [-pw + 0.32, pw - 0.32]) {
    const post = new THREE.BoxGeometry(0.22, 3.04, 0.24);
    post.translate(sx, deckTopY + 1.5, pd - 0.32);
    parts.push(post);

    // Column foot gusset plate at deck level.
    const foot = new THREE.BoxGeometry(0.36, 0.14, 0.38);
    foot.translate(sx, deckTopY + 0.07, pd - 0.32);
    parts.push(foot);

    // Diagonal knee-strut bracing the cantilevered canopy hood forward.
    parts.push(makeStationStrut(sx, canopyY - 1.05, pd - 0.36, sx, canopyY - 0.1, -0.55, 0.11, 0.11));
  }

  // Rear header beam linking the two canopy columns.
  const header = new THREE.BoxGeometry(B.platformWidth - 0.5, 0.2, 0.2);
  header.translate(0, canopyY - 0.14, pd - 0.32);
  parts.push(header);

  // Under-deck bolted collar sleeves around the 4 leg heads + front overhang gussets.
  const underY = topY - B.platformThickness * 0.5;
  for (const [lx, lz] of [[-legX, -legZ], [legX, -legZ], [-legX, legZ], [legX, legZ]]) {
    const collar = new THREE.BoxGeometry(0.76, 0.32, 0.76);
    collar.translate(lx, underY - 0.16, lz);
    parts.push(collar);
  }
  // The gussets terminate on the lower chord between the two front legs.
  const chord = new THREE.BoxGeometry(legX * 2, 0.18, 0.24);
  chord.translate(0, underY - 0.75, -legZ);
  parts.push(chord);
  for (const gx of [-pw * 0.55, 0, pw * 0.55]) {
    parts.push(makeStationStrut(gx, underY - 0.75, -legZ, gx, underY, -pd + 0.08, 0.12, 0.14));
  }

  // Structural X-bracing across left, right, and rear leg bays below the slab.
  const braceTopY = underY - 0.35;
  const braceBotY = underY - 4.4;
  for (const sx of [-legX, legX]) {
    parts.push(makeStationStrut(sx, braceTopY, -legZ, sx, braceBotY, legZ, 0.14, 0.14));
    parts.push(makeStationStrut(sx, braceTopY, legZ, sx, braceBotY, -legZ, 0.14, 0.14));
  }
  // Rear bay X-brace (water-side face).
  parts.push(makeStationStrut(-legX, braceTopY, legZ, legX, braceBotY, legZ, 0.14, 0.14));
  parts.push(makeStationStrut(legX, braceTopY, legZ, -legX, braceBotY, legZ, 0.14, 0.14));
  // Horizontal water-line tie beam across rear legs.
  const tie = new THREE.BoxGeometry(legX * 2, 0.22, 0.22);
  tie.translate(0, braceBotY, legZ);
  parts.push(tie);

  return mergeStationParts(parts);
}

/**
 * Builds the merged rooftop comms mast + dipole cross-arms + angled telemetry dish
 * for Sundial's spawn booths. Local origin sits at the antenna base on the canopy roof;
 * local `-Z` aims the dish inward toward the center sundial podium.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialBoothCommsGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];

  // Base pedestal + tapered vertical comms pylon (height 2.5 m).
  const base = new THREE.CylinderGeometry(0.14, 0.18, 0.16, 8);
  base.translate(0, 0.08, 0);
  parts.push(base);

  const mast = new THREE.CylinderGeometry(0.045, 0.085, 2.45, 8);
  mast.translate(0, 1.28, 0);
  parts.push(mast);

  // Two diagonal rooftop guy struts bracing the mast base.
  parts.push(makeStationStrut(-0.34, 0.02, 0.08, -0.04, 0.85, 0, 0.036, 0.036));
  parts.push(makeStationStrut(0.08, 0.02, -0.34, 0, 0.85, -0.04, 0.036, 0.036));

  // Dual upper dipole cross-arms.
  const armHigh = new THREE.BoxGeometry(0.86, 0.045, 0.045);
  armHigh.translate(0, 1.96, 0);
  parts.push(armHigh);
  const armLow = new THREE.BoxGeometry(0.62, 0.045, 0.045);
  armLow.translate(0, 1.54, 0);
  parts.push(armLow);

  // Small angled telemetry dish aimed inward (-Z) toward the podium hologram.
  // A concave reflector, rolled edge and solid backing read in silhouette against the sky.
  const dish = new THREE.LatheGeometry([
    [0, -0.065], [0.19, -0.055], [0.36, 0.045], [0.49, 0.18],
    [0.49, 0.226], [0.465, 0.226], [0.35, 0.135], [0.20, 0.061], [0, 0.034],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 20);
  dish.rotateX(-Math.PI / 2 + 0.26).translate(0, 1.24, -0.15);
  parts.push(dish);
  const feedHorn = new THREE.CylinderGeometry(0.06, 0.024, 0.28, 8);
  feedHorn.rotateX(-Math.PI / 2 + 0.26).translate(0, 1.28, -0.34);
  parts.push(feedHorn);

  return mergeStationParts(parts);
}

/**
 * Builds the machined dark-steel core of Sundial's standing gnomon blade: tapered fin
 * spine matching the exact `GNOMON_BASE_R`/`GNOMON_TIP_R` collider envelope, 5 horizontal
 * calibration ribs, and a bolted base clamp socket. Local origin sits at `(0, GNOMON_BASE_Y, 0)`
 * with full blade depth along local `±Z` and knife-thin thickness along `±X`.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialGnomonSteelGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const gnomonH = GNOMON_TIP_Y - GNOMON_BASE_Y;
  const spineH = gnomonH - 0.42; // glowing spire needle crowns the top 0.42 m

  // Tapered dark-steel central blade (recessed slightly along ±Z so amber bevel rails frame it).
  const core = new THREE.CylinderGeometry(
    GNOMON_TIP_R * 1.15, GNOMON_BASE_R * 0.92, spineH, 4, 1, false, Math.PI / 4,
  );
  core.scale(GNOMON_FLATTEN * 1.05, 1, 1);
  core.translate(0, spineH * 0.5, 0);
  parts.push(core);

  // Heavy bolted base clamp socket anchoring the blade onto the crown cap plate.
  const baseDepth = GNOMON_BASE_R * Math.SQRT2;
  const baseWidth = baseDepth * GNOMON_FLATTEN;
  const socketLower = new THREE.BoxGeometry(baseWidth * 2.4, 0.16, baseDepth * 1.24);
  socketLower.translate(0, 0.08, 0);
  parts.push(socketLower);
  const socketUpper = new THREE.BoxGeometry(baseWidth * 1.75, 0.22, baseDepth * 1.06);
  socketUpper.translate(0, 0.26, 0);
  parts.push(socketUpper);

  // 5 machined horizontal clamping ribs wrapping the blade at stepped elevations.
  for (const y of [0.75, 1.65, 2.65, 3.75, 4.95]) {
    const frac = y / gnomonH;
    const rHere = GNOMON_BASE_R + (GNOMON_TIP_R - GNOMON_BASE_R) * frac;
    const depthHere = rHere * Math.SQRT2;
    const widthHere = depthHere * GNOMON_FLATTEN;
    const rib = new THREE.BoxGeometry(Math.max(0.055, widthHere * 1.65), 0.085, depthHere * 1.06);
    rib.translate(0, y, 0);
    parts.push(rib);
  }

  return mergeStationParts(parts);
}

/**
 * Builds the glowing amber edge-light frame and solar spire tip for Sundial's standing
 * gnomon (`neonYellowMat`). Twin tapered leading/trailing bevel rails frame the dark steel
 * spine up to `GNOMON_TIP_Y` so the blade reads as a precision instrument from every angle.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialGnomonGlowGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const gnomonH = GNOMON_TIP_Y - GNOMON_BASE_Y;
  const zBase = GNOMON_BASE_R * Math.SQRT1_2;
  const zTip = GNOMON_TIP_R * Math.SQRT1_2;

  // Twin tapered glowing leading (+Z) and trailing (-Z) edge rails along the blade slope.
  parts.push(makeStationStrut(0, 0.34, zBase * 0.96, 0, gnomonH - 0.36, zTip * 0.92, 0.048, 0.055));
  parts.push(makeStationStrut(0, 0.34, -zBase * 0.96, 0, gnomonH - 0.36, -zTip * 0.92, 0.048, 0.055));

  // Four subtle horizontal glowing calibration notches inlaid between steel ribs.
  for (const y of [1.2, 2.15, 3.2, 4.35]) {
    const frac = y / gnomonH;
    const rHere = GNOMON_BASE_R + (GNOMON_TIP_R - GNOMON_BASE_R) * frac;
    const depthHere = rHere * Math.SQRT2;
    const widthHere = depthHere * GNOMON_FLATTEN;
    const pip = new THREE.BoxGeometry(Math.max(0.06, widthHere * 1.5), 0.036, depthHere * 0.72);
    pip.translate(0, y, 0);
    parts.push(pip);
  }

  // Tapered glowing solar spire crowning the top of the gnomon above the hologram rings.
  const spireH = 0.52;
  const spire = new THREE.CylinderGeometry(0.012, GNOMON_TIP_R * 1.25, spireH, 4, 1, false, Math.PI / 4);
  spire.scale(0.32, 1, 1);
  spire.translate(0, gnomonH - spireH * 0.5, 0);
  parts.push(spire);

  return mergeStationParts(parts);
}

/**
 * Builds the low-profile octagonal machined-steel crown projector emitter housing sitting
 * around `BEAM_BASE_R` (0.75 m) on the podium cap plate. Four angled optical emitter hoods
 * tilt inward into the projector beam while staying compact (≤ 0.19 m high) around the
 * solid gnomon base.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialEmitterGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const ringR = BEAM_BASE_R + 0.24; // ~0.99 m circumradius
  const apothem = ringR * COS_HALF;
  const segLen = 2 * ringR * Math.sin(HALF_ANGLE);

  // Octagonal machined base housing frame around the optical aperture.
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const mid = i * (Math.PI / 4);
    const seg = new THREE.BoxGeometry(segLen + 0.04, 0.09, 0.22);
    seg.rotateY(-mid + Math.PI / 2);
    seg.translate(Math.cos(mid) * apothem, 0.045, Math.sin(mid) * apothem);
    parts.push(seg);

    // Radial deck-clamp anchor rib at each octagon vertex.
    const va = VERTEX_OFFSET + i * (Math.PI / 4);
    const rib = new THREE.BoxGeometry(0.11, 0.065, 0.34);
    rib.rotateY(-va);
    rib.translate(Math.cos(va) * (ringR + 0.14), 0.032, Math.sin(va) * (ringR + 0.14));
    parts.push(rib);
  }

  // Four angled projector emitter lens hoods aimed inward/upward at the hologram core.
  for (let i = 0; i < 4; i += 1) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const hood = new THREE.BoxGeometry(0.34, 0.14, 0.34);
    hood.rotateX(0.42);
    hood.rotateY(-a + Math.PI / 2);
    hood.translate(Math.cos(a) * (BEAM_BASE_R + 0.2), 0.14, Math.sin(a) * (BEAM_BASE_R + 0.2));
    parts.push(hood);
  }

  return mergeStationParts(parts);
}

/**
 * Builds the recessed glowing amber optical aperture ring + four emitter lens cores
 * inside the crown projector housing (`BEAM_BASE_R = 0.75 m`).
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialEmitterGlowGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const apothem = BEAM_BASE_R * COS_HALF;
  const segLen = 2 * BEAM_BASE_R * Math.sin(HALF_ANGLE);

  for (let i = 0; i < OCT_SIDES; i += 1) {
    const mid = i * (Math.PI / 4);
    const bar = new THREE.BoxGeometry(segLen + 0.02, 0.04, 0.08);
    bar.rotateY(-mid + Math.PI / 2);
    bar.translate(Math.cos(mid) * apothem, 0.032, Math.sin(mid) * apothem);
    parts.push(bar);
  }

  for (let i = 0; i < 4; i += 1) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const lens = new THREE.BoxGeometry(0.18, 0.05, 0.14);
    lens.rotateX(0.42);
    lens.rotateY(-a + Math.PI / 2);
    lens.translate(Math.cos(a) * (BEAM_BASE_R + 0.11), 0.125, Math.sin(a) * (BEAM_BASE_R + 0.11));
    parts.push(lens);
  }

  return mergeStationParts(parts);
}

/**
 * Builds the merged 8 tapered holographic astrolabe spokes (1 draw call, replacing 8
 * separate BoxGeometry meshes) spanning r = 1.05 → 2.68 m at `y = 0.55` inside `holoGroup`.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialHoloSpokesGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    const major = i % 2 === 0;
    const len = major ? 1.62 : 1.32;
    const midR = major ? 1.88 : 2.02;
    const vane = new THREE.CylinderGeometry(0.012, major ? 0.036 : 0.026, len, 4);
    vane.rotateX(Math.PI / 2); // local +Z points radially outward
    vane.rotateY(Math.PI / 2 - a);
    vane.translate(Math.cos(a) * midR, 0.55, Math.sin(a) * midR);
    parts.push(vane);
  }
  return mergeStationParts(parts);
}

/**
 * Builds the merged 16 slender needle-tapered vertical degree ticks + 4 outer arc brackets
 * around the hologram outer ring (1 draw call, replacing 16 individual box picket meshes).
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialHoloTicksGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const ringR = 3.25;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const major = i % 4 === 0;
    const h = major ? 0.44 : 0.24;
    const w = major ? 0.034 : 0.022;
    const tick = new THREE.CylinderGeometry(w * 0.45, w, h, 4);
    tick.translate(Math.cos(a) * ringR, -0.45, Math.sin(a) * ringR);
    parts.push(tick);

    if (major) {
      // Delicate outer bracket crossbar on the four cardinal degree markers.
      const cap = new THREE.BoxGeometry(0.28, 0.028, 0.028);
      cap.rotateY(-a + Math.PI / 2);
      cap.translate(Math.cos(a) * (ringR + 0.05), -0.45 + h * 0.52, Math.sin(a) * (ringR + 0.05));
      parts.push(cap);
    }
  }
  return mergeStationParts(parts);
}

/**
 * Deterministic hologram dropout envelope: `0` while the projection is steady, up to `1` at the
 * bottom of a collapse. The schedule is a hash of the time bucket, NOT `Math.random()` — a
 * pinned `--t` capture phase has to reproduce frame for frame, or every diff against the
 * arena's ~1.2% construction-noise floor measures the hash instead of the change.
 *
 * Buckets of `HOLO_GLITCH_BUCKET_S` are rolled once each; a roll under `HOLO_GLITCH_RATE`
 * opens a `HOLO_GLITCH_DURATION_S` collapse at the head of that bucket. At 60 fps that is a
 * three-frame dropout roughly every 12 s — rare enough to stay a malfunction, not a strobe.
 *
 * @param {number} timeMs Level update clock in milliseconds.
 * @returns {number} 0 → 1 dropout depth.
 */
export function sundialHoloGlitch(timeMs) {
  const t = timeMs * 0.001;
  const bucket = Math.floor(t / HOLO_GLITCH_BUCKET_S);
  const roll = Math.sin(bucket * 12.9898) * 43758.5453;
  if (roll - Math.floor(roll) >= HOLO_GLITCH_RATE) return 0;
  const phase = t - bucket * HOLO_GLITCH_BUCKET_S;
  return phase >= HOLO_GLITCH_DURATION_S ? 0 : 1;
}

/**
 * Sculpts a craggy coastal volcanic ridge or jagged basalt sea-stack cluster into ONE
 * merged BufferGeometry (replaces smooth pyramid cones and flat rectangular cliff boxes).
 * Deterministic from `seed`.
 *
 * @param {"volcanic" | "seastacks"} kind
 * @param {Array<[number, number]>} peaks `[radiusOrWidth, height]` tuples along the ridge.
 * @param {number} seed Deterministic PRNG seed.
 * @param {{ harbor?: boolean }} [opts] Optional coastal pier + lighthouse headland silhouette.
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialIslandGeometry(kind, peaks, seed, opts = {}) {
  const rng = makeCityRng(seed);
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];

  /**
   * Builds one displaced irregular crag/peak with jagged horizontal silhouette and
   * sloped rocky shoulders (never a uniform cone or box).
   */
  const addCrag = (cx, cz, baseR, topR, height, radialSegs, heightSegs, slantX, slantZ) => {
    const geo = new THREE.CylinderGeometry(topR, baseR, height, radialSegs, heightSegs, false);
    const pos = geo.getAttribute("position");
    const phaseA = rng() * Math.PI * 2;
    const phaseB = rng() * Math.PI * 2;
    const freqA = 2 + Math.floor(rng() * 3);
    const freqB = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < pos.count; i += 1) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const tY = (y + height * 0.5) / Math.max(height, 1e-3); // 0 at waterline → 1 at peak
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      if (r > 1e-4) {
        // Multi-lobe radial jag + stepped coastal bench terrace around mid-elevation.
        const lobe = 1.0
          + 0.26 * Math.sin(a * freqA + phaseA)
          + 0.14 * Math.cos(a * freqB + phaseB)
          + 0.08 * Math.sin(tY * Math.PI * 3.0 + a * 2.0);
        const terrace = kind === "seastacks"
          ? 1.0 - 0.16 * Math.floor(tY * 3.0) * 0.35
          : 1.0 - 0.18 * Math.sin(tY * Math.PI) * 0.4;
        const scaleR = Math.max(0.35, lobe * terrace);
        x *= scaleR;
        z *= scaleR;
      }
      // Natural asymmetric ridge lean + sloped summit crest.
      x += slantX * tY;
      z += slantZ * tY;
      if (tY > 0.85) {
        y += Math.sin(a + phaseA) * height * 0.08 * (tY - 0.85) / 0.15;
      }
      pos.setXYZ(i, x + cx, y + height * 0.5, z + cz);
    }
    geo.computeVertexNormals();
    parts.push(geo);
  };

  let offset = 0;
  for (let i = 0; i < peaks.length; i += 1) {
    const [w, h] = peaks[i];
    if (kind === "seastacks") {
      // Tall jagged basalt sea-stack with stepped lower shelf and flanking reef needle.
      const lean = (rng() - 0.5) * w * 0.65;
      addCrag(offset, offset * 0.32, w * 0.92, w * 0.28, h, 9, 5, lean, (rng() - 0.5) * w * 0.4);
      addCrag(
        offset - w * 0.55, offset * 0.32 + w * 0.25,
        w * 0.72, w * 0.22, h * (0.42 + rng() * 0.18), 7, 3, -lean * 0.5, 0,
      );
      if (i % 2 === 0) {
        // Sharp reef spire off the flank.
        addCrag(
          offset + w * 0.72, offset * 0.32 - w * 0.3,
          w * 0.42, w * 0.06, h * (0.3 + rng() * 0.15), 6, 3, w * 0.2, 0,
        );
      }
      offset += w * 1.15;
    } else {
      // Sculpted volcanic island massif + stepped secondary shoulder + coastal cliff skirt.
      addCrag(offset, offset * 0.36, w * 1.04, w * 0.14, h, 14, 5, (rng() - 0.5) * w * 0.24, (rng() - 0.5) * w * 0.2);
      addCrag(
        offset + w * 0.34, offset * 0.36 - w * 0.18,
        w * 0.68, w * 0.16, h * (0.58 + rng() * 0.16), 10, 4, w * 0.12, 0,
      );
      addCrag(
        offset - w * 0.38, offset * 0.36 + w * 0.14,
        w * 0.58, w * 0.18, h * (0.4 + rng() * 0.15), 9, 3, -w * 0.1, 0,
      );
      offset += w * 0.68;
    }
  }

  // Optional coastal harbor breakwater + headland lighthouse silhouette on the near island.
  if (opts.harbor) {
    const headlandX = -32;
    const headlandZ = 34;
    addCrag(headlandX, headlandZ, 18, 7, 13, 8, 3, 2, -1);
    const tower = new THREE.CylinderGeometry(1.1, 2.0, 14, 8);
    tower.translate(headlandX, 18.5, headlandZ);
    parts.push(tower);
    const lantern = new THREE.CylinderGeometry(1.6, 1.4, 2.8, 8);
    lantern.translate(headlandX, 26.2, headlandZ);
    parts.push(lantern);
    const roof = new THREE.ConeGeometry(1.9, 2.4, 8);
    roof.translate(headlandX, 28.8, headlandZ);
    parts.push(roof);
    const pier = new THREE.BoxGeometry(28, 2.6, 5.5);
    pier.translate(headlandX + 18, 1.3, headlandZ + 6);
    parts.push(pier);
  }

  return mergeStationParts(parts);
}

/**
 * Builds Sundial's distant stepped arcology skyline (1 merged dark silhouette geometry)
 * plus a matching merged emissive window-band geometry (replaces 6 plain boxes + sparse
 * point dots). Centered at the city origin with local `+X` spanning laterally and local
 * `-Z` facing the arena.
 *
 * @returns {{
 *   silhouetteGeo: THREE.BufferGeometry,
 *   windowGeo: THREE.BufferGeometry,
 *   beaconPositions: number[],
 * }}
 */
export function buildSundialCityGeometry() {
  const rng = makeCityRng(0x5c17a11d);
  /** @type {THREE.BufferGeometry[]} */
  const solidParts = [];
  /** @type {THREE.BufferGeometry[]} */
  const windowParts = [];
  /** @type {number[]} */
  const beaconPositions = [];

  /** @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} d @param {number} [yaw] */
  const addBox = (list, x, y, z, w, h, d, yaw = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (yaw !== 0) g.rotateY(yaw);
    g.translate(x, y + h * 0.5, z);
    list.push(g);
  };

  /**
   * One stepped sci-fi arcology tower: waterfront podium, main shaft, upper setback tier,
   * angled or stepped crown + optional needle spire, and recessed horizontal lit window bands.
   */
  const towers = [
    { x: -64, z: 6, w: 15, d: 11, h: 58, spire: 12, yaw: 0.14 },
    { x: -46, z: -2, w: 16, d: 12, h: 78, spire: 18, yaw: -0.08 },
    { x: -26, z: 4, w: 18, d: 14, h: 108, spire: 22, yaw: 0.06 },
    { x: -2, z: 0, w: 16, d: 12, h: 140, spire: 34, yaw: -0.04 }, // flagship arcology
    { x: 22, z: 5, w: 14, d: 11, h: 88, spire: 16, yaw: 0.1 },
    { x: 42, z: -3, w: 17, d: 12, h: 66, spire: 10, yaw: -0.12 },
    { x: 60, z: 8, w: 13, d: 10, h: 48, spire: 0, yaw: 0.16 },
  ];

  for (const t of towers) {
    // Wide waterfront podium base.
    addBox(solidParts, t.x, 0, t.z, t.w * 1.28, t.h * 0.24, t.d * 1.24, t.yaw);
    // Main lower-mid shaft.
    addBox(solidParts, t.x, 0, t.z, t.w, t.h * 0.72, t.d, t.yaw);
    // Stepped upper tower setback.
    const upperW = t.w * 0.72;
    const upperD = t.d * 0.74;
    addBox(solidParts, t.x, t.h * 0.7, t.z, upperW, t.h * 0.3, upperD, t.yaw);
    // Chamfered mechanical crown cap.
    addBox(solidParts, t.x, t.h, t.z, upperW * 0.62, 5.5, upperD * 0.62, t.yaw);

    if (t.spire > 0) {
      const spire = new THREE.CylinderGeometry(0.35, 1.35, t.spire, 6);
      spire.translate(t.x, t.h + 5.5 + t.spire * 0.5, t.z);
      solidParts.push(spire);
      beaconPositions.push(t.x, t.h + 5.5 + t.spire + 0.6, t.z);
    }

    // Rotate each bank of windows with its wall. The wider podium and
    // narrower crown each need a different setback.
    const facade = (list, dx, y, depth, width, height) => {
      const z = -depth * 0.5 - (width < 1 ? 0.62 : 0.38);
      addBox(list, t.x + dx * Math.cos(t.yaw) + z * Math.sin(t.yaw), y,
        t.z + z * Math.cos(t.yaw) - dx * Math.sin(t.yaw), width, height, 0.14, t.yaw);
    };
    for (let fy = 5; fy < t.h - 2; fy += 4.6) {
      const top = fy > t.h * 0.72;
      const base = fy < t.h * 0.24;
      const width = top ? upperW : base ? t.w * 1.28 : t.w;
      const depth = top ? upperD : base ? t.d * 1.24 : t.d;
      if (rng() < 0.23) continue;
      const side = rng() < 0.5 ? -1 : 1;
      facade(windowParts, side * width * 0.22, fy, depth, width * 0.36, 1.25);
      if (rng() < 0.44) facade(windowParts, -side * width * 0.22, fy, depth, width * 0.32, 1.25);
    }
    facade(solidParts, 0, t.h * 0.72, upperD, upperW * 1.25, 1.6);
    facade(windowParts, 0, t.h - 1.1, upperD, upperW * 0.87, 0.86);
    if (t.h >= 85) {
      facade(windowParts, 0, t.h * 0.26, t.d, 0.72, t.h * 0.42);
      addBox(solidParts, t.x + upperW * 0.43, t.h - 8, t.z, 1.5, 17, 1.8);
    }
  }

  // Dual high-altitude skybridges linking the flagship arcology with its neighbors.
  addBox(solidParts, -14, 70, 2, 24, 3.4, 3.2, 0);
  addBox(solidParts, -14, 42, 2, 24, 2.8, 3.0, 0);
  addBox(solidParts, 10, 56, 2.5, 22, 2.8, 2.8, 0);
  // Subtle lit window slit along the main skybridge.
  addBox(windowParts, -14, 71.1, 0.1, 18, 0.9, 0.4, 0);
  addBox(windowParts, 10, 56.9, 0.8, 16, 0.8, 0.4, 0);

  return {
    silhouetteGeo: mergeStationParts(solidParts),
    windowGeo: mergeStationParts(windowParts),
    beaconPositions,
  };
}

/**
 * Builds Sundial's framed mega-structure orbital gate (1 merged silhouette draw call):
 * 48-segment 48 m torus ring, 12 radial structural clamp ribs, 4 inner docking pylons,
 * and 2 colossal tapered waterline anchor towers.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialOrbitalGateGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const R = 48;

  // Main high-segment horizon ring.
  parts.push(new THREE.TorusGeometry(R, 2.9, 10, 48));

  // Secondary thinner outer concentric truss ring around the upper arc.
  const outerArc = new THREE.TorusGeometry(R + 5.2, 0.9, 6, 36, Math.PI * 1.15);
  outerArc.rotateZ(-Math.PI * 0.075);
  parts.push(outerArc);

  // 12 radial structural clamp ribs linking main ring to outer truss arc.
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 11) * Math.PI * 1.12 - Math.PI * 0.06;
    const rib = new THREE.BoxGeometry(8.8, 2.6, 5.4);
    rib.rotateZ(a);
    rib.translate(Math.cos(a) * (R + 2.2), Math.sin(a) * (R + 2.2), 0);
    parts.push(rib);
  }

  // Segmented inner navigation rail and diagonal truss braces.
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 24;
    const b = a + Math.PI / 24;
    parts.push(makeStationStrut(43 * Math.cos(a), 43 * Math.sin(a), 2,
      43 * Math.cos(b - 0.028), 43 * Math.sin(b - 0.028), 2, 0.86, 1.1));
    parts.push(makeStationStrut(49 * Math.cos(a), 49 * Math.sin(a), 1,
      53 * Math.cos(b), 53 * Math.sin(b), 1, 0.74, 0.88));
  }

  // 4 inner docking fins projecting inward from the upper arch.
  for (const a of [Math.PI * 0.22, Math.PI * 0.39, Math.PI * 0.61, Math.PI * 0.78]) {
    const fin = new THREE.BoxGeometry(7.2, 2.0, 2.4);
    fin.rotateZ(a);
    fin.translate(Math.cos(a) * (R - 5.2), Math.sin(a) * (R - 5.2), 0);
    parts.push(fin);
  }

  // Twin colossal tapered waterline anchor towers flanking the ring's sea entry.
  for (const sx of [-R, R]) {
    const tower = new THREE.CylinderGeometry(4.2, 7.6, 36, 8);
    tower.translate(sx, -12, 0);
    parts.push(tower);
    const brace = makeStationStrut(sx, -16, 0, sx * 0.88, 12, 0, 2.6, 3.2);
    parts.push(brace);
  }

  return mergeStationParts(parts);
}

/**
 * Builds the sleek swept-wing offshore shuttle silhouette for Sundial's orbiting ships.
 * Oriented with nose along local `+X`, tail thrusters at `-X` (matching `shipGlowGeo`
 * trailing offset), wingspan along `±Z`, and dorsal twin tail fins along `+Y`.
 *
 * @returns {THREE.BufferGeometry}
 */
export function buildSundialShipGeometry() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];

  // Tapered fuselage body + sharp nose cone along +X.
  const fuselage = new THREE.BoxGeometry(5.6, 0.78, 1.45);
  fuselage.translate(-0.2, 0, 0);
  parts.push(fuselage);

  const nose = new THREE.ConeGeometry(0.72, 2.6, 6);
  nose.rotateZ(-Math.PI / 2); // tip toward +X
  nose.scale(1, 0.55, 0.95);
  nose.translate(3.8, -0.04, 0);
  parts.push(nose);

  // Swept delta wings (left +Z and right -Z).
  for (const sz of [-1, 1]) {
    const wing = new THREE.BoxGeometry(2.8, 0.16, 3.4);
    wing.rotateY(sz * 0.42);
    wing.translate(-0.9, -0.06, sz * 1.9);
    parts.push(wing);

    // Twin angled dorsal tail stabilizers.
    const fin = new THREE.BoxGeometry(1.7, 1.05, 0.14);
    fin.rotateX(sz * -0.28);
    fin.translate(-2.4, 0.62, sz * 0.72);
    parts.push(fin);

    // Rear thruster pod nacelles.
    const pod = new THREE.CylinderGeometry(0.32, 0.42, 1.8, 8);
    pod.rotateZ(Math.PI / 2);
    pod.translate(-2.9, 0.02, sz * 0.68);
    parts.push(pod);
  }

  return mergeStationParts(parts);
}

// ===== Sub-builders =====

/**
 * Ocean (with multi-directional crossing swells, golden-hour Fresnel reflection, and
 * broken sun-path specular), sun disc + halo, sculpted cloud sky dome, island silhouettes
 * with settlement lights, distant wind turbines, V-wing gulls, waterline sea-mist, and
 * wave contact at the station supports.
 *
 * @param {THREE.Scene} scene
 * @param {number} circumR Deck circumradius.
 * @param {typeof CONFIG.booth} booth
 * @returns {{ group: THREE.Group, sky: THREE.Mesh, sunDir: THREE.Vector3,
 *   update: (timeMs: number) => void, waterMat: THREE.Material | null,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[], ownedTextures: THREE.Texture[] }}
 */
function buildSeascape(scene, circumR, booth) {
  const lowQ = isLowQualityMode();
  const group = new THREE.Group();
  /** @type {THREE.BufferGeometry[]} */
  const ownedGeometries = [];
  /** @type {THREE.Material[]} */
  const ownedMaterials = [];
  /** @type {THREE.Texture[]} */
  const ownedTextures = [];

  const coast = buildSundialCoast(SUN_AZIMUTH, WATER_Y, lowQ, makeCityRng(0x541a));
  const coastalWear = buildCoastalFinish("weathering");
  ownedTextures.push(coastalWear);
  const coastMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: coastalWear });
  ownedGeometries.push(coast);
  ownedMaterials.push(coastMat);
  group.add(new THREE.Mesh(coast, coastMat));

  // Shared live sun direction — mutated in place in update() and read by the ocean shader.
  const sunDir = new THREE.Vector3(Math.cos(SUN_AZIMUTH), 0, Math.sin(SUN_AZIMUTH));

  // Ocean plane — 4-wave Gerstner/trochoidal swells + packed spectral capillary detail atlas.
  // Concentrate vertices in the near-field swell zone (0..120 m) while dropping ~44% of total tris.
  const segments = lowQ ? 48 : 84;
  const waterGeo = new THREE.PlaneGeometry(WATER_SIZE, WATER_SIZE, segments, segments);
  const positions = waterGeo.attributes.position;
  const stretch = (n) => {
    const t = n / (WATER_SIZE / 2);
    return 78 * t + (WATER_SIZE / 2 - 78) * (t ** 5);
  };
  for (let i = 0; i < positions.count; i++) {
    positions.setXY(i, stretch(positions.getX(i)), stretch(positions.getY(i)));
    waterGeo.attributes.uv.setXY(i, positions.getX(i) / WATER_SIZE + 0.5, positions.getY(i) / WATER_SIZE + 0.5);
  }
  const foamMap = buildOceanDetailTexture();
  ownedTextures.push(foamMap);
  // * Dielectric deep marine ocean (F0 = 0.02 via IOR 1.333). No tangent-space normalMap on the
  // * material: world-space capillary slopes come directly from `foamMap` in the ocean shader,
  // * eliminating per-pixel dFdx/dFdy cotangent-frame overhead while raising ripple sharpness.
  const waterMatRaw = createPhysicalMaterial({
    color: 0x05141d,
    roughness: lowQ ? 0.24 : 0.14,
    metalness: 0.0,
    ior: 1.333,
    envMapIntensity: getMaterialEnvMapIntensity() * 0.22,
  });
  waterMatRaw.userData.envMapIntensityScale = 0.22;
  // * Own the envMap, the clampFloorEnv pattern from arena.js. Materials that merely inherit
  // * scene.environment ignore envMapIntensity (three r152+, see scene.js), so the 0.58 above
  // * was inert design intent. Assigning it here makes that scale a live knob.
  // * This is a ONE-SHOT: refreshSceneEnvironmentMaterials reapplies intensity but never
  // * assigns envMap, so a miss here fails silently forever. Safe because the caller sets
  // * scene.environment (:2705) before it calls buildSeascape (:2708).
  if (scene.environment) waterMatRaw.envMap = scene.environment;
  const boothLegsVec = new THREE.Vector3(
    circumR * COS_HALF + booth.gapDistance + booth.rampLength + booth.platformDepth / 2,
    booth.platformDepth / 2 - 0.4, booth.platformWidth / 2 - 0.4,
  );
  const webGpuTsl = getWebGpuTsl();
  let waterMat;
  let oceanUniforms;
  if (webGpuTsl?.createSundialOceanTsl) {
    const built = webGpuTsl.createSundialOceanTsl(waterMatRaw, {
      sunDir,
      detail: lowQ ? 0.0 : 1.0,
      stationRadius: circumR,
      foamMap,
      boothLegs: boothLegsVec,
      sunDistance: SUN_DISTANCE,
      sunHeight: SUN_HEIGHT,
    });
    waterMat = built.material;
    oceanUniforms = built.oceanUniforms;
    waterMatRaw.dispose();
  } else {
    waterMat = waterMatRaw;
    oceanUniforms = patchSundialOceanMaterial(waterMat, {
      sunDir,
      detail: lowQ ? 0.0 : 1.0,
      stationRadius: circumR,
      foamMap,
      boothLegs: boothLegsVec,
    });
  }
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  group.add(water);
  ownedGeometries.push(waterGeo);
  ownedMaterials.push(waterMat);

  // Sky dome — sculpted golden-hour cloud canvas, unlit, unfogged.
  const skyGeo = new THREE.SphereGeometry(SKY_RADIUS, lowQ ? 24 : 36, lowQ ? 12 : 18);
  const skyTex = buildSkyTexture();
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  // The ocean corners extend outside the dome. Never let the dome cut the horizon.
  skyMat.depthWrite = false;
  sky.renderOrder = -1000;
  sky.name = "sundial-sky";
  group.add(sky);
  ownedGeometries.push(skyGeo);
  ownedMaterials.push(skyMat);
  ownedTextures.push(skyTex);

  // Sun disc + halo, low over the water along SUN_AZIMUTH.
  const sunPos = sunDir.clone().multiplyScalar(SUN_DISTANCE);
  sunPos.y = SUN_HEIGHT;

  // * Soft-limbed disc: white-hot core melting to transparent, so the bloom pass sees
  // * a falloff instead of a saturated hard-edged plate (the run-2 cross flare).
  const sunTex = buildSoftDiscTexture([
    [0.0, "#ffffff"],
    [0.62, "#fff2d8"],
    [0.78, "rgba(255,224,165,0.6)"],
    [1.0, "rgba(255,200,120,0)"],
  ]);
  const sunGeo = new THREE.CircleGeometry(34, 40);
  const sunMat = new THREE.MeshBasicMaterial({
    color: 0xffe0b0,
    map: sunTex,
    transparent: true,
    // * Run-2 follow-up: "sun looks great now but a bit too bright" — uniform trim,
    // * falloff shape unchanged.
    opacity: 0.85,
    fog: false,
    depthWrite: false,
  });
  const sun = new THREE.Mesh(sunGeo, sunMat);
  sun.position.copy(sunPos);
  sun.lookAt(0, SUN_HEIGHT, 0);
  group.add(sun);
  ownedGeometries.push(sunGeo);
  ownedMaterials.push(sunMat);
  ownedTextures.push(sunTex);

  // * Soft multi-halo — mood over sharpness (large dim outer + hot inner). Shared
  // * white-falloff texture; material color supplies each layer's tint. Peak opacity
  // * sits slightly above the old flat values because the gradient only reaches it
  // * at the center.
  const haloTex = buildSoftDiscTexture([
    [0.0, "rgba(255,255,255,1)"],
    [0.4, "rgba(255,255,255,0.45)"],
    [0.75, "rgba(255,255,255,0.12)"],
    [1.0, "rgba(255,255,255,0)"],
  ]);
  ownedTextures.push(haloTex);
  const haloGeo = new THREE.CircleGeometry(72, 40);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xff6a30,
    map: haloTex,
    transparent: true,
    opacity: 0.42,
    fog: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.copy(sunPos).add(sunDir.clone().multiplyScalar(2));
  halo.lookAt(0, SUN_HEIGHT, 0);
  group.add(halo);
  ownedGeometries.push(haloGeo);
  ownedMaterials.push(haloMat);

  const outerHaloGeo = new THREE.CircleGeometry(120, 32);
  const outerHaloMat = new THREE.MeshBasicMaterial({
    color: 0xff4a18,
    map: haloTex,
    transparent: true,
    opacity: 0.18,
    fog: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerHalo = new THREE.Mesh(outerHaloGeo, outerHaloMat);
  outerHalo.position.copy(sunPos).add(sunDir.clone().multiplyScalar(4));
  outerHalo.lookAt(0, SUN_HEIGHT, 0);
  group.add(outerHalo);
  ownedGeometries.push(outerHaloGeo);
  ownedMaterials.push(outerHaloMat);

  // * Soft god-ray shafts from the sun toward the deck — pure mood, no gameplay cost.
  let shaftMats = /** @type {THREE.MeshBasicMaterial[]} */ ([]);
  {
    // * Radial falloff stretched over the tall plane — the untextured flat-opacity
    // * planes rendered their long edges as a visible vertical line through the sun
    // * (run-2 "cross" report, vertical arm). Peak opacity up vs the flat values
    // * because the gradient only reaches it at the center.
    const shaftTex = buildSoftDiscTexture([
      [0.0, "rgba(255,255,255,0.9)"],
      [0.5, "rgba(255,255,255,0.34)"],
      [1.0, "rgba(255,255,255,0)"],
    ]);
    ownedTextures.push(shaftTex);

    /**
     * * Every shaft carries its own base opacity in userData, because the 500 ms sun-step
     * * block OVERWRITES material.opacity each tick. `dabdb6b` raised these constructors
     * * from 0.045 + i*0.012 to 0.085 + i*0.02, but never touched the animator, which kept
     * * writing the pre-rebalance 0.04 + i*0.01 — so the shafts have shipped at roughly 47%
     * * of their authored value ever since, and raising the constructor again would lose to
     * * the same line.
     */
    const addShaft = (geo, baseOpacity, yaw, tiltX, pos, rollZ = 0) => {
      const shaftMat = new THREE.MeshBasicMaterial({
        color: 0xff8a40,
        map: shaftTex,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      shaftMat.userData.baseOpacity = baseOpacity;
      ownedMaterials.push(shaftMat);
      shaftMats.push(shaftMat);
      const shaft = new THREE.Mesh(geo, shaftMat);
      shaft.rotation.order = "YXZ";
      shaft.rotation.y = yaw;
      shaft.rotation.x = tiltX;
      shaft.rotation.z = rollZ;
      shaft.position.copy(pos);
      group.add(shaft);
      return shaft;
    };

    // Distant crepuscular sky shafts fanning diagonally from the low sun (High/Medium only).
    // Previous yaw-only offsets left all three planes vertical (one narrow beam pillar above
    // the sun); rollZ fans them cleanly across the sunset sky while keeping deck-raking shafts
    // below aligned to SUN_KEY_DISTANCE.
    if (!lowQ) {
      const shaftGeo = new THREE.PlaneGeometry(26, 210, 1, 1);
      ownedGeometries.push(shaftGeo);
      const sunRight = new THREE.Vector3(-sunDir.z, 0, sunDir.x);
      const fanSpecs = [
        { roll: -0.58, lat: -36, yOff: 26, opacity: 0.056 },
        { roll: -0.14, lat: -8, yOff: 32, opacity: 0.044 },
        { roll: 0.48, lat: 32, yOff: 28, opacity: 0.058 },
      ];
      for (const spec of fanSpecs) {
        const pos = sunDir.clone().multiplyScalar(170).addScaledVector(sunRight, spec.lat);
        pos.y = WATER_Y + spec.yOff;
        addShaft(shaftGeo, spec.opacity, -SUN_AZIMUTH + Math.PI / 2, -0.14, pos, spec.roll);
      }
    }

    // * Deck-raking shafts. The three above sit at sunDir*160 and y 22-30 — 160 m out over
    // * open water and 22 m up, so nothing they do lands on the plate. These cross the arena
    // * instead, tilted to the sun key's own 9.93 deg rather than the sky layer's 12.6, so
    // * the beam angle agrees with the light that casts the shadows.
    // *
    // * Built on EVERY tier (D-SUNDIAL-OQ6). Three additive quads sharing one texture is not
    // * what makes Low slow, and raking light is most of what sells this arena.
    {
      const rakeGeo = new THREE.PlaneGeometry(15, 120, 1, 1);
      ownedGeometries.push(rakeGeo);
      const sunElevation = Math.atan2(SUN_HEIGHT, SUN_KEY_DISTANCE);
      const rakeCount = lowQ ? 2 : 3;
      for (let i = 0; i < rakeCount; i += 1) {
        const lateral = (i - (rakeCount - 1) / 2) * 0.19;
        const pos = sunDir.clone().multiplyScalar(12);
        pos.y = 4.2 + i * 1.7;
        // * tiltX is PI/2 - elevation, NOT -elevation. rakeGeo is 15 wide x 120 LONG, so its
        // * long axis is local +Y; at -elevation that axis stays near-vertical and the shaft
        // * renders as a light pillar (measured: the first build read as two vertical columns
        // * in the sky, not as anything touching the plate). Under the YXZ order used here,
        // * rotation.x = PI/2 - elevation lays local +Y down onto the sun direction, and the
        // * existing -SUN_AZIMUTH + PI/2 yaw is already exactly the azimuth term that pairs
        // * with it, so the beam runs along the light and grazes the deck.
        addShaft(rakeGeo, 0.05 + i * 0.014, -SUN_AZIMUTH + Math.PI / 2 + lateral, Math.PI / 2 - sunElevation, pos);
      }
    }
  }

  // Sculpted volcanic island silhouettes & jagged basalt sea-stacks — each cluster is
  // one merged foreground ridge + a hazier background ridge set further back, sharing
  // `islandMat` so `#ff5a22` FogExp2 supplies atmospheric perspective cleanly.
  const islandMat = new THREE.MeshBasicMaterial({ color: 0x140a10 });
  ownedMaterials.push(islandMat);

  /**
   * Places one sculpted horizon ridge layer facing the arena.
   * @param {number} azimuth @param {number} dist
   * @param {"volcanic" | "seastacks"} kind @param {Array<[number, number]>} peaks
   * @param {number} seed @param {number} [yLift] @param {{ harbor?: boolean }} [opts]
   */
  const addSculptedRidge = (azimuth, dist, kind, peaks, seed, yLift = 0, opts = {}) => {
    const geo = buildSundialIslandGeometry(kind, peaks, seed, opts);
    ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, islandMat);
    mesh.position.set(Math.cos(azimuth) * dist, WATER_Y + yLift, Math.sin(azimuth) * dist);
    mesh.lookAt(0, WATER_Y + yLift, 0);
    group.add(mesh);
  };

  // Closest cluster — sculpted coastal harbor island + headland lighthouse & breakwater.
  addSculptedRidge(
    SUN_AZIMUTH + 0.55, 300, "volcanic",
    [[74, 38], [52, 26], [62, 31]], 0x151a9d01, 0, { harbor: true },
  );
  addSculptedRidge(
    SUN_AZIMUTH + 0.55, Math.min(300 + ISLAND_HAZE_DIST_OFFSET, ISLAND_MAX_DIST),
    "volcanic", [[42, 22], [32, 16]], 0x151a9d02, 1.5,
  );
  // Mid cluster — jagged basalt sea-stacks flanking the sun (replaces flat rectangular slabs).
  addSculptedRidge(
    SUN_AZIMUTH - 0.5, 335, "seastacks",
    [[14, 58], [13, 86], [15, 48], [12, 68]], 0x151a9d03, 0,
  );
  addSculptedRidge(
    SUN_AZIMUTH - 0.5, Math.min(335 + ISLAND_HAZE_DIST_OFFSET, ISLAND_MAX_DIST),
    "seastacks", [[9, 40], [8, 54]], 0x151a9d04, 1.5,
  );
  // Farthest cluster — distant volcanic silhouette melting into the ember horizon.
  addSculptedRidge(
    SUN_AZIMUTH + 1.6, 365, "volcanic",
    [[30, 21], [18, 34]], 0x151a9d05, 0,
  );
  addSculptedRidge(
    SUN_AZIMUTH + 1.6, Math.min(365 + ISLAND_HAZE_DIST_OFFSET, ISLAND_MAX_DIST),
    "volcanic", [[20, 14]], 0x151a9d06, 1.5,
  );

  // Seeded coastal harbor lights + warm lighthouse beacon on the closest island
  // (unfogged with per-light brightness spread so the town reads through the sunset haze).
  {
    const harborRng = makeCityRng(0x4a4b0401);
    const lightPositions = [];
    const lightColors = [];
    const baseAz = SUN_AZIMUTH + 0.55;
    for (let i = 0; i < 18; i += 1) {
      const az = baseAz + (harborRng() - 0.5) * 0.44;
      const d = 224 + harborRng() * 16;
      const tierY = i < 10 ? 1.0 + harborRng() * 3.8 : 4.8 + harborRng() * 7.2;
      lightPositions.push(Math.cos(az) * d, WATER_Y + tierY, Math.sin(az) * d);
      const b = 0.5 + harborRng() * 0.5;
      lightColors.push(b, b * 0.88, b * 0.68);
    }
    // Warm lighthouse lamp perched on the headland beacon.
    const lhAz = baseAz + 0.12;
    lightPositions.push(Math.cos(lhAz) * 266, WATER_Y + 26.2, Math.sin(lhAz) * 266);
    lightColors.push(1.0, 0.96, 0.84);

    const dotsGeo = new THREE.BufferGeometry();
    dotsGeo.setAttribute("position", new THREE.Float32BufferAttribute(lightPositions, 3));
    dotsGeo.setAttribute("color", new THREE.Float32BufferAttribute(lightColors, 3));
    const dotsMat = new THREE.PointsMaterial({
      color: 0xffc682,
      vertexColors: true,
      size: 2.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.88,
      fog: false,
      depthWrite: false,
    });
    const dots = new THREE.Points(dotsGeo, dotsMat);
    group.add(dots);
    ownedGeometries.push(dotsGeo);
    ownedMaterials.push(dotsMat);
  }

  // Offshore wind farm — three distant turbines, fogged like the islands so they sit in
  // the same haze tier. Slow rotor motion sells the "working facility" horizon.
  const turbineMat = new THREE.MeshBasicMaterial({ color: 0x2a141d });
  ownedMaterials.push(turbineMat);
  const towerGeo = new THREE.CylinderGeometry(0.6, 1.3, 26, 6);
  // * The rotor was ONE BoxGeometry(0.9, 24, 0.3) spinning about its centre — a rectangular
  // * paddle, which is why it read as a radar dish rather than a turbine. Now three blades
  // * and a hub merged into a single geometry, so three rotor meshes still cost three draw
  // * calls. Swept radius stays ~12 m: the horizon silhouette keeps its scale, not its shape.
  const bladeGeo = new THREE.BoxGeometry(0.7, 11.5, 0.22);
  bladeGeo.translate(0, 6.15, 0); // root at the hub, tip outward
  const hubGeo = new THREE.CylinderGeometry(0.9, 0.9, 1.2, 8);
  hubGeo.rotateX(Math.PI / 2); // axis along local Z, the spin axis
  /** @type {THREE.BufferGeometry[]} */
  const rotorParts = [hubGeo];
  for (let b = 0; b < 3; b += 1) {
    const blade = bladeGeo.clone();
    blade.rotateZ((b * Math.PI * 2) / 3);
    rotorParts.push(blade);
  }
  const rotorGeo = BufferGeometryUtils.mergeGeometries(rotorParts, false);
  for (const g of rotorParts) g.dispose();
  bladeGeo.dispose();
  const nacelleGeo = new THREE.BoxGeometry(1.6, 1.5, 4.2);
  ownedGeometries.push(towerGeo, rotorGeo, nacelleGeo);
  const rotors = [];
  // * 0.00042 rad/ms is 4.0 RPM — a slow sweep. Utility turbines run 10-20; these are
  // * 12.0 / 10.5 / 13.5 RPM, kept non-harmonic so the three never lock into step.
  const turbineSpecs = [
    { az: SUN_AZIMUTH - 1.05, dist: 290, spin: 0.00126 },
    { az: SUN_AZIMUTH + 1.15, dist: 325, spin: 0.00110 },
    { az: SUN_AZIMUTH + 2.55, dist: 350, spin: 0.00141 },
  ];
  const towers = new THREE.InstancedMesh(towerGeo, turbineMat, turbineSpecs.length);
  // * The nacelle is fixed to the tower head, so it must NOT spin with the blades — its own
  // * instanced mesh rather than part of the rotor geometry. One extra draw call, total 5.
  const nacelles = new THREE.InstancedMesh(nacelleGeo, turbineMat, turbineSpecs.length);
  for (let i = 0; i < turbineSpecs.length; i += 1) {
    const t = turbineSpecs[i];
    const x = Math.cos(t.az) * Math.min(t.dist, ISLAND_MAX_DIST);
    const z = Math.sin(t.az) * Math.min(t.dist, ISLAND_MAX_DIST);
    _dummy.position.set(x, WATER_Y + 13, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    towers.setMatrixAt(i, _dummy.matrix);

    // Nacelle sits at hub height, long axis pointing back down the arena bearing.
    _dummy.position.set(x, WATER_Y + 26, z);
    _dummy.lookAt(0, WATER_Y + 26, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    nacelles.setMatrixAt(i, _dummy.matrix);

    const rotor = new THREE.Mesh(rotorGeo, turbineMat);
    rotor.position.set(x, WATER_Y + 26, z);
    rotor.lookAt(0, WATER_Y + 26, 0);
    rotor.translateZ(2.3); // clear of the nacelle, on the arena-facing side
    rotor.userData.spin = t.spin;
    rotor.userData.phase = i * 1.7;
    group.add(rotor);
    rotors.push(rotor);
  }
  towers.instanceMatrix.needsUpdate = true;
  nacelles.instanceMatrix.needsUpdate = true;
  group.add(towers);
  group.add(nacelles);

  // Orbital gate — framed colossal half-submerged ring with structural ribs, outer truss
  // arc, inner docking pylons, waterline anchor towers, and breathing guidance beacons.
  let gateDotsMat = null;
  {
    const gateGroup = new THREE.Group();
    const gateAz = SUN_AZIMUTH - 2.0;
    const gateDist = Math.min(370, ISLAND_MAX_DIST);
    gateGroup.position.set(Math.cos(gateAz) * gateDist, WATER_Y + 10, Math.sin(gateAz) * gateDist);
    gateGroup.lookAt(0, WATER_Y + 10, 0);

    const gateGeo = buildSundialOrbitalGateGeometry();
    const gateTint = new Float32Array(gateGeo.attributes.position.count * 3);
    const seaMist = new THREE.Color(0xe17952);
    const steel = new THREE.Color();
    for (let i = 0; i < gateGeo.attributes.position.count; i++) {
      const p = gateGeo.attributes.position;
      const a = Math.atan2(p.getY(i), p.getX(i));
      steel.setHex(p.getZ(i) > 2.35 ? 0xf69c56 : 0x79465b);
      steel.multiplyScalar(0.78 + 0.3 * gateGeo.attributes.normal.getY(i) + 0.17 * Math.cos(a * 24));
      // The gate origin sits ten metres above the water. Tint solid steel so the ocean depth test resolves the waterline.
      const height = p.getY(i) + 10;
      steel.lerp(seaMist, 1 - THREE.MathUtils.smoothstep(height, 0, 26));
      steel.toArray(gateTint, 3 * i);
    }
    gateGeo.setAttribute("color", new THREE.BufferAttribute(gateTint, 3));
    const gateMat = new THREE.MeshBasicMaterial({
      map: coastalWear, vertexColors: true, fog: false,
    });
    ownedGeometries.push(gateGeo);
    ownedMaterials.push(gateMat);
    gateMat.userData.stationCoast = true;
    gateGroup.add(new THREE.Mesh(gateGeo, gateMat));

    const dotPositions = [];
    for (let i = 0; i < 11; i += 1) {
      const a = Math.PI * (0.08 + (i / 10) * 0.84); // upper span
      dotPositions.push(Math.cos(a) * 48, Math.sin(a) * 48, 3.4);
    }
    const gateDotsGeo = new THREE.BufferGeometry();
    gateDotsGeo.setAttribute("position", new THREE.Float32BufferAttribute(dotPositions, 3));
    gateDotsMat = new THREE.PointsMaterial({
      color: 0x9ce2ff,
      size: 2.8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.55,
      fog: false,
      depthWrite: false,
    });
    ownedGeometries.push(gateDotsGeo);
    ownedMaterials.push(gateDotsMat);
    gateGroup.add(new THREE.Points(gateDotsGeo, gateDotsMat));
    group.add(gateGroup);
  }

  // Stepped arcology skyline — terraced megastructure towers, dual skybridges, crown
  // spires, crisp recessed lit window bands, and rooftop aviation beacons (1 silhouette
  // draw call + 1 window draw call + 1 beacon draw call).
  {
    const cityAz = SUN_AZIMUTH + 3.05;
    const cityDist = Math.min(380, ISLAND_MAX_DIST);
    const cityGroup = new THREE.Group();
    cityGroup.position.set(Math.cos(cityAz) * cityDist, WATER_Y, Math.sin(cityAz) * cityDist);
    // rotation.y = PI/2 - cityAz maps local -Z inward toward the arena so recessed
    // window strips face the players directly.
    cityGroup.rotation.y = Math.PI / 2 - cityAz;

    const { silhouetteGeo, windowGeo, beaconPositions } = buildSundialCityGeometry();
    // The horizon fog turns a tower at 380 m almost entirely orange. Bake
    // its warm sea haze and cooler upper floors into the merged skyline.
    const cityPos = silhouetteGeo.attributes.position;
    const cityNormal = silhouetteGeo.attributes.normal;
    const colors = new Float32Array(cityPos.count * 3);
    const haze = new THREE.Color(0xde6645);
    const high = new THREE.Color(0x67304c);
    const tint = new THREE.Color();
    for (let i = 0; i < cityPos.count; i++) {
      tint.copy(haze).lerp(high, Math.min(1, cityPos.getY(i) / 95));
      tint.multiplyScalar(0.88 + cityNormal.getX(i) * 0.26 + cityNormal.getY(i) * 0.12);
      tint.toArray(colors, i * 3);
    }
    silhouetteGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const facadeMap = buildCoastalFinish("glass");
    const windowMap = buildCoastalFinish("window");
    ownedTextures.push(facadeMap, windowMap);
    const cityMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: facadeMap, fog: false });
    const winMat = new THREE.MeshBasicMaterial({
      color: 0xffe2b2,
      map: windowMap,
      transparent: true,
      opacity: 0.42,
      fog: false,
      depthWrite: false,
    });
    // Solid facades resolve against the ocean. Only window lights fade.
    winMat.polygonOffset = true;
    winMat.polygonOffsetUnits = -2;
    let winMatFinal = /** @type {any} */ (winMat);
    if (webGpuTsl?.createSundialWaterfrontMistTsl) {
      winMatFinal = webGpuTsl.createSundialWaterfrontMistTsl(winMat);
      winMat.dispose();
    } else {
      winMat.onBeforeCompile = shader => {
        shader.vertexShader = "varying vec2 coast;\n" + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\ncoast = position.xy;");
        shader.fragmentShader = "varying vec2 coast;\n" + shader.fragmentShader.replace("#include <opaque_fragment>",
          `float mist = smoothstep(-1.0, 19.0, coast.y + 3.1*sin(coast.x*0.18) + 1.7*cos(coast.x*0.37));
          diffuseColor.a *= mist;
          #include <opaque_fragment>`);
      };
    }
    ownedGeometries.push(silhouetteGeo, windowGeo);
    cityMat.userData.stationCoast = winMatFinal.userData.stationCoast = true;
    ownedMaterials.push(cityMat, winMatFinal);
    cityGroup.add(new THREE.Mesh(silhouetteGeo, cityMat));
    cityGroup.add(new THREE.Mesh(windowGeo, winMatFinal));

    const beaconGeo = new THREE.BufferGeometry();
    beaconGeo.setAttribute("position", new THREE.Float32BufferAttribute(beaconPositions, 3));
    const beaconMat = new THREE.PointsMaterial({
      color: 0xffa658,
      size: 3.0,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
      fog: false,
      depthWrite: false,
    });
    ownedGeometries.push(beaconGeo);
    ownedMaterials.push(beaconMat);
    cityGroup.add(new THREE.Points(beaconGeo, beaconMat));
    group.add(cityGroup);
  }

  // Ringed planet + companion moon — 256×256 swirled gas giant, Cassini-division banded
  // ring with cast planet shadow, and 96×96 cratered moon hung high in the dusk sky.
  {
    const planetGroup = new THREE.Group();
    const planetAz = SUN_AZIMUTH - 2.4;
    const planetDistH = 350;
    // * Elevation ~22° — the chase camera sees up to ~27° above horizontal, so any
    // * higher and the planet lives permanently above the top of the frame.
    planetGroup.position.set(
      Math.cos(planetAz) * planetDistH, 140, Math.sin(planetAz) * planetDistH,
    );
    planetGroup.lookAt(0, 0, 0);

    // 256×256 swirled gas giant disc (seeded atmospheric jet bands + storm oval + limb +
    // verified right-side sunset terminator).
    const pSize = 256;
    const bandCanvas = document.createElement("canvas");
    bandCanvas.width = pSize;
    bandCanvas.height = pSize;
    const bctx = bandCanvas.getContext("2d");
    const pRng = makeCityRng(0x9a591a9e);

    const baseGrad = bctx.createLinearGradient(0, 0, 0, pSize);
    baseGrad.addColorStop(0.0, "#7f5b78");
    baseGrad.addColorStop(0.25, "#cfa2be");
    baseGrad.addColorStop(0.5, "#dfb4be");
    baseGrad.addColorStop(0.75, "#b986a6");
    baseGrad.addColorStop(1.0, "#6d4c68");
    bctx.fillStyle = baseGrad;
    bctx.fillRect(0, 0, pSize, pSize);

    // Wavy zonal cloud jet bands across latitude.
    const bandPalette = [
      "rgba(154,100,138,0.62)",
      "rgba(232,172,158,0.48)",
      "rgba(116,74,110,0.58)",
      "rgba(210,148,146,0.45)",
      "rgba(142,92,130,0.55)",
    ];
    for (let b = 0; b < 14; b += 1) {
      const yBase = 16 + (b / 14) * (pSize - 32);
      const thick = 5 + pRng() * 11;
      const amp = 2.5 + pRng() * 5.0;
      const freq = 0.025 + pRng() * 0.03;
      const phase = pRng() * Math.PI * 2;
      bctx.strokeStyle = bandPalette[b % bandPalette.length];
      bctx.lineWidth = thick;
      bctx.beginPath();
      for (let x = 0; x <= pSize; x += 6) {
        const bend = 1 - ((x - 128) / 128) ** 2;
        const y = yBase + bend * (8 + Math.sin(x * freq + phase) * amp * 0.54 + Math.cos(x * freq * 2.1) * amp * 0.19);
        if (x === 0) bctx.moveTo(x, y);
        else bctx.lineTo(x, y);
      }
      bctx.stroke();
    }

    // Subtle anticyclonic storm oval in the southern temperate belt.
    bctx.save();
    bctx.translate(pSize * 0.64, pSize * 0.61);
    bctx.scale(1.6, 0.72);
    const storm = bctx.createRadialGradient(0, 0, 2, 0, 0, 16);
    storm.addColorStop(0.0, "rgba(255,192,156,0.55)");
    storm.addColorStop(0.55, "rgba(182,102,118,0.42)");
    storm.addColorStop(1.0, "rgba(182,102,118,0)");
    bctx.fillStyle = storm;
    bctx.beginPath();
    bctx.arc(0, 0, 16, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();

    // Limb darkening + verified right-hand sun-side terminator.
    bctx.globalCompositeOperation = "multiply";
    const limb = bctx.createRadialGradient(128, 128, 48, 128, 128, 128);
    limb.addColorStop(0.0, "#ffffff");
    limb.addColorStop(0.72, "#cfc2cc");
    limb.addColorStop(1.0, "#5e4959");
    bctx.fillStyle = limb;
    bctx.fillRect(0, 0, pSize, pSize);

    const term = bctx.createRadialGradient(200, 120, 24, 168, 128, 184);
    term.addColorStop(0.0, "#ffffff");
    term.addColorStop(0.55, "#b6a2b0");
    term.addColorStop(1.0, "#352632");
    bctx.fillStyle = term;
    bctx.fillRect(0, 0, pSize, pSize);
    bctx.globalCompositeOperation = "source-over";

    // Delicate warm sunset atmospheric rim highlight on the sunward limb.
    const rimGrad = bctx.createRadialGradient(212, 120, 60, 146, 126, 128);
    rimGrad.addColorStop(0.0, "rgba(255,204,162,0)");
    rimGrad.addColorStop(0.82, "rgba(255,186,144,0.12)");
    rimGrad.addColorStop(0.96, "rgba(255,208,164,0.34)");
    rimGrad.addColorStop(1.0, "rgba(255,208,164,0)");
    bctx.fillStyle = rimGrad;
    bctx.fillRect(0, 0, pSize, pSize);

    const bandTex = new THREE.CanvasTexture(bandCanvas);
    bandTex.colorSpace = THREE.SRGBColorSpace;
    ownedTextures.push(bandTex);

    const planetGeo = new THREE.CircleGeometry(34, 48);
    // * depthWrite TRUE so the ring's far half occludes cleanly behind the planet disc.
    const planetMat = new THREE.MeshBasicMaterial({
      map: bandTex,
      transparent: true,
      opacity: 0.56,
      fog: false,
      depthWrite: true,
    });
    ownedGeometries.push(planetGeo);
    ownedMaterials.push(planetMat);
    const planet = new THREE.Mesh(planetGeo, planetMat);
    planet.renderOrder = -1;
    planetGroup.add(planet);

    // 256×256 procedural banded Cassini-division ring texture with planet night-side shadow.
    const ringCanvas = document.createElement("canvas");
    ringCanvas.width = 256;
    ringCanvas.height = 256;
    const rctx = ringCanvas.getContext("2d");
    const rc = 128;
    const innerPx = Math.round(rc * (42 / 64));
    const ringBandGrad = rctx.createRadialGradient(rc, rc, innerPx, rc, rc, rc);
    ringBandGrad.addColorStop(0.0, "rgba(220,192,212,0.08)");
    ringBandGrad.addColorStop(0.14, "rgba(232,202,216,0.38)"); // C → B inner
    ringBandGrad.addColorStop(0.46, "rgba(246,216,220,0.85)"); // bright B-ring
    ringBandGrad.addColorStop(0.56, "rgba(240,206,214,0.72)");
    ringBandGrad.addColorStop(0.60, "rgba(40,26,38,0.06)"); // Cassini Division gap
    ringBandGrad.addColorStop(0.66, "rgba(40,26,38,0.08)");
    ringBandGrad.addColorStop(0.71, "rgba(226,196,212,0.58)"); // A-ring
    ringBandGrad.addColorStop(0.86, "rgba(210,180,202,0.42)");
    ringBandGrad.addColorStop(0.90, "rgba(60,40,56,0.14)"); // Encke gap
    ringBandGrad.addColorStop(0.94, "rgba(218,188,208,0.35)");
    ringBandGrad.addColorStop(1.0, "rgba(218,188,208,0)");
    rctx.fillStyle = ringBandGrad;
    rctx.fillRect(0, 0, 256, 256);

    // Only tint existing ring dust. Multiplying a filled wedge also wrote
    // opacity into the Cassini gap and left a hard triangle across the limb.
    rctx.globalCompositeOperation = "source-atop";
    const eclipse = rctx.createLinearGradient(16, 44, 96, 132);
    eclipse.addColorStop(0, "rgba(58,32,66,0.68)");
    eclipse.addColorStop(0.85, "rgba(58,32,66,0)");
    rctx.fillStyle = eclipse;
    rctx.fillRect(0, 0, 256, 256);
    rctx.globalCompositeOperation = "source-over";

    const ringTex = new THREE.CanvasTexture(ringCanvas);
    ringTex.colorSpace = THREE.SRGBColorSpace;
    ownedTextures.push(ringTex);

    const ringGeo = new THREE.RingGeometry(42, 64, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      color: 0xe6cde0,
      transparent: true,
      opacity: 0.44,
      fog: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedGeometries.push(ringGeo);
    ownedMaterials.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = 1.27;
    planetGroup.rotateZ(-0.19); // Roll around the local viewing axis established by lookAt.
    planetGroup.add(ring);

    // 96×96 cratered companion moon with matching right-side sunset terminator.
    const moonSize = 96;
    const moonCanvas = document.createElement("canvas");
    moonCanvas.width = moonSize;
    moonCanvas.height = moonSize;
    const mctx = moonCanvas.getContext("2d");
    mctx.fillStyle = "#dfd2de";
    mctx.fillRect(0, 0, moonSize, moonSize);
    for (const [mx, my, mr, ma] of [
      [34, 38, 16, 0.22], [58, 52, 13, 0.18], [46, 66, 10, 0.16], [64, 30, 9, 0.14],
    ]) {
      const mare = mctx.createRadialGradient(mx, my, 1, mx, my, mr);
      mare.addColorStop(0, `rgba(118,98,116,${ma})`);
      mare.addColorStop(1, "rgba(118,98,116,0)");
      mctx.fillStyle = mare;
      mctx.beginPath();
      mctx.arc(mx, my, mr, 0, Math.PI * 2);
      mctx.fill();
    }
    mctx.globalCompositeOperation = "multiply";
    const moonLimb = mctx.createRadialGradient(48, 48, 16, 48, 48, 48);
    moonLimb.addColorStop(0, "#ffffff");
    moonLimb.addColorStop(0.7, "#cdc2ca");
    moonLimb.addColorStop(1, "#584654");
    mctx.fillStyle = moonLimb;
    mctx.fillRect(0, 0, moonSize, moonSize);
    const moonTerm = mctx.createRadialGradient(75, 45, 9, 63, 48, 69);
    moonTerm.addColorStop(0, "#ffffff");
    moonTerm.addColorStop(0.55, "#b5a5b1");
    moonTerm.addColorStop(1, "#352632");
    mctx.fillStyle = moonTerm;
    mctx.fillRect(0, 0, moonSize, moonSize);
    mctx.globalCompositeOperation = "source-over";
    const moonTex = new THREE.CanvasTexture(moonCanvas);
    moonTex.colorSpace = THREE.SRGBColorSpace;
    ownedTextures.push(moonTex);

    const moonGeo = new THREE.CircleGeometry(6.8, 28);
    const moonMat = new THREE.MeshBasicMaterial({
      color: 0xded2de,
      map: moonTex,
      transparent: true,
      opacity: 0.5,
      fog: false,
      depthWrite: false,
    });
    ownedGeometries.push(moonGeo);
    ownedMaterials.push(moonMat);
    const moon = new THREE.Mesh(moonGeo, moonMat);
    moon.position.set(66, -30, 0);
    planetGroup.add(moon);

    group.add(planetGroup);
  }

  // Spaceships — three sleek swept-wing offshore shuttles orbiting the horizon with
  // soft glowing thruster plumes (built on every tier including Low).
  let ships = null;
  let shipGlowGeo = null;
  const shipStates = [];
  {
    const shipGeo = buildSundialShipGeometry();
    const shipMat = new THREE.MeshBasicMaterial({ color: 0x1c0f16 });
    ownedGeometries.push(shipGeo);
    ownedMaterials.push(shipMat);
    ships = new THREE.InstancedMesh(shipGeo, shipMat, 3);
    for (let i = 0; i < 3; i += 1) {
      shipStates.push({
        radius: 255 + i * 38,
        height: 52 + i * 17,
        speed: (0.000020 + i * 0.000007) * (i === 1 ? -1 : 1),
        phase: i * 2.3,
      });
    }
    group.add(ships);

    shipGlowGeo = new THREE.BufferGeometry();
    shipGlowGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    // * A mapless PointsMaterial draws a hard square — these engine glows were flat 3×3 px
    // * additive plates. That is precisely the shape buildSoftDiscTexture exists to avoid
    // * (see its docstring: a flat-opacity additive shape hands bloom a saturated plate, the
    // * run-2 cross flare). White stops so the material's 0x7ad9ff multiplies through, same
    // * as the sun and halo layers. Size goes 3 → 6 in the SAME change on purpose: a
    // * gradient needs pixels to resolve in, and at 3 px a soft disc is still a square.
    const shipGlowTex = buildSoftDiscTexture([
      [0.0, "#ffffff"],
      [0.35, "rgba(255,255,255,0.45)"],
      [1.0, "rgba(255,255,255,0)"],
    ]);
    ownedTextures.push(shipGlowTex);
    const shipGlowMat = new THREE.PointsMaterial({
      color: 0x7ad9ff,
      map: shipGlowTex,
      size: 6.0,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.75,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    ownedGeometries.push(shipGlowGeo);
    ownedMaterials.push(shipGlowMat);
    group.add(new THREE.Points(shipGlowGeo, shipGlowMat));
  }

  // Gulls — sculpted V-wing silhouettes circling the station (skipped in Low Quality).
  // Seeded so captures stay reproducible (zero Math.random() drift).
  let gulls = null;
  const gullStates = [];
  if (!lowQ) {
    const gullGeo = buildSundialGullGeometry();
    const gullMat = new THREE.MeshBasicMaterial({ color: 0x241119, side: THREE.DoubleSide });
    ownedGeometries.push(gullGeo);
    ownedMaterials.push(gullMat);
    const GULL_COUNT = 7;
    const gullRng = makeCityRng(0x6011b1ad);
    gulls = new THREE.InstancedMesh(gullGeo, gullMat, GULL_COUNT);
    for (let i = 0; i < GULL_COUNT; i += 1) {
      gullStates.push({
        radius: 48 + gullRng() * 40,
        height: 11 + gullRng() * 11,
        speed: (0.000085 + gullRng() * 0.000055) * (i % 2 === 0 ? 1 : -1),
        phase: (i / GULL_COUNT) * Math.PI * 2 + gullRng() * 0.45,
        flapPhase: gullRng() * Math.PI * 2,
        scale: 0.85 + gullRng() * 0.45,
      });
    }
    group.add(gulls);
  }

  // Waterline golden sea-mist wisps — soft sunlit spray rising around the platform skirt
  // (High/Medium only, 1 instanced draw call). Grounds the octagon in the moving ocean.
  let seaMist = null;
  let seaMistMat = null;
  const seaMistStates = [];
  if (!lowQ) {
    const mistTex = buildSoftDiscTexture([
      [0.0, "rgba(255,255,255,0.85)"],
      [0.42, "rgba(255,255,255,0.34)"],
      [0.78, "rgba(255,255,255,0.08)"],
      [1.0, "rgba(255,255,255,0)"],
    ]);
    ownedTextures.push(mistTex);
    const mistGeo = new THREE.PlaneGeometry(15, 5.2, 1, 1);
    ownedGeometries.push(mistGeo);
    seaMistMat = new THREE.MeshBasicMaterial({
      color: 0xff8644,
      map: mistTex,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(seaMistMat);
    const MIST_COUNT = 16;
    const mistRng = makeCityRng(0x5ea91571);
    seaMist = new THREE.InstancedMesh(mistGeo, seaMistMat, MIST_COUNT);
    for (let i = 0; i < MIST_COUNT; i += 1) {
      seaMistStates.push({
        baseAngle: (i / MIST_COUNT) * Math.PI * 2 + (mistRng() - 0.5) * 0.16,
        radius: circumR * (1.04 + mistRng() * 0.24),
        baseY: WATER_Y + 1.4 + mistRng() * 1.4,
        driftSpeed: 0.000018 + mistRng() * 0.000012,
        bobPhase: mistRng() * Math.PI * 2,
        scaleX: 0.8 + mistRng() * 0.65,
        scaleY: 0.75 + mistRng() * 0.5,
      });
    }
    group.add(seaMist);
  }

  // * Stepped sunset budget — continuous sunDir/water; sun color + far decor stepped.
  let _lastSunStepMs = -1e9;
  let _lastDecorStepMs = -1e9;
  const SUN_STEP_MS = 500;
  const DECOR_STEP_MS = isLowQualityMode() ? 2000 : 0;

  // Per-frame seascape animation — sun drift (mutates sunDir/sun/halo in place, zero
  // allocations; initZanzibarPlatform reads sunDir afterward to keep sunLight coherent),
  // ocean wave phase, ripple-normal drift, rotor spin, gull orbits, mist.
  function update(timeMs) {
    const azimuth = SUN_AZIMUTH + Math.sin(timeMs * SUN_DRIFT_SPEED) * SUN_DRIFT_AMPLITUDE_RAD;
    sunDir.set(Math.cos(azimuth), 0, Math.sin(azimuth));
    oceanUniforms.uOceanTime.value = timeMs * 0.001;
    sun.position.set(sunDir.x * SUN_DISTANCE, SUN_HEIGHT, sunDir.z * SUN_DISTANCE);
    sun.lookAt(0, SUN_HEIGHT, 0);
    halo.position.set(sun.position.x + sunDir.x * 2, SUN_HEIGHT, sun.position.z + sunDir.z * 2);
    halo.lookAt(0, SUN_HEIGHT, 0);
    outerHalo.position.set(sun.position.x + sunDir.x * 4, SUN_HEIGHT, sun.position.z + sunDir.z * 4);
    outerHalo.lookAt(0, SUN_HEIGHT, 0);

    if (timeMs - _lastSunStepMs >= SUN_STEP_MS) {
      _lastSunStepMs = timeMs;
      const sunPulse = 0.92 + 0.08 * Math.sin(timeMs * 0.00055);
      sunMat.color.setRGB(1.0 * sunPulse, 0.88 * sunPulse, 0.69 * sunPulse);
      haloMat.opacity = 0.28 + 0.08 * Math.sin(timeMs * 0.0007);
      outerHaloMat.opacity = 0.1 + 0.04 * Math.sin(timeMs * 0.00045 + 1.0);
      for (let i = 0; i < shaftMats.length; i += 1) {
        // * Read the per-material base, do NOT re-derive from i. This line used to write
        // * 0.04 + i*0.01 while the constructors said 0.085 + i*0.02, and this line wins —
        // * so the shafts shipped at ~47% of their authored value from dabdb6b onward. It
        // * would also have mis-scaled the deck-raking shafts, which share this array.
        const base = shaftMats[i].userData.baseOpacity ?? 0.04;
        shaftMats[i].opacity = base * (0.85 + 0.15 * Math.sin(timeMs * 0.0006 + i));
      }
      if (seaMistMat) seaMistMat.opacity = 0.055 + 0.015 * Math.sin(timeMs * 0.0005);
    }

    // * Per-frame, NOT in the 500 ms block above: this sine's period is 2π/0.0009 ≈ 7 s, so
    // * stepping it every 500 ms gave 14 samples per cycle — jumps of up to 0.09 opacity at
    // * the steepest part, which staircases instead of breathing. One sin and one write.
    if (gateDotsMat) gateDotsMat.opacity = 0.45 + Math.sin(timeMs * 0.0009) * 0.2;

    for (let i = 0; i < rotors.length; i += 1) {
      const rotor = rotors[i];
      rotor.rotation.z = rotor.userData.phase + timeMs * rotor.userData.spin;
    }

    // * Ships run PER FRAME, outside the decor step, on every tier. Low sets DECOR_STEP_MS
    // * to 2000, and at these orbit speeds a 2 s step moves the nearest craft ~10 m across
    // * a 255 m radius — a visible teleport rather than a glide. Three instance matrices
    // * and three point positions is the whole per-frame cost, which is what Low can afford.
    if (ships && shipGlowGeo && ships.visible !== false) {
      const glowPos = shipGlowGeo.attributes.position;
      for (let i = 0; i < shipStates.length; i += 1) {
        const s = shipStates[i];
        const a = s.phase + timeMs * s.speed;
        const x = Math.cos(a) * s.radius;
        const z = Math.sin(a) * s.radius;
        const y = s.height + Math.sin(timeMs * 0.0002 + s.phase) * 3;
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, -a - Math.sign(s.speed) * (Math.PI / 2), Math.sign(s.speed) * 0.12);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        ships.setMatrixAt(i, _dummy.matrix);
        const tx = -Math.sin(a) * Math.sign(s.speed);
        const tz = Math.cos(a) * Math.sign(s.speed);
        glowPos.setXYZ(i, x - tx * 4.2, y, z - tz * 4.2);
      }
      ships.instanceMatrix.needsUpdate = true;
      glowPos.needsUpdate = true;
    }

    const runDecor = DECOR_STEP_MS === 0 || timeMs - _lastDecorStepMs >= DECOR_STEP_MS;
    if (runDecor) {
      _lastDecorStepMs = timeMs;
      if (gulls && gulls.visible !== false) {
        _dummy.rotation.order = "YXZ";
        for (let i = 0; i < gullStates.length; i += 1) {
          const g = gullStates[i];
          const a = g.phase + timeMs * g.speed;
          const dirSign = g.speed >= 0 ? 1 : -1;
          const flap = Math.sin(timeMs * 0.0075 + g.flapPhase);
          _dummy.position.set(
            Math.cos(a) * g.radius,
            g.height + Math.sin(timeMs * 0.00045 + g.phase) * 1.35 + flap * 0.12,
            Math.sin(a) * g.radius,
          );
          // Local +Z faces tangent flight direction; roll banks smoothly into the orbit turn.
          const yaw = dirSign > 0 ? -a : Math.PI - a;
          const pitch = Math.cos(timeMs * 0.00045 + g.phase) * 0.08;
          const bank = dirSign * 0.24 + flap * 0.16;
          _dummy.rotation.set(pitch, yaw, bank);
          _dummy.scale.set(g.scale, g.scale * (0.85 + 0.35 * flap), g.scale);
          _dummy.updateMatrix();
          gulls.setMatrixAt(i, _dummy.matrix);
        }
        _dummy.rotation.order = "XYZ";
        gulls.instanceMatrix.needsUpdate = true;
      }
      if (seaMist) {
        for (let i = 0; i < seaMistStates.length; i += 1) {
          const m = seaMistStates[i];
          const a = m.baseAngle + timeMs * m.driftSpeed;
          const bob = Math.sin(timeMs * 0.00055 + m.bobPhase);
          _dummy.position.set(
            Math.cos(a) * m.radius,
            m.baseY + bob * 0.35,
            Math.sin(a) * m.radius,
          );
          // Tangent-facing around the octagon skirt so mist reads as a soft atmospheric halo.
          _dummy.rotation.set(0, -a + Math.PI / 2, 0);
          _dummy.scale.set(m.scaleX, m.scaleY * (0.92 + 0.12 * bob), 1);
          _dummy.updateMatrix();
          seaMist.setMatrixAt(i, _dummy.matrix);
        }
        seaMist.instanceMatrix.needsUpdate = true;
      }
    }
  }

  scene.add(group);
  return {
    group,
    sky,
    sunDir,
    update,
    waterMat,
    ownedGeometries,
    ownedMaterials,
    ownedTextures,
  };
}

/**
 * The octagonal deck: visual slab, fascia trim, under-skirt, perimeter truss ring, corner
 * pylons down to the water, support pillars, podium (grille walls, cap plate, hologram,
 * guide lights), beacon masts, deck + podium convex-hull colliders, and eight corner
 * bollards.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @param {any} config
 * @param {number} circumR
 * @param {boolean} detailed Enable deck wear.
 * @returns {{ group: THREE.Group, body: import("@dimforge/rapier3d").RigidBody,
 *   deckMesh: THREE.Mesh, capPlate: THREE.Mesh,
 *   podium: THREE.Mesh, floorColliderHandles: number[], clangHandles: number[], deckTex: THREE.CanvasTexture,
 *   neonStripMeshes: THREE.Mesh[],
 *   neonYellowMat: THREE.Material, panelTex: THREE.CanvasTexture,
 *   panelNormalTex: THREE.Texture, blinkMat: THREE.Material, serviceMat: THREE.Material,
 *   update: (timeMs: number) => void,
 *   ownedGeometries: THREE.BufferGeometry[],
 *   ownedMaterials: THREE.Material[], ownedTextures: THREE.Texture[] }}
 */
function buildDeck(scene, world, config, circumR, detailed) {
  const lowQ = isLowQualityMode();
  const group = new THREE.Group();
  /** @type {THREE.BufferGeometry[]} */
  const ownedGeometries = [];
  /** @type {THREE.Material[]} */
  const ownedMaterials = [];
  /** @type {THREE.Texture[]} */
  const ownedTextures = [];
  const apothem = circumR * COS_HALF;

  const services = buildStationServices(apothem, config.booth, lowQ);
  const steelRoughness = detailed ? document.createElement("canvas") : undefined;
  const serviceWear = buildCoastalFinish("weathering", steelRoughness);
  ownedTextures.push(serviceWear);
  const serviceMat = new THREE.MeshStandardMaterial({
    map: serviceWear,
    vertexColors: true, roughness: 0.48, metalness: 0.38,
  });
  if (steelRoughness) {
    const relief = buildNormalMapFromCanvas(serviceWear.image, 1.6);
    relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
    serviceMat.normalMap = relief;
    serviceMat.normalScale.setScalar(.32);
    serviceMat.roughnessMap = new THREE.CanvasTexture(steelRoughness);
    serviceMat.roughnessMap.wrapS = serviceMat.roughnessMap.wrapT = THREE.RepeatWrapping;
    serviceMat.roughness = .65;
    ownedTextures.push(relief, serviceMat.roughnessMap);
  }
  ownedGeometries.push(services);
  ownedMaterials.push(serviceMat);
  group.add(new THREE.Mesh(services, serviceMat));

  // --- Visual: deck slab ---
  const deckTex = buildDeckTexture(circumR, detailed);
  const deckRoughTex = buildDeckRoughnessTexture(circumR, detailed);
  // * Structural relief for the plate. Shares the deck's planar cap UVs, so it registers
  // * with the albedo's seams and bolts without any extra UV work.
  const deckNormalTex = buildDeckNormalTexture(circumR);
  ownedTextures.push(deckTex, deckRoughTex, deckNormalTex);
  const deckTopMat = createPhysicalMaterial({
    map: deckTex,
    color: 0xffffff,
    roughness: 1.0, // roughnessMap carries the value (base ≈ 0.58 + variation)
    roughnessMap: deckRoughTex,
    normalMap: deckNormalTex,
    // * Restrained: the deck is a machined plate, not a rock face. This is enough to catch
    // * the low sun on a bolt head and lose it in a seam, and no more.
    normalScale: detailed ? new THREE.Vector2(0.72, 0.72) : new THREE.Vector2(0.55, 0.55),
    metalness: 0.5,
  });
  // * NO per-material envMapIntensity scale here, and none on any opaque surface in this
  // * file. Nine of them used to exist (deckTop 0.45, deckSide 0.35, fascia 0.6, struct 0.4,
  // * pylon 0.35, podiumSide 0.55, podiumTop 0.5, capPlate 0.8, conduit 0.4) plus two more
  // * pinned at 1, and every one was inert: three ignores envMapIntensity on a material that
  // * inherits scene.environment without owning an envMap, so all of them actually rendered
  // * at scene.environmentIntensity = 0.6.
  // *
  // * THE AUDIT OFFERED "ADOPT clampFloorEnv OR DELETE" AS EQUAL OPTIONS. THEY ARE NOT.
  // * Adopting means giving each surface an owned envMap so its authored scale goes live —
  // * and the authored values are getMaterialEnvMapIntensity() (0.4 × 0.6 = 0.24) × scale,
  // * i.e. 0.084 to 0.192. That is 3.1× to 7.1× LESS reflective than what ships today, on an
  // * arena whose deck plate already measures a median of 2.6/255. This pass is additive-only
  // * and the standing rule is not to fix anything by darkening the arena, so adopting would
  // * break both. Deleted instead: every surface keeps the 0.6 it already renders at, and the
  // * file stops advertising a per-surface reflectivity structure it never had.
  // *
  // * THE WATER IS THE EXCEPTION AND STAYS. It owns its envMap (see :1370), so its 0.58 is a
  // * live, intentional clamp from Wave 2. Do not "finish the job" by deleting it too.
  // *
  // * If a surface ever genuinely needs its own reflectivity, the pattern is arena.js's
  // * clampFloorEnv at :1652 — assign the envMap AND set userData.envMapIntensityScale, since
  // * refreshSceneEnvironmentMaterials (scene.js:247) reapplies base × scale on every quality
  // * change and the clamp has to survive that.
  const deckSideMat = createPhysicalMaterial({
    color: 0x1a1d24,
    roughness: 0.5,
    metalness: 0.7,
  });
  const deckBottomMat = new THREE.MeshStandardMaterial({ color: 0x404b5e, roughness: 0.95, metalness: 0.2 });
  ownedMaterials.push(deckTopMat, deckSideMat, deckBottomMat);

  const deckGeo = new THREE.CylinderGeometry(
    circumR, circumR, DECK_THICKNESS, OCT_SIDES, 1, false, VERTEX_OFFSET,
  );
  ownedGeometries.push(deckGeo);
  const deckMesh = new THREE.Mesh(deckGeo, [deckSideMat, deckTopMat, deckBottomMat]);
  deckMesh.position.y = -DECK_THICKNESS / 2;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  // Shared engineered-panel texture (booth slabs, pillars, pylons, podium bottom trim).
  const panelTex = buildPanelTexture();
  ownedTextures.push(panelTex);

  // Fascia trim — a slightly proud dark-metal band at the deck's top edge, so the neon
  // rim strips read as mounted hardware instead of floating paint.
  const fasciaGeo = new THREE.CylinderGeometry(
    circumR + 0.09, circumR + 0.09, 0.34, OCT_SIDES, 1, true, VERTEX_OFFSET,
  );
  ownedGeometries.push(fasciaGeo);
  // * The fascia was bare 0x2e333d across 8 faces of 26.33 m — the longest continuous line in
  // * the arena and the one directly under the lit rim strips, with nothing on it. panelTex is
  // * already built two statements up; it only needed UVs that are not a lie.
  // *
  // * CylinderGeometry maps u across the WHOLE perimeter and v across the height, so a single
  // * tile was stretched over 210.6 m x 0.34 m — an aspect ratio of 620:1. Deriving both
  // * repeats from one meters-per-tile constant keeps the texels square instead.
  const FASCIA_TILE_M = 1.15; // meters of real steel per panelTex tile
  const fasciaHeightM = 0.34;
  const fasciaPerimeterM = OCT_SIDES * 2 * (circumR + 0.09) * Math.sin(HALF_ANGLE);
  const fasciaTex = panelTex.clone();
  fasciaTex.wrapS = THREE.RepeatWrapping;
  fasciaTex.wrapT = THREE.RepeatWrapping;
  fasciaTex.repeat.set(fasciaPerimeterM / FASCIA_TILE_M, fasciaHeightM / FASCIA_TILE_M);
  fasciaTex.needsUpdate = true;
  // * Built once from panelTex and cloned per use — the Sobel pass is the expensive part and
  // * clones share the image, so the podium crown gets machined relief for free.
  const panelNormalTex = buildNormalMapFromCanvas(panelTex.image, 1.5);
  panelNormalTex.wrapS = THREE.RepeatWrapping;
  panelNormalTex.wrapT = THREE.RepeatWrapping;
  const fasciaNormalTex = panelNormalTex.clone();
  fasciaNormalTex.wrapS = THREE.RepeatWrapping;
  fasciaNormalTex.wrapT = THREE.RepeatWrapping;
  fasciaNormalTex.repeat.copy(fasciaTex.repeat);
  fasciaNormalTex.needsUpdate = true;
  ownedTextures.push(fasciaTex, panelNormalTex, fasciaNormalTex);

  /**
   * * World-scaled panel steel for one surface: a map + matching normal, both repeating at
   * * PANEL_TILE_M metres per tile over the face dimensions given.
   * *
   * * A BoxGeometry gives every face UV 0..1, so ONE repeat cannot world-scale faces of
   * * different aspect. Each caller therefore passes its DOMINANT VISIBLE face and accepts
   * * the rest — named per call site below. Rewriting UVs per face is the Storerooms
   * * `uvMeters` approach (backroomsSupermarket.js:1476) and is more than these props need,
   * * since the pylons and pillars have square cross-sections where all four sides agree.
   *
   * @param {number} uMeters Face width in metres.
   * @param {number} vMeters Face height/depth in metres.
   * @returns {{ map: THREE.Texture, normalMap: THREE.Texture }}
   */
  const panelSurface = (uMeters, vMeters) => {
    const map = panelTex.clone();
    const normalMap = panelNormalTex.clone();
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(uMeters / PANEL_TILE_M, vMeters / PANEL_TILE_M);
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.copy(map.repeat);
    map.needsUpdate = true;
    normalMap.needsUpdate = true;
    ownedTextures.push(map, normalMap);
    return { map, normalMap };
  };
  const fasciaMat = createPhysicalMaterial({
    map: fasciaTex,
    normalMap: fasciaNormalTex,
    normalScale: new THREE.Vector2(0.8, 0.8),
    // * WHITE, not the old 0x2e333d. `map` MULTIPLIES `color`, and panelTex's original base was
    // * #272b33 — already dark steel of almost exactly the value this fascia had. Keeping
    // * both cost 70% of the band's luminance (measured 8.8 -> 2.6 on the sun-side rim),
    // * which is the "make the raking light read" -> "take light away" failure the handover
    // * forbids. The texture now carries the value and the color stops double-darkening it.
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.85,
    side: THREE.DoubleSide,
  });
  ownedMaterials.push(fasciaMat);
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.position.y = -0.13;
  group.add(fascia);

  // Under-skirt.
  const skirtGeo = new THREE.CylinderGeometry(
    circumR - 0.25, circumR - 1.4, 2.2, OCT_SIDES, 1, true, VERTEX_OFFSET,
  );
  ownedGeometries.push(skirtGeo);
  const skirt = new THREE.Mesh(skirtGeo, deckBottomMat);
  skirt.position.y = -DECK_THICKNESS - 1.1;
  group.add(skirt);

  // Exposed steel on the masts, dial and rim hardware.
  const structMat = createPhysicalMaterial({
    color: 0x8493a3,
    roughness: 0.55,
    metalness: 0.75,
  });
  ownedMaterials.push(structMat);

  // Corner pylons — one at each octagon vertex, dropping from the skirt to below the
  // waterline so the platform visibly stands on legs instead of floating.
  {
    const pylonH = 6.8;
    const pylonGeo = new THREE.BoxGeometry(1.5, pylonH, 1.5);
    ownedGeometries.push(pylonGeo);
    // * Square cross-section (1.5 x 1.5 x 6.8), so all FOUR side faces are 1.5 x 6.8 and one
    // * repeat world-scales every one of them exactly. This was the audit's 4.5:1 stretch.
    // * The 1.5 x 1.5 caps take the same V and are wrong, which costs nothing: the top is
    // * under the deck and the bottom is below the waterline.
    const pylonMat = createPhysicalMaterial({
      ...panelSurface(1.5, pylonH),
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0x9aa0ab,
      roughness: 0.68,
      metalness: 0.6,
    });
    ownedMaterials.push(pylonMat);
    const pylons = new THREE.InstancedMesh(pylonGeo, pylonMat, OCT_SIDES);
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = VERTEX_OFFSET + i * (Math.PI / 4);
      _dummy.position.set(
        Math.cos(a) * (circumR - 1.8),
        -DECK_THICKNESS - 0.4 - pylonH / 2,
        Math.sin(a) * (circumR - 1.8),
      );
      _dummy.rotation.set(0, -a, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      pylons.setMatrixAt(i, _dummy.matrix);
    }
    pylons.instanceMatrix.needsUpdate = true;
    group.add(pylons);
  }

  // Support pillars (center cluster, under the podium load path).
  const pillarGeo = new THREE.BoxGeometry(5.2, 7.5, 5.2);
  ownedGeometries.push(pillarGeo);
  // * Also square in cross-section (5.2 x 5.2 x 7.5), so all four sides world-scale together.
  const pillarMat = createPhysicalMaterial({
    ...panelSurface(5.2, 7.5),
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: 0x8f959f,
    roughness: 0.7,
    metalness: 0.5,
  });
  ownedMaterials.push(pillarMat);
  for (let i = 0; i < 4; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 2);
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(Math.cos(a) * 15, -DECK_THICKNESS - 3.7, Math.sin(a) * 15);
    group.add(pillar);
  }

  // Center podium — anti-slip tread ramp, brushed top, polished cap.
  // * The frustum is a 9.8 deg DRIVABLE RAMP and it used to wear a wall texture: full-height
  // * vent slats and a rail highlight, which is machinery cladding, not something you drive
  // * up. Re-authored as transverse tread with the vent band confined to the base, and given
  // * the normal + roughness it never had — on a surface carts are on constantly, and the one
  // * surface here measured to actually respond to relief.
  const rampTex = buildRampTexture();
  ownedTextures.push(rampTex.map, rampTex.normalMap, rampTex.roughnessMap);
  const podiumSideMat = createPhysicalMaterial({
    map: rampTex.map,
    normalMap: rampTex.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: rampTex.roughnessMap,
    color: 0xffffff,
    roughness: 1.0, // roughnessMap carries the value, same contract the deck top uses
    metalness: 0.8,
  });
  // * OQ3: this was a bare color + roughness + metalness call on a surface the art-direction
  // * allowlist names as hero ("Sundial Station — deck plate, center podium"), i.e. a Rule 1
  // * defect while the doc claimed every allowlisted surface passed. panelTex is the same
  // * engineered steel the booths and pylons use, world-scaled so the crown is not wearing a
  // * stretched tile. Colour goes WHITE because map multiplies color and panelTex's own base
  // * (#272b33) is already almost exactly the 0x2c313a this used — keeping both would have
  // * darkened the crown, the same trap the fascia hit in item 14.
  const podiumTopTex = panelTex.clone();
  podiumTopTex.wrapS = THREE.RepeatWrapping;
  podiumTopTex.wrapT = THREE.RepeatWrapping;
  podiumTopTex.repeat.set((PODIUM_TOP_R * 2) / PODIUM_PANEL_TILE_M, (PODIUM_TOP_R * 2) / PODIUM_PANEL_TILE_M);
  podiumTopTex.needsUpdate = true;
  const podiumTopNormalTex = panelNormalTex.clone();
  podiumTopNormalTex.wrapS = THREE.RepeatWrapping;
  podiumTopNormalTex.wrapT = THREE.RepeatWrapping;
  podiumTopNormalTex.repeat.copy(podiumTopTex.repeat);
  podiumTopNormalTex.needsUpdate = true;
  ownedTextures.push(podiumTopTex, podiumTopNormalTex);
  const podiumTopMat = createPhysicalMaterial({
    map: podiumTopTex,
    normalMap: podiumTopNormalTex,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: 0xffffff,
    roughness: 0.5,
    metalness: 0.7,
  });
  ownedMaterials.push(podiumSideMat, podiumTopMat);
  const podiumGeo = new THREE.CylinderGeometry(
    PODIUM_TOP_R, PODIUM_BASE_R, PODIUM_HEIGHT, OCT_SIDES, 1, false, VERTEX_OFFSET,
  );
  ownedGeometries.push(podiumGeo);
  const podium = new THREE.Mesh(podiumGeo, [podiumSideMat, podiumTopMat, deckBottomMat]);
  podium.position.y = PODIUM_HEIGHT / 2;
  podium.receiveShadow = true;
  group.add(podium);

  // Polished cap plate on the podium crown — a contrasting glossier disc.
  // * Octagon, inset inside the crown's own apothem — a CircleGeometry with OCT_SIDES
  // * segments IS a regular octagon, and VERTEX_OFFSET aligns its vertices with the crown's.
  const capPlateCircumR = (PODIUM_TOP_R * COS_HALF - CAP_PLATE_INSET_M) / COS_HALF;
  const capPlateGeo = new THREE.CircleGeometry(capPlateCircumR, OCT_SIDES, VERTEX_OFFSET);
  ownedGeometries.push(capPlateGeo);
  // One instrument face, referenced to the same azimuth as the gnomon.
  // Reuse its artwork for the machined relief so every graduation registers.
  const dialCanvas = document.createElement("canvas");
  dialCanvas.width = dialCanvas.height = lowQ ? 256 : 512;
  const dial = dialCanvas.getContext("2d");
  dial.scale(dialCanvas.width / 512, dialCanvas.height / 512);
  dial.translate(256, 256);
  dial.fillStyle = "#657385";
  dial.fillRect(-256, -256, 512, 512);
  dial.rotate(SUN_AZIMUTH);
  for (const radius of [62, 69, 140, 186, 212, 216]) {
    dial.strokeStyle = radius === 212 || radius === 69 ? "#d6ad71" : "#2c3544";
    dial.lineWidth = radius === 140 ? 1 : 3;
    dial.beginPath();
    dial.arc(0, 0, radius, 0, Math.PI * 2);
    dial.stroke();
  }
  for (let i = 0; i < 96; i++) {
    const major = i % 12 === 0;
    const length = major ? 42 : i % 4 === 0 ? 21 : 8;
    dial.fillStyle = major ? "#ffe2a0" : "#caa675";
    dial.fillRect(207 - length, major ? -3 : -1, length, major ? 6 : 2);
    if (major) {
      dial.fillStyle = "#303946";
      dial.fillRect(76, -1, 84, 2);
      dial.beginPath();
      dial.arc(152, 0, 5, 0, Math.PI * 2);
      dial.fill();
    }
    dial.rotate(Math.PI / 48);
  }
  const dialTex = new THREE.CanvasTexture(dialCanvas);
  dialTex.colorSpace = THREE.SRGBColorSpace;
  dialTex.anisotropy = 4;
  const capPlateNormalTex = buildNormalMapFromCanvas(dialCanvas, 1.1);
  ownedTextures.push(dialTex, capPlateNormalTex);
  const capPlateMat = createPhysicalMaterial({
    map: dialTex,
    normalMap: capPlateNormalTex,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.36,
    metalness: 0.56,
  });
  ownedMaterials.push(capPlateMat);
  const capPlate = new THREE.Mesh(capPlateGeo, capPlateMat);
  capPlate.rotation.x = -Math.PI / 2;
  capPlate.position.y = PODIUM_HEIGHT + 0.012;
  capPlate.receiveShadow = true;
  group.add(capPlate);

  // * Unified amber hazard scheme — moody golden-hour intensity (quieter than arcade neon).
  // * Yellow's high luma still blooms; keep intensity moderate so dusk remains the star.
  const neonYellowMat = new THREE.MeshStandardMaterial({
    color: 0xffb400,
    emissive: 0xffb400,
    emissiveIntensity: 0.92,
    roughness: 0.42,
    metalness: 0.12,
  });
  neonYellowMat.userData.baseEmissiveIntensity = 0.92;
  ownedMaterials.push(neonYellowMat);

  // * Quiet midfield scale cues, deliberately separate from the brighter shared kill-edge /
  // * podium material. One static merged mesh on BOTH tiers adds no animation, dynamic light,
  // * post pass or per-frame update; the dashed radial rhythm reads as deck, not another rim.
  const deckGuideMat = new THREE.MeshStandardMaterial({
    color: 0x8f4c12,
    emissive: 0xff9f2e,
    emissiveIntensity: 0.48,
    roughness: 0.58,
    metalness: 0.1,
  });
  ownedMaterials.push(deckGuideMat);
  const deckGuideGeo = buildSundialDeckGuideGeometry(apothem);
  ownedGeometries.push(deckGuideGeo);
  const deckGuides = new THREE.Mesh(deckGuideGeo, deckGuideMat);
  deckGuides.userData.readabilityGuide = true;
  group.add(deckGuides);

  // * The standing gnomon. It lives OUTSIDE holoGroup, on the level group, and all three
  // * consequences are deliberate — do not "fix" any of them:
  // *   1. IT DOES NOT BOB. holoGroup sines ±0.16 m every frame in update(); the blade never
  // *      moves. That IS the read: a solid gnomon with a projection floating around it.
  // *      Parenting it into the group to make the motion "consistent" destroys the effect.
  // *   2. IT BREATHES WITH THE STATION, not with the holo. neonYellowMat's emissiveIntensity
  // *      is driven by the dusk breath in update(), so the blade pulses with the crown, dial
  // *      and rim strips rather than reading as a third additive holo material.
  // *   3. LOW GETS IT FREE. The entire hologram is inside `if (!lowQ)`, but this is the
  // *      arena's identity piece and one emissive mesh — Low's reduced budget belongs to the
  // *      holo, not to hiding this.
  // * Shape is a 4-sided taper flattened across the sun line, NOT a flat plane: a plane
  // * vanishes edge-on, and this stands mid-deck where a driving camera circles it constantly.
  // * IT IS SOLID. A rotated cuboid collider is created in the physics section below — search
  // * GNOMON_COLLIDER_MATCH_Y. This comment said "carries no collider … so carts pass through
  // * it" for one commit, which was true only between item 22 and the collider that followed
  // * it; the podium hull itself is still untouched, which is the part that stayed true.
  // * Machined dark-steel gnomon core + glowing amber leading/trailing bevel edges +
  // * crown projector emitter collar around BEAM_BASE_R. Both tiers get the machined blade
  // * and emitter collar so the centerpiece reads as engineered hardware rather than a flat
  // * yellow wedge sitting on a bare disc. Collider stays untouched at exact GNOMON_COLLIDER_MATCH_Y.
  const gnomonSteelGeo = buildSundialGnomonSteelGeometry();
  const gnomonGlowGeo = buildSundialGnomonGlowGeometry();
  const emitterSteelGeo = buildSundialEmitterGeometry();
  const emitterGlowGeo = buildSundialEmitterGlowGeometry();
  ownedGeometries.push(gnomonSteelGeo, gnomonGlowGeo, emitterSteelGeo, emitterGlowGeo);

  const gnomonYaw = Math.PI / 2 - SUN_AZIMUTH;
  const gnomonSteel = new THREE.Mesh(gnomonSteelGeo, structMat);
  gnomonSteel.position.y = GNOMON_BASE_Y;
  gnomonSteel.rotation.y = gnomonYaw;
  group.add(gnomonSteel);

  const gnomonBlade = new THREE.Mesh(gnomonGlowGeo, neonYellowMat);
  gnomonBlade.position.y = GNOMON_BASE_Y;
  gnomonBlade.rotation.y = gnomonYaw;
  gnomonBlade.userData.holoPart = "gnomonBlade";
  group.add(gnomonBlade);

  const emitterSteel = new THREE.Mesh(emitterSteelGeo, structMat);
  emitterSteel.position.y = GNOMON_BASE_Y;
  group.add(emitterSteel);

  const emitterGlow = new THREE.Mesh(emitterGlowGeo, neonYellowMat);
  emitterGlow.position.y = GNOMON_BASE_Y;
  group.add(emitterGlow);

  // * Raised service conduits along flat mid-lanes — micro-structure so steel isn't a pancake.
  if (!lowQ) {
    const conduitLength = apothem - PODIUM_BASE_R - 5.5;
    const conduitGeo = new THREE.BoxGeometry(0.38, 0.1, conduitLength);
    ownedGeometries.push(conduitGeo);
    // * The worst stretch in the arena: 0.38 m wide over an 11.4 m run wearing two tiles, so
    // * the panel grid became long smears. (The audit called it 16.7 m / 44:1; the run is
    // * actually apothem - PODIUM_BASE_R - 5.5 = 11.4 m, so 30:1. Same defect, smaller number.)
    // * Scaled for the TOP face, which is the only one anybody sees — these sit 10 cm proud of
    // * the deck at y 0.05, so the 0.1 m sides are effectively invisible and take a wrong V.
    // * 0.38 m across PANEL_TILE_M means a quarter tile of width, which is correct, not coarse:
    // * a narrow conduit SHOULD show a slice of the same steel the deck wears.
    const conduitMat = createPhysicalMaterial({
      ...panelSurface(0.38, conduitLength),
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0x6a707c,
      roughness: 0.45,
      metalness: 0.75,
    });
    ownedMaterials.push(conduitMat);
    const conduits = new THREE.InstancedMesh(conduitGeo, conduitMat, OCT_SIDES);
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = i * (Math.PI / 4);
      const midR = (PODIUM_BASE_R + 3.2 + apothem - 5.5) * 0.5;
      _dummy.position.set(Math.cos(a) * midR, 0.05, Math.sin(a) * midR);
      _dummy.rotation.set(0, -a + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      conduits.setMatrixAt(i, _dummy.matrix);
    }
    conduits.instanceMatrix.needsUpdate = true;
    group.add(conduits);

    // Raised conduit junction housings + recessed amber status pips at each lane's outer
    // termination, plus heavy under-rim corner outrigger clamps at the 8 octagon vertices.
    const juncGeo = new THREE.BoxGeometry(0.76, 0.11, 0.88);
    const juncPipGeo = new THREE.BoxGeometry(0.46, 0.03, 0.09);
    const clampParts = [
      (() => {
        const g = new THREE.BoxGeometry(1.15, 0.46, 0.48);
        g.translate(0, -0.24, 0.12);
        return g;
      })(),
      makeStationStrut(-0.36, -0.82, -0.22, -0.36, -0.24, 0.24, 0.12, 0.14),
      makeStationStrut(0.36, -0.82, -0.22, 0.36, -0.24, 0.24, 0.12, 0.14),
    ];
    const clampGeo = mergeStationParts(clampParts);
    ownedGeometries.push(juncGeo, juncPipGeo, clampGeo);

    const junctions = new THREE.InstancedMesh(juncGeo, structMat, OCT_SIDES);
    const junctionPips = new THREE.InstancedMesh(juncPipGeo, neonYellowMat, OCT_SIDES);
    const rimClamps = new THREE.InstancedMesh(clampGeo, structMat, OCT_SIDES);
    const juncR = apothem - 5.35;
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = i * (Math.PI / 4);
      const jx = Math.cos(a) * juncR;
      const jz = Math.sin(a) * juncR;
      _dummy.position.set(jx, 0.055, jz);
      _dummy.rotation.set(0, -a + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      junctions.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(jx, 0.115, jz);
      _dummy.updateMatrix();
      junctionPips.setMatrixAt(i, _dummy.matrix);

      const va = VERTEX_OFFSET + i * (Math.PI / 4);
      _dummy.position.set(Math.cos(va) * (circumR + 0.08), 0, Math.sin(va) * (circumR + 0.08));
      _dummy.rotation.set(0, -va + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      rimClamps.setMatrixAt(i, _dummy.matrix);
    }
    junctions.instanceMatrix.needsUpdate = true;
    junctionPips.instanceMatrix.needsUpdate = true;
    rimClamps.instanceMatrix.needsUpdate = true;
    group.add(junctions);
    group.add(junctionPips);
    group.add(rimClamps);
  }

  // * Gnomon shadow — the arena's title concept: the blade's shadow lying across the dial.
  // * Length and azimuth are DERIVED (`computeSundialShadowExtent`), so the shadow cannot stop
  // * short of where the blade actually throws it: the geometric reach is 38.6 m against a
  // * 31.7 m apothem, so the deck edge clips it. Visual only; it does not track the ±0.9° sun
  // * drift, which moves the tip <0.4 m — inside the soft far end, never a visible pop.
  // * MEASURED 12-10, and it is the same ruling as item 34: this decal is photometrically
  // * inert. A/B at the wide camera against a 0.26-opacity ablation moved 0.70% of the frame
  // * and 0.76% of the deck band — indistinguishable from the ~1.2% construction-noise floor.
  // * A white, fully opaque probe proved the strip DOES render (podium base → rim, anti-sun),
  // * so the geometry is right and the value structure is the problem: the plate sits at
  // * median 2.6/255, and 0.26 of 0x06080e over it is ~1 luma. A shadow that READS on this
  // * deck has to be drawn in the one family that measures bright (amber emissive line-work),
  // * which is a new device and Wyatt's call — do not "fix" this by raising the opacity.
  {
    const extent = computeSundialShadowExtent(apothem);
    const shadowGeo = buildSundialShadowGeometry(extent);
    ownedGeometries.push(shadowGeo);
    const shadowTex = buildSundialShadowTexture();
    ownedTextures.push(shadowTex);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x06080e,
      map: shadowTex,
      transparent: true,
      opacity: 0.39,
      depthWrite: false,
      // * Bias and renderOrder now match the contact blobs (contactShadows.js:336-341). The
      // * old -1 factor with no units was half the tuned bias on a near-0.1/far-1000 buffer,
      // * and the deck's own quad dropped out in patches at 10-30 m without it.
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -32,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(shadowMat);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.name = "SundialGnomonShadow"; // probe handle for the A/B above
    shadow.position.y = 0.025;
    shadow.renderOrder = -2;
    group.add(shadow);
  }
  const edgeLen = 2 * circumR * Math.sin(HALF_ANGLE);
  const stripGeo = new THREE.BoxGeometry(edgeLen - 1.6, 0.14, 0.22);
  ownedGeometries.push(stripGeo);
  const neonStripMeshes = [];
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const mid = i * (Math.PI / 4);
    const strip = new THREE.Mesh(stripGeo, neonYellowMat);
    strip.position.set(Math.cos(mid) * (apothem - 0.45), 0.08, Math.sin(mid) * (apothem - 0.45));
    strip.rotation.y = -mid + Math.PI / 2;
    group.add(strip);
    neonStripMeshes.push(strip);
  }

  // * Under-deck rim glow — warm light spill under the edge (fall danger beauty + mood).
  {
    const underGlowGeo = new THREE.CylinderGeometry(
      circumR - 0.3, circumR - 1.1, 0.35, OCT_SIDES, 1, true, VERTEX_OFFSET,
    );
    ownedGeometries.push(underGlowGeo);
    const underGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff7a28,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    underGlowMat.userData.baseOpacity = 0.16;
    ownedMaterials.push(underGlowMat);
    const underGlow = new THREE.Mesh(underGlowGeo, underGlowMat);
    underGlow.position.y = -DECK_THICKNESS - 0.35;
    underGlow.userData.isUnderGlow = true;
    group.add(underGlow);
    neonStripMeshes.push(underGlow);
  }
  // * Crown ring: eight straight segments, not a 32-segment torus. The podium crown is an
  // * octagon (podiumCapTrimesh circumradius PODIUM_TOP_R), so a round ring on it
  // * overhung the crown's flats by PODIUM_TOP_R * 0.18 * (1 - cos 22.5°) everywhere except
  // * the vertices. This is the sanctioned direction for the fix — round things become
  // * octagonal, never the reverse — and it is emissive, so unlike the painted half of this
  // * item it will actually read.
  {
    const crownCircumR = PODIUM_TOP_R - 0.18;
    const crownApothem = crownCircumR * COS_HALF;
    const crownEdge = 2 * crownCircumR * Math.sin(HALF_ANGLE);
    const crownSegGeo = new THREE.BoxGeometry(crownEdge, 0.18, 0.18);
    ownedGeometries.push(crownSegGeo);
    const crown = new THREE.InstancedMesh(crownSegGeo, neonYellowMat, OCT_SIDES);
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const mid = i * (Math.PI / 4);
      _dummy.position.set(Math.cos(mid) * crownApothem, PODIUM_HEIGHT + 0.05, Math.sin(mid) * crownApothem);
      _dummy.rotation.set(0, -mid + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      crown.setMatrixAt(i, _dummy.matrix);
    }
    crown.instanceMatrix.needsUpdate = true;
    group.add(crown);
    neonStripMeshes.push(crown);
  }

  // Podium base guide lights — small emissive blocks at the frustum's base vertices,
  // matching the arena's warm scheme.
  {
    const guideGeo = new THREE.BoxGeometry(0.4, 0.16, 0.2);
    ownedGeometries.push(guideGeo);
    const guides = new THREE.InstancedMesh(guideGeo, neonYellowMat, OCT_SIDES);
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = VERTEX_OFFSET + i * (Math.PI / 4);
      _dummy.position.set(Math.cos(a) * (PODIUM_BASE_R - 0.25), 0.1, Math.sin(a) * (PODIUM_BASE_R - 0.25));
      _dummy.rotation.set(0, -a + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      guides.setMatrixAt(i, _dummy.matrix);
    }
    guides.instanceMatrix.needsUpdate = true;
    group.add(guides);
  }

  // * Dial face — the podium apron rebuilt as EMISSIVE geometry rather than paint.
  // *
  // * Measured on this deck: the neon rim strips read at median luminance 153, the painted
  // * hazard band at 16, and the painted apron ring at 3.3 against a bare-plate median of
  // * 2.6 — i.e. the apron was indistinguishable from unpainted steel. Paint does not read
  // * on Sundial; only emissive does. So the dial is built from the same neonYellowMat as
  // * the rim strips, which also means it inherits their dusk breath for free (the breath
  // * drives the shared material's emissiveIntensity, not per-mesh state).
  // *
  // * This is additive — it puts light on the plate rather than taking any away — and it is
  // * the sanctioned direction for a circle-on-octagon fix: the ring was ctx.arc, and it is
  // * now eight straight segments. That absorbs item 15's "octPath apron" sub-item.
  // *
  // * The arena is Sundial Station and the podium is its gnomon; the apron is where a dial
  // * face belongs. 24 graduations, every third major, plus one heavier datum bar at
  // * SUN_AZIMUTH for the gnomon shadow to read against.
  {
    const DIAL_CIRCUM_R = PODIUM_BASE_R + 1.1; // where the painted ring was
    const dialApothem = DIAL_CIRCUM_R * COS_HALF;
    const dialEdge = 2 * DIAL_CIRCUM_R * Math.sin(HALF_ANGLE);
    const DIAL_Y = 0.025;

    const dialSegGeo = new THREE.BoxGeometry(dialEdge - 0.5, 0.04, 0.13);
    ownedGeometries.push(dialSegGeo);
    const dialRing = new THREE.InstancedMesh(dialSegGeo, neonYellowMat, OCT_SIDES);
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const mid = i * (Math.PI / 4);
      _dummy.position.set(Math.cos(mid) * dialApothem, DIAL_Y, Math.sin(mid) * dialApothem);
      // * Same tangential convention as the rim strips at the deck edge.
      _dummy.rotation.set(0, -mid + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      dialRing.setMatrixAt(i, _dummy.matrix);
    }
    dialRing.instanceMatrix.needsUpdate = true;
    group.add(dialRing);

    // Graduations: unit-length bars along local +X, scaled per instance.
    const GRAD_COUNT = 24;
    const gradGeo = new THREE.BoxGeometry(1, 0.04, 0.1);
    ownedGeometries.push(gradGeo);
    const grads = new THREE.InstancedMesh(gradGeo, neonYellowMat, GRAD_COUNT + 1);
    /**
     * Boundary radius of the dial octagon in a given direction. The ring is an octagon, so
     * a graduation has to start at the edge *in its own direction* — anchoring them all at
     * a fixed radius would leave every mark that is not on a flat mid floating off the ring.
     */
    const octEdgeRadius = (a) => dialApothem / Math.cos(((a + HALF_ANGLE) % (Math.PI / 4)) - HALF_ANGLE);
    const placeGrad = (idx, a, len, widthScale) => {
      const r0 = octEdgeRadius(a);
      const rMid = r0 + len / 2;
      _dummy.position.set(Math.cos(a) * rMid, DIAL_Y, Math.sin(a) * rMid);
      // * rotation.y = -a maps the bar's local +X onto (cos a, 0, sin a) — radially outward.
      _dummy.rotation.set(0, -a, 0);
      _dummy.scale.set(len, 1, widthScale);
      _dummy.updateMatrix();
      grads.setMatrixAt(idx, _dummy.matrix);
    };
    for (let i = 0; i < GRAD_COUNT; i += 1) {
      const a = (i / GRAD_COUNT) * Math.PI * 2;
      const major = i % 3 === 0;
      placeGrad(i, a, major ? 1.1 : 0.55, major ? 1.35 : 1);
    }
    // Datum bar — longer and heavier, pointing at the sun.
    placeGrad(GRAD_COUNT, SUN_AZIMUTH, 1.85, 2.1);
    grads.instanceMatrix.needsUpdate = true;
    group.add(grads);
  }

  // Podium hologram — layered station core: dial plate, dual glyph bands, counter-spin
  // rings, crystal core (skipped in Low Quality).
  /** @type {THREE.Group | null} */
  let holoGroup = null;
  /** @type {THREE.Mesh | null} */
  let holoRing = null;
  /** @type {THREE.Mesh | null} */
  let holoRingOuter = null;
  /** @type {THREE.Mesh | null} */
  let holoRingTilt = null;
  /** @type {THREE.Mesh | null} */
  let holoBand = null;
  /** @type {THREE.Mesh | null} */
  let holoBandInner = null;
  /** @type {THREE.Mesh | null} */
  let holoDial = null;
  /** @type {THREE.Mesh | null} */
  let holoCore = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoBandMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoBandInnerMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoCoreMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoDialMat = null;
  // * The rest of the image: rings, octagon wire, spokes, ticks, spark and the dial's noon
  // * line. Held here so the dropout in update() can take the WHOLE projection down, not just
  // * the core and bands — see the holoDrop block for why a partial blackout reads as a bug.
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoRingMatA = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoRingMatB = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoRingMatC = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoSpokeMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoTickMat = null;
  /** @type {THREE.LineBasicMaterial | null} */
  let holoOctMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoSparkMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoNoonLineMat = null;
  // * Projector + instability are High-only and stay null on Low (see the Low path below),
  // * so every read of these in update() must be null-guarded — same as the refs above.
  /** @type {THREE.Mesh | null} */
  let holoScan = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoScanMat = null;
  /** @type {THREE.MeshBasicMaterial | null} */
  let holoBeamMat = null;
  // * BOTH TIERS build a hologram now (item 25). Low gets a REDUCED one — core, one glyph
  // * band, one ring, at lower segment counts — because a bare podium under a standing gnomon
  // * reads as a broken arena rather than a cheap one, and the blade already landed on Low for
  // * free in item 22. Everything with real cost stays behind `if (!lowQ)` below: the dial and
  // * its 48-segment circle plus its own canvas texture, the noon line, the second glyph band
  // * and its cloned 512x128 texture, two of the three rings, the octagon wire, eight spokes,
  // * sixteen ticks, the scan plane and the projector beam. Instability is High-only too — see
  // * the guard in update().
  {
    holoGroup = new THREE.Group();
    holoGroup.position.y = PODIUM_HEIGHT + HOLO_HOVER_Y;

    // * `toneMapped: false` below (and on the other additive layers in this file) is
    // * DELIBERATE AND MEASURED — do not "fix" it, and do not add bypass compensation.
    // *
    // * The audit claimed these flags are inert on Medium/High and INVERTED on Low, where
    // * composerBypass (qualityTiers.js:55) tone-maps natively, and that the layers therefore
    // * "render ungraded and blow out". Half of that is right. Measured 08-02 by flipping every
    // * toneMapped:false material in the live scene to true at runtime and capturing a pinned
    // * phase against Sundial's ~1.2% construction-noise floor:
    // *
    // *   High   1.12% of pixels differ  -> below the floor. A true no-op, as predicted.
    // *   Low    1.46% of pixels differ  -> 0.26 points above noise. Not a blow-out.
    // *
    // * There is no blow-out to fix, which makes sense: these are dim additive layers, and
    // * ACES at exposure 0.528 barely changes what they contribute. Compensating would mean
    // * touching all 34 such materials in the Low frame (67 on High) — most of them owned by
    // * other files — to recover a quarter of a percent above noise, while changing a shipped
    // * look. Closed as measured-not-a-defect rather than carrying machinery for a non-issue.
    const holoAdd = (color, opacity) => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      // * The authored value, stashed once so per-frame modulation (dropout, KO) can always
      // * start from the same number instead of from whatever the previous frame wrote.
      mat.userData.baseOpacity = opacity;
      ownedMaterials.push(mat);
      return mat;
    };

    // --- Crystal core --- (both tiers; compact warm facet, not a white billboard)
    const coreGeo = new THREE.OctahedronGeometry(0.36, 0);
    ownedGeometries.push(coreGeo);
    holoCoreMat = holoAdd(0xffe0a0, 0.46);
    holoCore = new THREE.Mesh(coreGeo, holoCoreMat);
    holoCore.position.y = 0.15;
    holoGroup.add(holoCore);

    // --- Primary glyph band --- (both tiers, halved segments on Low)
    const glyphTex = buildHologlyphTexture();
    ownedTextures.push(glyphTex);
    holoBandMat = new THREE.MeshBasicMaterial({
      map: glyphTex,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    ownedMaterials.push(holoBandMat);
    const holoBandGeo = new THREE.CylinderGeometry(2.25, 2.25, 1.05, lowQ ? 20 : 40, 1, true);
    ownedGeometries.push(holoBandGeo);
    holoBand = new THREE.Mesh(holoBandGeo, holoBandMat);
    holoBand.position.y = 0.55;
    holoBand.userData.holoPart = "holoBand";
    holoGroup.add(holoBand);

    // --- Primary ring --- (both tiers, reduced segments on Low)
    holoRingMatA = holoAdd(0xffc25e, 0.46);
    const holoRingGeo = new THREE.TorusGeometry(
      2.7, 0.055, lowQ ? 6 : 8, lowQ ? 24 : 48,
    );
    ownedGeometries.push(holoRingGeo);
    holoRing = new THREE.Mesh(holoRingGeo, holoRingMatA);
    holoRing.rotation.x = Math.PI / 2;
    holoRing.position.y = 0.55;
    holoRing.userData.holoPart = "holoRing";
    holoGroup.add(holoRing);
  }

  if (!lowQ && holoGroup && holoBandMat) {
    const holoAdd = (color, opacity) => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      // * The authored value, stashed once so per-frame modulation (dropout, KO) can always
      // * start from the same number instead of from whatever the previous frame wrote.
      mat.userData.baseOpacity = opacity;
      ownedMaterials.push(mat);
      return mat;
    };

    // Inner spark — a small warm glint, not a second white core stacked over the first.
    const sparkGeo = new THREE.SphereGeometry(0.1, 10, 8);
    ownedGeometries.push(sparkGeo);
    holoSparkMat = holoAdd(0xffd9a0, 0.42);
    const spark = new THREE.Mesh(sparkGeo, holoSparkMat);
    spark.position.y = 0.15;
    holoGroup.add(spark);

    // --- Sundial dial plate (horizontal) ---
    const dialTex = buildHoloDialTexture();
    ownedTextures.push(dialTex);
    holoDialMat = new THREE.MeshBasicMaterial({
      map: dialTex,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    ownedMaterials.push(holoDialMat);
    const dialGeo = new THREE.CircleGeometry(2.9, 48);
    ownedGeometries.push(dialGeo);
    holoDial = new THREE.Mesh(dialGeo, holoDialMat);
    holoDial.rotation.x = -Math.PI / 2;
    holoDial.position.y = -0.15;
    holoGroup.add(holoDial);

    // * NOON LINE — the dial's datum, not a gnomon. This used to be called the gnomon fin,
    // * back when it was the only sundial cue on the podium. It is a flat strip lying ON the
    // * dial plate, aimed along SUN_AZIMUTH: a marking a real gnomon's shadow reads against.
    // * The gnomon itself is the standing blade on the level group (see GNOMON_TIP_Y). Two
    // * gnomons with no stated relationship is the failure this comment exists to prevent —
    // * one casts, one is cast upon. Keep it flat and keep it radial.
    const noonLineGeo = new THREE.PlaneGeometry(0.12, 2.4);
    ownedGeometries.push(noonLineGeo);
    holoNoonLineMat = holoAdd(0xffd090, 0.7);
    const noonLine = new THREE.Mesh(noonLineGeo, holoNoonLineMat);
    noonLine.rotation.x = -Math.PI / 2;
    noonLine.position.set(
      Math.cos(SUN_AZIMUTH) * 1.1,
      -0.12,
      Math.sin(SUN_AZIMUTH) * 1.1,
    );
    noonLine.rotation.z = -SUN_AZIMUTH + Math.PI / 2;
    noonLine.userData.holoPart = "noonLine";
    holoGroup.add(noonLine);

    // --- Second glyph band (High only) ---
    // * ITS OWN REGISTER, never a clone of the outer band (audit item 24). The two bands sit
    // * 0.7 m apart and counter-rotate; when the inner one was `holoBandMat.map.clone()` it
    // * scrolled the same station name, histogram and packet grid past the camera at a 3.5×
    // * stretch, which turned the choreography into duplicated wallpaper. The outer band says
    // * who the station is; this one reads out what it measures.
    const glyphTexInner = buildHoloTelemetryTexture();
    ownedTextures.push(glyphTexInner);
    holoBandInnerMat = new THREE.MeshBasicMaterial({
      map: glyphTexInner,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    ownedMaterials.push(holoBandInnerMat);
    const holoBandInnerGeo = new THREE.CylinderGeometry(1.55, 1.55, 0.7, 32, 1, true);
    ownedGeometries.push(holoBandInnerGeo);
    holoBandInner = new THREE.Mesh(holoBandInnerGeo, holoBandInnerMat);
    holoBandInner.position.y = -0.55;
    holoGroup.add(holoBandInner);

    // --- Counter-rotating rings 2 and 3 (High only; ring 1 is built on both tiers above) ---
    holoRingMatB = holoAdd(0xff9a40, 0.46);
    holoRingMatC = holoAdd(0xffe0a0, 0.34);

    const outerRingGeo = new THREE.TorusGeometry(3.25, 0.04, 8, 48);
    ownedGeometries.push(outerRingGeo);
    holoRingOuter = new THREE.Mesh(outerRingGeo, holoRingMatB);
    holoRingOuter.rotation.x = Math.PI / 2;
    holoRingOuter.position.y = -0.45;
    holoGroup.add(holoRingOuter);

    // Tilted orbital ring for 3D silhouette (not just stacked flat discs).
    const tiltRingGeo = new THREE.TorusGeometry(2.95, 0.035, 8, 40);
    ownedGeometries.push(tiltRingGeo);
    holoRingTilt = new THREE.Mesh(tiltRingGeo, holoRingMatC);
    holoRingTilt.rotation.x = Math.PI / 2.6;
    holoRingTilt.rotation.z = 0.35;
    holoRingTilt.position.y = 0.1;
    holoGroup.add(holoRingTilt);

    // Octagon wire rim (station plate language).
    const octPts = [];
    for (let i = 0; i <= OCT_SIDES; i += 1) {
      const a = VERTEX_OFFSET + (i % OCT_SIDES) * (Math.PI / 4);
      octPts.push(new THREE.Vector3(Math.cos(a) * 3.05, 0, Math.sin(a) * 3.05));
    }
    const octGeo = new THREE.BufferGeometry().setFromPoints(octPts);
    ownedGeometries.push(octGeo);
    holoOctMat = new THREE.LineBasicMaterial({
      color: 0xffd080,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    holoOctMat.userData.baseOpacity = 0.5;
    ownedMaterials.push(holoOctMat);
    const octLine = new THREE.Line(octGeo, holoOctMat);
    octLine.position.y = 0.55;
    holoGroup.add(octLine);

    // Floating radial spokes (8 tapered astrolabe vanes merged into 1 draw call).
    const spokeGeo = buildSundialHoloSpokesGeometry();
    ownedGeometries.push(spokeGeo);
    holoSpokeMat = holoAdd(0xffc070, 0.44);
    holoGroup.add(new THREE.Mesh(spokeGeo, holoSpokeMat));

    // Slender needle-tapered vertical degree ticks + cardinal brackets (1 draw call).
    const tickGeo = buildSundialHoloTicksGeometry();
    ownedGeometries.push(tickGeo);
    holoTickMat = holoAdd(0xffb454, 0.46);
    holoGroup.add(new THREE.Mesh(tickGeo, holoTickMat));

    // * SCAN PLANE — the projection's refresh sweeping through itself. Parented INTO
    // * holoGroup, unlike the beam, because it belongs to the image rather than to the
    // * projector: it should ride the bob, not stay welded to the deck.
    const scanGeo = new THREE.CircleGeometry(2.5, 32);
    ownedGeometries.push(scanGeo);
    holoScanMat = holoAdd(0xfff0c8, HOLO_SCAN_OPACITY);
    holoScanMat.userData.baseOpacity = HOLO_SCAN_OPACITY;
    holoScan = new THREE.Mesh(scanGeo, holoScanMat);
    holoScan.rotation.x = -Math.PI / 2;
    holoScan.userData.holoPart = "holoScan";
    holoGroup.add(holoScan);

    // * PROJECTOR BEAM — the hologram used to float with nothing connecting it to the
    // * podium, which is most of why it read as hovering rather than projected. This is the
    // * cone doing the projecting. It sits on the LEVEL GROUP, not holoGroup: its aperture
    // * has to stay welded to the crown while the projection bobs inside it, and parenting
    // * it into the group would lift the aperture off the podium every frame.
    // * Alpha-graded along its length for the reason buildSoftStripTexture documents — a
    // * flat-opacity additive surface renders its geometry edge as a visible line under
    // * ACES (the run-2 "cross"). Hot at the aperture, melted out by the time it widens.
    const beamTex = buildSoftStripTexture([
      [0.0, "rgba(255,255,255,1)"],
      [0.45, "rgba(255,255,255,0.62)"],
      [1.0, "rgba(255,255,255,0)"],
    ]);
    ownedTextures.push(beamTex);
    holoBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffb968,
      map: beamTex,
      transparent: true,
      opacity: BEAM_OPACITY,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    holoBeamMat.userData.baseOpacity = BEAM_OPACITY;
    ownedMaterials.push(holoBeamMat);
    const beamH = BEAM_TOP_Y - GNOMON_BASE_Y;
    const beamGeo = new THREE.CylinderGeometry(BEAM_TOP_R, BEAM_BASE_R, beamH, 32, 1, true);
    ownedGeometries.push(beamGeo);
    const holoBeam = new THREE.Mesh(beamGeo, holoBeamMat);
    holoBeam.position.y = GNOMON_BASE_Y + beamH / 2;
    holoBeam.userData.holoPart = "holoBeam";
    group.add(holoBeam);
  }

  // * Attached on BOTH tiers — Low's reduced set still needs to reach the scene.
  if (holoGroup) group.add(holoGroup);

  // Beacon masts — offshore lattice navigation towers mounted on the fascia at the four
  // flat midpoints between booth lanes; shared blinking emissive material with booth comms.
  const blinkMat = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xffb347,
    emissiveIntensity: 1.6,
    roughness: 0.4,
    metalness: 0.1,
  });
  ownedMaterials.push(blinkMat);
  {
    const mastGeo = buildSundialMastGeometry();
    const beaconGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const mastCollarGeo = new THREE.CylinderGeometry(0.17, 0.18, 0.14, 8);
    ownedGeometries.push(mastGeo, beaconGeo, mastCollarGeo);
    const mastAngles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
    const masts = new THREE.InstancedMesh(mastGeo, structMat, mastAngles.length);
    const beacons = new THREE.InstancedMesh(beaconGeo, blinkMat, mastAngles.length);
    // Boost only the four tiny mast lights. Keep deck markings at their authored level.
    const collarMat = getWebGpuTsl() ? neonYellowMat.clone() : neonYellowMat;
    if (collarMat !== neonYellowMat) {
      collarMat.emissive.setHex(0xffdc36).multiplyScalar(2.8);
      ownedMaterials.push(collarMat);
    }
    const mastCollars = new THREE.InstancedMesh(mastCollarGeo, collarMat, mastAngles.length);
    for (let i = 0; i < mastAngles.length; i += 1) {
      const a = mastAngles[i];
      const mx = Math.cos(a) * (apothem + 0.3);
      const mz = Math.sin(a) * (apothem + 0.3);
      // Local -Z faces inward toward the deck; cross-arms spread tangentially along the rim.
      const mastYaw = -a + Math.PI / 2;
      _dummy.position.set(mx, 0, mz);
      _dummy.rotation.set(0, mastYaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      masts.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(mx, 5.08, mz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      beacons.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(mx, 3.88, mz);
      _dummy.rotation.set(0, mastYaw, 0);
      _dummy.updateMatrix();
      mastCollars.setMatrixAt(i, _dummy.matrix);
    }
    masts.instanceMatrix.needsUpdate = true;
    beacons.instanceMatrix.needsUpdate = true;
    mastCollars.instanceMatrix.needsUpdate = true;
    group.add(masts);
    group.add(beacons);
    group.add(mastCollars);
    neonStripMeshes.push(mastCollars);
  }

  // Corner bollards — 3 instanced draws (down from 24 individual meshes): 256px worn
  // hazard-stripe drums, machined dark-steel base/bumper/crown hardware, and recessed
  // 360° glowing amber LED collars. Colliders below stay untouched at exact 0.55 m / 1.6 m.
  const stripeTex = buildHazardStripeTexture();
  ownedTextures.push(stripeTex);
  const bollardMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.56, metalness: 0.34 });
  ownedMaterials.push(bollardMat);
  const BOLLARD_SEGMENTS = 18;
  const bollardDrumGeo = new THREE.CylinderGeometry(
    BOLLARD_RADIUS * 0.985, BOLLARD_RADIUS, BOLLARD_HEIGHT - 0.22, BOLLARD_SEGMENTS,
  );
  bollardDrumGeo.translate(0, 0.11 + (BOLLARD_HEIGHT - 0.22) * 0.5, 0);
  const bollardHardwareGeo = buildSundialBollardHardwareGeometry();
  const bollardLedGeo = buildSundialBollardLedGeometry();
  ownedGeometries.push(bollardDrumGeo, bollardHardwareGeo, bollardLedGeo);

  const bollardDrums = new THREE.InstancedMesh(bollardDrumGeo, bollardMat, OCT_SIDES);
  const bollardHardware = new THREE.InstancedMesh(bollardHardwareGeo, structMat, OCT_SIDES);
  const bollardLeds = new THREE.InstancedMesh(bollardLedGeo, neonYellowMat, OCT_SIDES);

  const bollardRing = circumR * BOLLARD_RING_SCALE;
  const bollardPositions = [];
  // * Seeded, so the eight posts are the same eight posts on every load. mulberry32-style
  // * generator shared with the alien city's window layout — generic despite the name.
  const bollardRng = makeCityRng(0x50d1a1);
  for (let i = 0; i < OCT_SIDES; i += 1) {
    const a = VERTEX_OFFSET + i * (Math.PI / 4);
    const x = Math.cos(a) * bollardRing;
    const z = Math.sin(a) * bollardRing;
    bollardPositions.push({ x, z });

    // * Per-instance jitter so eight posts do not read as one post stamped eight times.
    // * Yaw is free — the collider is a cylinder, so spinning the stripe wrap costs nothing.
    // * Scale stays tiny so visual posts match the unjittered 0.55 m / 1.6 m colliders.
    const yawJitter = bollardRng() * Math.PI * 2;
    const radialScale = 0.97 + bollardRng() * 0.06; // +/-3% => +/-1.65 cm
    const heightScale = 0.95 + bollardRng() * 0.10; // +/-5% => +/-8 cm at the cap

    _dummy.position.set(x, 0, z);
    _dummy.rotation.set(0, yawJitter, 0);
    _dummy.scale.set(radialScale, heightScale, radialScale);
    _dummy.updateMatrix();
    bollardDrums.setMatrixAt(i, _dummy.matrix);
    bollardHardware.setMatrixAt(i, _dummy.matrix);
    bollardLeds.setMatrixAt(i, _dummy.matrix);
  }
  bollardDrums.instanceMatrix.needsUpdate = true;
  bollardHardware.instanceMatrix.needsUpdate = true;
  bollardLeds.instanceMatrix.needsUpdate = true;
  group.add(bollardDrums);
  group.add(bollardHardware);
  group.add(bollardLeds);
  neonStripMeshes.push(bollardLeds);

  // * Prop grounding — static contact blobs so the bollards and the podium sit ON the plate
  // * instead of hovering on it. Two placements per bollard: a tight round foot patch, plus
  // * a longer fainter streak offset along -sunDir. The podium gets a tangential band on
  // * each of its eight base edges, opacity biased toward the anti-sun side; its long cast
  // * shadow is already a separate quad above, so this ring is contact darkening only.
  // *
  // * LEVEL PROPS ONLY. Carts keep the same flat centered circle on every arena — no
  // * ellipse, no height shrink, no per-arena light bias (Run-6 ruling, contactShadows.js
  // * cart config). Directional static shadows are a scenery affordance, not a cart one.
  // *
  // * The masts and the booth legs are NOT in here and cannot be: the masts stand at
  // * apothem + 0.28 = 31.98 m with their base at y = -0.25, i.e. mounted on the fascia
  // * below the deck plane, and the booths sit at 36.45 m over open water on 7 m legs.
  // * Neither foot is on the play surface, so neither can take a deck contact shadow.
  // *
  // * Streak length is stylised, not solved: at the sun key's 9.93 deg elevation a 1.6 m
  // * bollard throws 9.1 m, and at the sun disc's 1.87 deg it throws 49 m. Both would run
  // * off the deck. This grounds the prop; it does not simulate the cast. See OQ8.
  {
    const shadowAz = SUN_AZIMUTH + Math.PI;
    const sdx = Math.cos(shadowAz);
    const sdz = Math.sin(shadowAz);
    // * yaw is applied as rotation.z inside the cluster, and rotation.z = -shadowAz maps
    // * the quad's local +X exactly onto (cos shadowAz, 0, sin shadowAz) with the normal
    // * still (0,1,0) — verified numerically, not derived. Sign errors in this exact shape
    // * shipped backwards twice earlier in this pass.
    const streakYaw = -shadowAz;
    /** @type {Array<{x: number, z: number, radiusX?: number, radiusZ?: number, yaw?: number, opacity?: number}>} */
    const placements = [];
    for (const p of bollardPositions) {
      placements.push({
        x: p.x, z: p.z,
        radiusX: BOLLARD_RADIUS * 1.55, radiusZ: BOLLARD_RADIUS * 1.55,
        opacity: 0.5,
      });
      // * Offset 0.9 m, not the 1.45 m that reads better in isolation: at 1.45 the streak
      // * centers for the bollards at 292.5 deg and 337.5 deg score 32.19 against the
      // * 31.9 m play-surface ceiling and get dropped, and the 22.5 deg one clears by 3 cm.
      // * 0.9 m puts all eight on the deck with at least 25 cm of margin.
      placements.push({
        x: p.x + sdx * 0.9, z: p.z + sdz * 0.9,
        radiusX: 1.9, radiusZ: 0.68,
        yaw: streakYaw,
        opacity: 0.19,
      });
    }
    const podiumApothem = PODIUM_BASE_R * COS_HALF;
    for (let i = 0; i < OCT_SIDES; i += 1) {
      const a = i * (Math.PI / 4);
      placements.push({
        x: Math.cos(a) * (podiumApothem + 0.62),
        z: Math.sin(a) * (podiumApothem + 0.62),
        // * Half-edge of the base octagon plus overlap, so the eight bands meet at corners.
        radiusX: PODIUM_BASE_R * Math.sin(HALF_ANGLE) + 0.35,
        radiusZ: 1.05,
        yaw: -(a + Math.PI / 2),
        opacity: 0.2 + 0.24 * Math.max(0, Math.cos(a - shadowAz)),
      });
    }
    // * Pass the octagon explicitly. main.js does not call setContactShadowHazards until
    // * after this builder returns, so a cluster built here would otherwise be tested
    // * against the circular fallback (r > config.record.radius) and drop every placement
    // * outboard of the apothem — measured: 8 of 24 survived, exactly the podium ring,
    // * with all sixteen bollard placements silently gone.
    const propShadows = createStaticContactShadowCluster(placements, {
      hazards: { isOctagon: true, arenaHalf: config.record.radius },
    });
    group.add(propShadows.group);
    ownedGeometries.push(...propShadows.ownedGeometries);
    ownedMaterials.push(...propShadows.ownedMaterials);
  }

  scene.add(group);

  // --- Physics ---
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0));
  const floorColliderHandles = [];
  // * ZAN-BOLLARD-CLASS-1: vertical-post obstacles (corner bollards, gnomon blade)
  // * get their own handle list so the level can classify them "edge" like booth legs.
  const clangHandles = [];

  // * CART-POP-1: one octagon trimesh per flat with FIX_INTERNAL_EDGES. The previous
  // * four overlapping cuboids per flat were coplanar double solids; a supported cart
  // * at ~24 m/s took a tilted manifold (nY 0.919) and rose +4 vy.
  // * RestitutionCombineRule.Min keeps the deck's tuned 0.05 restitution over the
  // * cart's 0.3 (default Average yielded an unintended ~0.175 bounce).
  const spec = getZanzibarFloorColliderSpec(circumR);
  const floorFlags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED;
  const addTrimeshCollider = (mesh) => {
    const collider = world.createCollider(
      RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, floorFlags)
        .setFriction(DECK_FRICTION)
        .setRestitution(config.record.restitution)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
      body,
    );
    floorColliderHandles.push(collider.handle);
  };
  addTrimeshCollider(spec.deckTrimesh);
  addTrimeshCollider(spec.podiumCapTrimesh);

  // * Drivable ramp ring — the one remaining hull, tucked below the cap plane at its
  // * crest and below the deck plane at its base so it is never coplanar with a flat.
  const podiumCollider = world.createCollider(
    RAPIER.ColliderDesc.convexHull(spec.podiumHull)
      .setFriction(DECK_FRICTION)
      .setRestitution(config.record.restitution)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body,
  );
  floorColliderHandles.push(podiumCollider.handle);

  // * SUNDIAL-OBSTACLE-SLIDE-1 — FrictionCombineRule.Min on Sundial's VERTICAL obstacles.
  // * Rapier combines both colliders' friction with Average by default and the cart carries
  // * 1.1 (CONFIG.cart.friction), so this 0.3 has been behaving like 0.7 since it was written.
  // * Min makes the written number the felt number; the 0.3 itself is unchanged and untuned.
  // * Restitution stays ruleless on purpose — that is a separate axis and this card is slide.
  // * The FLOORS in this file deliberately keep Average (deck trimesh, ramp hull, booth slabs) —
  // * see tests/zanzibarObstacleFriction.test.js, which fails if a sweep ever "unifies" them.
  for (const p of bollardPositions) {
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cylinder(BOLLARD_HEIGHT / 2, BOLLARD_RADIUS)
        .setTranslation(p.x, BOLLARD_HEIGHT / 2, p.z)
        .setFriction(0.3)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.55),
      body,
    );
    clangHandles.push(collider.handle);
  }

  // * Gnomon blade collider (Wyatt's call, 08-02 — it shipped without one and carts drove
  // * straight through the arena's identity piece).
  // * UNCONDITIONAL, never behind `lowQ`. The blade is on both tiers, and more importantly
  // * physics must be identical across quality tiers or the host and a predicting client
  // * step different worlds.
  // * ONE ROTATED CUBOID — the ramp is the documented hull exception. A convex hull of the
  // * true taper would put an 8.5 mm
  // * feature at the tip, which is numerical trouble in exchange for fidelity on a part of the
  // * blade nothing ever touches.
  // * The section is matched to the blade at GNOMON_COLLIDER_MATCH_Y above its base, where a
  // * cart on the crown actually meets it. Resulting box: 0.075 m across × 0.751 m along ×
  // * 6.238 m tall, centred at y 3.631. A box cannot taper, so it deviates from the visual by
  // * (computed, not estimated):
  // *     h = 0.0 m   4.9 cm NARROWER per side   ← cart clips the flare, the forgiving way round
  // *     h = 0.8 m   exact
  // *     h = 1.5 m   4.3 cm wider
  // *     h = 2.5 m  10.4 cm wider
  // *     h = 6.2 m  33.3 cm wider   ← the tip, which nothing reaches
  // * The error grows with height precisely where it stops mattering. If a launched cart is
  // * ever seen stopping short in mid-air near the top of the blade, THIS is why, and the fix
  // * is a second stacked cuboid, not a hull.
  // * Thinness is safe here: cart bodies enable CCD (entities.js:95), so an 8.5 cm wall does
  // * not get tunnelled at ramming speed. Bollard friction/restitution — it is a post you hit.
  // * SUNDIAL-OBSTACLE-SLIDE-1 applies here too, and this is the site that motivated the card:
  // * a bollard is a brief point impact, but the blade is a 6 m flat vertical face you can
  // * genuinely grind along, and at an effective 0.7 it gripped. See the bollard block above.
  {
    const bladeH = GNOMON_TIP_Y - GNOMON_BASE_Y;
    const rAtMatch =
      GNOMON_BASE_R + (GNOMON_TIP_R - GNOMON_BASE_R) * (GNOMON_COLLIDER_MATCH_Y / bladeH);
    // R·cos45° is half the square section's side (the circumradius trap from item 22).
    const halfAlong = rAtMatch * Math.SQRT1_2;
    const halfAcross = halfAlong * GNOMON_FLATTEN;
    const bladeYaw = Math.PI / 2 - SUN_AZIMUTH;
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfAcross, bladeH / 2, halfAlong)
        .setTranslation(0, GNOMON_BASE_Y + bladeH / 2, 0)
        .setRotation({ x: 0, y: Math.sin(bladeYaw / 2), z: 0, w: Math.cos(bladeYaw / 2) })
        .setFriction(0.3)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.55),
      body,
    );
    clangHandles.push(collider.handle);
  }

  // Per-frame deck animation: hologram choreography + bob, beacon blink, dusk breath.
  function update(timeMs) {
    if (holoGroup) {
      const t = timeMs * 0.001;
      // * KO reactivity, sampled every frame. This block has no throttle and none should be
      // * invented for it — SUN_STEP_MS throttles the seascape, not this. Two channels are
      // * taken and a third is refused:
      // *   intensityMul → brightness. It is ALREADY 1 + koStrength·koT·1.35, so it is
      // *     MULTIPLIED into the existing sine breathe. Adding a separate f(koT) brightness
      // *     term on top would apply the same flash twice.
      // *   koT → instability amplitude ONLY (slip, scan strength). Never brightness.
      // *   accentColor → NOT READ. See the note on the import.
      const reactive = sampleArenaReactive(timeMs);
      const koMul = reactive.intensityMul;
      const koT = reactive.koT;
      // * Dropout depth, 0 → 1. High only, matching the build: Low's reduced hologram has no
      // * projector and no instability, so it does not get a malfunction either.
      let holoGlitch = 0;
      holoGroup.position.y = PODIUM_HEIGHT + HOLO_HOVER_Y + Math.sin(t * 1.15) * 0.16;
      // * Instability. A projection that never slips reads as a solid object hung in the
      // * air. Products of two mismatched sines give an unpredictable few-millimetre slip
      // * with no period a player can lock onto — and a KO shoves that amplitude up, so the
      // * hologram shudders on the hit rather than merely getting brighter.
      // * High only, matching the build: Low's reduced hologram has no projector and no
      // * instability, so it also does not get the slip. Two extra sin() pairs per frame is
      // * not what costs Low its frames, but a reduced tier that quietly runs the full
      // * animation set is how a "reduced" path stops being one.
      if (!lowQ) {
        holoGlitch = sundialHoloGlitch(timeMs);
        const slip =
          HOLO_JITTER_BASE * (1 + koT * HOLO_KO_JITTER_MUL + holoGlitch * HOLO_GLITCH_JITTER_MUL);
        holoGroup.position.x = Math.sin(t * 37.0) * Math.sin(t * 11.3) * slip;
        holoGroup.position.z = Math.sin(t * 29.0) * Math.sin(t * 7.7) * slip;
      }
      // Counter-rotating layers sell depth and "live instrument" energy.
      if (holoRing) holoRing.rotation.z = t * 0.55;
      if (holoRingOuter) holoRingOuter.rotation.z = -t * 0.38;
      if (holoRingTilt) {
        holoRingTilt.rotation.z = t * 0.42;
        holoRingTilt.rotation.x = Math.PI / 2.6 + Math.sin(t * 0.35) * 0.08;
      }
      if (holoBand) holoBand.rotation.y = -t * 0.32;
      if (holoBandInner) holoBandInner.rotation.y = t * 0.48;
      if (holoDial) holoDial.rotation.z = t * 0.12;
      if (holoScan) {
        // * One sweep bottom→top every 3.1 s. Opacity tapers to zero at both ends so the
        // * wrap is invisible — a scan plane that pops back down to the floor reads as a
        // * bug, not as a refresh.
        const scanT = (t / 3.1) % 1;
        holoScan.position.y = -0.95 + scanT * 2.1;
        if (holoScanMat) {
          const scanBase = holoScanMat.userData.baseOpacity ?? HOLO_SCAN_OPACITY;
          // * koT thickens the scan the same way it widens the slip — amplitude, not glow.
          holoScanMat.opacity = scanBase * (1 - Math.abs(scanT - 0.5) * 2) * (1 + koT * 1.6);
        }
      }
      if (holoCore) {
        holoCore.rotation.y = t * 0.9;
        holoCore.rotation.x = t * 0.55;
        holoCore.scale.setScalar(0.92 + 0.1 * Math.sin(t * 2.4));
      }
      // Opacity breathe — hot core, readable bands, soft rings.
      // * Each is the existing sine baseline × koMul. The sine is what animates outside a KO
      // * and stays the author of the look; koMul only lifts the whole curve during one.
      // * `holoDrop` is applied last so a dropout cannot be cancelled by a KO flash: during
      // * one the whole image goes to 15% for ~3 frames and snaps back. The beam only dips to
      // * 40% — a source that fails completely reads as a broken arena, one that stutters
      // * reads as electronics.
      const holoDrop = 1 - holoGlitch * HOLO_GLITCH_DEPTH;
      if (holoBandMat) holoBandMat.opacity = (0.5 + 0.1 * Math.sin(t * 1.7)) * koMul * holoDrop;
      if (holoBandInnerMat) {
        holoBandInnerMat.opacity = (0.32 + 0.08 * Math.sin(t * 2.1 + 1.0)) * koMul * holoDrop;
      }
      if (holoCoreMat) holoCoreMat.opacity = (0.46 + 0.1 * Math.sin(t * 2.6)) * koMul * holoDrop;
      if (holoDialMat) holoDialMat.opacity = (0.48 + 0.08 * Math.sin(t * 1.1)) * koMul * holoDrop;
      if (holoBeamMat) {
        // * The projector flares with its projection, or the beam visibly detaches from the
        // * hologram at exactly the moment a player is looking at it.
        const beamBase = holoBeamMat.userData.baseOpacity ?? BEAM_OPACITY;
        holoBeamMat.opacity = beamBase * koMul * (1 - holoGlitch * 0.6);
      }
      // * The structural layers take the dropout too. Until this existed only the core, the
      // * two bands and the dial dimmed, so a glitch read as two bands blinking while the
      // * rings, octagon wire, spokes, ticks, spark and noon line kept their authored opacity
      // * at full brightness — a projection that fails has to fail as a whole. No koMul here:
      // * these layers were never KO-reactive (the sine breathe above animates on its own),
      // * so multiplying them by the KO flash would change the shipped look, which is not what
      // * the dropout fix is allowed to do. Base opacity is the authored value stashed in
      // * holoAdd at construction — same convention as the beam and scan above, and the reason
      // * a dropout cannot be cancelled by a previous frame's write.
      const ringABase = holoRingMatA?.userData.baseOpacity ?? 0.56;
      const ringBBase = holoRingMatB?.userData.baseOpacity ?? 0.46;
      const ringCBase = holoRingMatC?.userData.baseOpacity ?? 0.34;
      const spokeBase = holoSpokeMat?.userData.baseOpacity ?? 0.44;
      const tickBase = holoTickMat?.userData.baseOpacity ?? 0.46;
      const octBase = holoOctMat?.userData.baseOpacity ?? 0.5;
      const sparkBase = holoSparkMat?.userData.baseOpacity ?? 0.42;
      const noonBase = holoNoonLineMat?.userData.baseOpacity ?? 0.7;
      if (holoRingMatA) holoRingMatA.opacity = ringABase * holoDrop;
      if (holoRingMatB) holoRingMatB.opacity = ringBBase * holoDrop;
      if (holoRingMatC) holoRingMatC.opacity = ringCBase * holoDrop;
      if (holoSpokeMat) holoSpokeMat.opacity = spokeBase * holoDrop;
      if (holoTickMat) holoTickMat.opacity = tickBase * holoDrop;
      if (holoOctMat) holoOctMat.opacity = octBase * holoDrop;
      if (holoSparkMat) holoSparkMat.opacity = sparkBase * holoDrop;
      if (holoNoonLineMat) holoNoonLineMat.opacity = noonBase * holoDrop;
      // Scroll glyph UV for living data stream.
      // * No `needsUpdate` here, deliberately. `offset` reaches the shader through the
      // * texture's own matrix (matrixAutoUpdate) as the `uvTransform` uniform — the
      // * image never changes, only where it is sampled. `needsUpdate = true` re-uploads
      // * every RGBA pixel of BOTH band canvases (1024×256 identity + 1024×128 telemetry)
      // * every update tick, ~30 MB/s at 60fps, to move two floats.
      // * Measured: 44 re-uploads per 90 rAF frames before this was removed. Do not add
      // * it back — the scroll still runs without it.
      // * Rates stay non-harmonic (8:11) so the two bands never re-phase into a visible
      // * pulse — same reasoning as waterNormalTex above. Halving both keeps that ratio:
      // * one wrap every 25.0 s and 18.2 s, re-aligning every 200 s. That is longer than
      // * a 150 s round, so a player never sees the bands agree. At the old 0.08/0.11
      // * they re-aligned every 100 s, once per round.
      if (holoBandMat?.map) {
        holoBandMat.map.offset.x = (t * 0.04) % 1;
      }
      if (holoBandInnerMat?.map) {
        holoBandInnerMat.map.offset.x = (-t * 0.055) % 1;
      }
    }
    // Sharp aviation-style blink: short hot pulse, long dim tail.
    const blink = Math.pow(Math.max(0, Math.sin(timeMs * 0.0035)), 14);
    blinkMat.emissiveIntensity = 0.4 + blink * 2.8;
    // * Slow dusk breath on hazard amber — living station, not static paint.
    const baseE = neonYellowMat.userData.baseEmissiveIntensity ?? 0.92;
    neonYellowMat.emissiveIntensity = baseE * (0.88 + 0.12 * Math.sin(timeMs * 0.0007));
    for (const mesh of neonStripMeshes) {
      if (mesh.userData.isUnderGlow && mesh.material) {
        const m = /** @type {THREE.MeshBasicMaterial} */ (mesh.material);
        const base = m.userData.baseOpacity ?? 0.16;
        m.opacity = base * (0.85 + 0.15 * Math.sin(timeMs * 0.0009 + 0.5));
      }
    }
  }

  return {
    group, body, floorColliderHandles, clangHandles, deckTex, neonStripMeshes, podium,
    deckMesh, capPlate,
    neonYellowMat, panelTex, panelNormalTex, blinkMat, serviceMat, update,
    ownedGeometries, ownedMaterials, ownedTextures,
  };
}

function buildBoothFabricTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff7e8";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(85,60,40,0.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 128; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  for (let i = 0; i < 80; i += 1) {
    ctx.fillStyle = i % 3 ? "rgba(90,60,35,0.07)" : "rgba(255,255,255,0.16)";
    ctx.fillRect((i * 37) % 128, (i * 61) % 128, 1 + (i % 4), 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;
  return map;
}

function buildSundialBoothWindsockGeometry() {
  const parts = [];
  const paint = (geometry, color) => {
    const tint = new THREE.Color(color);
    const values = new Float32Array(geometry.getAttribute("position").count * 3);
    for (let i = 0; i < values.length; i += 3) tint.toArray(values, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(values, 3));
    parts.push(geometry);
  };
  for (let i = 0; i < 4; i += 1) {
    const segment = new THREE.CylinderGeometry(0.19 - i * 0.025, 0.22 - i * 0.025, 0.34, 8, 1, true);
    segment.rotateZ(-Math.PI / 2);
    segment.translate(0.22 + i * 0.32, -i * 0.035, 0);
    paint(segment, i % 2 ? 0xf0d39a : 0xd97932);
  }
  const hoop = new THREE.TorusGeometry(0.20, 0.025, 6, 12);
  hoop.rotateY(Math.PI / 2);
  hoop.translate(0.06, 0, 0);
  paint(hoop, 0x7f8b92);
  return mergeStationParts(parts);
}

/**
 * Spawn booths — engineered launch bays: paneled slabs, canopy roofs with antenna masts,
 * and caution-yellow rail neon shared with the deck.
 * * This doc used to promise "holographic banners, and pink/cyan rail neon alternating per
 * * booth". There is no banner geometry anywhere in this function and never was, and the
 * * rails take the single shared `railNeonMat` — see its own @param below, which has been
 * * contradicting this line. The amber unification removed pink and cyan from this arena
 * * deliberately: fix the doc, do NOT build what it described.
 *
 * @param {THREE.Scene} scene
 * @param {import("@dimforge/rapier3d").World} world
 * @param {any} config
 * @param {number[]} boothColliderHandles
 * @param {THREE.Mesh[]} boothNeonMeshes
 * @param {THREE.Material} railNeonMat Caution-yellow rail material (shared with the deck).
 * @param {THREE.Texture} panelTex Un-repeated panel steel — this function sets its own repeat.
 * @param {THREE.Texture} panelNormalTex Matching normal for panelTex, likewise un-repeated.
 * @param {THREE.Material} blinkTipMat Shared blinking beacon material (deck masts).
 * @param {THREE.Material} serviceMat Shared weathered metal.
 * @param {ReturnType<typeof arenaShadows>} shadows
 * @returns {{ group: THREE.Group, bodies: import("@dimforge/rapier3d").RigidBody[],
 *   ownedGeometries: THREE.BufferGeometry[], ownedMaterials: THREE.Material[],
 *   ownedTextures: THREE.Texture[], updateCameraVisibility: (camera: THREE.PerspectiveCamera) => void }}
 */
function buildZanzibarBooths(
  scene, world, config, boothColliderHandles, boothNeonMeshes, railNeonMat,
  panelTex, panelNormalTex, blinkTipMat, serviceMat, shadows,
) {
  const B = config.booth;
  const arenaR = config.record.radius;
  const boothCenterDist = arenaR + B.gapDistance + B.rampLength + B.platformDepth / 2;
  const angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

  const group = new THREE.Group();
  const bodies = [];

  // * Slab steel world-scaled to the platform's TOP face, which is the one carts spawn on and
  // * the only one a player ever looks at squarely. panelTex arrives un-repeated (see
  // * buildPanelTexture), so this repeat is the whole story for this surface.
  const slabTex = panelTex.clone();
  const slabNormalTex = panelNormalTex.clone();
  for (const t of [slabTex, slabNormalTex]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(B.platformWidth / PANEL_TILE_M, B.platformDepth / PANEL_TILE_M);
    t.needsUpdate = true;
  }
  const slabMat = createPhysicalMaterial({
    map: slabTex,
    normalMap: slabNormalTex,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: 0xa7adb8,
    roughness: 0.55,
    metalness: 0.65,
  });
  const serviceStandard = /** @type {THREE.MeshStandardMaterial} */ (serviceMat);
  if (!serviceStandard.map) throw new Error("Sundial booth service wear map missing");
  const legWearTex = serviceStandard.map.clone();
  const trimWearTex = serviceStandard.map.clone();
  const fabricTex = buildBoothFabricTexture();
  legWearTex.repeat.set(2, 2);
  trimWearTex.repeat.set(3, 1);
  legWearTex.needsUpdate = true;
  trimWearTex.needsUpdate = true;
  const legMat = createPhysicalMaterial({ map: legWearTex, color: 0x687689, roughness: 0.62, metalness: 0.60 });
  const trimMat = new THREE.MeshStandardMaterial({ map: trimWearTex, color: 0xd9a614, roughness: 0.68, metalness: 0.25 });

  const platGeo = new THREE.BoxGeometry(B.platformWidth, B.platformThickness, B.platformDepth);
  const trimGeo = new THREE.BoxGeometry(B.platformWidth, 0.1, 0.3);
  const legGeo = new THREE.BoxGeometry(0.5, B.platformY + 7, 0.5);
  const railGeo = new THREE.CylinderGeometry(B.railThickness / 2, B.railThickness / 2, 1, 8);

  /** @type {THREE.BufferGeometry[]} */
  const ownedGeometries = [platGeo, trimGeo, legGeo, railGeo];
  /** @type {THREE.Material[]} */
  const ownedMaterials = [slabMat, legMat, trimMat];
  // * Clones are independent GPU uploads — parent panelTex dispose does not free them.
  /** @type {THREE.Texture[]} */
  const ownedTextures = [slabTex, slabNormalTex, legWearTex, trimWearTex, fabricTex];

  if (serviceStandard.normalMap && serviceStandard.roughnessMap) {
    for (const mat of [legMat, trimMat]) {
      mat.normalMap = serviceStandard.normalMap.clone();
      mat.roughnessMap = serviceStandard.roughnessMap.clone();
      mat.normalMap.repeat.copy(mat.map.repeat);
      mat.roughnessMap.repeat.copy(mat.map.repeat);
      mat.normalScale.setScalar(.32);
      mat.roughness = mat === legMat ? .78 : .86;
      ownedTextures.push(mat.normalMap, mat.roughnessMap);
    }
  }
  const pw = B.platformWidth / 2;
  const pd = B.platformDepth / 2;
  const canopyY = B.platformY + B.platformThickness / 2 + 3.0;

  // Instanced offshore launch-bay canopy, structural frame + X-bracing, under-canopy
  // warm amber light bar, and braced comms mast + telemetry dish shared across all 4 booths.
  const canopyGeo = buildSundialBoothCanopyGeometry(B);
  const fittingsGeo = buildSundialBoothFittingsGeometry(B);
  const fittingsMat = new THREE.MeshStandardMaterial({ map: slabTex, vertexColors: true, roughness: 0.76, metalness: 0.2 });
  if (serviceStandard.normalMap) {
    fittingsMat.normalMap = slabNormalTex;
    fittingsMat.normalScale.setScalar(.3);
  }
  const frameGeo = buildSundialBoothFrameGeometry(B);
  const bayLightGeo = buildSundialBoothBayLightGeometry(B);
  const antennaGeo = buildSundialBoothCommsGeometry();
  const antennaTipGeo = new THREE.SphereGeometry(0.12, 8, 6);
  const windsockGeo = buildSundialBoothWindsockGeometry();
  const windsockMat = new THREE.MeshStandardMaterial({
    map: fabricTex, vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide,
  });
  const windsocks = new THREE.InstancedMesh(windsockGeo, windsockMat, 4);
  windsocks.name = "sundial-booth-windsocks";
  ownedGeometries.push(canopyGeo, fittingsGeo, frameGeo, bayLightGeo, antennaGeo, antennaTipGeo, windsockGeo);
  ownedMaterials.push(fittingsMat, windsockMat);

  const rails = [];
  const bounds = [];
  const equipment = new THREE.InstancedMesh(buildBoothRoofEquipment(B), serviceMat, 4);
  ownedGeometries.push(equipment.geometry);
  group.add(equipment);
  // Keep the permanent supports separate from the camera-hidden canopy batches.
  const slabs = new THREE.InstancedMesh(platGeo, slabMat, angles.length);
  const legs = new THREE.InstancedMesh(legGeo, legMat, angles.length * 4);
  slabs.receiveShadow = true;
  shadows.addCaster(slabs);
  shadows.addCaster(legs);
  group.add(slabs, legs);
  const canopies = new THREE.InstancedMesh(canopyGeo, slabMat, 4);
  const fittings = new THREE.InstancedMesh(fittingsGeo, fittingsMat, 4);
  fittings.name = "sundial-booth-electrical-fittings";
  const boothFrames = new THREE.InstancedMesh(frameGeo, legMat, 4);
  const bayLights = new THREE.InstancedMesh(bayLightGeo, railNeonMat, 4);
  const antennas = new THREE.InstancedMesh(antennaGeo, legMat, 4);
  const antennaTips = new THREE.InstancedMesh(antennaTipGeo, blinkTipMat, 4);
  boothNeonMeshes.push(bayLights);

  for (let i = 0; i < 4; i += 1) {
    const angle = angles[i];
    const cx = boothCenterDist * Math.cos(angle);
    const cz = boothCenterDist * Math.sin(angle);
    const topY = B.platformY;
    const yaw = Math.PI / 2 - angle;

    const boothGroup = new THREE.Group();
    boothGroup.position.set(cx, 0, cz);
    boothGroup.rotation.y = yaw;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    /** Local booth-space → world for the instanced pieces. */
    const place = (lx, ly, lz) => {
      _dummy.position.set(
        cx + lx * cosY + lz * sinY,
        ly,
        cz - lx * sinY + lz * cosY,
      );
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
    };
    place(0, topY, 0);
    slabs.setMatrixAt(i, _dummy.matrix);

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

    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.set(0, deckTopY + 0.02, -pd + 0.15);
    boothGroup.add(trim);

    // * SPAWN-SUNDIAL-1 — platform legs were visual-only; carts ghosted through supports.
    // * Cuboids match legGeo (0.5 × (platformY+7) × 0.5). Local offsets on platBody
    // * (same yaw as the deck) so host/client stay identical. Bollard friction class
    // * (0.3 + Min + rest 0.55) — vertical posts you hit, not driveable floor.
    // * Handles join boothColliderHandles so classifyEnvironmentCollision returns "edge"
    // * clang, not floor. Cross-braces stay mesh-only (visual offshore truss below slab).
    const legHalfH = (B.platformY + 7) / 2;
    let legIndex = i * 4;
    for (const [lx, lz] of [[-pw + 0.4, -pd + 0.4], [pw - 0.4, -pd + 0.4], [-pw + 0.4, pd - 0.4], [pw - 0.4, pd - 0.4]]) {
      place(lx, topY - legHalfH, lz);
      legs.setMatrixAt(legIndex++, _dummy.matrix);

      const legCollider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.25, legHalfH, 0.25)
          .setTranslation(lx, -legHalfH, lz)
          .setFriction(0.3)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitution(0.55),
        platBody,
      );
      boothColliderHandles.push(legCollider.handle);
    }

    const railing = new THREE.Group();
    boothGroup.add(railing);
    rails.push(railing);
    // Include the canopy overhang and a margin for the cart silhouette.
    const halfX = (i % 2 ? pw : pd) + 0.5;
    const halfZ = (i % 2 ? pd : pw) + 0.5;
    bounds.push(new THREE.Box3(
      new THREE.Vector3(cx - halfX, deckTopY, cz - halfZ),
      new THREE.Vector3(cx + halfX, canopyY + 1.5, cz + halfZ),
    ));
    for (const sx of [-pw + 0.1, pw - 0.1]) {
      const rail = new THREE.Mesh(railGeo, railNeonMat);
      rail.scale.set(1, B.platformDepth - 0.4, 1);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(sx, deckTopY + B.railHeight, 0);
      railing.add(rail);
      boothNeonMeshes.push(rail);

      for (const rz of [-pd + 0.2, pd - 0.2]) {
        const post = new THREE.Mesh(railGeo, legMat);
        post.scale.set(1, B.railHeight, 1);
        post.position.set(sx, deckTopY + B.railHeight / 2, rz);
        railing.add(post);
      }
    }
    const backRail = new THREE.Mesh(railGeo, railNeonMat);
    backRail.scale.set(1, B.platformWidth - 0.2, 1);
    backRail.rotation.z = Math.PI / 2;
    backRail.position.set(0, deckTopY + B.railHeight, pd - 0.2);
    railing.add(backRail);
    boothNeonMeshes.push(backRail);

    group.add(boothGroup);

    // Instanced canopy, structural frame, under-canopy amber light, and comms array.


    place(0, canopyY, 0);
    equipment.setMatrixAt(i, _dummy.matrix);
    canopies.setMatrixAt(i, _dummy.matrix);
    fittings.setMatrixAt(i, _dummy.matrix);
    place(0, 0, 0);
    boothFrames.setMatrixAt(i, _dummy.matrix);
    place(0, canopyY - 0.14, -1.15);
    bayLights.setMatrixAt(i, _dummy.matrix);
    place(B.platformWidth * 0.49 - 0.84, canopyY + 0.71, 1.39);
    antennas.setMatrixAt(i, _dummy.matrix);
    place(B.platformWidth * 0.49 - 0.84, canopyY + 3.24, 1.39);
    antennaTips.setMatrixAt(i, _dummy.matrix);
    place(B.platformWidth * 0.49 - 0.84, canopyY + 3.05, 1.39);
    windsocks.setMatrixAt(i, _dummy.matrix);
  }

  slabs.instanceMatrix.needsUpdate = true;
  legs.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  fittings.instanceMatrix.needsUpdate = true;
  boothFrames.instanceMatrix.needsUpdate = true;
  bayLights.instanceMatrix.needsUpdate = true;
  antennas.instanceMatrix.needsUpdate = true;
  antennaTips.instanceMatrix.needsUpdate = true;
  windsocks.instanceMatrix.needsUpdate = true;
  group.add(canopies);
  group.add(fittings);
  group.add(boothFrames);
  group.add(bayLights);
  group.add(antennas);
  group.add(antennaTips);
  group.add(windsocks);

  scene.add(group);
  const updateCameraVisibility = createBoothVisibility(bounds, rails,
    [canopies, equipment, fittings, boothFrames, bayLights, antennas, antennaTips, windsocks]);
  return { group, bodies, ownedGeometries, ownedMaterials, ownedTextures, updateCameraVisibility };
}

// ===== Level entry point =====

// Project all three receivers onto one plan without changing the tiled
// material UVs. The horizontal dial plate is a Circle rotated -90° about X.
function applyDeckBake(deck, map, radius) {
  map.channel = 1;
  const receivers = [deck.deckMesh, deck.podium, deck.capPlate];
  const materials = [];
  for (const mesh of receivers) {
    const pos = mesh.geometry.getAttribute("position");
    // Normalized UVs retain about 1 mm precision across the whole deck.
    const uv = new THREE.BufferAttribute(new Uint16Array(pos.count * 2), 2, true);
    for (let i = 0; i < pos.count; i++) {
      const z = mesh === deck.capPlate ? -pos.getY(i) : pos.getZ(i);
      uv.setXY(i, 0.5 + pos.getX(i) / (2 * radius), 0.5 - z / (2 * radius));
    }
    mesh.geometry.setAttribute("uv1", uv);
    if (mesh === deck.capPlate) materials.push(mesh.material);
    else materials.push(mesh.material[1]);
  }
  materials.push(deck.podium.material[0]);
  return materials;
}

/**
 * Builds the Sundial Station arena (level id "zanzibar").
 *
 * @param {THREE.Scene} scene Root Three.js scene.
 * @param {import("@dimforge/rapier3d").World} world Active Rapier physics world.
 * @param {any} config Full game CONFIG.
 * @param {{renderer?: any, getCarts?: () => any[], detailedDeck?: boolean, menuPreview?: boolean}} [options]
 * @returns {{
 *   deckLightMaterials: (map: THREE.Texture) => THREE.Material[],
 *   recordMesh: THREE.Object3D,
 *   recordCollider: import("@dimforge/rapier3d").Collider | undefined,
 *   recordColliderHandles: number[],
 *   pitWallColliderHandle: number,
 *   boothColliderHandles: number[],
 *   bollardColliderHandles: number[],
 *   boothNeonMeshes: THREE.Mesh[],
 *   spindleLight: THREE.PointLight,
 *   pitInnerRadius: number,
 *   recordLabelMat: null,
 *   aiHazards: any,
 *   update: (timeMs: number) => void,
 *   applyQualityTier: (knobs: import("../utils/qualityTiers.js").QualityKnobs) => void,
 *   updateCameraVisibility: (camera: THREE.PerspectiveCamera) => void,
 *   dispose: () => void,
 * }}
 */
export function initZanzibarPlatform(scene, world, config, options = {}) {
  const prevCenterHole = config.record.centerHole;
  config.record.centerHole = { enabled: false };

  const prevFog = scene.fog;
  const zanzibarFog = config.postFx.fog.zanzibar;
  scene.fog = new THREE.FogExp2(zanzibarFog.color, zanzibarFog.density);

  const circumR = config.record.radius / COS_HALF;

  // Sunset IBL — swap the neutral startup RoomEnvironment for a warm equirect bake while
  // this level is loaded (restored in dispose). See USE_SUNSET_ENV for the revert switch.
  const prevEnvironment = scene.environment;
  if (USE_SUNSET_ENV) {
    // * Session-cached: the renderer PMREMs an equirect environment lazily inside the
    // * first compile that references it and caches the result BY TEXTURE INSTANCE.
    // * Rebuilding a fresh CanvasTexture per load (and disposing it on teardown) threw
    // * that cache away, so every Sundial load re-paid the equirect→cubeUV bake inside
    // * the synchronous play-shader compile (part of the 6.5s frozen-overlay stall in
    // * the 07-17 run-2 F8 captures). One texture for the session keeps repeat loads on
    // * the cached PMREM; ~few MB VRAM held while the game runs — deliberate.
    _sunsetEnvTex ??= buildSunsetEnvTexture();
    scene.environment = _sunsetEnvTex;
  }

  const seascape = buildSeascape(scene, circumR, config.booth);
  const deck = buildDeck(scene, world, config, circumR, !!options.detailedDeck);


  // Water-death FX: entry splashes + surface-clamped underwater detonations + ocean
  // plane ripple distortion (see effects/waterDeathFx.js). Cleared in dispose.
  setWaterDeathEnvironment({
    scene,
    waterY: WATER_Y,
    waterMat: seascape.waterMat ?? null,
  });

  // Sun light tracks the seascape's sun disc direction (see buildSeascape's update) so
  // the lighting stays coherent with the drifting sunset visual each frame.
  // * Moodier golden hour: warmer key, cooler ground hemi, lower fill — longer "shadows".
  const sunLight = new THREE.DirectionalLight(0xff9440, 1.95);
  sunLight.position.copy(seascape.sunDir).multiplyScalar(SUN_KEY_DISTANCE).setY(SUN_HEIGHT);
  scene.add(sunLight);
  const shadows = arenaShadows("zanzibar", sunLight, options);
  const hemiLight = new THREE.HemisphereLight(0xffc39a, 0x627697, 0.92);
  scene.add(hemiLight);
  const ambient = new THREE.AmbientLight(0x67769e, 0.55);
  scene.add(ambient);

  // * Soft fill from the anti-sun side (cool teal) so carts get a moody rim without
  // * lifting overall brightness — pure atmosphere. This is Rule 5's separation light, and
  // * Sundial needs it for the same reason the Storerooms does: warm environment plus warm
  // * carts collapse. The precedent is backroomsSupermarket.js:3589, 0x8aa0c8 @ 0.28.
  // *
  // * 0.22 -> 0.30, and an AUTHORED TARGET. It was never "target-less" — three aims a
  // * DirectionalLight at (0,0,0) by default, which here is the arena's exact centre, i.e.
  // * the one aim that grazes nothing. Pointing it 1.2 m up and off-centre, the same shape
  // * the precedent uses, holds a grazing angle across the deck instead of a flat-on wash.
  // * Both halves ADD light. Nothing here removes any.
  const coolFill = new THREE.DirectionalLight(0x739ad9, 0.52);
  coolFill.position.copy(seascape.sunDir).multiplyScalar(-50).setY(18);
  // * The target has to be IN THE SCENE or its matrixWorld never updates and the light keeps
  // * aiming at the origin — three does not add it for you. Same two lines as the precedent,
  // * and it is in sceneRoots below so a level swap disposes it.
  coolFill.target.position.set(circumR * 0.18, 1.2, -circumR * 0.12);
  scene.add(coolFill);
  scene.add(coolFill.target);

  const boothNeonMeshes = [...deck.neonStripMeshes];
  const boothColliderHandles = [];
  // * ZAN-BOLLARD-PT-1: the deck posts (8 corner bollards + gnomon) are their OWN
  // * class now — `bollardColliderHandles` → "clang" (the metallic impact sound).
  // * Booth legs stay "edge" (FX only, no clang). ZAN-BOLLARD-CLASS-1 had lumped
  // * them together; the clang went off on every vertical surface.
  const bollardColliderHandles = [...deck.clangHandles];
  // blinkMat shared with the deck's beacon masts so all aviation lights blink together;
  // rails share the deck's caution-yellow perimeter material.
  const booths = buildZanzibarBooths(
    scene, world, config, boothColliderHandles, boothNeonMeshes,
    deck.neonYellowMat, deck.panelTex, deck.panelNormalTex, deck.blinkMat, deck.serviceMat, shadows,
  );
  // The blade already has an authored shadow. Only the drivable base casts here.
  shadows.addSurface(deck.podium);
  shadows.applyQualityTier(getQualityKnobs());

  // * Center light matches the arena's warm amber scheme (2026-07-09 feedback: the old
  // * pink/cyan center clashed with the caution-yellow perimeter).
  // * Slightly softer for mood — gnomon glow, not a rave spindle.
  // *
  // * This used to claim "the two returned colors still feed main.js's spindle color cycle".
  // * They did not: main.js destructured them into locals and never read them again, so this
  // * lamp was a hard constant while every fixture around it breathed. The cycle now runs
  // * HERE, in this level's own update, over these two endpoints — see the breath below.
  const spindleLight = new THREE.PointLight(0xffb400, 28, 50, 2);
  const SPINDLE_BASE_INTENSITY = 28;
  // * The two ends of the ~9 s amber↔gold cycle. Deliberately close together: this is a
  // * warm lamp shifting temperature, not a hue rotation. Never pink, never cyan.
  const spindleWarmA = new THREE.Color(0xffc14e);
  const spindleWarmB = new THREE.Color(0xff9226);
  // * Dropped 7 → 4.3 (Wave 5 item 23). At 7 it sat ABOVE the hologram's 4.25 m hover, so
  // * the air beneath the projection was the one place with no light in it — half of why the
  // * holo read as detached, and a projector beam with nothing lit under it still reads
  // * detached. At 4.3 the crown is 3.8 m below the lamp instead of 6.5 m, so with decay 2
  // * it takes (6.5/3.8)² ≈ 2.9× the light.
  spindleLight.position.set(0, 4.3, 0);
  scene.add(spindleLight);

  const recordMesh = new THREE.Group();
  const pitWallColliderHandle = -1;

  // * NO LOD REGISTRATION ON THIS ARENA, deliberately. Sundial used to register ships, gulls
  // * and foam at `far: 95`, and the gate was inert for all three — the audit was right that it
  // * did nothing, and wrong about the fix. `updateLevelLod` measures the REGISTERED object's
  // * own world position (levelLod.js:58) and toggles only that object's `.visible`. All three
  // * of these are single meshes sitting at the group origin, so every one reported the arena
  // * centre, and in a 34.3 m arena the camera is never 95 m from centre.
  // *
  // * The Storerooms fix (`6ece86c`, a group at origin with real-positioned children → register
  // * per child) DOES NOT TRANSFER: there are no children to register, only instances.
  // *   ships — 3 instances orbiting at 255 / 293 / 331 m. Horizon dressing that should always
  // *     be visible; culling them at any threshold measurable from here would be a bug, not a
  // *     saving.
  // *   gulls — 5 instances of a 2-triangle plane in ONE draw call. `.visible` on an anchor
  // *     cannot hide an InstancedMesh's individual instances, and hiding some of 10 triangles
  // *     saves nothing. The per-frame matrix math is the only real cost and it is ALREADY
  // *     gated by `if (gulls && gulls.visible !== false)` in the seascape update — that hook
  // *     stays, so gating the whole flock later needs no new machinery.
  // *   foam now shades the water surface directly.
  // *
  // * Do not re-add this loop. A gate that cannot fire is worse than no gate: it reads as
  // * handled. Pinned by tests/levelLod.test.js.

  const tsl = getWebGpuTsl();
  const finishes = finishStation({seascape, deck, booths, tsl});
  const wind = createStationWind(seascape.sunDir, tsl);
  wind.applyQualityTier({skyExtras: !isLowQualityMode(), dustMul: 1});
  scene.add(wind.air);
  /** @type {THREE.Vector3 | undefined} */
  let windEye;

  function update(timeMs) {
    seascape.update(timeMs);
    wind.update(timeMs, windEye);
    shadows.update();
    sunLight.position.copy(seascape.sunDir).multiplyScalar(SUN_KEY_DISTANCE).setY(SUN_HEIGHT);
    // * Key intensity breathes with the seascape sun pulse (same slow period).
    sunLight.intensity = 1.85 + 0.2 * Math.sin(timeMs * 0.00055);
    coolFill.position.copy(seascape.sunDir).multiplyScalar(-50).setY(18);
    // * The centre light breathes with the station. It sat at a hard constant because its
    // * colour contract was owned by main.js and main.js never used it; the cycle lives here
    // * now, where the light does.
    // * Intensity rides the SAME 0.0007 sine as the deck's dusk breath below (search
    // * baseEmissiveIntensity) so the crown, rails and this lamp swell together instead of
    // * beating against each other. Colour runs a slower ~9 s temperature shift on its own
    // * period, so the two never lock into a single visible pulse.
    const spindleBreath = 0.88 + 0.12 * Math.sin(timeMs * 0.0007);
    spindleLight.intensity = SPINDLE_BASE_INTENSITY * spindleBreath;
    spindleLight.color
      .copy(spindleWarmA)
      .lerp(spindleWarmB, 0.5 + 0.5 * Math.sin(timeMs * (Math.PI * 2 / 9000)));
    deck.update(timeMs);
  }

  const sceneRoots = [
    seascape.group, deck.group, booths.group,
    sunLight, hemiLight, ambient, coolFill, coolFill.target, spindleLight,
  ];
  const ownedGeometries = [
    ...seascape.ownedGeometries, ...deck.ownedGeometries, ...booths.ownedGeometries,
  ];
  const ownedMaterials = [
    ...finishes, ...seascape.ownedMaterials, ...deck.ownedMaterials, ...booths.ownedMaterials,
  ];
  const ownedTextures = [
    ...seascape.ownedTextures, ...deck.ownedTextures, ...booths.ownedTextures,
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
    wind.dispose();
    // * sceneRoots already includes spindleLight + deck/booth groups (and thus neon meshes).
    for (const root of sceneRoots) {
      if (scene) scene.remove(root);
    }
    for (const group of [seascape.group, deck.group, booths.group]) {
      group?.traverse((child) => {
        if (child instanceof THREE.InstancedMesh) child.dispose();
      });
    }

    for (const geo of new Set(ownedGeometries)) geo.dispose();
    for (const mat of new Set(ownedMaterials)) disposeMaterial(mat);
    for (const tex of new Set(ownedTextures)) tex.dispose();

    if (world && deck.body && world.getRigidBody(deck.body.handle)) world.removeRigidBody(deck.body);
    if (world && booths.bodies) {
      for (const body of booths.bodies) {
        if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
      }
    }

    setWaterDeathEnvironment(null);
    if (scene) {
      scene.fog = prevFog;
      if (USE_SUNSET_ENV) scene.environment = prevEnvironment;
    }
    // * _sunsetEnvTex deliberately NOT disposed — see the session-cache note at assignment.
    config.record.centerHole = prevCenterHole;
  }

  return {
    // Bind after finishStation replaces the WebGPU materials.
    deckLightMaterials: map => applyDeckBake(deck, map, circumR),
    recordMesh,
    recordCollider: undefined,
    recordColliderHandles: deck.floorColliderHandles,
    pitWallColliderHandle,
    boothColliderHandles,
    bollardColliderHandles,
    boothNeonMeshes,
    spindleLight,
    pitInnerRadius: PIT_INNER_RADIUS,
    recordLabelMat: null,
    aiHazards: {
      arenaHalf: config.record.radius,
      isOctagon: true,
      circumRadius: circumR,
      // The scoring decal follows the eight flats of the drivable podium.
      podiumFloorY(x, z) {
        const flat = Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2);
        const slope = (PODIUM_BASE_R - flat / COS_HALF) / (PODIUM_BASE_R - PODIUM_TOP_R);
        return PODIUM_HEIGHT * Math.min(1, Math.max(0, slope));
      },
      // * solid: the podium is a drivable frustum, not a death void — bots may
      // * reverse off it when wedged (simulation.js no-reverse gate skips solid).
      circularKeepOuts: [{ x: 0, z: 0, radius: PODIUM_BASE_R, margin: 1.2, solid: true }],
    },
    update,
    applyQualityTier(knobs) {
      wind.applyQualityTier(knobs);
      shadows.applyQualityTier(knobs);
    },
    updateCameraVisibility(camera) {
      windEye = camera.position;
      booths.updateCameraVisibility(camera);
    },
    dispose,
  };
}

/**
 * Keep the deck and supports visible. Skip only the upper assembly between
 * the chase camera and cart. Each shared batch holds one instance per booth.
 * @param {THREE.Box3[]} bounds
 * @param {THREE.Group[]} rails
 * @param {THREE.InstancedMesh[]} batches
 */
export function createBoothVisibility(bounds, rails, batches) {
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const original = batches.map(mesh => bounds.map((_, i) => {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(i, matrix);
    return matrix;
  }));
  let hidden = -1;
  return (camera) => {
    let next = -1;
    const target = camera.userData.followState?.playerPosition;
    const intro = camera.userData.cinematicState?.intro;
    if ((camera.userData.cameraMode === "follow" || intro?.tracking) && target) {
      ray.origin.copy(camera.position);
      ray.direction.subVectors(target, ray.origin);
      const lengthSq = ray.direction.lengthSq();
      ray.direction.normalize();
      for (let i = 0; i < bounds.length; i++) {
        const box = bounds[i];
        if (box.containsPoint(ray.origin) || (ray.intersectBox(box, hit) && hit.distanceToSquared(ray.origin) <= lengthSq)) {
          next = i;
          break;
        }
      }
    }
    if (next === hidden) return;
    if (hidden >= 0) rails[hidden].visible = true;
    if (next >= 0) rails[next].visible = false;
    // Pack the visible instances without changing draw count or materials.
    batches.forEach((mesh, batch) => {
      let count = 0;
      original[batch].forEach((matrix, i) => {
        if (i !== next) mesh.setMatrixAt(count++, matrix);
      });
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.boundingSphere = null;
    });
    hidden = next;
  };
}
