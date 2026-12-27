// @vitest-environment happy-dom
import {expect,it,vi} from "vitest";
import {readFileSync} from "node:fs";
import {directPrinciple,principleBeats,principleLines,samplePrinciple} from "../../src/ui/principleShots.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";
import {cupCinematics} from "../../src/ui/cupCinematics.js";

vi.mock("howler",()=>({Howler:{ctx:{state:"running",decodeAudioData:async duration=>({duration})}}}));

it("keeps the six recording IDs, words and boundaries",()=>{
  const script=readFileSync("docs/planning/produce-problems-screenplay.md","utf8");
  let time=0;
  for(const beat of principleBeats){
    expect(beat.startSec).toBe(time);
    expect(samplePrinciple(time).id).toBe(beat.id);
    time+=beat.duration;
    expect(samplePrinciple(time-.00001).id).toBe(beat.id);
    if(beat.line){
      expect(script).toContain("| "+beat.line+" |");
      expect(script).toContain("“"+principleLines[beat.line]+"”");
    }
  }
  expect(time).toBe(20);
  expect(Object.keys(principleLines)).toHaveLength(6);
  expect(samplePrinciple(time).id).toBe("apology");
});
it.each([false,true])("seeks every cut without previous frame state, steady %s",steady=>{
  const stage=directPrinciple(steady);
  const times=[0,.51,2.61,3,4.5,6,7,7.38,9,10,14.52,15,17,17.45,17.55,18.32,20];
  const states=times.map(stage.renderAt);
  for(const state of states.reverse()){
    const fresh=directPrinciple(steady);
    expect(fresh.renderAt(state.t)).toEqual(state);
    expect(stage.renderAt(state.t)).toEqual(state);
    expect(stage.renderAt(state.t)).toEqual(state);
    fresh.dispose();
  }
  stage.dispose();
});
it("waits for bumper contact before Dennis moves",()=>{
  const stage=directPrinciple();
  for(let i=0;i<=600;i++){
    const s=stage.renderAt(i/30);
    if(s.settle>0||s.rock!==0)expect(s.compression).toBeGreaterThan(0);
    expect(s.x+.98).toBeLessThanOrEqual(1.25+s.compression+.00001);
  }
  expect(stage.renderAt(20).settle).toBe(1);
  expect(stage.renderAt(18.2).rock).toBe(0);
  expect(stage.renderAt(17.81).rock).toBeLessThan(0);
  expect(stage.renderAt(17.59).rock).toBeGreaterThan(0);
  const steady=directPrinciple(true);
  expect(steady.renderAt(17.59).rock).toBe(0);
  expect(steady.renderAt(17.87).settle).toBe(1);
  steady.dispose();
  stage.dispose();
});
it("clears the player's basket on the crane and settles on Dennis before contact",()=>{
  const normal=directPrinciple(),locked=directPrinciple(true);
  try{
    for(let frame=64;frame<114;frame++){
      const [,y,z]=normal.renderAt(frame/30).camera;
      if(z>=2.05)expect(y).toBeGreaterThan(2.2);
    }
    expect(normal.renderAt(16.63).camera).toEqual(normal.renderAt(16.99).camera);
    expect(normal.renderAt(16.63).camera[5]).toBeGreaterThan(normal.renderAt(15).camera[5]);
    expect(locked.renderAt(15).camera).toEqual(locked.renderAt(16.99).camera);
    expect(locked.renderAt(9).camera).toEqual(locked.renderAt(14.5).camera);
  }finally{normal.dispose();locked.dispose();}
});
it("unlocks the replay after Match 1 and keeps the short retry",()=>{
  const model={rows:[],matches:[{place:null,mode:"Classic"}]};
  expect(cupCinematics(model).some(s=>s.cue==="principle")).toBe(false);
  model.matches[0].place=2;
  expect(cupCinematics(model).at(-1)).toMatchObject({id:"travel-0",cue:"principle"});
  expect(cupShots("travel",{levelId:"backrooms",retry:true}).map(s=>s.id)).toEqual(["arrival"]);
});
it("holds a long speech without changing the next picture mark",async()=>{
  const shots=cupShots("principle",{});
  vi.stubGlobal("fetch",async url=>({ok:true,arrayBuffer:async()=>url.endsWith("GARY_01.opus")?7:.3}));
  try{
    await prepareCupVoices(shots,new AbortController().signal);
    expect(shots[5].duration).toBeCloseTo(7.27);
    expect(shots[6].startSec).toBe(15);
    expect(cupShots("principle",{})[5].duration).toBe(6);
  }finally{vi.unstubAllGlobals();}
});
