// Only the dedicated Vite server loads this module.
const nested = new Set(["centerRecovery","pendingRam","spawn","aiTarget","aiPersonality","aiPersonalityBase","_preStepLinvel"]);
export function state(cart) {
  const out = {};
  for (const k in cart) {
    const v = cart[k];
    if (typeof v === "number" || typeof v === "string" || typeof v === "boolean" || v === null)
      out[k] = v;
    else if (nested.has(k) && v) out[k] = JSON.parse(JSON.stringify(v));
  }
  return out;
}
export function changes(before, after) {
  const out = {};
  for (const k in after) {
    if (after[k] === before[k]) continue;
    if (nested.has(k) && JSON.stringify(after[k]) === JSON.stringify(before[k])) continue;
    out[k] = after[k];
  }
  return out;
}
const fields = "x y z qx qy qz qw vx vy vz wx wy wz".split(" ");
export function pose({body}) {
  const p=body.translation(), q=body.rotation(), v=body.linvel(), w=body.angvel();
  return [p.x,p.y,p.z,q.x,q.y,q.z,q.w,v.x,v.y,v.z,w.x,w.y,w.z];
}
export function check(step,slot,expected,actual) {
  for(let i=0;i<fields.length;i++) {
    if(expected[i]!==actual[i] || !Number.isFinite(actual[i]))
      throw Error(`Step ${step} cart ${slot} ${fields[i]} expected ${expected[i]} got ${actual[i]}`);
  }
}
export const methods=["setTranslation","setRotation","setLinvel","setAngvel","setEnabled","applyImpulse","applyTorqueImpulse","wakeUp","sleep","setGravityScale","setBodyType","setLinearDamping","setAngularDamping","setAdditionalMassProperties"];
export function encode(k,v) {
  return typeof v==="number" && !Number.isFinite(v) ? {$number:String(v)} : v;
}
export function decode(k,v) {
  if(["__proto__","prototype","constructor"].includes(k)) throw Error("Unsafe replay key");
  return v && typeof v==="object" && Object.hasOwn(v,"$number") ? Number(v.$number) : v;
}
