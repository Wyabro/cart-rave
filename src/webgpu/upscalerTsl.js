/**
 * Ultra's upscaler: Three.js TAAUNode (r188) with its own resolve.
 *
 * Three.js reads the last picture with a plain blend, which softens it again on every
 * moving frame, and keeps some thin details without checking them, which smears neon
 * behind a moving camera. Here the last picture is read with a sharper filter and
 * always checked against the new frame. Jitter, buffers and reprojection are Three.js's.
 */
import { Vector2 } from "three";
import TAAUNode from "three/examples/jsm/tsl/display/TAAUNode.js";
import { clipAABB, flickerReduction, sampleCurrentDepth } from "three/examples/jsm/tsl/utils/TAAUtils.js";
import {
  context, exp, float, Fn, ivec2, luminance, max, min, mix, OnAfterRenderPipeline, OnBeforeRenderPipeline, safeHalfFloat, uv, vec2, vec4,
} from "three/tsl";
import { sceneScale } from "./sceneScale.js";

const _drawingSize = new Vector2();

const node = (/** @type {any} */ value) => value;

/**
 * Catmull-Rom filter in five reads. The four corners are left out, their share is tiny.
 * @param {any} map
 * @param {any} at
 */
function sharpSample(map, at) {
  const size = vec2(map.size()).toVar();
  const p = at.mul(size).toVar();
  const middle = node(p.sub(0.5).floor().add(0.5)).toVar();
  const f = node(p.sub(middle)).toVar();
  const before = node(f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5))).toVar();
  const near = node(f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1));
  const far = node(f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5))).toVar();
  const after = node(f.mul(f).mul(f.mul(0.5).sub(0.5))).toVar();
  const centre = node(near.add(far)).toVar();
  const from = middle.sub(1).div(size).toVar();
  const to = middle.add(2).div(size).toVar();
  const mid = middle.add(far.div(centre)).div(size).toVar();
  const reads = [
    [mid.x, from.y, centre.x.mul(before.y)],
    [from.x, mid.y, before.x.mul(centre.y)],
    [mid.x, mid.y, centre.x.mul(centre.y)],
    [to.x, mid.y, after.x.mul(centre.y)],
    [mid.x, to.y, centre.x.mul(after.y)],
  ];
  const sum = vec4(0).toVar(), total = float(0).toVar();
  for (const [x, y, weight] of reads) {
    sum.addAssign(map.sample(vec2(x, y)).mul(weight));
    total.addAssign(weight);
  }
  return sum.div(total);
}

// Its buffers are private in the bundled types.
const Base = /** @type {any} */ (TAAUNode);

class SceneUpscaler extends Base {
  static get type() { return "SceneUpscaler"; }

  /** @param {any} color @param {any} depth @param {any} velocity @param {import("three").Camera} camera */
  constructor(color, depth, velocity, camera) {
    super(color, depth, velocity, camera);
  }

  clearViewOffset() {
    super.clearViewOffset();
    this._jitterOffset.value.set(0, 0);
  }

  setup(builder) {
    this.depthNode.build(builder);
    this.velocityNode.build(builder);
    this.beautyNode.build(builder);

    const { renderPipelineState } = builder.context;
    if (builder.renderPipeline && !renderPipelineState.viewOffsetOwner) {
      renderPipelineState.viewOffsetOwner = this;
      OnBeforeRenderPipeline(() => {
        // Compute current-frame input dimensions directly rather than reading
        // beautyNode.renderTarget, which is only resized later in updateBefore().
        builder.renderer.getDrawingBufferSize(_drawingSize);
        const scale = Number.isFinite(sceneScale.value) && sceneScale.value > 0 ? sceneScale.value : 1;
        const width = Math.floor(_drawingSize.x * scale);
        const height = Math.floor(_drawingSize.y * scale);
        if (width < 1 || height < 1) return;
        this.setViewOffset(width, height);
      });
      OnAfterRenderPipeline(() => { this.clearViewOffset(); });
    }

    const history = this._historyTextureNode;
    const resolve = Fn(() => {
      const at = node(uv());
      const drawn = this.beautyNode.size();
      const drawnSize = vec2(drawn);
      const p = at.mul(drawnSize);
      // Each texel was drawn at its centre plus this frame's jitter.
      const closest = node(p.sub(vec2(0.5).add(this._jitterOffset)).round());

      const depth = node(sampleCurrentDepth(this.depthNode, closest, this._cameraNearFar));
      const nearest = depth.get("closestDepth");
      const last = this._reprojection.getHistoryUV(at, depth.get("closestPositionTexel")).toConst();
      const lastDepth = this._reprojection.getPreviousDepth(last, this._cameraNearFar);
      const onScreen = last.greaterThanEqual(0).all().and(last.lessThanEqual(1).all());
      const edge = depth.get("farthestDepth").sub(nearest).greaterThan(this.edgeDepthDiff);
      const uncovered = nearest.sub(lastDepth).greaterThan(this.depthThreshold);
      const usable = onScreen.and(edge.or(uncovered.not()));

      // Lanczos2 over the nine closest texels, as in FSR 2. Narrower while there is a history to fill gaps.
      const kernel = node(usable.select(vec2(history.size()).div(drawnSize).min(1.99), vec2(1))).toConst();
      const sum = vec4(0).toVar(), weight = float(0).toVar();
      const softSum = vec4(0).toVar(), softWeight = float(0).toVar();
      const first = vec4(0).toVar(), second = vec4(0).toVar();
      /** @type {any} */
      let centre, low, high;
      for (const [x, y] of [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
        const texel = node(ivec2(closest).add(ivec2(x, y)));
        const offset = node(p.sub(vec2(texel).add(0.5).add(this._jitterOffset))).toConst();
        const away = offset.mul(kernel);
        const d2 = away.dot(away).toConst();
        const softW = exp(offset.dot(offset).mul(-2.29)).toConst();
        const taper = d2.mul(0.25).oneMinus().max(0);
        const w = d2.oneMinus().mul(taper.mul(taper).mul(taper)).toConst();
        const color = node(safeHalfFloat(this.beautyNode.load(texel.clamp(ivec2(0), ivec2(drawn).sub(1))))).toConst();
        centre ??= color;
        low = low ? min(low, color) : color;
        high = high ? max(high, color) : color;
        sum.addAssign(color.mul(w));
        weight.addAssign(w);
        softSum.addAssign(color.mul(softW));
        softWeight.addAssign(softW);
        first.addAssign(color);
        second.addAssign(color.mul(color));
      }
      const covered = node(weight.greaterThan(1e-5));
      const crisp = node(covered.select(sum.div(weight.max(1e-5)).clamp(low, high), centre));

      const mean = first.div(9);
      const motion = node(at.sub(last).mul(drawnSize).length().div(this.maxVelocityLength)).saturate();
      const spread = second.div(9).sub(mean.mul(mean)).max(0).sqrt().mul(motion.oneMinus().pow2().mul(0.5).add(0.5));
      const kept = clipAABB(mean, safeHalfFloat(sharpSample(history, last)), mean.sub(spread), mean.add(spread));

      // One frame has gaps, which show as sparkle on spinning tyres and as steps along
      // a lamp's edge. Blend the neighbours in there instead.
      const brightness = (/** @type {any} */ color) => node(luminance(color.rgb));
      const top = brightness(high), glare = top.smoothstep(1, 3).mul(top.sub(brightness(low)).div(top.add(0.02)));
      const current = mix(crisp, softSum.div(softWeight), max(motion.smoothstep(0.03, 0.1), glare));

      const share = node(covered.select(weight.mul(kernel.x).mul(kernel.y), 0)).mul(this.currentFrameWeight);
      return flickerReduction(current, kept, node(usable).select(share.add(motion).saturate(), 1));
    });

    const shared = context(builder.getSharedContext());
    this._resolveMaterial.contextNode = shared;
    this._resolveMaterial.fragmentNode = resolve();
    this._seedMaterial.contextNode = shared;
    this._seedMaterial.fragmentNode = safeHalfFloat(this.beautyNode.sample(uv()));
    return this._textureNode;
  }
}

/**
 * @param {any} color The scene as a texture node, drawn smaller than the output.
 * @param {any} depth
 * @param {any} velocity
 * @param {import("three").Camera} camera
 * @returns {any}
 */
export function upscale(color, depth, velocity, camera) {
  const upscaler = new SceneUpscaler(color, depth, velocity, camera);
  upscaler.currentFrameWeight = 0.06;
  return upscaler;
}
