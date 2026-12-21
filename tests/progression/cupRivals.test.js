import { expect, it, vi } from "vitest";
import { Scene } from "three";
import { markCupRivals, fileComplaint, rivalGoal, showOffHop } from "../../src/progression/cupRivals.js";
import { prepareCupProps, disposeCupProps, scatterCupProps } from "../../src/effects/cupDebris.js";
import { cleanupShatter } from "../../src/cartShatter.js";

function roster() {
  const slots = ["Karen","Karen","Kevin","Wayne"].map((name,i) => ({name,kind:i ? "npc":"human"}));
  const carts = slots.map((_,slotIndex) => ({slotIndex, body:{
    translation:()=>({x:slotIndex+6,z:0,y:1}), linvel:()=>({x:0,y:0,z:8}),
  }}));
  markCupRivals(carts,slots);
  return {carts,slots};
}
const origin = {x:0,y:1,z:0};
const goal = (cart,carts,now=0,x=9) => rivalGoal(cart,origin,carts,{x,z:0,y:1},now,.2,()=>false);

it("targets the latest attacker only while available, then clears revenge on restart", () => {
  const {carts,slots} = roster();
  const [player,karen,kevin,wayne] = carts;
  expect(player.cupRival).toBeUndefined();
  fileComplaint(karen,player,0);
  expect(goal(karen,carts)).toMatchObject({x:6,tactic:"grudge"});
  fileComplaint(karen,wayne,100);
  expect(goal(karen,carts,7599)).toMatchObject({x:9});
  expect(goal(karen,carts,7600)).toBeNull();
  wayne.respawnAtMs = 900;
  expect(goal(karen,carts,800)).toBeNull();
  fileComplaint(karen,kevin,900);
  markCupRivals(carts,slots);
  expect(goal(karen,carts,1000)).toBeNull();
});

it("shadows a moving cart with lateral clearance and limits show-off hops", () => {
  const {carts} = roster();
  const [player,,kevin] = carts;
  kevin.aiTarget = goal(kevin,carts);
  expect(kevin.aiTarget).toMatchObject({x:6.4,z:-2,tactic:"shadow"});
  const hop = () => showOffHop(kevin,player,origin,player.body.linvel(),7000);
  expect(hop()).toBe(true);
  kevin.lastHopAtMs = 2000;
  expect(hop()).toBe(false);
  expect(goal(kevin,carts,0,2)).toBeNull();
});

it("Wayne guards at range and releases the target at close range", () => {
  const {carts} = roster();
  expect(goal(carts[3],carts).tactic).toBe("guard");
  expect(goal(carts[3],carts,0,7)).toBeNull();
  expect(goal({},carts)).toBeNull();
});

it.each(["Karen","Kevin","Wayne","Gary"])("cleans up %s props exactly once", name => {
  const scene = new Scene(), parts = [];
  const cart = {cupRival:name};
  prepareCupProps(cart);
  scatterCupProps(scene,parts,cart,origin,true);
  expect(parts).toHaveLength(2);
  const geometry = vi.spyOn(parts[0].mesh.geometry,"dispose");
  const material = vi.spyOn(parts[0].mesh.material,"dispose");
  cleanupShatter({_shatterState:{parts}},scene);
  expect(scene.children).toHaveLength(0);
  expect(geometry).not.toHaveBeenCalled();
  expect(material).not.toHaveBeenCalled();
  const next = [];
  prepareCupProps(cart);
  scatterCupProps(scene,next,cart,origin,false);
  expect(next).toHaveLength(name === "Karen" ? 8 : 6);
  expect(next[0].mesh.geometry).toBe(parts[0].mesh.geometry);
  expect(next[0].mesh.material).toBe(parts[0].mesh.material);
  expect(next[0].mesh.material.isMeshStandardMaterial).toBe(true);
  for (const {mesh} of next) {
    mesh.geometry.computeBoundingSphere();
    expect(mesh.geometry.boundingSphere.radius).toBeGreaterThan(.25);
    expect(mesh.geometry.boundingSphere.radius).toBeLessThan(1);
  }
  cleanupShatter({_shatterState:{parts:next}},scene);
  disposeCupProps(cart);
  disposeCupProps(cart);
  expect(geometry).toHaveBeenCalledOnce();
  expect(material).toHaveBeenCalledOnce();
});
