/**
 * How much of the output resolution Ultra draws the 3D scene at. Below 1, the
 * upscaler rebuilds the rest. Set by the pipeline's `setSceneScale`.
 */
import { uniform } from "three/tsl";

export const sceneScale = uniform(1);

/**
 * Three.js sizes mirrors from the output. Keep them in step with the scene instead.
 * @param {any} mirror A ReflectorNode's `reflector`.
 */
export function scaleMirror(mirror) {
  let own = mirror.resolutionScale;
  Object.defineProperty(mirror, "resolutionScale", {
    configurable: true,
    get: () => own * sceneScale.value,
    set: value => { own = value; },
  });
}
