import * as THREE from "three";
import { CONFIG } from "../config.js";
import { settingsStore } from "../stores/settingsStore.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { createBreakers, SPRAY_CAPACITY } from "./sundialBreakers.js";

function glowTexture() {
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  for (let i = 0; i < 4096; i++) {
    const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32;
    const r = Math.min(1, x*x + y*y);
    const edge = 1 - r*r*(3 - 2*r);
    pixels[i*4+3] = 255 * edge * edge * (.22 + .78*Math.exp(-5.5*r));
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  return map;
}

// Left tile: a delicate backlit liquid spray droplet / filament with soft feathered edges.
// Right tile: a soft wispy sea-spray mist plume with organic internal breakup and zero hard border.
// Both share the same normal-blended draw.
function splashTexture() {
  const pixels = new Uint8Array(128 * 64 * 4);
  const { smoothstep } = THREE.MathUtils;
  for (let i = 0; i < 4096; i++) {
    const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32;
    const at = ((i >> 6) * 128 + i % 64) * 4;
    // Soft tapered liquid spray streak — bright backlit core melting gently into air.
    const taper = .48 + .26 * smoothstep(y, -1, .65);
    const r = Math.hypot(x / taper, y / .86);
    const core = 1 - smoothstep(r, .16, .92);
    const glint = 1 - smoothstep(Math.hypot(x + .12, y - .24), .06, .34);
    const shade = Math.min(1, .62 + .24 * core + .32 * glint + .10 * y);
    pixels[at] = 255 * shade;
    pixels[at+1] = 255 * (.88 + .12 * shade);
    pixels[at+2] = 255 * (.84 + .16 * shade);
    pixels[at+3] = 255 * core * core * (.72 + .28 * glint);

    // Wispy aerated sea-spray plume: soft multi-lobe mist cloud that fades cleanly to 0 before tile edges.
    const foam = at + 64 * 4;
    const rad = Math.hypot(x * 1.08, (y + .06) * 1.02);
    const envelope = (1 - smoothstep(rad, .22, .94)) ** 1.45;
    const w1 = .5 + .5 * Math.sin(4.6 * x + 2.4 * y + Math.cos(3.9 * y - 1.7 * x));
    const w2 = .5 + .5 * Math.cos(9.2 * x - 6.8 * y + 1.4 * w1);
    const w3 = .5 + .5 * Math.sin(15.5 * x + 12.1 * y - 2.1 * w2);
    const wisp = smoothstep(.18, .88, .48 * w1 + .34 * w2 + .18 * w3);
    const baseFade = smoothstep(y, -.96, -.28) * (1 - smoothstep(y, .42, .94));
    const coverage = envelope * baseFade * (.28 + .72 * wisp);
    const topLight = .76 + .24 * smoothstep(y, -.6, .65) * (.65 + .35 * w2);
    pixels[foam] = 255 * topLight;
    pixels[foam+1] = 255 * (.92 + .08 * topLight);
    pixels[foam+2] = 255 * (.90 + .10 * topLight);
    pixels[foam+3] = 255 * Math.min(1, coverage);
  }
  const map = new THREE.DataTexture(pixels, 128, 64);
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.magFilter = THREE.LinearFilter;
  return map;
}

// Use textured quads with vertex alpha on both renderers. Reuse the two
// buffers each frame, including during bursts. No particle scene nodes.
function batch(root, name, capacity, additive) {
  const map = additive ? glowTexture() : splashTexture();
  map.needsUpdate = true;
  const geometry = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(capacity*12), 3);
  const color = new THREE.BufferAttribute(new Float32Array(capacity*16), 4);
  const uv = new THREE.BufferAttribute(new Float32Array(capacity*8), 2);
  if (!additive) uv.setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let i = 0; i < capacity; i++) {
    const v = i*4;
    index.push(v,v+1,v+2,v+2,v+1,v+3);
    for (let j = 0; j < 4; j++) uv.setXY(v+j, j&1, j>>1);
  }
  geometry.setIndex(index);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("position", pos.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", color.setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    map, transparent: true, vertexColors: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  }));
  mesh.name = name;
  mesh.frustumCulled = false; // The moving vertices start at the origin.
  mesh.renderOrder = additive ? 31 : 30;
  root.add(mesh);
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  let cursor = 0;
  return {
    right, up,
    begin(camera) {
      cursor = 0;
      right.set(1,0,0).applyQuaternion(camera.quaternion);
      up.set(0,1,0).applyQuaternion(camera.quaternion);
    },
    put(x,y,z,w,h,angle,alpha,r,g,b,foam=false) {
      if (alpha <= .001 || cursor >= capacity * 4) return;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let i = 0; i < 4; i++) {
        const u = i&1 ? w*.5 : -w*.5, v = i&2 ? h*.5 : -h*.5;
        const a = c*u-s*v, d = s*u+c*v;
        pos.setXYZ(cursor, x+a*right.x+d*up.x, y+a*right.y+d*up.y, z+a*right.z+d*up.z);
        if (!additive) uv.setX(cursor, (foam ? .5 : 0) + (i&1)*.5);
        color.setXYZW(cursor++, r,g,b,alpha);
      }
    },
    end() {
      geometry.setDrawRange(0, cursor/4*6);
      if (cursor && !additive) uv.needsUpdate = true;
      if (cursor) pos.needsUpdate = color.needsUpdate = true;
    },
  };
}

export function sundialFx() {
  const root = new THREE.Group();
  root.name = "sundialCoast";
  const sun = CONFIG.postFx.sunAzimuthByLevel.zanzibar;
  let seed = 74321;
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296;
  const water = batch(root, "coastalWater", SPRAY_CAPACITY, false);
  const drawBreakers = createBreakers(root, water, rand);
  seed = 878706721; // Keep the established sparkle pattern independent of water counts.
  const gold = Array.from({ length: 720 }, () => ({
    x: rand()*68, z: rand()*68, y: .18+rand()*6.8, phase: rand()*Math.PI*2,
    rate: 1.8+rand()*2.8, size: .058+rand()**3*.11,
  }));
  const sparks = Array.from({ length: 39 }, () => ({
    origin: new THREE.Vector3(), vx: 1+rand()*6, vz: -1-rand()*5, vy: rand()*3.3+.85,
    life: .19+rand()*.34, delay: rand()*.058,
  }));
  const light = batch(root, "coastalLight", gold.length+sparks.length, true);
  const contact = [new THREE.Vector3(), new THREE.Vector3()];
  const lateral = new THREE.Vector3(), back = new THREE.Vector3();
  let airborne = null, landed = -Infinity;
  return {
    root,
    hop(cart, count, hubs, now) {
      if (cart.hopAirborne) airborne = cart;
      if (!count || cart.hopAwaitingLand || cart.hopAirborne || airborne !== cart) return;
      airborne = null;
      if (settingsStore.getState().impactFlashesEnabled === false) return;
      const { position, quaternion } = cart.mesh;
      let hits = 0;
      for (let i = 0; i < count && hits < contact.length; i++) {
        const p = contact[hits].copy(hubs[i]).applyQuaternion(quaternion).add(position);
        // Project onto the nearest octagon face, as in the deck's octPath.
        const x = Math.abs(p.x), z = Math.abs(p.z);
        const radius = Math.max(x,z,(x+z)*Math.SQRT1_2) / Math.cos(Math.PI/8);
        if ([8.5,14.5,20.5,26.5].some(r => Math.abs(radius-r)<.85)) hits++;
      }
      if (!hits) return;
      landed = now;
      lateral.set(1,0,0).applyQuaternion(quaternion);
      back.set(0,0,1).applyQuaternion(quaternion);
      sparks.forEach((spark,i) => spark.origin.copy(contact[i%hits]));
    },
    reset() {
      airborne = null;
      landed = -Infinity;
    },
    draw(now, camera, enabled) {
      root.visible = enabled && !!camera;
      if (!root.visible) return;
      const tier = getQualityTier();
      const densityStep = tier === "low" ? 0 : tier === "medium" ? 2 : 1;
      const t = now*.001;
      water.begin(camera);
      light.begin(camera);
      drawBreakers(camera, densityStep);
      if (densityStep > 0) {
        const sunCos = Math.cos(sun), sunSin = Math.sin(sun);
        for (let j = 0; j < gold.length; j += densityStep) {
          const p = gold[j];
          const x = (p.x+t*1.5)%68-34, z = 34-(p.z+t*.3)%68;
          const y = p.y+.19*Math.sin(t*1.8+p.phase);
          const dx = x-camera.position.x, dy = y-camera.position.y, dz = z-camera.position.z;
          const distance = Math.hypot(dx,dy,dz);
          const sunAlign = Math.max(0, (dx*sunCos + dz*sunSin) / Math.max(distance, .001));
          const fade = Math.min(1,(distance-3.5)/5.5,(33-Math.hypot(x,z))/4);
          const alpha = .32*fade*(.24+.76*sunAlign*sunAlign)*(.25+.75*(.5+.5*Math.cos(p.phase+t*p.rate))**5);
          light.put(x,y,z,p.size,p.size,0,alpha,2.25,1.18,.34);
        }
      }
      if (now-landed < 600) for (let i = 0; i < sparks.length; i++) {
        const p = sparks[i], u = (now-landed)*.001-p.delay;
        if (u<0 || u>=p.life) continue;
        const vx = (i%2 ? 1 : -1)*p.vx, a = 1-u/p.life;
        light.put(p.origin.x+(lateral.x*vx+back.x*p.vz)*u,
          p.origin.y+.065+Math.max(.01,p.vy*u-9*u*u),p.origin.z+(lateral.z*vx+back.z*p.vz)*u,
          .14+.24*a,.044,Math.atan2(p.vy-18*u,vx),a,5,2.1,.32);
      }
      water.end();
      light.end();
    },
  };
}
