// staffRefreshmentsVisuals.js — CH1-W4B Match 5 ("Staff Refreshments") visual presentation.
// Renders warm produce overhead lighting, zone-linked breakable banana crates, pooled
// banana peels, crate-smash wreckage, supervising Gary on the perimeter, and 4-slot
// cart.bossLean spin yaw. Releases every GPU resource and cart quaternion on dispose().

import * as THREE from "three";
import { CART_COLORS } from "../config.js";
import { buildCart } from "../carts/cart.js";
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
  scene.add(root);

  const resources = [];
  const own = (item) => {
    resources.push(item);
    return item;
  };
  const lowQuality = getQualityKnobs().postFx === false;

  // Warm produce overhead wash (subtle amber-green hue distinct from standard Storerooms
  // fluorescent and reserved separately from Match 6's east-lane Produce Aisle).
  const produceHemi = new THREE.HemisphereLight(0xffe7a8, 0x264430, lowQuality ? 0.16 : 0.28);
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

  // Supervising Gary watching from a raised perimeter pallet outside the playable rim.
  const supervisor = new THREE.Group();
  supervisor.name = "Supervising Gary";
  supervisor.position.copy(GARY_WATCH_POS);
  const dais = new THREE.Mesh(
    own(new THREE.BoxGeometry(3.8, 0.35, 3.2)),
    own(new THREE.MeshStandardMaterial({ color: 0x4b3421, roughness: 0.85 })),
  );
  dais.position.y = -0.18;
  supervisor.add(dais);
  const garyBody = new THREE.Group();
  const garyCart = buildCart(CART_COLORS.green.hex);
  const garyActor = createCupActor("gary", {
    reducedMotion: Boolean(opts.reducedMotion),
    isRave: false,
  });
  if (garyActor?.group) garyCart.add(garyActor.group);
  garyBody.add(garyCart);
  supervisor.add(garyBody);
  root.add(supervisor);

  const ownedCartLeans = new Set();
  let lastZoneIndex = -1;
  let closingPulseT = 0;

  function playEventAudio(ev, reducedMotion) {
    if (ev.type === "crateBurst") {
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
      playSfx("hop", undefined, { rate: 1.8, volume: 0.85 });
      playSfx("ventWhoosh", undefined, { rate: 1.9, volume: 0.45 });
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

    // Step debris wreckage with live carts kicking loose fruit/planks.
    wreck.update(Math.min(0.05, Math.max(0, dt)), movers);

    // Supervising Gary turns toward the active zone and hops excitedly on Closing Shift.
    const dx = state.zoneX - supervisor.position.x;
    const dz = state.zoneZ - supervisor.position.z;
    garyBody.rotation.y = Math.atan2(dx, dz);
    if (state.closingShift && !reducedMotion) {
      closingPulseT += dt;
      garyBody.position.y = Math.abs(Math.sin(closingPulseT * 6.5)) * 0.28;
    } else {
      garyBody.position.y = 0;
    }

    // Produce lamp warmth intensifies gently in Closing Shift.
    if (state.zoneIndex !== lastZoneIndex) {
      lastZoneIndex = state.zoneIndex;
    }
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

  function dispose() {
    for (const cart of ownedCartLeans) {
      if (cart) cart.bossLean = null;
    }
    ownedCartLeans.clear();
    wreck.dispose();
    garyActor?.dispose?.();
    garyCart.traverse((obj) => {
      const mesh = /** @type {any} */ (obj);
      if (mesh.geometry) mesh.geometry.dispose?.();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose?.());
        else mesh.material.dispose?.();
      }
    });
    root.removeFromParent();
    for (const item of resources) item.dispose?.();
    resources.length = 0;
  }

  return { root, update, dispose };
}
