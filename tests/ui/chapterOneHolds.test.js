import {expect,it} from "vitest";
import {sampleMotion} from "../../src/ui/cupOpeningShots.js";
import {frameOpening} from "../../src/levels/opening-camera.js";
import {choreography} from "../../src/ui/expressionShots.js";
import {directPrinciple} from "../../src/ui/principleShots.js";
import {directAward} from "../../src/ui/awardShots.js";
import {directRoad} from "../../src/ui/roadShots.js";
import {directLift} from "../../src/ui/liftDirection.js";
import {buildElevatorTimeline} from "../../src/ui/cupElevatorShots.js";
import {directRefreshments} from "../../src/ui/refreshmentShots.js";
import {directDennis} from "../../src/ui/dennisShots.js";
import {directManager} from "../../src/ui/managerShots.js";
import {directLate} from "../../src/ui/lateShots.js";

it("lands the entrance move before the brochure reaches the caster",()=>{
  const a=sampleMotion(3.9),b=sampleMotion(4.48);
  frameOpening(a,false);
  frameOpening(b,false);
  expect(a.eye).toEqual(b.eye);
  expect(a.brochure).not.toEqual(b.brochure);
});

// Assert an actual camera hold while the subject completes the action.
// Manager inserts share an absolute master timeline, including on a retry.
it.each([
  ["Kevin copies the tilt",()=>choreography({}),12.94,13.53,"copy"],
  ["Gary notices Dennis",directPrinciple,13.7,14.49,"eyes"],
  ["Dennis gets the award",directAward,11.26,11.88,"finish"],
  ["Wayne checks the tally",directRoad,8.81,9.44,"eyes"],
  ["Wayne looks away from the closing lift",()=>directLift(buildElevatorTimeline()),24.12,24.82,"glance"],
  ["Kevin dips towards the empty cup",directRefreshments,7.53,7.99,"doubleTake"],
  ["Gary singles out the culprit",directDennis,12,12.62,"scan"],
  ["The freezer locks at full extension",directManager,3.56,5.4,"dolly"],
  ["Gary delivers his verdict",directManager,8.27,8.6,"verdict"],
  ["Gary looks up from the sticker",directManager,26.35,27.2,"confess"],
  ["Kevin checks the overtime clock",directLate,6.63,6.77,"look"],
])("%s without a camera drift",(_,make,start,end,key)=>{
  const director=make();
  try{
    const a=director.renderAt(start),b=director.renderAt(end);
    expect(a.camera).toEqual(b.camera);
    expect(director.renderAt(start)).toEqual(a);
    expect(director.renderAt(end)).toEqual(b);
    if(["finish","dolly","confess","look"].includes(key))expect(a[key]).toBe(1);
    else expect(a[key]).not.toEqual(b[key]);
  }finally{director.dispose()}
});
