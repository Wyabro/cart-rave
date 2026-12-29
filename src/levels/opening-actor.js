import * as T from "three";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../effects/basketVisuals.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "../ui/cartPreviewGltf.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { bindStageFace } from "../carts/cartFace.js";

import { satinMouth } from "./expressionCast.js";

const UP = new T.Vector3(0, 1, 0);

export async function cast(look,player,dressed,signal=null) {
  const mesh=await loadPreviewCartGltf("rave",look.sunglassesStyle);
  if(signal?.aborted){
    disposePreviewCartGltf(mesh);
    return {mesh:null,place(){return null;},dispose(){}};
  }
  preparePreviewCartGltf(mesh,"rave",look.hex,look.pattern);
  const uniform=dressed && player?look.uniform:"";
  const badge=createCupActor("player",{isRave:true,tag:player,uniform});
  if(dressed && player && !replacesCargo(uniform)){
    syncPreviewBasketOnCart(mesh,look.basketId);
    const limit=performance.now()+12000;
    while(!mesh.userData.themedBasketState?.wrapper?.parent){
      if(signal?.aborted || performance.now()>limit)break;
      await new Promise(requestAnimationFrame);
    }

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
  mesh.updateMatrixWorld(true);
  const pose=bindStageFace(mesh);
  const releaseMouth=satinMouth(mesh,"player");
  return {
    mesh,
    place(parent,p,yaw,k,s,rear) {
      parent.add(base);
      base.position.fromArray(p);
      const poseTime=s.stillTime??s.t;
      const glance=player?0:s.glance*(.58+.1*p[0]);
      // One employee is still facing sideways when everyone else lines up.
      const late=!player && rear && p[0]===0;
      base.rotation.y=yaw+glance+(late ? .59*(1-Math.min(1,Math.max(0,(poseTime-20.3)/.72))):0);
      base.scale.setScalar(k);
      suspension.position.y=.62+(player?Math.min(.012,s.lift??0):s.photoLift??0);
      suspension.rotation.set(player?s.pitch:rear?-.075*s.wobble: .07*s.settle,0,
        player?s.roll:(s.photoLean||0)+(rear?s.wobble*p[0]*.049+(late ? .13*s.late:0):0));
      for(const {c,home} of wheels){
        const pivot=c.swivelPivot;
        const angle=player?s.steer+s.toe*Math.sign(pivot.position.x):glance*.42;
        pivot.quaternion.copy(home);
        if(c.axle==="front")pivot.rotateOnWorldAxis(UP,angle);
        if(c.rollPivot)c.rollPivot.rotation[c.wheelRollAxis]=player?-s.travel/.316:
          rear&&p[0]===0&&poseTime>26.7?(poseTime-26.7)*10:0;
      }
      pose?.(s.face??{fall:s.slump},s.tilt);
      return base;
    },
    dispose(){
      for(const {c} of wheels)mesh.attach(c.swivelPivot);
      delete mesh.userData._themedBasketMountSeq;
      removeThemedBasketFromCart(mesh);
      releaseMouth();
      badge.dispose();
      disposePreviewCartGltf(mesh);
    },
  };
}
