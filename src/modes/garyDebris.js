import * as THREE from "three";
import { makeRng } from "../levels/storeStaging.js";
import { looseBanana } from "../levels/displayBananas.js";

// Broken crates, loose fruit and the mess they leave. Cosmetic only. Nothing
// here touches Rapier, so a pile of oranges never decides the fight.
const GRAVITY = 24;
const LIFE = 9; // seconds on the floor before a piece is swept up
const WOOD = 132, FRUIT = 60, PULP = 90, SPLATS = 40, PUFFS = 14;
const SHAFT = 20, SHAFT_HALF = 4.25, FLOOR_HALF = 38;
const TAU = Math.PI*2;

// Every board in a crate: center, turn, tilt, length, width, thickness, color.
// The whole crate and the broken one are built from the same list.
const wood = [0xb9773e,0xa9682f,0xc48449];
export const crateBoards = [];
for (let row=0; row<3; row++) {
  const y = .17 + row*.27;
  for (const side of [-1,1]) {
    crateBoards.push({ x:0, y, z:side*.5, turn:0, tilt:0, size:[1.5,.21,.06], hex:wood[(row+side+1)%3] });
    crateBoards.push({ x:side*.72, y, z:0, turn:Math.PI/2, tilt:0, size:[1,.21,.06], hex:wood[(row+side+2)%3] });
  }
}
for (const x of [-.7,.7]) for (const z of [-.48,.48]) {
  crateBoards.push({ x, y:.45, z, turn:0, tilt:Math.PI/2, size:[.9,.1,.1], hex:0x7d4a22 });
}

export const fruits = [
  { name:"BANANAS", price:"59¢", pulp:0xffe08a, radius:.1, heap:13 },
  { name:"ORANGES", price:"79¢", pulp:0xff9a2e, radius:.2, heap:22 },
  { name:"MELONS", price:"2.49", pulp:0xff5a5f, radius:.29, heap:9 },
];

function tint(shape, paint) {
  const at = shape.attributes.position, colors = new Float32Array(at.count*3), color = new THREE.Color();
  for (let i=0; i<at.count; i++) {
    paint(color, at.getX(i), at.getY(i), at.getZ(i));
    color.toArray(colors, i*3);
  }
  shape.setAttribute("color", new THREE.BufferAttribute(colors,3));
  shape.deleteAttribute("uv");
  return shape;
}

/** One piece of fruit, centered, with its colors on the vertices. */
export function fruitShape(kind) {
  if (kind === 0) {
    const model = looseBanana(), shape = model.geometry.clone();
    model.geometry.dispose();
    model.material.map?.dispose();
    model.material.dispose();
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox;
    const low = min.y, tall = max.y-min.y;
    tint(shape, (c,x,y) => {
      const u = (y-low)/tall;
      c.set(0xffc51c);
      if (u > .78) c.lerp(new THREE.Color(0x9cab2e), Math.min(1,(u-.78)*6));
      if (u > .95 || u < .035) c.set(0x4d2c16);
    });
    shape.center();
    return shape.scale(.78,.78,.78);
  }
  if (kind === 1) return tint(new THREE.SphereGeometry(.2,14,10), (c,x,y) => {
    c.set(y > .19 ? 0x4f7a2a : 0xff8a1f);
  });
  return tint(new THREE.SphereGeometry(.29,20,12).scale(1,1.14,1), (c,x,y,z) => {
    const stripe = Math.sin(Math.atan2(z,x)*8 + Math.sin(y*16)*.5);
    c.set(stripe > .15 ? 0x9ccc52 : 0x2f7a35);
    if (Math.abs(y) > .32) c.set(0xc9c27a);
  });
}

/** A soft round puff, drawn once. */
export function softPuff() {
  const size = 32, texels = new Uint8Array(size*size*4);
  for (let i=0; i<size*size; i++) {
    const d = Math.hypot(i%size-15.5, Math.floor(i/size)-15.5)/15.5;
    texels.set([255,255,255,255*Math.max(0,1-d)**1.6], i*4);
  }
  const puff = new THREE.DataTexture(texels, size, size);
  puff.magFilter = THREE.LinearFilter;
  puff.needsUpdate = true;
  return puff;
}

// A board with one snapped end, so the halves read as torn, not sawn.
function boardShape() {
  const shape = new THREE.BoxGeometry(1,1,1,1,5,1), at = shape.attributes.position;
  const bite = [0,.16,.05,.22,.08,.19];
  for (let i=0; i<at.count; i++) {
    if (at.getX(i) > 0) at.setX(i, .5 - bite[Math.round((at.getY(i)+.5)*5)] * (at.getZ(i) > 0 ? 1 : .6));
  }
  shape.computeVertexNormals();
  return shape;
}

function splatShape() {
  const points = [0,0,0], index = [], count = 40;
  for (let i=0; i<count; i++) {
    const a = i/count*TAU, r = .74 + .15*Math.sin(a*3+.6) + .1*Math.sin(a*7+1.9) + .07*Math.sin(a*11);
    points.push(Math.cos(a)*r, 0, Math.sin(a)*r);
    index.push(0, 1+(i+1)%count, 1+i);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

const overShaft = (x,z) => Math.max(Math.abs(Math.abs(x)-SHAFT), Math.abs(Math.abs(z)-SHAFT)) < SHAFT_HALF;
const isFloorless = (x, z, bounds) =>
  (bounds.shafts && overShaft(x, z)) || Math.max(Math.abs(x), Math.abs(z)) > bounds.floorHalf;

const flat = new THREE.Quaternion(), turn = new THREE.Quaternion(), up = new THREE.Vector3();
const axis = new THREE.Vector3(), matrix = new THREE.Matrix4(), size = new THREE.Vector3(), hue = new THREE.Color();
const gone = new THREE.Matrix4().makeScale(0,0,0);

/** Everything loose on the floor of the department, in a handful of draws. */
export function createWreckage(parent, { produce = true, floorHalf = FLOOR_HALF, shafts = true, centerPillar = true } = {}) {
  const bounds = { floorHalf, shafts, centerPillar };
  const rand = makeRng(0x51f1), spread = n => (rand()-.5)*2*n;
  const root = new THREE.Group();
  root.name = produce ? "Produce wreckage" : "Wreckage";
  parent.add(root);
  const resources = [];
  const own = item => (resources.push(item), item);

  // Ring buffers. The oldest piece makes way. All of it is drawn from the first
  // frame at zero size, so the first smash never waits on a shader.
  function pool(shape, material, count, thin = null) {
    const mesh = new THREE.InstancedMesh(own(shape), own(material), count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const items = [];
    for (let i=0; i<count; i++) {
      mesh.setMatrixAt(i, gone);
      mesh.setColorAt(i, hue.set(0xffffff));
      items.push({ i, live:false, at:new THREE.Vector3(), v:new THREE.Vector3(), q:new THREE.Quaternion(), spin:new THREE.Vector3(),
        size:new THREE.Vector3(1,1,1), left:0, rest:false, kicked:0 });
    }
    root.add(mesh);
    let next = 0;
    return { mesh, items, thin, take() {
      const item = items[next];
      next = (next+1) % count;
      item.live = true;
      item.rest = false;
      item.kicked = .4+rand()*.3; // the blast carries it clear of the cart that made it
      item.left = LIFE + rand()*2;
      return item;
    } };
  }
  const skin = () => new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.5 });
  const planks = produce ? pool(boardShape(), new THREE.MeshStandardMaterial({ roughness:.78 }), WOOD, new THREE.Vector3(0,0,1)) : null;
  // Bananas land on their side. Round fruit rolls.
  const loose = produce ? fruits.map((_, kind) => pool(fruitShape(kind), skin(), FRUIT, kind ? null : new THREE.Vector3(0,0,1))) : [];
  const pulp = produce ? pool(new THREE.IcosahedronGeometry(.07,0), new THREE.MeshStandardMaterial({ roughness:.35 }), PULP) : null;
  const splats = produce ? pool(splatShape(), new THREE.MeshStandardMaterial({ transparent:true, opacity:.82, roughness:.28, depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3 }), SPLATS) : null;
  const all = produce ? [planks, ...loose, pulp] : [];

  const cloud = own(softPuff());
  const puffs = Array.from({ length:PUFFS }, () => {
    const sprite = new THREE.Sprite(own(new THREE.SpriteMaterial({ map:cloud, color:0xd9b98a, transparent:true, opacity:0, depthWrite:false })));
    root.add(sprite);
    return { sprite, left:0, life:1, grow:1, vx:0, vz:0 };
  });
  let nextPuff = 0;
  const sheet = new THREE.Mesh(own(new THREE.BoxGeometry(.62,.05,.84)), own(new THREE.MeshStandardMaterial({ color:0xf7f0d4, roughness:.8 })));
  sheet.visible = false;
  root.add(sheet);
  const page = { live:false, at:sheet.position, v:new THREE.Vector3(), q:sheet.quaternion, spin:new THREE.Vector3(), left:0, rest:false };

  function dust(x, y, z, vx, vz, count) {
    for (let i=0; i<count; i++) {
      const p = puffs[nextPuff];
      nextPuff = (nextPuff+1) % PUFFS;
      p.sprite.position.set(x+spread(.6), y+rand()*.5, z+spread(.6));
      p.life = p.left = .45+rand()*.35;
      p.grow = 1.5+rand()*1.3;
      p.vx = vx*.3+spread(2);
      p.vz = vz*.3+spread(2);
    }
  }

  function splat(x, z, kind, wide) {
    if (!splats || isFloorless(x, z, bounds)) return;
    const s = splats.take();
    s.at.set(x, .024+s.i*.0003, z);
    s.q.setFromAxisAngle(up.set(0,1,0), rand()*TAU);
    s.age = 0;
    s.wide = wide*(.8+rand()*.4);
    s.left = LIFE*1.6;
    splats.mesh.setColorAt(s.i, hue.set(fruits[kind].pulp).multiplyScalar(.8+rand()*.2));
    splats.mesh.instanceColor.needsUpdate = true;
  }

  function squirt(x, y, z, kind, vx, vz, count) {
    if (!pulp) return;
    for (let i=0; i<count; i++) {
      const p = pulp.take();
      p.at.set(x+spread(.2), y, z+spread(.2));
      p.v.set(vx*.35+spread(5), 2.5+rand()*5, vz*.35+spread(5));
      p.spin.set(spread(12),spread(12),spread(12));
      p.size.setScalar(.6+rand()*1.2);
      p.left = .7+rand()*.5;
      pulp.mesh.setColorAt(p.i, hue.set(fruits[kind].pulp));
    }
    pulp.mesh.instanceColor.needsUpdate = true;
  }

  function toss(kind, x, y, z, vx, vy, vz, scale = 1) {
    if (!loose[kind]) return;
    const f = loose[kind].take();
    f.at.set(x,y,z);
    f.v.set(vx,vy,vz);
    f.q.setFromEuler(new THREE.Euler(rand()*TAU,rand()*TAU,rand()*TAU));
    f.spin.set(spread(11),spread(11),spread(11));
    f.size.setScalar(scale*(.9+rand()*.2));
    // Whole bananas clear early so they never pass for a peel.
    if (!kind) f.left = 3.5+rand();
  }

  return {
    /** Break one crate where it stands. The boards leave from their own places. */
    crate({ x, y = 0, z, yaw = 0, scale = 1, kind = 0, vx = 0, vz = 0, gentle = false }) {
      if (!produce) return;
      const cos = Math.cos(yaw), sin = Math.sin(yaw), push = gentle ? .3 : 1, speed = Math.hypot(vx,vz);
      const hit = Math.min(1, speed/20), nx = speed ? vx/speed : 0, nz = speed ? vz/speed : 0;
      const whole = new THREE.Quaternion().setFromAxisAngle(up.set(0,1,0), yaw);
      for (const b of crateBoards) {
        // The harder the hit, the more of the boards snap.
        const snaps = b.size[0] > .95 && rand() < .3+.6*hit, cut = .32+rand()*.36;
        for (const half of snaps ? [0,1] : [0]) {
          const long = b.size[0]*(!snaps ? 1 : half ? 1-cut : cut);
          const along = !snaps ? 0 : half ? (b.size[0]-long)/2 : (long-b.size[0])/2;
          const p = planks.take();
          const lx = b.x + (b.tilt ? 0 : Math.cos(b.turn)*along), lz = b.z - (b.tilt ? 0 : Math.sin(b.turn)*along);
          const wx = (lx*cos + lz*sin)*scale, wz = (lz*cos - lx*sin)*scale;
          p.at.set(x+wx, y+b.y*scale, z+wz);
          p.q.copy(whole).multiply(turn.setFromEuler(new THREE.Euler(0, b.turn+(half ? Math.PI : 0), b.tilt)));
          p.size.set(long*scale, b.size[1]*scale, b.size[2]*scale);
          // Away from the bumper, plus out from the middle, plus luck.
          const carry = speed*(.35+rand()*.75);
          p.v.set((nx*carry + wx*4 + spread(2.6))*push, (2.5+rand()*5.5+hit*3+b.y*2)*(gentle ? .45 : 1), (nz*carry + wz*4 + spread(2.6))*push);
          p.spin.set(spread(13),spread(9),spread(13)).multiplyScalar(gentle ? .15 : .5+hit);
          planks.mesh.setColorAt(p.i, hue.set(b.hex).multiplyScalar(.9+rand()*.25));
        }
      }
      planks.mesh.instanceColor.needsUpdate = true;
      const { heap, radius } = fruits[kind];
      for (let i=0; i<heap; i++) {
        const lx = spread(.5), lz = spread(.32), carry = speed*(.25+rand()*.9);
        toss(kind, x+(lx*cos+lz*sin)*scale, y+(.72+rand()*.3)*scale+radius, z+(lz*cos-lx*sin)*scale,
          (nx*carry+lx*5+spread(2.4))*push, (3+rand()*5+hit*2)*(gentle ? .4 : 1), (nz*carry+lz*5+spread(2.4))*push, scale);
      }
      if (gentle) return;
      dust(x, y+.5, z, vx, vz, 7);
      squirt(x, y+.8, z, kind, vx, vz, 16);
      splat(x+nx*1.2, z+nz*1.2, kind, .9);
      if (hit > .5) splat(x+nx*3+spread(1), z+nz*3+spread(1), kind, .6);
    },
    /** Loose fruit from a basket. */
    fruit({ x, y, z, kind = 0, count = 8, vx = 0, vz = 0, gentle = false }) {
      if (!produce) return;
      const push = gentle ? .35 : 1;
      for (let i=0; i<count; i++) {
        const a = rand()*TAU, out = 1.5+rand()*3;
        toss(kind, x+Math.cos(a)*.4, y+rand()*.4, z+Math.sin(a)*.4,
          (vx+Math.cos(a)*out)*push, (3+rand()*4)*push, (vz+Math.sin(a)*out)*push);
      }
    },
    /** A banana meeting a bumper. */
    mash({ x, y, z, vx = 0, vz = 0, gentle = false }) {
      if (!produce) return;
      if (!gentle) squirt(x, y, z, 0, vx, vz, 22);
      splat(x, z, 0, 1);
    },
    dust(x, z, count = 3) { dust(x, .25, z, 0, 0, count); },
    clipboard({ x, y, z, vx = 0, vz = 0, gentle = false }) {
      page.live = sheet.visible = true;
      page.rest = false;
      page.left = 2.4;
      page.at.set(x,y,z);
      page.v.set(vx*(gentle ? 1 : 4), gentle ? 2 : 7, vz*(gentle ? 1 : 4));
      page.spin.set(gentle ? 0 : 7,2,gentle ? 0 : 4);
    },
    /** Carts plow through whatever is on the floor. Movers are { x, y, z, vx, vz }. */
    update(dt, movers = []) {
      if (dt <= 0) return;
      for (const set of all) {
        let moved = false;
        for (const p of set.items) {
          if (!p.live) continue;
          moved = true;
          const kind = loose.indexOf(set), radius = kind >= 0 ? fruits[kind].radius : set === planks ? .05 : .04;
          if (set !== pulp && p.at.y < .8) for (const m of movers) {
            const speed = Math.hypot(m.vx,m.vz), dx = p.at.x-m.x, dz = p.at.z-m.z;
            if (speed < 3 || m.y > 1.4 || p.kicked > 0 || Math.hypot(dx,dz) > 1.35) continue;
            const nx = m.vx/speed, nz = m.vz/speed, side = dz*nx-dx*nz;
            if (kind > 0 && speed > 9 && p.left < LIFE-.7 && rand() < .4) {
              // Under the wheels it goes.
              squirt(p.at.x, .15, p.at.z, kind, m.vx, m.vz, 6);
              splat(p.at.x, p.at.z, kind, kind === 2 ? .95 : .6);
              p.left = 0;
              break;
            }
            const across = (side < 0 ? -1 : 1)*(2+speed*.16)*(.5+rand()*.9), along = (1+speed*.35)*(.5+rand()*.8);
            p.v.set(nx*along-nz*across, 1.4+speed*.1+rand()*1.5, nz*along+nx*across);
            p.spin.set(spread(10),spread(6),spread(10));
            p.kicked = .35;
            p.rest = false;
          }
          p.kicked -= dt;
          p.left -= dt;
          if (p.left <= 0 || p.at.y < -14) {
            p.live = false;
            set.mesh.setMatrixAt(p.i, gone);
            continue;
          }
          if (!p.rest) fall(p, dt, radius, set.thin, kind > 0, bounds);
          matrix.compose(p.at, p.q, size.copy(p.size).multiplyScalar(Math.min(1, p.left*3.5)));
          set.mesh.setMatrixAt(p.i, matrix);
        }
        if (moved) set.mesh.instanceMatrix.needsUpdate = true;
      }
      if (splats) {
        let wet = false;
        for (const s of splats.items) {
          if (!s.live) continue;
          wet = true;
          s.age += dt;
          s.left -= dt;
          s.live = s.left > 0;
          const grown = s.wide*Math.min(1, .35+s.age*7)*Math.min(1, Math.max(0,s.left)*1.5);
          matrix.compose(s.at, s.q, size.set(grown,1,grown));
          splats.mesh.setMatrixAt(s.i, matrix);
        }
        if (wet) splats.mesh.instanceMatrix.needsUpdate = true;
      }
      for (const p of puffs) {
        if (p.left <= 0) continue;
        p.left = Math.max(0, p.left-dt);
        const k = 1-p.left/p.life;
        p.sprite.material.opacity = .5*(1-k)**1.4;
        p.sprite.position.x += p.vx*dt*(1-k);
        p.sprite.position.z += p.vz*dt*(1-k);
        p.sprite.position.y += dt*.8;
        p.sprite.scale.setScalar(.7+p.grow*Math.sqrt(k));
      }
      if (page.live) {
        page.left -= dt;
        if (!page.rest) fall(page, dt, .03, up.set(0,1,0).clone(), false, bounds);
        if (page.left <= 0) page.live = sheet.visible = false;
      }
    },
    clear() {
      for (const set of splats ? [...all, splats] : all) {
        for (const p of set.items) {
          p.live = false;
          set.mesh.setMatrixAt(p.i, gone);
        }
        set.mesh.instanceMatrix.needsUpdate = true;
      }
      for (const p of puffs) p.left = p.sprite.material.opacity = 0;
      page.live = sheet.visible = false;
    },
    dispose() {
      root.removeFromParent();
      for (const set of splats ? [...all, splats] : all) set.mesh.dispose();
      for (const item of resources) item.dispose();
    },
  };
}

// Bounce, tumble, then lie down. Round things roll to a stop instead.
function fall(p, dt, radius, thin, round, bounds) {
  p.v.y -= GRAVITY*dt;
  p.at.addScaledVector(p.v, dt);
  if (bounds.centerPillar) {
    // The filing cabinets in the middle are solid enough to stop an orange.
    const middle = Math.hypot(p.at.x,p.at.z);
    if (middle < 3.4 && p.at.y < 2.5 && middle > .01) {
      const nx = p.at.x/middle, nz = p.at.z/middle, into = p.v.x*nx + p.v.z*nz;
      p.at.x = nx*3.4;
      p.at.z = nz*3.4;
      if (into < 0) {
        p.v.x -= nx*into*1.4;
        p.v.z -= nz*into*1.4;
      }
    }
  }
  const rate = p.spin.length();
  if (rate > .01) p.q.premultiply(turn.setFromAxisAngle(axis.copy(p.spin).divideScalar(rate), rate*dt)).normalize();
  if (p.at.y > radius || p.at.y < -.6 || isFloorless(p.at.x, p.at.z, bounds)) return;
  p.at.y = radius;
  const landed = p.v.y;
  p.v.y = landed < -2.2 ? -landed*(round ? .42 : .28) : 0;
  const drag = Math.exp(-(round ? .9 : 6.5)*dt)*(landed < -2.2 ? .82 : 1);
  p.v.x *= drag;
  p.v.z *= drag;
  const speed = Math.hypot(p.v.x,p.v.z);
  if (round) p.spin.set(p.v.z/radius, 0, -p.v.x/radius);
  else if (landed < -2.2) p.spin.multiplyScalar(.55);
  else {
    p.spin.multiplyScalar(Math.exp(-14*dt));
    if (thin) {
      // Lie flat on whichever face is nearer.
      up.copy(thin).applyQuaternion(p.q);
      flat.setFromUnitVectors(up, axis.set(0, up.y < 0 ? -1 : 1, 0)).multiply(p.q);
      p.q.slerp(flat, 1-Math.exp(-13*dt));
    }
  }
  if (speed < (round ? .12 : .06) && p.v.y === 0 && (!thin || Math.abs(up.copy(thin).applyQuaternion(p.q).y) > .995)) p.rest = true;
}
