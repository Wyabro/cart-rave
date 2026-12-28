// Local scenery only. The arena owns all meshes, particle systems and render targets.
import { createRecordCartReflections } from "./recordCartReflections.js";
import { isLiveQualityStep } from "../utils/qualityMode.js";
import { NIGHT_SHIFT_FASCIA } from "./nightShiftVisuals.js";
import { limitMirrorRows } from "./mirrorRows.js";
import { shaderTrial } from "../graphics/shaderTrial.js";
import { nightPuddles } from "./nightPuddles.js";
import { getWebGpuTsl } from "../scene.js";
import { getDebugParams } from "../utils/debugParams.js";
import { QUALITY_KNOBS } from "../utils/qualityTiers.js";
import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { BatchedRenderer, ParticleSystem, PointEmitter, ConstantValue } from "three.quarks";

// Clip buried skyline instances before drawing the mirror. Keep stage equipment,
// launcher fans and moving carts in both views.
function nightMirrorPass(root, carts) {
  const excluded = [];
  /** @type {Array<{ mesh: T.InstancedMesh, mirrorCount: number, prevCount: number }>} */
  const clamped = [];
  root.traverse(object => {
    if (object.userData.belowNightDeck ||
        object.name === "night-shift-air" ||
        object.name === "night-shift-party-motes" ||
        object.name === "night-shift-ac-updraft" ||
        object.name === "night-shift-street-grid" ||
        object.name === "night-shift-street-traffic" ||
        object.name === "night-shift-tower-shell" ||
        object.name === "night-shift-tower-structure") {
      excluded.push(object);
      return;
    }
    if (object instanceof T.InstancedMesh && object.userData.mirrorCount < object.instanceMatrix.count) {
      clamped.push({ mesh: object, mirrorCount: object.userData.mirrorCount, prevCount: 0 });
    }
  });
  const hidden = [];
  return (scene, render) => {
    const autoUpdate = scene.matrixWorldAutoUpdate;
    try {
      // The outer render already updated the world. The reflection camera
      // still updates its own matrices.
      scene.matrixWorldAutoUpdate = false;
      for (let i = 0; i < excluded.length; i++) {
        const object = excluded[i];
        if (!object.visible) continue;
        hidden.push(object);
        object.visible = false;
      }
      for (let i = 0; i < clamped.length; i++) {
        const entry = clamped[i];
        entry.prevCount = entry.mesh.count;
        if (entry.mesh.count > entry.mirrorCount) entry.mesh.count = entry.mirrorCount;
      }
      carts.begin();
      return render();
    } finally {
      carts.end();
      for (let i = 0; i < clamped.length; i++) {
        const entry = clamped[i];
        entry.mesh.count = entry.prevCount;
      }
      for (let i = 0; i < hidden.length; i++) hidden[i].visible = true;
      hidden.length = 0;
      scene.matrixWorldAutoUpdate = autoUpdate;
    }
  };
}

// A slightly rippled, broken reflection in damp patches on the flat roof only.
function wetDeck(tsl, root, roofMap, carts, ramps, puddles) {
  const pass = nightMirrorPass(root, carts);
  const margin = puddles ? .034 : .020;
  // The mirror sits above the flat membrane. Cut out each shallow bank
  // so the mirror cannot cross its rim or draw over the toe plate.
  const edge = 35.9;
  const roof = new T.Shape();
  roof.moveTo(-edge, -edge).lineTo(-edge, edge).lineTo(edge, edge).lineTo(edge, -edge).closePath();
  const banks = [];
  for (const ramp of ramps) {
    const z = ramp.toeZ + (ramp.crestZ - ramp.toeZ) * ramp.sideEntry.endSegment / (ramp.heights.length - 1);
    const hole = new T.Path();
    // Local Y maps to world -Z after the horizontal rotation.
    const radius = ramp.halfWidth + ramp.sideEntry.width;
    banks.push(new T.Vector3(ramp.x, -z, radius));
    hole.absarc(ramp.x, -z, radius + 0.02, 0, Math.PI * 2, false);
    roof.holes.push(hole);
  }
  const geometry = new T.ShapeGeometry(roof, 32);
  if (tsl) {
    const mirror = tsl.createNightDeck(geometry, pass, roofMap, banks, puddles);
    return limitMirrorRows(mirror, camera => mirror.getRenderTarget(camera), true, margin);
  }
  const base=/** @type {any} */ (Reflector).ReflectorShader;
  const shader={...base,
    uniforms: { ...base.uniforms, banks: { value: banks } },
    vertexShader:base.vertexShader.replace("void main()", "varying vec2 deck; void main()")
      .replace("vUv = textureMatrix", "deck = position.xy; vUv = textureMatrix"),
    fragmentShader:base.fragmentShader.replace("void main()",`
      varying vec2 deck;
      uniform vec3 banks[2];
      uniform sampler2D roofMap;
      ${puddles ? `uniform vec4 wakeBounds, waves[${puddles.waves.length}];` : ""}
      void main()`).replace("vec4 base = texture2DProj( tDiffuse, vUv );",`
        vec3 surface=texture2D(roofMap,deck/72.+.5).rgb;
        float pool=smoothstep(.01,.24,surface.r);
        float clarity=pool*(1.-smoothstep(.56,.88,surface.g));
        float grain=surface.b;
        vec2 uv=vUv.xy/vUv.w;
        uv.y+=(grain-.5)*mix(.024,.003,clarity);
        ${puddles ? `
        // Opposite slopes on either side of a narrow, moonlit crest.
        float wake=0., crest=0.;
        if (pool>0. && all(greaterThanEqual(deck,wakeBounds.xy)) && all(lessThanEqual(deck,wakeBounds.zw))) {
          for (int j=0;j<${puddles.waves.length};j++) {
            float d=(distance(deck,waves[j].xy)-waves[j].z)*4.5;
            float ridge=max(0.,1.-d*d)*waves[j].w;
            wake+=clamp(d,-1.,1.)*ridge;
            crest+=ridge*ridge;
          }
        }
        float wet=pool*(.75+.25*clarity);
        uv.y+=clamp(wake,-1.,1.)*.014*wet;
        ` : ""}
        vec2 offset=vec2(.0015,.008)*mix(1.,.18,clarity);
        vec3 reflected=texture2D(tDiffuse,uv).rgb*.5;
        reflected+=texture2D(tDiffuse,uv+offset).rgb*.25;
        reflected+=texture2D(tDiffuse,uv-offset).rgb*.25;
        ${puddles ? "reflected+=vec3(.09,.24,.38)*min(crest,1.)*wet;" : ""}
        float mask=(.21+.56*pool+.38*clarity)*(.68+.32*grain);
        for (int i=0;i<2;i++) {
          float rim=distance(deck,banks[i].xy)-banks[i].z;
          mask*=smoothstep(.03,1.8,rim);
        }
      `).replace("vec4( blendOverlay( base.rgb, color ), 1.0 )","vec4(min(reflected,vec3(1.6)) * vec3(.68,.78,.93) * mask, 1.)")
  };
  const mirror=new Reflector(geometry,{shader,textureWidth:800,textureHeight:450,multisample:0});
  const material = /** @type {T.ShaderMaterial} */ (mirror.material);
  material.uniforms.roofMap = { value: roofMap };
  if (puddles) {
    material.uniforms.wakeBounds = { value: puddles.bounds };
    material.uniforms.waves = { value: puddles.waves };
  }
  mirror.rotation.x=-Math.PI/2;
  mirror.position.y=.014;
  Object.assign(mirror.material,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  mirror.renderOrder=2;
  const render = mirror.onBeforeRender.bind(mirror);
  mirror.onBeforeRender = (renderer, scene, camera, geo, material, group) =>
    pass(scene, () => render(renderer, scene, camera, geo, material, group));
  return limitMirrorRows(mirror, () => mirror.getRenderTarget(), false, margin);
}

function air(scene, tsl) {
  let detailed = false;
  const group=new T.Group();
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d");
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,"white");
  gradient.addColorStop(.48,"rgba(255,255,255,.45)");
  gradient.addColorStop(1,"rgba(255,255,255,0)");
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(canvas);
  const batch=tsl ? tsl.createVentBatch() : new BatchedRenderer();
  batch.name="night-shift-steam";
  const systems=[];
  group.add(batch);
  const vents=scene.getObjectByName("night-shift-ac-bases");
  const m=new T.Matrix4();
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  for(let i=0;i<vents.count;i++){
    vents.getMatrixAt(i,m);
    let serial=0;
    const wind = {
        type:"Wind", reset(){}, frameUpdate(){},
        clone(){ return {...this}; }, toJSON(){ return {type:this.type}; },
        initialize(p){
          const a=serial++*2.4;
          if (detailed) p.plumePhase = a + i * 1.7;
          p.position.x+=Math.cos(a)*.65;
          p.position.z+=Math.sin(a)*.65;
          p.velocity.set(.36+.24*Math.sin(a),1.25+.34*Math.cos(a*4),.08);
        },
        update(p){
          const t=p.age/p.life;
          if (detailed) {
            // Each puff curls around the rising column, then disperses downwind.
            const phase = (p.plumePhase ?? 0) + t * 6.8;
            const curl = Math.sin(phase);
            const swirl = Math.cos(phase);
            const fade = Math.sin(Math.PI*t);
            p.size.setScalar(.42 + t * (2.8 + .42 * curl));
            p.color.set(.44 + .27*t, .81 + .12*t, 1, (.075 + .022*swirl)*fade);
            p.velocity.set(.3 + 1.36*t + .58*curl, 1.6 - .68*t + .25*swirl, .55*swirl);
            return;
          }
          p.size.setScalar(.65+t*2.25);
          p.color.set(.37,.74,1.,.043*Math.sin(Math.PI*t));
          p.velocity.x=.4+.65*t;
        }
    };
    const system=new ParticleSystem({
      duration:5,looping:true,worldSpace:true,shape:new PointEmitter(),material:mat,
      emissionOverTime:new ConstantValue(26),startLife:new ConstantValue(2.4),
      startSpeed:new ConstantValue(0),startSize:new ConstantValue(1),behaviors:[wind]
    });
    systems.push(system);
    system.emitter.position.setFromMatrixPosition(m);
    system.emitter.position.y=.25;
    group.add(system.emitter);
    batch.addSystem(system);
  }
  scene.add(group);
  group.updateMatrixWorld(true);
  // Let the plumes build naturally instead of simulating 90 frames at load.
  const lights=[];
  for(const [x,y,z] of [[-32,22,-132],[48,19,121]]){
    const craft=new T.Group();
    craft.position.set(x,y,z);
    craft.userData.baseY=y;
    for(const [offset,color] of [[-1.7,0xff3530],[0,0xffead1],[1.7,0x61ffee]]){
      const lamp=new T.Sprite(new T.SpriteMaterial({map,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
      lamp.position.x=offset;
      lamp.scale.setScalar(offset?1:1.6);
      lamp.material.color.multiplyScalar(3);
      craft.add(lamp);
    }
    lights.push(craft);
    group.add(craft);
  }
  const dust=new T.BufferGeometry(),positions=[];
  for(let i=1;i<850;i++)positions.push(34*Math.sin(123*i),.3+3.7*(i*.618%1),34*Math.cos(73*i));
  const points = new T.Float32BufferAttribute(positions,3);
  dust.setAttribute("position",points);
  const flecks=new T.Points(dust,new T.PointsMaterial({map,size:.069,color:0x9eeaff,transparent:true,opacity:.56,depthWrite:false,blending:T.AdditiveBlending}));
  group.add(flecks);
  // Reuse the existing points and sprite map. Three independent gusts avoid
  // moving the entire field as one sheet.
  // Keep original positions in packed form. Cap dust uploads independently
  // of the vent simulation and use absolute time so gusts never drift.
  const base = points.array.slice();
  points.setUsage(T.DynamicDrawUsage);
  let lastDust = -1;
  function setDetail(enabled) {
    if (detailed === enabled) return;
    lastDust = -1;
    detailed = enabled;
    flecks.material.size = enabled ? .095 : .069;
    if (!enabled) {
      points.array.set(base);
      points.needsUpdate = true;
    }
  }
  return {group,setDetail,dispose(){
    for(const system of systems) system.dispose();
    batch.dispose?.();
    mat.dispose();
    map.dispose();
  },update(t,dt){
    batch.update(dt);
    for(let i=0;i<lights.length;i++){
      const craft=lights[i];
      craft.position.x=(i?48:-32)+Math.sin(t*.1)*38;
      craft.position.y=craft.userData.baseY+Math.sin(t*.37+i*1.9)*.55;
      for(let j=0;j<craft.children.length;j++){
        const lamp=/** @type {T.Sprite} */ (craft.children[j]);
        const pulse=.5+.5*Math.sin(t*1.8+i*2.3+j*2.1);
        lamp.material.opacity=j===1?.92:.28+.72*pulse*pulse;
      }
    }
    if (detailed && (t < lastDust || t - lastDust >= 1/60 - 1e-6)) {
      lastDust = t;
      const data = points.array;
      for (let band = 0; band < 3; band++) {
        const phase = t * (.44 + band*.13) + band*2.1;
        const x = Math.sin(phase)*3, z = Math.cos(phase)*1.4;
        const lift = Math.sin(phase*2)*.23;
        for (let k = band*3; k < data.length; k += 9) {
          data[k] = base[k]+x;
          data[k+1] = base[k+1]+lift;
          data[k+2] = base[k+2]+z;
        }
      }
      points.needsUpdate = true;
    }
    flecks.position.x=detailed ? 0 : Math.sin(t*.3)*4;
  }};
}

// Fit a marquee to the wide midrise facing the east approach.
function marquee(building){
  const group=new T.Group();
  group.position.set(building.x,building.roofY,building.z-building.depth/2+1);
  group.scale.setScalar(.8);
  group.rotation.y=Math.PI;
  const canvas=document.createElement("canvas");
  canvas.width=1024;
  canvas.height=256;
  const ctx=canvas.getContext("2d");
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.PlaneGeometry(30,7.5),new T.MeshBasicMaterial({map,color:new T.Color(1.8,1.8,1.8),fog:false}));
  panel.position.y=5.2;
  group.add(panel);
  // Both outward-facing panels share the billboard's artwork, chase clock and GPU upload.
  const { width, height, y, z } = NIGHT_SHIFT_FASCIA;
  const fascia = new T.InstancedMesh(new T.PlaneGeometry(width, height), panel.material, 2);
  fascia.name = "night-shift-fascia";
  fascia.userData.belowNightDeck = true;
  fascia.setMatrixAt(0, new T.Matrix4().makeTranslation(0, y, z));
  fascia.setMatrixAt(1, new T.Matrix4().makeRotationY(Math.PI).setPosition(0, y, -z));
  const posts = new T.InstancedMesh(new T.BoxGeometry(.32,2,.4),new T.MeshBasicMaterial({color:0x132038}),4);
  const matrix = new T.Matrix4();
  [-13,-5,5,13].forEach((x,i) => posts.setMatrixAt(i, matrix.makeTranslation(x,1,0)));
  group.add(posts);
  // Include the italic overhang in each word's width. Leave a gap even after bloom.
  ctx.font = "italic 900 143px Arial";
  ctx.textAlign = "left";
  const words = ["NIGHT", "SHIFT"].map(text => {
    const metrics = ctx.measureText(text);
    const left = metrics.actualBoundingBoxLeft ?? 0;
    const width = left + (metrics.actualBoundingBoxRight ?? metrics.width);
    return {text, left, width};
  });
  const gap = 68;
  const scale = (canvas.width - 80 - gap) / (words[0].width + words[1].width);
  ctx.fillStyle="#090b21";
  ctx.fillRect(0,0,1024,256);
  ctx.save();
  ctx.scale(scale, 1);
  ctx.shadowBlur = 15;
  let x = 40 / scale;
  for (const word of words) {
    ctx.fillStyle = ctx.shadowColor = word.text === "NIGHT" ? "#62f6ff" : "#ff68be";
    ctx.fillText(word.text, x + word.left, 179);
    x += word.width + gap / scale;
  }
  ctx.restore();
  let lastFrame=-1;
  return {group,fascia,dispose(){map.dispose();},update(t){
    const frame=Math.floor(t*4);
    if(frame===lastFrame) return;
    lastFrame=frame;
    for(let i=0;i<40;i++){
      ctx.fillStyle=(i+frame)%10<3?"#e9ffff":i<20?"#208da3":"#ab276c";
      for(const y of [12,228])ctx.fillRect(13+i*25,y,19,13);
    }
    map.needsUpdate=true;
  }};
}

export function createNightShiftEffects(root, plan, roofMap, ramps, { sceneryOnly = false, reducedMotion = false } = {}) {
  const tsl = getWebGpuTsl();
  const reduced = reducedMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  // The skyline material owns the window grid. A second room mesh crosses its mullions.
  const sign = marquee(plan.buildings.find(b=>b.landmark==="wide-midrise"));
  let atmosphere;
  const particleTrial = !reduced && getDebugParams().nightParticles;
  sign.group.name = "night-shift-marquee";
  root.add(sign.group, sign.fascia);
  sign.update(0);
  let deck, carts;
  let previous;
  function releaseDeck() {
    if (!deck) return;
    root.userData.puddles?.reset();
    delete root.userData.puddles;
    deck.removeFromParent();
    deck.geometry.dispose();
    deck.dispose();
    carts.dispose();
    carts = null;
    deck = null;
  }
  return {
    applyQualityTier(knobs) {
      // The tower face is part of the building even on a cold Low load and in cinematics.
      sign.group.visible = !sceneryOnly && knobs.skyExtras !== false;
      if (sceneryOnly) return;
      if (!atmosphere && sign.group.visible && !isLiveQualityStep()) {
        atmosphere = air(root, tsl);
        atmosphere.group.name = "night-shift-air";
      }
      if (atmosphere) {
        atmosphere.group.visible = sign.group.visible && !reduced;
        atmosphere.setDetail(particleTrial && (knobs === QUALITY_KNOBS.high || knobs === QUALITY_KNOBS.ultra));
      }
      if (!knobs.reflector) releaseDeck();
      else if (!deck && !isLiveQualityStep()) {
        carts = createRecordCartReflections(root.parent);
        const puddles = !reduced && shaderTrial("puddles") ? nightPuddles(roofMap) : null;
        deck = wetDeck(tsl, root, roofMap, carts, ramps, puddles);
        root.userData.puddles = puddles;
        deck.name = "night-shift-reflection";
        root.add(deck);
      }
    },
    update(ms) {
      if (reduced || !sign.group.visible) return;
      const t = ms * .001;
      const dt = Math.min(.05,Math.max(0,t-(previous ?? t)));
      previous = t;
      sign.update(t);
      atmosphere?.update(t,dt);
    },
    dispose() {
      releaseDeck();
      sign.dispose();
      atmosphere?.dispose();
      const resources = new Set();
      for (const group of [sign.group, sign.fascia, atmosphere?.group]) {
        if (!group) continue;
        group.removeFromParent();
        group.traverse(obj=>{
          if (obj instanceof T.InstancedMesh) obj.dispose();
          if (obj instanceof T.Mesh || obj instanceof T.Points) resources.add(obj.geometry);
          if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Sprite) resources.add(obj.material);
        });
      }
      for (const resource of resources) resource.dispose();
    },
  };
}
