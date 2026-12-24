import { wheelSurfaceY } from "../contactShadows.js";
import { Vector3 } from "three";
import { looseCargo, looseMustache } from "../carts/cupCast.js";
import { looseBanana } from "../levels/displayBananas.js";
import { complaintForm } from "./complaintForm.js";

// One set per rival for the life of the match. Respawns reuse the geometry,
// materials and textures. No prop construction or random draws on a KO.
const supplies = new WeakMap();

export function prepareCupProps(cart) {
  if (!cart?.cupRival || supplies.has(cart)) return;
  const name = cart.cupRival;
  let models;
  if (name === "Karen") models = [complaintForm()];
  else if (name === "Gary") models = [looseBanana()];
  else if (name === "Greg") models = [looseMustache(), looseCargo("Kevin",true)];
  else if (name === "Kevin" || name === "Wayne") models = [looseCargo(name,false), looseCargo(name,true)];
  else return;
  for (const model of models) model.material.userData.isSharedMaterial = true;
  supplies.set(cart, models);
}

export function disposeCupProps(cart) {
  for (const model of supplies.get(cart) ?? []) {
    model.geometry.dispose();
    model.material.map?.dispose();
    model.material.dispose();
  }
  supplies.delete(cart);
}

export function scatterCupProps(scene, parts, cart, point, gentle) {
  const models = supplies.get(cart);
  if (!models) return;
  const name = cart.cupRival;
  // Fall entry is recorded below the rim. Keep the props visible at deck height.
  const deck = wheelSurfaceY(point.x, point.z) ?? 0;
  const baseY = Math.max(deck + .74, (point.y ?? deck) + .2);
  const paper = name === "Karen";
  const count = gentle ? 2 : paper ? 8 : 6;
  for (let i=0;i<count;i++) {
    const mesh = models[i%models.length].clone();
    mesh.name = paper && !i ? "ComplaintFiled" : name+"Debris";
    const angle = i*2.4;
    const x = Math.cos(angle), z = Math.sin(angle);
    mesh.position.set(point.x+.32*x,baseY+.13*(i%3),point.z+.32*z);
    mesh.rotation.set(-.32+i%3*.21,angle,i%2 ? -.28 : .22);
    const size = paper ? 1.09 : name === "Kevin" ? 1.42 : name === "Greg" ? 1.5 : name === "Gary" ? 1.35 : 1.06;
    mesh.scale.setScalar(size*(i===0 ? 1.21 : 1));
    scene.add(mesh);
    const speed = gentle ? 1.4 : 3.3+i%3;
    const spin = paper ? new Vector3(.65,1.6+i%3,.8-i%2*1.6)
      : new Vector3(2+i%3,3,4-i%4);
    parts.push({mesh, sharedGeometry:true,
      vel:new Vector3(x*speed,gentle ? 2 : 6.1+i%3,z*speed),
      angVel:spin.multiplyScalar(gentle ? .15 : 1)});
  }
}
