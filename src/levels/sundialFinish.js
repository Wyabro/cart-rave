import { getQualityTier } from "../utils/qualityMode.js";
import * as T from "three";
import { getDebugParams } from "../utils/debugParams.js";

// Compose with the existing ocean ripple and waterfront opacity shaders.
function patchStationMaterial(mat,kind,sun){
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+"-sundial-"+kind;
  mat.onBeforeCompile=function(shader,r){
    compile.call(this,shader,r);
    shader.uniforms.stationSun = {value:sun};
    shader.vertexShader="varying vec3 stationWorldPosition;\n"+shader.vertexShader.replace("#include <project_vertex>",`
      #include <project_vertex>
      vec4 stationLocal=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        stationLocal=instanceMatrix*stationLocal;
      #endif
      stationWorldPosition=(modelMatrix*stationLocal).xyz;
    `);
    const header=`
      varying vec3 stationWorldPosition;
      uniform vec3 stationSun;
      float stationGrain(vec2 st){
        vec3 h=fract(st.xyx*vec3(.1031,.11369,.13787));
        h+=dot(h,h.yzx+19.19);
        return fract((h.x+h.y)*h.z);
      }
      float stationNoise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(stationGrain(i),stationGrain(i+vec2(1,0)),f.x),
          mix(stationGrain(i+vec2(0,1)),stationGrain(i+1.),f.x),f.y);
      }
    `;
    const metal=kind==="metal";
    if(metal){
      shader.fragmentShader=shader.fragmentShader.replace("#include <metalnessmap_fragment>",`
        #include <metalnessmap_fragment>
        vec2 stationPlate=stationWorldPosition.xz+stationWorldPosition.y*vec2(.84,.63);
        float stationPit=stationNoise(stationPlate*23.);
        float stationBrush=stationNoise(stationPlate*vec2(1.8,66.));
        float stationOxide=smoothstep(.54,.78,.56*stationNoise(stationPlate*1.32)+.25*stationPit+.19*stationBrush);
        float stationWearMask=(1.-smoothstep(14.,44.,length(stationWorldPosition-cameraPosition)));
        float stationPolish=smoothstep(.36,.8,stationBrush*.43+.57*stationNoise(stationPlate*.72));
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.12,1.10,1.07)+.27*(stationBrush-.5)+.28*(stationPit-.5),stationWearMask);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.104,.037),stationOxide*stationWearMask*.39);
        roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor+.18*stationOxide-.23*stationPolish,.26,.96),stationWearMask);
        metalnessFactor=mix(metalnessFactor,clamp(metalnessFactor+.24*stationPolish-.42*stationOxide,.05,.93),stationWearMask);
      `);
    }
    const effect=kind==="sky"?`
      float stationHorizon=exp(-abs(stationRay.y-.035)*6.);
      float stationLight=pow(max(0.,dot(stationRay,stationSolar)),5.);
      vec3 stationPeach=vec3(1.,.37,.115);
      vec3 stationUpper=vec3(.19,.42,.74);
      vec3 stationSunset=mix(stationUpper,stationPeach,stationHorizon);
      outgoingLight=mix(outgoingLight,outgoingLight*vec3(1.14,.96,1.04)+stationSunset*.23+
        vec3(1.,.51,.145)*stationLight*stationHorizon*.35,(1.-.64*pow(stationLight,9.)));
    `:metal?`
      vec3 stationNormal=inverseTransformDirection(normal,viewMatrix);
      vec3 stationKey=normalize(vec3(stationSun.x,.175,stationSun.z));
      float stationNl=max(dot(stationNormal,stationKey),0.);
      vec3 stationHalf=normalize(stationKey-stationRay);
      float stationLobe=pow(max(dot(stationNormal,stationHalf),0.),mix(99.,15.,roughnessFactor));
      float stationEdge=pow(1.-clamp(dot(stationNormal,-stationRay),0.,1.),3.);
      float stationGleam=(.046*stationNl+(.15+.48*metalnessFactor)*stationLobe*(1.-roughnessFactor*.68)+.19*stationEdge*stationNl);
      outgoingLight+=vec3(1.,.56,.21)*stationGleam;
    `:"";
    shader.fragmentShader=header+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 stationRay=normalize(stationWorldPosition-cameraPosition);
      vec3 stationSolar=normalize(vec3(stationSun.x,.03256,stationSun.z));
      ${effect}
      #include <opaque_fragment>
    `);
    if(!metal){
      // Blend the sea, horizon and scenery in one color space, after the stock fog.
      // Anchor physical coastal mist to world altitude above WATER_Y (-6 m) while
      // keeping a smooth angular horizon transition on the sky dome.
      shader.fragmentShader=shader.fragmentShader.replace("#include <fog_fragment>",`
        #include <fog_fragment>
        {
          vec3 delta=stationWorldPosition-cameraPosition;
          float range=length(delta.xz);
          vec2 bearing=delta.xz/max(range,0.001);
          float facing=max(0.,dot(bearing,stationSun.xz));
          float forward=pow(max(facing,1e-5),4.5);
          float waterline=stationRay.y+(cameraPosition.y+6.)/415.;
          float bank=(stationNoise(bearing*7.5)-.5)*.72+(stationNoise(bearing*21.+vec2(3.1,1.7))-.5)*.28;
          float height=waterline+.013*bank+.004*(stationNoise(bearing*38.)-.5);
          float low=exp(-pow(max(abs(height)*(17.5+4.5*bank),1e-5),1.38));
          float high=exp(-abs(height)*5.8);
          float seaAlt=max(0.,stationWorldPosition.y+6.);
          float mistPatch=stationNoise(stationWorldPosition.xz*.011+vec2(1.7,-2.3));
          float mistFine=stationNoise(stationWorldPosition.xz*.029+vec2(-4.2,2.9));
          float mistOrg=.68*mistPatch+.32*mistFine;
          float seaMist=exp(-seaAlt/(14.5+9.5*mistOrg+5.5*bank));
          float upperHaze=exp(-seaAlt/64.);
          // Warm sunset apricot toward the sun; dusty coastal rose-mauve away from it.
          vec3 dusk=mix(vec3(.66,.225,.215),vec3(1.36,.425,.135),forward);
          dusk+=vec3(.42,.20,.065)*pow(max(facing,1e-5),36.);
          vec3 veil=mix(vec3(.44,.165,.195),dusk,.42+.58*max(low,seaMist*.75));
          float farFade=smoothstep(95.,395.,range);
          float coastFade=smoothstep(55.,215.,range);
          float depthMix=.15*farFade+.05*coastFade+.11*upperHaze*farFade;
          float blanket=seaMist*(.36+.46*farFade)*coastFade*(.78+.34*mistOrg);
          float opacity=1.-(1.-blanket)*(1.-depthMix);
          ${kind==="sky"?"opacity=low*.90+.06*high;":""}
          ${kind==="water"?"opacity=clamp(smoothstep(105.,415.,range)*(.24+.76*low)+smoothstep(62.,205.,range)*(.05+.08*mistOrg)*(1.-.55*farFade),0.,1.);":""}
          // The fog chunk runs after output conversion. Low draws straight
          // to the display, while HDR targets leave this conversion linear.
          #ifdef TONE_MAPPING
            veil=toneMapping(veil);
          #endif
          veil=linearToOutputTexel(vec4(veil,1.)).rgb;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,veil,clamp(opacity,0.,1.));
        }
      `);
    }
  };
  mat.needsUpdate=true;
}

// Only decorate level-owned materials. Never traverse carts or gameplay effects.
export function finishStation({seascape,deck,booths,tsl}){
  const sun=seascape.sunDir;
  const converted=new Map();
  const materials=[];
  function finish(mat,sea){
    if(converted.has(mat))return converted.get(mat);
    let kind;
    if(sea){
      if(mat===seascape.sky.material)kind="sky";
      else if(mat===seascape.waterMat)kind="water";
      else if(mat.userData.stationCoast || (mat.isMeshBasicMaterial && mat.fog && !mat.transparent))kind="coast";
    }else if(mat.isMeshStandardMaterial && !mat.transparent && !mat.emissive?.getHex()){
      kind="metal";
    }
    if(!kind)return mat;
    const result=tsl?tsl.finishStationTsl(mat,kind,sun):mat;
    if(!tsl)patchStationMaterial(mat,kind,sun);
    if(result!==mat)materials.push(result);
    converted.set(mat,result);
    return result;
  }
  for(const owner of [seascape,deck,booths]){
    owner.group.traverse(o=>{
      if(!o.isMesh)return;
      const apply=mat=>finish(mat,owner===seascape);
      o.material=Array.isArray(o.material)?o.material.map(apply):apply(o.material);
    });
  }
  return materials;
}

export function createStationWind(sun,tsl){
  const air=new T.Group();
  air.name="sundial-air";
  const motion=typeof window==="undefined"?null:window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let seed=1807;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

  const positions=[],sizes=[];
  for(let i=0;i<3200;i++){
    positions.push(random()*98-49,.16+random()**2*8,random()*98-49);
    sizes.push(.4+random()**3*1.3);
  }
  // WebGPU point primitives are fixed at 1 px. Use a single batch of quads there.
  const geo=tsl?new T.PlaneGeometry(1,1):new T.BufferGeometry();
  if(tsl){
    geo.setAttribute("particleOrigin",new T.InstancedBufferAttribute(new Float32Array(positions),3));
    geo.setAttribute("particleScale",new T.InstancedBufferAttribute(new Float32Array(sizes),1));
  }else{
    geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    geo.setAttribute("particleScale",new T.Float32BufferAttribute(sizes,1));
  }
  const clock={value:0};
  const dust=tsl?new T.InstancedMesh(geo,tsl.createStationDustTsl(sun,clock),sizes.length):new T.Points(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{windSun:{value:sun},windTime:clock},
    vertexShader:`
      uniform vec3 windSun;
      uniform float windTime;
      attribute float particleScale;
      varying float intensity;
      void main(){
        vec3 p=position+vec3(.94,.0,-.48)*windTime;
        p.xz=mod(p.xz+49.,98.)-49.;
        p.y+=.14*sin(p.x*1.6+windTime);
        vec4 v=modelViewMatrix*vec4(p,1.);
        float d=-v.z;
        float facing=max(dot(normalize(p-cameraPosition),windSun),0.);
        intensity=smoothstep(2.0,5.0,d)*(1.-smoothstep(13.,36.,d))*(.16+.84*facing*facing)*particleScale*.68;
        gl_PointSize=clamp(42.*particleScale/max(d,1.),1.,6.0);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying float intensity;
      void main(){
        float r=length(gl_PointCoord-.5);
        float soft=1.-smoothstep(.0,.46,r);
        gl_FragColor=vec4(1.,.67,.30,intensity*soft*soft);
      }`
  }));
  dust.name="sundial-dust";
  dust.frustumCulled=false;
  air.add(dust);
  const flecks=new T.InstancedMesh(new T.PlaneGeometry(.21,.062),
    new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.7}),64);
  flecks.frustumCulled=false;
  flecks.name="sundial-scraps";
  air.add(flecks);
  const start=Array.from({length:64},(_,i)=>{
    const a=random()*Math.PI*2,r=11+random()*19;
    flecks.setColorAt(i,new T.Color([0xe0ba71,0xffd998,0xae6d32][i%3]));
    return [Math.cos(a)*r,random(),Math.sin(a)*r];
  });
  const pose=new T.Object3D();
  const gusts=getDebugParams().arenaAir;
  // Wind moves the scraps up to 9.6 m from their original ring.
  flecks.boundingSphere=new T.Sphere(new T.Vector3(),41);
  let density=1;
  function applyQualityTier(knobs){
    density=knobs.skyExtras===false?0:Math.min(1,knobs.dustMul??1);
    if(dust instanceof T.InstancedMesh)dust.count=Math.round(sizes.length*density);
    else geo.setDrawRange(0,Math.round(sizes.length*density));
    flecks.count=Math.round(64*density);
    air.visible=density>0&&!motion?.matches;
  }
  function update(ms,eye){
    air.visible=density>0&&!motion?.matches;
    if(!air.visible)return;
    const t=ms*.001;
    // Integrate a varying wind speed. Both renderers and the paper share this clock.
    const tier=getQualityTier();
    const detailed=gusts && density===1 && (tier==="high" || tier==="ultra");
    const gust=detailed ? Math.sin(t*.63) : 0;
    const windTime=t+.85*gust;
    clock.value=windTime;
    // Cycle along parallel paths. Shrink each scrap before it wraps to the upwind end.
    for(let i=0;i<flecks.count;i++){
      const [x,h,z]=start[i];
      const drift=(windTime+9+i*1.37)%18-9;
      const px=x+.94*drift, pz=z-.48*drift;
      const radius=Math.hypot(px,pz);
      const size=T.MathUtils.smoothstep(9-Math.abs(drift),0,1.5)
        *T.MathUtils.smoothstep(radius,9.5,11)*(1-T.MathUtils.smoothstep(radius,30,31.5));

      pose.position.set(px,.09+h*(.6+.52*Math.sin(i+t*2))+.48*h*gust*gust,pz);
      const near=detailed && eye ? T.MathUtils.smoothstep(pose.position.distanceToSquared(eye),.64,6.25) : 1;
      pose.scale.setScalar(size*near);
      pose.rotation.set(i+t*2,x+t,.2*i+t*3);
      pose.updateMatrix();
      flecks.setMatrixAt(i,pose.matrix);
    }
    flecks.instanceMatrix.needsUpdate=true;
  }
  function dispose(){
    air.removeFromParent();
    flecks.dispose();
    if(dust instanceof T.InstancedMesh)dust.dispose();
    for(const mesh of [dust,flecks]){
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  applyQualityTier({dustMul:1});
  return {air,update,applyQualityTier,dispose};
}
