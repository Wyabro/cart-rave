import {it,expect} from "vitest";
import {directLift} from "../../src/ui/liftDirection.js";
import {buildElevatorTimeline} from "../../src/ui/cupElevatorShots.js";
import {cupShots} from "../../src/ui/cupShots.js";
import {focusMark} from "../../src/levels/cinematicLens.js";

it.each([false,true])("seeks the live lift in either direction, steady %s",reducedMotion=>{
  const sequence=buildElevatorTimeline({reducedMotion});
  const stage=directLift(sequence);
  const shots=cupShots("travel",{levelId:"rooftop",reducedMotion});
  const times=shots.flatMap(s=>[s.startSec,s.startSec+s.duration-.001]);
  const frames=times.map(stage.renderAt);
  for(const frame of frames.reverse()){
    expect(stage.renderAt(frame.t)).toEqual(frame);
    const fresh=directLift(sequence);
    expect(fresh.renderAt(frame.t)).toEqual(frame);
    fresh.dispose();
  }
  for(let i=0;i<828;i++){
    const frame=stage.renderAt(i/30);
    const mark=focusMark("lift",frame);
    if(mark)expect(mark[0]).toBeGreaterThan(mark[1]);
    if(reducedMotion)expect(frame.elevator.lightning).toBe(0);
  }
  stage.dispose();
});

it("times the HELP switch, copied glasses, Karen pressing CLOSE before the doors move",()=>{
  const stage=directLift(buildElevatorTimeline());
  const at=stage.renderAt;
  expect(at(5.31).elevator.emergencyLit).toBe(false);
  expect(at(5.41).press).toBe(.38);
  expect(at(5.41).elevator.emergencyLit).toBe(true);
  expect(at(11.8).player).toBe(at(12.36).copy);
  expect(at(11.8).copy).toBe(0);
  for(const t of [11.86,11.98,12.09,12.21])
    expect(at(t).player).toBeCloseTo(at(t+.56).copy,5);
  expect(at(11.98).player).toBeLessThan(at(12.09).player);
  expect(at(14).look).toBe(.48);
  expect(at(19.6).elevator.doorOpen).toBe(1);
  expect(at(19.08).realization).toBe(0);
  expect(at(19.6).realization).toBeCloseTo(.48);
  expect(at(20.2).realization).toBe(1);
  expect(at(20.6).shut).toBe(0);
  expect(at(21.1).shut).toBe(.38);
  expect(at(21.8).shut).toBe(0);
  expect(at(21.8).elevator.doorOpen).toBeLessThan(1);
  expect(at(21.1).close).toBe(1);
  expect(at(21.1).elevator.doorOpen).toBe(1);
  expect(at(22.61).elevator.doorOpen).toBe(0);
  expect(at(25).roof).toBe(true);
  stage.dispose();
});

it("goes straight to the roof for a retry with flashes off",()=>{
  const stage=directLift(buildElevatorTimeline({replay:true,impactFlashesEnabled:false}));
  expect(stage.renderAt(.25)).toMatchObject({roof:true,id:"rooftop_title",elevator:{lightning:0}});
  expect(stage.renderAt(3).t).toBe(1.6);
  stage.dispose();
});

it.each([false,true])("holds the captive's reaction after the doors clear, steady %s",reducedMotion=>{
  const stage=directLift(buildElevatorTimeline({reducedMotion}));
  const at=stage.renderAt;
  const reveal=at(19.25);
  expect(reveal.elevator.doorOpen).toBe(1);
  expect(reveal.camera[6]).toBeLessThan(at(19.2).camera[6]);
  expect(reveal.realization).toBeLessThan(.48);
  expect(at(20.22).realization).toBe(1);
  expect(at(20.22).camera).toEqual(reveal.camera);
  expect(at(20.3).camera).not.toEqual(reveal.camera);
  expect(at(19.25)).toEqual(reveal);
  stage.dispose();
});
