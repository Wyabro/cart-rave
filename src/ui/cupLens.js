// The film camera for the Chapter 1 scenes. One render of the set, then depth
// of field, bloom and a grade. Low skips the blur and reads as a clean frame.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const vertexShader = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

// Blur at half size. The signed circle of confusion travels in alpha, so the
// grade can put the untouched, full size pixels back where the lens is sharp.
const blurShader = {
  uniforms: {
    tColor: { value: null }, tDepth: { value: null }, texel: { value: new T.Vector2() },
    near: { value: .1 }, far: { value: 60 }, focus: { value: 5 }, aperture: { value: 0 }, limit: { value: 9 },
  },
  vertexShader,
  fragmentShader: `
    uniform sampler2D tColor, tDepth; uniform vec2 texel;
    uniform float near, far, focus, aperture, limit; varying vec2 vUv;
    float coc(vec2 uv) {
      float z = texture2D(tDepth, uv).x;
      float d = near * far / (far - z * (far - near));
      float c = (d - focus) / d;
      // Leave a little depth in full focus around the subject.
      return clamp(sign(c) * max(abs(c) - .07, 0.) * aperture, -1., 1.) * limit;
    }
    void main() {
      float own = coc(vUv);
      vec3 sum = min(texture2D(tColor, vUv).rgb, vec3(9.));
      // 64 taps, spread evenly over the disc at any size.
      float rate = limit * limit / 128.;
      float total = 1., radius = sqrt(rate), angle = 0., widest = abs(own);
      for (int i = 0; i < 64; i++) {
        if (radius > limit) break;
        angle += 2.39996323;
        vec2 uv = vUv + vec2(cos(angle), sin(angle)) * texel * radius;
        vec3 color = min(texture2D(tColor, uv).rgb, vec3(9.));
        float other = coc(uv), size = abs(other);
        // A blurred background must not bleed over a sharp face.
        if (other > own) size = min(size, abs(own) * 2.);
        float m = smoothstep(radius - .6, radius + .6, size);
        sum += mix(sum / total, color, m);
        if (other < 0.) widest = max(widest, size * m);
        total += 1.;
        radius += rate / radius;
      }
      gl_FragColor = vec4(sum / total, widest / limit);
    }`,
};

const gradeShader = {
  uniforms: {
    tColor: { value: null }, tBlur: { value: null }, tBloom: { value: null }, blur: { value: 0 }, bloom: { value: 0 },
    exposure: { value: 1 }, shadows: { value: new T.Color(0, 0, 0) }, tint: { value: new T.Color(1, 1, 1) },
    fade: { value: 1 }, time: { value: 0 }, grain: { value: .02 }, aspect: { value: 2 },
  },
  vertexShader,
  fragmentShader: `
    uniform sampler2D tColor, tBlur, tBloom; uniform vec3 shadows, tint;
    uniform float blur, bloom, exposure, fade, time, grain, aspect; varying vec2 vUv;
    // Stephen Hill's fit of the ACES transform, as in three.js.
    vec3 aces(vec3 c) {
      c = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777) * c;
      c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
      return clamp(mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602) * c, 0., 1.);
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 color = texture2D(tColor, vUv).rgb;
      if (blur > 0.) {
        vec4 soft = texture2D(tBlur, vUv);
        color = mix(color, soft.rgb, smoothstep(.06, .2, soft.a));
      }
      if (bloom > 0.) color += texture2D(tBloom, vUv).rgb * bloom;
      color = aces(color * tint * exposure / .6);
      float l = dot(color, vec3(.2126, .7152, .0722));
      color += shadows * (1. - l) * (1. - l);
      color = mix(vec3(l), color, 1.09);
      vec2 p = (vUv - .5) * vec2(min(aspect, 2.35) / 2.35, 1.);
      color *= 1. - smoothstep(.12, .62, dot(p, p) * 1.7) * .72;
      color = mix(color * 12.92, 1.055 * pow(max(color, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, color));
      color += (hash(vUv * 917. + fract(time) * 7.) - .5) * grain;
      gl_FragColor = vec4(color * fade, 1.);
    }`,
};

const copyShader = {
  uniforms: { tColor: { value: null } }, vertexShader,
  fragmentShader: "uniform sampler2D tColor; varying vec2 vUv; void main(){ gl_FragColor = vec4(min(texture2D(tColor, vUv).rgb, vec3(12.)), 1.); }",
};

const make = ({ uniforms, ...shader }) => new T.ShaderMaterial({
  uniforms: T.UniformsUtils.clone(uniforms), ...shader, depthTest: false, depthWrite: false,
});

/** @param {T.WebGLRenderer} renderer @param {{tier:string, bloom:boolean, grain:boolean}} options */
export function createCupLens(renderer, { tier, bloom, grain }) {
  const depthOfField = tier !== "low";
  const samples = tier === "low" ? 0 : tier === "medium" ? 2 : 4;
  const depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const frame = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples, depthTexture });
  const soft = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  const half = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  const glow = bloom ? new UnrealBloomPass(new T.Vector2(2, 2), 1, .5, 1.25) : null;
  const blurMaterial = make(blurShader), gradeMaterial = make(gradeShader), copyMaterial = make(copyShader);
  const quad = new FullScreenQuad(blurMaterial);
  const u = gradeMaterial.uniforms;
  u.grain.value = grain ? .034 : 0;

  return {
    setSize(width, height) {
      frame.setSize(width, height);
      soft.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      half.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      glow?.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      blurMaterial.uniforms.texel.value.set(2 / width, 2 / height);
      // The disc is a fraction of the picture, whatever the resolution.
      blurMaterial.uniforms.limit.value = Math.min(10.5, height / 70);
      u.aspect.value = width / height;
    },
    /** @param {{focus:number, aperture:number, exposure:number, bloom:number, fade:number, time:number, shadows:T.Color, tint:T.Color}} look */
    render(scene, camera, look) {
      renderer.setRenderTarget(frame);
      renderer.clear();
      renderer.render(scene, camera);
      const useBlur = depthOfField && look.aperture > 0;
      if (useBlur) {
        const b = blurMaterial.uniforms;
        b.tColor.value = frame.texture;
        b.tDepth.value = depthTexture;
        b.near.value = camera.near;
        b.far.value = camera.far;
        b.focus.value = look.focus;
        b.aperture.value = look.aperture;
        quad.material = blurMaterial;
        renderer.setRenderTarget(soft);
        quad.render(renderer);
      }
      if (glow) {
        // The pass also writes to the target it reads. Hand it a half size copy
        // and take the finished glow from its own buffer.
        copyMaterial.uniforms.tColor.value = frame.texture;
        quad.material = copyMaterial;
        renderer.setRenderTarget(half);
        quad.render(renderer);
        glow.render(renderer, null, half, 0, false);
      }
      u.tColor.value = frame.texture;
      u.tBlur.value = soft.texture;
      u.blur.value = Number(useBlur);
      u.tBloom.value = glow?.renderTargetsHorizontal[0].texture ?? null;
      u.bloom.value = glow ? look.bloom : 0;
      u.exposure.value = look.exposure;
      u.shadows.value.copy(look.shadows);
      u.tint.value.copy(look.tint);
      u.fade.value = look.fade;
      u.time.value = look.time;
      quad.material = gradeMaterial;
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    dispose() {
      for (const item of [frame, soft, half, depthTexture, blurMaterial, gradeMaterial, copyMaterial, quad, glow]) item?.dispose();
    },
  };
}
