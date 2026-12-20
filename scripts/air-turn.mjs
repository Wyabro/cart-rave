// Solo-only Vite prototype. No production import or multiplayer changes.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

function controls(cart, axis) {
  const trial = window.turnTrial;
  if (!trial) return axis;
  const step = trial.rows.length;
  const body = cart.body;
  const p = body.translation(), q = body.rotation(), vel = body.linvel();
  const yaw = Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.y*q.y+q.x*q.x))*180/Math.PI;
  const turn = step >= 34 && step < 66 ? 0.58 : 0;
  trial.rows.push({step,ms:performance.now()-trial.start,x:p.x,y:p.y,z:p.z,yaw,
    speed:Math.hypot(vel.x,vel.z),turn,air:!!cart.hopAirborne,mix:cart.driftMix||0});
  if (step===27 && trial.name!=="ground") {
    for (const type of ["keydown","keyup"])
      document.body.dispatchEvent(new KeyboardEvent(type,{code:"Space",bubbles:true}));
  }
  return { ...axis, forward:step<107 ? 1 : 0, turn, boostHeld:false };
}

export function prototype(code) {
  function change(from,to) {
    assert.equal(code.split(from).length,2,from);
    code=code.replace(from,to);
  }
  change("axis = getAxis();", "axis = ("+controls+")(localCart, getAxis());");
  // Disable the takeoff dodge for the prototype, even if already turning.
  change("if (canSlide && !cart.driftMix", 'if (window.turnTrial?.name !== "hop" && canSlide && !cart.driftMix');
  change("if (axis.turn !== 0 || pivot) {", `const airTurn = window.turnTrial?.name === "hop" && cart.hopAwaitingLand
    && cart.hopAirborne && pos.y > CONFIG.fall.yThreshold && !cart.pendingRam;
  if (axis.turn !== 0 || pivot || airTurn) {`);
  // Contact friction normally resists yaw. Compensate for its loss in flight.
  // Keep steering torque active at neutral so letting go also stops the turn.
  change("const desiredYawRate = axis.turn", `if (airTurn) steering = 1.5 * 0.74;
    const desiredYawRate = axis.turn`);
  change("axis.turn === 0 ? pivot * 0.35", "axis.turn === 0 && !airTurn ? pivot * 0.35");
  return code;
}

export async function compare(page,dir) {
  for (const name of ["baseline","ground","hop"]) {
    await page.evaluate(()=>{window.turnTrial=null;window.drive.reset(1);});
    await page.waitForTimeout(1600);
    await page.evaluate(()=>window.drive.record(true));
    await page.waitForTimeout(300);
    await page.evaluate(name=>{window.turnTrial={name,rows:[],start:performance.now()};},name);
    await page.waitForFunction(()=>window.turnTrial.rows.length>=156);
    const rows=await page.evaluate(()=>window.turnTrial.rows.slice(0,156));
    const data=await page.evaluate(()=>window.stopDriveAudio());
    writeFileSync(dir+"/"+name+".webm",Buffer.from(data,"base64"));
    writeFileSync(dir+"/"+name+".json",JSON.stringify(rows));
    console.log(name,rows.filter(r=>r.air).length,rows.filter(r=>[27,34,66,75,86,106,125].includes(r.step))
      .map(r=>[r.step,r.ms,r.yaw,r.speed,r.x,r.z].map(Math.round)));
  }
}
