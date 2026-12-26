import * as THREE from "three";
import { CONFIG } from "../config.js";
import { settingsStore } from "../stores/settingsStore.js";
import { getQualityTier } from "../utils/qualityMode.js";

// Visual sizes and arc acceleration (m/s²) for the timed breaks at the deck lip.
const EDGE_SPLASH = { scale: 1, opacity: .92, gravity: 18.5 };

function glowTexture() {
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  for (let i = 0; i < 4096; i++) {
    const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32;
    const r = Math.min(1, x*x + y*y);
    const edge = 1 - r*r*(3 - 2*r);
    pixels[i*4+3] = 255 * edge * (.28 + .72*Math.exp(-5*r));
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  return map;
}

// Left tile: a tapered drop with a dark refracted core and a bright meniscus.
// Right tile: a broken foam crest. Both share the same normal-blended draw.
function splashTexture() {
  const pixels = new Uint8Array(128 * 64 * 4);
  const { smoothstep } = THREE.MathUtils;
  for (let i = 0; i < 4096; i++) {
    const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32;
    const at = ((i >> 6) * 128 + i % 64) * 4;
    const r = Math.hypot(x / (.72 + .25*y), y / .94);
    const edge = smoothstep(r, .52, .92);
    const glint = 1 - smoothstep(Math.hypot(x+.26, y-.41), .08, .30);
    const light = Math.min(1, .42 + .43*edge + .65*glint + .14*y);
    pixels[at] = 255*light;
    pixels[at+1] = 255*(.21+.79*light);
    pixels[at+2] = 255*(.51+.49*light);
    pixels[at+3] = 255*(1-smoothstep(r,.88,1))*(.7+.3*light);

    const foam = at+64*4;
    const chop = Math.sin(10*x+3*y)*Math.cos(9*y) + .6*Math.cos(18*x-11*y);
    // Split each jet into narrow, ragged tips. Keep the base translucent.
    const strands = Math.cos(19*x + 3*y + chop*1.6);
    const cells = Math.sin(25*x+chop)*Math.cos(18*y-2*chop);
    const tip = .47 + .28*strands + .15*chop;
    const coverage = (1-smoothstep(Math.abs(x),.28+.17*y,.82))
      * smoothstep(y,-.98,-.16)*(1-smoothstep(y,tip-.14,tip))
      * smoothstep(cells+.35*strands,-.40,.26);
    const lit = .8+.2*cells;
    pixels[foam] = 255*lit;
    pixels[foam+1] = 255*(.25+.75*lit);
    pixels[foam+2] = 255;
    pixels[foam+3] = 255*coverage;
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
  // The configured radius already measures to the flat face of the octagon.
  const rim = CONFIG.record.radiusByLevel.zanzibar;
  const sun = CONFIG.postFx.sunAzimuthByLevel.zanzibar;
  let seed = 74321;
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296;
  const sides = Array.from({ length: 8 }, (_,i) => {
    const x = Math.sin(i*Math.PI/4), z = Math.cos(i*Math.PI/4);
    return { x, z, sunlight: .5+.5*(x*Math.cos(sun)+z*Math.sin(sun)) };
  });
  // A travelling front splits into narrow jets. Heavier foam stays low and
  // breaks up first, with faster drops separating above it. Draw foam first.
  const jets = Array.from({ length: 18 }, (_,i) => {
    const x = (i-8.5)*.34;
    return { x, z: rim+.5+rand()*.48, delay: .074*Math.abs(x)+rand()*.13,
      vx: x*.53+rand()-.92, vz: -.65-rand()*1.35, vy: 6+rand()*3.5 };
  });
  const spray = [];
  for (const foam of [true, false]) {
    for (const jet of jets) {
      for (let i = 0; i < (foam ? 6 : 20); i++) {
        const vy = jet.vy * (foam ? .56+rand()*.25 : .83+rand()*.42);
        spray.push({
          foam, x: jet.x+(rand()-.5)*.38, z: jet.z+rand()*.25,
          delay: jet.delay+rand()*.13, vy, life: 2*vy/EDGE_SPLASH.gravity,
          vx: jet.vx+(rand()-.5)*1.6, vz: jet.vz+(rand()-.5)*1.2,
          size: foam ? .16+rand()*.19 : .039+rand()**2*.069, glint: rand(),
        });
      }
    }
  }
  seed = 878706721; // Keep the established sparkle pattern independent of water counts.
  const gold = Array.from({ length: 720 }, () => ({
    x: rand()*68, z: rand()*68, y: .15+rand()*7, phase: rand()*Math.PI*2,
    rate: 2+rand()*3, size: .095+rand()**3*.17,
  }));
  const sparks = Array.from({ length: 39 }, () => ({
    origin: new THREE.Vector3(), vx: 1+rand()*6, vz: -1-rand()*5, vy: rand()*3.3+.85,
    life: .19+rand()*.34, delay: rand()*.058,
  }));
  // Reserve only the overlapping waves. A new face fires every 1.25 seconds.
  const waveEnd = spray.reduce((end,p) => Math.max(end,p.delay+p.life), 0);
  const interval = 1.25;
  const water = batch(root, "coastalWater", Math.ceil(waveEnd/interval)*spray.length, false);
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
      const { right, up } = water;
      if (densityStep > 0) {
        for (let i = 0; i < sides.length; i++) {
          const side = sides[i], nx = side.x, nz = side.z;
          // Visit all eight edges in a staggered order. Move the break along each edge.
          const clock = t+((i*3)%8)*interval;
          const age = clock%(8*interval);
          if (age>=waveEnd) continue;
          const center = 6*Math.sin(Math.floor(clock/(8*interval))*2.4+i);
          for (let j = 0; j < spray.length; j += densityStep) {
            const p = spray[j];
            const u = age-p.delay;
            if (u<=0 || u>=p.life) continue;
            const y = -.25+p.vy*u-.5*EDGE_SPLASH.gravity*u*u;
            if (y<-.15) continue;
            const x = center+p.x+p.vx*u, z = p.z+p.vz*u;
            const wx = nx*z+nz*x, wz = nz*z-nx*x;
            const distanceSq = (wx-camera.position.x)**2+(y-camera.position.y)**2+(wz-camera.position.z)**2;
            const age01 = u/p.life;
            const fade = THREE.MathUtils.smoothstep(distanceSq,.36,6.25)
              * Math.min(1,(y+.15)*4,u*11,(1-age01)*(p.foam ? 2 : 4));
            // Project velocity onto the camera plane, so each arc rounds off
            // at its apex, including when seen end-on or from a banked camera.
            const vx = nx*p.vz+nz*p.vx, vz = nz*p.vz-nx*p.vx, vy = p.vy-EDGE_SPLASH.gravity*u;
            const dx = vx*right.x+vy*right.y+vz*right.z, dy = vx*up.x+vy*up.y+vz*up.z;
            const size = EDGE_SPLASH.scale*p.size*(1-.53*age01*age01);
            const stretch = p.foam ? 1.45+Math.abs(vy)*.16 : 1+Math.sqrt(dx*dx+dy*dy)*.225;
            const lit = .45*side.sunlight+.33*p.glint+.22*Math.min(1,Math.max(0,y*.6));
            water.put(wx,y,wz,size,size*stretch,Math.atan2(-dx,dy),
              EDGE_SPLASH.opacity*fade*(p.foam ? .69 : 1), .46+lit*1.54,.74+lit*.71,1.03-lit*.09,p.foam);
          }
        }
        for (let j = 0; j < gold.length; j += densityStep) {
          const p = gold[j];
          const x = (p.x+t*1.5)%68-34, z = 34-(p.z+t*.3)%68;
          const y = p.y+.19*Math.sin(t*1.8+p.phase);
          const distance = Math.hypot(x-camera.position.x,y-camera.position.y,z-camera.position.z);
          const fade = Math.min(1,(distance-3)/5,(33-Math.hypot(x,z))/4);
          const alpha = .45*fade*(.27+.73*(.5+.5*Math.cos(p.phase+t*p.rate))**5);
          light.put(x,y,z,p.size,p.size,0,alpha,3.8,1.94,.52);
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
