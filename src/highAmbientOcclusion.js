import { DepthTexture, RedFormat } from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { getDebugParams } from "./utils/debugParams.js";

// Reconstruct normals from opaque depth. A second scene render would also
// draw the arena mirrors and turn transparent effects into solid occluders.
class HighAmbientOcclusion extends ShaderPass {
  constructor(scene, camera, targets) {
    super({
      uniforms: {
        tDiffuse: { value: null }, tAO: { value: null }, tDepth: { value: null },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse, tAO;
        uniform highp sampler2D tDepth;
        uniform float zNear, zFar;
        varying vec2 vUv;
        void main() {
          vec4 color = texture2D(tDiffuse, vUv);
          float depth = texture2D(tDepth, vUv).r;
          float ao = texture2D(tAO, vUv).r;
          // Preserve the sky, neon and hot highlights before HDR bloom.
          float peak = max(max(color.r, color.g), color.b);
          float distanceZ = zNear * zFar / mix(zFar, zNear, depth);
          float weight = .62 * (1. - smoothstep(.38, 1., peak))
            * (1. - smoothstep(18., 42., distanceZ));
          if (depth < 1. && ao >= 0. && ao <= 1.) color.rgb *= mix(1., ao, weight);
          gl_FragColor = color;
        }`,
    });
    this.material.depthTest = this.material.depthWrite = false;
    this.targets = targets;
    // EffectComposer swaps these buffers. Either can hold the scene next frame.
    for (const target of targets) {
      target.dispose();
      target.depthTexture = new DepthTexture(target.width, target.height);
    }
    this.ao = new GTAOPass(scene, camera, 1, 1, { depthTexture: targets[0].depthTexture });
    // GTAO writes identical RGB values. Keep one half-float channel in both
    // buffers and use it directly for the denoiser's luminance comparison.
    this.ao.gtaoRenderTarget.texture.format = RedFormat;
    this.ao.pdRenderTarget.texture.format = RedFormat;
    this.ao.pdMaterial.defines.SAMPLE_LUMINANCE = "a.r";
    this.ao.output = GTAOPass.OUTPUT.Off;
    this.ao.updateGtaoMaterial({ radius: .48, thickness: .9, scale: .85, samples: 8 });
    this.ao.updatePdMaterial({ radius: 3, samples: 8 });
    this.uniforms.tAO.value = this.ao.gtaoMap;
    // GTAOPass refreshes both clip distances from its camera on each draw.
    this.uniforms.zNear = this.ao.gtaoMaterial.uniforms.cameraNear;
    this.uniforms.zFar = this.ao.gtaoMaterial.uniforms.cameraFar;
  }

  setSize(width, height) {
    this.ao.setSize(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)));
  }

  render(renderer, write, read, delta, mask) {
    const depth = read.depthTexture;
    this.uniforms.tDepth.value = depth;
    this.ao.gtaoMaterial.uniforms.tDepth.value = depth;
    this.ao.pdMaterial.uniforms.tDepth.value = depth;
    this.ao.render(renderer, write, read, delta, mask);
    super.render(renderer, write, read, delta, mask);
  }

  dispose() {
    for (const target of this.targets) {
      target.dispose();
      target.depthTexture = null;
    }
    this.ao.dispose();
    // Three's GTAOPass omits these two materials from dispose().
    this.ao.gtaoMaterial.dispose();
    this.ao.blendMaterial.dispose();
    super.dispose();
  }
}

export function syncHighAO(composer, tier, postFx = true) {
  if (!composer?.passes || composer.isWebGpuPipeline) return;
  const dbg = getDebugParams();
  if (!dbg.ao) return;
  const active = tier === "high" && postFx && !dbg.postmin &&
    !["all", "ao", "gtao"].some(key => dbg.ablate.has(key));
  const current = composer.passes.find(pass => pass instanceof HighAmbientOcclusion);
  if (current && !active) {
    composer.removePass(current);
    current.dispose();
  } else if (!current && active) {
    const { scene, camera } = composer.passes[0];
    const targets = [composer.renderTarget1, composer.renderTarget2];
    composer.insertPass(new HighAmbientOcclusion(scene, camera, targets), 1);
  }
}
