import { cast } from "../../src/levels/opening-actor.js";
import { createSurfaces } from "../../src/levels/opening-surfaces.js";
import { CART_COLORS } from "../../shared/palette.js";
import { createLighting } from "../../src/levels/opening-light.js";
import * as T from "three";
import { createStage } from "./opening-blockout.js";
import { cupPlayerName } from "../../src/progression/cupPlayerName.js";
import { sampleMotion } from "../../src/ui/cupOpeningShots.js";
import { loadPlayerCustomization } from "../../src/carts/customization.js";
import { createFinish } from "../../src/levels/opening-finish.js";
import { frameOpening } from "../../src/levels/opening-camera.js";

export async function createClay(width,height,lit=false,dressed=false,options=null){
  const look=loadPlayerCustomization();
  const actors=[];
  try {
    const uniforms=["neonOrange","green","blue","pink","blue","yellow"];
    for(let i=0;i<7;i++){
      const outfit=dressed && i ? {hex:CART_COLORS[uniforms[i-1]].hex,pattern:"classic",sunglassesStyle:"silverMirror"} : look;
      actors.push(await cast(outfit,i===0,dressed));
    }
    const surfaces=dressed?await createSurfaces(cupPlayerName(),!!options):null;
    const finish=options?createFinish(height,options):null;
    const material=new T.MeshLambertMaterial({color:0x8a8a8a,flatShading:true});
    const lighting=lit?createLighting():null;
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
        // The reduced-motion tape uses one held photograph per shot.
        if(options?.reducedMotion && state.beat.set==="tape"){
          const still={orientation:16.5,family:23.5,transfer:28.5,portrait:33.5,offer:55};
          const stillTime=still[state.beat.id];
          state={...sampleMotion(stillTime), stillTime, t, elapsed:state.elapsed, tapeSec:state.tapeSec};
        }
        if(options?.camera)frameOpening(state,options.steadyCamera||options.reducedMotion);
        if(dressed)state.profile={...look,name:cupPlayerName()};
        index=state.beat.set==="tape"?(dressed&&!state.load?4:1):0;
        return state;
      },
      place(parent,p,yaw,k,rear){
        lighting?.ground(parent,p,k,state.press);
        return actors[index++].place(parent,p,yaw,k,state,rear);
      },
      light:lighting?.apply,
      dispose(){finish?.dispose();surfaces?.dispose();lighting?.dispose();material.dispose();actors.forEach(a=>a.dispose());},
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
