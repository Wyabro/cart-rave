import {it,expect,vi} from "vitest";
import {FACES,moods,faceAt,visorAt,bakeWeight,creep} from "../../src/ui/cupActing.js";
import {directDennis} from "../../src/ui/dennisShots.js";
import {directRefreshments} from "../../src/ui/refreshmentShots.js";

vi.mock("../../src/levels/principle.js",()=>({createBayScene:(canvas,context,pass,scene)=>scene}));

it("names every bay scene so the shared stage dresses the right cast",async()=>{
  const {createAward}=await import("../../src/levels/awardBay.js");
  const {createRoad}=await import("../../src/levels/roadBay.js");
  const {createRefreshments}=await import("../../src/levels/refreshments.js");
  const {createDennis}=await import("../../src/levels/dennis.js");
  const {createManager}=await import("../../src/levels/manager.js");
  expect([createAward,createRoad,createRefreshments,createDennis,createManager].map(make=>make({},{}).name))
    .toEqual(["award","road","refreshments","dennis","manager"]);
});

it("keeps every reaction in order and finished before the next one",()=>{
  for(const [scene,cast] of Object.entries(moods))for(const [id,track] of Object.entries(cast)){
    expect(track[0][0],scene+" "+id).toBe(0);
    track.forEach(([at,face,blend=0],i)=>{
      expect(FACES[face],scene+" "+id+" "+face).toBeDefined();
      if(i<track.length-1)expect(at+blend,scene+" "+id+" "+at).toBeLessThanOrEqual(track[i+1][0]);
    });
  }
});

it("lets the frames follow the face, with Kevin copying the player on the lift",()=>{
  const at=(id,t)=>visorAt("lift",id,t);
  const times=[11.67,11.69,11.77,11.83,11.95,12.16];
  for(const t of times)expect(at("kevin",t+.56)).toBeCloseTo(at("player",t),8);
  expect(at("player",11.69)).toBe(0);
  expect(at("player",11.83)).toBeCloseTo(Math.PI/60,8);
  expect(at("player",11.77)).toBeGreaterThan(0);
  expect(at("player",12.16)).toBeLessThan(0);
  expect(at("kevin",11.83)).toBe(0);
  expect(visorAt("zeroTolerance","kevin",3)).toBe(0);
});

it("keeps the award smile for the compliment, then lets it fade before the cut",()=>{
  const player=t=>faceAt("award","player",t);
  expect(player(3.91).boost).toBeGreaterThan(.5);
  expect(player(5.45).fall).toBeGreaterThan(0);
  expect(player(5.45).fall).toBeLessThan(.5);
  expect(player(5.94).boost).toBe(0);
  expect(player(5.94).hit).toBe(0);
});

it("never overdrives the mouth and repeats after a reverse seek",()=>{
  for(const [scene,cast] of Object.entries(moods))for(const id of Object.keys(cast)){
    const times=Array.from({length:380},(_,i)=>i/10);
    const forward=times.map(t=>faceAt(scene,id,t,(t*3)%1));
    for(const face of forward){
      expect(face.hit).toBe(0);
      expect(face.hop).toBeLessThanOrEqual(id==="kevin"?.08:0);
      const sum=Object.values(face).reduce((a,b)=>a+b,0);
      expect(sum).toBeLessThanOrEqual(1.000001);
      expect(Math.min(...Object.values(face))).toBeGreaterThanOrEqual(0);
    }
    expect(times.reverse().map(t=>faceAt(scene,id,t,(t*3)%1)).reverse()).toEqual(forward);
  }
  expect(faceAt("dennis","gary",11).hop).toBe(0);
});

it("tips forward under braking, settles, and starts a cut from rest",()=>{
  // Roll toward negative Z, brake at one second, then cut across the room.
  const z=t=>t<1?-2*t:-2;
  const weight=bakeWeight(t=>({cart:[t<4?0:3,z(t),0,0]}),6);
  const after=Array.from({length:20},(_,i)=>weight("cart",1+i/60)[0]);
  expect(Math.max(...after)).toBeGreaterThan(.008);
  expect(Math.abs(weight("cart",3.9)[0])).toBeLessThan(.001);
  expect(weight("cart",4.1)).toEqual([0,0]);
  for(let t=0;t<6;t+=.05)for(const v of weight("cart",t))expect(Math.abs(v)).toBeLessThanOrEqual(.09);
  expect(weight("nobody",1)).toEqual([0,0]);
});

it("leans out of a left turn",()=>{
  const weight=bakeWeight(t=>({cart:[-2*(1-Math.cos(t)),-2*Math.sin(t),t,0]}),2);
  // The cart's right side is local +X, so a lean to the right is a negative roll.
  expect(weight("cart",1)[1]).toBeLessThan(-.01);
});

it("holds the reaction cameras for a steady camera",()=>{
  expect(creep([0,0,4,0,0,0,30],1,.1)[2]).toBeCloseTo(3.6);
  const calm=directDennis(true),live=directDennis(false);
  expect(calm.renderAt(12.8).camera).toEqual(calm.renderAt(10.4).camera);
  expect(live.renderAt(12.8).camera).not.toEqual(live.renderAt(10.4).camera);
  calm.dispose();live.dispose();
  const stage=directRefreshments();
  expect(stage.renderAt(11).camera).toEqual(stage.renderAt(11).camera);
  stage.dispose();
});

it("opens the jaw on dialogue without overriding a silent reaction",()=>{
  for(const [scene,id,t] of [["dennis","gary",11.1],["lockdown","earl",8.5],
    ["codeBrown","greg",6.9],["expression","kevin",17.1]]){
    const silent=faceAt(scene,id,t);
    const spoken=faceAt(scene,id,t,1);
    expect(spoken.boost-silent.boost).toBeGreaterThan(.4);
    expect(spoken.hit).toBe(0);
    expect(faceAt(scene,id,t,0)).toEqual(silent);
  }
});
