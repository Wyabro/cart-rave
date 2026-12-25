import * as THREE from "three";
import { applyCartPattern } from "../carts/cartPatterns.js";
import { CART_PATTERN_IDS } from "../carts/cartPatternConfig.js";

// One offscreen pass on the locker renderer per paint change. Print one full
// texture repeat per tile. The cart beside it retains the moving foil reflection.
const size = 160;

export function renderPatternSamples(renderer, hex) {
  const width = size * CART_PATTERN_IDS.length;
  const target = new THREE.WebGLRenderTarget(width, size, { colorSpace: THREE.SRGBColorSpace });
  const camera = new THREE.OrthographicCamera(0, CART_PATTERN_IDS.length, 1, 0, .1, 10);
  camera.position.z = 2;
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, Math.PI * .72));
  const geometry = new THREE.PlaneGeometry();
  // The basket's UVs run right to left and bottom to top. Turn the sample the same way.
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
  const previous = renderer.getRenderTarget();
  const pixels = new Uint8ClampedArray(width * size * 4);
  const materials = [];
  try {
    CART_PATTERN_IDS.forEach((id, index) => {
      const material = new THREE.MeshPhysicalMaterial({ color:hex, emissive:hex, emissiveIntensity:.3 });
      materials.push(material);
      const tile = new THREE.Mesh(geometry, material);
      tile.name = "CartFrame";
      tile.position.set(index + .5, .5, 0);
      applyCartPattern(tile, id, hex, { allowFoil:true });
      material.userData.cartPatternUniforms.uPatternRepeat.value = 1;
      scene.add(tile);
    });
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, width, size, new Uint8Array(pixels.buffer));
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
    geometry.dispose();
    for (const material of materials) material.dispose();
  }
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = size;
  sheet.getContext("2d").putImageData(new ImageData(pixels, width), 0, 0);
  return CART_PATTERN_IDS.map((id, index) => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    // WebGL reads from the bottom row.
    ctx.setTransform(1, 0, 0, -1, 0, size);
    ctx.drawImage(sheet, index * size, 0, size, size, 0, 0, size, size);
    return { id, canvas };
  });
}
