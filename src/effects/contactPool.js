import { createEventParticles } from "./eventParticles.js";
import * as THREE from "three";
import { BatchedRenderer, ParticleSystem, ConstantValue, IntervalValue, PointEmitter } from "three.quarks";
import { wheelSurfaceY } from "../contactShadows.js";

function material(smoke, shard = false) {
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
      // Outside the gradient radius the source is fully transparent.
      c.fillRect(x - 28, y - 28, 56, 56);
    }
  } else {
    c.fillStyle = "white";
    c.beginPath();
    if (shard) {
      c.moveTo(0, 53);
      c.lineTo(87, 24);
      c.lineTo(128, 88);
      c.lineTo(32, 101);
    } else {
      c.moveTo(2, 62);
      c.lineTo(95, 48);
      c.lineTo(124, 65);
      c.lineTo(88, 77);
    }
    c.fill();
  }
  return new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
    blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

export function createContactPool(scene, GpuRenderer, rooftop = false, arena = null, detailedContacts = false) {
  const batch = GpuRenderer ? new GpuRenderer() : new BatchedRenderer();
  batch.name = "cartContactFx";
  scene.add(batch);
  const amber = material(false), haze = material(true), shards = material(false, true);
  let seed = 120;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);

  // Quarks may subdivide a frame. Cache against the actual particle step.
  let smokeDt = -1, sparkDt = -1, drag = 1, cooling = 1;

  function make(kind) {
    const smoke = kind === "smoke", water = kind === "water", ko = kind === "ko";
    const chips = kind === "chips", puff = kind === "puff";
    const continuous = smoke || water;
    const life = ko ? new IntervalValue(.4, 1) : water ? new IntervalValue(.18, .48)
      : smoke ? new IntervalValue(.42, .79) : new IntervalValue(.39, .86);
    const size = ko ? new IntervalValue(.12, .4) : water ? new IntervalValue(.055, .16)
      : smoke ? new IntervalValue(.62, 1.17) : new IntervalValue(.2, .47);
    const rate = new ConstantValue(0);
    const count = new ConstantValue(ko ? 59 : 29);
    const slot = { rate, count, hot: false, sin: 0, cos: 1, angle: 0, strength: 1, floor: null, tint: new THREE.Color() };
    const system = new ParticleSystem({
      looping: continuous, duration: continuous ? 4 : .12, autoDestroy: false, worldSpace: true,
      shape: new PointEmitter(), material: ko || chips ? shards : smoke || puff ? haze : amber,
      emissionOverTime: rate,
      emissionBursts: continuous ? [] : [{ time: 0, count, probability: 1, cycle: 1, interval: 0 }],
      startLife: life,
      startSpeed: new ConstantValue(0),
      startSize: size,
      behaviors: [{
        type: "Contact", clone() { return { ...this }; }, toJSON() { return { type: this.type }; },
        reset() {}, frameUpdate() {},
        initialize(p) {
          const side = random() < .5 ? -1 : 1;
          p.rotation = random() * 6;
          if (!continuous && !ko) {
            // Scatter across the contact patch. Harder hits throw farther
            // and stay hot longer without increasing the particle cap.
            const offset = (random() - .5) * .28 * slot.strength;
            p.position.x -= offset * slot.sin;
            p.position.z += offset * slot.cos;
            p.life *= .62 + .38 * slot.strength;
          }
          if (chips || puff) {
            const a = slot.angle + side * (.32 + random() * 1.8);
            const speed = (puff ? .6 + random()*1.8 : 2 + random()*5) * slot.strength;
            const rise = (puff ? .7 + random() : 1.6 + random()*3.8) * slot.strength;
            p.velocity.set(Math.cos(a)*speed, rise, Math.sin(a)*speed);
            if (puff) p.color.set(.63,.72,.84,.32);
            else p.color.set(.48,.59,.76,1);
          } else if (ko) {
            const a = random() * Math.PI * 2, speed = 4 + random() * 8;
            p.velocity.set(speed * Math.cos(a), 1 + random() * 8, speed * Math.sin(a));
            const { r, g, b } = slot.tint;
            p.color.set(.17 + 2.1 * r, .17 + 2.1 * g, .17 + 2.1 * b, 1);
          } else if (water) {
            const spread = (random() * 3 + .6) * slot.strength;
            const power = Math.abs(slot.strength);
            const back = (1 + random() * 3) * power;
            const { sin, cos } = slot;
            p.velocity.set(cos * spread - sin * back, (random() * 3.9 + 1) * power, sin * spread + cos * back);
            p.color.set(.45, .86, 1.24, .8);
          } else if (smoke) {
            const carry = .85 + random() * .55;
            p.velocity.set(slot.cos * carry + side * random() * .7, .35 + random() * .58,
              slot.sin * carry + (random() - .5) * 1.4);
            p.color.set(.8, .76, .85, .31);
          } else {
            const lateral = side * (3 + random() * 8) * slot.strength * (1 - .35 * slot.strength);
            const forward = (1 + random() * 11) * slot.strength;
            const { sin, cos } = slot;
            p.velocity.set(forward * cos - lateral * sin, (1 + random() * 4) * slot.strength, forward * sin + lateral * cos);
            p.color.set(4, 1 + random() * 1.6, .26, 1);
            if (slot.hot) {
              p.color.z = .85;
              p.velocity.y *= 1.22;
            }
          }
        },
        update(p, dt) {
          const t = p.age / p.life;
          p.size.copy(p.startSize);
          if (puff) {
            if (smokeDt !== dt) {
              smokeDt = dt;
              drag = Math.exp(-2.8*dt);
            }
            p.velocity.multiplyScalar(drag);
            p.velocity.y += dt * 2.4;
            if (typeof p.rotation === "number") p.rotation += dt * .85;
            p.size.multiplyScalar(1.1 + 4.8*t);
            p.color.w = .38 * Math.min(1, t*9) * (1-t)**1.5;
            return;
          }
          if (ko) {
            p.velocity.y -= dt * 14;
            if (typeof p.rotation === "number") p.rotation += dt * 6;
            p.size.x *= 1.6;
            p.size.y *= .18 + Math.abs(Math.cos(p.age * 12));
            p.color.w = 1 - t;
            return;
          }
          if (water) {
            p.velocity.y -= dt * 15;
            p.rotation = Math.atan2(p.velocity.y, p.velocity.x);
            p.color.w = p.position.y < slot.floor ? 0 : 1 - t;
            return;
          }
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
          if (chips) {
            if (typeof p.rotation === "number") p.rotation += dt * 11;
            p.size.multiplyScalar(.48 * (1-t*t));
            p.size.y *= .3 + .7*Math.abs(Math.cos(p.age*15));
            p.color.w = 1-t*t;
            return;
          }
          if (slot.hot) {
            p.size.x *= 1.6 - .6*t;
            p.size.y *= .68;
            if (sparkDt !== dt) {
              sparkDt = dt;
              cooling = Math.exp(-6*dt);
            }
            p.color.z *= cooling;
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

  const hits = Array.from({ length: 4 }, () => make("hit"));
  const tires = Array.from({ length: 8 }, () => make("smoke"));
  const drops = rooftop ? [make("water"), make("water")] : [];
  const bursts = Array.from({ length: 4 }, () => make("ko"));
  const wheels = [...tires, ...drops];
  // Keep collision fragments separate from the KO slots, but batch both
  // with the existing materials. No emitter allocation on the hit path.
  const extras = detailedContacts ? hits.map(() => [make("puff"), make("chips")]) : [];
  const impacts = [...hits, ...bursts, ...extras.flat()];
  const all = [...impacts, ...wheels];
  let burstIndex = 0;
  let cursor = 0, remaining = 0;
  function launch({ slot }, count, strength, angle, floor, hot) {
    slot.hot = hot;
    slot.strength = strength;
    slot.angle = angle;
    slot.sin = Math.sin(angle);
    slot.cos = Math.cos(angle);
    slot.count.value = count;
    slot.floor = floor == null ? null : floor + .08;
  }
  const events = arena && createEventParticles(scene, batch, arena, haze, () => { remaining = 2.4; });
  function reset(keepWaiting = false) {
    events?.reset(keepWaiting);
    for (const { system, slot } of all) {
      system.stop();
      slot.rate.value = 0;
    }
    remaining = 0;
    batch.visible = false;
  }
  return {
    scene,
    rooftop,
    events,
    detailedContacts,
    warm() {
      events?.warm();
      this.eliminate(new THREE.Vector3(0, -500, 0), 0xffffff);
      this.hit(0, -500, 0, 0, 1, detailedContacts);
      this.tire(0, new THREE.Vector3(0, -500, 0), 90);
      batch.update(1 / 60);
      batch.update(1 / 60);
      for (const child of batch.children) child.frustumCulled = false;
      return reset;
    },
    hit(x, y, z, angle, intensity, detailed = false) {
      const index = cursor++ % hits.length;
      const floor = wheelSurfaceY(x, z);
      const hot = detailed && detailedContacts;
      // Retain the readable 22 sparks on a .24 rear hit. Keep launch
      // velocity responsive through the full range of boost impulses.
      const strength = .30 + .70 * Math.min(1.35, intensity) / 1.35;
      const density = Math.min(1, .55 + (intensity - .20) * 5, .67 + intensity * .33);
      const total = Math.round(29 * density);
      const smokeCount = hot ? Math.round(5 * density) : 0;
      const chipCount = hot ? Math.round(6 * density) : 0;
      const sparks = hits[index];
      launch(sparks, total - smokeCount - chipCount, strength, angle, floor, hot);
      sparks.system.emitter.position.set(x, y, z);
      sparks.system.emitter.updateMatrixWorld(true);
      sparks.system.restart();
      if (hot) {
        // All three bursts originate at the same world transform.
        for (let i = 0; i < 2; i++) {
          const extra = extras[index][i];
          launch(extra, i === 0 ? smokeCount : chipCount, strength, angle, floor, hot);
          const emitter = extra.system.emitter;
          emitter.position.copy(sparks.system.emitter.position);
          emitter.matrix.copy(sparks.system.emitter.matrix);
          emitter.matrixWorld.copy(sparks.system.emitter.matrixWorld);
          extra.system.restart();
        }
      }
      remaining = Math.max(remaining, 1.1);
    },
    eliminate(pos, color) {
      const { slot, system } = bursts[burstIndex++ % bursts.length];
      slot.tint.setHex(color);
      system.emitter.position.copy(pos);
      system.emitter.updateMatrixWorld(true);
      system.restart();
      remaining = Math.max(remaining, 1.1);
    },
    tire(i, pos, rate, axis = null, waterSide = null) {
      const { slot, system } = waterSide != null ? drops[i] : tires[i];
      slot.cos = axis?.x ?? 0;
      slot.sin = axis?.z ?? 0;
      if (waterSide != null) {
        slot.strength = waterSide * (.25 + .75 * Math.sqrt(rate / 165));
        slot.floor = pos.y - .12;
      }
      system.emitter.position.copy(pos);
      system.emitter.updateMatrixWorld(true);
      slot.rate.value = rate;
      system.play();
      remaining = Math.max(remaining, 1.1);
    },
    step(dt, disabled, flashes) {
      if (!remaining) return;
      if (disabled) return reset();
      if (dt >= remaining) return reset(true);
      if (!flashes) for (const { system } of impacts) system.stop();
      remaining -= dt;
      batch.visible = true;
      batch.update(Math.min(.1, dt));
      for (const { slot } of wheels) slot.rate.value = 0;
    },
    dispose() {
      events?.dispose();
      for (const { system } of all) system.dispose();
      if (batch.dispose) batch.dispose();
      else for (const child of batch.children) {
        child.dispose();
        child.material.dispose();
      }
      batch.removeFromParent();
      for (const mat of [amber, haze, shards]) {
        mat.map.dispose();
        mat.dispose();
      }
    },
  };
}
