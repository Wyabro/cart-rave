// Render-only motion for the local Solo steering comparison.
import { Vector3, Quaternion, MathUtils } from "three";

let stronger = true, animate = true, solo = false, badge, timer;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function show() {
  if (!badge) {
    badge = document.createElement("div");
    badge.role = "status";
    badge.style.cssText = "position:fixed;left:50%;top:17%;transform:translateX(-50%);background:#0b1021ed;color:white;border:1px solid #76eddf;border-radius:12px;padding:10px 18px;font:600 16px system-ui;z-index:2147483647;pointer-events:none;white-space:nowrap";
    document.body.append(badge);
  }
  badge.textContent = "J   Turn +" + (stronger ? 75 : 50) + "%     ·     K   Motion " +
    (reduced.matches ? "reduced" : animate ? "on" : "off");
  badge.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(()=>badge.hidden=true,2400);
}
window.addEventListener("keydown", e => {
  if (!solo || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
      e.target.closest?.("input,textarea,[contenteditable=true]")) return;
  if (e.code==="KeyJ") stronger = !stronger;
  else if (e.code==="KeyK") animate = !animate;
  else return;
  show();
});

export function trialMultiplier(mode) {
  const enabled = mode==="solo";
  if (enabled && !solo) show();
  solo = enabled;
  return enabled && stronger ? 1.75 : 1.5;
}

const q = new Quaternion(), p = new Vector3(), scale = new Vector3();
let mesh, body, hop, landed, last, bank, pitch;
function restore() {
  body.quaternion.copy(q);
  body.position.copy(p);
}
export function poseHop(cart, now) {
  if (!solo || !animate || reduced.matches || !cart?.mesh?.visible) {
    mesh = null;
    return;
  }
  const air = cart.hopAirborne && cart.hopAwaitingLand;
  if (mesh !== cart.mesh || hop !== cart.lastHopAtMs) {
    if (!air) return;
    mesh = cart.mesh;
    body = mesh.getObjectByName("RaveGltfBodyScale");
    hop = cart.lastHopAtMs;
    last = now;
    landed = null;
    bank = pitch = 0;
  }
  if (!body) return;
  if (!air) landed ??= now;
  const t = air ? 0 : (now-landed)/1000;
  if (t>0.38) return;
  const dt = MathUtils.clamp((now-last)/1000,0,0.05);
  last = now;
  const yaw = air ? cart.body.angvel().y : 0;
  const rise = air ? cart.body.linvel().y : 0;
  bank = MathUtils.damp(bank,MathUtils.clamp(yaw/4,-1,1)*0.115,air?15:21,dt);
  pitch = MathUtils.damp(pitch,MathUtils.clamp(rise/9,-0.55,1)*0.105,15,dt);
  const rebound = Math.sin(t*31)*Math.exp(-t*11);
  // The imported chassis faces local +X. Leave all caster pivots and the camera alone.
  q.copy(body.quaternion);
  p.copy(body.position);
  body.rotateX(-bank);
  body.rotateZ(pitch - rebound*0.036);
  body.position.y -= rebound*0.12/body.parent.getWorldScale(scale).y;
  return restore;
}
