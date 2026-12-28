import {expect,it} from "vitest";
import {linePitch,receiptPoint} from "../../src/levels/opening-equipment.js";
import {sampleMotion} from "../../src/ui/cupOpeningShots.js";

it("feeds continuous stock past a fixed slot without stretching the type",()=>{
  for(const n of [1,3,6,6.2,7]){
    const bottom=receiptPoint(.5,0,n);
    expect(bottom[1]).toBeCloseTo(.562);
    expect(receiptPoint(.5,.5/n,n)[1]-bottom[1]).toBeCloseTo(.5*linePitch);
    const edge=receiptPoint(.5,1,n);
    expect(edge[2]).toBeGreaterThan(receiptPoint(.5,1-.5/n,n)[2]);
    expect(edge[1]).toBeLessThan(1.76);
  }
});

it("returns the leading edge to the same position after reverse seeks and the false feed",()=>{
  const tip=t=>receiptPoint(.5,1,sampleMotion(t).feed);
  const last=tip(53);
  expect(tip(50.9)[1]).toBeGreaterThan(tip(50.5)[1]);
  expect(tip(50.9)[1]).toBeLessThan(last[1]);
  expect(tip(53)).toEqual(last);
});
