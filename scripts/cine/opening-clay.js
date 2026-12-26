import { cast } from "../../src/levels/opening-actor.js";
import { createSurfaces } from "../../src/levels/opening-surfaces.js";
import { CART_COLORS } from "../../shared/palette.js";
import { createLighting } from "../../src/levels/opening-light.js";
import * as T from "three";
import { createStage } from "./opening-blockout.js";
import { cupPlayerName } from "../../src/progression/cupPlayerName.js";
import { openingTimeline, sampleMotion } from "../../src/ui/cupOpeningShots.js";
import { loadPlayerCustomization } from "../../src/carts/customization.js";
import { createFinish } from "../../src/levels/opening-finish.js";
import { frameOpening } from "../../src/levels/opening-camera.js";
import { gsap } from "gsap";
import { addTeamBuilding } from "./team-building.js";
import { familyRibbon } from "./family-ribbon.js";
import { loadForklift } from "./opening-forklift.js";

// The center cart makes room twice, but its friend only peeks out once.
// Keep the camera on the empty space and hold both poses for the shutter.
function photoActing(){
  const pose={lean:0,peek:0,friend:1,slump:0,tilt:0,lift:0};
  const timeline=gsap.timeline({paused:true,defaults:{ease:"sine.inOut"}});
  for(const beat of openingTimeline)timeline.addLabel(beat.id,beat.startSec);
  timeline.to(pose,{lean:1,duration:.53},"family+=3.97")
    .to(pose,{peek:1,duration:.43},"family+=4.32")
    .to(pose,{lean:0,peek:0,duration:.46},"transfer")
    .to(pose,{friend:0,duration:.4},"family+=4.3")
    .to(pose,{friend:1,duration:.47},"transfer+=.33")
    .to(pose,{lean:1,duration:.53},"portrait+=.19")
    // The glasses lead as he looks for his friend. His mouth goes level,
    // then the basket drops on its springs just as the shutter clicks.
    .to(pose,{tilt:.55,duration:.22},"portrait+=.23")
    .to(pose,{slump:.46,duration:.32},"portrait+=.4")
    .to(pose,{slump:1,tilt:-.48,duration:.32},"portrait+=.77")
    .to(pose,{lift:-.092,lean:1.1,duration:.22},"portrait+=.92")
    .to(pose,{lift:-.046,tilt:-.12,lean:1,duration:.28},"portrait+=1.14");
  return {
    mark(s){
      const t=s.stillTime??s.t;
      timeline.totalTime(t,true);
      s.eye=[0,1.45,9.3];
      s.target=[0,1.78,0];
      s.fov=34;
      const {lean,peek,friend,slump,tilt,lift}=pose;
      s.photoPose={lean,peek,friend,slump,tilt,lift};
    },
    dispose(){timeline.kill();},
  };
}

export async function createClay(width,height,lit=false,dressed=false,options=null){
  const look=loadPlayerCustomization();
  const actors=[];
  try {
    const uniforms=["neonOrange","green","blue","pink","blue","yellow"];
    for(let i=0;i<7;i++){
      const outfit=dressed && i ? {hex:CART_COLORS[uniforms[i-1]].hex,pattern:"classic",sunglassesStyle:"silverMirror"} : look;
      actors.push(await cast(outfit,i===0,dressed));
    }
    const surfaces=dressed?await createSurfaces(cupPlayerName(),!!options,await loadForklift()):null;
    const finish=options?createFinish(height,options,familyRibbon):null;
    if(finish)await addTeamBuilding(finish,width,height);
    const material=new T.MeshLambertMaterial({color:0x8a8a8a,flatShading:true});
    const lighting=lit?createLighting():null;
    const photo=photoActing();
    const sky=new T.HemisphereLight(0xffffff,0x333333,4.4);
    sky.position.set(-.58,1,.32);
    let state, index;
    return createStage(width,height,{
      employee:cupPlayerName(),
      surfaces,
      finish,
      checkLens:options?.camera?checkLens:null,
      mark(world,t){
        world.overrideMaterial=dressed?null:material;
        if(!lighting)world.add(sky);
        state=sampleMotion(t);
        // Two separate holds inside the offer keep both the gag and prize.
        if(options?.reducedMotion && state.beat.set==="tape"){
          const still={orientation:16.5,family:23.5,transfer:28.5,portrait:33.5,offer:t<55+77/24?57.5:58.208};
          const stillTime=still[state.beat.id];
          state={...sampleMotion(stillTime), stillTime, t, elapsed:state.elapsed, tapeSec:state.tapeSec};
        }
        if(["family","transfer","portrait"].includes(state.beat.id))photo.mark(state);
        if(options?.camera)frameOpening(state,options.steadyCamera||options.reducedMotion);
        if(dressed)state.profile={...look,name:cupPlayerName()};
        index=state.beat.set==="tape"?(dressed&&!state.load?4:1):0;
        return state;
      },
      place(parent,p,yaw,k,rear){
        lighting?.ground(parent,p,k,state.press);
        const actor=actors[index++];
        if(!state.photoPose)return actor.place(parent,p,yaw,k,state,rear);
        const {lean,peek,friend,slump,tilt,lift}=state.photoPose;
        const center=p[0]===0;
        const photoLean=rear ? (center?-.32:p[0]<0?-.05:0)*peek : (center?.335:p[0]>0?.04:0)*lean;
        const reaction=rear?{slump:center?friend:1}:center?{slump,tilt,photoLift:lift}:{};
        return actor.place(parent,p,yaw,k,{...state,photoLean,...reaction},rear);
      },
      light:lighting?.apply,
      dispose(){photo.dispose();finish?.dispose();surfaces?.dispose();lighting?.dispose();material.dispose();actors.forEach(a=>a.dispose());},
    });
  }catch(error){actors.forEach(a=>a.dispose());throw error;}
}

// A sphere around the lens encloses the full near plane, even at the
// widest review aspect. Test the transformed meshes, including actor parts.
function checkLens(world,camera,s){
  const near=camera.near;
  const halfHeight=Math.tan(camera.fov*Math.PI/360);
  const wide=Math.tan(s.fov*Math.PI/360)*Math.hypot(1,844/(390*.87));
  const radius=near*Math.hypot(1,Math.max(wide,halfHeight*Math.hypot(1,camera.aspect)));
  const box=new T.Box3();
  let gap=Infinity;
  world.updateMatrixWorld(true);
  world.traverseVisible(o=>{
    if(!o.isMesh||o.material.blending===T.AdditiveBlending)return;
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    const d=box.distanceToPoint(camera.position)-radius;
    if(!(d>.01))throw Error('Lens clearance '+d+' at '+s.t+' s in '+s.beat.id+' near '+(o.name||o.geometry.type)+' '+JSON.stringify(box));
    gap=Math.min(d,gap);
  });
  return gap;
}
