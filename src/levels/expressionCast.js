import * as T from "three";
import {loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf} from "../ui/cartPreviewGltf.js";
import {syncPreviewBasketOnCart,removeThemedBasketFromCart} from "../effects/basketVisuals.js";
import {createCupActor,replacesCargo} from "../carts/cupCast.js";
import {updateCartFace} from "../carts/cartFace.js";

export async function dress(id,actor,look,context,signal){
  const mesh=await loadPreviewCartGltf("rave",look.sunglassesStyle);
  if(signal.aborted)return disposePreviewCartGltf(mesh);
  preparePreviewCartGltf(mesh,"rave",look.hex,look.pattern);
  const rig=createCupActor(id,{...context,isRave:true,uniform:look.uniform});
  mesh.add(rig.group);
  mesh.scale.setScalar(.79);
  mesh.position.y=1.26*.79-1;
  actor.body.add(mesh);
  const wheels=mesh.userData.cartVisual.casters.map(c=>{
    actor.base.attach(c.swivelPivot);
    return {c,home:c.swivelPivot.quaternion.clone()};
  });
  const face={mesh,fallEntryTimeMs:null};
  const visor=rig.group.getObjectByName("CupEyewear")??mesh.getObjectByName("SunglassesVisor");
  const axis=new T.Vector3(0,1,0);
  actor.apply=(s,talk)=>{
    const kevin=id==="kevin",player=id==="player";
    const distance=kevin?s.run+s.nudge:player?s.entry+6.1:0;
    for(const {c,home} of wheels){
      c.swivelPivot.quaternion.copy(home);
      if(c.axle==="front")c.swivelPivot.rotateOnWorldAxis(axis,kevin?s.steer:player?s.look:0);
      if(c.rollPivot)c.rollPivot.rotation[c.wheelRollAxis]=-distance/.316;
    }
    rig.update(10,0,talk?"win":"idle");
    face.ramBoostActiveUntilMs=talk?1000:0;
    updateCartFace(face,0,false);
    updateCartFace(face,1,true);
    updateCartFace(face,501,true);
    if(visor){
      visor.rotation.y=kevin?-s.eyes:player?s.look:id==="wayne"&&s.t>=4.9?-.12:0;
    }
  };
  actor.dispose=()=>{
    for(const {c} of wheels)mesh.attach(c.swivelPivot);
    delete mesh.userData._themedBasketMountSeq;
    removeThemedBasketFromCart(mesh);
    rig.dispose();disposePreviewCartGltf(mesh);
  };
  if((id==="player"||look.basketId)&&!replacesCargo(look.uniform)){
    syncPreviewBasketOnCart(mesh,look.basketId);
    const deadline=performance.now()+6000;
    while(!signal.aborted&&!mesh.userData.themedBasketState?.wrapper?.parent&&performance.now()<deadline)
      await new Promise(requestAnimationFrame);
  }
}
