// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { cupShots } from "../../src/ui/cupShots.js";
import { prepareCupVoices } from "../../src/ui/cupSceneSound.js";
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
