import * as T from "three";
import { BatchedRenderer, ConstantValue, Matrix4, ParticleSystem, PointEmitter, RenderMode } from "three.quarks";
import { FAN_PULL_RADIUS } from "../physics/nightShiftFan.js";

const COUNT = 192;
const TAU = 2 * Math.PI;

// The leading end is hot and narrow, with a soft halo and a tapering tail.
// Quarks aligns the long axis with the particle's current velocity.
function sparkMap() {
  const pixels = new Uint8Array(64 * 32 * 4).fill(255);
  for (let i = 0; i < pixels.length / 4; i++) {
    const u = (i % 64 + .5) / 64;
    const v = (Math.floor(i / 64) - 15.5) / 16;
    const head = Math.exp(-((u - .84) ** 2 * 76 + v*v*5));
    const core = Math.exp(-v*v*54) * u*u;
    pixels[4*i+3] = 255 * Math.min(1, head + 1.8*core + .28*u*Math.exp(-v*v*4)) * Math.min(1, (1-u)*18);
  }
  const map = new T.DataTexture(pixels, 64, 32);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Do not draw from gameplay RNG. The same lanes reappear at the same
// point in a cycle even after a pause, late join or quality change.
class FanEmitter extends PointEmitter {
  index = 0;
  initialize(p) {
    const i = this.index++;
    p.angle = (i % 12) * TAU / 12;
    p.delay = i * .618033989 % 1;
    p.spread = i * .754877666 % 1;
    p.heat = i * .414213562 % 1;
    p.rim = i % 5 === 0;
    p.velocity.set(0, 1, 0);
  }
}

function animate(p, phase, time, radius) {
  const { angle, delay, spread, heat } = p;
  let a, r, y, radial, angular, rise;
  if (phase === "blast") {
    // A short crackle runs off the steel rim. Faster inner jets carry
    // blue-white sparks upward, then cool as the fan spins down.
    const t = time - delay * .23;
    const life = p.rim ? .32 + .26*heat : .48 + .48*heat;
    if (t < 0 || t >= life) {
      p.color.w = 0;
      return;
    }
    const f = t / life;
    angular = (1 + spread) * (1-f);
    a = angle + .32*spread + (1+spread)*t*(1-.5*f);
    radial = p.rim ? 2 + 5*spread : 1 + 3*delay;
    r = (p.rim ? radius - .35 : 1 + spread*(radius-2)) + radial*t;
    const speed = p.rim ? 4 + 4*heat : 11 + 17*heat;
    y = .13 + t*(speed - 11*t);
    rise = speed - 22*t;
    const alpha = Math.min(1, t*55, (1-f)*2.4);
    if (p.rim) p.color.set(5, 2.2-1.8*f, .35, alpha);
    else p.color.set(1.25-f, 3.2-2*f, 6, alpha);
  } else {
    // The last second draws more sparks through the same spiral lanes.
    const warning = phase === "warning";
    const f = (time * (1.05 + .35*heat) + delay) % 1;
    const start = FAN_PULL_RADIUS - 2*spread;
    radial = -(start - 1.3) * (.5 + f);
    r = start - (start - 1.3)*f*(.5+.5*f);
    angular = .7 + 1.9*f;
    a = angle + .28*spread + .7*f + .95*f*f;
    y = .16 + (.22 + .85*heat) * Math.sin(Math.PI*f);
    rise = Math.PI * (.22 + .85*heat) * Math.cos(Math.PI*f);
    const alpha = Math.min(1, time*4, f*6, (1-f)*6);
    if (warning) p.color.set(4.8, .18 + heat*.74, .06, alpha);
    else p.color.set(3.8, 1.1+heat, .1, alpha * (spread < .55 ? .86 : 0));
  }
  const c = Math.cos(a), s = Math.sin(a);
  p.position.set(r*c, y, r*s);
  p.velocity.set(radial*c - r*s*angular, rise, radial*s + r*c*angular);
  p.size.setScalar(.079 + .084*heat);
}

export function createFanSparks(parent, radius, tsl) {
  const batch = tsl ? tsl.createArenaParticleBatch() : new BatchedRenderer();
  batch.name = "night-shift-fan-sparks";
  batch.visible = false;
  const map = sparkMap();
  const material = new T.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  });
  let phase, time;
  const rate = new ConstantValue(COUNT);
  const system = new ParticleSystem({
    shape: new FanEmitter(), material, looping: true, duration: 2,
    renderMode: RenderMode.StretchedBillBoard,
    rendererEmitterSettings: { speedFactor: .34, lengthFactor: 1.6 },
    emissionOverTime: rate, startLife: new ConstantValue(2),
    startSpeed: new ConstantValue(0), startSize: new ConstantValue(.1),
    behaviors: [{
      type: "FanFlow", reset() {}, frameUpdate() {}, initialize() {},
      clone() { return { ...this }; }, toJSON() { return { type: this.type }; },
      update(p) { animate(p, phase, time, radius); },
    }],
  });
  system.emitter.name = "night-shift-fan-emitter";
  parent.add(system.emitter, batch);
  batch.addSystem(system);
  // Queue one second of emission once. The round clock drives the pooled
  // particles directly, so Quarks never integrates a second time step.
  system.emit(1, system.emissionState, new Matrix4());
  rate.value = 0;
  return {
    update(nextPhase, seconds, enabled) {
      batch.visible = enabled && nextPhase !== "idle";
      if (!batch.visible) return;
      phase = nextPhase;
      time = seconds;
      // Quarks releases emitters that update before their scene is attached.
      let owner = parent;
      while (owner.parent) owner = owner.parent;
      if (owner.isScene) batch.update(0);
    },
    dispose() {
      system.dispose();
      // WebGPU removes and frees its batches. WebGL only inherits Object3D.dispose.
      batch.dispose();
      for (const child of batch.children) {
        child.dispose();
        child.material.dispose();
      }
      batch.removeFromParent();
      material.dispose();
      map.dispose();
    },
  };
}
