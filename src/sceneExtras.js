// sceneExtras.js — Classic Record space-skybox: neon void dome, starfield, nebula,
// planets, galaxies, UFOs, Fresnel volumetric spotlights + overhead fixtures, and club haze.
//
// Built per-level so a level switch can dispose the old extras and rebuild them against
// the new arena's pitInnerRadius.

import { staticTextureContext } from "./graphics/staticTextureContext.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CONFIG, CART_COLORS } from "./config.js";
import { sampleArenaReactive } from "./levels/arenaReactiveLights.js";
import { isLowQualityMode } from "./utils.js";
import { registerMirrorExclude, unregisterMirrorExclude } from "./utils/cheapMirror.js";
import { buildLampCarriage, buildLampRail } from "./effects/raveRig.js";
import { getWebGpuTsl } from "./scene.js";

/** Slow sky yaw (rad/s) — full turn ~7 min; reads as living void without spinning hard. */
const SKY_YAW_RAD_PER_SEC = 0.015;
/**
 * Multi-layer camera XZ parallax — nearer sky layers lag more so pans read depth.
 * Far shell barely moves (wallpaper); mid/near shift against it.
 */
const SKY_PARALLAX_FAR = 0.012;
const SKY_PARALLAX_MID = 0.032;
const SKY_PARALLAX_NEAR = 0.055;
/** Slight extra yaw speed on the near dust layer (relative to far). */
const SKY_NEAR_YAW_MUL = 1.35;

/**
 * Deterministic PRNG (mulberry32) so procedural sky textures, star shells, and haze
 * geometry are bit-identical across runs and visual captures.
 * @param {number} seed
 * @returns {() => number}
 */
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {Array<[number, string]>} stops
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createRadialTexture(stops, ctx) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const gradCtx = staticTextureContext(canvas);
  if (gradCtx) {
    const grad = gradCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
    gradCtx.fillStyle = grad;
    gradCtx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Soft multi-lobe cloud puff texture (fades cleanly to zero well before canvas edge
 * so nebula sprites never show a circular rim).
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createNebulaCloudTexture(ctx) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = staticTextureContext(canvas);
  if (c) {
    const rng = makeRng(0x7e41b02a);
    const lobes = 9;
    for (let i = 0; i < lobes; i += 1) {
      const ang = rng() * Math.PI * 2;
      const dist = rng() * size * 0.16;
      const cx = size * 0.5 + Math.cos(ang) * dist;
      const cy = size * 0.5 + Math.sin(ang) * dist;
      const r = size * (0.2 + rng() * 0.18);
      const peak = 0.16 + rng() * 0.18;
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(255,255,255,${peak.toFixed(3)})`);
      g.addColorStop(0.45, `rgba(235,215,255,${(peak * 0.42).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, size, size);
    }
    // * Radial edge mask guarantees alpha hits 0 before the quad border.
    c.globalCompositeOperation = "destination-in";
    const mask = c.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.48);
    mask.addColorStop(0, "rgba(255,255,255,1)");
    mask.addColorStop(0.7, "rgba(255,255,255,0.65)");
    mask.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = mask;
    c.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Banded gas-giant procedural albedo texture (deep plum/magenta/violet bands + storm).
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createPlanetTexture(ctx) {
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = staticTextureContext(canvas);
  if (c) {
    const rng = makeRng(0x9a41c771);
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1d1030");
    bg.addColorStop(0.24, "#4b1f58");
    bg.addColorStop(0.45, "#872f6c");
    bg.addColorStop(0.55, "#b04885");
    bg.addColorStop(0.72, "#59225e");
    bg.addColorStop(1, "#180d28");
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    // * Zonal cloud bands with subtle waviness.
    for (let b = 0; b < 24; b += 1) {
      const y = (b / 24) * h + (rng() - 0.5) * 4;
      const bh = 2 + rng() * 5;
      const warm = rng() > 0.45;
      c.fillStyle = warm
        ? `rgba(255, 110, 195, ${(0.07 + rng() * 0.14).toFixed(3)})`
        : `rgba(42, 18, 86, ${(0.12 + rng() * 0.2).toFixed(3)})`;
      c.beginPath();
      c.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) {
        c.lineTo(x, y + Math.sin((x / w) * Math.PI * 4 + b) * 1.6);
      }
      c.lineTo(w, y + bh);
      c.lineTo(0, y + bh);
      c.closePath();
      c.fill();
    }

    // * Anticyclonic magenta/cyan vortex eye.
    const storm = c.createRadialGradient(w * 0.62, h * 0.56, 1, w * 0.62, h * 0.56, 14);
    storm.addColorStop(0, "rgba(255, 200, 235, 0.55)");
    storm.addColorStop(0.45, "rgba(255, 70, 175, 0.35)");
    storm.addColorStop(1, "rgba(255, 70, 175, 0)");
    c.fillStyle = storm;
    c.save();
    c.translate(w * 0.62, h * 0.56);
    c.scale(1.6, 0.85);
    c.beginPath();
    c.arc(0, 0, 14, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Multi-band planetary ring radial texture (mapped along radius on RingGeometry).
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createPlanetRingTexture(ctx) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = staticTextureContext(canvas);
  if (c) {
    const cx = size / 2;
    const cy = size / 2;
    const rng = makeRng(0x3f88d109);
    // * Concentric fine ring ringlets between r = 0.52..0.98 of canvas radius.
    for (let i = 0; i < 42; i += 1) {
      const t = i / 41;
      // * Cassini-style dark division around t = 0.62..0.70.
      if (t > 0.6 && t < 0.7) continue;
      const r = cx * (0.54 + t * 0.43);
      const env = Math.sin(t * Math.PI);
      const alpha = (0.1 + rng() * 0.38) * Math.pow(env, 0.65);
      const isCyan = t > 0.78;
      c.strokeStyle = isCyan
        ? `rgba(75, 225, 255, ${alpha.toFixed(3)})`
        : `rgba(255, 130, 210, ${alpha.toFixed(3)})`;
      c.lineWidth = 1.2 + rng() * 2.2;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Cratered dim moon texture so the distant moon reads as a sculpted body, not a flat disc.
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createMoonTexture(ctx) {
  const w = 128;
  const h = 64;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = staticTextureContext(canvas);
  if (c) {
    const rng = makeRng(0x52b0134f);
    c.fillStyle = "#536494";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i += 1) {
      const x = rng() * w;
      const y = 6 + rng() * (h - 12);
      const r = 2 + rng() * 7;
      c.fillStyle = `rgba(24, 30, 56, ${(0.22 + rng() * 0.25).toFixed(2)})`;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(155, 175, 225, 0.22)";
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(x - r * 0.15, y - r * 0.15, r * 0.88, 0, Math.PI * 2);
      c.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Brushed dark-gunmetal panel texture for UFO saucer hulls & overhead moving-head fixtures.
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createHullMetalTexture(ctx) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = staticTextureContext(canvas);
  if (c) {
    const rng = makeRng(0x1c72aa55);
    c.fillStyle = "#222536";
    c.fillRect(0, 0, size, size);
    const cols = 8;
    const rows = 4;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let col = 0; col < cols; col += 1) {
        const shade = 30 + Math.floor(rng() * 18);
        c.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 16})`;
        c.fillRect(col * cw + 2, r * ch + 2, cw - 4, ch - 4);
        c.strokeStyle = "rgba(0,0,0,0.55)";
        c.lineWidth = 1.5;
        c.strokeRect(col * cw + 1, r * ch + 1, cw - 2, ch - 2);
        // * Subtle panel fasteners.
        c.fillStyle = "rgba(150, 175, 220, 0.32)";
        c.fillRect(col * cw + 5, r * ch + 5, 2, 2);
        c.fillRect((col + 1) * cw - 7, r * ch + 5, 2, 2);
      }
    }
    // * Brushed circumferential streaks.
    for (let i = 0; i < 48; i += 1) {
      const y = rng() * size;
      c.fillStyle = `rgba(180, 205, 255, ${(0.03 + rng() * 0.05).toFixed(3)})`;
      c.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Builds one star shell into a target group (far / mid / near use different radii + sizes).
 *
 * @param {{
 *   addTo: (obj: THREE.Object3D) => unknown,
 *   disposables: any[],
 * }} ctx
 * @param {{
 *   count: number,
 *   rMin: number,
 *   rMax: number,
 *   size: number,
 *   opacity: number,
 *   seed: number,
 *   tintBoost?: number,
 * }} shell
 */
function createStarShell(ctx, shell) {
  const { count, rMin, rMax, size, opacity, seed, tintBoost = 1 } = shell;
  const rng = makeRng(seed);
  const starGeo = new THREE.BufferGeometry();
  const starPositions = new Float32Array(count * 3);
  const starColors = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const r = rMin + rng() * (rMax - rMin);
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = Math.abs(r * Math.sin(phi) * Math.sin(theta));
    starPositions[i * 3 + 2] = r * Math.cos(phi);

    const tint = rng();
    if (tint < 0.14) starColors.set([1 * tintBoost, 0.22 * tintBoost, 0.88 * tintBoost], i * 3);
    else if (tint < 0.28) starColors.set([0.15 * tintBoost, 0.92 * tintBoost, 1 * tintBoost], i * 3);
    else if (tint < 0.36) starColors.set([1 * tintBoost, 1 * tintBoost, 0.45 * tintBoost], i * 3);
    else {
      const b = (0.75 + rng() * 0.25) * tintBoost;
      starColors.set([b, b, b], i * 3);
    }
  }

  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starColors, 3));
  // The WebGPU mirror can sample these point sprites before the first scene pass.
  starGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2).fill(0.5), 2));

  const starTexture = createRadialTexture([
    [0, "rgba(255,255,255,1)"],
    [0.15, "rgba(255,255,255,0.8)"],
    [0.4, "rgba(255,255,255,0.15)"],
    [1, "rgba(255,255,255,0)"],
  ], ctx);

  const starMat = new THREE.PointsMaterial({
    size,
    map: starTexture,
    vertexColors: true,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  ctx.addTo(new THREE.Points(starGeo, starMat));
  ctx.disposables.push(starGeo, starMat);
}

/**
 * Three depth shells — far wallpaper, mid field, near dust — for multi-parallax sky.
 * @param {{
 *   addToFar: (obj: THREE.Object3D) => unknown,
 *   addToMid: (obj: THREE.Object3D) => unknown,
 *   addToNear: (obj: THREE.Object3D) => unknown,
 *   disposables: any[],
 *   createRadialTexture: (stops: Array<[number, string]>) => THREE.CanvasTexture,
 * }} ctx
 */
function createStarfield(ctx) {
  createStarShell(
    { addTo: ctx.addToFar, disposables: ctx.disposables },
    { count: 2200, rMin: 175, rMax: 240, size: 1.15, opacity: 0.72, seed: 0x10a5c1, tintBoost: 0.85 },
  );
  createStarShell(
    { addTo: ctx.addToMid, disposables: ctx.disposables },
    { count: 1100, rMin: 130, rMax: 175, size: 1.55, opacity: 0.9, seed: 0x20b6d2, tintBoost: 1.0 },
  );
  createStarShell(
    { addTo: ctx.addToNear, disposables: ctx.disposables },
    { count: 280, rMin: 95, rMax: 130, size: 2.2, opacity: 0.95, seed: 0x30c7e3, tintBoost: 1.15 },
  );
}

/**
 * Original neon-void sky dome for Classic Record — black + cart neon (pink/cyan/violet),
 * slow volumetric ribbons. Keeps Rule 3 dark pockets while giving the chase-visible
 * band above the stadium parapet subtle club-smoke depth.
 *
 * @param {{ addToFar: Function, disposables: any[] }} ctx
 * @returns {THREE.ShaderMaterial} Material (uTime driven from extras update).
 */
function createNeonVoidSky(ctx) {
  const lowQ = isLowQualityMode();
  const geo = new THREE.SphereGeometry(260, lowQ ? 24 : 40, lowQ ? 16 : 28);
  const tsl = getWebGpuTsl();
  const mat = tsl
    ? /** @type {any} */ (tsl.createNeonVoidSkyTsl({
        pink: CART_COLORS.pink.hex,
        cyan: CART_COLORS.blue.hex,
        violet: 0x7a2bff,
        yellow: CART_COLORS.yellow.hex,
        voidHex: CONFIG.postFx.fog.color,
      }, lowQ))
    : new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uPink: { value: new THREE.Color(CART_COLORS.pink.hex) },
      uCyan: { value: new THREE.Color(CART_COLORS.blue.hex) },
      uViolet: { value: new THREE.Color(0x7a2bff) },
      uYellow: { value: new THREE.Color(CART_COLORS.yellow.hex) },
      // * Match renderer fog so the lower sky seams into the arena void.
      uVoid: { value: new THREE.Color(CONFIG.postFx.fog.color) },
      // * 0 = fewer steps / cheaper noise; 1 = full quality.
      uQuality: { value: lowQ ? 0 : 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPink;
      uniform vec3 uCyan;
      uniform vec3 uViolet;
      uniform vec3 uYellow;
      uniform vec3 uVoid;
      uniform float uQuality;
      varying vec3 vDir;

      float smoke(vec3 p) {
        float a = sin(p.x * 1.31 + p.y * 0.77 + cos(p.z * 1.09));
        float b = sin(p.y * 1.67 - p.z * 0.91 + cos(p.x * 1.23 + 1.7));
        float c = sin(p.z * 1.41 + p.x * 0.83 + cos(p.y * 1.17 - 0.9));
        return (a * b + c * 0.65) * 0.35 + 0.5;
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        v += a * smoke(p); p = p * 2.07 + 3.1; a *= 0.5;
        v += a * smoke(p); p = p * 2.11 - 1.7; a *= 0.5;
        if (uQuality > 0.5) {
          v += a * smoke(p);
        }
        return v;
      }

      void main() {
        vec3 rd = normalize(vDir);
        float t = uTime * 0.07;

        float cs = cos(t * 0.35);
        float sn = sin(t * 0.35);
        vec3 d = rd;
        d.xz = mat2(cs, -sn, sn, cs) * d.xz;

        vec3 col = uVoid;
        const int MAX_STEPS = 7;
        int steps = uQuality > 0.5 ? MAX_STEPS : 4;
        for (int i = 0; i < MAX_STEPS; i++) {
          if (i >= steps) break;
          float fi = float(i);
          float z = 0.55 + fi * 0.42;
          vec3 p = d * z * 2.4;
          vec3 q = p;
          q.x += 0.45 * sin(p.z * 1.4 + t * 1.2 + fi * 0.3);
          q.y += 0.35 * cos(p.x * 1.1 - t * 0.9);
          q.z += 0.4 * sin(p.y * 1.3 + t * 0.7);

          float n = fbm(q * 1.15 + vec3(t * 0.4, -t * 0.25, t * 0.15));
          float n2 = fbm(q * 2.3 - vec3(t * 0.5, t * 0.2, -t * 0.3));
          float band = smoothstep(0.42, 0.72, n) * (0.35 + 0.65 * smoothstep(0.35, 0.8, n2));
          float sheet = pow(max(0.0, 1.0 - abs(q.y * 0.55 + sin(q.x * 1.2 + t) * 0.35)), 2.2);
          float dens = band * (0.55 + 0.45 * sheet);

          // * Concentrate ribbons above the parapet elevation band; keep void dark below.
          dens *= smoothstep(-0.35, 0.48, d.y);

          float hue = 0.5 + 0.5 * sin(fi * 0.9 + t * 1.1 + d.x * 2.5 + n * 3.0);
          vec3 neon = mix(uPink, uCyan, hue);
          neon = mix(neon, uViolet, smoothstep(0.35, 0.85, n2));
          float spark = pow(max(0.0, n2 - 0.78) / 0.22, 2.0);
          neon = mix(neon, uYellow, spark * 0.35);

          col += neon * dens * (0.155 + 0.05 * (1.0 - fi / float(MAX_STEPS)));
        }

        // * Soft horizon melt into fog/clear color so lower bowl seams invisibly.
        float horizon = smoothstep(0.18, -0.5, d.y);
        col = mix(col, uVoid, horizon * 0.82);

        col = col / (vec3(1.0) + col * 0.55);
        col = max(col, uVoid * 0.15);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  mat.toneMapped = true;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "neonVoidSky";
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  ctx.addToFar(mesh);
  ctx.disposables.push(geo, mat);
  return mat;
}

/**
 * Soft additive nebula clouds — radial-masked wispy sprites (replaces the old flat-opacity
 * spheres that printed hard circular silhouettes).
 * @param {{ addToFar: Function, disposables: any[] }} ctx
 */
function createNebulaClouds(ctx) {
  const rng = makeRng(0x4a77f902);
  const nebulaColors = [CART_COLORS.pink.hex, CART_COLORS.blue.hex, 0x7a2bff];
  const nebulaTex = createNebulaCloudTexture(ctx);
  const count = 3;

  for (let i = 0; i < count; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: nebulaTex,
      color: nebulaColors[i % nebulaColors.length],
      transparent: true,
      opacity: 0.22 + rng() * 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    const scale = 68 + rng() * 44;
    sprite.scale.set(scale * 1.35, scale * (0.65 + rng() * 0.3), 1);

    const theta = (i / count) * Math.PI * 2 + rng() * 0.45;
    const phi = 0.48 + rng() * 0.52;
    const r = 165 + rng() * 35;
    sprite.position.set(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta),
    );

    ctx.addToFar(sprite);
    ctx.disposables.push(mat);
  }
}

/**
 * Hero ringed planet (textured + terminator + soft Fresnel atmosphere + multi-band rings),
 * cratered distant moon, and sculpted neon club station landmark.
 * @param {{ addToFar: Function, addToMid: Function, addToNear: Function, disposables: any[] }} ctx
 */
function createPlanets(ctx) {
  const sharedGeo = new THREE.SphereGeometry(1, 32, 24);

  // * Far moon — cratered texture with directional terminator shading (not a flat disc).
  {
    const moonTex = createMoonTexture(ctx);
    const moonLightDir = new THREE.Vector3(-0.65, 0.55, 0.52).normalize();
    const tsl = getWebGpuTsl();
    const mat = tsl
      ? /** @type {any} */ (tsl.createMoonTsl(moonTex, moonLightDir))
      : new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: moonTex },
        uLightDir: { value: moonLightDir },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uLightDir;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vec3 n = normalize(vWorldNormal);
          float ndl = smoothstep(-0.25, 0.75, dot(n, uLightDir));
          vec3 base = texture2D(uMap, vUv).rgb;
          vec3 col = base * (0.14 + 0.86 * ndl);
          gl_FragColor = vec4(col, 0.72);
        }
      `,
    });
    const moon = new THREE.Mesh(sharedGeo, mat);
    moon.name = "classicSkyMoon";
    moon.position.set(-118, 52, 78);
    moon.scale.setScalar(3.4);
    ctx.addToFar(moon);
    ctx.disposables.push(mat);
  }

  // * Mid hero planet — banded gas-giant shader + terminator + true Fresnel atmosphere + ring plane.
  {
    const planetTex = createPlanetTexture(ctx);
    const planetLightDir = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();
    const planetRimColor = new THREE.Color(0xff55bb);
    const tsl = getWebGpuTsl();
    const planetMat = tsl
      ? /** @type {any} */ (tsl.createPlanetTsl(planetTex, planetLightDir, planetRimColor))
      : new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      fog: false,
      uniforms: {
        uMap: { value: planetTex },
        uLightDir: { value: planetLightDir },
        uRimColor: { value: planetRimColor },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uLightDir;
        uniform vec3 uRimColor;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vec3 n = normalize(vWorldNormal);
          float ndl = smoothstep(-0.28, 0.78, dot(n, uLightDir));
          float fres = pow(1.0 - clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0), 2.6);
          vec3 albedo = texture2D(uMap, vUv).rgb;
          vec3 lit = albedo * (0.08 + 0.92 * ndl) + uRimColor * fres * (0.28 + 0.45 * ndl);
          gl_FragColor = vec4(lit, 0.88);
        }
      `,
    });
    const planet = new THREE.Mesh(sharedGeo, planetMat);
    planet.name = "classicSkyPlanet";
    planet.position.set(105, 62, -90);
    planet.scale.setScalar(12);
    ctx.addToMid(planet);
    ctx.disposables.push(planetMat);

    // * Multi-band flat radial ring plane (replaces uniform torus).
    const ringTex = createPlanetRingTexture(ctx);
    const ringGeo = new THREE.RingGeometry(15.2, 25.0, 64);
    // * Remap UVs so radial rings map cleanly from center (0.5, 0.5) out to rim.
    {
      const pos = ringGeo.attributes.position;
      const uv = ringGeo.attributes.uv;
      for (let i = 0; i < pos.count; i += 1) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        uv.setXY(i, px / 50 + 0.5, py / 50 + 0.5);
      }
      uv.needsUpdate = true;
    }
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      forceSinglePass: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.name = "classicSkyPlanetRing";
    ring.rotation.x = Math.PI * 0.35;
    ring.rotation.z = 0.22;
    ring.position.copy(planet.position);
    ctx.addToMid(ring);
    ctx.disposables.push(ringGeo, ringMat);

    // * Soft Fresnel atmosphere halo — fades smoothly to zero at outer silhouette (no hard pink rim!).
    const atmoGeo = new THREE.SphereGeometry(1, 24, 20);
    const atmoMat = tsl
      ? /** @type {any} */ (tsl.createAtmoTsl(new THREE.Color(0xff55bb)))
      : new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(0xff55b5) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;
        void main() {
          // * BackSide normal faces inward; abs(dot) is 1 at center, 0 at limb edge.
          float facing = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
          // * Smooth glow peak near planet limb, dissolving strictly to 0 at sphere outer edge.
          // * AdditiveBlending multiplies RGB by alpha once — never premultiply here.
          float glow = pow(facing, 3.2) * 0.18;
          gl_FragColor = vec4(uColor, glow);
        }
      `,
    });
    const atmo = new THREE.Mesh(atmoGeo, atmoMat);
    atmo.name = "classicSkyPlanetAtmo";
    atmo.position.copy(planet.position);
    atmo.scale.setScalar(15.2);
    ctx.addToMid(atmo);
    ctx.disposables.push(atmoGeo, atmoMat);
  }

  // * Near landmark — sculpted orbiting neon club station (merged hull + dual glowing rings).
  {
    const station = new THREE.Group();
    station.name = "classicSkyStation";

    const hullParts = [];
    const hub = new THREE.CylinderGeometry(1.15, 1.35, 1.6, 8);
    hullParts.push(hub);
    const upperSpire = new THREE.CylinderGeometry(0.14, 0.55, 2.4, 8);
    upperSpire.translate(0, 1.9, 0);
    hullParts.push(upperSpire);
    const lowerSpire = new THREE.CylinderGeometry(0.45, 0.12, 1.8, 8);
    lowerSpire.translate(0, -1.6, 0);
    hullParts.push(lowerSpire);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      const arm = new THREE.BoxGeometry(0.22, 0.22, 6.2);
      arm.rotateY(a);
      hullParts.push(arm);
    }
    const mergedHull = mergeGeometries(hullParts, false);
    hullParts.forEach((g) => g.dispose());
    const hullMat = new THREE.MeshBasicMaterial({
      color: 0x3b4466,
      transparent: true,
      opacity: 0.85,
      fog: false,
    });
    if (mergedHull) {
      station.add(new THREE.Mesh(mergedHull, hullMat));
      ctx.disposables.push(mergedHull);
    }

    const neonParts = [];
    const outerDisc = new THREE.TorusGeometry(3.4, 0.15, 8, 40);
    outerDisc.rotateX(Math.PI / 2);
    neonParts.push(outerDisc);
    const innerDisc = new THREE.TorusGeometry(2.1, 0.1, 8, 32);
    innerDisc.rotateX(Math.PI / 2);
    innerDisc.translate(0, 0.45, 0);
    neonParts.push(innerDisc);
    const mergedNeon = mergeGeometries(neonParts, false);
    neonParts.forEach((g) => g.dispose());
    const discMat = new THREE.MeshBasicMaterial({
      color: 0xff2bd6,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    if (mergedNeon) {
      station.add(new THREE.Mesh(mergedNeon, discMat));
      ctx.disposables.push(mergedNeon);
    }

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x22e6ff,
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
      fog: false,
    });
    const core = new THREE.Mesh(sharedGeo, coreMat);
    core.scale.setScalar(0.95);
    station.add(core);

    station.position.set(-70, 28, -55);
    station.scale.setScalar(1.35);
    ctx.addToNear(station);
    ctx.disposables.push(hullMat, discMat, coreMat);
  }

  ctx.disposables.push(sharedGeo);
}

/**
 * @param {{ addToFar: Function, disposables: any[], createRadialTexture: Function }} ctx
 */
function createGalaxies(ctx) {
  const galaxyConfigs = [
    { pos: [-95, 100, -130], color: 0x7755bb, size: 22 },
    { pos: [120, 70, 100], color: 0x553388, size: 14 },
  ];

  const sharedTex = createRadialTexture([
    [0, "rgba(255,255,255,0.65)"],
    [0.3, "rgba(180,120,220,0.32)"],
    [1, "rgba(0,0,0,0)"],
  ], ctx);

  for (const g of galaxyConfigs) {
    const mat = new THREE.SpriteMaterial({
      map: sharedTex,
      color: g.color,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const galaxy = new THREE.Sprite(mat);
    galaxy.scale.set(g.size, g.size * 0.45, 1);
    galaxy.position.set(g.pos[0], g.pos[1], g.pos[2]);
    ctx.addToFar(galaxy);
    ctx.disposables.push(mat);
  }
}

/**
 * Two sculpted metallic UFO cruisers (replaces the old flat-grey 0x888888 12-seg domes).
 * Lathe saucer profile + brushed panel texture + glowing cockpit + equatorial nav ring.
 *
 * @param {{ addToNear: Function, disposables: any[] }} ctx
 * @param {THREE.CanvasTexture} hullTex
 * @returns {{ update: (timeMs: number) => void }}
 */
function createUfos(ctx, hullTex) {
  const ufoEntries = [];

  // * Multi-bevel saucer profile (32 segments) with recessed rim groove & underside emitter.
  const saucerPts = [
    new THREE.Vector2(0.01, -0.34),
    new THREE.Vector2(0.55, -0.32),
    new THREE.Vector2(1.18, -0.18),
    new THREE.Vector2(1.62, -0.05),
    new THREE.Vector2(1.66, 0.04),
    new THREE.Vector2(1.52, 0.14),
    new THREE.Vector2(1.12, 0.25),
    new THREE.Vector2(0.74, 0.34),
    new THREE.Vector2(0.01, 0.36),
  ];
  const sharedHullGeo = new THREE.LatheGeometry(saucerPts, 32);
  const sharedDomeGeo = new THREE.SphereGeometry(0.68, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);

  // * Equatorial nav ring + 8 running-light pips merged into 1 neon geometry per UFO.
  const ringParts = [];
  const mainRing = new THREE.TorusGeometry(1.63, 0.065, 8, 36);
  mainRing.rotateX(Math.PI / 2);
  ringParts.push(mainRing);
  for (let p = 0; p < 8; p += 1) {
    const a = (p / 8) * Math.PI * 2;
    const pip = new THREE.BoxGeometry(0.14, 0.09, 0.14);
    pip.translate(Math.cos(a) * 1.48, 0.12, Math.sin(a) * 1.48);
    ringParts.push(pip);
  }
  const underDish = new THREE.TorusGeometry(0.46, 0.05, 8, 24);
  underDish.rotateX(Math.PI / 2);
  underDish.translate(0, -0.34, 0);
  ringParts.push(underDish);
  const sharedNeonGeo = mergeGeometries(ringParts, false) ?? new THREE.TorusGeometry(1.55, 0.08, 8, 32);
  ringParts.forEach((g) => g.dispose());

  // * Shaded metallic hull material (dark gunmetal + directional rim highlight, never flat grey).
  const ufoTsl = getWebGpuTsl();
  const hullLightDir = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
  const hullMat = ufoTsl
    ? /** @type {any} */ (ufoTsl.createUfoHullTsl(hullTex, hullLightDir, new THREE.Color(0x99ccff)))
    : new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uMap: { value: hullTex },
      uLightDir: { value: hullLightDir },
      uRimTint: { value: new THREE.Color(0x6644aa) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv * vec2(3.0, 1.5);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uLightDir;
      uniform vec3 uRimTint;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 n = normalize(vWorldNormal);
        float ndl = 0.25 + 0.75 * max(0.0, dot(n, uLightDir));
        float fres = pow(1.0 - clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0), 2.4);
        vec3 base = texture2D(uMap, vUv).rgb;
        vec3 col = base * ndl + uRimTint * fres * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const domeMat = new THREE.MeshBasicMaterial({
    color: 0x22e6ff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  const ringColors = [CART_COLORS.green.hex, CART_COLORS.pink.hex];
  ctx.disposables.push(sharedHullGeo, sharedDomeGeo, sharedNeonGeo, hullMat, domeMat);

  for (let i = 0; i < 2; i += 1) {
    const ufoGroup = new THREE.Group();
    ufoGroup.name = `classicSkyUfo_${i}`;

    const hull = new THREE.Mesh(sharedHullGeo, hullMat);
    ufoGroup.add(hull);

    const dome = new THREE.Mesh(sharedDomeGeo, domeMat);
    dome.position.y = 0.28;
    ufoGroup.add(dome);

    const ringMat = new THREE.MeshBasicMaterial({
      color: ringColors[i],
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const ring = new THREE.Mesh(sharedNeonGeo, ringMat);
    ufoGroup.add(ring);

    ufoGroup.scale.setScalar(2.1);
    ctx.addToNear(ufoGroup);

    ufoEntries.push({
      group: ufoGroup,
      ringMat,
      // Both lanes clear the mast stays at the bottom of the 8 m bob and
      // stay inside the ringed planet, including near/mid sky parallax.
      orbitRadius: 80 + i * 23,
      orbitSpeed: 0.03 + i * 0.014,
      orbitHeight: 54 + i * 8,
      phaseOffset: i * Math.PI * 0.9,
    });

    ctx.disposables.push(ringMat);
  }

  /** @param {number} timeMs */
  const update = (timeMs) => {
    const t = timeMs * 0.001;
    for (let i = 0; i < ufoEntries.length; i += 1) {
      const ufo = ufoEntries[i];
      const angle = t * ufo.orbitSpeed + ufo.phaseOffset;
      ufo.group.position.set(
        Math.cos(angle) * ufo.orbitRadius,
        ufo.orbitHeight + Math.sin(angle * 2) * 8,
        Math.sin(angle) * ufo.orbitRadius,
      );
      ufo.group.rotation.y = angle + Math.PI;
      ufo.group.rotation.z = Math.sin(t * 0.7 + i * 2.1) * 0.1;
      ufo.ringMat.opacity = 0.58 + 0.22 * Math.sin(t * 3.2 + i * 1.9);
    }
  };

  // * Seat orbit at construction so UFOs never park at (0,0,0) before the first tick.
  update(0);

  return { update };
}

/**
 * Moving barrel only. The upright carriage follows the rail independently of beam tilt.
 * @returns {THREE.BufferGeometry}
 */
function buildOverheadFixtureGeometry() {
  const parts = [];
  // * Cylindrical lamp housing barrel.
  const barrel = new THREE.CylinderGeometry(0.46, 0.56, 1.45, 14);
  barrel.translate(0, 0.45, 0);
  parts.push(barrel);
  // * Rear cooling cap + heat-sink collar.
  const cap = new THREE.CylinderGeometry(0.38, 0.48, 0.4, 12);
  cap.translate(0, 1.32, 0);
  parts.push(cap);
  // * Front bezel collar around the lens.
  const bezel = new THREE.CylinderGeometry(0.6, 0.58, 0.22, 14);
  bezel.translate(0, -0.24, 0);
  parts.push(bezel);
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged ?? new THREE.BoxGeometry(1.1, 1.4, 1.1);
}

/**
 * Soft gobo-textured floor light pool (subtle prism breakup + smooth zero-alpha perimeter).
 * @param {{ disposables: any[] }} ctx
 * @returns {THREE.CanvasTexture}
 */
function createSpotlightPoolTexture(ctx) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = staticTextureContext(canvas);
  if (c) {
    const cx = size / 2;
    const cy = size / 2;
    const base = c.createRadialGradient(cx, cy, 0, cx, cy, cx);
    base.addColorStop(0, "rgba(255,255,255,0.82)");
    base.addColorStop(0.28, "rgba(255,255,255,0.42)");
    base.addColorStop(0.62, "rgba(255,255,255,0.12)");
    base.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = base;
    c.fillRect(0, 0, size, size);

    // * Subtle radial gobo petals — breaks up the sterile uniform circle without harsh edges.
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const px = cx + Math.cos(a) * 20;
      const py = cy + Math.sin(a) * 20;
      const petal = c.createRadialGradient(px, py, 0, px, py, 16);
      petal.addColorStop(0, "rgba(255,255,255,0.22)");
      petal.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = petal;
      c.fillRect(0, 0, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  ctx.disposables.push(tex);
  return tex;
}

/**
 * Volumetric Fresnel spotlight cone material — single draw per lamp (replaces 3 nested
 * hard-edged cylinders). Smoothly fades at silhouette edges via view-normal Fresnel, fades
 * at aperture and floor foot, and modulates with drifting club smoke.
 *
 * @param {THREE.Color} baseColor
 * @param {number} baseOpacity
 * @returns {THREE.ShaderMaterial}
 */
function createVolumetricBeamMaterial(baseColor, baseOpacity) {
  const tsl = getWebGpuTsl();
  if (tsl) return /** @type {any} */ (tsl.createVolumetricBeamTsl(baseColor, baseOpacity));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    uniforms: {
      uColor: { value: baseColor.clone() },
      uOpacity: { value: baseOpacity },
      uTime: { value: 0 },
      uPhase: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        // * Fresnel core falloff: brightest along beam centerline, strictly 0 at silhouette rim.
        float ndv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
        float edge = pow(ndv, 1.85);

        // * Smooth longitudinal envelope: UV.y = 0 (floor foot) .. 1 (lamp aperture).
        // * Reaches cleanly down to the dancefloor without flooding wide-shot foregrounds.
        float footFade = smoothstep(0.0, 0.15, vUv.y);
        float topFade = smoothstep(1.0, 0.9, vUv.y);
        float distFalloff = 0.56 + 0.44 * vUv.y;

        // * Soft drifting club-haze wisps scrolling through the light cone.
        float w1 = sin(vWorldPos.y * 0.24 - uTime * 0.42 + uPhase + sin(vWorldPos.x * 0.14 + uTime * 0.2));
        float w2 = cos(vWorldPos.z * 0.19 + vWorldPos.y * 0.16 + uTime * 0.31 - uPhase);
        float haze = 0.82 + 0.18 * (0.55 * w1 + 0.45 * w2);

        // * Subtle hot centerline highlight near the lamp aperture.
        // * AdditiveBlending uses SRC_ALPHA * RGB — do NOT premultiply col by alpha.
        float coreBoost = pow(ndv, 4.2) * smoothstep(0.2, 0.95, vUv.y) * 0.48;
        float alpha = clamp((edge * haze + coreBoost * 0.5) * footFade * topFade * distFalloff * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0), coreBoost * 0.45);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mat.userData.baseOpacity = baseOpacity;
  return mat;
}

/**
 * Overhead 5-spot moving-head rig: angled/sweeping targets, single-pass Fresnel volumetric
 * cones (5 draws vs old 15), instanced overhead fixture cans + emissive lenses (2 draws),
 * and soft gobo floor pools.
 *
 * @param {{ platformTopY: number, recordSurfaceGlowY: number, pitInnerRadius: number }} yRefs
 * @param {{ addToScene: Function, disposables: any[] }} ctx
 * @param {THREE.CanvasTexture} hullTex
 * @returns {{
 *   update: (
 *     timeMs: number,
 *     reactive?: { accentColor: THREE.Color, intensityMul: number, koT: number, hasLeader: boolean } | null,
 *   ) => void,
 * }}
 */
function createSpotlightSystem(yRefs, ctx, hullTex) {
  const { platformTopY, recordSurfaceGlowY } = yRefs;
  const spotlightBeamAxisY = new THREE.Vector3(0, 1, 0);
  const spotlightBeamMid = new THREE.Vector3();
  const spotlightBeamDir = new THREE.Vector3();
  const spotlightLightPosScratch = new THREE.Vector3();
  const spotlightTargetScratch = new THREE.Vector3();
  const fixtureDummy = new THREE.Object3D();

  const spotlightPoolTexture = createSpotlightPoolTexture(ctx);
  // * Unit-height open-ended tapered cone: scaled to exact source→target length each tick.
  const sharedBeamGeo = new THREE.CylinderGeometry(0.42, 3.05, 1.0, 28, 1, true);
  const sharedGlowGeo = new THREE.CircleGeometry(5.6, 40);
  ctx.disposables.push(sharedBeamGeo, sharedGlowGeo);

  const spotlightConfigs = [
    { color: CART_COLORS.pink.hex, angleDeg: -90, driftSpeed: 0.056, sweepSpeed: 0.28, phase: 0.0 },
    { color: CART_COLORS.blue.hex, angleDeg: -18, driftSpeed: 0.0455, sweepSpeed: 0.23, phase: 1.4 },
    { color: CART_COLORS.green.hex, angleDeg: 54, driftSpeed: 0.0525, sweepSpeed: 0.31, phase: 2.8 },
    { color: CART_COLORS.yellow.hex, angleDeg: 126, driftSpeed: 0.0385, sweepSpeed: 0.21, phase: 4.2 },
    { color: CART_COLORS.neonOrange.hex, angleDeg: 198, driftSpeed: 0.049, sweepSpeed: 0.26, phase: 5.6 },
  ];

  // * Instanced overhead moving-head fixture housings + glowing aperture lenses (2 draws total).
  const fixtureGeo = buildOverheadFixtureGeometry();
  const fixtureMat = new THREE.MeshStandardMaterial({
    map: hullTex,
    color: 0x9aa4c2,
    emissive: 0x16182a,
    emissiveIntensity: 0.65,
    metalness: 0.72,
    roughness: 0.42,
    fog: false,
  });
  const fixtureMesh = new THREE.InstancedMesh(fixtureGeo, fixtureMat, spotlightConfigs.length);
  fixtureMesh.name = "classicOverheadSpotFixtures";
  fixtureMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fixtureMesh.frustumCulled = false;
  ctx.addToScene(fixtureMesh);
  registerMirrorExclude(fixtureMesh);

  const lensGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16);
  lensGeo.translate(0, -0.32, 0);
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    fog: false,
  });
  const lensMesh = new THREE.InstancedMesh(lensGeo, lensMat, spotlightConfigs.length);
  lensMesh.name = "classicOverheadSpotLenses";
  lensMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  lensMesh.frustumCulled = false;
  ctx.addToScene(lensMesh);
  registerMirrorExclude(lensMesh);
  ctx.disposables.push(fixtureMesh, lensMesh, fixtureGeo, fixtureMat, lensGeo, lensMat);

  const spotlightPositionRadius = CONFIG.record.radius * 0.74;
  const spotlightHeight = 25.5;
  const rail = buildLampRail(spotlightPositionRadius, spotlightHeight, yRefs.pitInnerRadius + 79.7, hullTex);
  const carriage = new THREE.InstancedMesh(buildLampCarriage(), fixtureMat, spotlightConfigs.length);
  carriage.name = "classicLampCarriages";
  carriage.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  carriage.frustumCulled = false;
  for (const mesh of [rail, carriage]) {
    ctx.addToScene(mesh);
    registerMirrorExclude(mesh);
  }
  ctx.disposables.push(rail.geometry, rail.material, carriage.geometry, carriage);

  function positionSpotlightBeam(beamMesh, source, target, idx, lampAngle) {
    spotlightBeamDir.copy(source).sub(target);
    const len = Math.max(0.1, spotlightBeamDir.length());
    spotlightBeamDir.divideScalar(len);

    beamMesh.position.copy(spotlightBeamMid.copy(source).add(target).multiplyScalar(0.5));
    beamMesh.quaternion.setFromUnitVectors(spotlightBeamAxisY, spotlightBeamDir);
    beamMesh.scale.set(1, len, 1);

    fixtureDummy.position.copy(source);
    fixtureDummy.quaternion.copy(beamMesh.quaternion);
    fixtureDummy.scale.setScalar(1);
    fixtureDummy.updateMatrix();
    fixtureMesh.setMatrixAt(idx, fixtureDummy.matrix);
    lensMesh.setMatrixAt(idx, fixtureDummy.matrix);
    fixtureDummy.rotation.set(0, Math.PI / 2 - lampAngle, 0);
    fixtureDummy.updateMatrix();
    carriage.setMatrixAt(idx, fixtureDummy.matrix);
  }

  const spotlightEntries = [];
  // * Compensate diagonal throw distance + wider penumbra so vinyl grooves catch rich colored sheen.
  const spotlightIntensity = 79.2;
  const spotlightDriftAmplitudeRad = (16 * Math.PI) / 180;
  // * Tuned for single-multiply AdditiveBlending: silky luminous shafts matching baseline energy.
  const BEAM_BASE_OPACITY = 0.19;

  for (let i = 0; i < spotlightConfigs.length; i += 1) {
    const cfg = spotlightConfigs[i];
    const baseColor = new THREE.Color(cfg.color);
    const baseAngleRad = (cfg.angleDeg * Math.PI) / 180;
    const position = new THREE.Vector3(
      Math.cos(baseAngleRad) * spotlightPositionRadius,
      spotlightHeight,
      Math.sin(baseAngleRad) * spotlightPositionRadius,
    );
    const target = new THREE.Vector3(
      Math.cos(baseAngleRad + 0.32) * (CONFIG.record.radius * 0.64),
      platformTopY,
      Math.sin(baseAngleRad + 0.32) * (CONFIG.record.radius * 0.64),
    );

    const light = new THREE.SpotLight(cfg.color, spotlightIntensity, 68, Math.PI / 8.0, 0.45, 1.05);
    light.position.copy(position);
    light.target.position.copy(target);
    ctx.addToScene(light);
    ctx.addToScene(light.target);

    const beamMat = createVolumetricBeamMaterial(baseColor, BEAM_BASE_OPACITY);
    beamMat.uniforms.uPhase.value = cfg.phase;
    const beamMesh = new THREE.Mesh(sharedBeamGeo, beamMat);
    beamMesh.name = `classicSpotBeam_${i}`;
    beamMesh.renderOrder = 3;
    positionSpotlightBeam(beamMesh, position, target, i, baseAngleRad);
    ctx.addToScene(beamMesh);
    registerMirrorExclude(beamMesh);

    lensMesh.setColorAt(i, baseColor);

    const glowMat = new THREE.MeshBasicMaterial({
      map: spotlightPoolTexture,
      color: baseColor.clone(),
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      forceSinglePass: true,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    glowMat.userData.baseOpacity = 0.36;
    const glowMesh = new THREE.Mesh(sharedGlowGeo, glowMat);
    glowMesh.rotation.x = -Math.PI / 2;
    glowMesh.position.set(target.x, recordSurfaceGlowY, target.z);
    glowMesh.renderOrder = 2;
    ctx.addToScene(glowMesh);
    registerMirrorExclude(glowMesh);
    ctx.disposables.push(beamMat, glowMat);

    spotlightEntries.push({
      light,
      beamMesh,
      beamMat,
      glowMesh,
      glowMat,
      baseColor,
      baseIntensity: spotlightIntensity,
      baseAngleRad,
      driftSpeed: cfg.driftSpeed,
      sweepSpeed: cfg.sweepSpeed,
      phase: cfg.phase,
      index: i,
    });
  }

  fixtureMesh.instanceMatrix.needsUpdate = true;
  carriage.instanceMatrix.needsUpdate = true;
  lensMesh.instanceMatrix.needsUpdate = true;
  if (lensMesh.instanceColor) lensMesh.instanceColor.needsUpdate = true;

  const _spotReactiveColor = new THREE.Color();

  return {
    /**
     * @param {number} timeMs
     * @param {{ accentColor: THREE.Color, intensityMul: number, koT: number, hasLeader: boolean } | null} [reactive]
     */
    update: (timeMs, reactive = null) => {
      const nowSec = timeMs * 0.001;
      const leaderMix = reactive?.hasLeader ? 0.16 : 0;
      const koT = reactive?.koT ?? 0;
      const intensityMul = reactive?.intensityMul ?? 1;
      const wantsReactiveTint = leaderMix > 0 || koT > 0;

      for (let i = 0; i < spotlightEntries.length; i += 1) {
        const entry = spotlightEntries[i];
        const drift =
          Math.sin(nowSec * entry.driftSpeed * Math.PI * 2 + entry.phase) *
          spotlightDriftAmplitudeRad;
        const lampAngle = entry.baseAngleRad + drift;

        spotlightLightPosScratch.set(
          Math.cos(lampAngle) * spotlightPositionRadius,
          spotlightHeight,
          Math.sin(lampAngle) * spotlightPositionRadius,
        );

        // * Angled rave sweep: targets trace the vinyl groove band (r ~13.7..19.5 m, strictly
        // * clear of the 7 m center label) so beams cross organically without blowing out the label.
        const aimAngle = lampAngle + 0.38 * Math.sin(nowSec * entry.sweepSpeed + entry.phase * 1.3);
        const aimRadius = CONFIG.record.radius * (0.63 + 0.11 * Math.cos(nowSec * entry.sweepSpeed * 0.72 + entry.phase));
        spotlightTargetScratch.set(
          Math.cos(aimAngle) * aimRadius,
          platformTopY,
          Math.sin(aimAngle) * aimRadius,
        );

        entry.light.position.copy(spotlightLightPosScratch);
        entry.light.target.position.copy(spotlightTargetScratch);
        entry.light.target.updateMatrix();
        positionSpotlightBeam(entry.beamMesh, spotlightLightPosScratch, spotlightTargetScratch, i, lampAngle);
        entry.glowMesh.position.set(
          spotlightTargetScratch.x,
          recordSurfaceGlowY,
          spotlightTargetScratch.z,
        );
        entry.glowMesh.rotation.z = nowSec * 0.18 + entry.phase;

        const wobble = 0.88 + 0.12 * Math.sin(nowSec * 1.05 + entry.phase);
        entry.light.intensity = entry.baseIntensity * wobble * intensityMul;
        entry.beamMat.uniforms.uTime.value = nowSec;

        if (wantsReactiveTint && reactive) {
          _spotReactiveColor
            .copy(entry.baseColor)
            .lerp(reactive.accentColor, leaderMix + koT * 0.45);
          entry.light.color.copy(_spotReactiveColor);
          entry.beamMat.uniforms.uColor.value.copy(_spotReactiveColor);
          entry.beamMat.uniforms.uOpacity.value =
            (entry.beamMat.userData.baseOpacity ?? BEAM_BASE_OPACITY) * (1 + koT * 0.65);
          entry.glowMat.color.copy(_spotReactiveColor);
          entry.glowMat.opacity = (entry.glowMat.userData.baseOpacity ?? 0.36) * (1 + koT * 0.6);
        } else {
          entry.light.color.copy(entry.baseColor);
          entry.beamMat.uniforms.uColor.value.copy(entry.baseColor);
          entry.beamMat.uniforms.uOpacity.value =
            entry.beamMat.userData.baseOpacity ?? BEAM_BASE_OPACITY;
          entry.glowMat.color.copy(entry.baseColor);
          entry.glowMat.opacity = entry.glowMat.userData.baseOpacity ?? 0.36;
        }
      }
      fixtureMesh.instanceMatrix.needsUpdate = true;
      carriage.instanceMatrix.needsUpdate = true;
      lensMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Low-lying, mirror-excluded drifting club-haze curtain hovering above the outer pit/moat
 * rim (1 draw call). Gives lower lasers and booths a subtle airborne medium without lifting
 * Rule 3 dancefloor blacks or touching the floor.
 *
 * @param {number} pitInnerRadius
 * @param {{ addToScene: Function, disposables: any[] }} ctx
 * @returns {{ update: (timeMs: number) => void }}
 */
function createMoatClubHaze(pitInnerRadius, ctx) {
  const hazeRadius = pitInnerRadius - 0.6;
  const hazeHeight = 5.4;
  const geo = new THREE.CylinderGeometry(hazeRadius + 2.2, hazeRadius - 1.2, hazeHeight, 64, 1, true);
  const hazeTsl = getWebGpuTsl();
  const mat = hazeTsl
    ? /** @type {any} */ (hazeTsl.createMoatClubHazeTsl({
        pink: CART_COLORS.pink.hex,
        cyan: CART_COLORS.blue.hex,
        violet: 0x6b22d6,
      }))
    : new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uPink: { value: new THREE.Color(CART_COLORS.pink.hex) },
      uCyan: { value: new THREE.Color(CART_COLORS.blue.hex) },
      uViolet: { value: new THREE.Color(0x6b22d6) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPink;
      uniform vec3 uCyan;
      uniform vec3 uViolet;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        float ang = atan(vWorldPos.z, vWorldPos.x);
        // * Smooth vertical bell — strictly 0 at both top and bottom borders (zero hard edges).
        float vEnv = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.38, vUv.y);
        // * Drifting wispy smoke patches around the perimeter.
        float w1 = 0.5 + 0.5 * sin(ang * 5.0 + uTime * 0.18 + sin(ang * 3.0 - uTime * 0.11));
        float w2 = 0.5 + 0.5 * cos(ang * 9.0 - uTime * 0.24 + vUv.y * 4.5);
        float puff = smoothstep(0.22, 0.92, w1 * 0.6 + w2 * 0.4);

        vec3 tint = mix(uViolet, mix(uPink, uCyan, 0.5 + 0.5 * sin(ang * 2.0 + uTime * 0.14)), 0.45);
        // * AdditiveBlending multiplies RGB by alpha once — subtle glowing rim haze.
        float alpha = vEnv * puff * 0.072;
        gl_FragColor = vec4(tint, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "classicMoatClubHaze";
  mesh.position.y = 0.35;
  mesh.renderOrder = 2;
  ctx.addToScene(mesh);
  registerMirrorExclude(mesh);
  ctx.disposables.push(geo, mat);

  return {
    /** @param {number} timeMs */
    update(timeMs) {
      mat.uniforms.uTime.value = timeMs * 0.001;
    },
  };
}

/**
 * Initializes the space-skybox environment: starfield, soft nebulae, textured ringed planet,
 * moon, club station, sculpted UFOs, Fresnel volumetric spotlights + overhead fixtures, and
 * subtle moat club haze. Tracks all objects/disposables for clean teardown via
 * {@link disposeSceneExtras}.
 *
 * @param {THREE.Scene} scene Root scene.
 * @param {number} pitInnerRadius Inner pit radius from the active level.
 * @param {{ enabled?: boolean }} [options]
 * @returns {{
 *   scene: THREE.Scene,
 *   sceneRoots: THREE.Object3D[],
 *   disposables: any[],
 *   disposed: boolean,
 *   update: (timeMs: number, camera?: THREE.Camera | null) => void,
 * }}
 */
export function initSceneExtras(scene, pitInnerRadius, options = {}) {
  const enabled = options.enabled !== false;
  if (!enabled) {
    return {
      scene,
      sceneRoots: [],
      disposables: [],
      disposed: false,
      update: () => {},
    };
  }

  const disposables = [];
  const sceneRoots = [];

  const skyRoot = new THREE.Group();
  skyRoot.name = "classicSkyRoot";
  const skyFar = new THREE.Group();
  skyFar.name = "classicSkyFar";
  const skyMid = new THREE.Group();
  skyMid.name = "classicSkyMid";
  const skyNear = new THREE.Group();
  skyNear.name = "classicSkyNear";
  skyRoot.add(skyFar, skyMid, skyNear);
  scene.add(skyRoot);
  sceneRoots.push(skyRoot);
  registerMirrorExclude(skyRoot);

  const ctx = {
    disposables,
    addToScene: (obj) => {
      scene.add(obj);
      sceneRoots.push(obj);
      return obj;
    },
    addToFar: (obj) => {
      skyFar.add(obj);
      return obj;
    },
    addToMid: (obj) => {
      skyMid.add(obj);
      return obj;
    },
    addToNear: (obj) => {
      skyNear.add(obj);
      return obj;
    },
    createRadialTexture: (stops) => createRadialTexture(stops, ctx),
  };

  const hullTex = createHullMetalTexture(ctx);
  const neonVoidSkyMat = createNeonVoidSky(ctx);
  createStarfield(ctx);
  createNebulaClouds(ctx);
  createPlanets(ctx);
  createGalaxies(ctx);
  const ufos = createUfos(ctx, hullTex);

  const platformTopY = CONFIG.record.y + CONFIG.record.thickness / 2;
  const recordSurfaceGlowY =
    platformTopY + CONFIG.record.surface.concentricRings.yOffset + 0.018;

  const spotlights = createSpotlightSystem({ platformTopY, recordSurfaceGlowY, pitInnerRadius }, ctx, hullTex);
  const moatHaze = createMoatClubHaze(pitInnerRadius, ctx);

  return {
    scene,
    sceneRoots,
    disposables,
    disposed: false,
    /**
     * @param {number} timeMs
     * @param {THREE.Camera | null | undefined} [camera]
     */
    update: (timeMs, camera) => {
      if (!skyRoot.visible) {
        return;
      }
      const t = timeMs * 0.001;
      if (neonVoidSkyMat?.uniforms?.uTime) {
        neonVoidSkyMat.uniforms.uTime.value = t;
      }
      const baseYaw = t * SKY_YAW_RAD_PER_SEC;
      skyFar.rotation.y = baseYaw;
      skyMid.rotation.y = baseYaw * 1.12;
      skyNear.rotation.y = baseYaw * SKY_NEAR_YAW_MUL;
      if (camera) {
        const cx = camera.position.x;
        const cz = camera.position.z;
        skyFar.position.x = -cx * SKY_PARALLAX_FAR;
        skyFar.position.z = -cz * SKY_PARALLAX_FAR;
        skyMid.position.x = -cx * SKY_PARALLAX_MID;
        skyMid.position.z = -cz * SKY_PARALLAX_MID;
        skyNear.position.x = -cx * SKY_PARALLAX_NEAR;
        skyNear.position.z = -cz * SKY_PARALLAX_NEAR;
      }
      ufos.update(timeMs);
      moatHaze.update(timeMs);
      const reactive = sampleArenaReactive(timeMs);
      spotlights.update(timeMs, reactive);
    },
  };
}

/**
 * Removes all scene-extras objects from the scene and disposes their geometries,
 * materials, and textures. Idempotent.
 *
 * @param {ReturnType<typeof initSceneExtras> | null | undefined} extras
 */
export function disposeSceneExtras(extras) {
  if (!extras || extras.disposed) return;
  extras.disposed = true;
  if (Array.isArray(extras.sceneRoots) && extras.scene) {
    for (const root of extras.sceneRoots) {
      unregisterMirrorExclude(root);
      extras.scene.remove(root);
    }
    extras.sceneRoots.length = 0;
  }
  if (Array.isArray(extras.disposables)) {
    for (const item of extras.disposables) {
      if (item && typeof item.dispose === "function") item.dispose();
    }
    extras.disposables.length = 0;
  }
}
