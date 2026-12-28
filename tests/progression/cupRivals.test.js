import { expect, it, vi } from "vitest";
import { findNearestHumanTarget } from "../../src/simulation.js";
import { setContactShadowHazards } from "../../src/contactShadows.js";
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
it("diverts distant Part-Time Sundial chases only when a closer rival is available", () => {
  const { carts, slots } = roster();
  slots[3].name = "Greg";
  const aim = x => rivalGoal(carts[1], origin, carts, { x, z:0, y:1, humanSlot:0 }, 0, .42, () => false);
  for (const difficulty of ["easy", "medium", "hard"]) {
    markCupRivals(carts, slots, false, { chapter: 2, matchIndex: 2, difficulty });
    expect(aim(8)).toBeNull();
    expect(aim(15)?.tactic).toBe(difficulty === "easy" ? "feud" : undefined);
  }
  markCupRivals(carts, slots, false, { chapter: 2, matchIndex: 0, difficulty: "easy" });
  expect(aim(15)).toBeNull();
});
const goal = (cart,carts,now=0,x=9) => rivalGoal(cart,origin,carts,{x,z:0,y:1,humanSlot:0},now,.2,()=>false);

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

it("uses the selected human velocity when a bot occupies slot zero", () => {
  const {carts,slots} = roster();
  slots[0].kind = "npc";
  slots[1] = {kind:"human",connId:"player"};
  carts[0].body.linvel = () => ({x:0,y:0,z:0});
  const target = findNearestHumanTarget(origin,carts,slots,2);
  expect(target.humanSlot).toBe(1);
  expect(rivalGoal(carts[2],origin,carts,target,0,.2,()=>false)?.tactic).toBe("shadow");
});

it("Wayne guards at range and releases the target at close range", () => {
  const {carts} = roster();
  expect(goal(carts[3],carts).tactic).toBe("guard");
  expect(goal(carts[3],carts,0,7)).toBeNull();
  expect(goal({},carts)).toBeNull();
});

it("keeps falling props above the sampled slope", () => {
  const scene = new Scene(), parts = [], cart = {cupRival:"Wayne"};
  prepareCupProps(cart);
  setContactShadowHazards({isOnSurface:()=>true, sampleFloorY:(x,z)=>x+z});
  try {
    scatterCupProps(scene,parts,cart,{x:2,y:-2.1,z:1},true);
    expect(parts[0].mesh.position.y).toBeCloseTo(3.74);
  } finally {
    setContactShadowHazards(null);
    cleanupShatter({_shatterState:{parts}},scene);
    disposeCupProps(cart);
  }
});

it.each(["Karen","Kevin","Wayne","Gary"])("cleans up %s props exactly once", name => {
  const scene = new Scene(), parts = [];
  const cart = {cupRival:name};
  prepareCupProps(cart);
  scatterCupProps(scene,parts,cart,{...origin,y:5},true);
  expect(parts[0].mesh.position.y).toBeCloseTo(5.2);
  expect(parts).toHaveLength(2);
  const geometry = vi.spyOn(parts[0].mesh.geometry,"dispose");
  const material = vi.spyOn(parts[0].mesh.material,"dispose");
  cleanupShatter({_shatterState:{parts}},scene);
  expect(scene.children).toHaveLength(0);
  expect(geometry).not.toHaveBeenCalled();
  expect(material).not.toHaveBeenCalled();
  const next = [];
  prepareCupProps(cart);
  scatterCupProps(scene,next,cart,{...origin,y:-2.1},false);
  expect(next[0].mesh.position.y).toBeCloseTo(.74);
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

it("Kevin shows off more on a first try at Match 1", () => {
  const {carts,slots} = roster();
  const [player,,kevin] = carts;
  const at = roll => rivalGoal(kevin,origin,carts,{x:9,z:0,y:1,humanSlot:0},0,roll,()=>false)?.tactic;
  const hop = () => showOffHop(kevin,player,origin,player.body.linvel(),7000);
  expect(at(.6)).toBeUndefined();
  markCupRivals(carts,slots,true);
  expect(at(.6)).toBe("shadow");
  kevin.aiTarget = {tactic:"shadow"};
  kevin.lastHopAtMs = 2500;
  expect(hop()).toBe(true);
  markCupRivals(carts,slots);
  expect(hop()).toBe(false);
});

it("sends Chapter 2 rivals after each other, but never past the player", () => {
  const {carts,slots} = roster();
  const [,karen,kevin] = carts;
  const at = (x, now = 0, roll = .7) => rivalGoal(karen,origin,carts,{x,z:0,y:1,humanSlot:0},now,roll,()=>false)?.tactic;
  expect(at(30)).toBeUndefined(); // Chapter 1 keeps its own manners
  slots[3].name = "Greg";
  markCupRivals(carts,slots);
  expect(at(30,0,.4)).toBeUndefined();
  expect(at(8.5)).toBeUndefined();
  expect(at(30)).toBe("feud");
  expect(at(30,2000,.1)).toBe("feud"); // sees it through
  expect(at(30,2600,.1)).toBeUndefined();
  kevin.respawnAtMs = carts[3].respawnAtMs = 1;
  expect(at(30)).toBeUndefined();
});
