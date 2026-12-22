import * as THREE from "three";
import { getQualityKnobs, QUALITY_KNOBS } from "../utils/qualityTiers.js";

// Half extents match scripts/bake-arena-lightmaps.mjs. The material gains
// are tuned per arena against the existing lights and grade.
const maps = {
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
  if (!spec || !supportsBake(getQualityKnobs())) return;
  const meshes = receivers(id, scene, level).filter(mesh => {
    const mat = mesh?.material;
    return mesh?.isMesh && (mat?.isMeshStandardMaterial || mat?.isMeshStandardNodeMaterial || mat?.isMeshPhysicalNodeMaterial);
  });
  if (!meshes.length) return;
  const map = await new THREE.TextureLoader().loadAsync(spec.url.href).catch(error => {
    console.warn("Deck lightmap unavailable", id, error);
    return null;
  });
  if (!map) return;
  map.channel = 1;
  for (const mesh of meshes) project(mesh, spec.half);
  const materials = new Set(meshes.map(m => m.material));
  function setTier(knobs) {
    const target = supportsBake(knobs) ? map : null;
    for (const material of materials) {
      if (material.lightMap === target) continue;
      material.lightMapIntensity = spec.gain;
      material.lightMap = target;
      material.needsUpdate = true;
    }
  }
  setTier(getQualityKnobs());
  const applyTier = level.applyQualityTier;
  level.applyQualityTier = knobs => {
    applyTier?.call(level, knobs);
    setTier(knobs);
  };
  const dispose = level.dispose;
  level.dispose = () => {
    map.dispose();
    dispose.call(level);
  };
}
