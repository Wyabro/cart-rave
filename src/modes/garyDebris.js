import * as THREE from "three";

// Loose planks, fruit and one clipboard. Cosmetic only. They never touch Rapier.
export function makeDebris(parent, color = 0xffd21f, round = false) {
  const wood = new THREE.MeshStandardMaterial({ color:0xda8649, roughness:.75 });
  const peel = new THREE.MeshStandardMaterial({ color, roughness:.55 });
  const board = new THREE.MeshStandardMaterial({ color:0xf7f0d4, roughness:.8 });
  const plank = new THREE.BoxGeometry(.95,.09,.24);
  const fruit = round ? new THREE.IcosahedronGeometry(.21,1) : new THREE.CapsuleGeometry(.11,.46,3,8);
  const sheet = new THREE.BoxGeometry(.62,.05,.84);
  const pieces = [];
  for (let i=0; i<18; i++) {
    const m = i === 17 ? new THREE.Mesh(sheet,board) : i < 9 ? new THREE.Mesh(plank,wood) : new THREE.Mesh(fruit,peel);
    m.visible = false;
    parent.add(m);
    pieces.push({ m, vx:0, vy:0, vz:0, spin:0, left:0 });
  }
  function toss(from, to, x, y, z, dx, dz, gentle) {
    for (let i=from; i<to; i++) {
      const p = pieces[i], a = i*2.4;
      p.m.visible = true;
      p.m.position.set(x+Math.cos(a)*.5, y+.2*(i%3), z+Math.sin(a)*.5);
      p.m.rotation.set(a, a*.7, 0);
      const push = gentle ? .35 : 1;
      p.vx = (dx*4 + Math.cos(a)*3.2)*push;
      p.vz = (dz*4 + Math.sin(a)*3.2)*push;
      p.vy = gentle ? 1.5 : 5 + i%4;
      p.spin = gentle ? 0 : 5 + i%3*2;
      p.left = 1.35;
    }
  }
  return {
    planks:(...at) => toss(0,12,...at),
    fruit:(...at) => toss(9,17,...at),
    clipboard:(...at) => toss(17,18,...at),
    clear() {
      for (const p of pieces) {
        p.left = 0;
        p.m.visible = false;
      }
    },
    dispose() {
      for (const item of [wood,peel,board,plank,fruit,sheet]) item.dispose();
    },
    update(dt) {
      for (const p of pieces) {
        if (p.left <= 0) continue;
        p.left -= dt;
        p.m.visible = p.left > 0;
        p.vy -= 20*dt;
        p.m.position.x += p.vx*dt;
        p.m.position.z += p.vz*dt;
        p.m.position.y += p.vy*dt;
        if (p.m.position.y < .12) {
          p.m.position.y = .12;
          p.vy *= -.35;
          p.vx *= .6;
          p.vz *= .6;
          p.spin *= .5;
        }
        p.m.rotation.x += p.spin*dt;
        p.m.rotation.z += p.spin*.6*dt;
        p.m.scale.setScalar(Math.min(1, Math.max(.01, p.left*4)));
      }
    },
  };
}
