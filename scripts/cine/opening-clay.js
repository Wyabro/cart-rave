import { createLighting } from "./opening-light.js";
import * as T from "three";
import { createStage } from "./opening-blockout.js";
import { cupPlayerName } from "../../src/progression/cupPlayerName.js";
import { sampleMotion } from "../../src/ui/cupOpeningShots.js";
import { loadPlayerCustomization } from "../../src/carts/customization.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "../../src/ui/cartPreviewGltf.js";
import { createCupActor } from "../../src/carts/cupCast.js";
import { updateCartFace } from "../../src/carts/cartFace.js";

async function cast(look,player) {
  const mesh=await loadPreviewCartGltf("rave",look.sunglassesStyle);
  preparePreviewCartGltf(mesh,"rave",look.hex,look.pattern);
  const badge=createCupActor("player",{isRave:true,tag:player});
  mesh.add(badge.group);
  const base=new T.Group(), suspension=new T.Group();
  base.add(suspension);
  suspension.position.y=.62;
  suspension.add(mesh);
  mesh.scale.setScalar(.79);
  mesh.position.y=1.26*.79-.62;
  // Leave all four casters on the floor when the basket leans.
  const wheels=mesh.userData.cartVisual.casters.map(c=>{
    base.attach(c.swivelPivot);
    return { c, home:c.swivelPivot.quaternion.clone() };
  });
  const face={mesh,fallEntryTimeMs:null};
  return {
    place(parent,p,yaw,k,s,rear) {
      parent.add(base);
      base.position.set(...p);
      const glance=player?0:s.glance*(.58+.1*p[0]);
      // One employee is still facing sideways when everyone else lines up.
      const late=!player && rear && p[0]===0;
      base.rotation.y=yaw+glance+(late ? .59*(1-Math.min(1,Math.max(0,(s.t-20.3)/.72))):0);
      base.scale.setScalar(k);
      suspension.position.y=.62+(player?s.lift||0:0);
      suspension.rotation.set(player?s.pitch:rear?-.14*s.wobble: .12*s.settle,0,
        player?s.roll:rear?s.wobble*p[0]*.088+(late ? .21*s.late:0):0);
      for(const {c,home} of wheels){
        const pivot=c.swivelPivot;
        const angle=player?s.steer+s.toe*Math.sign(pivot.position.x):glance*.42;
        pivot.quaternion.copy(home);
        if(c.axle==="front")pivot.rotateOnWorldAxis(new T.Vector3(0,1,0),angle);
        if(c.rollPivot)c.rollPivot.rotation[c.wheelRollAxis]=player?-s.travel/.316:
          rear&&p[0]===0&&s.t>26.7?(s.t-26.7)*10:0;
      }
      face.fallEntryTimeMs=(player?s.slump>.24:rear)?1:null;
      updateCartFace(face,0,false);
      updateCartFace(face,1,true);
      updateCartFace(face,501,true);
      return base;
    },
    dispose(){
      for(const {c} of wheels)mesh.attach(c.swivelPivot);
      badge.dispose();
      disposePreviewCartGltf(mesh);
    },
  };
}

export async function createClay(width,height,lit=false){
  const look=loadPlayerCustomization();
  const actors=[];
  try {
    for(let i=0;i<7;i++)actors.push(await cast(look,i===0));
    const material=new T.MeshLambertMaterial({color:0x8a8a8a,flatShading:true});
    const lighting=lit?createLighting():null;
    const sky=new T.HemisphereLight(0xffffff,0x333333,4.4);
    sky.position.set(-.58,1,.32);
    let state, index;
    return createStage(width,height,{
      employee:cupPlayerName(),
      mark(world,t){
        world.overrideMaterial=material;
        if(!lighting)world.add(sky);
        state=sampleMotion(t);
        index=state.beat.set==="tape"?1:0;
        return state;
      },
      place(parent,p,yaw,k,rear){
        lighting?.ground(parent,p,k,state.press);
        return actors[index++].place(parent,p,yaw,k,state,rear);
      },
      light:lighting?.apply,
      dispose(){lighting?.dispose();material.dispose();actors.forEach(a=>a.dispose());},
    });
  }catch(error){actors.forEach(a=>a.dispose());throw error;}
}
