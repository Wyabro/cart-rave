import {it,expect,vi} from "vitest";
import {createLens,focusMark} from "../../src/levels/cinematicLens.js";
import {setQualityTier} from "../../src/utils/qualityMode.js";
import {sampleMotion} from "../../src/ui/cupOpeningShots.js";
import {frameOpening} from "../../src/levels/opening-camera.js";
import {directRoad} from "../../src/ui/roadShots.js";
import {directAward} from "../../src/ui/awardShots.js";
import {directPrinciple} from "../../src/ui/principleShots.js";
import {choreography} from "../../src/ui/expressionShots.js";

it.each([true,false])("has valid optical marks in each scene, steady %s",steady=>{
  const stages=[
    ["opening",75,{renderAt(t){const s=sampleMotion(t);frameOpening(s,steady);return s;},dispose(){}}],
    ["expression",20,choreography({steady})],
    ["principle",20,directPrinciple(steady)],
    ["award",12,directAward(steady)],
    ["road",13,directRoad(steady)]
  ];
  for(const [name,length,stage] of stages){
    let focused=0;
    for(let frame=0;frame<length*30;frame++){
      const state=stage.renderAt(frame/30);
      const mark=focusMark(name,state);
      if(name==="opening"&&state.beat.set==="tape")expect(mark).toBeNull();
      if(!mark)continue;
      expect(mark.every(n=>Number.isFinite(n)&&n>0)).toBe(true);
      expect(mark[0]).toBeGreaterThan(mark[1]);
      focused++;
    }
    expect(focused).toBeGreaterThan(30);
    expect(focused).toBeLessThan(length*30);
    stage.dispose();
  }
});

it("keeps travel and new scenes sharp until they have focus marks",()=>{
  for(const scene of ["travel","new"])expect(focusMark(scene,{t:4.5})).toBeNull();
});

it("pulls focus past the player and leaves the award print sharp",()=>{
  const stage=directAward();
  const mark=t=>focusMark("award",stage.renderAt(t));
  const end=mark(5.1);
  expect(mark(4)[0]).toBeLessThan(end[0]);
  expect(mark(5.1)).toEqual(end);
  expect(mark(6.4)[1]).toBeLessThan(.4);
  expect(mark(9.55)).toBeNull();
  stage.dispose();
});

it("refreshes clip planes and skips the lens for empty frames",()=>{
  const canvas={width:800,height:450};
  let target,uniforms,passes=0;
  const renderer={
    domElement:canvas,
    setRenderTarget(value){if(value)target=value;},
    render(object){
      if(object.isMesh){uniforms=object.material.uniforms;passes++;}
    },
  };
  const lens=createLens(renderer,"lift");
  const disposed=[];
  const draw=(near,far)=>lens.draw({}, {near,far}, {t:3});
  try{
    draw(.1,80);
    expect(target.depthTexture.renderTarget).toBe(target);
    target.depthTexture.addEventListener("dispose",()=>disposed.push("depth"));
    target.addEventListener("dispose",()=>disposed.push("target"));
    draw(.5,200);
    expect(uniforms.clip.value.toArray()).toEqual([.5,200]);
    canvas.width=0;
    draw(.1,30);
    canvas.width=800;
    canvas.height=0;
    draw(.1,30);
    expect(passes).toBe(2);
    expect(uniforms.pixel.value.toArray()).toEqual([450/720/800,1/720]);
  }finally{lens.dispose();}
  expect(disposed).toEqual(["depth","target"]);
});

it("draws Low straight to the screen and picks the film up on High",()=>{
  vi.stubGlobal("devicePixelRatio",1);
  const targets=[],canvas={width:800,height:450};
  let current=null;
  const radii=[];
  const renderer={domElement:canvas,setRenderTarget(value){current=value;},
    render(object){targets.push(current);if(object.isMesh)radii.push(object.material.uniforms.mark.value.z);}};
  const film=createLens(renderer,"lift"),camera={near:.04,far:50};
  try{
    setQualityTier("low");
    film.draw({},camera,{t:3});
    expect(targets).toEqual([null]);
    setQualityTier("high");
    film.draw({},camera,{t:3});
    expect(radii[0]).toBeGreaterThan(0);
    expect(targets.at(-1)).toBeNull();
    expect(targets[1].depthTexture.renderTarget).toBe(targets[1]);
    // The wide shot has no focus mark.
    film.draw({},camera,{t:17});
    expect(radii).toHaveLength(2);
    expect(radii[1]).toBe(0);
    canvas.width=0;
    const before=targets.length;
    film.draw({},camera,{t:3});
    expect(targets.length).toBe(before+1);
  }finally{film.dispose();setQualityTier("high");vi.unstubAllGlobals();}
});

it.each(["nightShift","zeroTolerance","expression","manager","travel"])("meters %s and switches off grain on a still frame",scene=>{
  vi.stubGlobal("devicePixelRatio",1);
  setQualityTier("high");
  const night=scene==="nightShift"||scene==="zeroTolerance";
  const draws=[];
  const renderer={domElement:{width:1280,height:720},setRenderTarget(){},render(object){
    if(!object.isMesh)return;
    const {defines,uniforms}=object.material;
    draws.push([defines.WARM_INTERIOR,uniforms.uGrain.value,uniforms.uFlare.value]);
  }};
  const lens=createLens(renderer,scene);
  try{
    expect(renderer.toneMappingExposure).toBe(night?.62:.91);
    for(const still of [false,true])lens.draw({},{near:.04,far:100},{t:1,still,calm:still});
    expect(draws).toEqual([[night?undefined:1,.016,.18],[night?undefined:1,0,0]]);
  }finally{lens.dispose();vi.unstubAllGlobals();}
});
