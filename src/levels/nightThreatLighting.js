// Chiaroscuro rooftop lighting, volumetric cones, wet reflections & lockdown state shift.

import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { makeRng } from "./nightShiftCityPlan.js";

const EXHIBIT_B_TARGET = /** @type {[number, number, number]} */ ([0.0, 0.9, -1.15]);
const FORENSIC_POS = /** @type {const} */ ([0.2, 6.4, -0.9]);
const CRIMSON_SPOT_POS = /** @type {const} */ ([3.8, 3.9, -5.0]);
const CRIMSON_PERIMETER_POS = /** @type {const} */ ([3.6, 2.8, 2.4]);

const FOG_COLOR_NIGHT = new T.Color(0x071126);
const FOG_COLOR_LOCKDOWN = new T.Color(0x16070d);
const MIST_COLOR_COOL = new T.Color(0x88b0e6);
const MIST_COLOR_CRIMSON = new T.Color(0xd8323e);

const VOLUMETRIC_CONE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_CONE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uStill;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    // Open cylinder UV: vUv.y = 1.0 at lamp aperture, 0.0 at beam tail.
    float along = 1.0 - vUv.y;

    // Fresnel edge softness eliminates all hard cone silhouette edges.
    float fresnel = pow(max(1e-5, abs(dot(normalize(vNormalView), normalize(vViewDir)))), 2.2);
    float headFade = smoothstep(0.0, 0.14, along);
    float tailFade = 1.0 - smoothstep(0.32, 1.0, along);
    float floorFade = smoothstep(-0.04, 0.52, vWorldPos.y);
    float axialFalloff = mix(1.0, 0.34, along);

    float driftT = uStill > 0.5 ? 0.0 : uTime;
    vec2 mistUv = vec2(vUv.x * 5.0 + driftT * 0.055, along * 3.2 - driftT * 0.10);
    float mist = 0.78 + 0.22 * noise2d(mistUv);

    float alpha = uOpacity * fresnel * headFade * tailFade * floorFade * axialFalloff * mist;
    if (alpha <= 0.0005) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/** @param {number} value */
function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

/**
 * Deterministic 2D value noise for procedural rooftop puddles.
 * @param {number} x
 * @param {number} y
 * @param {number} seed
 */
function hash2(x, y, seed) {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + seed, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967295;
}

/**
 * Bilinear smooth value noise.
 * @param {number} x
 * @param {number} y
 * @param {number} seed
 */
function valueNoise2D(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Create an open-ended unit frustum aligned along `+Z` (`z = 0` aperture -> `z = 1` tail)
 * so `mesh.lookAt(target)` points the volumetric beam directly along the spotlight axis.
 *
 * @param {number} topRadius
 */
function createUnitBeamGeometry(topRadius) {
  const geo = new T.CylinderGeometry(topRadius, 1.0, 1.0, 32, 1, true);
  geo.translate(0, -0.5, 0);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Create a custom additive Fresnel-faded volumetric light cone ShaderMaterial.
 *
 * @param {number} colorHex
 * @param {number} opacity
 */
function createVolumetricConeMaterial(colorHex, opacity) {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uStill: { value: 0 },
    },
    vertexShader: VOLUMETRIC_CONE_VERTEX,
    fragmentShader: VOLUMETRIC_CONE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.FrontSide,
    toneMapped: false,
  });
}

/**
 * Generate procedural wet-asphalt puddle `alphaMap` and `roughnessMap` for the inspection zone.
 * Wet puddle pools achieve effective roughness `0.12` (`material.roughness = 0.60 * map 0.20`)
 * while damp edges grade organically into the weathered Night Shift concrete deck.
 *
 * @param {<Item extends { dispose?: () => void }>(item: Item) => Item} track
 */
function buildWetPuddleMaps(track) {
  const size = 512;
  const alphaCanvas = document.createElement("canvas");
  const roughCanvas = document.createElement("canvas");
  alphaCanvas.width = alphaCanvas.height = size;
  roughCanvas.width = roughCanvas.height = size;

  const alphaCtx = alphaCanvas.getContext("2d");
  const roughCtx = roughCanvas.getContext("2d");
  const alphaImg = alphaCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  // Hand-placed rooftop drainage depressions around Exhibit B, inspection deck, and barrier gate.
  const basins = [
    { x: 0.49, y: 0.44, rx: 0.19, ry: 0.15, w: 0.42 }, // Under Exhibit B forensic pool
    { x: 0.30, y: 0.56, rx: 0.16, ry: 0.13, w: 0.36 }, // Left inspection approach
    { x: 0.72, y: 0.68, rx: 0.18, ry: 0.14, w: 0.40 }, // Near barrier gate & Greg
    { x: 0.64, y: 0.35, rx: 0.15, ry: 0.11, w: 0.30 }, // Penthouse right runoff
    { x: 0.38, y: 0.29, rx: 0.14, ry: 0.10, w: 0.28 }, // Elevator apron sheen
  ];

  for (let py = 0; py < size; py += 1) {
    const v = py / (size - 1);
    const dyEdge = Math.min(v, 1 - v);
    for (let px = 0; px < size; px += 1) {
      const u = px / (size - 1);
      const dxEdge = Math.min(u, 1 - u);
      const borderFade = clamp01(Math.min(dxEdge, dyEdge) / 0.13);
      const smoothBorder = borderFade * borderFade * (3 - 2 * borderFade);

      const nBroad = valueNoise2D(u * 5.2, v * 5.2, 0x51a9c1);
      const nMed = valueNoise2D(u * 13.5, v * 13.5, 0x9b317d);
      const nFine = valueNoise2D(u * 34.0, v * 34.0, 0x2c7e55);

      let basin = 0;
      for (let b = 0; b < basins.length; b += 1) {
        const p = basins[b];
        const du = (u - p.x) / p.rx;
        const dv = (v - p.y) / p.ry;
        const dist2 = du * du + dv * dv;
        if (dist2 < 2.2) {
          basin = Math.max(basin, Math.exp(-dist2 * 1.45) * p.w);
        }
      }

      const field = nBroad * 0.52 + nMed * 0.28 + nFine * 0.10 + basin;
      // Softly threshold into organic puddle bodies with damp concrete rings.
      const damp = clamp01((field - 0.50) / 0.34) * smoothBorder;
      const puddleMask = damp * damp * (3 - 2 * damp);

      // Material roughness is 0.60, so map value 0.20 yields 0.12 specular roughness inside puddles.
      const roughFactor = 1.0 - puddleMask * 0.80 + (nFine - 0.5) * 0.04;
      const alphaByte = Math.round(clamp01(puddleMask) * 255);
      const roughByte = Math.round(clamp01(roughFactor) * 255);

      const idx = (py * size + px) * 4;
      alphaImg.data[idx] = alphaByte;
      alphaImg.data[idx + 1] = alphaByte;
      alphaImg.data[idx + 2] = alphaByte;
      alphaImg.data[idx + 3] = 255;

      roughImg.data[idx] = roughByte;
      roughImg.data[idx + 1] = roughByte;
      roughImg.data[idx + 2] = roughByte;
      roughImg.data[idx + 3] = 255;
    }
  }

  alphaCtx.putImageData(alphaImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const alphaMap = track(new T.CanvasTexture(alphaCanvas));
  alphaMap.colorSpace = T.NoColorSpace;
  alphaMap.anisotropy = 4;

  const roughnessMap = track(new T.CanvasTexture(roughCanvas));
  roughnessMap.colorSpace = T.NoColorSpace;
  roughnessMap.anisotropy = 4;

  return { alphaMap, roughnessMap };
}

/**
 * Generate a soft organic multi-lobe vapor puff CanvasTexture for drifting rooftop mist.
 *
 * @param {<Item extends { dispose?: () => void }>(item: Item) => Item} track
 */
function buildMistPuffTexture(track) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0x43494e45);

  ctx.clearRect(0, 0, size, size);
  // Layer 7 slightly offset radial puffs so wisps read like organic cold vapor, not circles.
  for (let i = 0; i < 7; i += 1) {
    const cx = size * (0.36 + rng() * 0.28);
    const cy = size * (0.38 + rng() * 0.24);
    const radius = size * (0.24 + rng() * 0.20);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, "rgba(255, 255, 255, 0.28)");
    grad.addColorStop(0.45, "rgba(232, 244, 255, 0.13)");
    grad.addColorStop(1, "rgba(210, 232, 255, 0.0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = track(new T.CanvasTexture(canvas));
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/**
 * Create the chiaroscuro practical lighting rig, volumetric light cones, wet-concrete
 * reflection overlay, drifting rooftop mist, and Night Shift skyline atmosphere.
 *
 */
export function createNightThreatLighting(kit, renderer, fluorescents, steady, earl) {
  const { world } = kit;
  /** @type {{ dispose?: () => void }[]} */
  const owned = [];
  /** @type {<Item extends { dispose?: () => void }>(item: Item) => Item} */
  const track = (item) => {
    owned.push(item);
    return item;
  };

  let disposed = false;

  const prevBackground = world.background;
  const prevFog = world.fog;
  const prevEnvironment = world.environment;
  const prevEnvironmentIntensity = world.environmentIntensity;

  const root = new T.Group();
  root.name = "cine-lighting-root";
  world.add(root);

  // Shadow map setup for dual shadow-casting practical/celestial keys.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  // 1. Low cool night hemisphere (6:1–8:1 chiaroscuro base without flattening shadows).
  const hemi = new T.HemisphereLight(0x6e98d8, 0x070a14, 0.28);
  hemi.name = "cine-night-hemi";
  root.add(hemi);

  // 2. Moonlight rim/key aligned with NNW Night Shift moon, casting crisp forward shadows.
  const moonKey = new T.DirectionalLight(0xcfe0ff, 1.55);
  moonKey.name = "cine-moon-key";
  moonKey.position.set(-9, 13, -11);
  moonKey.target.position.set(0, 0.4, -0.4);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(2048, 2048);
  Object.assign(moonKey.shadow.camera, {
    left: -11,
    right: 11,
    top: 11,
    bottom: -11,
    near: 1.0,
    far: 38,
  });
  moonKey.shadow.camera.updateProjectionMatrix();
  moonKey.shadow.bias = -0.0003;
  moonKey.shadow.normalBias = 0.015;
  moonKey.shadow.radius = 2.8;
  track(moonKey.shadow);
  root.add(moonKey, moonKey.target);

  // 3. Clinical forensic overhead SpotLight aimed at Exhibit B (snaps off on blackout).
  const forensicSpot = new T.SpotLight(0xeef5ff, 44, 14, 0.46, 0.52, 1.45);
  forensicSpot.name = "cine-forensic-spot";
  forensicSpot.position.set(FORENSIC_POS[0], FORENSIC_POS[1], FORENSIC_POS[2]);
  forensicSpot.target.position.set(EXHIBIT_B_TARGET[0], EXHIBIT_B_TARGET[1], EXHIBIT_B_TARGET[2]);
  forensicSpot.castShadow = true;
  forensicSpot.shadow.mapSize.set(1024, 1024);
  forensicSpot.shadow.camera.near = 0.8;
  forensicSpot.shadow.camera.far = 14;
  forensicSpot.shadow.bias = -0.0004;
  forensicSpot.shadow.normalBias = 0.018;
  forensicSpot.shadow.radius = 2.2;
  track(forensicSpot.shadow);
  root.add(forensicSpot, forensicSpot.target);

  // 4. Subtle warm sodium counter-key / fill accent (drops 0.42 -> 0.08 on blackout).
  const sodiumFill = new T.DirectionalLight(0xffcf96, 0.42);
  sodiumFill.name = "cine-sodium-fill";
  sodiumFill.position.set(6.5, 5.5, 7.5);
  sodiumFill.target.position.set(0, 0.7, -0.8);
  root.add(sodiumFill, sodiumFill.target);

  // Short throw along the outside basket edge. Follow the chassis, never fill the roof.
  const basketRim = new T.PointLight(0x8abfff, 2.8, 1.75, 1.75);
  basketRim.position.set(-1.08, .87, -.96);
  earl?.add(basketRim);

  // 5. Dual crimson lockdown emergency strobes (penthouse sweeping spot + barrier perimeter point).
  const crimsonSpot = new T.SpotLight(0xff1822, 0, 22, 0.62, 0.55, 1.3);
  crimsonSpot.name = "cine-crimson-strobe-spot";
  crimsonSpot.position.set(CRIMSON_SPOT_POS[0], CRIMSON_SPOT_POS[1], CRIMSON_SPOT_POS[2]);
  crimsonSpot.target.position.set(-0.3, 0.65, 0.3);
  root.add(crimsonSpot, crimsonSpot.target);

  const crimsonPerimeter = new T.PointLight(0xff1424, 0, 16, 1.6);
  crimsonPerimeter.name = "cine-crimson-perimeter";
  crimsonPerimeter.position.set(CRIMSON_PERIMETER_POS[0], CRIMSON_PERIMETER_POS[1], CRIMSON_PERIMETER_POS[2]);
  root.add(crimsonPerimeter);

  // Volumetric additive Fresnel-faded light cones (zero hard edges).
  const beamGeo = track(createUnitBeamGeometry(0.036));
  const forensicConeMat = track(createVolumetricConeMaterial(0xdcf0ff, 0.11));
  const forensicCone = new T.Mesh(beamGeo, forensicConeMat);
  forensicCone.name = "cine-forensic-cone";
  forensicCone.position.copy(forensicSpot.position);
  forensicCone.renderOrder = 4;
  forensicCone.userData.noShadow = true;
  root.add(forensicCone);

  const crimsonConeMat = track(createVolumetricConeMaterial(0xff1d2b, 0.145));
  const crimsonCone = new T.Mesh(beamGeo, crimsonConeMat);
  crimsonCone.name = "cine-crimson-cone";
  crimsonCone.position.copy(crimsonSpot.position);
  crimsonCone.renderOrder = 4;
  crimsonCone.visible = false;
  crimsonCone.userData.noShadow = true;
  root.add(crimsonCone);

  // 6a. Wet-concrete rooftop specular sheen overlay plane on the inspection zone.
  const { alphaMap: wetAlphaMap, roughnessMap: wetRoughnessMap } = buildWetPuddleMaps(track);
  const wetGeo = track(new T.PlaneGeometry(14.5, 14.5));
  const wetMat = track(new T.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.60, // * roughnessMap 0.20 inside puddles -> 0.12 wet specular sheen
    roughnessMap: wetRoughnessMap,
    metalness: 0.15,
    alphaMap: wetAlphaMap,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    envMapIntensity: 1.5,
  }));
  const wetOverlay = new T.Mesh(wetGeo, wetMat);
  wetOverlay.name = "cine-wet-rooftop-sheen";
  wetOverlay.rotation.x = -Math.PI / 2;
  wetOverlay.position.set(0, 0.004, -0.4);
  wetOverlay.receiveShadow = true;
  wetOverlay.castShadow = false;
  wetOverlay.renderOrder = 0;
  wetOverlay.userData.noShadow = true;
  root.add(wetOverlay);

  // 6b. 10 slow-drifting low-opacity rooftop vapor/mist wisps near penthouse vents & outer perimeter.
  const mistTex = buildMistPuffTexture(track);
  const mistRng = makeRng(0x6d697374);
  const mistSpecs = [
    // Penthouse roof vents & wall apron
    { x: -4.8, y: 2.35, z: -4.8, sx: 3.8, sy: 2.3, driftX: 0.65, driftY: 0.22, driftZ: 0.45, speed: 0.22, baseOp: 0.058 },
    { x: -1.9, y: 2.95, z: -5.0, sx: 4.1, sy: 2.4, driftX: 0.55, driftY: 0.26, driftZ: 0.35, speed: 0.19, baseOp: 0.050 },
    { x: 2.1, y: 2.75, z: -4.9, sx: 3.7, sy: 2.2, driftX: -0.60, driftY: 0.24, driftZ: 0.40, speed: 0.24, baseOp: 0.056 },
    { x: 5.1, y: 2.45, z: -4.6, sx: 4.4, sy: 2.5, driftX: -0.70, driftY: 0.20, driftZ: 0.45, speed: 0.18, baseOp: 0.062 },
    // Outer perimeter & low deck cold vapor
    { x: -6.4, y: 1.05, z: -2.1, sx: 4.8, sy: 2.6, driftX: 0.85, driftY: 0.16, driftZ: 0.55, speed: 0.16, baseOp: 0.054 },
    { x: -6.1, y: 0.88, z: 2.6, sx: 5.2, sy: 2.7, driftX: 0.90, driftY: 0.15, driftZ: -0.50, speed: 0.14, baseOp: 0.066 },
    { x: -2.8, y: 0.72, z: 5.4, sx: 4.9, sy: 2.4, driftX: 0.75, driftY: 0.14, driftZ: -0.45, speed: 0.17, baseOp: 0.048 },
    { x: 2.6, y: 0.78, z: 5.2, sx: 4.7, sy: 2.5, driftX: -0.80, driftY: 0.16, driftZ: -0.42, speed: 0.15, baseOp: 0.052 },
    { x: 6.3, y: 1.12, z: 2.4, sx: 5.0, sy: 2.6, driftX: -0.85, driftY: 0.18, driftZ: -0.55, speed: 0.20, baseOp: 0.064 },
    { x: 6.2, y: 1.25, z: -1.6, sx: 4.5, sy: 2.4, driftX: -0.75, driftY: 0.19, driftZ: 0.50, speed: 0.21, baseOp: 0.046 },
  ];

  const mistWisps = mistSpecs.map((spec, index) => {
    const mat = track(new T.SpriteMaterial({
      map: mistTex,
      color: MIST_COLOR_COOL.clone(),
      transparent: true,
      opacity: spec.baseOp,
      depthWrite: false,
      fog: true,
    }));
    const sprite = new T.Sprite(mat);
    sprite.name = `cine-mist-wisp-${index}`;
    sprite.position.set(spec.x, spec.y, spec.z);
    sprite.scale.set(spec.sx, spec.sy, 1);
    sprite.renderOrder = 3;
    sprite.userData.noShadow = true;
    root.add(sprite);
    return { sprite, mat, spec, phase: mistRng() * Math.PI * 2 };
  });

  // 7. Restrained PMREM RoomEnvironment + deep midnight background & Exp2 fog + Night Shift skyline.
  const envScene = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const envRT = track(pmrem.fromScene(envScene, 0.04));
  pmrem.dispose();
  envScene.dispose();

  world.environment = envRT.texture;
  world.environmentIntensity = 0.14;
  world.background = new T.Color(0x040914);
  const cineFog = new T.FogExp2(FOG_COLOR_NIGHT.getHex(), 0.0175);
  world.fog = cineFog;

  const skyGroup = new T.Group();
  skyGroup.name = "cine-night-shift-sky";
  world.add(skyGroup);

  /** @type {{ update: (timeMs: number) => void, dispose: () => void } | null} */
  let weather = null;
  const skyPromise = import("./nightShiftVisuals.js").then(({ createNightShiftAtmosphere }) => {
    if (disposed || kit.signal?.aborted) return;
    const savedFog = world.fog;
    weather = createNightShiftAtmosphere(world, skyGroup, {
      webgl: true,
      reducedMotion: steady,
    });
    world.fog = savedFog;
    skyGroup.traverse((obj) => {
      obj.userData.noShadow = true;
      obj.userData.backdrop = true;
    });
  }, (error) => {
    if (!disposed && !kit.signal?.aborted) {
      console.warn("Night Shift sky unavailable for cineLighting", error);
    }
  });
  if (Array.isArray(kit.pending)) kit.pending.push(skyPromise);

  const lamps = fluorescents.map(material => {
    const field = material.transparent ? "opacity" : "emissiveIntensity";
    const on = material[field];
    return level => { material[field] = on * level; };
  });

  /**
   * Orient and size a volumetric cone mesh along `spot.position -> spot.target.position`.
   * @param {T.Mesh} cone
   * @param {T.SpotLight} spot
   * @param {number} lengthPad
   * @param {number} angleFill
   */
  function syncVolumetricCone(cone, spot, lengthPad, angleFill) {
    const dist = spot.position.distanceTo(spot.target.position);
    const beamLength = Math.max(2.5, Math.min(spot.distance || 18, dist + lengthPad));
    const endRadius = beamLength * Math.tan(spot.angle) * angleFill;
    cone.position.copy(spot.position);
    cone.lookAt(spot.target.position);
    cone.scale.set(endRadius, endRadius, beamLength);
  }

  function update({ t, powerLoss = 0, red = 0, calm = false, searchTarget = EXHIBIT_B_TARGET, searchPower = 44 }) {
    if (disposed) return;
    const blackout = clamp01(powerLoss);
    const alarm = clamp01(red);
    const still = steady;
    const animT = still ? 0 : t;

    // Crisp breaker-trip drop from 1 -> 0 as blackout engages.
    const workLightLevel = blackout <= 0.001
      ? 1
      : blackout >= 0.999
        ? 0
        : Math.pow(Math.max(0, 1 - blackout * 1.35), 1.8);

    // 1. Hemisphere dips gently during power cut while keeping shadow silhouettes legible.
    hemi.intensity = 0.20 + 0.08 * workLightLevel;

    // 2. Clinical overhead forensic spotlight & volumetric shaft.
    forensicSpot.target.position.fromArray(searchTarget);
    forensicSpot.intensity = searchPower * workLightLevel;
    const forensicConeOpacity = 0.11 * workLightLevel * Math.min(1, searchPower / 44);
    forensicCone.visible = forensicConeOpacity > 0.002;
    if (forensicCone.visible) {
      syncVolumetricCone(forensicCone, forensicSpot, 1.35, 0.86);
      forensicConeMat.uniforms.uOpacity.value = forensicConeOpacity;
      forensicConeMat.uniforms.uTime.value = animT;
      forensicConeMat.uniforms.uStill.value = still ? 1 : 0;
    }

    // 3. Warm sodium counter-key dims from 0.42 down to 0.08 on blackout.
    sodiumFill.intensity = 0.08 + (0.42 - 0.08) * workLightLevel;

    for (const setLevel of lamps) setLevel(workLightLevel);

    // 5. Dual crimson lockdown strobes & sweeping volumetric alarm cone.
    const steadyAlarm = calm || still;
    const primaryPulse = alarm > 0.001
      ? (steadyAlarm ? 0.86 : 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(t * 4.6)))
      : 0;
    const perimeterPulse = alarm > 0.001
      ? (steadyAlarm ? 0.82 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 4.6 + 1.85)))
      : 0;
    const alarmPulse = alarm * primaryPulse;

    const sweepPhase = still ? 0.35 : t * 0.95;
    const sweepX = 0.65 + Math.sin(sweepPhase) * 2.3;
    const sweepZ = -.65 + Math.cos(sweepPhase * 0.7) * 1.55;
    crimsonSpot.target.position.set(sweepX, 0.72, sweepZ);
    crimsonSpot.intensity = 68 * alarm * primaryPulse;
    crimsonPerimeter.intensity = 34 * alarm * perimeterPulse;

    const crimsonConeOpacity = 0.19 * alarm * primaryPulse;
    crimsonCone.visible = crimsonConeOpacity > 0.002;
    if (crimsonCone.visible) {
      syncVolumetricCone(crimsonCone, crimsonSpot, 2.2, 0.74);
      crimsonConeMat.uniforms.uOpacity.value = crimsonConeOpacity;
      crimsonConeMat.uniforms.uTime.value = animT;
      crimsonConeMat.uniforms.uStill.value = still ? 1 : 0;
    }

    // Full crimson shift in rooftop fog during lockdown.
    cineFog.color.copy(FOG_COLOR_NIGHT).lerp(FOG_COLOR_LOCKDOWN, Math.max(blackout, alarm));

    // 6. Deterministic drifting rooftop mist wisps catching moonlight and crimson alarm glow.
    const mistAlarmTint = 0.46 * alarmPulse;
    for (let i = 0; i < mistWisps.length; i += 1) {
      const wisp = mistWisps[i];
      const { spec, phase } = wisp;
      const cycle = animT * spec.speed + phase;
      wisp.sprite.position.set(
        spec.x + Math.sin(cycle) * spec.driftX,
        spec.y + Math.sin(cycle * 0.73 + 0.9) * spec.driftY,
        spec.z + Math.cos(cycle * 0.81) * spec.driftZ,
      );
      const breathe = still ? 0 : Math.sin(cycle * 0.65) * 0.008;
      wisp.mat.opacity = Math.max(0.042, Math.min(0.072, spec.baseOp + breathe));
      wisp.mat.color.copy(MIST_COLOR_COOL).lerp(MIST_COLOR_CRIMSON, mistAlarmTint);
    }

    // 7. Update Night Shift drifting night clouds deterministically.
    weather?.update(animT * 1000);

  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    weather?.dispose();
    weather = null;

    earl?.remove(basketRim);
    world.remove(root);
    world.remove(skyGroup);

    for (let i = owned.length - 1; i >= 0; i -= 1) {
      owned[i]?.dispose?.();
    }
    owned.length = 0;

    world.background = prevBackground;
    world.fog = prevFog;
    world.environment = prevEnvironment;
    world.environmentIntensity = prevEnvironmentIntensity;
  }

  kit.own({ dispose });
  return update;
}
