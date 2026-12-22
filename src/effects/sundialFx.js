import * as THREE from "three";
import { CONFIG } from "../config.js";
import { settingsStore } from "../stores/settingsStore.js";

// Use textured quads with vertex alpha on both renderers. Reuse the two
// buffers each frame, including during bursts. No particle scene nodes.
function batch(root, name, capacity, additive) {
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  for (let i = 0; i < 4096; i++) {
    const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32;
    const r = Math.min(1, x*x + y*y);
    const edge = 1 - r*r*(3 - 2*r);
    const noise = .76 + .17*Math.sin(x*10+y*4)*Math.cos(y*9) + .07*Math.sin(y*24-x*6)*Math.cos(x*19);
    pixels[i*4+3] = 255 * edge * (additive ? .28 + .72*Math.exp(-5*r) : noise);
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geometry = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(capacity*12), 3);
  const color = new THREE.BufferAttribute(new Float32Array(capacity*16), 4);
  const uv = new THREE.BufferAttribute(new Float32Array(capacity*8), 2);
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
    begin(camera) {
      cursor = 0;
      right.set(1,0,0).applyQuaternion(camera.quaternion);
      up.set(0,1,0).applyQuaternion(camera.quaternion);
    },
    put(x,y,z,w,h,angle,alpha,r,g,b) {
      if (alpha <= .001 || cursor >= capacity * 4) return;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let i = 0; i < 4; i++) {
        const u = i&1 ? w*.5 : -w*.5, v = i&2 ? h*.5 : -h*.5;
        const a = c*u-s*v, d = s*u+c*v;
        pos.setXYZ(cursor, x+a*right.x+d*up.x, y+a*right.y+d*up.y, z+a*right.z+d*up.z);
        color.setXYZW(cursor++, r,g,b,alpha);
      }
    },
    end() {
      geometry.setDrawRange(0, cursor/4*6);
      if (cursor) pos.needsUpdate = color.needsUpdate = true;
    },
  };
}

export function sundialFx() {
  const root = new THREE.Group();
  root.name = "sundialCoast";
  const rim = CONFIG.record.radiusByLevel.zanzibar * Math.cos(Math.PI/8);
  const half = rim * Math.tan(Math.PI/8);
  let seed = 74321;
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296;
  const sides = Array.from({ length: 8 }, (_,i) => ({
    x: Math.sin(i*Math.PI/4), z: Math.cos(i*Math.PI/4),
    mist: Array.from({ length: 54 }, () => ({
      offset: rand()*2*half, height: .18+rand()**2*.97, k: rand(), size: rand()*3+2.2, depth: rand()*6.6,
    })),
  }));
  const spray = Array.from({ length: 732 }, (_,i) => {
    const x = (rand()-.5)*5.8;
    return { cloud: i<112, x, z: rim+.35+rand()*.8, k: rand(), delay: rand()*.35+.085*Math.abs(x),
      vx: (rand()-.5)*5-1.3, vz: -.8-rand()*3, vy: 5.8+rand()*5.4, life: .94+rand()*.98 };
  });
  const gold = Array.from({ length: 720 }, () => ({
    x: rand()*68, z: rand()*68, y: .15+rand()*7, phase: rand()*Math.PI*2,
    rate: 2+rand()*3, size: .095+rand()**3*.17,
  }));
  const sparks = Array.from({ length: 39 }, () => ({
    origin: new THREE.Vector3(), vx: 1+rand()*6, vz: -1-rand()*5, vy: rand()*3.3+.85,
    life: .19+rand()*.34, delay: rand()*.058,
  }));
  // Each wave lasts less than 2.2 seconds. Adjacent sides fire 1.25 seconds apart.
  const water = batch(root, "coastalWater", 8*54+2*spray.length, false);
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
      const t = now*.001;
      water.begin(camera);
      light.begin(camera);
      for (let i = 0; i < sides.length; i++) {
        const side = sides[i], nx = side.x, nz = side.z;
        for (const p of side.mist) {
          const x = (p.offset+t*(3.2+p.k*2))%(2*half)-half;
          const z = rim-1+p.depth-3.3+Math.sin(t*.53+p.offset);
          const alpha = .146*(1-Math.abs(x)/half)*(.65+.35*Math.cos(t*2+p.offset));
          water.put(nx*z+nz*x,p.height+.15*Math.sin(t*3+p.offset),nz*z-nx*x,
            p.size*1.6,.6+p.k*1.75,.03*Math.sin(p.offset+t),alpha,1,.84,.66);
        }
        // Visit all eight edges in a staggered order. Move the break along each edge.
        const clock = t+((i*3)%8)*1.25;
        const age = clock%10;
        if (age>2.2) continue;
        const center = 6*Math.sin(Math.floor(clock/10)*2.4+i);
        for (const p of spray) {
          const u = age-p.delay, y = -.5+p.vy*u-8.7*u*u;
          if (u<=0 || y<-.2 || u>=p.life) continue;
          const x = center+p.x+p.vx*u, z = p.z+p.vz*u;
          const alpha = Math.min(1,u*6,(p.life-u)*2.3);
          water.put(nx*z+nz*x,y,nz*z-nx*x,p.cloud ? .8+u*1.2 : .022+p.k*.061,
            p.cloud ? 1.85+u : .07+p.k*.16,p.cloud ? .25*p.vx : Math.atan2(-p.vx,p.vy-17.4*u),
            alpha*(p.cloud ? .075 : .78),1.14,1.02,.93);
        }
      }
      for (const p of gold) {
        const x = (p.x+t*1.5)%68-34, z = 34-(p.z+t*.3)%68;
        const y = p.y+.19*Math.sin(t*1.8+p.phase);
        const distance = Math.hypot(x-camera.position.x,y-camera.position.y,z-camera.position.z);
        const fade = Math.min(1,(distance-3)/5,(33-Math.hypot(x,z))/4);
        const alpha = .45*fade*(.27+.73*(.5+.5*Math.cos(p.phase+t*p.rate))**5);
        light.put(x,y,z,p.size,p.size,0,alpha,3.8,1.94,.52);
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
