import * as T from "three";
import {
  loadPreviewCartGltf,
  preparePreviewCartGltf,
  disposePreviewCartGltf,
} from "../ui/cartPreviewGltf.js";
import {
  syncPreviewBasketOnCart,
  removeThemedBasketFromCart,
} from "../effects/basketVisuals.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { createCartContact, satinMouth } from "./expressionCast.js";
import { breakRoomRecording, prepareSecurityFrames } from "./securityCamera.js";
const SHAPES = /** @type {const} */ (["charge", "boost", "hop", "hit", "fall"]);
const MAX_CANT_RAD = (2.5 * Math.PI) / 180;
const MAX_GLANCE_SHIFT = 0.025;
const MAX_HOP_APERTURE = 0.08;

/** Default character look fallbacks when caller omits optional look fields. */
const DEFAULT_LOOKS = {
  earl: { hex: 0x162b54, pattern: "stripes", sunglassesStyle: "silverMirror", uniform: "earl" },
  greg: { hex: 0x20242e, pattern: "classic", sunglassesStyle: "goldMirror", uniform: "greg" },
  gary: { hex: 0x18e06c, pattern: "classic", sunglassesStyle: "goldMirror", uniform: "gary" },
  kevin: { hex: 0x298cff, pattern: "checker", sunglassesStyle: "blueMirror", uniform: "kevin" },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/**
 * Build a chamfered CRT glass geometry matching `cupCast.js` `MonitorFront` bezel
 * with normalized `[0, 1]` planar UVs so the live `08:16` CCTV canvas fits flush.
 * @param {number} w
 * @param {number} h
 */
function buildCrtScreenGeometry(w, h) {
  const a = 0.376;
  const b = 0.298;
  const cx = 0.052;
  const cy = 0.072;
  const pts = [
    [-a + cx, -b],
    [a - cx, -b],
    [a, -b + cy],
    [a, b - cy],
    [a - cx, b],
    [-a + cx, b],
    [-a, b - cy],
    [-a, -b + cy],
  ].map(([u, v]) => new T.Vector2(u * w, v * h));

  const geo = new T.ShapeGeometry(new T.Shape(pts));
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const minX = -a * w;
  const spanX = 2 * a * w;
  const minY = -b * h;
  const spanY = 2 * b * h;
  for (let i = 0; i < pos.count; i++) {
    uv[2 * i] = (pos.getX(i) - minX) / spanX;
    uv[2 * i + 1] = (pos.getY(i) - minY) / spanY;
  }
  geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return geo;
}

/** Procedural concentric Fresnel lens canvas texture for Earl's searchlight face. */
function createFresnelLensTexture(own) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const cx = size / 2;
  const rad = g.createRadialGradient(cx, cx, 4, cx, cx, cx);
  rad.addColorStop(0, "#fffdf2");
  rad.addColorStop(0.32, "#f2f7ff");
  rad.addColorStop(0.74, "#b8d6ee");
  rad.addColorStop(1, "#3b5169");
  g.fillStyle = rad;
  g.fillRect(0, 0, size, size);

  // Concentric stepped Fresnel glass prism rings.
  for (let r = 18; r < cx; r += 16) {
    g.strokeStyle = "rgba(18, 32, 48, 0.36)";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = "rgba(255, 255, 255, 0.42)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cx, r + 2.5, 0, Math.PI * 2);
    g.stroke();
  }
  const tex = own(new T.CanvasTexture(canvas));
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Procedural weathered waxed-ginger hair/felt grain for Greg's post-Stakeout
 * backup handlebar mustache so telephoto close-ups read with tactile fiber detail.
 */
function createGingerFeltTexture(own) {
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  g.fillStyle = "#943e1b";
  g.fillRect(0, 0, w, h);

  let seed = 7331;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Combed directional ginger bristle strokes + subtle weathered dark roots.
  for (let i = 0; i < 650; i++) {
    const x = next() * w;
    const y = next() * h;
    const len = 14 + next() * 34;
    const shade = next();
    g.strokeStyle = shade < 0.35
      ? "rgba(56, 22, 10, 0.42)"
      : shade < 0.72
        ? "rgba(196, 98, 42, 0.38)"
        : "rgba(228, 142, 74, 0.26)";
    g.lineWidth = 1 + next() * 1.8;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + len * 0.5, y + (next() - 0.5) * 6, x + len, y + 3 * (next() - 0.3));
    g.stroke();
  }
  const tex = own(new T.CanvasTexture(canvas));
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2.2, 2.2);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Mount Greg's post-Stakeout waxed ginger handlebar backup mustache onto `actor.body`
 * while hiding `createCupActor`'s straight taped `FakeMustache` mesh.
 */
function mountGregHandlebarBackup(actor, rig, own) {
  const straight = rig.group.getObjectByName("FakeMustache");
  if (straight) straight.visible = false;

  const pivot = new T.Group();
  pivot.name = "GregBackupHandlebar";
  const restY = 0.068;
  pivot.position.set(0, restY, -1.085);
  actor.body.add(pivot);

  const lobe = new T.Shape();
  lobe.moveTo(-0.008, -0.002);
  lobe.bezierCurveTo(0.065, 0.132, 0.215, -0.002, 0.326, 0.005);
  lobe.bezierCurveTo(0.49, 0.022, 0.385, 0.147, 0.355, 0.084);
  lobe.bezierCurveTo(0.366, 0.2, 0.525, 0.154, 0.493, 0.022);
  lobe.bezierCurveTo(0.442, -0.158, 0.17, -0.107, 0.03, -0.034);
  lobe.closePath();

  const geo = own(new T.ExtrudeGeometry(lobe, {
    depth: 0.042,
    bevelThickness: 0.017,
    bevelSize: 0.009,
    bevelSegments: 4,
    curveSegments: 18,
  }));
  const feltTex = createGingerFeltTexture(own);
  const clothMat = own(new T.MeshStandardMaterial({
    color: 0xd6a68c,
    map: feltTex,
    roughness: 0.84,
    metalness: 0.04,
  }));
  const trimMat = own(new T.MeshStandardMaterial({
    color: 0xc96e35,
    roughness: 0.88,
    metalness: 0.02,
  }));

  for (const side of [-1, 1]) {
    const tuft = new T.Mesh(geo, clothMat);
    tuft.scale.x = side;
    tuft.castShadow = true;
    tuft.receiveShadow = true;
    pivot.add(tuft);

    // Subtle combed contour ridges along the curled handlebar.
    for (let i = 0; i < 3; i++) {
      const y = 0.031 - 0.025 * i;
      const tip = -0.023 - 0.021 * i;
      const thread = new T.Shape();
      thread.moveTo(0.037, y);
      thread.bezierCurveTo(0.135, y + 0.04, 0.23, tip + 0.027, 0.33, tip);
      thread.bezierCurveTo(0.23, tip + 0.006, 0.135, y + 0.023, 0.037, y);
      const stitch = new T.Mesh(own(new T.ShapeGeometry(thread)), trimMat);
      stitch.rotation.y = Math.PI;
      stitch.position.z = -0.019;
      tuft.add(stitch);
    }
  }

  return {
    node: pivot,
    pose(s) {
      const still = !!(s.still || s.steady);
      const talk = still ? 0 : clamp(s.talk ?? s.gregSpeech ?? 0, 0, 1);
      const bump = still ? 0 : clamp(s.gregBump ?? s.bump ?? 0, 0, 1);
      // Restrained lip motion on speech + micro-settle on barrier bump (zero cartoon droop).
      pivot.position.y = restY + 0.016 * talk - 0.006 * bump;
      pivot.rotation.z = -0.022 * bump;
    },
    dispose() {
      pivot.removeFromParent();
    },
  };
}

/**
 * Augment Earl's PT2-CAST `SecurityDesk` + `EarlLamp` with:
 * - Crisp live `08:16` green-phosphor CCTV CRT display on `MonitorFront`
 * - Animated 3-stage steel telescoping antenna sleeve on his rear-left aerial
 * - Pulsing amber/crimson beacon dome overlay + Fresnel lamp lens emissive
 */
function mountEarlAugmentations(rig, context, signal, own) {
  const desk = rig.group.getObjectByName("SecurityDesk");
  const art = desk?.parent ?? rig.group.children[0] ?? rig.group;
  const earlLamp = rig.group.getObjectByName("EarlLamp");

  const augGroup = new T.Group();
  augGroup.name = "EarlCineAugmentations";
  art.add(augGroup);

  // 1. Live `08:16` green-phosphor CCTV CRT face mounted flush onto `MonitorFront`.
  // `MonitorFront` in cupCast.js: crt(k, 0.17, 0.157, -0.29, 0.66, 0.50, 0.52, 0.06)
  const monX = 0.17;
  const monY = 0.157;
  const monZ = -0.29;
  const monW = 0.66;
  const monH = 0.5;
  const monD = 0.52;
  const frontAngle = 0.06 + Math.PI;
  const screenGeo = own(buildCrtScreenGeometry(monW, monH));
  const screenMat = own(new T.MeshStandardMaterial({
    color: 0xd8ffe8,
    emissive: 0xc2ffdd,
    emissiveIntensity: 0.65,
    roughness: 0.24,
    metalness: 0.08,
  }));
  const screenMesh = new T.Mesh(screenGeo, screenMat);
  screenMesh.name = "EarlLiveCrt0816";
  screenMesh.position.set(
    monX + Math.sin(frontAngle) * (monD / 2 + 0.011),
    monY + 0.038 * monH,
    monZ + Math.cos(frontAngle) * (monD / 2 + 0.011),
  );
  screenMesh.rotation.y = frontAngle;
  screenMesh.userData.noShadow = true;
  augGroup.add(screenMesh);

  /** @type {Promise<void>[]} */
  const crtPending = [];
  const securityKit = {
    pass: 8,
    pending: crtPending,
    signal: signal ?? { aborted: false },
    securityFrames: context?.securityFrames,
  };
  prepareSecurityFrames(securityKit, (atlas) => {
    if (signal?.aborted) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 768;
    const g = canvas.getContext("2d");
    if (g) {
      breakRoomRecording(g, 1024, 768, atlas, "08:16", true);
      // Subtle CRT phosphor corner vignette so the screen sits deep in the bezel.
      const vig = g.createRadialGradient(512, 384, 240, 512, 384, 620);
      vig.addColorStop(0, "rgba(0, 0, 0, 0)");
      vig.addColorStop(1, "rgba(2, 10, 8, 0.52)");
      g.fillStyle = vig;
      g.fillRect(0, 0, 1024, 768);
    }
    const tex = own(new T.CanvasTexture(canvas));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    screenMat.map = tex;
    screenMat.emissiveMap = tex;
    screenMat.needsUpdate = true;
  });
  if (context && !context.securityFrames && securityKit.securityFrames) {
    context.securityFrames = securityKit.securityFrames;
  }

  // 2. Animated 3-stage steel telescoping antenna sleeve coaxial with rear-left aerial (-0.71, y, 0.80).
  const steelMat = own(new T.MeshStandardMaterial({
    color: 0xb6c4d4,
    metalness: 0.78,
    roughness: 0.26,
  }));
  const darkCollarMat = own(new T.MeshStandardMaterial({
    color: 0x192130,
    metalness: 0.58,
    roughness: 0.44,
  }));
  const tipMat = own(new T.MeshStandardMaterial({
    color: 0xc92228,
    emissive: 0xff2218,
    emissiveIntensity: 0.85,
    roughness: 0.28,
    metalness: 0.2,
  }));

  const antRoot = new T.Group();
  antRoot.name = "EarlTelescopingAntenna";
  antRoot.position.set(-0.71, 0, 0.8);
  augGroup.add(antRoot);

  // Machined locking sleeve sheathing the static tip cap at y = 1.48 cleanly.
  const baseCollar = new T.Mesh(own(new T.CylinderGeometry(0.058, 0.064, 0.14, 16)), darkCollarMat);
  baseCollar.position.y = 1.48;
  antRoot.add(baseCollar);

  const stage1 = new T.Group();
  stage1.position.y = 1.48;
  antRoot.add(stage1);
  const tube1 = new T.Mesh(own(new T.CylinderGeometry(0.031, 0.034, 0.56, 14)), steelMat);
  tube1.position.y = -0.22;
  stage1.add(tube1);
  const ring1 = new T.Mesh(own(new T.CylinderGeometry(0.037, 0.037, 0.036, 14)), darkCollarMat);
  ring1.position.y = 0.05;
  stage1.add(ring1);

  const stage2 = new T.Group();
  stage2.position.y = 0.04;
  stage1.add(stage2);
  const tube2 = new T.Mesh(own(new T.CylinderGeometry(0.022, 0.025, 0.52, 12)), steelMat);
  tube2.position.y = -0.21;
  stage2.add(tube2);
  const ring2 = new T.Mesh(own(new T.CylinderGeometry(0.028, 0.028, 0.03, 12)), darkCollarMat);
  ring2.position.y = 0.04;
  stage2.add(ring2);

  const stage3 = new T.Group();
  stage3.position.y = 0.03;
  stage2.add(stage3);
  const tube3 = new T.Mesh(own(new T.CylinderGeometry(0.013, 0.016, 0.5, 10)), steelMat);
  tube3.position.y = -0.2;
  stage3.add(tube3);
  const tipBall = new T.Mesh(own(new T.SphereGeometry(0.044, 14, 12)), tipMat);
  tipBall.position.y = 0.065;
  stage3.add(tipBall);

  // 3. Pulsing amber/crimson beacon dome overlay nestled inside Earl's rear-right cage (0.62, 0.08, 0.78).
  const beaconMat = own(new T.MeshStandardMaterial({
    color: 0xd98418,
    emissive: 0xff9218,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.1,
    transparent: true,
    opacity: 0.86,
  }));
  const beaconOverlay = new T.Mesh(
    own(new T.CylinderGeometry(0.123, 0.146, 0.236, 18)),
    beaconMat,
  );
  beaconOverlay.name = "EarlBeaconLens";
  beaconOverlay.position.set(0.62, 0.08, 0.78);
  beaconOverlay.userData.noShadow = true;
  augGroup.add(beaconOverlay);

  // 4. Concentric Fresnel lens overlay mounted directly onto Earl's rotating `EarlLamp`.
  const fresnelTex = createFresnelLensTexture(own);
  const lensMat = own(new T.MeshStandardMaterial({
    color: 0xf4f9ff,
    map: fresnelTex,
    emissiveMap: fresnelTex,
    emissive: 0xe6f3ff,
    emissiveIntensity: 1.55,
    roughness: 0.14,
    metalness: 0.18,
  }));
  let lensMesh = null;
  if (earlLamp) {
    lensMesh = new T.Mesh(own(new T.CircleGeometry(0.133, 24)), lensMat);
    lensMesh.name = "EarlFresnelLens";
    lensMesh.position.set(0, 0, -0.234);
    lensMesh.rotation.y = Math.PI;
    lensMesh.userData.noShadow = true;
    earlLamp.add(lensMesh);
  }

  return {
    ready: Promise.all(crtPending),
    pose(s, t) {
      const still = !!(s.still || s.steady);
      const calm = !!(s.calm || still);
      const a = clamp(s.antenna ?? 0.28, 0, 1);
      // Solid overlapping 3-stage telescoping travel (zero floating gaps at any a).
      const a1 = clamp(a * 1.45, 0, 1);
      const a2 = clamp((a - 0.22) / 0.78, 0, 1);
      const a3 = clamp((a - 0.45) / 0.55, 0, 1);
      stage1.position.y = 1.48 + 0.42 * a1;
      stage2.position.y = 0.04 + 0.4 * a2;
      stage3.position.y = 0.03 + 0.38 * a3;
      // Subtle metallic whip oscillation right as the antenna snaps up around t ≈ 12.26 s.
      const whipWindow = Math.max(0, 1 - Math.abs((t ?? 0) - 12.26) * 1.35);
      stage3.rotation.z = !still && a > 0.45 ? 0.045 * Math.sin((t ?? 0) * 18) * whipWindow : 0;

      const alarm = clamp(s.alarm ?? 0, 0, 1);
      const pulse = alarm > 0
        ? (s.alarmPulse ?? (calm ? 0.72 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((t ?? 0) * 5.4))) * alarm)
        : 0;
      const blackout = clamp(s.blackout ?? 0, 0, 1);

      // Beacon shifts from subtle resting amber into intense pulsing alarm amber-crimson.
      beaconMat.emissive.setHex(alarm > 0.05 ? 0xff2a14 : 0xff9218);
      beaconMat.color.setHex(alarm > 0.05 ? 0xc82214 : 0xd98418);
      beaconMat.emissiveIntensity = alarm > 0.05 ? 0.4 + 2.6 * pulse : 0.32 * (1 - 0.75 * blackout);
      tipMat.emissiveIntensity = alarm > 0.05 ? 0.9 + 2.4 * pulse : 0.65;

      // Fresnel lamp follows explicit `s.lampPower` or falls back to searchlightPower / blackout.
      const lampPower = clamp(
        s.lampPower ?? s.searchlightPower ?? (1 - 0.88 * blackout),
        0,
        1.5,
      );
      lensMat.emissiveIntensity = 1.55 * lampPower;

      // Keep the battery-backed `08:16` green phosphor CRT crisp under AgX exposure 0.56–0.62.
      screenMat.emissiveIntensity = 0.65 - 0.07 * blackout;
    },
    dispose() {
      augGroup.removeFromParent();
      lensMesh?.removeFromParent();
    },
  };
}

/**
 * Dress a Lockdown cinematic actor onto the unified PT2-CAST `createCupActor` rig
 * with anti-cartoon metallic mouth grounding, restrained visor acting, live secondary
 * rig motion (`rig.update`), and character-specific augmentations for Earl & Greg.
 *
 * @param {string} id
 * @param {{ base: T.Group, body: T.Group, apply?: Function, dispose?: Function, wheels?: T.Object3D[], rig?: any }} actor
 * @param {{ hex?: number, pattern?: string, sunglassesStyle?: string, uniform?: string, basketId?: string | null }} [look]
 * @param {Record<string, any>} [context]
 * @param {AbortSignal} [signal]
 */
export async function dressCineActor(id, actor, look = {}, context = {}, signal = undefined) {
  const defaults = DEFAULT_LOOKS[id] ?? { hex: 0x38e2ff, pattern: "classic", sunglassesStyle: "silverMirror", uniform: "" };
  const resolved = { ...defaults, ...look };

  const mesh = await loadPreviewCartGltf("rave", resolved.sunglassesStyle);
  if (signal?.aborted) {
    disposePreviewCartGltf(mesh);
    return;
  }
  preparePreviewCartGltf(mesh, "rave", resolved.hex, resolved.pattern ?? "classic");

  // Unify PT2-CAST createCupActor across ALL cast including Earl & Greg!
  const rig = createCupActor(/** @type {any} */ (id), {
    ...context,
    isRave: true,
    uniform: resolved.uniform,
  });
  mesh.add(rig.group);

  // Defensively ensure stock rainbow Pit Viper SunglassesVisor is hidden whenever
  // PT2-CAST CupEyewear is mounted (Earl, Greg, Gary, etc.).
  const cupEyewear = rig.group.getObjectByName("CupEyewear");
  if (cupEyewear) {
    for (const partName of ["SunglassesVisor", "tripo_part_8", "tripo_part_9", "tripo_part_11"]) {
      const part = mesh.getObjectByName(partName);
      if (part) part.visible = false;
    }
  }

  mesh.scale.setScalar(0.79);
  mesh.position.y = 1.26 * 0.79 - 1;
  actor.body.add(mesh);

  const wheels = mesh.userData.cartVisual.casters.map((c) => {
    actor.base.attach(c.swivelPivot);
    return { c, home: c.swivelPivot.quaternion.clone() };
  });
  actor.wheels = wheels.map(({ c }) => c.rollPivot).filter(Boolean);
  actor.rig = rig;

  const contact = createCartContact(actor.base, wheels);

  /** Local resources owned solely by this cinematic actor adapter. */
  const owned = new Set();
  const own = (item) => {
    owned.add(item);
    return item;
  };

  /** Track cloned materials on `mesh` so we restore originals before `disposePreviewCartGltf`. */
  /** @type {Array<{ mesh: T.Mesh, original: T.Material }>} */
  const replacedMaterials = [];
  /** @type {Map<T.Material, T.Material>} */
  const clonedMaterialMap = new Map();

  /** @param {T.Mesh} targetMesh @returns {T.Material | null} */
  function cloneMeshMaterial(targetMesh) {
    const orig = targetMesh?.material;
    if (!orig || Array.isArray(orig)) return null;
    let clone = clonedMaterialMap.get(orig);
    if (!clone) {
      clone = orig.clone();
      clonedMaterialMap.set(orig, clone);
      own(clone);
    }
    replacedMaterials.push({ mesh: targetMesh, original: orig });
    targetMesh.material = clone;
    return clone;
  }

  // 1. Kill the blazing cartoon mouth (`emissiveIntensity: 2.55` -> machined dark anodized trim `0.08`).
  const mouth = /** @type {T.Mesh | undefined} */ (mesh.getObjectByName("tripo_part_7"));
  const releaseMouth = satinMouth(mesh, true);

  // 2. Ground un-tonemapped wireframe neon glow on isolated preview mesh materials
  // while keeping Gary's green and Kevin's color unmistakably readable under AgX.
  const isTactical = id === "earl" || id === "greg";
  const emissiveCap = isTactical ? 0.28 : id === "gary" ? 0.56 : 0.52;
  mesh.traverse((child) => {
    const m = /** @type {any} */ (child);
    if (!m.isMesh || m === mouth || m.userData?.isThemeProp) return;
    const role = m.userData?.raveGltfPartRole;
    if (role !== "body" && role !== "trim") return;
    const mat = /** @type {any} */ (cloneMeshMaterial(m));
    if (!mat) return;
    mat.toneMapped = true;
    if (typeof mat.emissiveIntensity === "number") {
      const scaled = isTactical
        ? Math.min(mat.emissiveIntensity * 0.35, emissiveCap)
        : Math.min(mat.emissiveIntensity * 0.55, emissiveCap);
      mat.emissiveIntensity = scaled;
    }
    if (isTactical && typeof mat.roughness === "number") {
      mat.roughness = Math.max(mat.roughness, 0.34);
    }
    mat.needsUpdate = true;
  });

  // 3. Ground PT2-CAST rig material's lavender ambient glow for 6:1 chiaroscuro,
  // and give sculpted CupEyewear aviators crisp metallic specular sheen.
  const eyewearTrim = /** @type {T.Mesh | undefined} */ (cupEyewear?.getObjectByName("EyewearTrim"));
  rig.group.traverse((child) => {
    const m = /** @type {any} */ (child);
    if (!m.isMesh || !m.material || Array.isArray(m.material)) return;
    if (m === eyewearTrim) {
      const glassMat = own(m.material.clone());
      glassMat.metalness = 0.46;
      glassMat.roughness = 0.2;
      glassMat.emissive?.setHex(0x080c16);
      glassMat.emissiveIntensity = 0.28;
      glassMat.needsUpdate = true;
      m.material = glassMat;
      return;
    }
    if (m.material.isMeshStandardMaterial) {
      m.material.emissive?.setHex(0x05070c);
      m.material.emissiveIntensity = 0.16;
      m.material.metalness = Math.max(m.material.metalness ?? 0.12, 0.26);
      m.material.roughness = 0.48;
      m.material.needsUpdate = true;
    }
  });

  // 4. Character-specific Lockdown augmentations (Greg backup mustache, Earl CRT/antenna/beacon/lens).
  const gregAug = id === "greg" ? mountGregHandlebarBackup(actor, rig, own) : null;
  const earlAug = id === "earl" ? mountEarlAugmentations(rig, context, signal, own) : null;

  // 5. Restrained visor basis vectors (prevent cartoon eye-sliding).
  const visor = cupEyewear ?? mesh.getObjectByName("SunglassesVisor");
  const rest = visor?.position.clone();
  const restAngle = visor?.quaternion.clone();
  const up = new T.Vector3(0, 1, 0);
  const lateral = new T.Vector3(1, 0, 0);
  const forward = new T.Vector3();
  if (visor && visor.parent) {
    mesh.updateWorldMatrix(true, true);
    const local = new T.Matrix4()
      .copy(visor.parent.matrixWorld)
      .invert()
      .multiply(mesh.matrixWorld);
    const origin = new T.Vector3().setFromMatrixPosition(local);
    lateral.applyMatrix4(local).sub(origin);
    up.applyMatrix4(local).sub(origin);
    forward.crossVectors(lateral, up).normalize();
  }
  const yAxis = new T.Vector3(0, 1, 0);

  /**
   * Apply per-frame wheel kinematics, grounded facial morphs, restrained visor cant,
   * live secondary `rig.update`, and character augmentations.
   *
   * @param {Record<string, any>} s
   * @param {Record<string, number>} [face]
   * @param {number | null} [cant=0]
   * @param {number} [dt=0]
   * @param {number} [t]
   * @param {string} [mood="idle"]
   */
  actor.apply = (s = {}, face = null, cant = 0, dt = 0, t = s.t ?? 0, mood = "idle") => {
    contact.update();

    const still = !!(s.still || s.steady || context.reducedMotion);
    const travel = s.travel ?? 0;
    const steer = s.steer ?? 0;
    const turn = s.turn ?? 0;
    const toe = s.toe ?? 0;

    for (const { c, home } of wheels) {
      c.swivelPivot.quaternion.copy(home);
      if (c.axle === "front") {
        c.swivelPivot.rotateOnWorldAxis(
          yAxis,
          steer + toe * Math.sign(c.swivelPivot.position.x),
        );
      }
      const distance = travel + turn * c.swivelPivot.position.x;
      if (c.rollPivot) c.rollPivot.rotation[c.wheelRollAxis] = -distance / 0.316;
    }

    // Keep Earl's Fresnel searchlight sweep deliberate and authoritative.
    if (id === "earl") {
      mesh.userData.earlPose = {
        lamp: s.lampYaw ?? (still ? 0.06 : 0.14 * Math.sin(t * 0.85)),
      };
    }

    // Unfreeze PT2-CAST secondary rig inertia (Gary's silk tie, Earl's lamp, etc.).
    rig.update(still ? 0 : dt, still ? 0 : t, mood);

    // Apply grounded mouth weights with hard anti-cartoon safety cap on `hop`.
    const weights = mouth?.morphTargetInfluences;
    const indices = mouth?.morphTargetDictionary;
    if (weights && indices && face) {
      for (const key of SHAPES) {
        if (indices[key] == null) continue;
        const val = face[key] ?? 0;
        weights[indices[key]] = key === "hop" ? Math.min(MAX_HOP_APERTURE, val) : val;
      }
    }

    // Restrained visor posture — no lateral cartoon eye-sliding, ±2.5° max cant.
    if (visor && rest && restAngle) {
      const glance = clamp(s.glance ?? 0, -1, 1);
      const boost = face?.boost ?? 0;
      const charge = face?.charge ?? 0;
      const fall = face?.fall ?? 0;
      visor.position.copy(rest).addScaledVector(
        up,
        (s.adjust ?? 0) + 0.008 * boost - 0.01 * charge - 0.012 * fall,
      );
      visor.position.addScaledVector(lateral, glance * MAX_GLANCE_SHIFT);
      visor.quaternion.copy(restAngle);
      if (cant && !still) {
        const clampedCant = clamp(cant, -MAX_CANT_RAD, MAX_CANT_RAD);
        visor.rotateOnWorldAxis(forward, clampedCant);
      }
    }

    gregAug?.pose(s);
    earlAug?.pose(s, t);
  };

  actor.dispose = () => {
    releaseMouth();
    contact.dispose();
    gregAug?.dispose();
    earlAug?.dispose();
    for (const { c } of wheels) mesh.attach(c.swivelPivot);
    delete mesh.userData._themedBasketMountSeq;
    removeThemedBasketFromCart(mesh);
    // Restore original preview materials so `disposePreviewCartGltf` cleans them cleanly.
    for (const { mesh: targetMesh, original } of replacedMaterials) {
      targetMesh.material = original;
    }
    replacedMaterials.length = 0;
    clonedMaterialMap.clear();
    rig.dispose();
    for (const item of owned) item.dispose?.();
    owned.clear();
    disposePreviewCartGltf(mesh);
  };

  if (earlAug) {
    await earlAug.ready;
    if (signal?.aborted) {
      actor.dispose();
      actor.dispose = undefined;
      return;
    }
  }

  if ((id === "player" || resolved.basketId) && !replacesCargo(resolved.uniform)) {
    syncPreviewBasketOnCart(mesh, resolved.basketId);
    const deadline = performance.now() + 6000;
    while (
      !signal?.aborted
      && !mesh.userData.themedBasketState?.wrapper?.parent
      && performance.now() < deadline
    ) {
      await new Promise(requestAnimationFrame);
    }
  }
}
