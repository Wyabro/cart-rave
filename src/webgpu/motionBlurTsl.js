/**
 * Ultra motion blur. One pass after temporal anti-aliasing and contact shading, before bloom.
 *
 * World motion comes from depth and the last camera, so smoke, sparks and other
 * transparent layers cannot smear what is behind them. Rival carts add the
 * difference recorded in the velocity buffer that temporal anti-aliasing uses.
 */
import * as THREE from "three";
import { Fn, If, Loop, float, int, uniform, uniformArray, uv, vec2, vec4, convertToTexture } from "three/tsl";
import { MAX_CARTS, MOTION_BLUR, MotionBlurState, motionBlurChoice } from "../graphics/motionBlur.js";

/** Pixels between samples, and the sample limit for one pixel. */
const SPACING = 2.5;
const MAX_TAPS = 14;

const node = (/** @type {any} */ value) => value;

/**
 * Reads the first level of a texture at a screen position. Three.js loses the position
 * when `.level()` follows `.sample()` on a pass texture, so set the level directly.
 * @param {any} map
 * @param {any} at
 */
export function texel(map, at) {
  const read = map.sample(at);
  read.levelNode = int(0);
  return node(read);
}

/**
 * @param {{ camera: THREE.PerspectiveCamera, depth: any, velocity: any, sample: (at: any) => any }} source
 *   `sample` returns the lit scene at a screen position. `velocity` is null without the buffer.
 */
export function motionBlur({ camera, depth, velocity, sample }) {
  const state = new MotionBlurState();
  const scale = uniform(0), reach = uniform(0);
  const size = uniform(new THREE.Vector2(1, 1));
  const full = uniform(state.full), travel = uniform(state.travel);
  const unproject = uniform(new THREE.Matrix4());
  const carts = node(uniformArray(state.carts, "vec4"));

  /** Screen motion since the last frame, from one reprojection. */
  const shift = (/** @type {any} */ matrix, /** @type {any} */ clip, /** @type {any} */ at) => {
    const last = node(matrix.mul(clip)).toVar();
    // Behind the last camera there is no screen position to compare with.
    // Guard the denominator because WGSL select() evaluates both branches eagerly.
    const safeW = last.w.max(float(1e-4));
    return last.w.greaterThan(1e-4).select(at.sub(last.xy.div(safeW).mul(vec2(0.5, -0.5)).add(0.5)), vec2(0));
  };
  const viewDepth = (/** @type {any} */ z) => {
    const p = node(unproject.mul(vec4(0, 0, z, 1)));
    return p.z.div(p.w).negate();
  };

  const output = convertToTexture(Fn(() => {
    const at = node(uv()).toVar();
    const color = node(sample(at)).toVar();
    If(scale.greaterThan(0), () => {
      const z = texel(depth, at).r.toVar();
      const clip = vec4(at.x.mul(2).sub(1), at.y.oneMinus().mul(2).sub(1), z, 1).toVar();
      const whole = shift(full, clip, at).toVar();
      const moved = shift(travel, clip, at).toVar();
      const motion = moved.add(whole.sub(moved).mul(MOTION_BLUR.turn)).toVar();

      const view = node(unproject.mul(clip)).toVar();
      view.divAssign(view.w);
      const keep = float(1).toVar(), rival = float(0).toVar();
      for (let i = 0; i < MAX_CARTS; i += 1) {
        const cart = carts.element(i);
        const away = view.xyz.sub(cart.xyz).length();
        keep.assign(cart.w.greaterThan(1.5).select(away.smoothstep(MOTION_BLUR.sharp, MOTION_BLUR.clear), keep));
        const near = away.smoothstep(MOTION_BLUR.rival * 0.7, MOTION_BLUR.rival).oneMinus();
        rival.assign(cart.w.sub(1).abs().lessThan(0.5).select(rival.max(near), rival));
      }
      if (velocity) {
        If(rival.greaterThan(0), () => {
          const own = texel(velocity, at).xy.mul(vec2(0.5, -0.5)).sub(whole).toVar();
          // Particles write unrelated motion here. Nothing driveable crosses a tenth of the screen in a frame.
          own.mulAssign(own.length().lessThan(0.1).select(1, 0));
          motion.addAssign(own.mul(rival));
        });
      }
      motion.mulAssign(keep.mul(rival.mul(1 - MOTION_BLUR.rivalShare).oneMinus()).mul(scale));

      const pixels = motion.mul(size).length().toVar();
      If(pixels.greaterThan(0.75), () => {
        // Approach the limit smoothly so fast areas do not band.
        const limit = reach.mul(size.y).max(float(1e-4));
        const spread = pixels.div(pixels.div(limit).add(1)).toVar();
        motion.mulAssign(spread.div(pixels));
        const here = view.z.negate().toVar();
        const taps = int(spread.div(SPACING).ceil().clamp(2, MAX_TAPS)).toVar();
        const total = float(1).toVar();
        const sum = color.rgb.toVar();
        Loop({ start: int(0), end: taps, type: "int", condition: "<" }, ({ i }) => {
          const p = at.add(motion.mul(float(i).add(0.5).div(float(taps)).sub(0.5))).toVar();
          const inside = p.greaterThanEqual(0).all().and(p.lessThanEqual(1).all());
          If(inside, () => {
            // Keep nearer objects out of what is behind them, and the backdrop out of nearer edges.
            const ratio = viewDepth(texel(depth, p).r).div(here);
            const w = ratio.smoothstep(0.7, 0.88).mul(ratio.smoothstep(1.2, 1.7).oneMinus()).toVar();
            If(w.greaterThan(0), () => {
              sum.addAssign(node(sample(p)).rgb.mul(w));
              total.addAssign(w);
            });
          });
        });
        color.rgb.assign(sum.div(total));
      });
    });
    return color;
  })());
  output.name = "MotionBlur";

  return {
    output,
    state,
    uniforms: { scale, reach },
    /** Set by the driving frame, used once. */
    next: null,
    /** @param {any} renderer */
    beforeRender(renderer) {
      const choice = motionBlurChoice();
      state.update(camera, this.next, choice.enabled ? choice.intensity : 0);
      this.next = null;
      scale.value = state.scale;
      reach.value = state.reach;
      renderer.getDrawingBufferSize(size.value);
      unproject.value.copy(camera.projectionMatrixInverse);
    },
    dispose() { output.dispose(); },
  };
}
