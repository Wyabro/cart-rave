/**
 * WebGPU versions of the arena lighting previews.
 *
 * Same values and same steps as graphics/lightingPass.js and
 * graphics/lightingShaders.js. Keep the two in step when changing either.
 */
import * as THREE from "three";
import {
  AnalyticLightNode, Node, NodeMaterial, NodeUpdateType, PMREMNode, QuadMesh, RendererUtils, RenderTarget,
} from "three/webgpu";
import {
  Break, context, cross, dot, exp, float, Fn, getScreenPosition, getViewPosition, If, int, lightShadowMatrix, Loop,
  max, min, mix, normalize, normalWorld, outputStruct, passTexture, positionWorld, property, screenCoordinate,
  select, sin, smoothstep, step, texture, texture3D, uniform, uniformArray, uv, vec2, vec3, vec4,
} from "three/tsl";
import { activeLighting, lighting, MAX_BEAMS, MAX_GLOSS, MAX_GLOWS, readArenaLights, showPaintedBeams } from "../graphics/arenaLighting.js";
import { reflectionUniforms } from "../graphics/lightingShaders.js";
import { ArenaProbeLight } from "../graphics/probeField.js";

const STEPS = 14;
const quad = new QuadMesh(new NodeMaterial());
const size = new THREE.Vector2();
/** @type {any} */
let rendererState;

/** @param {any} v */
const node = v => v;
// The bundled types omit named loop counters.
const loop = node(Loop);
const quadMaterial = () => /** @type {any} */ (new NodeMaterial());

/** Adds the local bounce to the fill light of every lit material in the grid. */
class ArenaProbeNode extends AnalyticLightNode {
  static get type() { return "ArenaProbeNode"; }

  constructor(light = null) {
    super(light);
    this.low = uniform(new THREE.Vector3());
    this.high = uniform(new THREE.Vector3());
  }

  /** @param {any} frame @returns {any} */
  update(frame) {
    super.update(frame);
    this.low.value.copy(this.light.boundingBox.min);
    this.high.value.copy(this.light.boundingBox.max);
  }

  /** @param {any} builder @returns {any} */
  setup(builder) {
    // Baked decks already hold this bounce.
    if (builder.material.lightMap) return;
    const { low, high } = this;
    const count = this.light.resolution;
    const span = high.sub(low);
    const p = node(positionWorld), n = node(normalWorld);
    const inside = p.greaterThanEqual(low).all().and(p.lessThanEqual(high).all());
    const half = vec3(0.5 / count.x, 0.5 / count.y, 0.5 / count.z);
    const at = p.add(n.mul(0.3)).sub(low).div(span).clamp(half, half.oneMinus());
    const slab = count.z + 2;
    const map = texture3D(this.light.texture);
    const basis = vec4(n, 1);
    const colour = index => dot(node(map.sample(vec3(at.xy, at.z.mul(count.z).add(1 + slab * index).div(3 * slab)))).level(0), basis);
    // Never remove more than half the fill. Since r188 `irradiance` can already hold
    // the arena capture here, so add the fill lights up instead of reading it.
    let fill = node(vec3(0));
    for (const light of node(builder.lightsNode).getLightNodes(builder)) {
      if (light.light?.isAmbientLight) fill = fill.add(light.colorNode);
      else if (light.light?.isHemisphereLight) {
        fill = fill.add(mix(light.groundColorNode, light.colorNode, dot(n, light.lightDirectionNode).mul(0.5).add(0.5)));
      }
    }
    const { irradiance } = builder.context;
    If(inside, () => {
      irradiance.addAssign(max(vec3(colour(0), colour(1), colour(2)), fill.mul(-0.5)));
    });
  }
}
/** @type {any} */ (ArenaProbeLight.prototype)._lightNode = ArenaProbeNode;

/** The map in use. `live` is one over the capture's intensity, or 0 for the neutral light. */
const environment = {
  /** @type {any} */
  map: null,
  live: uniform(0),
  boxMin: uniform(new THREE.Vector4()), boxMax: uniform(new THREE.Vector4()), boxEye: uniform(new THREE.Vector3()),
  red: uniform(new THREE.Vector4()), green: uniform(new THREE.Vector4()), blue: uniform(new THREE.Vector4()),
};

/** Follows `environment.map`, so a new capture swaps a texture and keeps every pipeline. */
class ArenaMapNode extends PMREMNode {
  static get type() { return "ArenaMapNode"; }

  updateBefore(frame) {
    if (this.value !== environment.map) this.value = environment.map;
    return super.updateBefore(frame);
  }
}

/** The arena capture with room-aligned reflections and the original diffuse light. */
class ArenaEnvironmentNode extends Node {
  static get type() { return "ArenaEnvironmentNode"; }

  constructor() {
    super("vec3");
  }

  setup(builder) {
    const ray = builder.context.getUV(this, builder);
    const level = node(builder.context.getTextureLevel(this));
    const { live, boxMin, boxMax, boxEye, red, green, blue } = environment;
    const map = at => node(new ArenaMapNode(environment.map, at, level));
    // Three asks for diffuse light with a constant roughness of one.
    if (level.isConstNode && level.value === 1) {
      return Fn(() => {
        const n = vec4(ray, 1), result = vec3(0).toVar();
        If(live.greaterThan(0), () => {
          result.assign(max(vec3(dot(red, n), dot(green, n), dot(blue, n)), vec3(0)).mul(live).div(Math.PI));
        }).Else(() => { result.assign(map(ray)); });
        return result;
      })();
    }
    const p = node(positionWorld);
    const safeRay = max(ray.abs(), vec3(1e-6)).mul(step(vec3(0), ray).mul(2).sub(1));
    const wall = max(boxMin.xyz.sub(p).div(safeRay), boxMax.xyz.sub(p).div(safeRay));
    const local = p.add(ray.mul(max(min(min(wall.x, wall.y), wall.z), 0))).sub(boxEye);
    const inside = boxMin.w.greaterThan(0).and(p.greaterThanEqual(boxMin.xyz.sub(0.1)).all()).and(p.lessThanEqual(boxMax.xyz.add(0.1)).all());
    const aimed = normalize(mix(normalize(local), ray, level.pow(4)));
    return map(node(select(inside, aimed, ray)));
  }
}
const arenaEnvironment = new ArenaEnvironmentNode();

/**
 * Gives WebGPU materials the capture. Pass null to go back to `scene.environment`.
 * Install it with the neutral light before shaders compile. Adding it afterwards
 * compiles every material a second time.
 * @param {THREE.Scene} scene
 * @param {THREE.Texture | null} map
 * @param {number} [intensity] The capture's intensity. Leave out for the neutral light.
 */
export function setArenaEnvironment(scene, map, intensity = 0) {
  const target = /** @type {any} */ (scene);
  if (!map) {
    if (target.environmentNode) target.environmentNode = null;
    return;
  }
  const { boxMin, boxMax, boxEye, diffuse } = reflectionUniforms;
  environment.map = map;
  environment.live.value = intensity ? 1 / intensity : 0;
  environment.boxMin.value.copy(/** @type {any} */ (boxMin));
  environment.boxMax.value.copy(/** @type {any} */ (boxMax));
  environment.boxEye.value.copy(/** @type {any} */ (boxEye));
  for (const key of /** @type {const} */ (["red", "green", "blue"])) environment[key].value.copy(/** @type {any} */ (diffuse[key]));
  target.environmentNode = arenaEnvironment;
}

/** Half-resolution haze and floor reflections, drawn after the arena. */
class ArenaLightingNode extends Node {
  static get type() { return "ArenaLightingNode"; }

  constructor(depthNode, sceneNode, camera) {
    super("vec4");
    this.depthNode = depthNode;
    this.sceneNode = sceneNode;
    this.camera = camera;
    /** Share of the output the scene is drawn at. */
    this.resolutionScale = 1;
    this.updateBeforeType = NodeUpdateType.FRAME;
    const target = () => {
      const t = new RenderTarget(1, 1, { depthBuffer: false, count: 2, type: THREE.HalfFloatType });
      for (const map of t.textures) map.minFilter = map.magFilter = THREE.NearestFilter;
      return t;
    };
    this.marched = target();
    this.blurred = target();
    this.march = quadMaterial();
    this.march.name = "ArenaLighting.march";
    this.blur = quadMaterial();
    this.blur.name = "ArenaLighting.blur";
    this.hazeMap = passTexture(node(this), this.blurred.textures[0]);
    this.glossMap = passTexture(node(this), this.blurred.textures[1]);
    /** @type {any} */
    this.shadowMap = null;
    this.on = uniform(0);
    this.hazeOn = uniform(0);
    this.glossOn = uniform(0);
    this.world = uniform(camera.matrixWorld);
    this.view = uniform(camera.matrixWorldInverse);
    this.projection = uniform(camera.projectionMatrix);
    this.unproject = uniform(camera.projectionMatrixInverse);
    this.eye = uniform(new THREE.Vector3());
    this.sunDirection = uniform(lighting.sunDirection);
    this.sunColor = uniform(new THREE.Vector3());
    this.time = uniform(0);
    this.haze = uniform(new THREE.Vector4());
    this.shape = uniform(new THREE.Vector4());
    this.pixel = uniform(new THREE.Vector2());
    this.beamPosition = uniformArray(lighting.beamPosition, "vec4");
    this.beamDirection = uniformArray(lighting.beamDirection, "vec4");
    this.beamColor = uniformArray(lighting.beamColor, "vec3");
    this.glowPosition = uniformArray(lighting.glowPosition, "vec4");
    this.glowColor = uniformArray(lighting.glowColor, "vec3");
    this.glossPlane = uniformArray(lighting.glossPlane, "vec4");
  }

  /** Distance along the view for one screen position. */
  distanceAt(at) {
    return node(getViewPosition(at, this.depthNode.sample(at).r, this.unproject)).z.negate();
  }

  worldAt(at, depth) {
    return node(this.world).mul(vec4(node(getViewPosition(at, depth, this.unproject)), 1)).xyz;
  }

  sunVisible(p) {
    if (!this.shadowMap) return float(1);
    const c = node(lightShadowMatrix(lighting.sun)).mul(vec4(p, 1)).toVar();
    const at = vec3(c.x.div(c.w), c.y.div(c.w).oneMinus(), c.z.div(c.w).sub(0.0004)).toVar();
    const inside = at.greaterThanEqual(vec3(0)).all().and(at.lessThanEqual(vec3(1)).all());
    return select(inside, node(texture(this.shadowMap, at.xy)).compare(at.z).r, float(1));
  }

  marchHaze(ray, distanceTo, jitter) {
    const { haze, shape, eye } = this;
    const result = vec4(0, 0, 0, 1).toVar();
    const near = float(0).toVar(), far = min(distanceTo, shape.x).toVar();
    const t = haze.w.sub(eye.y).div(select(ray.y.abs().greaterThan(1e-4), ray.y, float(1e-4)));
    If(ray.y.greaterThan(0), () => { far.assign(select(eye.y.greaterThan(haze.w), float(0), min(far, t))); })
      .ElseIf(eye.y.greaterThan(haze.w), () => { near.assign(max(near, t)); });
    If(far.greaterThan(near), () => {
      const g = shape.y, cosine = dot(ray, this.sunDirection);
      const phase = min(g.mul(g).oneMinus().div(max(g.mul(g).add(1).sub(g.mul(cosine).mul(2)), 1e-3).pow(1.5)), 6).toVar();
      const sum = vec3(0).toVar(), seen = float(1).toVar(), last = near.toVar();
      Loop(STEPS, ({ i }) => {
        const k = float(i).add(1).div(STEPS);
        const next = near.add(far.sub(near).mul(k).mul(k.mul(0.65).add(0.35))).toVar();
        const length = next.sub(last).toVar();
        const p = eye.add(ray.mul(last.add(length.mul(jitter)))).toVar();
        last.assign(next);
        const above = p.y.sub(haze.y);
        const air = exp(max(above, 0).negate().div(haze.z))
          .mul(smoothstep(haze.w.mul(0.7), haze.w, p.y).oneMinus())
          .mul(exp(min(above, 0).mul(0.3)))
          .mul(sin(p.x.mul(0.21).add(this.time.mul(0.17)).add(sin(p.z.mul(0.16).sub(this.time.mul(0.11)))))
            .mul(sin(p.y.mul(0.33).add(p.z.mul(0.13)).sub(this.time.mul(0.09)))).mul(0.18).add(0.82));
        const amount = haze.x.mul(air).mul(length).toVar();
        const light = vec3(0).toVar();
        If(dot(this.sunColor, vec3(1)).greaterThan(0), () => {
          light.addAssign(this.sunColor.mul(phase).mul(this.sunVisible(p)));
        });
        loop({ start: int(0), end: int(MAX_BEAMS), type: "int", name: "j" }, ({ j }) => {
          const color = node(this.beamColor.element(j));
          If(dot(color, vec3(1)).greaterThan(0), () => {
            const from = node(this.beamPosition.element(j)), aim = node(this.beamDirection.element(j));
            const d = p.sub(from.xyz).toVar(), h = d.length().toVar();
            const cone = smoothstep(from.w, aim.w, dot(d, aim.xyz).div(max(h, 1e-3)));
            light.addAssign(color.mul(cone).mul(cone).mul(18).div(h.add(6)));
          });
        });
        loop({ start: int(0), end: int(MAX_GLOWS), type: "int", name: "k" }, ({ k: index }) => {
          const at = node(this.glowPosition.element(index));
          const d = p.sub(at.xyz).div(at.w).toVar();
          light.addAssign(node(this.glowColor.element(index)).mul(exp(dot(d, d).negate())));
        });
        sum.addAssign(light.mul(seen).mul(amount));
        seen.mulAssign(exp(amount.mul(shape.z).negate()));
      });
      result.assign(vec4(sum, seen));
    });
    return result;
  }

  traceFloor(at, p, ray, distanceTo, jitter) {
    const result = vec4(0).toVar();
    const plane = vec4(0).toVar();
    loop({ start: int(0), end: int(MAX_GLOSS), type: "int", name: "j" }, ({ j }) => {
      const g = node(this.glossPlane.element(j));
      If(p.y.sub(g.x).abs().lessThan(0.07).and(max(p.x.abs(), p.z.abs()).lessThan(g.y)), () => { plane.assign(g); });
    });
    const facing = ray.y.add(1);
    const weight = plane.w.mul(plane.z.add(plane.z.oneMinus().mul(facing.pow(5))))
      .mul(smoothstep(35, 60, distanceTo).oneMinus()).toVar();
    If(ray.y.lessThan(-0.01).and(weight.greaterThan(0.01)), () => {
      const right = vec2(this.pixel.x, 0), down = vec2(0, this.pixel.y);
      const depth = offset => this.depthNode.sample(at.add(offset)).r.toVar();
      const here = depth(vec2(0)), r = depth(right), l = depth(right.negate()), u = depth(down), d = depth(down.negate());
      const dx = select(r.sub(here).abs().lessThan(here.sub(l).abs()),
        this.worldAt(at.add(right), r).sub(p), p.sub(this.worldAt(at.sub(right), l)));
      const dy = select(u.sub(here).abs().lessThan(here.sub(d).abs()),
        this.worldAt(at.add(down), u).sub(p), p.sub(this.worldAt(at.sub(down), d)));
      const n = cross(node(dx), node(dy)).toVar();
      If(n.y.abs().greaterThan(max(n.length(), 1e-12).mul(0.97)), () => {
        const bounce = vec3(ray.x, ray.y.negate(), ray.z).toVar();
        const before = float(0).toVar();
        const project = t => {
          const v = node(this.view).mul(vec4(p.add(bounce.mul(t)), 1)).xyz.toVar();
          return { screen: node(getScreenPosition(v, this.projection)).toVar(), away: v.z.negate() };
        };
        loop({ start: int(0), end: int(22), type: "int", name: "s" }, ({ s }) => {
          const k = float(s).add(jitter).div(22);
          const t = k.mul(k).mul(34).add(0.06).toVar();
          const c = project(t);
          If(c.away.lessThan(0.1).or(c.screen.lessThan(vec2(0)).any()).or(c.screen.greaterThan(vec2(1)).any()), () => { Break(); });
          const gap = c.away.sub(this.distanceAt(c.screen)).toVar();
          If(gap.greaterThan(0.02).and(gap.lessThan(max(0.5, t.sub(before).mul(1.4)))), () => {
            const lo = before.toVar(), hi = t.toVar();
            loop({ start: int(0), end: int(5), type: "int", name: "b" }, () => {
              const mid = lo.add(hi).mul(0.5).toVar();
              const m = project(mid);
              If(m.away.greaterThan(this.distanceAt(m.screen)), () => { hi.assign(mid); }).Else(() => { lo.assign(mid); });
            });
            const found = project(hi).screen;
            const border = node(smoothstep(vec2(0), vec2(0.1), found)).mul(smoothstep(vec2(0), vec2(0.1), found.oneMinus()));
            const part = weight.mul(border.x).mul(border.y).mul(smoothstep(16, 34, hi).oneMinus()).toVar();
            result.assign(vec4(node(this.sceneNode.sample(found)).rgb.min(2).mul(part), part));
            Break();
          });
          before.assign(t);
        });
      });
    });
    return result;
  }

  /** Haze and reflections leave each half-resolution draw together. @param {any} material */
  outputs(material) {
    const haze = property("vec4"), gloss = property("vec4");
    material.outputNode = outputStruct(haze, gloss);
    return [node(haze), node(gloss)];
  }

  buildMarch() {
    const [outHaze, outGloss] = this.outputs(this.march);
    this.march.colorNode = Fn(() => {
      const at = node(uv()).toVar();
      const depth = this.depthNode.sample(at).r.toVar();
      const p = this.worldAt(at, depth).toVar();
      const toward = p.sub(this.eye).toVar();
      const distanceTo = toward.length().toVar();
      const ray = toward.div(distanceTo).toVar();
      // The 4x4 ordered pattern from the WebGL pass.
      const a = node(screenCoordinate.xy.floor()).mod(2), b = node(screenCoordinate.xy.floor()).div(2).floor().mod(2);
      const tile = v => v.x.sub(v.y).abs().mul(2).add(v.y);
      const jitter = tile(a).mul(4).add(tile(b)).add(0.5).div(16).toVar();
      const air = vec4(0, 0, 0, 1).toVar(), gloss = vec4(0).toVar();
      If(this.hazeOn.greaterThan(0), () => {
        const pit = this.shape.w.mul(smoothstep(0.2, 1.2, this.haze.y.sub(p.y)));
        air.assign(mix(this.marchHaze(ray, distanceTo, jitter), vec4(0, 0, 0, 1), pit));
      });
      If(this.glossOn.greaterThan(0).and(depth.lessThan(1)), () => { gloss.assign(this.traceFloor(at, p, ray, distanceTo, jitter)); });
      outHaze.assign(air);
      outGloss.assign(gloss);
      return vec4(0);
    })();
    this.march.needsUpdate = true;
  }

  /** @param {any} frame @returns {any} */
  updateBefore(frame) {
    const { renderer } = frame;
    const on = activeLighting();
    this.on.value = on.haze || on.gloss ? 1 : 0;
    this.hazeOn.value = on.haze ? 1 : 0;
    this.glossOn.value = on.gloss ? 1 : 0;
    readArenaLights();
    showPaintedBeams(!on.haze);
    if (!this.on.value) return;
    const { haze, sun } = lighting;
    const map = sun?.castShadow ? sun.shadow.map?.depthTexture ?? null : null;
    if (map !== this.shadowMap) {
      this.shadowMap = map;
      this.buildMarch();
    }
    this.eye.value.setFromMatrixPosition(this.camera.matrixWorld);
    this.sunColor.value.set(lighting.sunColor.r, lighting.sunColor.g, lighting.sunColor.b);
    this.time.value = performance.now() / 1000 % 3600;
    if (haze) {
      this.haze.value.set(haze.density, haze.base, haze.falloff, haze.top);
      this.shape.value.set(haze.reach, haze.forward, haze.veil, haze.pits ?? 0);
    }
    renderer.getDrawingBufferSize(size).multiplyScalar(this.resolutionScale).floor();
    this.pixel.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y));
    if (size.x < 1 || size.y < 1) return;
    const w = Math.max(1, Math.ceil(size.x / 2)), h = Math.max(1, Math.ceil(size.y / 2));
    this.marched.setSize(w, h);
    this.blurred.setSize(w, h);
    rendererState = RendererUtils.resetRendererState(renderer, rendererState);
    for (const [target, material] of [[this.marched, this.march], [this.blurred, this.blur]]) {
      quad.material = /** @type {any} */ (material);
      quad.name = material.name;
      renderer.setRenderTarget(target);
      quad.render(renderer);
    }
    RendererUtils.restoreRendererState(renderer, rendererState);
  }

  setup(builder) {
    const shared = context(builder.getSharedContext());
    this.march.contextNode = this.blur.contextNode = node(shared);
    this.buildMarch();
    const cell = this.pixel.mul(2);
    const [outHaze, outGloss] = this.outputs(this.blur);
    this.blur.colorNode = Fn(() => {
      const at = node(uv()).toVar(), here = this.distanceAt(at).toVar(), total = float(0).toVar();
      const air = vec4(0).toVar(), gloss = vec4(0).toVar();
      for (let y = -2; y < 2; y += 1) for (let x = -2; x < 2; x += 1) {
        const p = at.add(cell.mul(vec2(x, y))).toVar();
        const w = max(1e-3, this.distanceAt(p).sub(here).abs().div(here.mul(0.12).add(0.1)).oneMinus()).toVar();
        air.addAssign(node(texture(this.marched.textures[0], p)).mul(w));
        gloss.addAssign(node(texture(this.marched.textures[1], p)).mul(w));
        total.addAssign(w);
      }
      outHaze.assign(air.div(total));
      outGloss.assign(gloss.div(total));
      return vec4(0);
    })();
    this.blur.needsUpdate = true;
    return this.hazeMap;
  }

  /** Lays the result over the finished arena colour. */
  over(color) {
    const cell = this.pixel.mul(2);
    return Fn(() => {
      const base = node(color).toVar();
      // Reading the haze map keeps this pass running while it is switched off.
      const air = node(this.hazeMap).toVar(), gloss = node(this.glossMap).toVar();
      If(this.on.greaterThan(0), () => {
        const at = node(uv()).toVar(), here = this.distanceAt(at).toVar(), total = float(0).toVar();
        const low = at.div(cell).sub(0.5).toVar(), corner = low.floor().toVar(), part = low.fract().toVar();
        air.assign(vec4(0));
        gloss.assign(vec4(0));
        for (let i = 0; i < 4; i += 1) {
          const x = i & 1, y = i >> 1;
          const p = corner.add(vec2(x, y)).add(0.5).mul(cell).clamp(0, 1).toVar();
          const away = this.distanceAt(p).sub(here).abs().div(here.mul(0.06).add(0.05));
          const side = (x ? part.x : part.x.oneMinus()).mul(y ? part.y : part.y.oneMinus());
          const w = side.add(1e-3).div(away.mul(away).mul(16).add(1)).toVar();
          air.addAssign(this.hazeMap.sample(p).mul(w));
          gloss.addAssign(this.glossMap.sample(p).mul(w));
          total.addAssign(w);
        }
        air.divAssign(total);
        gloss.divAssign(total);
        base.assign(vec4(base.rgb.mul(gloss.a.oneMinus()).mul(air.a).add(gloss.rgb.mul(air.a)).add(air.rgb), base.a));
      });
      return base;
    })();
  }

  dispose() {
    super.dispose();
    showPaintedBeams(true);
    this.marched.dispose();
    this.blurred.dispose();
    this.march.dispose();
    this.blur.dispose();
  }
}

/**
 * @param {any} depthNode Scene depth texture node.
 * @param {any} sceneNode Scene colour texture node.
 * @param {THREE.PerspectiveCamera} camera
 */
export function arenaLighting(depthNode, sceneNode, camera) {
  return new ArenaLightingNode(depthNode, sceneNode, camera);
}
