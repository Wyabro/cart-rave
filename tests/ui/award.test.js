// @vitest-environment happy-dom
import {it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {directAward,awardBeats,awardLines} from "../../src/ui/awardShots.js";
import {cupCinematics} from "../../src/ui/cupCinematics.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";

vi.mock("howler",()=>({Howler:{ctx:{state:"running",decodeAudioData:async duration=>({duration})}}}));

it.each([true,false])("seeks each cut and the reveal in reverse, steady %s",steady=>{
  const stage=directAward(steady);
  const times=[0,.7,2.12,4,4.53,5,5.19,5.7,6.04,6.82,7.57,8,8.56,9.55,10.98,12];
  const states=times.map(stage.renderAt);
  for(const state of states.reverse()){
    const fresh=directAward(steady);
    expect(stage.renderAt(state.t)).toEqual(state);
    expect(fresh.renderAt(state.t)).toEqual(state);
    fresh.dispose();
  }
  expect(stage.renderAt(7.7).react).toBe(0);
  expect(stage.renderAt(8.1).react).toBeGreaterThan(.9);
  expect(stage.renderAt(8.44).back).toBe(0);
  expect(stage.renderAt(9.55).back).toBe(1.93);
  expect(stage.renderAt(5.7).falter).toBe(steady?0:1);
  expect(stage.renderAt(6.82).buff).toBeCloseTo(steady?0:.032);
  expect(stage.renderAt(7.91).startle).toBe(steady?0:1);
  expect(stage.renderAt(8.44)).toMatchObject({buff:0,startle:0,falter:0});
  stage.dispose();
});

it("uses both recorded lines and a silent award reveal",()=>{
  const stage=directAward(),script=readFileSync("docs/planning/produce-problems-screenplay.md","utf8");
  let time=0;
  for(const beat of awardBeats){
    expect(beat.startSec).toBe(time);
    expect(stage.renderAt(time).id).toBe(beat.id);
    time+=beat.duration;
    expect(stage.renderAt(time-.0001).id).toBe(beat.id);
    if(beat.line){
      expect(script).toContain("“"+awardLines[beat.line]+"”");
      expect(script).toContain("| "+beat.line+" |");
      expect(readFileSync("public/sounds/cup/"+beat.line+".opus").subarray(0,4).toString()).toBe("OggS");
    }
  }
  expect(awardBeats.filter(b=>b.line).map(b=>b.line)).toEqual(["PP04_GARY_01","PP04_GARY_02"]);
  expect(time).toBe(12);
  stage.dispose();
});
it("tracks the player's pride and Gary's reverse while keeping a locked alternative",()=>{
  const normal=directAward(),locked=directAward(true);
  try{
    for(const [start,end] of [[2.12,3.95],[6.04,6.8],[8.56,9.54],[9.55,12]]){
      expect(normal.renderAt(start).camera).not.toEqual(normal.renderAt(end).camera);
      expect(locked.renderAt(start).camera).toEqual(locked.renderAt(end).camera);
    }
    expect(normal.renderAt(12).camera[0]).toEqual(normal.renderAt(12).camera[3]);
  }finally{normal.dispose();locked.dispose();}
});

it("requires a Match 2 finish and keeps Match 5 separate",()=>{
  const model={rows:[],matches:[{place:1},{place:null}]};
  expect(cupCinematics(model).some(s=>s.cue==="award")).toBe(false);
  model.matches[1].place=3;
  model.matches.push({place:2},{place:1},{place:1});
  const entries=cupCinematics(model);
  expect(entries.filter(s=>s.cue==="award").map(s=>s.id)).toEqual(["travel-1"]);
  expect(entries.at(-1)).toMatchObject({id:"travel-4",cue:"refreshments"});
  expect(cupShots("travel",{levelId:"backrooms",retry:true}).map(s=>s.id)).toEqual(["arrival"]);
});

it("holds the current shot for longer speech without changing the next cue",async()=>{
  const shots=cupShots("award",{});
  vi.stubGlobal("fetch",async()=>({ok:true,arrayBuffer:async()=>4.5}));
  try{
    await prepareCupVoices(shots,new AbortController().signal);
    expect(shots[2].duration).toBeCloseTo(4.77);
    expect(shots[3].startSec).toBe(8);
    expect(cupShots("award",{})[2].duration).toBe(3);
  }finally{vi.unstubAllGlobals();}
});
