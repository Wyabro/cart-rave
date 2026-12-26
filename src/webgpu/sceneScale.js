/**
 * How much of the output resolution Ultra draws the 3D scene at. Below 1, the
 * upscaler rebuilds the rest. Set by the pipeline's `setSceneScale`.
 */
import { context, dFdx, dFdy, uniform } from "three/tsl";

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

/**
 * Reads textures at the detail the output needs. A smaller scene picks blurrier
 * mip levels, which no upscaler can bring back.
 */
export const outputTextureDetail = () => context({
  getTextureGradient: (/** @type {any} */ map, /** @type {any} */ builder) => {
    if (builder.context.getUV) return null;
    const { value } = map;
    if (builder.shaderStage !== "fragment" || value.isCubeTexture || value.isDepthTexture
      || value.isData3DTexture || value.isDataArrayTexture) return null;
    const at = map.getDefaultUV();
    return [dFdx(at).mul(sceneScale), dFdy(at).mul(sceneScale)];
  },
});
