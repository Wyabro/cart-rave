import * as T from "three";
import {loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf} from "../ui/cartPreviewGltf.js";
import {syncPreviewBasketOnCart,removeThemedBasketFromCart} from "../effects/basketVisuals.js";
import {createCupActor,replacesCargo} from "../carts/cupCast.js";

// One soft footprint per cart. Paint the tighter tyre shadows at the actual
// caster pivots so the suspension can move independently of the contact.
export function createCartContact(base,wheels){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=192;
  const g=canvas.getContext("2d");
  g.translate(96,96);
  g.scale(64,64);
  function shade(x,z,w,h,alpha){
    g.save();
    g.translate(x,z);
    g.scale(w,h);
    const spot=g.createRadialGradient(0,0,0,0,0,1);
    spot.addColorStop(0,"#060616");
    spot.addColorStop(.44,"#060616aa");
    spot.addColorStop(1,"#06061600");
    g.globalAlpha=alpha;
    g.fillStyle=spot;
    g.fillRect(-1,-1,2,2);
    g.restore();
  }
  shade(0,0,1.34,1.46,.68);
  for(const {c} of wheels){
    const {x,z}=c.swivelPivot.position;
    shade(x,z,.34,.42,.59);
    shade(x,z,.18,.21,.92);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  material.allowOverride=false;
  const shadow=new T.Mesh(new T.PlaneGeometry(3,3),material);
  shadow.userData.noShadow=true;
  shadow.visible=false; // The award portrait is taken before the first floor pose.
  base.add(shadow);
  return {
    update(){
      // The night cast jumps and pitches back around the rear axle. Undo
      // both in local space, leaving the shade flat on the moving set.
      const pitch=base.rotation.x, height=base.position.y/base.scale.y;
      // Clear the entrance mat (30 mm), lift threshold and paint.
      const y=.034-height;
      shadow.visible=true;
      shadow.position.set(0,y*Math.cos(pitch),-y*Math.sin(pitch));
      shadow.rotation.x=-Math.PI/2-pitch;
      material.opacity=1/(1+3*Math.max(0,height));
    },
    dispose(){
      shadow.removeFromParent();
      shadow.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}

// Garage previews share paint and visor maps. Only the actor owns these copies.
function finishChassis(mesh, mouth, id, night) {
  /** Track cloned materials on `mesh` so we restore originals before `disposePreviewCartGltf`. */
  /** @type {Array<{ mesh: T.Mesh, original: T.Material | T.Material[] }>} */
  const replacedMaterials = [];
  /** @type {Map<T.Material, T.Material>} */
  const clonedMaterialMap = new Map();

  /** @param {T.Mesh} targetMesh @param {number} [slot] @returns {T.Material | null} */
  function cloneMeshMaterial(targetMesh, slot) {
    const original = targetMesh.material;
    const orig = Array.isArray(original) ? original[slot] : original;
    if (!orig) return null;
    let clone = clonedMaterialMap.get(orig);
    if (!clone) {
      clone = orig.clone();
      clonedMaterialMap.set(orig, clone);
    }
    replacedMaterials.push({ mesh: targetMesh, original });
    if (Array.isArray(original)) {
      targetMesh.material = original.slice();
      targetMesh.material[slot] = clone;
    } else {
      targetMesh.material = clone;
    }
    return clone;
  }

  // Ground un-tonemapped wireframe neon glow on isolated preview mesh materials
  // while keeping Gary's green and Kevin's color unmistakably readable under AgX.
  const isTactical = id === "earl" || id === "greg";

  mesh.traverse((child) => {
    const m = /** @type {any} */ (child);
    if (!m.isMesh || m === mouth || m.userData?.isThemeProp) return;
    const role = m.userData?.raveGltfPartRole;
    if (!night && m.name === "SunglassesVisor" && m.visible) {
      // Split visors use [frame, lens]. Keep the frame and the preview array untouched.
      const lens = /** @type {any} */ (cloneMeshMaterial(m, 1));
      if (lens) {
        lens.toneMapped = true;
        lens.envMapIntensity *= .48;
        lens.emissiveIntensity *= .55;
      }
      return;
    }
    // Keep the original paint response. Ease the neon on the unlit roof.
    if (role !== "body" && role !== "trim") return;
    if (!isTactical && !night) return;
    const mat = /** @type {any} */ (cloneMeshMaterial(m));
    if (!mat) return;
    if (!isTactical) {
      mat.emissiveIntensity *= .72;
      return;
    }
    mat.toneMapped = true;
    mat.emissiveIntensity = Math.min(mat.emissiveIntensity * .35, .28);
    mat.roughness = Math.max(mat.roughness, .34);
    mat.needsUpdate = true;
  });

  return () => {
    // Restore original preview materials so `disposePreviewCartGltf` cleans them cleanly.
    for (const { mesh: targetMesh, original } of replacedMaterials) {
      targetMesh.material = original;
    }
    replacedMaterials.length = 0;
    for (const material of clonedMaterialMap.values()) material.dispose();
    clonedMaterialMap.clear();
  };
}

// The preview loader also serves the garage. Keep this finish local to the
// performance and restore the original before the loader releases its instance.
export function satinMouth(mesh,actorId="",night=false){
  const mouth=mesh.getObjectByName("tripo_part_7");
  const original=mouth?.material;
  if(!original?.isMeshStandardMaterial)return ()=>{};
  const releaseChassis=actorId ? finishChassis(mesh,mouth,actorId,night) : null;
  const geometry=mouth.geometry;
  const satin=original.clone();
  satin.emissiveIntensity=.1;
  satin.metalness=.34;
  satin.roughness=.56;
  if(satin.isMeshPhysicalMaterial)satin.clearcoat=.12;
  if(actorId){
    // The lip poses and brows share tripo_part_7. Keep the authored lip
    // positions and palette, including the dark gap behind the teeth.
    const face=mouth.geometry=geometry.clone();
    // The five-swatch GLTF palette has a darker lip beside the hot pink.
    const uv=face.attributes.uv;
    if(uv)for(let i=0;i<uv.count;i++){
      if(Math.floor(uv.getX(i)*5)===3)uv.setX(i,.9);
    }
    // Boost has the only open jaw with a full-width lip. Level its upturned
    // corners for dialogue so a stressed syllable doesn't turn into a laugh.
    const names=mouth.morphTargetDictionary;
    const jaw=face.morphAttributes.position[names.boost];
    for(let i=0;i<jaw.count;i++){
      if(geometry.attributes.position.getY(i)>.12)continue;
      const side=(jaw.getZ(i)-.0085)/.145;
      const bend=actorId==="earl" ? .053 : .071;
      jaw.setY(i,.76*jaw.getY(i)+.018-bend*side*side);
      // Leave room for Greg's handlebar without moving its reveal or brows.
      if(actorId==="greg"){
        for(const attr of [face.attributes.position,...face.morphAttributes.position]){
          attr.setY(i,attr.getY(i)-.029);
        }
      }
    }
    // The neutral, boost and hit poses fold the brows into the frame.
    // Give those poses a full brow so quiet speech cannot collapse it.
    const rest=names[actorId==="earl"?"charge":"fall"];
    const clearance=(actorId==="earl" || actorId==="greg") ? .018 : .004;
    if(rest!=null)for(const key of ["position","normal"]){
      const targets=face.morphAttributes[key];
      if(!targets)continue;
      const source=geometry.morphAttributes[key][rest];
      const neutral=[face.attributes[key],targets[names.boost],targets[names.hit]];
      // Greg's taller gold rims leave less space for the worried arc.
      if(actorId==="greg")neutral.push(targets[names.fall]);
      const stern=new T.Vector3(),point=new T.Vector3();
      for(let i=0;i<source.count;i++){
        if(geometry.attributes.position.getY(i)<=.12)continue;
        point.fromBufferAttribute(source,i);
        if(actorId==="greg"){
          stern.fromBufferAttribute(geometry.morphAttributes[key][names.charge],i);
          point.lerp(stern,.24);
          if(key==="normal")point.normalize();
        }
        for(const attr of neutral){
          attr.setXYZ(i,point.x,point.y,point.z);
        }
        if(key==="position")for(const attr of [face.attributes.position,...targets]){
          attr.setY(i,attr.getY(i)+clearance);
        }
      }
    }
    face.computeBoundingBox();
    face.computeBoundingSphere();
    if(actorId==="earl" || actorId==="greg"){
      // Keep the lip silhouette readable against the two dark uniforms.
      satin.emissiveMap=null;
      satin.emissive.setHex(0x62778f);
      satin.emissiveIntensity=.13;
    }
    satin.toneMapped=true;
  }
  mouth.material=satin;
  return ()=>{
    if(actorId){
      mouth.geometry.dispose();
      mouth.geometry=geometry;
    }
    releaseChassis?.();
    mouth.material=original;
    satin.dispose();
  };
}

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
  actor.wheels=wheels.map(({c})=>c.rollPivot).filter(Boolean);
  const contact=createCartContact(actor.base,wheels);
  const mouth=/** @type {T.Mesh|undefined} */(mesh.getObjectByName("tripo_part_7"));
  const releaseMouth=satinMouth(mesh,id);
  const visor=rig.group.getObjectByName("CupEyewear")??mesh.getObjectByName("SunglassesVisor");
  // Translate in cart space. GLTF visors have their own local axes and rest rotation.
  const rest=visor?.position.clone();
  const restAngle=visor?.quaternion.clone();
  const up=new T.Vector3(0,1,0);
  const lateral=new T.Vector3(1,0,0);
  const forward=new T.Vector3();
  if(visor){
    mesh.updateWorldMatrix(true,true);
    const local=new T.Matrix4().copy(visor.parent.matrixWorld).invert().multiply(mesh.matrixWorld);
    const origin=new T.Vector3().setFromMatrixPosition(local);
    lateral.applyMatrix4(local).sub(origin);
    up.applyMatrix4(local).sub(origin);
    forward.crossVectors(lateral,up).normalize();
  }
  const axis=new T.Vector3(0,1,0);
  /** @param {Record<string,number>} face mouth weights for this frame */
  actor.apply=(s,face,cant=null)=>{
    contact.update();
    const kevin=id==="kevin",player=id==="player";
    // Kevin reverses into the space. Opposite wheels roll in opposite directions on a pivot.
    const travel=s.travel??(kevin?s.run-2*Math.max(0,s.run-2.46)-Math.max(0,s.side-1.8)
      :player?s.entry+6.1:0);
    const turn=s.travel!=null?(s.turn??0):kevin?s.yaw-1.57:player?s.look:id==="karen"?actor.base.rotation.y+1.65:0;
    for(const {c,home} of wheels){
      c.swivelPivot.quaternion.copy(home);
      if(c.axle==="front")c.swivelPivot.rotateOnWorldAxis(axis,s.travel!=null?(s.steer??0)+(s.toe??0)*Math.sign(c.swivelPivot.position.x):kevin?s.steer:player?s.look:0);
      const distance=travel+turn*c.swivelPivot.position.x;
      if(c.rollPivot)c.rollPivot.rotation[c.wheelRollAxis]=-distance/.316;
    }
    // Idle accessories sample scene time directly so seeks never accumulate motion.
    rig.update(0,context.reducedMotion?0:(s.t??0),"idle");
    const weights=mouth?.morphTargetInfluences,indices=mouth?.morphTargetDictionary;
    if(weights&&indices){
      for(const key in face)if(indices[key]!=null)weights[indices[key]]=face[key];
    }
    if(visor){
      const glance=s.glance??(kevin?s.eyes:id==="wayne"?-s.wayne:0);
      visor.position.copy(rest).addScaledVector(up,(s.adjust??0)
        +.034*face.hop+.014*face.boost-.018*face.charge-.022*face.fall);
      visor.position.addScaledVector(lateral,T.MathUtils.clamp(glance,-1,1)*.025);
      if(cant!=null&&!context.reducedMotion){
        visor.quaternion.copy(restAngle);
        if(cant)visor.rotateOnWorldAxis(forward,T.MathUtils.clamp(cant,-.044,.044));
      }
    }
  };
  actor.dispose=()=>{
    releaseMouth();
    contact.dispose();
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
