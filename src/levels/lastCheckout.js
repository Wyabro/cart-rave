import { arenaShadows } from "./arenaShadows.js";
import { setBeltMotion } from "../effects/surfaceFx.js";
import { showArenaPulse } from "../effects/koPulse.js";
import { sampleArenaReactive } from "./arenaReactiveLights.js";
import { settingsStore } from "../stores/settingsStore.js";
import { finishCheckout } from "./checkoutFinish.js";
import { getWebGpuTsl } from "../scene.js";
import * as T from "three";
import { RAPIER } from "../physics/rapierInstance.js";
import { shedFromDeckSide } from "../physics/deckSide.js";
import { gameStore, RoundPhase } from "../stores/gameStore.js";
import { getRoundClockNowMs, getRoundElapsedMs } from "../roundClock.js";
import { CONFIG } from "../config.js";
import { playSfx, stopSfx } from "../audioManager.js";
import { playCheckoutBag, playCheckoutBell } from "../sfxSynth.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { buildCheckoutArt } from "./lastCheckoutArt.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { loadStockProp, loadStockBatches } from "./stockProps.js";

const EDGE = 27;
const LANE = 6;
const CORNER_RADIUS = 4;
export function isOnCheckoutDeck(x, z) {
  const straight = EDGE - CORNER_RADIUS;
  const dx = Math.max(0, Math.abs(x) - straight);
  const dz = Math.max(0, Math.abs(z) - straight);
  return dx * dx + dz * dz <= CORNER_RADIUS * CORNER_RADIUS;
}

const COUNTER_DEPTH = 1.8;
const SPAWN_RING_RADIUS = Math.SQRT2 * 16;
const SPEED = 6;
const BELT_GRIP = 6.5;
const LENGTH = EDGE - LANE;
const WARNING_SECONDS = 2;
const ARROW_FLIP_HALF_SECONDS = 0.16;
const LAMPS_PER_SIDE = 8;
const FINAL_PERIOD = 7.5;
const LANE_OUTWARD = [-1, 1, -1, 1];
const BAG_MOUTH_Y = -2.65;
// Exponential damping rates tuned to match the original 60fps per-frame alphas:
// mouth 0.11, scanner rise 0.55, scanner fall 0.07.
const MOUTH_DAMP_RATE = -60 * Math.log(1 - 0.11);
const SCANNER_RISE_DAMP_RATE = -60 * Math.log(1 - 0.55);
const SCANNER_FALL_DAMP_RATE = -60 * Math.log(1 - 0.07);

function finalSaleStartSeconds(durationMs = CONFIG.round?.durationMs ?? ROUND_DURATION_MS) {
  return durationMs / 1000 - 30;
}

// The tread displacement is the integral of the same speed curve used by physics.
// Each reversal brakes for one second, then accelerates in the other direction.
export function checkoutPhase(seconds, durationMs = CONFIG.round?.durationMs ?? ROUND_DURATION_MS) {
  const finalAt = finalSaleStartSeconds(durationMs);
  const t = Math.max(0, seconds);
  const endgame = t >= finalAt;
  const period = endgame ? FINAL_PERIOD : 15;
  const local = endgame ? t - finalAt : t;
  const index = Math.floor(local / period);
  const age = local - index * period;
  const sign = (index + (endgame ? finalAt / 15 : 0)) % 2 === 0 ? 1 : -1;
  const remaining = period - age;
  const ramp = Math.min(1, age, remaining);
  const distance = age < 1 ? age * age / 2 : remaining < 1
    ? period - 1 - remaining * remaining / 2 : age - 0.5;
  const base = index % 2 ? period - 1 : 0;
  return { speed: SPEED * sign * ramp, offset: SPEED * (base + sign * distance),
    direction: sign, remaining, age, endgame };
}

// Positive speed travels from the scanner toward that lane's bag. FINAL SALE
// shortens the same reversal cycle; it never introduces a faster belt to unlearn.
export function checkoutLaneVelocity(seconds, lane, durationMs = CONFIG.round?.durationMs ?? ROUND_DURATION_MS) {
  return checkoutPhase(seconds, durationMs).speed * LANE_OUTWARD[lane];
}

export function resolveCheckoutRoundSeconds(
  startedAtMs,
  nowRoundClockMs = getRoundClockNowMs(),
  hostClockOffsetMs = 0,
) {
  const offset = Number.isFinite(hostClockOffsetMs) ? hostClockOffsetMs : 0;
  const now = Number.isFinite(nowRoundClockMs) ? nowRoundClockMs : getRoundClockNowMs();
  return (getRoundElapsedMs(startedAtMs, now - offset) ?? 0) / 1000;
}

function addCheckoutBumpers(world, body, lanes, registerZ) {
  // Off-deck contacts belong to the fixed counter body for cleanup, but only
  // the deck handle counts as ground for hops, belt grip and landing effects.
  function bumper(points, bounce) {
    const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(points));
    world.createCollider(hull.setFriction(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(bounce)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max), body);
  }
  // Smooth over the drawer handle and keys. The raked face sends higher
  // launches back up, while low shots drop into the open basket.
  const cabinet = [];
  for (const x of [-10.5, 10.5]) {
    for (const [y, depth] of [[-9.5,-4.8], [-9.5,4.8], [0,6.4], [3,5.9], [5.65,2.9], [3,-4.8]]) {
      cabinet.push(x, y, registerZ + depth);
    }
  }
  bumper(cabinet, .78);
  // The two shelves stop glancing shots just outside the drawer.
  for (const side of [-1, 1]) {
    const shelf = [];
    for (const x of [10.5, 14.71]) {
      for (const [y, depth] of [[-10,-3.4], [-10,3.4], [2,3.4], [4,1.3], [2,-3.4]]) {
        shelf.push(side * x, y, registerZ + depth);
      }
    }
    bumper(shelf, .55);
  }
  const halfWidth = LANE + .37, halfDepth = 3.78;
  for (const { chute } of lanes) {
    const bag = chute.bag;
    bag.updateWorldMatrix(true, false);
    // Taper the walls like the vented shell. A sloped lip sheds carts
    // into the opening. Leave the bottom clear down to the KO threshold.
    for (const side of [-1, 1]) {
      for (const across of [true, false]) {
        const span = across ? halfDepth : halfWidth;
        const offset = across ? halfWidth : halfDepth;
        const points = [];
        for (const end of [-span, span]) {
          for (const [inset, y] of [[0,0], [.42,-.48], [.79,-6.45], [.46,-6.45], [-.1,-.45]]) {
            const u = side * (offset - inset);
            const p = new T.Vector3(across ? u : end, y, across ? end : u).applyMatrix4(bag.matrixWorld);
            points.push(p.x, p.y, p.z);
          }
        }
        bumper(points, .34);
      }
    }
  }
}

// Keep the standalone physics fixture and menu preview synchronous.
export async function loadLastCheckout(scene, world, config, options = {}) {
  if (!world || options.menuPreview || !["high", "ultra"].includes(getQualityTier())) {
    return initLastCheckout(scene, world, config, options);
  }
  const assets = [];
  const own = item => assets.push(item);
  try {
    const [berry, depot] = await Promise.all([
      loadStockProp("berry", own),
      loadStockBatches(own, ["carton", "crate", "terminal", "scanner", "conveyor", "bend", "handtruck"]),
    ]);
    return initLastCheckout(scene, world, config, options, { assets, berry, depot });
  } catch (error) {
    for (const asset of assets) asset.dispose();
    throw error;
  }
}

export function initLastCheckout(scene, world, config, options = {}, stock = null) {
  const root = new T.Group();
  root.name = "The Last Checkout";
  const materials = new Map();
  const surfaceCanvas = document.createElement("canvas");
  surfaceCanvas.width = surfaceCanvas.height = 128;
  const surfaceContext = surfaceCanvas.getContext("2d");
  surfaceContext.fillStyle = "#ffffff";
  surfaceContext.fillRect(0, 0, 128, 128);
  surfaceContext.fillStyle = "rgba(70, 52, 40, 0.06)";
  for (let i = 0; i < 900; i += 2) {
    surfaceContext.fillRect((i * 73.17) % 128, (i * 41.73) % 128, 1 + (i % 6 === 0 ? 2 : 1), 1);
  }
  surfaceContext.fillStyle = "rgba(255, 255, 255, 0.18)";
  for (let i = 1; i < 900; i += 2) {
    surfaceContext.fillRect((i * 73.17) % 128, (i * 41.73) % 128, 1, 1);
  }
  surfaceContext.strokeStyle = "rgba(70, 52, 40, 0.08)";
  for (let i = 0; i < 12; i += 1) {
    const x = (i * 37) % 128, y = (i * 53) % 128;
    surfaceContext.beginPath();
    surfaceContext.moveTo(x, y);
    surfaceContext.lineTo((x + 17 + i * 3) % 128, (y + 5) % 128);
    surfaceContext.stroke();
  }
  const surfaceMap = new T.CanvasTexture(surfaceCanvas);
  surfaceMap.colorSpace = T.SRGBColorSpace;
  surfaceMap.wrapS = surfaceMap.wrapT = T.RepeatWrapping;
  surfaceMap.repeat.set(3, 3);
  surfaceMap.anisotropy = 4;
  function material(color) {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.63, map: surfaceMap }));
    return materials.get(color);
  }
  // Reuse identical shapes such as the 64 lane lamps.
  const geometries = new Map();
  function boxGeometry(w, h, d) {
    const key = `${w},${h},${d}`;
    let geometry = geometries.get(key);
    if (!geometry) {
      geometry = new T.BoxGeometry(w, h, d);
      geometries.set(key, geometry);
    }
    return geometry;
  }
  function box(parent, x, y, z, w, h, d, color) {
    const mesh = new T.Mesh(boxGeometry(w, h, d), material(color));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const lampOff = material(0x53595a);
  const lampAmber = new T.MeshStandardMaterial({
    color: 0xce5e09, emissive: 0xe66a09, emissiveIntensity: 0.7,
  });
  const lampBright = new T.MeshStandardMaterial({
    color: 0xffd280, emissive: 0xff9d24, emissiveIntensity: 2.1,
  });
  // Keep both rows in lane space. Only the two lit batches change during a warning.
  function makeLamps(parent) {
    const positions = [];
    for (let step = 0; step < LAMPS_PER_SIDE; step++) {
      const z = LANE + LENGTH * (step + 0.5) / LAMPS_PER_SIDE;
      for (const side of [-1, 1]) positions.push(new T.Matrix4().makeTranslation(side * (LANE + .42), .030, z));
    }
    const geometry = boxGeometry(.36, .030, 1.30);
    const batches = [lampOff, lampAmber, lampBright].map(mat => {
      const lamps = new T.InstancedMesh(geometry, mat, positions.length);
      lamps.name = "checkout-lamps";
      positions.forEach((position, i) => lamps.setMatrixAt(i, position));
      // Use the bounds of the full row even when only a subset lights up.
      lamps.computeBoundingSphere();
      parent.add(lamps);
      return lamps;
    });
    const [off, amber, bright] = batches;
    let previous;
    function update(signal, head) {
      const step = signal ? Math.floor(head) % LAMPS_PER_SIDE : -1;
      if (step === previous) return;
      previous = step;
      off.visible = !signal;
      amber.visible = bright.visible = signal;
      if (!signal) return;
      amber.count = bright.count = 0;
      positions.forEach((position, i) => {
        const chase = T.MathUtils.euclideanModulo(step - Math.floor(i / 2), LAMPS_PER_SIDE);
        const batch = chase < 2 ? bright : amber;
        batch.setMatrixAt(batch.count++, position);
      });
      amber.instanceMatrix.needsUpdate = bright.instanceMatrix.needsUpdate = true;
    }
    return { update, dispose() { for (const batch of batches) batch.dispose(); } };
  }
  const footprint = [];
  const shape = new T.Shape();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    for (let j = 0; j <= 6; j++) {
      const angle = a + j * Math.PI / 12;
      const x = Math.sign(Math.cos(a + Math.PI / 4)) * (EDGE - CORNER_RADIUS)
        + CORNER_RADIUS * Math.cos(angle);
      const z = Math.sign(Math.sin(a + Math.PI / 4)) * (EDGE - CORNER_RADIUS)
        + CORNER_RADIUS * Math.sin(angle);
      if (!i && !j) shape.moveTo(x, -z); else shape.lineTo(x, -z);
      footprint.push(x, 0, z, x, -COUNTER_DEPTH, z);
    }
  }
  shape.closePath();
  const counter = new T.Mesh(
    new T.ExtrudeGeometry(shape, { depth: COUNTER_DEPTH, bevelEnabled: false }),
    material(0x4e9692),
  );
  counter.rotation.x = -Math.PI / 2;
  counter.position.y = -COUNTER_DEPTH;
  counter.receiveShadow = true;
  root.add(counter);
  const body = world?.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  // Use the same rim as the visible counter, with a welded, coplanar top.
  // The convex hull yielded unstable contact normals under parked round cuboids.
  const triangles = [];
  const topCenter = footprint.length / 3;
  const bottomCenter = topCenter + 1;
  for (let a = 0; a < topCenter; a += 2) {
    const b = (a + 2) % topCenter;
    triangles.push(topCenter, b, a, bottomCenter, a + 1, b + 1);
    triangles.push(a, b, b + 1, a, b + 1, a + 1);
  }
  footprint.push(0, 0, 0, 0, -COUNTER_DEPTH, 0);
  const collider = world?.createCollider(RAPIER.ColliderDesc.trimesh(
    new Float32Array(footprint), new Uint32Array(triangles),
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
  ).setFriction(config.cart.friction), body) ?? null;
  const art = buildCheckoutArt(root, shape, EDGE, LANE, options.detailedDeck, stock?.berry);
  const scanner = art.buildScanner(LANE * 2);
  // * The direction arrows live on hinged plates in the cream edge trim, never painted on the
  // * tread: a painted arrow points the old way while the rubber rolls it backwards, and the
  // * snap-over is half the machine's performance at a reversal.
  const plateTexture = (() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#22333c";
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = "#f5ce89";
    ctx.lineWidth = 7;
    ctx.strokeRect(4, 4, 120, 248);
    ctx.fillStyle = "#ffeec4";
    for (const top of [26, 132]) {
      ctx.beginPath();
      ctx.moveTo(64, top);
      ctx.lineTo(114, top + 92);
      ctx.lineTo(84, top + 92);
      ctx.lineTo(64, top + 50);
      ctx.lineTo(44, top + 92);
      ctx.lineTo(14, top + 92);
      ctx.closePath();
      ctx.fill();
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  })();
  const plateMaterial = new T.MeshStandardMaterial({
    map: plateTexture, side: T.DoubleSide, roughness: 0.52,
  });
  const plateGeometry = new T.PlaneGeometry(0.58, 1.5);
  // Symmetric hazard stripes stay legible from either approach. Keep the
  // direction arrows on the rails accurate until the belt actually reverses.
  const warningCanvas = document.createElement("canvas");
  warningCanvas.width = 512;
  warningCanvas.height = 64;
  const ink = warningCanvas.getContext("2d");
  ink.fillStyle = "#281d16";
  ink.fillRect(0, 0, 512, 64);
  ink.fillStyle = "#ffb326";
  for (let x = -32; x < 512; x += 64) {
    ink.beginPath();
    ink.moveTo(x, 4);
    ink.lineTo(x + 32, 4);
    ink.lineTo(x + 64, 60);
    ink.lineTo(x + 32, 60);
    ink.fill();
  }
  const warningMap = new T.CanvasTexture(warningCanvas);
  warningMap.colorSpace = T.SRGBColorSpace;
  warningMap.anisotropy = 4;
  const warningMaterial = new T.MeshBasicMaterial({ map: warningMap });
  const warningGeometry = new T.PlaneGeometry(LANE * 2 - 1.56, 1.1);
  const lanes = [];
  for (let i = 0; i < 4; i++) {
    const group = new T.Group();
    group.rotation.y = i * Math.PI / 2;
    root.add(group);
    const mid = LANE + LENGTH / 2;
    const belt = box(group, 0, 0.008, mid, LANE * 2, 0.016, LENGTH, 0x2d3942);
    belt.receiveShadow = true;
    for (const side of [-1, 1]) {
      box(group, side * (LANE - 0.30), 0.026, mid, 0.60, 0.030, LENGTH, 0xf5ce89).userData.rail = true;
    }
    const warnings = new T.Group();
    warnings.visible = false;
    group.add(warnings);
    for (const fraction of [0.15, 0.5, 0.85]) {
      const stripe = new T.Mesh(warningGeometry, warningMaterial);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 0.048, LANE + LENGTH * fraction);
      warnings.add(stripe);
    }
    const plates = [];
    for (const fraction of [0.30, 0.70]) {
      for (const side of [-1, 1]) {
        const plate = new T.Mesh(plateGeometry, plateMaterial);
        plate.position.set(side * (LANE - 0.30), 0.049, LANE + LENGTH * fraction);
        plate.rotation.x = -Math.PI / 2;
        group.add(plate);
        plates.push(plate);
      }
    }
    // * The amber row sits on the deck beside the belt, not on the tread, so the two inbound
    // * lanes still read when three carts are parked on the glass.
    const lamps = makeLamps(group);
    for (const side of [-1, 1]) {
      box(group, side * (LANE + 0.42), 0.010, mid, 0.52, 0.020, LENGTH, 0x39484c);
    }
    const chute = art.makeChute(group);
    lanes.push({ belt, lamps, plates, warnings, chute, mouth: 0, bagHitAt: -Infinity, outward: LANE_OUTWARD[i] });
  }
  // Cash register behind the back chute, with an illuminated sign and a mechanical bell.
  const registerZ = -EDGE - 13;
  art.buildRegister(registerZ);
  if (world) addCheckoutBumpers(world, body, lanes, registerZ);
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 1024;
  signCanvas.height = 288;
  const signContext = signCanvas.getContext("2d");
  const signBg = signContext.createLinearGradient(0, 0, 0, 288);
  signBg.addColorStop(0, "#4c1020");
  signBg.addColorStop(0.5, "#7d1930");
  signBg.addColorStop(1, "#3d0c19");
  signContext.fillStyle = signBg;
  signContext.fillRect(0, 0, 1024, 288);
  signContext.strokeStyle = "#d99e44";
  signContext.lineWidth = 10;
  signContext.strokeRect(5, 5, 1014, 278);
  signContext.strokeStyle = "#ffe094";
  signContext.lineWidth = 3;
  signContext.strokeRect(16, 16, 992, 256);
  // Split-flap backing card behind the backlit FINAL SALE lettering.
  signContext.fillStyle = "#190a10";
  signContext.fillRect(36, 36, 952, 216);
  signContext.fillStyle = "#5c1425";
  signContext.fillRect(42, 42, 940, 100);
  signContext.fillStyle = "#480f1d";
  signContext.fillRect(42, 146, 940, 100);
  signContext.font = "bold 126px Georgia, serif";
  signContext.textAlign = "center";
  signContext.textBaseline = "middle";
  signContext.fillStyle = "rgba(0,0,0,0.45)";
  signContext.fillText("FINAL SALE", 514, 152, 900);
  signContext.fillStyle = "#ffd16b";
  signContext.fillText("FINAL SALE", 512, 148, 900);
  // Mechanical split hinge bar & brass corner rivets.
  signContext.fillStyle = "#12060a";
  signContext.fillRect(38, 141, 948, 6);
  for (const rx of [56, 968]) {
    for (const ry of [56, 232]) {
      signContext.fillStyle = "#f2c468";
      signContext.beginPath();
      signContext.arc(rx, ry, 7, 0, Math.PI * 2);
      signContext.fill();
    }
  }
  const signTexture = new T.CanvasTexture(signCanvas);
  signTexture.colorSpace = T.SRGBColorSpace;
  signTexture.anisotropy = 4;
  const signMaterial = new T.MeshBasicMaterial({
    map: signTexture, transparent: true, depthWrite: false, toneMapped: false,
  });
  const sign = new T.Mesh(new T.PlaneGeometry(11.54, 3.35), signMaterial);
  sign.position.set(-3, 8.35, registerZ + 1.4);
  sign.name = "checkout-final-sale";
  sign.renderOrder = 2;
  root.add(sign);
  const bell = new T.Group();
  bell.position.set(5.4, 5.7, registerZ + .9);
  root.add(bell);
  const bellCanvas = document.createElement("canvas");
  bellCanvas.width = 256;
  bellCanvas.height = 128;
  const bellCtx = bellCanvas.getContext("2d");
  const bellGrad = bellCtx.createLinearGradient(0, 0, 0, 128);
  bellGrad.addColorStop(0, "#d0983d");
  bellGrad.addColorStop(0.28, "#f3c564");
  bellGrad.addColorStop(0.58, "#ffe08c");
  bellGrad.addColorStop(0.84, "#dfb052");
  bellGrad.addColorStop(1, "#be8834");
  bellCtx.fillStyle = bellGrad;
  bellCtx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 360; i++) {
    bellCtx.fillStyle = i % 2 ? "rgba(255,250,224,0.12)" : "rgba(112,70,22,0.10)";
    bellCtx.fillRect((i * 53.7) % 256, (i * 19.3) % 128, 24 + (i % 52), 1);
  }
  const bellTexture = new T.CanvasTexture(bellCanvas);
  bellTexture.colorSpace = T.SRGBColorSpace;
  bellTexture.wrapS = bellTexture.wrapT = T.RepeatWrapping;
  const brass = new T.MeshStandardMaterial({
    color: 0xffffff, map: bellTexture, metalness: 0.74, roughness: 0.24,
  });
  const dome = new T.Mesh(new T.LatheGeometry([
    new T.Vector2(0, 1.9), new T.Vector2(0.43, 1.88), new T.Vector2(0.84, 1.7),
    new T.Vector2(1.17, 1.37), new T.Vector2(1.33, 0.84), new T.Vector2(1.42, 0.27),
    new T.Vector2(1.64, 0.12), new T.Vector2(1.64, 0), new T.Vector2(0, 0),
  ].reverse(), 32), brass);
  const bellFinial = new T.Mesh(new T.CylinderGeometry(0.18, 0.26, 0.22, 12), brass);
  bellFinial.position.y = 1.96;
  dome.add(bellFinial);
  bell.add(dome);
  const striker = new T.Group();
  striker.position.set(2.85, 1.2, 0);
  bell.add(striker);
  const strikerRod = new T.Mesh(new T.CylinderGeometry(0.065, 0.09, 1.34, 10), material(0x2d3f48));
  strikerRod.rotation.z = Math.PI / 2;
  strikerRod.position.set(-0.67, 0, 0);
  striker.add(strikerRod);
  const strikerHead = new T.Mesh(new T.SphereGeometry(0.28, 12, 10), brass);
  strikerHead.scale.set(0.85, 1.15, 1.0);
  strikerHead.position.set(-1.35, 0, 0);
  striker.add(strikerHead);
  const light = new T.HemisphereLight(0xbadeff, 0x708ab2, 0.83);
  root.add(light);
  const sun = new T.DirectionalLight(0xffce88, 2.65);
  sun.position.set(-17, 18, 12);
  root.add(sun);
  const shadows = arenaShadows("lastCheckout", sun, options);
  const day = sun.color.clone(), closing = new T.Color(0xff9044);
  const sky = light.color.clone(), dusk = new T.Color(0x949cff);
  const previousHole = config.record.centerHole;
  const { spawnAngleOffset, spawnRingRadius } = config.cart;
  config.record.centerHole = {enabled: false};
  config.cart.spawnAngleOffset = Math.PI / 4;
  config.cart.spawnRingRadius = SPAWN_RING_RADIUS;
  const previousBackground = scene.background;
  scene.background = new T.Color(0x94becb);
  scene.add(root);
  const finish = finishCheckout(root, lanes, getWebGpuTsl(), stock?.depot);
  const scanLight = finish.economy ? null : new T.PointLight(0xff5340, 6, 9, 2);
  if (scanLight) root.add(scanLight);
  let warnedDirection = 0;
  let lastReversalMs = -1;
  let motorId = null;
  // * One phase solve per distinct round second. `update` asks for it once a frame and
  // * `applySurfaceMotion` asks once per cart per physics step — solving it per cart was an
  // * object literal per cart per step on the hottest path in the level.
  const roundDurationMs = () => config?.round?.durationMs ?? CONFIG.round?.durationMs ?? ROUND_DURATION_MS;
  const hostClockOffsetMs = () => (options.isHost?.() === true ? 0 : (options.getHostClockOffsetMs?.() ?? 0));
  function elapsed(nowRoundClockMs) {
    return resolveCheckoutRoundSeconds(
      gameStore.getState().roundStartedAtMs,
      Number.isFinite(nowRoundClockMs) ? nowRoundClockMs : getRoundClockNowMs(),
      hostClockOffsetMs(),
    );
  }
  let phaseSeconds = Number.NaN;
  let phaseDurationMs = Number.NaN;
  let phaseState = checkoutPhase(0, roundDurationMs());
  function phaseAt(seconds) {
    const duration = roundDurationMs();
    if (seconds !== phaseSeconds || duration !== phaseDurationMs) {
      phaseSeconds = seconds;
      phaseDurationMs = duration;
      phaseState = checkoutPhase(seconds, duration);
    }
    return phaseState;
  }
  const contactNormal = new T.Vector3();
  const impulseVector = { x: 0, y: 0, z: 0 };
  const supportedLane = new WeakMap();
  const surfaceVelocity = new T.Vector3();
  const plannedVelocity = new T.Vector3();
  const previousFallPoses = new Map();
  let wasRunning = false;
  let beltDirection = 0;
  function onCheckoutKo({ attackerSlotIndex, victimSlotIndex, wasCritical }) {
    const attackerLabel = Number.isInteger(attackerSlotIndex) ? "P" + (attackerSlotIndex + 1) : "?";
    const name = (Number.isInteger(attackerSlotIndex) && options.getCartName?.(attackerSlotIndex)) || attackerLabel;
    const action = wasCritical ? "CRIT" : "KO";
    const victimLabel = Number.isInteger(victimSlotIndex) ? "P" + (victimSlotIndex + 1) : "?";
    art.ringUp(name.slice(0, 10) + " " + action + " " + victimLabel, performance.now());
  }
  scene.addEventListener("checkout-ko", onCheckoutKo);
  function trackBagDrops(now) {
    for (const cart of options.getCarts?.() ?? []) {
      if (!cart?.body || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) continue;
      const p = cart.body.translation();
      const previous = previousFallPoses.get(cart.slotIndex);
      previousFallPoses.set(cart.slotIndex, p);
      if (!previous || previous.y <= BAG_MOUTH_Y || p.y > BAG_MOUTH_Y) continue;
      const t = (BAG_MOUTH_Y - previous.y) / (p.y - previous.y);
      const x = T.MathUtils.lerp(previous.x, p.x, t);
      const z = T.MathUtils.lerp(previous.z, p.z, t);
      const side = Math.abs(x) > Math.abs(z);
      const across = side ? z : x;
      const outward = side ? x : z;
      if (Math.abs(across) > LANE + 0.25 || Math.abs(outward) < EDGE || Math.abs(outward) > EDGE + 7.5) continue;
      const index = side ? (x > 0 ? 1 : 3) : (z > 0 ? 0 : 2);
      lanes[index].bagHitAt = now;
      art.ringUp(options.getCartName?.(cart.slotIndex) ?? `P${cart.slotIndex + 1}`, now);
      playCheckoutBag(options.getBagGain?.(x, z) ?? 1);
    }
  }

  // * The read line under the glass flares when a cart crosses it at speed. Presentation only:
  // * nothing in the sim reads this, and the audible chirp stays reserved for ring-outs.
  let scannerFlash = 0;
  let lastUpdateNow = null;
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  function trackScannerPass(now, dt) {
    let target = 0;
    for (const cart of options.getCarts?.() ?? []) {
      if (!cart?.body || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) continue;
      const p = cart.body.translation();
      if (Math.abs(p.x) > LANE || Math.abs(p.z) > LANE) continue;
      const v = cart.body.linvel();
      target = Math.max(target, Math.min(1, Math.hypot(v.x, v.z) / 9));
    }
    const flashRate = target > scannerFlash ? SCANNER_RISE_DAMP_RATE : SCANNER_FALL_DAMP_RATE;
    scannerFlash += (target - scannerFlash) * (1 - Math.exp(-flashRate * dt));
    scanner.beam.material.color.setRGB(1, 0.35 + scannerFlash * 0.5, 0.33 + scannerFlash * 0.42);
    const { koT, accentColor, suddenDeath } = sampleArenaReactive(now);
    const flash = motion?.matches || settingsStore.getState().impactFlashesEnabled === false ? 0 : koT;
    if (suddenDeath) scanner.beam.material.color.setRGB(1, 0.08, 0.22);
    scanner.beam.material.color.lerp(accentColor, flash * 0.7);
    scanner.glow.material.opacity = Math.max(scannerFlash * 0.5, flash * 0.65, suddenDeath ? 0.32 : 0);
  }

  function update() {
    const round = gameStore.getState();
    const running = round.roundPhase === RoundPhase.RUNNING;
    const now = performance.now();
    const dt = lastUpdateNow == null ? 0 : Math.min(0.1, Math.max(0, (now - lastUpdateNow) / 1000));
    lastUpdateNow = now;
    const seconds = running ? elapsed() : 0;
    const phase = phaseAt(seconds);
    setBeltMotion(running ? phase.speed : 0, laneAt, LANE_OUTWARD);
    shadows.update();
    finish.frame(phase.offset, now, options.getCarts?.() ?? [], round.lastHitBy, running);
    if (running && !wasRunning) {
      previousFallPoses.clear();
      art.resetReceipt();
      for (const lane of lanes) lane.bagHitAt = -Infinity;
      scannerFlash = 0;
      scanner.glow.material.opacity = 0;
      scanner.beam.material.color.setRGB(1, 0.35, 0.33);
    }
    if (running && wasRunning && beltDirection !== phase.direction) {
      showArenaPulse(scene, 0, 0, 0, 0xffaa31);
      art.ringUp("BELTS REVERSED", now);
    }
    beltDirection = phase.direction;
    wasRunning = running;
    if (running) {
      trackBagDrops(now);
      trackScannerPass(now, dt);
    }
    art.update(now, motion?.matches);
    // One gradual shift for the whole closing period, independent of belt flips.
    const closingMix = phase.endgame
      ? T.MathUtils.smoothstep(seconds - finalSaleStartSeconds(roundDurationMs()), 0, 3) : 0;
    sun.color.lerpColors(day, closing, closingMix);
    light.color.lerpColors(sky, dusk, closingMix);
    brass.emissive.setRGB(.55 * closingMix, .17 * closingMix, .015 * closingMix);
    scanner.beam.position.z = Math.sin(seconds * 1.35) * (LANE - 0.9);
    scanner.glow.position.z = scanner.beam.position.z;
    if (scanLight) {
      scanLight.position.set(0, 1.6, scanner.beam.position.z);
      scanLight.intensity = 6 + scanner.glow.material.opacity * 13;
    }
    const warningTime = WARNING_SECONDS - phase.remaining;
    if (warningTime < 0) {
      warnedDirection = 0;
    } else if (warnedDirection !== phase.direction) {
      warnedDirection = phase.direction;
      if (warningTime < 0.45) playCheckoutBell();
    }
    // Gear slam brakes for one second before the clunk. Use the same clock as
    // the tread, including Final Sale. Skip stale starts after a stall or late join.
    if (!running) {
      if (motorId != null) stopSfx("beltReverse", motorId);
      motorId = null;
      lastReversalMs = -1;
    } else if (!options.menuPreview && phase.remaining <= 1 && phase.remaining > .8) {
      const reversalMs = Math.round((seconds + phase.remaining) * 1000);
      if (lastReversalMs !== reversalMs) {
        lastReversalMs = reversalMs;
        motorId = playSfx("beltReverse", undefined, { volume: .84 });
      }
    }
    // Strike at the start of the warning, then spring back as the bell rings.
    const strike = Math.max(0, 1 - warningTime / 0.4);
    striker.rotation.z = warningTime >= 0 ? -0.26 + strike * 0.62 : -0.26;
    dome.rotation.z = warningTime >= 0 ? Math.sin(warningTime * 42) * strike * 0.075 : 0;
    lanes.forEach(lane => {
      const shift = phase.offset * lane.outward;
      const pointsOutward = phase.direction * lane.outward > 0;
      const arrowRotation = pointsOutward ? Math.PI : 0;
      const rollIn = seconds >= 15
        ? 1 - T.MathUtils.smoothstep(phase.age, 0, ARROW_FLIP_HALF_SECONDS) : 0;
      const rollOut = 1 - T.MathUtils.smoothstep(phase.remaining, 0, ARROW_FLIP_HALF_SECONDS);
      const fold = (rollOut - rollIn) * Math.PI / 2;
      for (const plate of lane.plates) plate.rotation.x = -Math.PI / 2 + arrowRotation + fold;
      const signal = warningTime >= 0 && !pointsOutward;
      lane.warnings.visible = signal;
      const head = warningTime * LAMPS_PER_SIDE * 2 / WARNING_SECONDS;
      lane.lamps.update(signal, head);
      const { bag, dust, roller, mouthLight } = lane.chute;
      roller.rotation.x = shift / 0.68;
      // * Only the lane the machine is feeding into a bag lights its mouth: that is the one
      // * cue that sits where the danger is, and it is readable with the sound off.
      const mouthTarget = pointsOutward ? 1 : .16;
      lane.mouth += (mouthTarget - lane.mouth) * (1 - Math.exp(-MOUTH_DAMP_RATE * dt));
      mouthLight.material.opacity = lane.mouth;
      const pop = Math.min(1, (now - lane.bagHitAt) / 570);
      const bounce = Math.sin(pop * Math.PI * 2.3) * (1 - pop) * Math.exp(-2 * pop);
      bag.scale.set(1 + bounce * 0.17, 1 - bounce * 0.15, 1 + bounce * 0.22);
      dust.visible = pop < 1 && !motion?.matches;
      if (dust.visible) dust.children.forEach((piece, i) => {
        const angle = i * 2.399;
        const spread = pop * (2.3 + i % 4 * 0.35);
        piece.position.set(Math.cos(angle) * spread, 15 * pop - 17 * pop * pop, Math.sin(angle) * spread);
        piece.rotation.z = i + pop * 7;
        piece.scale.setScalar(1 - pop * 0.8);
      });
    });
    sign.visible = phase.endgame;
    // Keep the backing opaque so the scrolling numbers never bleed through.
    signMaterial.color.setScalar(motion?.matches || settingsStore.getState().impactFlashesEnabled === false
      ? 1 : .91 + .09 * Math.cos((seconds - finalSaleStartSeconds(roundDurationMs())) * Math.PI * 2));
  }
  update();

  function laneAt(x, z) {
    const absX = Math.abs(x), absZ = Math.abs(z);
    if ((absX <= LANE) === (absZ <= LANE)) return -1;
    return absX > LANE ? (x > 0 ? 1 : 3) : (z > 0 ? 0 : 2);
  }

  function laneSpeed(index, nowRoundClockMs) {
    return checkoutLaneVelocity(elapsed(nowRoundClockMs), index, roundDurationMs());
  }

  function isGroundedOnDeck(cart) {
    if (!collider || !cart?.collider) return false;
    let grounded = false;
    world.contactPair(cart.collider, collider, manifold => {
      if (grounded || manifold.numContacts() === 0 || Math.abs(manifold.normal(contactNormal).y) <= 0.7) return;
      // Trimeshes can retain the live contact points after the solver-contact
      // list is emptied. Only accept contacts touching the deck.
      for (let i = 0; i < manifold.numContacts(); i++) {
        if (manifold.contactDist(i) <= 0.01) {
          grounded = true;
          break;
        }
      }
    });
    return grounded;
  }

  /** Velocity of the belt at a spot, at any moment of the round. */
  function floorVelocity(x, z, nowRoundClockMs) {
    const lane = laneAt(x, z);
    if (lane === -1 || gameStore.getState().roundPhase !== RoundPhase.RUNNING) return null;
    const speed = laneSpeed(lane, nowRoundClockMs);
    return plannedVelocity.set(
      lane === 1 ? speed : lane === 3 ? -speed : 0, 0,
      lane === 0 ? speed : lane === 2 ? -speed : 0,
    );
  }

  function getSurfaceVelocity(cart, position, verticalSpeed, nowRoundClockMs) {
    if (verticalSpeed > 1.5 || gameStore.getState().roundPhase !== RoundPhase.RUNNING) return null;
    const lane = laneAt(position.x, position.z);
    if (lane === -1) return null;
    let supported = supportedLane.get(cart);
    if (supported !== lane) {
      if (!cart?.collider || !(position.y > 0) || !isGroundedOnDeck(cart)) return null;
      supported = lane;
      supportedLane.set(cart, lane);
    }
    const speed = laneSpeed(lane, nowRoundClockMs);
    return surfaceVelocity.set(
      lane === 1 ? speed : lane === 3 ? -speed : 0, 0,
      lane === 0 ? speed : lane === 2 ? -speed : 0,
    );
  }

  function applySurfaceMotion(cart, dt, nowRoundClockMs) {
    if (!cart) return;
    supportedLane.delete(cart);
    if (!cart.body || !cart.collider || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return;
    const position = cart.body.translation();
    if (position.y < 0) {
      // It can also come to rest nose-down on the bag's lip. Drop it in.
      shedFromDeckSide(cart.body, position, EDGE, dt);
      return;
    }
    const lane = laneAt(position.x, position.z);
    if (lane === -1 || position.y <= 0) return;
    const velocity = cart.body.linvel();
    if (velocity.y > 1.5) return;
    if (!isGroundedOnDeck(cart)) return;
    supportedLane.set(cart, lane);
    const axis = lane % 2 ? "x" : "z";
    const speed = Math.sign(position[axis]) * laneSpeed(lane, nowRoundClockMs);
    const direction = Math.sign(speed);
    const along = velocity[axis] * direction;
    const dv = Math.max(0, Math.min(Math.abs(speed) - along, BELT_GRIP * Math.abs(speed) * dt));
    if (dv === 0) return;
    const impulse = dv * direction * cart.body.mass();
    impulseVector.x = axis === "x" ? impulse : 0;
    impulseVector.y = 0;
    impulseVector.z = axis === "z" ? impulse : 0;
    cart.body.applyImpulse(impulseVector, true);
  }
  return {recordMesh: new T.Object3D(), recordCollider: collider, recordColliderHandles: collider ? [collider.handle] : [],
    applyQualityTier(knobs) {
      finish.applyQualityTier(knobs);
      shadows.applyQualityTier(knobs);
      // Pull the sun back along the same axis so the near corner stays in front of the map.
      sun.position.set(-17, 18, 12).multiplyScalar(sun.castShadow ? 3 : 1);
    },
    pitInnerRadius: 0, aiHazards: {isSquareArena: true, arenaHalf: EDGE, isOnSurface: isOnCheckoutDeck, applySurfaceMotion, getSurfaceVelocity, floorVelocity}, update,
    dispose() {
      stopSfx("beltReverse", motorId);
      config.record.centerHole = previousHole;
      config.cart.spawnAngleOffset = spawnAngleOffset;
      config.cart.spawnRingRadius = spawnRingRadius;
      scene.background = previousBackground;
      scene.remove(root);
      scene.removeEventListener("checkout-ko", onCheckoutKo);
      shadows.dispose();
      finish.dispose();
      // Detach the templates' users before the arena-wide disposal traversal.
      stock?.berry?.removeFromParent();
      for (const asset of stock?.assets ?? []) {
        asset.removeFromParent?.();
        asset.dispose();
      }
      for (const lane of lanes) lane.lamps.dispose();
      // * Cached box geometries are shared by dozens of meshes, so dispose the unique set
      // * (traverse alone would fire dispose() on the same geometry many times).
      const disposable = new Set(geometries.values());
      const disposableMaterials = new Set([...materials.values(), lampAmber, lampBright]);
      root.traverse(child => {
        if (!(child instanceof T.Mesh)) return;
        disposable.add(child.geometry);
        disposableMaterials.add(child.material);
      });
      for (const geometry of disposable) geometry.dispose();
      for (const mat of disposableMaterials) mat.dispose();
      surfaceMap.dispose();
      signTexture.dispose();
      bellTexture.dispose();
      plateTexture.dispose();
      warningMap.dispose();
      art.disposeTextures();
      world?.removeRigidBody(body);
    }};
}
