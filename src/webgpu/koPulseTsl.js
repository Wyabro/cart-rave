// WebGPU equivalent of the two GLSL layers in effects/koPulse.js.
import { AdditiveBlending, MeshBasicNodeMaterial, Color } from "three/webgpu";
import {
  uniform, uv, positionLocal, modelViewMatrix, cameraProjectionMatrix,
  vec2, vec3, vec4, fract, floor, dot, mix, smoothstep, length, abs, exp, fwidth, min,
} from "three/tsl";

export function pulseUniforms() {
  return { age: uniform(0), tint: uniform(new Color()) };
}

/** @param {import("three/webgpu").Node<"vec2">} p */
function hash(p) {
  const a = fract(vec3(p.x,p.y,p.x).mul(vec3(.1031,.103,.0973)));
  const b = a.add(dot(a,a.yzx.add(33.33)));
  return fract(b.x.add(b.y).mul(b.z));
}

/** @param {import("three/webgpu").Node<"vec2">} p */
function noise(p) {
  const i = floor(p), uvf = fract(p);
  const f = uvf.mul(uvf).mul(uvf.mul(-2).add(3));
  return mix(mix(hash(i),hash(i.add(vec2(1,0))),f.x),
    mix(hash(i.add(vec2(0,1))),hash(i.add(1)),f.x),f.y);
}

/** @param {ReturnType<typeof pulseUniforms>} uniforms */
export function pulseMaterial({ age, tint }, ring) {
  const mat = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  });
  const v = uv().mul(2).sub(1);
  const r = length(v);
  if (ring) {
    const pos = vec4(positionLocal.x.mul(12),0,positionLocal.y.mul(-12),1);
    mat.vertexNode = cameraProjectionMatrix.mul(modelViewMatrix.mul(pos));
    const fade = min(age.div(.65),1).oneMinus();
    const d = abs(r.sub(.95).add(fade.mul(fade).mul(.86)));
    const line = smoothstep(.005,fwidth(r).add(.012),d).oneMinus();
    mat.colorNode = tint.add(.18);
    mat.opacityNode = line.add(exp(d.mul(-26)).mul(.42)).mul(fade).mul(fade);
  } else {
    const center = modelViewMatrix.mul(vec4(0,0,0,1));
    const xy = positionLocal.xy.mul(age.mul(4).add(2.5)).add(vec2(0,age.mul(1.4).add(.7)));
    mat.vertexNode = cameraProjectionMatrix.mul(center.add(vec4(xy,0,0)));
    const p = v.mul(3).sub(vec2(age,age.mul(2)));
    const n = noise(p).mul(.6).add(noise(p.mul(2.4)).mul(.3)).add(noise(p.mul(5)).mul(.1));
    const cloud = smoothstep(.18,.65,n.sub(dot(v,v).mul(.45))).mul(smoothstep(.55,1,r).oneMinus());
    const heat = smoothstep(-.55,.45,v.y).oneMinus().mul(smoothstep(.04,.34,age).oneMinus());
    mat.colorNode = tint.mul(heat.add(.72)).add(.14).add(heat.mul(.42));
    mat.opacityNode = cloud.mul(smoothstep(.02,.54,age).oneMinus()).mul(.52);
  }
  return mat;
}
