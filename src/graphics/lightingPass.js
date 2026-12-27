/**
 * WebGL haze, light shafts and selective floor reflections.
 *
 * One half-resolution march writes haze and reflections together. A depth-aware
 * blur removes the ordered noise, then one full-resolution draw adds the result
 * before bloom. Scene depth comes from the composer buffers, so the arena is
 * never drawn a second time.
 */
import { retainSceneDepth } from "./sceneDepth.js";
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { getDebugParams } from "../utils/debugParams.js";
import { activeLighting, lighting, MAX_BEAMS, MAX_GLOSS, MAX_GLOWS, readArenaLights, showPaintedBeams } from "./arenaLighting.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";

const vertexShader = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1., 1.);
  }`;

const depthHead = /* glsl */ `
  precision highp float;
  uniform highp sampler2D tDepth;
  uniform float zNear, zFar;
  in vec2 vUv;
  float viewDistance(float depth) { return zNear * zFar / mix(zFar, zNear, depth); }
  float fetchDepth(ivec2 p) {
    return texelFetch(tDepth, clamp(p, ivec2(0), textureSize(tDepth, 0) - 1), 0).r;
  }`;

const marchShader = /* glsl */ `${depthHead}
  precision highp sampler2DShadow;
  layout(location = 0) out vec4 outHaze;
  layout(location = 1) out vec4 outGloss;

  uniform sampler2D tScene;
  uniform sampler2DShadow tShadow;
  uniform mat4 viewProjection, viewProjectionInverse, shadowMatrix;
  uniform vec3 eye, sunDirection, sunColor;
  uniform float hasShadow, time;
  uniform vec4 haze;  // density, base, falloff, top
  uniform vec4 shape; // reach, forward, veil, pits
  uniform vec4 beamPosition[${MAX_BEAMS}], beamDirection[${MAX_BEAMS}], glowPosition[${MAX_GLOWS}], glossPlane[${MAX_GLOSS}];
  uniform vec3 beamColor[${MAX_BEAMS}], glowColor[${MAX_GLOWS}];

  // A 4x4 ordered pattern. The blur averages exactly one full tile.
  float ordered(ivec2 p) {
    ivec2 a = p & 1, b = (p >> 1) & 1;
    int fine = (a.x ^ a.y) * 2 + a.y, coarse = (b.x ^ b.y) * 2 + b.y;
    return (float(fine * 4 + coarse) + .5) / 16.;
  }

  vec3 worldAt(vec2 uv, float depth) {
    vec4 p = viewProjectionInverse * vec4(vec3(uv, depth) * 2. - 1., 1.);
    return p.xyz / p.w;
  }

  #ifdef HAZE
  float sunVisible(vec3 p) {
    if (hasShadow < .5) return 1.;
    vec4 c = shadowMatrix * vec4(p, 1.);
    c.xyz /= c.w;
    if (any(lessThan(c.xyz, vec3(0.))) || any(greaterThan(c.xyz, vec3(1.)))) return 1.;
    return texture(tShadow, vec3(c.xy, c.z - .0004));
  }

  vec4 marchHaze(vec3 ray, float distanceTo, float jitter) {
    float near = 0., far = min(distanceTo, shape.x);
    // Skip empty air above the haze.
    if (abs(ray.y) > 1e-4) {
      float t = (haze.w - eye.y) / ray.y;
      if (ray.y > 0.) far = eye.y > haze.w ? 0. : min(far, t);
      else if (eye.y > haze.w) near = max(near, t);
    } else if (eye.y > haze.w) far = 0.;
    if (far <= near) return vec4(0., 0., 0., 1.);

    float g = shape.y, cosine = dot(ray, sunDirection);
    float phase = (1. - g * g) / pow(max(1. + g * g - 2. * g * cosine, 1e-3), 1.5);
    phase = min(phase, 6.);
    vec3 sum = vec3(0.);
    float seen = 1., last = near;
    for (int i = 0; i < STEPS; i++) {
      // Shorter steps near the camera, where beams and cart shadows are large.
      float k = (float(i) + 1.) / float(STEPS);
      float next = near + (far - near) * k * (.35 + .65 * k);
      float size = next - last;
      vec3 p = eye + ray * (last + size * jitter);
      last = next;
      float air = exp(-max(p.y - haze.y, 0.) / haze.z) * (1. - smoothstep(haze.w * .7, haze.w, p.y));
      air *= exp(min(p.y - haze.y, 0.) * .3);
      air *= .82 + .18 * sin(p.x * .21 + time * .17 + sin(p.z * .16 - time * .11)) * sin(p.y * .33 + p.z * .13 - time * .09);
      float amount = haze.x * air * size;
      vec3 light = vec3(0.);
      if (sunColor.r + sunColor.g + sunColor.b > 0.) light += sunColor * phase * sunVisible(p);
      #ifdef BEAMS
      for (int j = 0; j < ${MAX_BEAMS}; j++) {
        vec3 d = p - beamPosition[j].xyz;
        float h = length(d);
        float cone = smoothstep(beamPosition[j].w, beamDirection[j].w, dot(d, beamDirection[j].xyz) / max(h, 1e-3));
        light += beamColor[j] * cone * cone * 18. / (h + 6.);
      }
      #endif
      #ifdef GLOWS
      for (int j = 0; j < ${MAX_GLOWS}; j++) {
        vec3 d = (p - glowPosition[j].xyz) / glowPosition[j].w;
        light += glowColor[j] * exp(-dot(d, d));
      }
      #endif
      sum += seen * amount * light;
      seen *= exp(-amount * shape.z);
    }
    return vec4(sum, seen);
  }
  #endif

  #ifdef GLOSS
  vec4 traceFloor(ivec2 pixel, vec3 p, vec3 ray, float distanceTo, float jitter) {
    vec4 plane = vec4(0.);
    for (int i = 0; i < ${MAX_GLOSS}; i++) {
      vec4 g = glossPlane[i];
      if (abs(p.y - g.x) < .07 && max(abs(p.x), abs(p.z)) < g.y) plane = g;
    }
    if (plane.w <= 0. || ray.y > -.01) return vec4(0.);
    // Reject cart sides, kerbs and ramps that only cross the plane.
    float here = fetchDepth(pixel);
    vec2 texel = 1. / vec2(textureSize(tDepth, 0));
    vec2 uv = (vec2(pixel) + .5) * texel;
    float r = fetchDepth(pixel + ivec2(1, 0)), l = fetchDepth(pixel - ivec2(1, 0));
    float u = fetchDepth(pixel + ivec2(0, 1)), d = fetchDepth(pixel - ivec2(0, 1));
    vec3 dx = abs(r - here) < abs(here - l) ? worldAt(uv + vec2(texel.x, 0.), r) - p : p - worldAt(uv - vec2(texel.x, 0.), l);
    vec3 dy = abs(u - here) < abs(here - d) ? worldAt(uv + vec2(0., texel.y), u) - p : p - worldAt(uv - vec2(0., texel.y), d);
    vec3 n = cross(dx, dy);
    if (abs(n.y) <= .97 * max(length(n), 1e-12)) return vec4(0.);

    float facing = 1. + ray.y;
    float fresnel = plane.z + (1. - plane.z) * facing * facing * facing * facing * facing;
    float weight = plane.w * fresnel * (1. - smoothstep(35., 60., distanceTo));
    if (weight < .01) return vec4(0.);
    vec3 bounce = vec3(ray.x, -ray.y, ray.z);
    float before = 0.;
    for (int i = 0; i < 22; i++) {
      float k = (float(i) + jitter) / 22.;
      float t = .06 + 34. * k * k;
      vec4 c = viewProjection * vec4(p + bounce * t, 1.);
      vec2 at = c.xy / c.w * .5 + .5;
      if (c.w <= zNear || any(lessThan(at, vec2(0.))) || any(greaterThan(at, vec2(1.)))) break;
      float gap = c.w - viewDistance(textureLod(tDepth, at, 0.).r);
      if (gap > .02 && gap < max(.5, (t - before) * 1.4)) {
        float lo = before, hi = t;
        for (int j = 0; j < 5; j++) {
          float mid = (lo + hi) * .5;
          c = viewProjection * vec4(p + bounce * mid, 1.);
          at = c.xy / c.w * .5 + .5;
          if (c.w > viewDistance(textureLod(tDepth, at, 0.).r)) hi = mid;
          else lo = mid;
        }
        // Fade before the screen runs out. The arena capture takes over there.
        vec2 border = smoothstep(vec2(0.), vec2(.1), at) * smoothstep(vec2(0.), vec2(.1), 1. - at);
        weight *= border.x * border.y * (1. - smoothstep(16., 34., hi));
        vec3 hit = min(textureLod(tScene, at, 0.).rgb, vec3(2.));
        return vec4(hit * weight, weight);
      }
      before = t;
    }
    return vec4(0.);
  }
  #endif

  void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy) * 2;
    float depth = fetchDepth(pixel);
    vec2 uv = (vec2(pixel) + .5) / vec2(textureSize(tDepth, 0));
    vec3 p = worldAt(uv, depth);
    vec3 ray = p - eye;
    float distanceTo = length(ray);
    ray /= distanceTo;
    float jitter = ordered(ivec2(gl_FragCoord.xy));
    outHaze = vec4(0., 0., 0., 1.);
    outGloss = vec4(0.);
    #ifdef HAZE
    outHaze = marchHaze(ray, distanceTo, jitter);
    outHaze = mix(outHaze, vec4(0., 0., 0., 1.), shape.w * smoothstep(.2, 1.2, haze.y - p.y));
    #endif
    #ifdef GLOSS
    if (depth < 1.) outGloss = traceFloor(pixel, p, ray, distanceTo, jitter);
    #endif
  }`;

const blurShader = /* glsl */ `${depthHead}
  layout(location = 0) out vec4 outHaze;
  layout(location = 1) out vec4 outGloss;
  uniform sampler2D tHaze, tGloss;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(tHaze, 0) - 1;
    float here = viewDistance(fetchDepth(at * 2)), total = 0.;
    outHaze = outGloss = vec4(0.);
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      ivec2 p = clamp(at + ivec2(x, y), ivec2(0), last);
      float w = max(1e-3, 1. - abs(viewDistance(fetchDepth(p * 2)) - here) / (.12 * here + .1));
      outHaze += texelFetch(tHaze, p, 0) * w;
      outGloss += texelFetch(tGloss, p, 0) * w;
      total += w;
    }
    outHaze /= total;
    outGloss /= total;
  }`;

const compositeShader = /* glsl */ `${depthHead}
  layout(location = 0) out vec4 outColor;
  uniform sampler2D tHaze, tGloss, tScene;
  void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy), last = textureSize(tHaze, 0) - 1;
    float here = viewDistance(fetchDepth(pixel)), total = 0.;
    vec2 low = vec2(pixel) * .5;
    ivec2 corner = ivec2(floor(low));
    vec2 part = fract(low);
    vec4 air = vec4(0.), gloss = vec4(0.);
    for (int i = 0; i < 4; i++) {
      ivec2 step = ivec2(i & 1, i >> 1), p = min(corner + step, last);
      vec2 side = mix(1. - part, part, vec2(step));
      float away = abs(viewDistance(fetchDepth(p * 2)) - here) / (.06 * here + .05);
      float w = (side.x * side.y + 1e-3) / (1. + away * away * 16.);
      air += texelFetch(tHaze, p, 0) * w;
      gloss += texelFetch(tGloss, p, 0) * w;
      total += w;
    }
    air /= total;
    gloss /= total;
    vec3 added = gloss.rgb * air.a + air.rgb;
    float kept = (1. - gloss.a) * air.a;
    #ifdef BLEND
    outColor = vec4(added, kept);
    #else
    vec4 scene = texelFetch(tScene, pixel, 0);
    outColor = vec4(scene.rgb * kept + added, scene.a);
    #endif
  }`;

/** @param {number} width @param {number} height */
function halfTarget(width, height) {
  const target = new THREE.WebGLRenderTarget(width, height, {
    count: 2, type: THREE.HalfFloatType, depthBuffer: false,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  return target;
}

export class ArenaLightingPass extends Pass {
  /**
   * @param {any} composer
   * @param {THREE.PerspectiveCamera} camera
   */
  constructor(composer, camera) {
    super();
    this.composer = composer;
    this.releaseDepth = retainSceneDepth([composer.renderTarget1, composer.renderTarget2]);
    this.camera = camera;
    this.marched = halfTarget(1, 1);
    this.blurred = halfTarget(1, 1);
    const depth = { tDepth: { value: null }, zNear: { value: 0.1 }, zFar: { value: 1000 } };
    this.depth = depth;
    this.scene = { value: null };
    const make = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...depth, ...uniforms },
      depthTest: false, depthWrite: false, toneMapped: false, ...extra,
    });
    this.march = make(marchShader, {
      tScene: this.scene,
      tShadow: { value: null },
      viewProjection: { value: new THREE.Matrix4() },
      viewProjectionInverse: { value: new THREE.Matrix4() },
      shadowMatrix: { value: new THREE.Matrix4() },
      eye: { value: new THREE.Vector3() },
      sunDirection: { value: lighting.sunDirection },
      sunColor: { value: lighting.sunColor },
      hasShadow: { value: 0 },
      time: { value: 0 },
      haze: { value: new THREE.Vector4() },
      shape: { value: new THREE.Vector4() },
      beamPosition: { value: lighting.beamPosition },
      beamDirection: { value: lighting.beamDirection },
      beamColor: { value: lighting.beamColor },
      glowPosition: { value: lighting.glowPosition },
      glowColor: { value: lighting.glowColor },
      glossPlane: { value: lighting.glossPlane },
    }, { defines: { STEPS: 14 } });
    const marched = { tHaze: { value: this.marched.textures[0] }, tGloss: { value: this.marched.textures[1] } };
    const blurred = { tHaze: { value: this.blurred.textures[0] }, tGloss: { value: this.blurred.textures[1] } };
    this.blur = make(blurShader, marched);
    this.copy = make(compositeShader, { ...blurred, tScene: this.scene });
    // Adds straight onto the finished frame: added light + frame x what remains.
    this.blend = make(compositeShader, { ...blurred, tScene: this.scene }, {
      defines: { BLEND: "" }, transparent: true, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.quad = new FullScreenQuad(this.march);
  }

  /** @param {boolean} blend */
  warmupMaterials(blend) {
    const on = activeLighting();
    if (!on.haze && !on.gloss) return [];
    readArenaLights();
    this.select(on);
    return [this.march, this.blur, blend ? this.blend : this.copy];
  }

  /** @param {number} width @param {number} height */
  setSize(width, height) {
    const w = Math.max(1, Math.ceil(width / 2)), h = Math.max(1, Math.ceil(height / 2));
    this.marched.setSize(w, h);
    this.blurred.setSize(w, h);
  }

  /** @param {{ haze: boolean, gloss: boolean }} on */
  select(on) {
    const wanted = {
      HAZE: on.haze, GLOSS: on.gloss,
      BEAMS: on.haze && lighting.spots.length > 0,
      GLOWS: on.haze && Boolean(lighting.haze?.glows?.length),
    };
    for (const [key, enabled] of Object.entries(wanted)) {
      if (enabled === (key in this.march.defines)) continue;
      if (enabled) this.march.defines[key] = "";
      else delete this.march.defines[key];
      this.march.needsUpdate = true;
    }
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.WebGLRenderTarget} writeBuffer
   * @param {THREE.WebGLRenderTarget} readBuffer
   */
  render(renderer, writeBuffer, readBuffer) {
    const on = activeLighting();
    this.needsSwap = false;
    showPaintedBeams(!on.haze);
    if (!on.haze && !on.gloss) return;
    // Each earlier full-screen pass swaps the pair. Scene depth stays in the
    // buffer that the arena was drawn into.
    let swaps = 0;
    for (const pass of this.composer.passes) {
      if (pass === this) break;
      if (pass.enabled && pass.needsSwap) swaps += 1;
    }
    const drawn = swaps % 2 ? writeBuffer : readBuffer;
    if (!drawn.depthTexture) return;

    readArenaLights();
    this.select(on);
    const { camera, march, depth } = this;
    const u = march.uniforms;
    depth.tDepth.value = drawn.depthTexture;
    depth.zNear.value = camera.near;
    depth.zFar.value = camera.far;
    this.scene.value = readBuffer.texture;
    u.viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.viewProjectionInverse.value.copy(u.viewProjection.value).invert();
    u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    u.time.value = performance.now() / 1000 % 3600;
    const { haze, sun } = lighting;
    if (haze) {
      u.haze.value.set(haze.density, haze.base, haze.falloff, haze.top);
      u.shape.value.set(haze.reach, haze.forward, haze.veil, haze.pits ?? 0);
    }
    const map = sun?.castShadow ? sun.shadow.map?.depthTexture : null;
    u.hasShadow.value = map?.compareFunction ? 1 : 0;
    u.tShadow.value = u.hasShadow.value ? map : null;
    if (sun) u.shadowMatrix.value.copy(sun.shadow.matrix);

    const autoClear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      this.draw(renderer, this.marched, march);
      this.draw(renderer, this.blurred, this.blur);
      // Without multisampling the depth texture is attached to its buffer, so it
      // cannot be read while drawing there. Blend onto the other buffer instead.
      const blend = drawn === writeBuffer && !writeBuffer.samples;
      this.needsSwap = !blend;
      this.draw(renderer, blend ? readBuffer : writeBuffer, blend ? this.blend : this.copy);
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  /** @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget} target @param {THREE.ShaderMaterial} material */
  draw(renderer, target, material) {
    renderer.setRenderTarget(target);
    this.quad.material = material;
    this.quad.render(renderer);
  }

  dispose() {
    showPaintedBeams(true);
    this.releaseDepth();
    this.marched.dispose();
    this.blurred.dispose();
    for (const material of [this.march, this.blur, this.copy, this.blend]) material.dispose();
    this.quad.dispose();
  }
}

/**
 * Keep lighting after AO when both are enabled.
 * @param {any} composer
 * @param {import("../utils/qualityMode.js").QualityTier} tier
 * @param {boolean} [postFx]
 */
export function syncArenaLighting(composer, tier, postFx = true) {
  if (!composer?.passes || composer.isWebGpuPipeline) return;
  const dbg = getDebugParams();
  const active = tier === "high" && postFx && (dbg.volumetrics || dbg.reflections)
    && !dbg.postmin && !dbg.ablate.has("all");
  const current = composer.passes.find(pass => pass instanceof ArenaLightingPass);
  if (current) current.enabled = active;
  // Building the pass links new programs. An automatic step only pauses it.
  if (isLiveQualityStep()) {
    if (current && !active) showPaintedBeams(true);
    return;
  }
  if (!active) {
    if (!current) return;
    composer.removePass(current);
    current.dispose();
    return;
  }
  // Keep the order: arena, ambient occlusion, haze, bloom.
  const after = composer.passes[1]?.ao ? 2 : 1;
  if (current && composer.passes[after] === current) return;
  if (current) composer.removePass(current);
  composer.insertPass(current ?? new ArenaLightingPass(composer, composer.passes[0].camera), after);
}
