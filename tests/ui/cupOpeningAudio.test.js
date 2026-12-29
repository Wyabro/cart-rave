// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { cupShots } from "../../src/ui/cupShots.js";
import { Howler } from "howler";
import { createCupSceneSound, prepareCupVoices } from "../../src/ui/cupSceneSound.js";
import { openingFrame } from "../../src/levels/opening-continuity.js";

vi.mock("howler",()=>({Howler:{ctx:{
  state:"running",
  decodeAudioData:async duration=>({duration}),
}}}));
afterEach(()=>vi.unstubAllGlobals());

it("holds a long replacement take without shifting the next tape mark",async()=>{
  const shots=cupShots("opening",{});
  vi.stubGlobal("fetch",vi.fn(async url=>({
    ok:true,arrayBuffer:async()=>url.endsWith("VHS_001.opus")?8.4:3,
  })));
  await prepareCupVoices(shots,new AbortController().signal);
  const family=shots.find(s=>s.id==="family");
  expect(family.duration).toBeCloseTo(8.67);
  expect(family.pictureDuration).toBe(7);
  expect(openingFrame(family.id,8).t).toBeLessThan(25);
  expect(shots.find(s=>s.id==="transfer")).toMatchObject({duration:6,tape:10,pictureDuration:6});
  expect(shots.find(s=>s.id==="offer")).toMatchObject({duration:7,tape:20,pictureDuration:7});
});

it("plays the closing door argument on the voice bus and seeks both stems after a pause",async()=>{
  const shots=cupShots("opening",{});
  const sources=[], buses=[];
  const ctx=Howler.ctx;
  const automate=()=>({ setTargetAtTime:vi.fn(),setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn() });
  Object.assign(ctx,{
    currentTime:10,
    createGain:()=>{
      const node={gain:automate(),connect:vi.fn()};
      buses.push(node);
      return node;
    },
    createBufferSource:()=>{
      const node={start:vi.fn(),stop:vi.fn(),connect:vi.fn()};
      sources.push(node);
      return node;
    },
  });
  vi.stubGlobal("fetch",vi.fn(async url=>({
    ok:true,arrayBuffer:async()=>url.includes("effects")?75:url.includes("PP-room")?38:url.includes("hall")?1.35:3,
  })));
  await prepareCupVoices(shots,new AbortController().signal);
  expect(shots.reduce((sum,s)=>sum+s.duration,0)).toBe(75);
  const final=shots.at(-1);
  const mix=createCupSceneSound();
  mix.cue(final.id,2,final);
  const [,voice,music,effects]=buses;
  expect(sources).toHaveLength(3);
  for(const [i,bus,at] of [[0,effects,74],[1,music,29],[2,voice,.35]]){
    const envelope=sources[i].connect.mock.calls[0][0];
    const output=bus===music ? envelope.connect.mock.calls[0][0] : envelope;
    expect(output.connect).toHaveBeenCalledWith(bus);
    expect(sources[i].start.mock.calls[0][1]).toBeCloseTo(at);
    expect(sources[i].stop).toHaveBeenCalledWith(11);
  }
  mix.stop();
});
