// One rig shared by Gary's on-floor promotion and his promotion scene.
// Fit to the actor's cart root. The boss scales the entire vehicle together.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const steel = 0x7e9fac, gold = 0xffb523, shell = 0x08634c, dark = 0x17232e;
const frost = 0x7cfaff, white = 0xfaf4d5, amber = 0xff7500;
const bananaYellow = 0xffda21, bananaTip = 0x61401d, tieBlack = 0x15181e;
const crackDark = 0x101820, crackCyan = 0x8efcff;

const DEG2RAD = Math.PI / 180;
const REDUCED_MOTION_PITCH_FACTOR = 0.35;
const CRACK_Z_OFFSET = -0.004;

// Frozen read-only preset table shared by the visual rig, isolated preview, and Codex integration.
export const GARY_PHASE_VISUAL_CONFIG = Object.freeze({
  1: Object.freeze({
    phase: 1,
    name: "Employee Orientation",
    scale: 1.32,
    transitionDuration: 0.55,
    tieAngleDeg: 0,
    tieAngleRad: 0,
    tieDropY: 0,
    tieSwingAmpDeg: 0,
    tieSwingAmpRad: 0,
    glassesDropY: 0,
    glassesTiltXDeg: 0,
    glassesTiltZDeg: 0,
    crackedLeftLens: false,
    crackOffsetZ: CRACK_Z_OFFSET,
    bananaLayout: "neat",
    cratesVisible: false,
    crateCount: 0,
    transporterDeployed: false,
    ventEruption: false,
    beaconSpeed: 0,
    accelPitchDeg: 2.0,
    brakePitchDeg: -3.5,
  }),
  2: Object.freeze({
    phase: 2,
    name: "Management Intervention",
    scale: 1.56,
    transitionDuration: 0.55,
    tieAngleDeg: 11,
    tieAngleRad: 11 * DEG2RAD,
    tieDropY: -0.04,
    tieSwingAmpDeg: 6,
    tieSwingAmpRad: 6 * DEG2RAD,
    glassesDropY: -0.02,
    glassesTiltXDeg: 2,
    glassesTiltZDeg: -1,
    crackedLeftLens: false,
    crackOffsetZ: CRACK_Z_OFFSET,
    bananaLayout: "shifted",
    cratesVisible: true,
    crateCount: 2,
    transporterDeployed: false,
    ventEruption: false,
    beaconSpeed: 0,
    accelPitchDeg: 4.0,
    brakePitchDeg: -5.5,
  }),
  3: Object.freeze({
    phase: 3,
    name: "Hostile Work Environment",
    scale: 1.82,
    transitionDuration: 0.55,
    tieAngleDeg: -31,
    tieAngleRad: -31 * DEG2RAD,
    tieDropY: -0.06,
    tieSwingAmpDeg: 14,
    tieSwingAmpRad: 14 * DEG2RAD,
    glassesDropY: -0.04,
    glassesTiltXDeg: 4,
    glassesTiltZDeg: -5,
    crackedLeftLens: true,
    crackOffsetZ: CRACK_Z_OFFSET,
    bananaLayout: "scattered",
    cratesVisible: false,
    crateCount: 0,
    transporterDeployed: true,
    ventEruption: true,
    beaconSpeed: 10.5,
    accelPitchDeg: 6.5,
    brakePitchDeg: -8.0,
  }),
});

function normalizeGaryPhase(phase) {
  const p = Math.round(Number(phase) || 1);
  return p <= 1 ? 1 : p === 2 ? 2 : 3;
}

export function getGaryPhaseVisualConfig(phase) {
  return GARY_PHASE_VISUAL_CONFIG[normalizeGaryPhase(phase)];
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

export function getGaryPromotionScale(fight, steadyCamera) {
  const { transitionDuration } = GARY_PHASE_VISUAL_CONFIG[1];
  return getGaryPhaseScale(fight.phase, (fight.time - fight.phaseStart) / transitionDuration,
    null, fight.reducedMotion || steadyCamera);
}

export function getGaryPhaseScale(phase, progress = 1, fromPhase = null, reducedMotion = false) {
  const targetPhase = normalizeGaryPhase(phase);
  const targetScale = GARY_PHASE_VISUAL_CONFIG[targetPhase].scale;
  if (reducedMotion || progress >= 1) return targetScale;
  const startPhase = fromPhase == null ? Math.max(1, targetPhase - 1) : normalizeGaryPhase(fromPhase);
  if (startPhase === targetPhase) return targetScale;
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  const eased = easeOutBack(t);
  return THREE.MathUtils.lerp(GARY_PHASE_VISUAL_CONFIG[startPhase].scale, targetScale, eased);
}

/**
 * Computes damped accel/brake pitch in radians.
 * Positive input = acceleration (nose pitches up, +6.5° max in Phase 3).
 * Negative input = braking (nose dives down, -8.0° max in Phase 3).
 */
export function computeGaryPitchRad(accelInput = 0, phase = 3, reducedMotion = false, prevPitchRad = 0, dt = 0.016) {
  const cfg = getGaryPhaseVisualConfig(phase);
  const clamped = THREE.MathUtils.clamp(Number(accelInput) || 0, -1, 1);
  const limitDeg = clamped >= 0 ? cfg.accelPitchDeg : cfg.brakePitchDeg;
  const motionScale = reducedMotion ? REDUCED_MOTION_PITCH_FACTOR : 1;
  const targetRad = Math.abs(clamped) * limitDeg * motionScale * DEG2RAD;
  const safeDt = THREE.MathUtils.clamp(Number(dt) || 0, 0, 0.25);
  if (safeDt === 0) return prevPitchRad;
  const damping = reducedMotion ? 10 : 7.5;
  const alpha = 1 - Math.exp(-damping * safeDt);
  return prevPitchRad + (targetRad - prevPitchRad) * alpha;
}

// Reusable scratch colors to avoid per-frame allocations.
const _colorFrost = new THREE.Color(frost);
const _colorAmber = new THREE.Color(amber);
const _colorFlash = new THREE.Color(gold);
const _colorBlack = new THREE.Color(0x000000);
const _scratchColor = new THREE.Color();

function paintedParts() {
  const parts = [];
  function paint(shape, rgb, x, y, z, rx = 0, ry = 0, rz = 0) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const count = geo.attributes.position.count;
    const color = new THREE.Color(rgb);
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(data, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(data, 3));
    parts.push(geo);
  }
  return {
    box(rgb, x, y, z, w, h, d, r = 0, rz = 0, rx = 0, ry = 0) {
      paint(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d), rgb, x, y, z, rx, ry, rz);
    },
    tube(rgb, x, y, z, radius, length, rx = 0, rz = 0, ry = 0) {
      paint(new THREE.CylinderGeometry(radius, radius, length, 16), rgb, x, y, z, rx, ry, rz);
    },
    finish(name, parent, material) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      for (const g of parts) g.dispose();
      parts.length = 0;
      mesh.name = name;
      parent.add(mesh);
      return mesh;
    },
  };
}

function disposeRig(group) {
  group.removeFromParent();
  const materials = new Set();
  group.traverse(node => {
    if (node instanceof THREE.Mesh) {
      node.geometry.dispose();
      materials.add(node.material);
    }
  });
  for (const m of materials) m.dispose();
}

export function createGaryTransporter() {
  const group = new THREE.Group();
  group.name = "Acting Regional Manager";
  const kit = paintedParts();
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .4, roughness: .46 });
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const frostLineMat = new THREE.MeshBasicMaterial({ color: frost, toneMapped: false });
  const { box, tube, finish } = kit;
  const launchers = [];
  const across = Math.PI / 2;

  // The tie gets an uninterrupted view over the front fork.
  for (const side of [-1, 1]) {
    const x = side * .96;
    box(shell, x,-.47,.07, .55,.41,2.67,.075);
    box(gold, x,-.3,.07, .59,.08,2.68,.033);
    box(dark, x,-.49,-1.28, .47,.24,.08,.024);
    for (let i=-1; i<=1; i++) box(gold,x+i*.128,-.49,-1.331,.065,.218,.024,0,-.35);
    for (const z of [-.86, .9]) {
      tube(dark, x,-.846,z,.327,.538,0,across);
      tube(steel, 1.235*side,-.846,z,.222,.046,0,across);
      tube(gold, 1.266*side,-.846,z,.134,.032,0,across);
      tube(dark, 1.284*side,-.846,z,.071,.021,0,across);
      tube(steel, x,-.316,z,.078,.574);
      tube(shell, x,-.13,z,.109,.203);
    }
    // Refrigeration risers and fin stacks.
    tube(steel, x,.39,.987,.146,1.53);
    for (let i=0;i<5;i++) tube(dark,x,.428+i*.143,.987,.175,.057);
    tube(frost,x,.204,.987,.155,.225);
    tube(gold,x,1.19,.987,.176,.111);
    box(steel,x,.11,.51,.285,.29,.863,.059);

    finish("Cold chain " + side, group, body);
    // Pivot about the trunnion. A gold sleeve and black bore frame the banana.
    tube(shell,0,0,-.24,.24,1.22,across);
    tube(dark,0,0,-.867,.252,.196,across);
    tube(gold,0,0,-.973,.245,.061,across);
    tube(dark,0,0,-1.008,.179,.033,across);
    tube(0xffdf40,0,0,-1.104,.116,.18,across);
    tube(0x61401d,0,0,-1.207,.041,.041,across);
    for (let i=0;i<4;i++) tube(steel,0,0,-.286+i*.115,.255,.043,across);
    const launcher = finish("Banana launcher " + side, group, body);
    launcher.position.set(x,.224,-.218);
    launchers.push(launcher);
  }
  box(shell,0,-.44,1.232,2.17,.43,.252,.052);
  box(dark,0,-.425,1.375,1.87,.243,.061);
  for (let i=-5;i<=5;i++) box(steel,i*.137,-.427,1.419,.064,.216,.036,0,.3);
  for (const s of [-1,1]) {
    box(0xe73d42,s*1.023,-.435,1.396,.152,.263,.049,.015);
    tube(steel,s*.977,.93,1.031,.076,.639);
  }
  tube(steel,.977,1.49,1.031,.047,.603);
  tube(dark,.977,1.772,1.031,.173,.073);
  finish("Hydraulic frame",group,body);
  for (const s of [-1,1]) {
    box(white,s*.96,-.265,-1.297,.259,.073,.051);
  }
  finish("Headlamps",group,lit);

  // Separate material for frost lines so Phase 3 vulnerable state shifts cyan -> amber cleanly.
  for (const s of [-1,1]) {
    box(frost,s*1.241,-.459,.04,.02,.068,2.282);
  }
  const frostLines = finish("Frost lines",group,frostLineMat);

  tube(amber,0,0,0,.138,.216);
  box(white,0,0,-.13,.107,.137,.036);
  const beacon = finish("Safety first",group,lit);
  beacon.position.set(.977,1.899,1.031);

  // Pre-allocated riser frost plumes for Phase 3 vent eruptions (zero per-frame allocations).
  const plumeMat = new THREE.MeshBasicMaterial({
    color: frost,
    toneMapped: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plumeGeo = new THREE.CylinderGeometry(0.28, 0.14, 1, 16, 1, true);
  const plumes = [];
  for (const side of [-1, 1]) {
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.name = "Riser plume " + side;
    plume.position.set(side * 0.96, 1.24, 0.987);
    plume.visible = false;
    group.add(plume);
    plumes.push(plume);
  }

  let pitchRad = 0;

  return {
    group,
    frostLines,
    plumes,
    beacon,
    update(elapsedSeconds, deployment = 1, reducedMotion = false, options = {}) {
      const d = reducedMotion ? (deployment > 0 ? 1 : 0) : THREE.MathUtils.smoothstep(deployment, 0, 1);
      group.visible = deployment > 0;
      group.scale.set(.64 + .36*d, .51 + .49*d, .88 + .12*d);
      group.position.y = -1.18 * (1 - group.scale.y);
      for (const launcher of launchers) launcher.rotation.x = (1 - d) * 1.34 + .061;

      const vulnerable = Boolean(options?.vulnerable);
      const phase = options?.phase;
      const defaultSpeed = phase != null ? getGaryPhaseVisualConfig(phase).beaconSpeed : 6;
      const beaconSpeed = options?.beaconSpeed ?? defaultSpeed;
      beacon.rotation.y = reducedMotion ? 0 : elapsedSeconds * (vulnerable ? Math.max(beaconSpeed, 10.5) : beaconSpeed);

      // Frost-to-amber vulnerable rim state (static amber under reducedMotion to avoid strobing).
      if (vulnerable) {
        const mix = reducedMotion || options.impactFlashesEnabled === false ? 1 : 0.5 + 0.5 * Math.sin(elapsedSeconds * 11);
        _scratchColor.lerpColors(_colorFrost, _colorAmber, mix);
        frostLineMat.color.copy(_scratchColor);
      } else {
        frostLineMat.color.copy(_colorFrost);
      }

      // Riser vent plumes during Phase 3 eruption.
      const ventBursting = Boolean(options?.ventBursting);
      const ventProgress = THREE.MathUtils.clamp(Number(options?.ventProgress) || 0, 0, 1);
      const showPlumes = group.visible && (ventBursting || vulnerable);
      for (const plume of plumes) plume.visible = showPlumes;
      if (showPlumes) {
        const height = ventBursting
          ? (reducedMotion ? 1.2 : 0.4 + 2.4 * Math.sin(ventProgress * Math.PI))
          : (reducedMotion ? 0.45 : 0.35 + 0.2 * Math.sin(elapsedSeconds * 7));
        plumeMat.color.copy(vulnerable ? _colorAmber : _colorFrost);
        plumeMat.opacity = ventBursting
          ? (reducedMotion ? 0.38 : 0.55 * (1 - ventProgress * 0.7))
          : (reducedMotion ? 0.22 : 0.26);
        for (const plume of plumes) {
          plume.scale.set(1, height, 1);
          plume.position.y = 1.24 + height * 0.5;
        }
      }

      // Optional damped accel/brake pitch offset on visual child (default 0 for backward compat).
      if (options?.accelPitchInput !== undefined) {
        pitchRad = computeGaryPitchRad(
          options.accelPitchInput,
          phase ?? 3,
          reducedMotion,
          pitchRad,
          options?.dt ?? 0.016
        );
        group.rotation.x = pitchRad;
      } else {
        pitchRad = 0;
        group.rotation.x = 0;
      }
    },
    dispose() {
      disposeRig(group);
    },
  };
}


// A pair of slatted crates. Remove one entire side at each credited break.
// Preserves children[0] (left) and children[1] (right) order for existing callers.
export function createGaryArmor() {
  const group = new THREE.Group();
  group.name = "Produce armor";
  const leftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, emissive: 0x000000, emissiveIntensity: 0 });
  const rightMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, emissive: 0x000000, emissiveIntensity: 0 });
  const mats = [leftMat, rightMat];
  const crates = [];
  const { box, tube, finish } = paintedParts();
  for (let idx = 0; idx < 2; idx++) {
    const s = idx === 0 ? -1 : 1;
    const x = s * .93;
    box(dark,x,0,.05,.5,.72,1.87,.045);
    for (let i=-1;i<=1;i++) {
      box(0xda8649,x,i*.249,.05,.574,.2,1.9,.018);
      tube(0xc23b22,x,.459,.05+i*.525,.22,.261);
      tube(0x00a755,x,.62,.05+i*.525,.095,.086);
    }
    for (const z of [-.689,.789]) box(gold,x,0,z,.612,.827,.106,.015);
    box(white,s*1.228,.012,.02,.029,.273,.48);
    for (let i=-3;i<=3;i++) box(dark,s*1.247,.012,.02+i*.05,.016,.182,i%2===0?.032:.016);
    const mesh = finish("Produce armor", group, mats[idx]);
    crates.push(mesh);
  }

  const states = ["intact", "intact"];

  function applyCrateState(index, state, flashIntensity, reducedMotion) {
    const mesh = crates[index];
    const mat = mats[index];
    const normalized = state === "broken" ? "broken" : state === "flash" ? "flash" : "intact";
    states[index] = normalized;
    if (normalized === "broken") {
      mesh.visible = false;
      mesh.scale.set(1, 1, 1);
      mat.emissive.copy(_colorBlack);
      mat.emissiveIntensity = 0;
      return;
    }
    mesh.visible = true;
    if (normalized === "flash") {
      const k = THREE.MathUtils.clamp(flashIntensity, 0, 1);
      mat.emissive.copy(_colorFlash);
      mat.emissiveIntensity = 0.9 * k;
      const pop = reducedMotion ? 1 : 1 + 0.055 * k;
      mesh.scale.set(pop, pop, pop);
    } else {
      mat.emissive.copy(_colorBlack);
      mat.emissiveIntensity = 0;
      mesh.scale.set(1, 1, 1);
    }
  }

  return {
    group,
    crates,
    getStates() {
      return [states[0], states[1]];
    },
    update(_elapsedSeconds = 0, options = {}) {
      const reducedMotion = Boolean(options?.reducedMotion);
      const flashIntensity = options?.impactFlashesEnabled === false || reducedMotion
        ? 0 : options?.flashIntensity ?? 1;
      const flashSide = options?.flashSide ?? null;
      const plates = options?.plates;

      let leftState = options?.leftState;
      let rightState = options?.rightState;

      if (leftState == null && plates !== undefined) {
        leftState = flashIntensity && flashSide === "left" ? "flash" : plates >= 1 ? "intact" : "broken";
      }
      if (rightState == null && plates !== undefined) {
        rightState = flashIntensity && flashSide === "right" ? "flash" : plates >= 2 ? "intact" : "broken";
      }

      if (!flashIntensity) {
        leftState ??= states[0];
        rightState ??= states[1];
      }
      if (leftState != null) applyCrateState(0, leftState, flashIntensity, reducedMotion);
      if (rightState != null) applyCrateState(1, rightState, flashIntensity, reducedMotion);
    },
    dispose: () => disposeRig(group),
  };
}

// Pre-allocated banana layout tables (local position & rotation) — zero per-frame allocations.
const BANANA_COUNT = 6;
const BANANA_NEAT = [
  [-0.22, 0.0, -0.14, 0.0, 0.0, 0.0],
  [0.0,   0.0, -0.14, 0.0, 0.0, 0.0],
  [0.22,  0.0, -0.14, 0.0, 0.0, 0.0],
  [-0.22, 0.0,  0.14, 0.0, 0.0, 0.0],
  [0.0,   0.0,  0.14, 0.0, 0.0, 0.0],
  [0.22,  0.0,  0.14, 0.0, 0.0, 0.0],
];
const BANANA_SHIFTED = [
  [-0.24, 0.0,  -0.16, 0.08, 0.18, -0.10],
  [0.03,  0.02, -0.12, -0.06, -0.22, 0.14],
  [0.28,  0.03, -0.09, 0.12, 0.35, -0.26],
  [-0.20, 0.0,   0.15, 0.0, 0.08, 0.06],
  [0.02,  0.01,  0.16, 0.05, -0.12, 0.08],
  [0.24,  0.0,   0.17, -0.08, 0.24, -0.14],
];
const BANANA_SCATTERED = [
  [-0.78, -0.28, -0.62, 0.42, 1.15, -0.65],
  [0.72,  -0.30, -0.48, -0.36, -0.92, 0.58],
  [-0.64, -0.24,  0.54, 0.28, 2.05, 0.72],
  [0.86,  -0.29,  0.42, -0.52, 0.64, -0.48],
  [-0.18,  0.08, -0.52, 0.65, -0.45, 0.92],
  [0.34,   0.05,  0.66, -0.44, 1.48, -0.82],
];

function createBananaProp(mat, name) {
  const kit = paintedParts();
  kit.box(bananaYellow, 0, 0, 0, 0.14, 0.055, 0.055, 0.018);
  kit.box(bananaTip, -0.075, 0.01, 0, 0.025, 0.028, 0.028, 0, 0.35);
  kit.box(bananaTip, 0.075, 0.01, 0, 0.022, 0.024, 0.024, 0, -0.35);
  return kit.finish(name, new THREE.Group(), mat);
}

/**
 * 3-phase acting & costume rig for Gary's tie, cracked left-lens decal,
 * banana prop states, and vertical refrigeration vent eruption visuals.
 * Designed for isolated previews and additive integration with garyFight.js.
 */
export function createGaryPhaseRig() {
  const group = new THREE.Group();
  group.name = "Gary Phase Rig";

  // 1. Tie assembly (immaculate straight P1 -> loosened skewed P2 -> heavily crooked P3).
  const tiePivot = new THREE.Group();
  tiePivot.name = "GaryTiePivot";
  const tieMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 });
  const tieKit = paintedParts();
  tieKit.box(tieBlack, 0, -0.03, 0, 0.085, 0.075, 0.045, 0.012);
  tieKit.box(tieBlack, 0, -0.22, 0.008, 0.095, 0.34, 0.028, 0.008);
  tieKit.box(gold, 0, -0.21, 0.028, 0.098, 0.026, 0.016, 0.004);
  tieKit.finish("GaryTie", tiePivot, tieMat);
  group.add(tiePivot);

  // 2. Cracked left-lens decal (-0.004 Z-offset to avoid Z-fighting; hidden in Phases 1 & 2).
  const crackGroup = new THREE.Group();
  crackGroup.name = "CrackedLeftLens";
  crackGroup.position.set(0, 0, CRACK_Z_OFFSET);
  crackGroup.visible = false;
  const crackMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
    depthWrite: false,
  });
  const crackKit = paintedParts();
  crackKit.box(crackDark, -0.02, 0.01, 0, 0.14, 0.012, 0.003, 0, 0.62);
  crackKit.box(crackDark, 0.03, -0.02, 0, 0.11, 0.011, 0.003, 0, -0.48);
  crackKit.box(crackDark, -0.05, -0.03, 0, 0.08, 0.010, 0.003, 0, 1.15);
  crackKit.box(crackCyan, -0.015, 0.014, -0.0005, 0.13, 0.006, 0.002, 0, 0.62);
  crackKit.box(crackCyan, 0.032, -0.016, -0.0005, 0.10, 0.005, 0.002, 0, -0.48);
  crackKit.finish("CrackedLeftLensDecal", crackGroup, crackMat);
  group.add(crackGroup);

  // 3. Banana cluster (neat P1 -> shifted P2 -> scattered P3).
  const bananaGroup = new THREE.Group();
  bananaGroup.name = "GaryBananas";
  const bananaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const bananas = [];
  for (let i = 0; i < BANANA_COUNT; i++) {
    const mesh = createBananaProp(bananaMat, `GaryBanana_${i}`);
    mesh.removeFromParent();
    bananaGroup.add(mesh);
    bananas.push(mesh);
  }
  group.add(bananaGroup);

  // 4. Vertical refrigeration vent eruption visuals (Phase 3).
  const ventGroup = new THREE.Group();
  ventGroup.name = "GaryVentEruption";
  ventGroup.visible = false;
  const ventCoreMat = new THREE.MeshBasicMaterial({
    color: frost,
    toneMapped: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ventRingMat = new THREE.MeshBasicMaterial({
    color: frost,
    toneMapped: false,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const ventColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 1, 24, 1, true), ventCoreMat);
  ventColumn.name = "VentColumn";
  const ventRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 32), ventRingMat);
  ventRing.name = "VentFloorRing";
  ventRing.rotation.x = -Math.PI / 2;
  ventRing.position.y = 0.04;
  ventGroup.add(ventColumn, ventRing);
  group.add(ventGroup);

  // Reusable state snapshot objects (zero per-frame allocations).
  const eyewearState = {
    dropY: 0,
    tiltXRad: 0,
    tiltZRad: 0,
    crackedLeftLens: false,
    crackOffsetZ: CRACK_Z_OFFSET,
  };

  const state = {
    phase: 1,
    dropY: 0, tiltXRad: 0, tiltZRad: 0,
    targetScale: Number(GARY_PHASE_VISUAL_CONFIG[1].scale),
    currentScale: Number(GARY_PHASE_VISUAL_CONFIG[1].scale),
    pitchRad: 0,
    tieAngleRad: 0,
    tieDropY: 0,
    bananaLayout: "neat",
    crackedLeftLens: false,
    vulnerable: false,
    ventActive: false,
    ventBursting: false,
  };

  let pitchRad = 0;

  function applyBananaLayout(layout, elapsedSeconds, reducedMotion) {
    const table = layout === "scattered"
      ? BANANA_SCATTERED
      : layout === "shifted"
        ? BANANA_SHIFTED
        : BANANA_NEAT;
    for (let i = 0; i < BANANA_COUNT; i++) {
      const row = table[i];
      const mesh = bananas[i];
      const jitter = !reducedMotion && layout === "scattered" ? 0.03 * Math.sin(elapsedSeconds * 5 + i * 1.7) : 0;
      mesh.position.set(row[0], row[1] + jitter, row[2]);
      mesh.rotation.set(row[3], row[4], row[5]);
    }
  }

  return {
    group,
    tiePivot,
    crackGroup,
    bananaGroup,
    bananas,
    ventGroup,
    ventColumn,
    ventRing,
    eyewearState,
    state,
    update(elapsedSeconds = 0, input = {}, reducedMotion = false) {
      const phase = normalizeGaryPhase(input?.phase ?? 1);
      const cfg = GARY_PHASE_VISUAL_CONFIG[phase];
      const phaseProgress = THREE.MathUtils.clamp(Number(input?.phaseProgress ?? 1), 0, 1);
      const fromPhase = input?.fromPhase;
      const stunIntensity = THREE.MathUtils.clamp(Number(input?.stunIntensity ?? 0), 0, 1);
      const vulnerable = Boolean(input?.vulnerable);
      const ventActive = Boolean(input?.ventActive);
      const ventBursting = Boolean(input?.ventBursting);
      const ventProgress = THREE.MathUtils.clamp(Number(input?.ventProgress ?? 0), 0, 1);

      const currentScale = getGaryPhaseScale(phase, phaseProgress, fromPhase, reducedMotion);
      pitchRad = computeGaryPitchRad(input?.accelPitchInput ?? 0, phase, reducedMotion, pitchRad, input?.dt ?? 0.016);

      // Tie posture + secondary sway + counter-stun whip.
      const sway = reducedMotion ? 0 : Math.sin(elapsedSeconds * (phase === 3 ? 6.5 : 3.2)) * cfg.tieSwingAmpRad;
      const stunWhipZ = reducedMotion ? 0 : stunIntensity * (phase === 1 ? 14 : 28) * DEG2RAD * Math.sin(elapsedSeconds * 24);
      const stunWhipX = reducedMotion ? 0 : -stunIntensity * 18 * DEG2RAD;
      tiePivot.position.y = cfg.tieDropY;
      tiePivot.rotation.set(stunWhipX, 0, cfg.tieAngleRad + sway + stunWhipZ);

      // Cracked left-lens decal strictly gated to Phase 3.
      crackGroup.visible = cfg.crackedLeftLens;
      crackGroup.position.z = cfg.crackOffsetZ;

      eyewearState.dropY = cfg.glassesDropY - stunIntensity * 0.04;
      eyewearState.tiltXRad = (cfg.glassesTiltXDeg + stunIntensity * 6) * DEG2RAD;
      eyewearState.tiltZRad = cfg.glassesTiltZDeg * DEG2RAD;
      eyewearState.crackedLeftLens = cfg.crackedLeftLens;
      eyewearState.crackOffsetZ = cfg.crackOffsetZ;

      // Banana props.
      applyBananaLayout(cfg.bananaLayout, elapsedSeconds, reducedMotion);

      // Phase 3 vent eruption + frost-to-amber vulnerable rim state.
      const showVent = phase === 3 && (ventActive || ventBursting || vulnerable);
      ventGroup.visible = showVent;
      if (showVent) {
        if (vulnerable) {
          const mix = reducedMotion || input.impactFlashesEnabled === false ? 1 : 0.5 + 0.5 * Math.sin(elapsedSeconds * 11);
          _scratchColor.lerpColors(_colorFrost, _colorAmber, mix);
        } else {
          _scratchColor.copy(_colorFrost);
        }
        ventCoreMat.color.copy(_scratchColor);
        ventRingMat.color.copy(_scratchColor);
        ventColumn.visible = ventBursting || vulnerable;
        if (ventBursting) {
          const height = reducedMotion ? 1.4 : 4.5 * Math.sin(Math.max(0.05, ventProgress) * Math.PI);
          ventColumn.scale.set(1, height, 1);
          ventColumn.position.y = height * 0.5;
          ventCoreMat.opacity = reducedMotion ? 0.35 : 0.58 * (1 - ventProgress * 0.65);
        } else if (vulnerable) {
          const height = reducedMotion ? 0.6 : 0.55 + 0.3 * Math.sin(elapsedSeconds * 6);
          ventColumn.scale.set(1, height, 1);
          ventColumn.position.y = height * 0.5;
          ventCoreMat.opacity = reducedMotion ? 0.2 : 0.28;
        } else {
          ventCoreMat.opacity = 0;
        }
      }

      // Sync read-only state snapshot in-place.
      state.phase = phase;
      state.targetScale = cfg.scale;
      state.currentScale = currentScale;
      state.pitchRad = pitchRad;
      state.tieAngleRad = tiePivot.rotation.z;
      state.tieDropY = tiePivot.position.y;
      state.bananaLayout = cfg.bananaLayout;
      state.crackedLeftLens = cfg.crackedLeftLens;
      state.vulnerable = vulnerable;
      state.ventActive = ventActive;
      state.ventBursting = ventBursting;
    },
    dispose() {
      disposeRig(group);
    },
  };
}
