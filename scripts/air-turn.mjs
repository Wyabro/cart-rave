// Stage the same Solo inputs in the real game. Never replace physics in the recorder.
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

export function instrument(code) {
  const input = "axis = getAxis();";
  assert.equal(code.split(input).length,2);
  return code.replace(input, "axis = ("+controls+")(localCart, getAxis());");
}

export async function compare(page,dir,trial=false) {
  for (const name of trial ? ["ground","hop","fifty","plain"] : ["ground","hop"]) {
    if (name==="fifty" || name==="plain") await page.keyboard.press("j");
    if (name==="plain") await page.keyboard.press("k");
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
