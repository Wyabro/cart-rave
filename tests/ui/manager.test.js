// @vitest-environment happy-dom
import {describe,it,expect,vi} from "vitest";
import {directManager,managerBeats} from "../../src/ui/managerShots.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {cupCinematics} from "../../src/ui/cupCinematics.js";
import {prepareCupVoices} from "../../src/ui/cupSceneSound.js";
import {readFileSync} from "node:fs";

vi.mock("howler",()=>({Howler:{ctx:{state:"running",decodeAudioData:async duration=>({duration})}}}));

describe("Acting Manager",()=>{
  it("locks the camera during each steady insert, including Gary's rise",()=>{
    const steady=directManager(true),live=directManager();
    try{
      for(const [inPoint,outPoint] of [[.3,2.63],[5.9,9.82],[14.2,15.74],[19.63,21.99],
        [22.4,23.6],[24.99,27.19],[35.87,37.2]]){
        expect(steady.renderAt(inPoint).camera).toEqual(steady.renderAt(outPoint).camera);
        expect(live.renderAt(inPoint).camera).not.toEqual(live.renderAt(outPoint).camera);
      }
      // The closing clock cut is motivated by his turn in both versions.
      for(const stage of [steady,live]){
        const look=stage.renderAt(17.63),dial=stage.renderAt(17.8);
        expect(look.clock).toBe(1);
        expect(dial.camera).not.toEqual(look.camera);
        expect(dial.camera).toEqual(stage.renderAt(19.37).camera);
      }
    }finally{steady.dispose();live.dispose();}
  });
  it.each([false,true])("seeks all cuts and prop holds directly and in reverse, steady %s",steady=>{
    const m=directManager(steady);
    const times=managerBeats().flatMap(b=>[b.startSec,b.startSec+.12,b.startSec+b.duration-.001]);
    const samples=times.concat([24.37,29.86,31.92,32.84,34.71,36.97,37.35]).map(m.renderAt);
    for(const sample of samples.reverse()){
      const fresh=directManager(steady);
      expect(fresh.renderAt(sample.t)).toEqual(sample);
      expect(m.renderAt(sample.t)).toEqual(sample);
      expect(m.renderAt(sample.t)).toEqual(sample);
      fresh.dispose();
    }
    expect(m.renderAt(24.37)).toMatchObject({roll:1,read:1});
    expect(m.renderAt(29.86)).toMatchObject({print:1,badge:0});
    expect(m.renderAt(31.92)).toMatchObject({badge:1,photo:0});
    expect(m.renderAt(34.71)).toMatchObject({photo:1,file:0});
    expect(m.renderAt(37.35).file).toBe(1);
    m.dispose();
  });
  it("keeps every script line and each phase independent",()=>{
    const script=readFileSync("docs/planning/produce-problems-screenplay.md","utf8");
    const cuts=managerBeats();
    for(const phase of [1,2,3]){
      expect(cupShots("gary",{phase,retry:true})).toMatchObject([
        {line:"GARY_009",duration:2.95,title:"GARY   /   PHASE "+phase}
      ]);
    }
    expect(cupShots("refrigeration",{phase:3})).toEqual([cuts[0]]);
    expect(cupShots("victory",{}).reduce((t,b)=>t+b.duration,0)).toBe(15);
    for(const [i,b] of cuts.entries()){
      if(b.line)expect(script).toContain(b.line);
      if(i)expect(b.startSec).toBeCloseTo(cuts[i-1].startSec+cuts[i-1].duration);
    }
  });
  it("lets Gary glance, brace, nod and recover within the existing retry cut",()=>{
    const motion=directManager(),steady=directManager(true);
    try{
      const approach=motion.renderAt(20.2);
      expect(approach).toMatchObject({id:"manager",advance:1,appraise:1,brace:1});
      expect(approach.glance).toBeLessThan(0);
      expect(approach.toe).toBeGreaterThan(0);
      expect(steady.renderAt(20.2)).toMatchObject({glance:approach.glance,toe:0});
      expect(motion.renderAt(21.1).pitch).toBeLessThan(0);
      const rest=motion.renderAt(22.34);
      expect([rest.pitch,rest.toe,rest.glance].every(n=>n===0)).toBe(true);
    }finally{motion.dispose();steady.dispose();}
  });
  it("finishes the check mark, clock ticks and replacement badge on their own cues",()=>{
    const m=directManager();
    try{
      expect(m.renderAt(11.2).mark).toBeCloseTo(.4);
      expect(m.renderAt(11.8)).toMatchObject({mark:1,give:0});
      expect([16.6,17,18,19].map(t=>m.renderAt(t).tick)).toEqual([0,1,2,3]);
      expect(m.renderAt(31.37).swing).toBeLessThan(0);
      expect(m.renderAt(31.47).swing).toBeGreaterThan(0);
      expect(m.renderAt(31.8)).toMatchObject({swing:0,badge:1});
    }finally{m.dispose();}
  });
  it.each([[1,"inspection",4.9],[2,"checklist",3],[4,"checklist",3],[5,"shutter",3],[9,"shutter",3],[10,"closing",3],[33,"closing",3]])("selects loss %i", (losses,id,duration)=>{
    expect(cupShots("loss",{losses})).toMatchObject([{id,duration}]);
  });
  it("unlocks replays from the existing save and keeps the latest dismissal",()=>{
    const gary={starts:1,phase:1,wins:0,losses:0};
    const rows=()=>cupCinematics({rows:[],matches:[],gary});
    expect(rows().at(-1).cue).toBe("gary");
    gary.phase=3;
    expect(rows().at(-1).cue).toBe("refrigeration");
    gary.losses=6;
    expect(rows().at(-1).context.losses).toBe(6);
    gary.wins=1;gary.phase=1;
    expect(rows().slice(-4).map(s=>s.cue)).toEqual(["refrigeration","loss","victory","late"]);
  });
  it("holds the picture for a long take without shifting the printer cue",async()=>{
    vi.stubGlobal("fetch",async()=>({ok:true,arrayBuffer:async()=>4}));
    try{
      const shots=cupShots("victory",{});
      await prepareCupVoices(shots,new AbortController().signal);
      expect(shots[1].duration).toBeCloseTo(4.78);
      expect(shots[1].pictureDuration).toBe(2.45);
      expect(shots[2].startSec).toBeCloseTo(27.35);
      expect(cupShots("victory",{})[1].duration).toBe(2.45);
    }finally{vi.unstubAllGlobals();}
  });
});
