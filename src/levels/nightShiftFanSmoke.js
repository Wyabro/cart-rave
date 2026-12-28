import * as T from "three";
import { BatchedRenderer, ConstantValue, Matrix4, ParticleSystem, PointEmitter, RenderMode } from "three.quarks";
import { FAN_PULL_RADIUS } from "../physics/nightShiftFan.js";

const COUNT = 192;
const TAU = 2 * Math.PI;

// Wind-shear bends the wisps across the flow. A soft envelope hides
// the billboard edges even when several layers overlap.
function smokeMap() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + .5) / size * 2 - 1;
    const y = (Math.floor(i / size) + .5) / size * 2 - 1;
    const v = y + .14 * Math.sin(5*x + 3*y) + .06 * Math.sin(11*x - 7*y);
    const u = x + .12 * Math.cos(7*v + 2*x);
    const curl = Math.sin(9*u + 13*v) * Math.cos(16*v - 4*u);
    const detail = Math.sin(23*u - 32*v) * Math.cos(43*v + 11*u);
    const fade = (1 - x*x) * (1 - y*y);
    pixels[i*4+3] = 255 * fade * Math.exp(-2*u*u - 3*v*v) * (.62 + .25*curl + .13*detail);
  }
  const map = new T.DataTexture(pixels, size, size);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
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
    p.lift = i * .414213562 % 1;
    p.rim = i % 5 === 0;
    p.velocity.set(0, 1, 0);
  }
}

function animate(p, phase, time, radius) {
  const { angle, delay, spread, lift } = p;
  let a, r, y, radial, angular, rise;
  if (phase === "blast") {
    // A short puff rolls over the rim as the main plume expands and dissipates.
    const t = time - delay * .23;
    const life = p.rim ? .32 + .26*lift : .48 + .48*lift;
    if (t < 0 || t >= life) {
      p.color.w = 0;
      return;
    }
    const f = t / life;
    angular = (1 + spread) * (1-f);
    a = angle + .32*spread + (1+spread)*t*(1-.5*f);
    radial = p.rim ? 2 + 5*spread : 1 + 3*delay;
    r = (p.rim ? radius - .35 : 1 + spread*(radius-2)) + radial*t;
    const speed = p.rim ? 4 + 4*lift : 11 + 17*lift;
    y = .13 + speed*t*(1 - .4*f);
    rise = speed*(1 - .8*f);
    const alpha = Math.min(1, t*55, (1-f)*2.4);
    p.size.setScalar((p.rim ? 1.25 : 1.6) + 2.1*f + .65*spread);
    p.color.set(.76, .86, .94, .25 * alpha * (1 - .65*f));
  } else {
    // The last second draws more vapor through the same spiral lanes.
    const warning = phase === "warning";
    const f = (time * (1.05 + .35*lift) + delay) % 1;
    const start = FAN_PULL_RADIUS - 2*spread;
    radial = -(start - 1.3) * (.5 + f);
    r = start - (start - 1.3)*f*(.5+.5*f);
    angular = .7 + 1.9*f;
    a = angle + .28*spread + .7*f + .95*f*f;
    y = .16 + (.22 + .85*lift) * Math.sin(Math.PI*f);
    rise = Math.PI * (.22 + .85*lift) * Math.cos(Math.PI*f);
    const alpha = Math.min(1, time*4, f*6, (1-f)*6);
    p.size.setScalar(1.05 + .8*lift + .35*(1-f));
    const density = warning ? .23 : spread < .55 ? .19 : 0;
    p.color.set(.62, .73, .81, alpha * density);
  }
  const c = Math.cos(a), s = Math.sin(a);
  p.position.set(r*c, y, r*s);
  p.velocity.set(radial*c - r*s*angular, rise, radial*s + r*c*angular);
}

export function createFanSmoke(parent, radius, tsl) {
  const batch = tsl ? tsl.createArenaParticleBatch() : new BatchedRenderer();
  batch.name = "night-shift-fan-smoke";
  batch.visible = false;
  const map = smokeMap();
  const material = new T.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, blending: T.NormalBlending,
  });
  let phase, time;
  const rate = new ConstantValue(COUNT);
  const system = new ParticleSystem({
    shape: new FanEmitter(), material, looping: true, duration: 2,
    renderMode: RenderMode.StretchedBillBoard,
    rendererEmitterSettings: { speedFactor: .091, lengthFactor: .9 },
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
    batch,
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
