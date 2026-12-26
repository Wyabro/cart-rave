import * as THREE from "three";

// Sample the painted atlas coordinates at reduced resolution. DataTexture rows
// start at the bottom, opposite the canvas used for the color artwork.
export function buildStoreRoughness(booth) {
  const size = booth ? 128 : 64;
  const pixels = new Uint8Array(size * size * 2);
  const rng = makeRng(0xc47e);
  for (let row = 0; row < size; row++) {
    const y = (size - row - .5) * (booth ? 2 : 8);
    const grain = rng() * 32;
    for (let col = 0; col < size; col++) {
      const x = (col + .5) * (booth ? 2 : 8);
      let value = 237 + rng() * 16;
      if (!booth) {
        if (x >= 305 && x < 355) value = 106 + rng() * 34;
        else if (x >= 38 && x < 298 && y >= 212 && y < 416) value = 197;
      } else if (y >= 128) {
        value = y % 32 < 2 ? 255 : 190 + grain + rng() * 14;
      } else if ((x >= 120 && x < 134) || (y >= 59 && y < 71)) {
        value = 77 + rng() * 26;
      } else if (x >= 22 && x < 84 && y >= 18 && y < 52) {
        value = 189;
      }
      const at = (row * size + col) * 2;
      pixels[at + 1] = value; // MeshStandardMaterial samples green.
    }
  }
  const map = new THREE.DataTexture(pixels, size, size, THREE.RGFormat);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/**
 * Linear congruential seeded RNG so procedural textures match across clients / reloads.
 * @param {number} seed
 * @returns {() => number}
 */
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Seeded 2-band staging atlas (256×256) so cardboard crates and slatted wooden pallets
 * share a single material & draw call:
 * - Top half (`v ∈ [0.52, 0.98]`): corrugated cardboard with packing tape & shipping label.
 * - Bottom half (`v ∈ [0.02, 0.48]`): weathered warehouse pine pallet slats & nail heads.
 *
 * @returns {THREE.CanvasTexture}
 */
export function buildBoothStagingAtlasTexture() {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = makeRng(0xca27a71a);

  // --- Top half (canvas y ∈ [0..127], UV v ∈ [0.5..1.0]): corrugated shipping crate ---
  ctx.fillStyle = "#c8a670";
  ctx.fillRect(0, 0, size, half);
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = `rgba(78,54,24,${0.04 + rng() * 0.06})`;
    ctx.fillRect(x, 0, 1, half);
  }
  // Box flap seam + reinforced tan packing tape cross.
  ctx.fillStyle = "rgba(218,200,152,0.58)";
  ctx.fillRect(0, half * 0.46, size, 12);
  ctx.fillRect(size * 0.47, 0, 14, half);
  // Subtle shipping label + barcode lines (upper-left corner).
  ctx.fillStyle = "rgba(226,218,196,0.72)";
  ctx.fillRect(22, 18, 62, 34);
  ctx.fillStyle = "rgba(38,34,26,0.45)";
  for (let i = 0; i < 12; i += 1) {
    ctx.fillRect(26 + i * 4.5, 34, i % 3 === 0 ? 2.5 : 1.2, 12);
  }
  // Handling scuffs + crease border.
  for (let i = 0; i < 55; i += 1) {
    ctx.fillStyle = `rgba(48,36,20,${0.05 + rng() * 0.09})`;
    ctx.fillRect(rng() * size, rng() * half, 4 + rng() * 14, 2 + rng() * 4);
  }
  ctx.strokeStyle = "rgba(44,32,16,0.28)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, half - 4);

  // --- Bottom half (canvas y ∈ [128..255], UV v ∈ [0.0..0.5]): weathered pine pallet ---
  ctx.fillStyle = "#9c8258";
  ctx.fillRect(0, half, size, half);
  for (let i = 0; i < 54; i += 1) {
    const y = half + rng() * half;
    ctx.strokeStyle = rng() < 0.6
      ? `rgba(54,40,20,${0.08 + rng() * 0.12})`
      : `rgba(210,190,145,${0.04 + rng() * 0.06})`;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rng() - 0.5) * 4);
    ctx.stroke();
  }
  // Plank grooves & nail-head dots.
  ctx.fillStyle = "rgba(34,26,14,0.42)";
  for (let y = half + 32; y < size; y += 32) {
    ctx.fillRect(0, y, size, 2);
  }
  for (const nx of [20, size * 0.5, size - 20]) {
    for (let ny = half + 16; ny < size; ny += 32) {
      ctx.beginPath();
      ctx.arc(nx, ny, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper: remaps a geometry's V coordinates into `[vMin, vMax]` (for 2-band staging atlas).
 * @param {THREE.BufferGeometry} geo
 * @param {number} vMin
 * @param {number} vMax
 */
export function remapGeometryUvV(geo, vMin, vMax) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const span = vMax - vMin;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setY(i, vMin + uv.getY(i) * span);
  }
  uv.needsUpdate = true;
}

// The original barcode on a unit carton, facing local +Z. Keep it proud
// of the tape so it survives oblique cameras in either renderer.
export function shippingLabelGeometry() {
  const label = new THREE.PlaneGeometry(0.24, 0.27).translate(-0.29, 0.28, 0.502);
  const uv = label.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (22 + 62 * uv.getX(i)) / 256, (204 + 34 * uv.getY(i)) / 256);
  }
  return label;
}

export function storeCrateGeometry() {
  const geo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
  remapGeometryUvV(geo, 0.53, 0.96);
  return geo;
}
