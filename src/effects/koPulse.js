// One floor pulse and one camera-facing smoke sheet per pooled burst.
import * as THREE from "three";
import { getQualityTier } from "../utils/qualityMode.js";
import { settingsStore } from "../stores/settingsStore.js";

export function createKoPulse(scene, tsl = null) {
  const group = new THREE.Group();
  group.name = "koPulse";
  const geometry = new THREE.PlaneGeometry(1, 1);
  const uniforms = tsl?.pulseUniforms() ?? { age: { value: 0 }, tint: { value: new THREE.Color() } };
  function layer(vertex, fragment) {
    const mat = tsl ? tsl.pulseMaterial(uniforms, group.children.length === 1) : new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 v; uniform float age;
        void main(){v=uv*2.-1.; ${vertex}}`,
      fragmentShader: `varying vec2 v; uniform float age; uniform vec3 tint;
        ${fragment}`,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  layer(`vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
    center.xy+=position.xy*(2.5+age*4.0);
    center.y+=0.7+age*1.4;
    gl_Position=projectionMatrix*center;`, `
    float hash(vec2 p){
      vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float noise2(vec2 p){
      vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    void main(){
      vec2 p=v*3.-vec2(age,age*2.);
      float n=.6*noise2(p)+.3*noise2(p*2.4)+.1*noise2(p*5.);
      float cloud=smoothstep(.18,.65,n-.45*dot(v,v))*(1.-smoothstep(.55,1.,length(v)));
      // Light the smoke from below, then let the upper wisps cool.
      float heat=(1.-smoothstep(-.55,.45,v.y))*(1.-smoothstep(.04,.34,age));
      gl_FragColor=vec4(tint*(.72+heat)+.14+.42*heat,cloud*(1.-smoothstep(.02,.54,age))*.52);
    }`);
  layer(`gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x*12.,0.,-position.y*12.,1.);`, `
    void main(){
      float r=length(v);
      float t=min(age/.65,1.);
      float d=abs(r-(.95-.86*(1.-t)*(1.-t)));
      float line=1.-smoothstep(.005,.012+fwidth(r),d);
      gl_FragColor=vec4(tint+.18,(line+exp(-26.*d)*.42)*(1.-t)*(1.-t));
    }`);
  scene.add(group);
  return {
    group,
    start(x,z,color,floorY=0,smoke=true) {
      group.position.set(x,floorY+.09,z);
      group.children[0].visible=smoke;
      uniforms.tint.value.copy(color);
      uniforms.age.value=0;
      group.visible=true;
    },
    step(dt) {
      uniforms.age.value+=dt;
      group.visible=uniforms.age.value<.65;
    },
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      for (const mesh of group.children) mesh.material.dispose();
    },
  };
}

const reduceMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const tint = new THREE.Color();
let arenaPulse;

function canPulse() {
  return getQualityTier() !== "low" && !reduceMotion?.matches &&
    settingsStore.getState().impactFlashesEnabled !== false;
}

// Draw the actual backend materials in the hidden play-entry frame.
// One slot bounds transparent overdraw even on simultaneous eliminations.
export async function prepareArenaPulse(scene, webgpu) {
  clearArenaPulse();
  if (getQualityTier() === "low") return;
  const tsl = webgpu ? await import("../webgpu/koPulseTsl.js") : null;
  const pulse = createKoPulse(scene, tsl);
  arenaPulse = pulse;
  pulse.group.name = "arenaPulse";
  pulse.group.position.y = -500;
  return () => { pulse.group.visible = false; };
}

export function showArenaPulse(scene, x, z, floorY, hex, critical = false) {
  if (!arenaPulse || arenaPulse.group.parent !== scene || !canPulse()) return;
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(floorY)) return;
  arenaPulse.start(x,z,tint.setHex(hex),floorY,critical && getQualityTier() !== "medium");
}

export function stepArenaPulse(dt) {
  if (!arenaPulse?.group.visible) return;
  if (canPulse()) arenaPulse.step(dt);
  else arenaPulse.group.visible = false;
}

export function clearArenaPulse() {
  arenaPulse?.dispose();
  arenaPulse = null;
}
