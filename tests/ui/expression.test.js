// @vitest-environment happy-dom
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";
import {expect,it,vi} from "vitest";
import {beats,choreography,lines,sampleState} from "../../src/ui/expressionShots.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {readFileSync} from "node:fs";

vi.mock("howler",()=>({Howler:{ctx:{
  state:"running",decodeAudioData:async duration=>({duration}),
}}}));

it("holds a longer defense without changing the welcome mark",async()=>{
  const shots=cupShots("expression",{});
  vi.stubGlobal("fetch",async url=>({ok:true,arrayBuffer:async()=>url.endsWith("BR_KEVIN_01.opus")?3.1:.5}));
  try{
    await prepareCupVoices(shots,new AbortController().signal);
    expect(shots[1].duration).toBeCloseTo(3.37);
    expect(shots[2]).toMatchObject({id:"welcome",startSec:5,duration:3});
  }finally{vi.unstubAllGlobals();}
});

it("uses the five recording cues and the exact screenplay",()=>{
  const script=readFileSync("docs/planning/produce-problems-break-room.md","utf8");
  expect(Object.keys(lines)).toHaveLength(5);
  for(const [id,line] of Object.entries(lines)){
    expect(script).toContain("“"+line+"”");
    expect(script).toContain("| "+id+" |");
  }
  expect(cupShots("expression",{}).map(s=>s.line).filter(Boolean)).toEqual(Object.keys(lines));
});
it("keeps all ten beats and the last frame seekable",()=>{
  let end=0;
  for(const b of beats){
    expect(b.startSec).toBe(end);
    expect(sampleState(beats,end).id).toBe(b.id);
    end+=b.duration;
    expect(sampleState(beats,end-.00001).id).toBe(b.id);
  }
  expect(end).toBe(20);
  expect(sampleState(beats,end).id).toBe("coffee");
});
it.each([{}, {steady:true,reducedMotion:true}])("reproduces poses on every seek %o",options=>{
  const stage=choreography(options);
  const times=[0,2.5,3,4.9,5,5.52,6.5,7.5,8,9.75,10,11,11.84,12,13.5,14,15,18,19.75,20];
  const forward=times.map(stage.renderAt);
  for(const state of forward.reverse()){
    const fresh=choreography(options);
    expect(fresh.renderAt(state.t)).toEqual(state);
    expect(stage.renderAt(state.t)).toEqual(state);
    expect(stage.renderAt(state.t)).toEqual(state);
    fresh.dispose();
  }
  stage.dispose();
});
it("holds the welcome and lets Kevin copy the player a beat late",()=>{
  const {renderAt,dispose}=choreography({});
  expect(renderAt(4.9).eyes).toBeGreaterThan(0);
  expect(renderAt(4.76).yaw).toBe(1.57);
  for(const key of ["camera","entry","yaw","run"])expect(renderAt(5.52)[key]).toEqual(renderAt(7.5)[key]);
  expect(renderAt(12).entry).toBe(-renderAt(12).run);
  expect(renderAt(13).tilt).toBeGreaterThan(0);
  expect(renderAt(13).copy).toBe(0);
  expect(renderAt(13.55).copy).toBe(renderAt(13.55).tilt);
  dispose();
});

it("holds the paperwork, doorway and coffee inserts steady when requested",()=>{
  for(const options of [{},{steady:true},{reducedMotion:true}]){
    const {renderAt,dispose}=choreography(options);
    try{
      for(const [start,end] of [[1.06,2.9],[8,9.9],[18.78,19.9]]){
        const a=renderAt(start).camera,b=renderAt(end).camera;
        if(options.steady||options.reducedMotion)expect(b).toEqual(a);
        else expect(b).not.toEqual(a);
      }
      expect(renderAt(2.9).form).toBe(options.steady||options.reducedMotion?0:1);
    }finally{dispose();}
  }
});

it("turns a fresh sheet twice and gives the straw time to spring back",()=>{
  const {renderAt,dispose}=choreography({});
  try{
    expect(renderAt(8).page).toBe(0);
    expect(renderAt(9).page).toBe(1);
    expect(renderAt(18.68).page).toBe(2);
    expect(renderAt(18.55).tug).toBeLessThan(0);
    expect(renderAt(19.68).tug).toBeGreaterThan(renderAt(18.3).tug);
    expect(renderAt(18.9).tug).toBe(0);
  }finally{dispose();}
});

it.each([{}, {steady:true}, {reducedMotion:true}])("keeps the doorway axis through the former jump cuts %o",options=>{
  const {renderAt,dispose}=choreography(options);
  try{
    for(const t of [1.06,5.52,8,10,14,18.78]){
      const a=renderAt(t-.001).camera,b=renderAt(t+.001).camera;
      a.forEach((value,i)=>expect(Math.abs(value-b[i])).toBeLessThan(.01));
    }
    for(let t=3;t<18;t+=.1)expect(renderAt(t).camera[2]).toBeGreaterThan(0);
    expect(renderAt(12.9).camera).toEqual(renderAt(14.7).camera);
  }finally{dispose();}
});
