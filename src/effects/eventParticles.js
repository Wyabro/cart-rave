import * as THREE from "three";
import { ParticleSystem, ConstantValue, PointEmitter } from "three.quarks";

// One trip around the outside only. A hole in a shop floor is not an edge.
// Cache the terrain profile at load so the first tie needs no surface searches.
export function surgePath(level, hazards, radius) {
  if (!["classicRecord", "backrooms", "rooftop", "zanzibar", "slickrockDivide", "lastCheckout"].includes(level)) return [];
  const half = hazards?.arenaHalf ?? radius;
  return Array.from({ length: 512 }, (_, i) => {
    const a = i * Math.PI / 256;
    const x = Math.sin(a), z = Math.cos(a);
    const axis = Math.max(Math.abs(x), Math.abs(z));
    let r = radius;
    if (level === "zanzibar") {
      r = half / Math.max(axis, (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2);
    } else if (level === "slickrockDivide" || level === "lastCheckout") {
      let lo = 0, hi = half * 2;
      for (let j = 0; j < 11; j++) {
        const mid = (lo + hi) / 2;
        if (hazards?.isOnSurface?.(mid*x, mid*z)) lo = mid;
        else hi = mid;
      }
      r = lo;
    } else if (level !== "classicRecord") r = half / axis;
    r -= .42;
    return { x: x*r, z: z*r, y: hazards?.sampleFloorY?.(x*r, z*r) ?? 0, a };
  });
}

function texture(foil) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d");
  if (foil) {
    g.fillStyle = "white";
    g.fillRect(6, 11, 52, 42);
    g.fillStyle = "#888";
    g.fillRect(6, 31, 52, 22);
  } else {
    const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "white");
    glow.addColorStop(.32, "#ffffff77");
    glow.addColorStop(1, "#ffffff00");
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "white";
    g.beginPath();
    g.moveTo(31, 4);
    g.lineTo(46, 32);
    g.lineTo(33, 60);
    g.lineTo(18, 32);
    g.fill();
  }
  return new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
    blending: foil ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

function fade(t) {
  return Math.max(0, Math.min(1, t * 10, (1-t) * 1.6));
}

function surge(p, age, level, path) {
  const { u, v, h, s } = p;
  // Cluster spark origins. Continuous smoke and mist follow every edge sample.
  const stride = level === "rooftop" ? 8 : level === "classicRecord" ? 4 : 1;
  const edge = path[Math.floor(u * path.length / stride) * stride];
  const phase = Math.abs(edge.a - Math.PI) / Math.PI;
  const t = (age - phase*.76 - v*.12) / (.59+s*.77);
  p.color.w = fade(t);
  if (!p.color.w) return;
  let rise, drift;
  switch (level) {
    case "classicRecord":
    case "rooftop": {
      // Fan out from short arcs of the rim. The hot tips shorten as
      // gravity slows them. Keep the blue-white roof sparks tightly grouped.
      const roof = level === "rooftop";
      const spread = (p.a / Math.PI - 1) * (roof ? 3.5 : 2.6);
      const apex = 1 + (roof ? 4.8 : 5.2)*h;
      const speed = 4*apex*(1-2*t);
      const width = .19 + .21*v;
      const tangent = spread*t;
      rise = 4*apex*t*(1-t);
      drift = (s-.5)*.6 + (v-.6)*t*2.8;
      p.position.set(edge.x + drift*Math.sin(edge.a) + tangent*Math.cos(edge.a),
        edge.y+.12+rise, edge.z + drift*Math.cos(edge.a) - tangent*Math.sin(edge.a));
      p.rotation = Math.atan2(-spread, speed);
      p.size.set(width, width + Math.hypot(speed, spread)*(.041+.05*v), width);
      if (roof) p.color.set(.22+v, .5+v*2, 4, p.color.w);
      else if (Math.sin(edge.a*12) > 0) p.color.set(3.6, .025, 1.55, p.color.w);
      else p.color.set(.025, 2.2, 3.6, p.color.w);
      return;
    }
    case "backrooms": {
      // Dense charcoal at the base, cool light grazing the tops.
      const curl = Math.sin(p.a+3*t);
      const plume = 3.4 + 3*s + 4*t;
      rise = (.5+6.2*h)*t + .48;
      drift = .8*curl - t*1.45;
      p.rotation = p.a + curl*.7;
      p.size.set(plume, plume*(.88+.48*h), plume);
      const light = .012 + .25*h*h*h;
      p.color.set(light*.62, light*.73, light, .78*p.color.w);
      break;
    }
    case "zanzibar": {
      // Thin layers skim in from the water and pick up sunset light.
      const width = 4 + 3*v + 3*t;
      rise = .25 + (1.2+2.3*h)*t*(2-t);
      drift = (s-.5)*2.6 - 3.5*t;
      p.rotation = .15*Math.sin(p.a+2*t);
      p.size.set(width, 2+2*s+2*t, width);
      p.color.set(1, .83+.12*h, .69+.25*h, .105*p.color.w);
      break;
    }
    case "slickrockDivide": {
      const size = .18 + .26*v;
      rise = (1.2 + 5.8*h) * t * (2-t);
      drift = (s-.5)*.85 + t*.7;
      // Grit rolls inward over the uneven sandstone lip.
      drift -= 3*t;
      rise *= .63;
      p.rotation = p.a + t*5;
      p.size.setScalar(size*(1+2*t));
      p.color.set(2.6, .52+s*.38, .12, p.color.w*.74);
      break;
    }
    case "lastCheckout":
      // Narrow columns scan across each rounded corner like a barcode.
      rise = 2.12 + .82*Math.sin(edge.a*48);
      p.size.set(.16+.13*v, rise*2, .1);
      p.color.set(4, .04, .18, p.color.w);
      drift = -.8*t;
      break;
  }
  p.position.set(edge.x+drift*Math.sin(edge.a), edge.y+.12+rise, edge.z+drift*Math.cos(edge.a));
}

const foilColors = [[1.7,.74,.06], [.05,1.25,1.64], [1.75,.06,.6], [1.4,1.15,.49]];
function confetti(p, age, origins) {
  const { a, u, v, h, s } = p;
  const side = a < Math.PI ? -1 : 1;
  const t = age - v*.14;
  p.position.copy(origins[side < 0 ? 0 : 1]);
  p.position.x += -side*(1.3+u*8.2)*t + .27*Math.sin(t*5+a)*t;
  p.position.y += (4+6*h)*t - 6.4*t*t;
  p.position.z += (s-.68)*t*6;
  const size = .084+.119*v;
  const face = Math.abs(Math.sin(a+9*t));
  p.size.set(size*1.35, size*(.08+.94*face), size);
  p.rotation = a + side*(4+6*u)*t;
  const [r,g,b] = foilColors[Math.floor(s*4)];
  const shine = .6+1.6*face**8;
  p.color.set(r*shine, g*shine, b*shine, fade(t/(1.4+u*.6)));
}

function returnParticle(p, state) {
  const { u, v, h, s, a } = p;
  const { tint, center, time } = state;
  const size = .08 + .14*s;
  let r, y, angle = a, alpha;
  if (v < .25) {
    // Floor marker contracts onto the wheelbase, then rolls back out.
    const t = (time+.6)/1.13;
    r = 1.1 + Math.abs(time)*2.7;
    y = .07 + s*.09;
    angle += 2.6*t;
    alpha = fade(t);
    p.rotation = angle;
    p.size.set(.1,.25,.1);
  } else if (v < .82) {
    // The lowest pieces arrive first. Keep the core open around the face.
    const t = (time + .64 - .21*h)/.8;
    const q = Math.max(0,1-t);
    r = .66 + (2.6+1.5*s)*q*q;
    y = .16 + u*1.72 + (v*3-.55)*q;
    angle += 1.34*t;
    alpha = fade(t);
    p.rotation = angle*2;
    p.size.set(size,size*1.6,size);
  } else {
    const t = (time-.09-h*.08)/.52;
    r = .65 + t*(1+2*s);
    y = .12 + 4*t*(1-t)*(.21+u*.86);
    alpha = fade(t);
    p.rotation = a+t*6;
    p.size.set(size*.68,size*1.7,size);
  }
  p.position.set(center.x+r*Math.cos(angle), center.y+y, center.z+r*Math.sin(angle));
  const white = .08 + .45*h;
  p.color.set(white+3*tint.r, white+3*tint.g, white+3*tint.b, alpha);
}

// Use the contact batch so both Three renderers share its warmup and cleanup.
export function createEventParticles(scene, batch, arena, haze, wake) {
  const path = surgePath(arena.id, arena.hazards, arena.radius);
  const glow = texture(false), foil = texture(true);
  const systems = [];
  let seed = 88923;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  function burst(name, count, material, update) {
    const amount = new ConstantValue(count);
    const system = new ParticleSystem({
      looping: false, duration: .1, autoDestroy: false, worldSpace: true,
      shape: new PointEmitter(), material, emissionOverTime: new ConstantValue(0),
      emissionBursts: [{time: 0, count: amount, probability: 1, cycle: 1, interval: 0}],
      startLife: new ConstantValue(2.3), startSpeed: new ConstantValue(0), startSize: new ConstantValue(.2),
      behaviors: [{
        type: "CartEvent", clone() { return { ...this }; }, toJSON() { return { type: this.type }; },
        reset() {}, frameUpdate() {},
        initialize(p) {
          // Quarks reuses each sprite. Refresh its random parameters on emission.
          Object.assign(p, { a: random()*Math.PI*2, u: random(), v: random(), h: random(), s: random() });
          p.velocity.set(0,0,0);
          p.rotation = 0;
        },
        update,
      }],
    });
    system.emitter.name = name;
    scene.add(system.emitter);
    batch.addSystem(system);
    system.stop();
    systems.push(system);
    return {
      system,
      fire(warm = false) {
        amount.value = warm ? 1 : count;
        system.restart();
        wake();
      },
    };
  }

  const origins = [new THREE.Vector3(), new THREE.Vector3()];
  const paper = burst("podiumFoil", 185, foil, p => confetti(p, p.age, origins));
  // Reuse tire haze for soft edges and normal alpha blending. Overlapping
  // clouds cover more area per particle than the small additive sparks.
  const clouds = arena.id === "backrooms" || arena.id === "zanzibar";
  const perimeter = burst("arenaSurge", clouds ? 460 : 1750, clouds ? haze : glow,
    p => surge(p, p.age, arena.id, path));
  const zone = new THREE.Vector3();
  let radius = 0, sudden = false;
  const blue = burst("zoneSparks", 370, glow, p => {
    const { a, h, u, v, s } = p;
    const t = (p.age-v*.22)/(.6+u*.86);
    const r = radius-.16+(s-.5)*.66+.35*t;
    p.position.set(zone.x+r*Math.cos(a+t*.06), zone.y+.08+(1.3+3*h)*t*(2-t), zone.z+r*Math.sin(a+t*.06));
    const size = .11+.2*s;
    p.size.set(size,size*(1.8+v*2),size);
    p.color.set(.08+v*.35,1.7+u,4,fade(t));
  });

  const returns = Array.from({length:4}, (_, i) => {
    const state = {
      center: new THREE.Vector3(), tint: new THREE.Color(), scale: new THREE.Vector3(),
      rotation: new THREE.Quaternion(), y: 0,
      wheels: Array.from({ length: 4 }, () => ({ pivot: null, position: new THREE.Vector3() })),
      mesh: null, waiting: null, active: null, time: 0, start: 0,
      effect: null,
    };
    state.effect = burst("cartReturn"+i, 320, glow, p => returnParticle(p, state));
    return state;
  });

  function stop(state) {
    state.active = state.waiting = null;
    state.effect.system.stop();
  }
  function restore() {
    for (const state of returns) {
      if (!state.mesh) continue;
      state.mesh.scale.copy(state.scale);
      state.mesh.position.y = state.y;
      state.mesh.quaternion.copy(state.rotation);
      for (const wheel of state.wheels) {
        if (wheel.pivot) wheel.pivot.position.copy(wheel.position);
        wheel.pivot = null;
      }
      state.mesh = null;
    }
  }

  // Follow the authoritative shatter -> intact edge, including remote carts
  // without a respawn deadline. Never hold an intact cart waiting for an effect.
  function pose(state, cart, slot, colorFor, now, transition) {
    if (!cart?.mesh || !cart.spawn || cart.isSuddenDeathSpectator) {
      if (state.active || state.waiting) stop(state);
      return;
    }
    const down = cart.isShattering || cart.respawnAtMs != null;
    if (down) {
      if (state.active && (!state.waiting || state.active !== cart)) stop(state);
      state.waiting = cart;
      if (cart.respawnAtMs == null || cart.respawnAtMs-now > 640) return;
      state.time = (now-cart.respawnAtMs)/1000;
      state.center.copy(cart.spawn);
      state.center.y -= arena.axleHeight;
    } else {
      if (state.waiting === cart) {
        // The chase camera can still be over the pit. Time the assembly
        // to the last part of its blend without changing the live body.
        const remaining = transition ? transition.duration - transition.elapsed : 0;
        state.start = now + 1000 * THREE.MathUtils.clamp(remaining - .06, 0, .54);
        state.waiting = null;
      } else if (state.active !== cart || state.waiting) {
        if (state.active || state.waiting) stop(state);
        return;
      }
      state.time = (now-state.start)/1000;
      if (state.time > .72) return stop(state);
      const mesh = cart.mesh;
      state.center.copy(mesh.position);
      state.center.y -= arena.axleHeight + arena.visualOffset;
      if (state.time < .42 && mesh.visible) {
        // Assemble the four casters at the base of the spiral, then let the
        // basket turn into its final heading. Restore before the next tick.
        state.mesh = mesh;
        state.y = mesh.position.y;
        state.scale.copy(mesh.scale);
        state.rotation.copy(mesh.quaternion);
        const t = Math.max(0, state.time)/.42;
        const lock = THREE.MathUtils.smoothstep(t, 0, .53);
        const rebound = .15*Math.sin((t-.53)*12)*lock*(1-t);
        const size = .62 + .38*lock + rebound;
        mesh.scale.multiplyScalar(size);
        mesh.position.y -= (1-size)*(arena.axleHeight+arena.visualOffset);
        mesh.rotateY(-.46*(1-lock) + rebound*.44);
        const visual = mesh.userData.cartVisual;
        for (let i=0; i<4; i++) {
          const pivot = visual?.casters?.[i]?.swivelPivot ?? visual?.casterYawGroups?.[i];
          if (!pivot) continue;
          const wheel = state.wheels[i];
          wheel.pivot = pivot;
          wheel.position.copy(pivot.position);
          const spread = .78*(1-THREE.MathUtils.smoothstep(t, 0, .38));
          pivot.position.x *= 1+spread;
          pivot.position.z *= 1+spread;
        }
      }
    }
    if (state.active !== cart) {
      state.active = cart;
      state.tint.setHex(slot ? colorFor(slot) : 0xffffff);
      state.effect.fire();
    }
  }

  return {
    warm() {
      paper.fire(true);
      blue.fire(true);
    },
    reset(keepWaiting = false) {
      restore();
      for (const system of systems) if (!system.paused) system.stop();
      for (const state of returns) {
        state.active = null;
        // An unrelated burst can expire between shatter and the first intact snapshot.
        if (!keepWaiting) state.waiting = null;
      }
    },
    dispose() {
      restore();
      for (const system of systems) system.dispose();
      for (const material of [glow, foil]) {
        material.map.dispose();
        material.dispose();
      }
    },
    zone(view, r) {
      zone.set(view.zoneX, view.zoneY, view.zoneZ);
      radius = r;
      blue.fire();
    },
    celebrate(tips) {
      origins[0].copy(tips[0]);
      origins[1].copy(tips[1]);
      paper.fire();
    },
    frame(round, carts, slots, colorFor, now, enabled, localSlot, transition) {
      const running = round.phase === "running";
      const tied = running && round.isSuddenDeath;
      if (enabled && tied && !sudden && path.length) perimeter.fire();
      sudden = tied;
      if (!enabled) {
        this.reset();
        return;
      }
      if (!running) {
        if (!perimeter.system.paused) perimeter.system.stop();
        if (!blue.system.paused) blue.system.stop();
      }
      for (let i=0; i<returns.length; i++) {
        const cart = running && !tied ? carts?.[i] : null;
        pose(returns[i], cart, slots?.[i], colorFor, now, i === localSlot ? transition : null);
      }
      return restore;
    },
  };
}
