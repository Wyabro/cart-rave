import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CART_COLORS } from "../../shared/palette.js";

// The unoccupied cartrave4 source faces +X. At this scale the rear wheels
// meet the push rollers, and adjacent casters clear each other along the row.
const windowRow = ["blue","pink","yellow","green","neonOrange","blue","yellow","pink","green"];
const windowStart = .662, windowPitch = .522;

export function returnShadows(train,art) {
  const spot=(a,z,w,d)=>{art(train,"blob",a,1.003,z,w,d,0x110d21,.88,true).rotation.x=-Math.PI/2;};
  for(let i=0;i<windowRow.length;i++) {
    const x=windowStart+i*windowPitch;
    spot(x,0,.76,.54);
    for(const side of [-1,1]) {
      spot(x-.126,side*.205,.24,.137);
      spot(x+.176,side*.205,.24,.137);
    }
  }
}

// Reuse the three reduced index buffers between visits. Each room owns its
// mesh buffers, while the shared gameplay model and texture stay untouched.
const simplified = new WeakMap();

// Read the shared segmented model before actor rigging. All non-face parts
// use its single palette atlas. Keep the visor and smile with the live cast.
export function buildCartReturn(source, reducer, {
  lineup=windowRow, first=windowStart, pitch=windowPitch, scale=.6, floor=1,
}={}) {
  const part = n => source.getObjectByName("tripo_part_"+n);
  const baskets = [0,15,16].map(part);
  const fittings = [5,6,10,12,13,14,17,18,19,20,21,22,23].map(part);
  const corners = [1,2,3,4].map(part);
  // A legacy source has a different layout. Keep the lightweight train.
  if (![...baskets,...fittings,...corners].every(p=>p?.isMesh)) return null;

  let indices = simplified.get(source);
  if (!indices) {
    indices = new Map();
    simplified.set(source,indices);
  }
  function reduce(geometry, key, target) {
    if (!reducer.supported || !geometry.index || geometry.index.count<=target*3) return;
    if (!indices.has(key)) {
      const {position,normal} = geometry.attributes;
      const [result] = reducer.simplifyWithAttributes(geometry.index.array,position.array,3,
        normal.array,3,[.045,.045,.045],null,target*3,.021,["Permissive"]);
      indices.set(key,result);
    }
    geometry.setIndex(new T.BufferAttribute(indices.get(key),1));
  }

  const root = new T.Group();
  const map = baskets[0].material.map;
  function batch(name,parts,target,options) {
    const pieces = parts.map(p=>{
      const g = p.geometry.clone();
      g.applyMatrix4(new T.Matrix4().compose(p.position,p.quaternion,p.scale));
      return g;
    });
    const geometry = mergeGeometries(pieces);
    for (const g of pieces) g.dispose();
    reduce(geometry,name,target);
    const mesh = new T.InstancedMesh(geometry,new T.MeshStandardMaterial({map,...options}),lineup.length);
    mesh.name = name;
    root.add(mesh);
    for (let i=0;i<lineup.length;i++) {
      mesh.setMatrixAt(i,new T.Matrix4().makeScale(scale,scale,scale).setPosition(first+i*pitch,floor,0));
    }
    return mesh;
  }
  const bodies = batch("Return baskets",baskets,3600,{roughness:.34,metalness:.13});
  lineup.forEach((id,i)=>bodies.setColorAt(i,new T.Color(CART_COLORS[id].hex)));
  batch("Return hardware",fittings,2000,{roughness:.39,metalness:.36});
  // Instance one real tire at all hubs. Turn the far side outward and
  // derive the roll from distance for exact playback on pauses and loop restarts.
  const wheel = part(3).geometry.clone();
  wheel.center();
  reduce(wheel,"Return wheels",2150);
  const r = wheel.boundingBox.max.y*scale;
  const wheels = new T.InstancedMesh(wheel,new T.MeshStandardMaterial({
    map,metalnessMap:map,metalness:.72,roughness:.35,
  }),lineup.length*4);
  wheels.name = "Return wheels";
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(wheels);
  const mat = new T.Matrix4();
  const flip = new T.Matrix4().makeRotationY(Math.PI);
  const size = new T.Vector3(scale,scale,scale);
  let lastDistance;
  function roll(distance) {
    if (distance===lastDistance) return;
    lastDistance=distance;
    let slot = 0;
    for (let i=0;i<lineup.length;i++) for (const corner of corners) {
      const {x,z} = corner.position;
      mat.makeRotationZ(-distance/r);
      if (z<0) mat.multiply(flip);
      mat.scale(size).setPosition(first+i*pitch+x*scale,floor+r,z*scale);
      wheels.setMatrixAt(slot++,mat);
    }
    wheels.instanceMatrix.needsUpdate = true;
  }
  roll(0);
  return {root,roll,dispose(){
    root.removeFromParent();
    for (const mesh of root.children) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    // The source cart cache owns the shared texture.
  }};
}
