// Only imported by the Solo study server. One treatment per drive.
import * as T from "three";
import { poweredExitReady } from "../src/physics/boost.js";
import { wheelSurfaceY } from "../src/contactShadows.js";
import { playSfx, registerSfx } from "../src/audioManager.js";
import ready from "../src/effects/drift-ready.wav";

const clamp = T.MathUtils.clamp;
const up = new T.Vector3(0, 1, 0);
const v = new T.Vector3(), d = new T.Vector3(), scale = new T.Vector3();
const fx = new T.Group();
const core = new T.SphereGeometry(1, 8, 6);
let state, seed;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function softMap(smoke) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < (smoke ? 32 : 1); i++) {
    const x = smoke ? 32 + rand()*64 : 64, y = smoke ? 32 + rand()*64 : 64;
    const g = ctx.createRadialGradient(x,y,0,x,y,smoke ? 10 + rand()*21 : 64);
    g.addColorStop(0, smoke ? "#ffffff55" : "#ffffffff");
    g.addColorStop(0.32, smoke ? "#ffffff32" : "#ffffff55");
    g.addColorStop(1, "#ffffff00");
    ctx.fillStyle = g;
    ctx.fillRect(0,0,128,128);
  }
  return new T.CanvasTexture(canvas);
}
seed = 123;
const haze = softMap(true), light = softMap(false);
const pool = {};
// Batch the hot cores. The study uses a maximum of six two-wheel bursts.
const lines = new T.InstancedMesh(core,new T.MeshBasicMaterial({
  transparent:true, depthWrite:false, toneMapped:false, blending:T.AdditiveBlending,
}),256);
lines.frustumCulled = false;
const transform = new T.Object3D(), tint = new T.Color();
function part(kind, color, opacity) {
  const key = kind + state.used[kind]++;
  let obj = pool[key];
  if (!obj) {
    const props = { transparent:true, depthWrite:false, toneMapped:false,
      blending:kind === "fog" ? T.NormalBlending : T.AdditiveBlending };
    obj = new T.Sprite(new T.SpriteMaterial({ ...props, map: kind === "fog" ? haze : light }));
    pool[key] = obj;
  }
  obj.material.color.setHex(color);
  obj.material.opacity = opacity;
  fx.add(obj);
  return obj;
}
function glow(p, size, color, opacity) {
  const obj = part("glow", color, opacity);
  obj.position.copy(p);
  obj.scale.setScalar(size);
}
function line(p, tangent, length, width, color, opacity) {
  if (lines.count >= lines.instanceMatrix.count) return;
  const obj = transform;
  obj.position.copy(p).addScaledVector(tangent, -length/2);
  obj.quaternion.setFromUnitVectors(up, tangent);
  obj.scale.set(width, length/2, width);
  obj.updateMatrix();
  lines.setMatrixAt(lines.count,obj.matrix);
  lines.setColorAt(lines.count++,tint.setHex(color).multiplyScalar(opacity));
}
function scrape(p, now, side) {
  for (let i=0; i<15; i++) {
    const a = side * (1 + rand()*6);
    state.drops.push({p:p.clone(), t:now, x:a, y:1.2+rand()*3.7, z:rand()*7-3,
      life:0.19+rand()*0.31, width:0.009+rand()*0.015});
  }
}
function scatter(now) {
  for (const b of state.drops) {
    const t = (now-b.t)/1000;
    if (t >= b.life) continue;
    const f = t/b.life;
    const hit = 2*b.y/32;
    const u = t < hit ? t : t-hit;
    const vy = t < hit ? b.y : b.y*0.47;
    v.copy(b.p);
    v.x += b.x*t;
    v.z += b.z*t;
    v.y += Math.max(0, u*(vy-16*u));
    d.set(b.x, v.y > b.p.y ? vy-32*u : 0, b.z).normalize();
    line(v,d,0.05+(1-f)*0.28,b.width, f<0.28 ? 0xffecad : 0xff7126,1-f*f);
    if (f<0.36 && b.width>0.018) glow(v,0.27,0xff6417,0.76*(1-f));
  }
  for (const b of state.smoke) {
    const t = (now-b.t)/610;
    if (t>=1) continue;
    const fog = part("fog",0xbbc6d0,0.33*Math.sin(Math.PI*t));
    fog.position.copy(b.p);
    fog.position.y += 0.15 + 0.38*t;
    fog.position.x += b.side*0.58*t;
    fog.material.rotation = b.side*t;
    fog.scale.setScalar(0.6+1.8*t);
  }
}
function release(p, index, t, rotation) {
  const path = state.paths[index];
  if (t < 310 && (!path.length || t-path[0].t >= 8)) path.unshift({ p:p.clone(), t });
  const fade = clamp((520-t)/210,0,1);
  for (let i=1; i<path.length; i++) {
    const age = (t-path[i].t)/180;
    if (age>1) break;
    d.subVectors(path[i-1].p,path[i].p);
    const len = d.length();
    if (len<0.001 || len>3) continue;
    d.normalize();
    line(path[i-1].p,d,len*1.4,0.055*(1-age),0xffefb8,fade*(1-age));
    line(path[i-1].p,d,len*1.5,0.135*(1-age),0xff720c,0.46*fade*(1-age));
  }
  if (t>210) return;
  const k = 1-t/210;
  glow(p,1.6*k,0xff8524,k);
  for(let j=0;j<6;j++){
    d.set((rand()-0.5)*0.55,rand()*0.27,1).normalize().applyQuaternion(rotation);
    v.copy(p).addScaledVector(d,(1-k)*1.4);
    d.negate();
    line(v,d,(0.5+rand()*1.6)*k,0.033*k,0xffbf60,k);
  }
}
registerSfx("driftReady",ready);
export function beginDriftFeedback(cart, camera, color, now, chargeMs, reduced) {
  const run = window.study;
  if (!run || reduced || !cart?.mesh?.visible) return;
  const mesh = cart.mesh;
  if (state?.run !== run) {
    seed = 381;
    const body = mesh.getObjectByName("RaveGltfBodyScale");
    const wheels = (mesh.userData.cartVisual?.casters ?? []).map(c => {
      const pivot = c.swivelPivot;
      const local = mesh.worldToLocal(c.rollPivot.getWorldPosition(new T.Vector3()));
      return {pivot, hub:c.rollPivot, side:Math.sign(local.x), rear:local.z>0,
        radius:c.wheelRadius, q:pivot.quaternion.clone(), base:pivot.position.clone(), p:new T.Vector3()};
    });
    state = {run, body, wheels, pose:body?.quaternion.clone(), base:body?.position.clone(),
      paths:[[],[]], drops:[], smoke:[], last:-Infinity, used:{}, slip:0};
  }
  const {body,wheels,pose,base,used} = state;
  fx.clear();
  lines.count = used.fog = used.glow = 0;
  const age = now-cart.lastHopAtMs;
  const air = cart.hopAirborne || cart.hopAwaitingLand;
  if (air) state.flight = true;
  if (!air && state.flight) state.land ??= now;
  const land = now-(state.land ?? -Infinity);
  const slip = clamp((cart.driftSide || 0)/9,-1,1);
  if (cart.driftMix && Math.abs(slip)>Math.abs(state.slip)) state.slip = slip;
  const mode = run.mode;
  const powered = cart.isChargingBoost && poweredExitReady(cart,
    clamp((now-cart.boostChargeStartedAtMs)/chargeMs,0,1),now);
  const burst = cart.boostPoweredExit && cart.ramBoostActiveUntilMs>now;
  const elapsed = now-cart.lastRamBoostTimeMs;
  if (mode==="charge" && powered && !state.ready) {
    state.ready = now;
    playSfx("driftReady");
  }
  if (mode==="release" && burst && !state.fired) {
    state.fired = true;
    playSfx("cartCrash2",undefined,{volume:0.42,rate:1.7});
  }
  const load = state.slip * Math.max(cart.driftMix||0,Math.exp(-land/145));
  const lift = air ? clamp(age/95,0,1)*clamp((750-age)/210,0,1) : 0;
  const spring = land<400 ? Math.sin(land/48)*Math.exp(-land/135) : 0;
  if (body) {
    pose.copy(body.quaternion);
    base.copy(body.position);
    if (mode==="hop") {
      body.rotateZ(0.13*lift - 0.064*spring);
      body.position.y -= 0.19*spring/body.parent.getWorldScale(scale).y;
    }
    if (mode==="drift") body.rotateX(-0.093*load);
  }
  let rear = 0;
  const emit = mode==="sparks" && land<175 && now-state.last>32 && Math.abs(state.slip)>0.08;
  if (emit) state.last = now;
  for (const w of wheels) {
    const {pivot,hub,p,side} = w;
    w.q.copy(pivot.quaternion);
    w.base.copy(pivot.position);
    const unit = pivot.parent.getWorldScale(scale).y;
    if (mode==="hop") pivot.position.y -= 0.105*lift/unit;
    if (mode==="drift") {
      pivot.rotateY(0.19*load*Math.sin(now*0.087+side));
      pivot.position.y += 0.077*Math.max(0,-side*load)/unit;
    }
    if (!w.rear) continue;
    hub.getWorldPosition(p);
    if (emit) {
      const floor = wheelSurfaceY(p.x,p.z);
      if (floor!=null && Math.abs(p.y-w.radius-floor)<0.17) {
        p.y = floor+0.04;
        scrape(p,now,side);
        state.smoke.push({p:p.clone(),t:now,side});
      }
    }
    if (mode==="charge" && cart.isChargingBoost) {
      const k = clamp((now-cart.boostChargeStartedAtMs)/chargeMs,0,1);
      const flash = powered ? Math.exp(-(now-state.ready)/80) : 0;
      // Place the light at the back of the tread so the rubber cannot hide it.
      d.set(0,0.09,w.radius+0.045).applyQuaternion(mesh.quaternion);
      p.add(d);
      const hue = powered ? 0xffaa21 : color;
      glow(p,0.35+0.92*k+0.6*flash,hue,0.38+0.65*k);
      glow(p,0.09+0.38*k+0.36*flash,0xfff7df,0.92);
      for(let j=0;j<5;j++){
        const a = j*1.257+now*0.009*side;
        d.set(Math.cos(a),Math.sin(a),0.35).normalize().applyQuaternion(mesh.quaternion);
        v.copy(p).addScaledVector(d,0.18+0.17*k);
        line(v,d,0.12*k,0.024,hue,k);
      }
    }
    if (mode==="release" && burst && elapsed<520) {
      seed = 781+rear;
      release(p,rear,elapsed,mesh.quaternion);
    }
    rear++;
  }
  if (mode==="sparks") scatter(now);
  if (lines.count) {
    lines.instanceMatrix.needsUpdate = lines.instanceColor.needsUpdate = true;
    fx.add(lines);
  }
  if (fx.children.length) mesh.parent.add(fx);
  run.peak = Math.max(run.peak,fx.children.length);
  run.motion ||= mode==="hop" ? lift>0.5 : Math.abs(load)>0.1;
  run.landed ||= land<300;
  run.ready ||= !!state.ready;
  run.fired ||= !!state.fired;
  return () => {
    fx.removeFromParent();
    if (body) { body.quaternion.copy(pose); body.position.copy(base); }
    for (const w of wheels) { w.pivot.quaternion.copy(w.q); w.pivot.position.copy(w.base); }
  };
}
