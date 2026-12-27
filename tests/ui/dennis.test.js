// @vitest-environment happy-dom
import {it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {directDennis,dennisBeats,dennisLines} from "../../src/ui/dennisShots.js";
import {directPrinciple} from "../../src/ui/principleShots.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {cupCinematics} from "../../src/ui/cupCinematics.js";
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";

vi.mock("howler",()=>({Howler:{ctx:{state:"running",decodeAudioData:async duration=>({duration})}}}));

it.each([true,false])("matches the shelf angle and seeks the break in either direction, steady %s",steady=>{
  const stage=directDennis(steady),original=directPrinciple(steady);
  const at=stage.renderAt;
  expect(at(9.65).camera).toEqual(original.renderAt(17.8).camera);
  const frames=[0,.72,1.3,4.82,5,5.48,6.04,6.09,6.42,6.93,7.54,8.31,9,10.35,11,13,14.12,15,15.62,18,18.78,19.51,20.45,20.59,21.36,22.45,24].map(at);
  for(const f of frames.reverse()){
    const fresh=directDennis(steady);
    expect(at(f.t)).toEqual(f);
    expect(fresh.renderAt(f.t)).toEqual(f);
    fresh.dispose();
  }
  expect(at(5.63)).toMatchObject({bite:0,lift:0,chew:0});
  for(const [time,remaining] of [[6.03,1],[6.86,.5]]){
    expect(at(time).lift).toBeGreaterThan(.95);
    expect(at(time).chew).toBeGreaterThan(.95);
    expect(at(time).bite).toBe(1-remaining);
    expect(at(time+.14).bite).toBe(1.5-remaining);
  }
  expect(at(6.42)).toMatchObject({bite:.5,lift:0});
  expect(at(7.71)).toMatchObject({bite:1,lift:0,gulp:1,drop:0});
  expect(at(9).drop).toBe(1);
  expect(at(13).push).toBe(0);
  expect(at(14).push).toBe(1);
  expect(at(16.2).accuse).toBeGreaterThan(0);
  expect(at(18).accuse).toBe(0);
  expect(at(20.46).flinch).toBe(0);
  expect(at(21.36).flinch).toBeCloseTo(steady?0:.118);
  expect(at(21.89).flinch).toBe(0);
  if(steady)expect(at(1.42).camera).toEqual(at(4.36).camera);
  else expect(at(1.42).camera).not.toEqual(at(4.36).camera);
  expect(at(20.45)).toMatchObject({toe:1,bend:1,break:0,escape:0,recoil:0,twist:0});
  expect(at(20.57).recoil).toBeCloseTo(steady?0:.091);
  expect(at(20.6).twist).toBeCloseTo(steady?0:.185);
  expect(at(20.83).twist).toBeCloseTo(steady?0:-.08);
  expect(at(21.5)).toMatchObject({break:1,recoil:0});
  expect(at(22.45).escape).toBe(4.9);
  stage.dispose();original.dispose();
});

it("changes only the first line for second place and skips the discovery on rematch",()=>{
  const first=cupShots("gary",{rank:1}),second=cupShots("gary",{rank:2});
  expect(first[1].line).toBe("GARY_006");
  expect(second[1].line).toBe("GARY_007");
  expect(second.map(b=>b.line==="GARY_007"?{...b,line:"GARY_006"}:b)).toEqual(first);
  let time=0;
  for(const b of first){expect(b.startSec).toBeCloseTo(time);time+=b.duration;}
  expect(time).toBeCloseTo(24);
  const script=readFileSync("docs/planning/produce-problems-screenplay.md","utf8");
  for(const line of Object.values(dennisLines))expect(script).toContain("“"+line+"”");
  expect(cupShots("gary",{retry:true,phase:2})).toMatchObject([{line:"GARY_009",duration:2.95}]);
});

it("unlocks a full second-place replay only after starting the fight",()=>{
  const model={rows:[{id:"kevin"},{id:"player"}],matches:[],gary:{starts:0}};
  expect(cupCinematics(model).some(s=>s.id==="gary")).toBe(false);
  model.gary.starts++;
  expect(cupCinematics(model).at(-1)).toMatchObject({cue:"gary",title:"Where’s Dennis?",context:{rank:2}});
});

it("holds a longer take without moving the shelf cue or restarting the fanfare",async()=>{
  const shots=dennisBeats();
  vi.stubGlobal("fetch",async()=>({ok:true,arrayBuffer:async()=>5}));
  try{
    await prepareCupVoices(shots,new AbortController().signal);
    expect(shots[1].duration).toBeCloseTo(5.27);
    expect(shots[1].pictureDuration).toBe(4.28);
    expect(shots.filter(b=>b.score).map(b=>b.id)).toEqual(["approach","manager","bite"]);
    expect(shots[3].startSec).toBe(9);
    expect(dennisBeats()[1].duration).toBe(4.28);
  }finally{vi.unstubAllGlobals();}
});
