/**
 * cartRaveUltraFx.js — Cart Rave WebGPU Ultra atmosphere, spatial neon GI bounce,
 * per-cart neon underglow grounding, GPU-animated club motes, and bouncing sparks (M4 GFX-06).
 *
 * Imported ONLY by `src/webgpu/webgpuBackend.js` (0 KB on WebGL). Purely client-local
 * visual layer — zero physics or netcode impact.
 */

import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn,
  uniform,
  uv,
  attribute,
  positionLocal,
  float,
  vec3,
  vec4,
  length,
  smoothstep,
  sin,
  cos,
  exp,
  clamp,
  mix,
} from "three/tsl";
import { CART_COLORS } from "../../shared/palette.js";

/** Spatial neon GI probe anchors matching Cart Rave's 4 DJ booths + center spindle. */
const BOOTH_PROBES = [
  { x: 0, z: -27, color: new THREE.Color(CART_COLORS.pink.hex) },
  { x: 27, z: 0, color: new THREE.Color(CART_COLORS.yellow.hex) },
  { x: 0, z: 27, color: new THREE.Color(CART_COLORS.blue.hex) },
  { x: -27, z: 0, color: new THREE.Color(CART_COLORS.green.hex) },
  { x: 0, z: 0, color: new THREE.Color(0x9b4dff) },
];

const MAX_SPARKS = 320;
const MOTE_COUNT = 240;
const MAX_UNDERGLOW = 8;

const _tmpColor = new THREE.Color();
const _probeAccum = new THREE.Color();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

/**
 * Creates a TSL radial neon underglow disc material for cart floor grounding.
 * @param {THREE.Color} initialColor
 */
function createUnderglowMaterial(initialColor) {
  const uColor = uniform(initialColor.clone());
  const uOpacity = uniform(0.0);
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -32,
  });
  const outNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0);
    const d = length(p);
    // * Soft ring around the dark contact shadow core: fades out at center so dark wheel
    // * contact shadow stays crisp, peaks around the chassis rim, then feathers smoothly.
    const innerCut = smoothstep(0.22, 0.56, d);
    const outerFade = float(1.0).sub(smoothstep(0.45, 1.0, d));
    const halo = innerCut.mul(outerFade).mul(outerFade);
    const alpha = clamp(halo.mul(uOpacity), 0.0, 1.0);
    return vec4(uColor.mul(1.15), alpha);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return { mat, uColor, uOpacity };
}

/**
 * Creates 240 GPU-animated illuminated club atmosphere motes drifting through spotlight cones.
 */
function createClubMotesMesh() {
  const baseGeo = new THREE.PlaneGeometry(0.14, 0.14);
  const seeds = new Float32Array(MOTE_COUNT * 4);
  const colors = new Float32Array(MOTE_COUNT * 3);
  const palette = [
    new THREE.Color(CART_COLORS.pink.hex),
    new THREE.Color(CART_COLORS.blue.hex),
    new THREE.Color(CART_COLORS.yellow.hex),
    new THREE.Color(0x9b5cff),
  ];

  for (let i = 0; i < MOTE_COUNT; i += 1) {
    // * Deterministic golden-angle distribution over the outer vinyl & rim airspace.
    const angle = i * 2.3999632;
    const rad = 5.5 + ((i * 19.37) % 1) * 21.5;
    const y0 = 0.8 + ((i * 7.13) % 1) * 7.5;
    const phase = ((i * 3.71) % 1) * Math.PI * 2;
    seeds[i * 4 + 0] = Math.cos(angle) * rad;
    seeds[i * 4 + 1] = y0;
    seeds[i * 4 + 2] = Math.sin(angle) * rad;
    seeds[i * 4 + 3] = phase;

    const c = palette[i % palette.length];
    colors[i * 3 + 0] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  baseGeo.setAttribute("aMoteSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  baseGeo.setAttribute("aMoteColor", new THREE.InstancedBufferAttribute(colors, 3));

  const uTime = uniform(0.0);
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    forceSinglePass: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const aSeed = attribute("aMoteSeed", "vec4");
  const aCol = attribute("aMoteColor", "vec3");

  // * 100% GPU-animated gentle upward drift & spiral shimmer (zero CPU per-mote updates).
  mat.positionNode = Fn(() => {
    const t = uTime.mul(0.55).add(aSeed.w);
    const driftX = aSeed.x.add(sin(t.mul(0.8).add(aSeed.w)).mul(0.9));
    const driftY = aSeed.y.add(sin(t.mul(0.5).add(aSeed.w.mul(1.7))).mul(0.65));
    const driftZ = aSeed.z.add(cos(t.mul(0.75).sub(aSeed.w)).mul(0.9));
    return positionLocal.add(vec3(driftX, driftY, driftZ));
  })();

  const fragNode = Fn(() => {
    const p = uv().sub(0.5).mul(2.0);
    const d = length(p);
    const glow = exp(d.mul(d).mul(-5.5)).mul(float(1.0).sub(smoothstep(0.7, 1.0, d)));
    const twinkle = float(0.45).add(float(0.55).mul(sin(uTime.mul(2.4).add(aSeed.w.mul(3.0)))));
    return vec4(aCol.mul(1.35), glow.mul(twinkle).mul(0.42));
  })();
  mat.colorNode = fragNode.rgb;
  mat.opacityNode = fragNode.a;

  const mesh = new THREE.InstancedMesh(baseGeo, mat, MOTE_COUNT);
  mesh.name = "cartRaveUltraClubMotes";
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  // * Identity instance matrices — world offsets live in aMoteSeed + GPU positionNode.
  _mat4.identity();
  for (let i = 0; i < MOTE_COUNT; i += 1) mesh.setMatrixAt(i, _mat4);
  mesh.instanceMatrix.needsUpdate = true;
  return { mesh, geo: baseGeo, mat, uTime };
}

/**
 * Manages Cart Rave WebGPU Ultra GI bounce light, per-cart neon underglows,
 * bouncing wheel/impact sparks, and GPU-animated illuminated club motes.
 */
class CartRaveUltraFxController {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "cartRaveUltraFxGroup";

    // 1. Spatial neon GI bounce light (samples nearby DJ booths for moving carts)
    this.bounceLight = new THREE.PointLight(0xff2bd6, 18, 22, 1.7);
    this.bounceLight.position.set(0, 3.2, 0);
    this.group.add(this.bounceLight);

    // 2. GPU-animated club atmosphere motes
    this.motes = createClubMotesMesh();
    this.group.add(this.motes.mesh);

    // 3. Per-cart neon floor underglow pool
    this.underglowGeo = new THREE.PlaneGeometry(3.4, 3.4);
    this.underglowGeo.rotateX(-Math.PI / 2);
    /** @type {Array<{ mesh: THREE.Mesh, mat: any, uColor: any, uOpacity: any }>} */
    this.underglows = [];
    for (let i = 0; i < MAX_UNDERGLOW; i += 1) {
      const { mat, uColor, uOpacity } = createUnderglowMaterial(new THREE.Color(0xff2bd6));
      const mesh = new THREE.Mesh(this.underglowGeo, mat);
      mesh.name = "cartRaveUnderglow";
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = -1;
      this.group.add(mesh);
      this.underglows.push({ mesh, mat, uColor, uOpacity });
    }

    // 4. Bouncing neon GPU sparks (boost rear wheels + ram/KO bursts)
    this.sparkGeo = new THREE.ConeGeometry(0.032, 0.42, 4, 1);
    this.sparkMat = new MeshBasicNodeMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.sparksMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_SPARKS);
    this.sparksMesh.name = "cartRaveUltraSparks";
    this.sparksMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparksMesh.frustumCulled = false;
    this.sparksMesh.count = 0;
    this.sparksMesh.renderOrder = 8;
    this.group.add(this.sparksMesh);

    this.sPos = new Float32Array(MAX_SPARKS * 3);
    this.sVel = new Float32Array(MAX_SPARKS * 3);
    this.sAge = new Float32Array(MAX_SPARKS);
    this.sLife = new Float32Array(MAX_SPARKS);
    this.sColor = new Float32Array(MAX_SPARKS * 3);
    this.sActive = new Uint8Array(MAX_SPARKS);
    this.sCursor = 0;
    this._boostEmitAccum = 0;

    scene.add(this.group);
  }

  /**
   * Emits a burst of floor-bouncing neon sparks at (x, y, z).
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} colorHex
   * @param {number} count
   * @param {number} [speedMul=1]
   */
  emitSparks(x, y, z, colorHex, count, speedMul = 1) {
    _tmpColor.setHex(colorHex >>> 0).lerp(new THREE.Color(0xffffff), 0.35);
    const n = Math.min(48, Math.max(1, count));
    for (let i = 0; i < n; i += 1) {
      const idx = this.sCursor;
      this.sCursor = (this.sCursor + 1) % MAX_SPARKS;
      const i3 = idx * 3;
      this.sPos[i3] = x + (Math.random() - 0.5) * 0.45;
      this.sPos[i3 + 1] = Math.max(0.08, y + Math.random() * 0.25);
      this.sPos[i3 + 2] = z + (Math.random() - 0.5) * 0.45;

      const ang = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 8.5) * speedMul;
      this.sVel[i3] = Math.cos(ang) * spd;
      this.sVel[i3 + 1] = (2.4 + Math.random() * 5.2) * speedMul;
      this.sVel[i3 + 2] = Math.sin(ang) * spd;

      this.sAge[idx] = 0;
      this.sLife[idx] = 0.28 + Math.random() * 0.34;
      this.sColor[i3] = _tmpColor.r;
      this.sColor[i3 + 1] = _tmpColor.g;
      this.sColor[i3 + 2] = _tmpColor.b;
      this.sActive[idx] = 1;
    }
  }

  /**
   * Steps spatial GI bounce, cart neon underglows, club motes, and bouncing sparks.
   * @param {Array<any>} allCarts
   * @param {number} nowMs
   * @param {number} dtSec
   */
  update(allCarts, nowMs, dtSec) {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.motes.uTime.value = nowMs * 0.001;

    // 1. Update per-cart neon underglows & emit rear-wheel boost sparks
    this._boostEmitAccum += dt;
    const emitBoostTick = this._boostEmitAccum >= 0.04;
    if (emitBoostTick) this._boostEmitAccum = 0;

    let heroCart = null;
    for (let i = 0; i < MAX_UNDERGLOW; i += 1) {
      const slot = this.underglows[i];
      const cart = allCarts[i];
      if (!cart || !cart.mesh || !cart.mesh.visible || cart.isShattering) {
        slot.mesh.visible = false;
        continue;
      }
      if (!cart.isNPC && !heroCart) heroCart = cart;
      const px = cart.mesh.position.x;
      const py = cart.mesh.position.y;
      const pz = cart.mesh.position.z;
      const r = Math.hypot(px, pz);
      const onDeck = r >= 3.85 && r <= 24.8 && py >= -0.3 && py <= 2.4;
      if (!onDeck) {
        slot.mesh.visible = false;
        continue;
      }
      const heightFade = 1 - Math.min(1, Math.max(0, (py - 0.35) / 1.8));
      slot.mesh.visible = heightFade > 0.05;
      slot.mesh.position.set(px, 0.035, pz);
      slot.uColor.value.setHex((cart.cartColor ?? 0xff2bd6) >>> 0);
      slot.uOpacity.value = (cart.isBoosting ? 0.42 : 0.24) * heightFade;

      if (emitBoostTick && cart.isBoosting) {
        this.emitSparks(px, 0.14, pz, cart.cartColor ?? 0xff2bd6, 3, 0.85);
      }
    }

    // 2. Spatial GI bounce light follows the local hero cart and blends nearby booth hues
    const focus = heroCart || allCarts[0];
    if (focus?.mesh) {
      const fx = focus.mesh.position.x;
      const fz = focus.mesh.position.z;
      _probeAccum.setRGB(0, 0, 0);
      let wSum = 0;
      for (let i = 0; i < BOOTH_PROBES.length; i += 1) {
        const p = BOOTH_PROBES[i];
        const d2 = (fx - p.x) * (fx - p.x) + (fz - p.z) * (fz - p.z) + 36;
        const w = 1 / d2;
        _probeAccum.r += p.color.r * w;
        _probeAccum.g += p.color.g * w;
        _probeAccum.b += p.color.b * w;
        wSum += w;
      }
      if (wSum > 0) {
        _probeAccum.multiplyScalar(1 / wSum);
        this.bounceLight.color.lerp(_probeAccum, Math.min(1, dt * 6));
      }
      this.bounceLight.position.set(fx, 3.0, fz);
    }

    // 3. Step bouncing neon sparks (gravity + floor bounce at y = 0.05)
    let visibleCount = 0;
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      if (!this.sActive[i]) continue;
      this.sAge[i] += dt;
      if (this.sAge[i] >= this.sLife[i]) {
        this.sActive[i] = 0;
        continue;
      }
      const i3 = i * 3;
      this.sVel[i3 + 1] -= 19.5 * dt;
      this.sPos[i3] += this.sVel[i3] * dt;
      this.sPos[i3 + 1] += this.sVel[i3 + 1] * dt;
      this.sPos[i3 + 2] += this.sVel[i3 + 2] * dt;

      // * Bounce cleanly off the vinyl deck
      if (this.sPos[i3 + 1] < 0.05) {
        const r = Math.hypot(this.sPos[i3], this.sPos[i3 + 2]);
        if (r >= 3.7 && r <= 25.0) {
          this.sPos[i3 + 1] = 0.05;
          this.sVel[i3 + 1] = Math.abs(this.sVel[i3 + 1]) * 0.45;
          this.sVel[i3] *= 0.82;
          this.sVel[i3 + 2] *= 0.82;
        }
      }

      const lifeT = this.sAge[i] / this.sLife[i];
      const fade = 1 - lifeT;
      _pos.set(this.sPos[i3], this.sPos[i3 + 1], this.sPos[i3 + 2]);
      _dir.set(this.sVel[i3], this.sVel[i3 + 1], this.sVel[i3 + 2]);
      const spd = _dir.length();
      if (spd > 0.05) {
        _dir.divideScalar(spd);
        _quat.setFromUnitVectors(_up, _dir);
      } else {
        _quat.identity();
      }
      const stretch = Math.min(2.2, Math.max(0.4, spd * 0.14)) * fade;
      const thick = 0.75 * fade;
      _scale.set(thick, stretch, thick);
      _mat4.compose(_pos, _quat, _scale);
      this.sparksMesh.setMatrixAt(visibleCount, _mat4);
      _tmpColor.setRGB(this.sColor[i3] * fade, this.sColor[i3 + 1] * fade, this.sColor[i3 + 2] * fade);
      this.sparksMesh.setColorAt(visibleCount, _tmpColor);
      visibleCount += 1;
    }
    this.sparksMesh.count = visibleCount;
    if (visibleCount > 0) {
      this.sparksMesh.instanceMatrix.needsUpdate = true;
      if (this.sparksMesh.instanceColor) this.sparksMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    this.motes.geo.dispose();
    this.motes.mat.dispose();
    this.underglowGeo.dispose();
    for (const u of this.underglows) u.mat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
  }
}

/** @type {CartRaveUltraFxController | null} */
let activeUltraFx = null;

/**
 * Installs (or replaces) the Cart Rave WebGPU Ultra FX layer on `scene`.
 * @param {THREE.Scene} scene
 */
export function initCartRaveUltraFx(scene) {
  disposeCartRaveUltraFx();
  if (!scene) return null;
  activeUltraFx = new CartRaveUltraFxController(scene);
  return activeUltraFx;
}

/**
 * Advances Cart Rave WebGPU Ultra FX each visual frame.
 * @param {Array<any>} allCarts
 * @param {number} nowMs
 * @param {number} dtSec
 */
export function updateCartRaveUltraFx(allCarts, nowMs, dtSec) {
  activeUltraFx?.update(allCarts, nowMs, dtSec);
}

/**
 * Emits bouncing neon sparks from external impact/KO triggers.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} colorHex
 * @param {number} count
 * @param {number} [speedMul=1]
 */
export function emitCartRaveUltraSparks(x, y, z, colorHex, count, speedMul = 1) {
  activeUltraFx?.emitSparks(x, y, z, colorHex, count, speedMul);
}

/** Disposes Cart Rave WebGPU Ultra FX on level teardown. */
export function disposeCartRaveUltraFx() {
  if (!activeUltraFx) return;
  activeUltraFx.dispose();
  activeUltraFx = null;
}
