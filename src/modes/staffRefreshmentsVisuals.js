// staffRefreshmentsVisuals.js — CH1-W4B Match 5 ("Staff Refreshments") visual presentation.
// Renders warm produce overhead lighting, zone-linked breakable banana crates, pooled
// banana peels, crate-smash wreckage, supervising Gary on the perimeter, and 4-slot
// cart.bossLean spin yaw. Releases every GPU resource and cart quaternion on dispose().

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CART_COLORS } from "../config.js";
import { buildCart } from "../carts/cart.js";
import {
  createRaveGltfCartInstance, disposeRaveGltfInstance, isRaveGltfSourceReady, prepareRaveGltfCart,
} from "../carts/cartRaveGltf.js";
import { STAFF } from "../progression/staff.js";
import { createCartContactShadow } from "../contactShadows.js";
import { createCupActor } from "../carts/cupCast.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { createBananaCrateGeometry } from "./garyAisle.js";
import { createWreckage } from "./garyDebris.js";
import { createGaryPeel } from "./garyPeel.js";
import {
  REFRESHMENTS_MAX_CRATES,
  REFRESHMENTS_MAX_PEELS,
  REFRESHMENTS_PEEL_LIFE,
} from "./staffRefreshments.js";
import { playSfx } from "../audioManager.js";
import { playCheckoutBell, playCrateBreak } from "../sfxSynth.js";

const UPRIGHT = new THREE.Vector3(0, 1, 0);
const TWO_PI = Math.PI * 2;
// Supervising Gary stands on an elevated perimeter shelf beyond the 38 m Storerooms wall.
const GARY_WATCH_POS = new THREE.Vector3(0, 1.35, -42.5);
const PALLET_TOP_Y = -0.005;

/** Procedural wood-grain albedo + roughness textures for the supervisor wooden pallet. */
function createPalletWoodTextures() {
  const size = 128;
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  let seed = 0x50a11e7;
  for (let y = 0; y < size; y += 1) {
    const plankSeam = y % 32 < 2 || y % 32 === 31;
    for (let x = 0; x < size; x += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed >>> 24) / 255;
      const grain = Math.sin(y * 0.62 + Math.sin(x * 0.09 + (y >> 5) * 2.1) * 2.6) * 0.5 + 0.5;
      const streak = Math.sin(x * 0.05 + y * 0.35) * 0.5 + 0.5;
      const tone = (plankSeam ? 0.42 : 0.78 + grain * 0.18 + streak * 0.06) + (noise - 0.5) * 0.09;
      const r = Math.max(0, Math.min(255, Math.round(148 * tone)));
      const g = Math.max(0, Math.min(255, Math.round(104 * tone)));
      const b = Math.max(0, Math.min(255, Math.round(64 * tone)));
      const roughVal = Math.max(0, Math.min(255, Math.round((plankSeam ? 0.96 : 0.84 - grain * 0.12 + (noise - 0.5) * 0.08) * 255)));
      const idx = (y * size + x) * 4;
      albedo[idx] = r;
      albedo[idx + 1] = g;
      albedo[idx + 2] = b;
      albedo[idx + 3] = 255;
      rough[idx] = roughVal;
      rough[idx + 1] = roughVal;
      rough[idx + 2] = roughVal;
      rough[idx + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.DataTexture(rough, size, size, THREE.RGBAFormat);
  for (const tex of [map, roughnessMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
  }
  return { map, roughnessMap };
}

/** Slatted wooden warehouse pallet (3.8 x 0.35 x 3.2 m) with top deck flush at PALLET_TOP_Y. */
function createPalletDaisGeometry() {
  const slatTints = [0xc9925a, 0xb8814a, 0xd19c64, 0xaa733e];
  const parts = [];
  const addBoard = (w, h, d, x, y, z, hex) => {
    const raw = new THREE.BoxGeometry(w, h, d);
    const geo = raw.index ? raw.toNonIndexed() : raw;
    if (geo !== raw) raw.dispose();
    geo.translate(x, y, z);
    const color = new THREE.Color(hex);
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) color.toArray(colors, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
  };

  // 7 top deck slats (thickness 0.06 m -> top surface exact at PALLET_TOP_Y = -0.005).
  const topThickness = 0.06;
  const topY = PALLET_TOP_Y - topThickness * 0.5;
  const slatCount = 7;
  for (let i = 0; i < slatCount; i += 1) {
    const z = -1.42 + (i * 2.84) / (slatCount - 1);
    addBoard(3.8, topThickness, 0.36, 0, topY, z, slatTints[i % slatTints.length]);
  }
  // 3 heavy longitudinal stringers (height 0.23 m).
  const stringerHeight = 0.23;
  const stringerY = PALLET_TOP_Y - topThickness - stringerHeight * 0.5;
  for (const [i, x] of [-1.55, 0, 1.55].entries()) {
    addBoard(0.24, stringerHeight, 3.12, x, stringerY, 0, i === 1 ? 0x7a4e28 : 0x8a5a30);
  }
  // 3 bottom runner skids (thickness 0.06 m -> bottom at PALLET_TOP_Y - 0.35 = -0.355).
  const bottomY = PALLET_TOP_Y - topThickness - stringerHeight - topThickness * 0.5;
  for (const [i, z] of [-1.42, 0, 1.42].entries()) {
    addBoard(3.8, topThickness, 0.34, 0, bottomY, z, slatTints[(i + 1) % slatTints.length]);
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged;
}

function spinAngleFor(spin, time, reducedMotion) {
  if (!spin || time >= spin.until || time < spin.from) return 0;
  const duration = Math.max(0.05, spin.until - spin.from);
  const k = Math.max(0, Math.min(1, (time - spin.from) / duration));
  const turns = reducedMotion ? 0.5 : 1.0;
  return spin.side * TWO_PI * turns * (1 - (1 - k) ** 2);
}

/**
 * @param {THREE.Scene} scene
 * @param {{ reducedMotion?: boolean }} [opts]
 */
export function createStaffRefreshmentsVisuals(scene, opts = {}) {
  const root = new THREE.Group();
  root.name = "Staff Refreshments";

  const resources = [];
  const own = (item) => {
    resources.push(item);
    return item;
  };
  const lowQuality = getQualityKnobs().postFx === false;

  // Warm produce overhead wash (subtle amber-green hue distinct from standard Storerooms
  // fluorescent and reserved separately from Match 6's east-lane Produce Aisle).
  // Keep the light count stable from shader warm-up through GO. The first
  // round update sets its intensity, leaving countdown lighting untouched.
  const produceHemi = new THREE.HemisphereLight(0xffe7a8, 0x264430, 0);
  root.add(produceHemi);
  const closingLight = lowQuality ? null : new THREE.PointLight(0xffbe42, 0, 56, 1.2);
  if (closingLight) {
    closingLight.position.set(0, 11, 0);
    root.add(closingLight);
  }

  // Pooled breakable banana crates (reusing approved slatted crate geometry).
  const crateGeo = own(createBananaCrateGeometry(0x9a1));
  const crateMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }));
  const shadowGeo = own(new THREE.CircleGeometry(1.15, 18).rotateX(-Math.PI / 2));
  const shadowMat = own(new THREE.MeshBasicMaterial({
    color: 0x090611, transparent: true, opacity: 0.4, depthWrite: false,
  }));
  const crateMeshes = Array.from({ length: REFRESHMENTS_MAX_CRATES }, () => {
    const group = new THREE.Group();
    group.visible = false;
    group.add(new THREE.Mesh(crateGeo, crateMat));
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.04;
    group.add(shadow);
    root.add(group);
    return group;
  });

  // Pooled banana peels (reusing approved Match 6 peel mesh).
  const peelTemplate = createGaryPeel();
  const peelMeshes = Array.from({ length: REFRESHMENTS_MAX_PEELS }, () => {
    const group = new THREE.Group();
    group.visible = false;
    group.add(peelTemplate.clone());
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.045;
    shadow.scale.setScalar(0.7);
    group.add(shadow);
    root.add(group);
    return group;
  });
  peelTemplate.traverse((obj) => {
    const mesh = /** @type {any} */ (obj);
    if (mesh.geometry) own(mesh.geometry);
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => own(m));
      else own(mesh.material);
    }
  });

  // Crate smash wreckage pool (boards + rolling bananas).
  const wreck = createWreckage(root);

  // Supervising Gary watching from a raised perimeter wooden pallet outside the playable rim.
  const supervisor = new THREE.Group();
  supervisor.name = "Supervising Gary";
  supervisor.position.copy(GARY_WATCH_POS);
  const palletWood = createPalletWoodTextures();
  own(palletWood.map);
  own(palletWood.roughnessMap);
  const dais = new THREE.Mesh(
    own(createPalletDaisGeometry()),
    own(new THREE.MeshStandardMaterial({
      map: palletWood.map,
      roughnessMap: palletWood.roughnessMap,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.04,
    })),
  );
  dais.name = "SupervisorPalletDais";
  supervisor.add(dais);
  // Anchor the standard cart shadow to the pallet while Gary turns or hops.
  const contact = createCartContactShadow();
  if (contact) {
    contact.position.y = PALLET_TOP_Y + .002;
    supervisor.add(contact);
    own(contact.geometry);
    own(contact.material);
  }
  const garyBody = new THREE.Group();
  garyBody.name = "SupervisingGaryBody";
  // Play entry prefetches this model before the session carts and props warm up.
  // Keep the same synchronous fallback as the players if the download failed.
  const isRave = isRaveGltfSourceReady();
  const { color, sunglassesStyle, pattern } = STAFF.gary;
  const hex = CART_COLORS[color].hex;
  const garyCart = isRave ? createRaveGltfCartInstance(sunglassesStyle) : buildCart(hex);
  if (isRave) {
    prepareRaveGltfCart(garyCart, hex, pattern);
  } else {
    // Collect only the procedural cart's own resources, before attaching Gary's outfit.
    garyCart.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!obj.userData.isSharedGeometry) own(obj.geometry);
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (!mat.userData.isSharedMaterial) own(mat);
      }
    });
  }
  // Settle the cart before adding the tie and fruit. The imported treads
  // differ by up to 5 mm. Adjust the local mounts, as in the locker preview.
  const bounds = new THREE.Box3();
  garyCart.position.y = PALLET_TOP_Y - bounds.setFromObject(garyCart, true).min.y;
  garyCart.updateMatrixWorld(true);
  for (const { rollPivot, swivelPivot } of garyCart.userData.cartVisual?.casters ?? []) {
    if (!rollPivot) continue;
    const gap = bounds.setFromObject(rollPivot, true).min.y - PALLET_TOP_Y;
    swivelPivot.position.y -= gap / swivelPivot.parent.scale.y;
  }
  const garyActor = createCupActor("gary", {
    reducedMotion: Boolean(opts.reducedMotion),
    isRave,
  });
  if (garyActor?.group) garyCart.add(garyActor.group);
  garyBody.add(garyCart);
  supervisor.add(garyBody);
  supervisor.visible = false;
  root.add(supervisor);

  function warmProps() {
    const props = [supervisor, crateMeshes[0], peelMeshes[0]];
    const culled = [];
    for (const prop of props) {
      prop.visible = true;
      prop.traverse(obj => {
        if (obj.frustumCulled) culled.push(obj);
        obj.frustumCulled = false;
      });
    }
    return () => {
      for (const obj of culled) obj.frustumCulled = true;
      for (const prop of props) prop.visible = false;
    };
  }

  const ownedCartLeans = new Set();
  let closingPulseT = 0;

  function playEventAudio(ev, reducedMotion) {
    if (ev.type === "shipment") {
      playSfx("crateShipment", undefined, { volume: .78 });
    } else if (ev.type === "crateBurst") {
      playCrateBreak();
      wreck.crate({
        x: ev.x,
        y: 0,
        z: ev.z,
        yaw: ev.yaw ?? 0,
        scale: 1,
        kind: 0,
        vx: ev.vx ?? 0,
        vz: ev.vz ?? 0,
        gentle: Boolean(reducedMotion),
      });
    } else if (ev.type === "slip") {
      playSfx("bananaSlip");
    } else if (ev.type === "closingShift") {
      playCheckoutBell();
    }
  }

  /**
   * @param {ReturnType<typeof import("./staffRefreshments.js").createStaffRefreshments>} state
   * @param {Array<any>} carts
   * @param {number} dt Render delta in seconds.
   * @param {boolean} [reducedMotion]
   */
  function update(state, carts, dt, reducedMotion = false) {
    if (!state) return;
    supervisor.visible = true;

    // Drain gameplay events into debris + sound cues.
    while (state.events.length > 0) {
      const ev = state.events.shift();
      if (ev) playEventAudio(ev, reducedMotion);
    }

    // Sync breakable banana crates.
    for (let i = 0; i < crateMeshes.length; i += 1) {
      const mesh = crateMeshes[i];
      const crate = state.crates[i];
      if (!crate || !crate.whole) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(crate.x, 0, crate.z);
      mesh.rotation.y = crate.yaw;
    }

    // Sync live banana peels.
    for (let i = 0; i < peelMeshes.length; i += 1) {
      const mesh = peelMeshes[i];
      const peel = state.peels[i];
      if (!peel) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(peel.x, 0, peel.z);
      mesh.rotation.y = peel.x * 2.7 + peel.z;
      const age = Math.max(0, state.time - peel.at);
      const popIn = Math.min(1, age * 7);
      const fadeOut = Math.min(1, Math.max(0.01, (REFRESHMENTS_PEEL_LIFE - age) * 2));
      mesh.scale.setScalar(1.08 * Math.min(popIn, fadeOut));
    }

    // Sync 4-slot visual spin-outs via cart.bossLean (applied in frameVisuals.js).
    const movers = [];
    if (Array.isArray(carts)) {
      for (let slot = 0; slot < Math.min(4, carts.length); slot += 1) {
        const cart = carts[slot];
        if (!cart) continue;
        const spin = state.spins[slot];
        const angle = spinAngleFor(spin, state.time, reducedMotion);
        if (angle !== 0) {
          if (!cart.bossLean) {
            cart.bossLean = new THREE.Quaternion();
            ownedCartLeans.add(cart);
          }
          cart.bossLean.setFromAxisAngle(UPRIGHT, angle);
        } else if (ownedCartLeans.has(cart)) {
          cart.bossLean = null;
          ownedCartLeans.delete(cart);
        }
        if (cart.body) {
          const p = cart.body.translation();
          const v = cart.body.linvel();
          movers.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vz: v.z });
        }
      }
    }

    const safeDt = Math.min(0.05, Math.max(0, Number.isFinite(dt) ? dt : 0));

    // Step debris wreckage with live carts kicking loose fruit/planks.
    wreck.update(safeDt, movers);

    // Supervising Gary turns toward the active zone (cart front is -Z) and hops excitedly on Closing Shift.
    const dx = state.zoneX - supervisor.position.x;
    const dz = state.zoneZ - supervisor.position.z;
    garyBody.rotation.y = Math.atan2(-dx, -dz);
    if (state.closingShift && !reducedMotion) {
      closingPulseT += safeDt;
      garyBody.position.y = Math.abs(Math.sin(closingPulseT * 6.5)) * 0.28;
    } else {
      garyBody.position.y = 0;
    }
    const garyTime = reducedMotion ? 0 : (Number.isFinite(state.time) ? state.time : 0);
    garyActor?.update?.(safeDt, garyTime, state.closingShift ? "win" : "idle");

    // Produce lamp warmth intensifies gently in Closing Shift.
    if (closingLight) {
      if (state.closingShift) {
        closingLight.position.set(state.zoneX, 10.5, state.zoneZ);
        closingLight.intensity = reducedMotion ? 1.8 : 1.7 + 0.55 * Math.sin(state.time * 7.5);
      } else {
        closingLight.intensity = 0;
      }
    }
    produceHemi.intensity = lowQuality
      ? (state.closingShift ? 0.24 : 0.16)
      : (state.closingShift ? 0.42 : 0.28);
  }

  function reset() {
    closingPulseT = 0;
    produceHemi.intensity = 0;
    if (closingLight) closingLight.intensity = 0;
    supervisor.visible = false;
    for (const mesh of crateMeshes) mesh.visible = false;
    for (const mesh of peelMeshes) mesh.visible = false;
    wreck.clear();
    for (const cart of ownedCartLeans) {
      if (cart) cart.bossLean = null;
    }
    ownedCartLeans.clear();
  }

  function dispose() {
    reset();
    wreck.dispose();
    garyActor?.dispose?.();
    if (isRave) disposeRaveGltfInstance(garyCart);
    root.removeFromParent();
    for (const item of new Set(resources)) item.dispose?.();
    resources.length = 0;
  }

  scene.add(root);
  return { root, warmProps, update, reset, dispose };
}
