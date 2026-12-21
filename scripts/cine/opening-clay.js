import { createSurfaces } from "./opening-surfaces.js";
import { CART_COLORS } from "../../shared/palette.js";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../../src/effects/basketVisuals.js";
import { createLighting } from "./opening-light.js";
import * as T from "three";
import { createStage } from "./opening-blockout.js";
import { cupPlayerName } from "../../src/progression/cupPlayerName.js";
import { sampleMotion } from "../../src/ui/cupOpeningShots.js";
import { loadPlayerCustomization } from "../../src/carts/customization.js";
import { createFinish } from "./opening-finish.js";
import { frameOpening, checkLens } from "./opening-camera.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "../../src/ui/cartPreviewGltf.js";
import { createCupActor, replacesCargo } from "../../src/carts/cupCast.js";
import { updateCartFace } from "../../src/carts/cartFace.js";

async function cast(look,player,dressed) {
  const mesh=await loadPreviewCartGltf("rave",look.sunglassesStyle);
  preparePreviewCartGltf(mesh,"rave",look.hex,look.pattern);
  const uniform=dressed && player?look.uniform:"";
  const badge=createCupActor("player",{isRave:true,tag:player,uniform});
  if(dressed && player && !replacesCargo(uniform)){
    syncPreviewBasketOnCart(mesh,look.basketId);
    const limit=performance.now()+12000;
    while(!mesh.userData.themedBasketState?.wrapper?.parent){
      if(performance.now()>limit)throw Error("Basket failed to mount: "+look.basketId);
      await new Promise(requestAnimationFrame);
    }
    if(mesh.userData.themedBasketState.basketId!==look.basketId)throw Error("Wrong cargo");
  }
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
      const poseTime=s.stillTime??s.t;
      const glance=player?0:s.glance*(.58+.1*p[0]);
      // One employee is still facing sideways when everyone else lines up.
      const late=!player && rear && p[0]===0;
      base.rotation.y=yaw+glance+(late ? .59*(1-Math.min(1,Math.max(0,(poseTime-20.3)/.72))):0);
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
          rear&&p[0]===0&&poseTime>26.7?(poseTime-26.7)*10:0;
      }
      face.fallEntryTimeMs=(player?s.slump>.24:rear)?1:null;
      updateCartFace(face,0,false);
      updateCartFace(face,1,true);
      updateCartFace(face,501,true);
      return base;
    },
    dispose(){
      for(const {c} of wheels)mesh.attach(c.swivelPivot);
      removeThemedBasketFromCart(mesh);
      badge.dispose();
      disposePreviewCartGltf(mesh);
    },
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
