// @vitest-environment happy-dom
import {it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {directRefreshments,refreshmentBeats,refreshmentLines} from "../../src/ui/refreshmentShots.js";
import {focusMark} from "../../src/levels/cinematicLens.js";
import {cupCinematics} from "../../src/ui/cupCinematics.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";
import {createCupRun,isCupQualified,beginCupMatch} from "../../src/progression/cupRun.js";

vi.mock("howler",()=>({Howler:{ctx:{state:"running",decodeAudioData:async duration=>({duration})}}}));

it.each([[false,true],[false,false],[true,false]])("seeks the tray and focus in either direction, steady %s flashes %s",(steady,flashes)=>{
  const stage=directRefreshments(steady,flashes);
  const times=[0,.01,1.05,4,4.24,4.43,5,5.26,5.54,6.72,6.8,8,8.21,8.78,9.35,9.69,10.55,11.52,12];
  const frames=times.map(stage.renderAt);
  for(const f of frames.reverse()){
    const fresh=directRefreshments(steady,flashes);
    expect(fresh.renderAt(f.t)).toEqual(f);
    expect(stage.renderAt(f.t)).toEqual(f);
    fresh.dispose();
  }
  const at=stage.renderAt;
  // Speech, service and the sticker reveal no longer jump between setups.
  for(const t of [1.05,4.43,9.69]){
    const before=at(t-.001).camera,after=at(t+.001).camera;
    before.forEach((v,i)=>expect(Math.abs(v-after[i])).toBeLessThan(.01));
  }
  expect(at(4).camera).toEqual(at(4.43).camera);
  expect(at(10).camera).toEqual(at(10.54).camera);
  if(steady)expect(at(8.78).camera).toEqual(at(10).camera);
  // Hold the same angle until the cart and tray clear the standing cup.
  expect(at(5).serve).toBe(0);
  for(let frame=133;frame<204;frame++){
    expect(at(frame/30).camera).toEqual(at(4.43).camera);
  }
  expect(at(6.8).camera).not.toEqual(at(4.43).camera);
  if(steady)expect(at(6.8).camera).toEqual(at(7.99).camera);
  else expect(at(6.8).camera[0]).toBeLessThan(at(7.99).camera[0]);
  expect(at(7.7).camera).toEqual(at(7.99).camera);
  expect(at(5.54).serve).toBeGreaterThan(0);
  expect(at(5.26).tray).toBeCloseTo(steady?0:-.058);
  expect(at(5.56).tray).toBeCloseTo(steady?0:.024);
  expect(at(6.8).tray).toBe(0);
  expect(at(4.24).doubleTake).toBeGreaterThan(0);
  expect(at(8).doubleTake).toBeLessThan(0);
  expect(at(8.21).doubleTake).toBeGreaterThan(0);
  expect(at(8.78).doubleTake).toBe(0);
  expect(at(6.8).serve).toBeGreaterThan(5);
  expect(at(8.75).look).toBeGreaterThan(0);
  expect(focusMark("refreshments",at(8.78))[0]).toBeLessThan(focusMark("refreshments",at(9.67))[0]);
  expect(at(10.55).turn).toBeGreaterThan(0);
  expect(at(10.55).drift).toBe(0);
  expect(at(12).drift).toBeLessThan(1.5);
  expect(at(11.52).blue).toBeCloseTo(flashes?1:0);
  stage.dispose();
});

it("unlocks after the fifth result even outside the top two and keeps the short retry",()=>{
  const run=createCupRun("fifth");
  const model={rows:[],matches:[]};
  for(let i=0;i<5;i++){
    expect(cupCinematics(model).some(s=>s.cue==="refreshments")).toBe(false);
    run.results[i]={order:["wayne","karen","kevin","player"],scores:[4,3,2,1]};
    run.attempt++;
    model.matches.push({place:4});
  }
  expect(isCupQualified(run)).toBe(false);
  expect(beginCupMatch(run,4).active?.matchIndex).toBe(4);
  expect(cupCinematics(model).at(-1)).toMatchObject({cue:"refreshments",id:"travel-4"});
  expect(cupShots("travel",{retry:true,levelId:"backrooms"})).toMatchObject([{id:"arrival",duration:1.6}]);
});

it("keeps the approved line and extends only its shot for a longer take",async()=>{
  const script=readFileSync("docs/planning/produce-problems-screenplay.md","utf8");
  expect(script).toContain("“"+refreshmentLines.PP07_GARY_01+"”");
  const shots=cupShots("refreshments",{});
  expect(refreshmentBeats.reduce((sum,b)=>sum+b.duration,0)).toBeCloseTo(12);
  vi.stubGlobal("fetch",async()=>({ok:true,arrayBuffer:async()=>4.5}));
  try{
    await prepareCupVoices(shots,new AbortController().signal);
    expect(shots[0].duration).toBeCloseTo(5.43);
    expect(shots[1].startSec).toBe(4);
    expect(cupShots("refreshments",{})[0].duration).toBe(4);
  }finally{vi.unstubAllGlobals();}
});
