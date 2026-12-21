import * as THREE from "three";
import { BatchedRenderer, ParticleSystem, ConstantValue, IntervalValue, PointEmitter } from "three.quarks";
import { wheelSurfaceY } from "../contactShadows.js";

function material(smoke) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d");
  if (smoke) {
    // A repeatable soft, uneven footprint. No gameplay random numbers.
    for (let i = 0; i < 64; i++) {
      const x = 28 + (i * 29 % 72), y = 30 + (i * 41 % 68);
      const g = c.createRadialGradient(x, y, 0, x, y, 28);
      g.addColorStop(0, "rgba(255,255,255,.19)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
  } else {
    c.fillStyle = "white";
    c.beginPath();
    c.moveTo(2, 62);
    c.lineTo(95, 48);
    c.lineTo(124, 65);
    c.lineTo(88, 77);
    c.fill();
  }
  return new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
    blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

export function createContactPool(scene, GpuRenderer) {
  const batch = GpuRenderer ? new GpuRenderer() : new BatchedRenderer();
  batch.name = "cartContactFx";
  scene.add(batch);
  const amber = material(false), haze = material(true);
  let seed = 120;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);

  function make(smoke) {
    const rate = new ConstantValue(0);
    const count = new ConstantValue(29);
    const slot = { rate, count, angle: 0, strength: 1, floor: null };
    const system = new ParticleSystem({
      looping: smoke, duration: smoke ? 4 : .12, autoDestroy: false, worldSpace: true,
      shape: new PointEmitter(), material: smoke ? haze : amber,
      emissionOverTime: rate,
      emissionBursts: smoke ? [] : [{ time: 0, count, probability: 1, cycle: 1, interval: 0 }],
      startLife: smoke ? new IntervalValue(.42, .79) : new IntervalValue(.39, .86),
      startSpeed: new ConstantValue(0),
      startSize: smoke ? new IntervalValue(.62, 1.17) : new IntervalValue(.2, .47),
      behaviors: [{
        type: "Contact", clone() { return { ...this }; }, toJSON() { return { type: this.type }; },
        reset() {}, frameUpdate() {},
        initialize(p) {
          const side = random() < .5 ? -1 : 1;
          p.rotation = random() * 6;
          if (smoke) {
            p.velocity.set(side * random() * .7, .35 + random() * .58, random() * .8);
            p.color.set(.8, .76, .85, .31);
          } else {
            const lateral = side * (3 + random() * 8) * slot.strength;
            const forward = random() * 10 - 4;
            const sin = Math.sin(slot.angle), cos = Math.cos(slot.angle);
            p.velocity.set(forward * cos - lateral * sin, 1 + random() * 4, forward * sin + lateral * cos);
            p.color.set(4, 1 + random() * 1.6, .26, 1);
          }
        },
        update(p, dt) {
          const t = p.age / p.life;
          p.size.copy(p.startSize);
          if (smoke) {
            p.size.multiplyScalar(.62 + 1.9 * t);
            if (typeof p.rotation === "number") p.rotation += .36 * dt;
            p.color.w = .31 * (1 - t) ** 1.6;
            return;
          }
          const v = p.velocity;
          v.y -= dt * 19;
          if (slot.floor != null && p.position.y < slot.floor && v.y < 0) {
            p.position.y = slot.floor;
            v.y *= -.44;
            v.x *= .77;
            v.z *= .77;
          }
          p.rotation = Math.atan2(v.y, v.x);
          p.size.x *= 1.64 - t;
          p.color.w = 1 - t * t;
          p.color.y *= 1 - dt * 1.75;
        },
      }],
    });
    scene.add(system.emitter);
    batch.addSystem(system);
    system.stop();
    return { slot, system };
  }

  const hits = Array.from({ length: 4 }, () => make(false));
  const tires = [make(true), make(true)];
  const all = [...hits, ...tires];
  let cursor = 0, remaining = 0;
  function reset() {
    for (const { system, slot } of all) {
      system.stop();
      slot.rate.value = 0;
    }
    remaining = 0;
    batch.visible = false;
  }
  return {
    scene,
    warm() {
      this.hit(0, -500, 0, 0, 1);
      this.tire(0, new THREE.Vector3(0, -500, 0), 90);
      batch.update(1 / 60);
      batch.update(1 / 60);
      for (const child of batch.children) child.frustumCulled = false;
      return reset;
    },
    hit(x, y, z, angle, strength) {
      const { slot, system } = hits[cursor++ % hits.length];
      slot.strength = strength;
      slot.angle = angle;
      slot.count.value = Math.round(29 * strength);
      const floor = wheelSurfaceY(x, z);
      slot.floor = floor == null ? null : floor + .08;
      system.emitter.position.set(x, y, z);
      system.emitter.updateMatrixWorld(true);
      system.restart();
      remaining = 1;
    },
    tire(i, pos, rate) {
      const { slot, system } = tires[i];
      system.emitter.position.copy(pos);
      system.emitter.updateMatrixWorld(true);
      slot.rate.value = rate;
      system.play();
      remaining = 1;
    },
    step(dt, disabled, flashes) {
      if (!remaining) return;
      if (disabled || dt >= remaining) return reset();
      if (!flashes) for (const { system } of hits) system.stop();
      remaining -= dt;
      batch.visible = true;
      batch.update(Math.min(.1, dt));
      for (const { slot } of tires) slot.rate.value = 0;
    },
    dispose() {
      for (const { system } of all) system.dispose();
      if (batch.dispose) batch.dispose();
      else for (const child of batch.children) {
        child.dispose();
        child.material.dispose();
      }
      batch.removeFromParent();
      for (const mat of [amber, haze]) {
        mat.map.dispose();
        mat.dispose();
      }
    },
  };
}
