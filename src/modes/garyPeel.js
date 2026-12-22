import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The peel from the Dennis scene, rebuilt as one mesh for the store floor.
// Colors live on the vertices, so every peel shares a single draw state.
const ripe = new THREE.Color(0xffc21a), pale = new THREE.Color(0xfff0b8);
const bruise = new THREE.Color(0xa5631c), tip = new THREE.Color(0x4d2c16), green = new THREE.Color(0xb9c637);
const LENGTH = 24, WIDTH = 6; // segments

function finish(points, colors, index) {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
  shape.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

// One strip: yellow skin on top, pale pith below, thicker down the middle.
function strip(turn, reach, curl, twist, inside) {
  const points = [], colors = [], index = [], color = new THREE.Color();
  for (let k=0; k<=LENGTH; k++) {
    const u = k/LENGTH;
    const half = .05 + .19*Math.sin(Math.min(1,u*.93+.07)*Math.PI)**.6;
    // Drops from the stem, lies along the tiles, then lifts at the tip.
    const drop = .5*(1-u)**3, lift = curl*u**5;
    for (let i=0; i<=WIDTH; i++) {
      const v = i/WIDTH*2-1, z = v*half;
      const crown = .085*(1-v*v)*(1-.5*u);
      const y = .045 + drop + lift + z*twist*u + (inside ? crown*.35 : crown + .02*(1-v*v));
      points.push(.05 + u*reach - lift*.45, y, z + twist*.35*u*u);
      if (inside) color.copy(pale).lerp(ripe, .12 + .4*Math.abs(v)**4);
      else {
        color.copy(ripe).lerp(green, Math.max(0,.55-u*3));
        // Freckles run in streaks. They read as ripe rather than dirty.
        const speck = Math.sin(k*2.7+turn*9)*Math.sin(i*3.1+turn*5);
        if (speck > .72) color.lerp(bruise, .5);
      }
      if (u > .9) color.lerp(tip, (u-.9)*9);
      colors.push(color.r, color.g, color.b);
      if (!k || !i) continue;
      const a = k*(WIDTH+1)+i, b = a-1, c = a-WIDTH-1, d = c-1;
      if (inside) index.push(d,b,c, c,b,a);
      else index.push(d,c,b, c,a,b);
    }
  }
  return finish(points,colors,index).rotateY(turn);
}

// The cap that holds the strips together, with a bent stalk and a cut end.
function stalk() {
  const rows = [[.5,.19,0],[.57,.15,0],[.65,.095,.01],[.76,.07,.035],[.87,.066,.075],[.95,.078,.11],[.96,0,.115]];
  const points = [], colors = [], index = [], color = new THREE.Color(), sides = 10;
  for (const [j,[y,r,bend]] of rows.entries()) {
    for (let i=0; i<=sides; i++) {
      const a = i/sides*Math.PI*2;
      points.push(bend+Math.cos(a)*r, y, Math.sin(a)*r);
      color.copy(ripe).lerp(green, Math.min(.8,j*.22));
      if (j > 4) color.copy(tip);
      colors.push(color.r, color.g, color.b);
      if (!j || !i) continue;
      const n = j*(sides+1)+i, p = n-sides-1;
      index.push(p-1,n-1,p, p,n-1,n);
    }
  }
  return finish(points,colors,index);
}

/** One peel, about 2.6 m across, resting on y = 0. */
export function createGaryPeel() {
  const parts = [stalk()];
  // Uneven on purpose. A tidy cross looks like a toy.
  for (const [turn,reach,curl,twist] of [[.2,1.32,.34,.16],[1.75,1.08,.16,-.2],[3.15,1.38,.24,.1],[4.95,1.16,.42,-.12]]) {
    parts.push(strip(turn,reach,curl,twist,false), strip(turn,reach,curl,twist,true));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.55 }));
}
