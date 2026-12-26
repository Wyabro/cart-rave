// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { cupLines, cupShots } from "../../src/ui/cupShots.js";
import { sampleMotion, sampleState, openingTimeline, footprint, OPENING_LENGTH } from "../../src/ui/cupOpeningShots.js";
import { frameOpening } from "../../src/levels/opening-camera.js";
import { createOpeningDecision } from "../../src/levels/opening-decision.js";
import { Group } from "three";

const seek = t => sampleState(openingTimeline,t);

it("names the competition in the training tape offer", () => {
  const offer = cupShots("opening", {}).find(shot => shot.id === "offer");
  expect(cupLines[offer.line]).toContain("the Cart Clash Cup");
});

it("keeps the cut, line windows and two tape sections in sync with the playable opening", () => {
  const shots = cupShots("opening",{});
  expect(openingTimeline).toHaveLength(shots.length);
  let clock = 0;
  for (const [i,shot] of shots.entries()) {
    const beat = openingTimeline[i];
    expect(beat).toMatchObject({ id:shot.id, startSec:clock, duration:shot.duration,
      lineId:shot.line||null, lineAt:shot.line?shot.at:null, tape:shot.tape??null });
    expect(seek(clock).beat).toBe(beat);
    clock += shot.duration;
    expect(seek(clock-.001).beat).toBe(beat);
  }
  expect(clock).toBe(75);
  expect(seek(OPENING_LENGTH).beat.id).toBe("confirmed");
  for(const t of [-1,NaN,Infinity,75.01]) expect(()=>seek(t)).toThrow(RangeError);
});

it("recovers the same marks in any order, including both inserts inside longer beats", () => {
  const samples = [0,6.25,9,11.45,20,28.5,31,44.25,49,51,53.6,55,68,70.75,75];
  const first=samples.map(seek);
  expect(samples.toReversed().map(seek)).toEqual(first.toReversed());
  expect(seek(9).target).toEqual(seek(9).sun);
  expect(seek(53.6).eye).toEqual(seek(49).eye);
  expect(seek(28.5).forklift).toBe(true);
  expect(seek(31).load).toBeNull();
  expect(seek(35).tapeSec).toBeNull();
  expect(seek(55).tapeSec).toBe(20);
  expect(seek(44.25).rows).toBe(6);
  expect(seek(52).rows).toBe(7);
});

it("catches the paper under one front wheel and centers the opposite wheel on the button", () => {
  const {trackHalf,frontAxle}=footprint;
  const lobby=seek(6.25);
  const wheelX=lobby.position[0]+trackHalf;
  expect(Math.abs(wheelX-lobby.brochure[0])).toBeLessThan(.56);
  expect(lobby.position[2]+frontAxle).toBeCloseTo(lobby.brochure[2]);
  const staff=seek(70.5);
  expect(staff.yaw).toBe(Math.PI/2);
  expect(staff.position[0]+frontAxle).toBeCloseTo(staff.button[0]);
  expect(staff.position[2]+trackHalf).toBeCloseTo(staff.button[2]);
  expect(seek(70.49).pressed).toBe(false);
  expect(staff.pressed).toBe(true);
});

it("holds the lifted row, removes it, then repeats the portrait", () => {
  expect(sampleMotion(23.25).photo).toBe(true);
  expect(sampleMotion(25).photo).toBe(false);
  expect(sampleMotion(27.9).load).toEqual(sampleMotion(28.23).load);
  expect(sampleMotion(28.5).load[0]).toBeGreaterThan(0);
  expect(sampleMotion(31).load).toBeNull();
  expect(sampleMotion(32.25).photo).toBe(true);
});

it("lets the printer interrupt the departure and delays the final line until the return", () => {
  expect(sampleMotion(44).reaction).toBe(false);
  expect(sampleMotion(45).reaction).toBe(true);
  expect(sampleMotion(48.5).toe).toBeCloseTo(.61);
  expect(sampleMotion(50.5).position[0]).toBeGreaterThan(2);
  expect(sampleMotion(50.9).reaction).toBe(false);
  expect(sampleMotion(50.9).feed).toBeCloseTo(6.2);
  expect(sampleMotion(51.58).position).toEqual(sampleMotion(48.5).position);
  expect(sampleMotion(51.58).pitch).toBeGreaterThan(0);
  expect(sampleMotion(52.1).feed).toBe(7);
  expect(sampleMotion(54.5).slump).toBe(1);
});

it("lets the smile falter twice, with a recovery and a delayed suspension dip", () => {
  const fall=t=>sampleMotion(t).slump;
  expect(fall(45.18)).toBe(0);
  expect(fall(45.67)).toBeCloseTo(.5);
  expect(fall(45.84)).toBeLessThan(fall(45.67));
  expect(fall(46.68)).toBe(1);
  expect(sampleMotion(46.77).lift).toBeLessThan(sampleMotion(46.35).lift);
  expect(fall(51.48)).toBe(0);
  expect(fall(54.06)).toBeCloseTo(.48);
  expect(fall(54.5)).toBe(1);
  // Follow the live cart back from its last frame before the 55 s tape cut.
  for(let i=55*24-1;i>45*24;i--){
    expect(Math.abs(fall(i/24)-fall((i-1)/24))).toBeLessThan(.15);
  }
});

it("stops short of the rim and holds before pushing the switch", () => {
  expect(sampleMotion(68.92).position).toEqual(sampleMotion(70).position);
  expect(sampleMotion(70).press).toBe(0);
  const stop=sampleMotion(71);
  expect(stop.press).toBe(1);
  expect(stop.position[0]+footprint.frontAxle).toBeCloseTo(stop.button[0]);
  expect(stop.position[2]+footprint.trackHalf).toBeCloseTo(stop.button[2]);
  expect(sampleMotion(74.9).cassette).toBe(1);
});

it("reflects the offer, looks down at the leaflet, then steadies the caster before the roll", () => {
  const decision=createOpeningDecision(new Group(),null,false);
  const marks=[52,62.1,62.5,63.2,64.4,65.2,66,69,70,72];
  const sample=t=>decision.apply(sampleMotion(t));
  const values=marks.map(sample);
  expect(marks.toReversed().map(sample)).toEqual(values.toReversed());
  expect(sample(62.5)).toBeGreaterThan(.9);
  expect(sample(64.4)).toBe(0);
  expect(sampleMotion(64.4).paperCut).toBe(true);
  expect(sampleMotion(65.64).reaction).toBe(true);
  expect(sampleMotion(69.08).steer).toBeCloseTo(sampleMotion(11.6).steer);
  const still=sampleMotion(69.54);
  expect(still).toMatchObject({steer:0,toe:0,press:0});
  expect(still.position).toEqual(sampleMotion(70).position);
  decision.dispose();
});

it("depresses the button only when the tread reaches it", () => {
  expect(sampleMotion(70.1).press).toBe(0);
  expect(sampleMotion(70.25).press).toBeGreaterThan(0);
  expect(sampleMotion(70.4).press).toBe(1);
  for(let i=0;i<24;i++){
    const s=sampleMotion(70+i/24);
    const dx=Math.max(0,s.position[0]+footprint.frontAxle-s.button[0]-.63);
    const height=s.button[1]+.06-.05*s.press;
    expect(Math.hypot(dx,footprint.radius-height)).toBeGreaterThan(footprint.radius-.005);
  }
});

it("holds confirmation through the eject and lands on the door before the fade", () => {
  const aim=(t,locked)=>{
    const s=sampleMotion(t);
    frameOpening(s,locked);
    return s.target;
  };
  expect(sampleMotion(73.28).cassette).toBe(0);
  expect(sampleMotion(73.8).cassette).toBe(1);
  for(const locked of [true,false]){
    expect(aim(73.81,locked)[0]).toBe(-1.5);
    expect(aim(74.55,locked)[0]).toBeCloseTo(-5.96);
    expect(aim(74.55,locked)).toEqual(aim(75,locked));
  }
  expect(aim(74,true)).toEqual(aim(74.55,true));
  expect(aim(74,false)).not.toEqual(aim(74.55,false));
});

it("keeps later standings, complaints, losses and imitation out of the first shift", async () => {
  const {openingFrame}=await import("../../src/levels/opening-continuity.js");
  for(const beat of openingTimeline){
    const fresh=openingFrame(beat.id,0);
    expect(fresh.t).toBe(beat.startSec);
    expect(openingFrame(beat.id,beat.duration).t).toBeLessThan(beat.startSec+beat.duration);
    for(let i=0;i<=5;i++){
      const history={rank:1+i%4,complaints:i,losses:i*2,phase:1+i%3,imitation:i};
      expect(openingFrame(beat.id,0,history)).toEqual(fresh);
      expect(openingFrame(beat.id,0,{...history,retry:true})).toBeNull();
      expect(openingFrame(beat.id,0,{...history,openingSeen:true})).toBeNull();
    }
  }
});
