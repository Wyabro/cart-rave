// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { cupShots } from "../../src/ui/cupShots.js";
import { sampleState, openingTimeline, footprint, OPENING_LENGTH } from "../../src/ui/cupOpeningShots.js";

const seek = t => sampleState(openingTimeline,t);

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
