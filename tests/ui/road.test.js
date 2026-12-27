// @vitest-environment happy-dom
import {it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {directRoad,roadBeats,roadLines} from "../../src/ui/roadShots.js";
import {cupCinematics} from "../../src/ui/cupCinematics.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";

vi.mock("howler",()=>({Howler:{ctx:{state:"running",decodeAudioData:async duration=>({duration})}}}));

it.each([true,false])("seeks each cut and the reveal in reverse, steady %s",steady=>{
  const stage=directRoad(steady);
  const times=[0,1.32,2.54,4,4.63,5,5.87,7.01,7.5,7.66,8.04,8.53,8.8,9,9.87,11.23,11.5,12.25,13];
  const states=times.map(stage.renderAt);
  for(const state of states.reverse()){
    const fresh=directRoad(steady);
    expect(stage.renderAt(state.t)).toEqual(state);
    expect(fresh.renderAt(state.t)).toEqual(state);
    fresh.dispose();
  }
  stage.dispose();
});

it("rolls one can through the reader before Wayne signs off",()=>{
  const stage=directRoad();
  const at=stage.renderAt;
  expect(at(4.63)).toMatchObject({canX:-1.48,z:0});
  expect(at(4.63).tip).toBeLessThan(0);
  let x=-1.48;
  for(let i=138;i<=241;i++){
    const pose=at(i/30);
    expect(pose.canX).toBeGreaterThanOrEqual(x);
    expect(pose.spin*.1325).toBeCloseTo(-(pose.canX+1.48),6);
    x=pose.canX;
  }
  expect(at(8.04).canX+.1325).toBeCloseTo(.711,5);
  for(let i=242;i<=258;i++){
    const pose=at(i/30);
    expect(pose.canX).toBeLessThanOrEqual(at((i-1)/30).canX);
    expect(pose.spin*.1325).toBeCloseTo(-(pose.canX+1.48),6);
  }
  expect(at(8.53).canX).toBeCloseTo(.4845,5);
  expect(at(13).canX).toBe(at(8.53).canX);
  expect(at(13).camera).toEqual(at(11.23).camera);
  expect(at(7.5)).toMatchObject({canX:0,tally:46});
  expect(at(7.66)).toMatchObject({tally:47,tick:0});
  expect(at(7.66).flip).toBeCloseTo(.5);
  expect(at(7.865).flip).toBeLessThan(at(7.81).flip);
  expect(at(8.04)).toMatchObject({flip:1,tap:0});
  expect(at(8.136).tap).toBe(1);
  expect(at(8.267).tap).toBeLessThan(0);
  expect(at(8.53).tap).toBe(0);
  expect(at(9.41).tick).toBe(1);
  expect(at(12.25).door).toBe(0);
  stage.dispose();
});

it("tracks Kevin in normal playback and locks the full frame in steady mode",()=>{
  const stage=directRoad(),steady=directRoad(true);
  for(const [start,end] of [[2.54,3.99],[9.87,11.22]]){
    expect(stage.renderAt(start).camera).not.toEqual(stage.renderAt(end).camera);
    const fixed=steady.renderAt(start).camera;
    for(let t=start;t<=end;t+=1/24)expect(steady.renderAt(t).camera).toEqual(fixed);
  }
  stage.dispose();
  steady.dispose();
});

it("uses Wayne's recorded line and a silent reveal",()=>{
  const stage=directRoad(),script=readFileSync("docs/planning/produce-problems-screenplay.md","utf8");
  let time=0;
  for(const beat of roadBeats){
    expect(beat.startSec).toBe(time);
    expect(stage.renderAt(time).id).toBe(beat.id);
    time+=beat.duration;
    expect(stage.renderAt(time-.0001).id).toBe(beat.id);
    if(beat.line){
      expect(script).toContain("“"+roadLines[beat.line]+"”");
      expect(script).toContain("| "+beat.line+" |");
      expect(readFileSync("public/sounds/cup/"+beat.line+".opus").subarray(0,4).toString()).toBe("OggS");
    }
  }
  expect(roadBeats.filter(b=>b.line).map(b=>b.line)).toEqual(["PP05_WAYNE_01"]);
  expect(time).toBe(13);
  stage.dispose();
});

it("unlocks after Match 3 and keeps retries short",()=>{
  const model={rows:[],matches:[{place:1},{place:1},{place:null}]};
  expect(cupCinematics(model).some(s=>s.cue==="road")).toBe(false);
  model.matches[2].place=3;
  expect(cupCinematics(model).filter(s=>s.cue==="road").map(s=>s.id)).toEqual(["travel-2"]);
  expect(cupShots("travel",{levelId:"classicRecord",retry:true})).toMatchObject([{id:"arrival",duration:1.6}]);
});

it("holds the current shot for longer speech without changing the next cue",async()=>{
  const shots=cupShots("road",{});
  vi.stubGlobal("fetch",async()=>({ok:true,arrayBuffer:async()=>5}));
  try{
    await prepareCupVoices(shots,new AbortController().signal);
    expect(shots[0].duration).toBeCloseTo(5.27);
    expect(shots[1].startSec).toBe(4);
    expect(cupShots("road",{})[0].duration).toBe(4);
  }finally{vi.unstubAllGlobals();}
});
