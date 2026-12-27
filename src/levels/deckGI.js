import * as THREE from "three";
import { getQualityKnobs, QUALITY_KNOBS } from "../utils/qualityTiers.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";

// Half extents match scripts/bake-arena-lightmaps.mjs. The material gains
// are tuned per arena against the existing lights and grade.
const maps = {
  rooftop: { url: new URL("./nightShiftGI.png?no-inline", import.meta.url), gain: 40 },
  zanzibar: { url: new URL("./sundialGI.png", import.meta.url), gain: 8 },
  slickrockDivide: { url: new URL("./redRockGI.png?no-inline", import.meta.url), half: 36, gain: 1.9 },
  lastCheckout: { url: new URL("./checkoutGI.png?no-inline", import.meta.url), half: 28, gain: 18 },
  backrooms: { url: new URL("./storeGI.png?no-inline", import.meta.url), half: 39, gain: 1.25 },
  classicRecord: { url: new URL("./raveGI.png?no-inline", import.meta.url), half: 28, gain: 96 },
};

function supportsBake(knobs) {
  return knobs === QUALITY_KNOBS.high || knobs === QUALITY_KNOBS.ultra;
}

function receivers(id, scene, level) {
  switch (id) {
    case "slickrockDivide": return [scene.getObjectByName("slickrock-arena-cap")];
    case "backrooms": return [scene.getObjectByName("store-tiles")];
    case "classicRecord": return level.recordMesh.children.filter(o =>
      o.userData.isVinylDetail || o.userData.isRecordSolidFloor);
    case "lastCheckout": {
      const tiles = [];
      scene.getObjectByName("The Last Checkout")?.traverse(o => {
        if (o.userData.tile) tiles.push(o);
      });
      return tiles;
    }
    default: return [];
  }
}

// Reuse world-space XZ for horizontal and sloped meshes, including rotated
// tile meshes. Keep existing texture transforms and patterned UVs intact.
function project(mesh, half) {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position");
  const uv = new THREE.BufferAttribute(new Uint16Array(pos.count * 2), 2, true);
  const v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv.setXY(i, 0.5 + v.x / (2 * half), 0.5 - v.z / (2 * half));
  }
  geo.setAttribute("uv1", uv);
}

// Called after the arena applies its WebGPU finishes, before shader warmup.
export async function installDeckGI(id, scene, level) {
  const spec = maps[id];
  if (!spec) return;
  let disposed = false;
  let materials = new Set();
  let map = null;
  let pending = null;
  let active = false;

  async function load() {
    const texture = await new THREE.TextureLoader().loadAsync(spec.url.href);
    if (disposed) {
      texture.dispose();
      return;
    }
    // Only the roof uses existing UV0. All other surfaces have printed
    // textures with independent tiling or rotation.
    texture.channel = id === "rooftop" ? 0 : 1;
    if (id === "lastCheckout" || id === "classicRecord") {
      texture.wrapS = THREE.MirroredRepeatWrapping;
      texture.repeat.x = 2;
    }
    if (id === "rooftop" || id === "classicRecord") {
      texture.wrapT = THREE.MirroredRepeatWrapping;
      texture.repeat.y = 2;
    }
    map = texture;
    if (level.deckLightMaterials) {
      materials = new Set(level.deckLightMaterials(texture));
    } else {
      for (const mesh of receivers(id, scene, level)) {
        const mat = mesh?.material;
        if (!mesh?.isMesh || !(mat?.isMeshStandardMaterial || mat?.isMeshStandardNodeMaterial || mat?.isMeshPhysicalNodeMaterial)) continue;
        project(mesh, spec.half);
        materials.add(mat);
      }
    }
  }

  async function setTier(knobs) {
    active = supportsBake(knobs);
    if (isLiveQualityStep()) {
      // Fade the bake with a uniform. Attaching or removing it needs new shaders.
      for (const material of materials) {
        if (material.lightMap) material.lightMapIntensity = active ? spec.gain : 0;
      }
      return;
    }
    if (active && !map && !disposed) {
      // A live Medium -> High change must wait for the same decoded image
      // as a cold High start. Concurrent requests share one download.
      pending ??= load().catch(error => console.warn("Deck lightmap unavailable", id, error));
      await pending;
      pending = null;
    }
    if (disposed) return;
    const target = active ? map : null;
    for (const material of materials) {
      material.lightMapIntensity = spec.gain;
      if (material.lightMap === target) continue;
      material.lightMap = target;
      material.needsUpdate = true;
    }
  }
  const applyTier = level.applyQualityTier;
  level.applyQualityTier = knobs => {
    applyTier?.call(level, knobs);
    return setTier(knobs);
  };
  const dispose = level.dispose;
  level.dispose = () => {
    disposed = true;
    map?.dispose();
    dispose.call(level);
  };
  await setTier(getQualityKnobs());
}
