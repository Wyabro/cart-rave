/** Three.js r188 adjustments for Ultra. Imported once for its side effects by webgpuBackend.js. */
import { PhysicalLightingModel, TextureNode } from "three/webgpu";

const model = /** @type {any} */ (PhysicalLightingModel.prototype);
if (typeof model.indirectRadiance !== "function") throw new Error("Three.js fill light reflections changed");
// WebGPU half of graphics/fillLights.js: ambient and hemisphere lights stay diffuse fill.
model.indirectRadiance = () => {};

// r188 made `updateMatrix` read-only, but three.quarks 0.18.0 still sets it on every
// particle texture and fails to build. Let one node override the getter, as in r187.
const updateMatrix = Object.getOwnPropertyDescriptor(TextureNode.prototype, "updateMatrix");
if (updateMatrix?.get && !updateMatrix.set) {
  Object.defineProperty(TextureNode.prototype, "updateMatrix", {
    ...updateMatrix,
    set(value) {
      Object.defineProperty(this, "updateMatrix", { value, writable: true, configurable: true, enumerable: true });
    },
  });
}
