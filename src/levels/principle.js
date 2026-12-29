import {createLens} from "./cinematicLens.js";
import {voiceCenter,shotAspect} from "./shotTiming.js";
import {bakeWeight,faceAt,loudness,visorAt} from "../ui/cupActing.js";
import * as T from "three";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {looks} from "../ui/cupLooks.js";
import {directPrinciple,principleBeats} from "../ui/principleShots.js";
import {dress} from "./expressionCast.js";
import {buildMug} from "./expressionMug.js";
import {footprint} from "../ui/cupOpeningShots.js";
import {buildProduceBay} from "./produceBay.js";
import {lettering} from "./produceProps.js";
import {surface} from "./opening-prints.js";

// Match the Produce wall behind Dennis, his empty seat and Gary's last look.
function enamelPanels({world,group,own}){
  const panel=group(world,5.506,1.73,0);
  panel.rotation.y=-Math.PI/2;
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=768;
  const g=canvas.getContext("2d");
  surface(g,"paint");
  const wash=g.createLinearGradient(0,0,0,768);
  wash.addColorStop(0,"#315459");wash.addColorStop(.52,"#2d7784");wash.addColorStop(1,"#143143");
  g.globalCompositeOperation="multiply";
  g.fillStyle=wash;g.fillRect(0,0,768,768);
  g.globalCompositeOperation="source-over";
  for(let i=0;i<768;i+=96){
    g.fillStyle="#14263365";g.fillRect(i,0,3,768);
    g.fillStyle="#e5faff33";g.fillRect(i+3,0,3,768);
  }
  for(const y of [68,79,688,699]){
    g.fillStyle="#d5ac66";g.fillRect(0,y,768,5);
  }
  const map=lettering(canvas,own);
  map.wrapS=T.RepeatWrapping;map.repeat.x=2;
  const enamel=own(new T.MeshStandardMaterial({map,roughness:.47,metalness:.09}));
  const wall=new T.Mesh(own(new T.PlaneGeometry(6.88,3.44)),enamel);
  wall.userData.noShadow=true;
  panel.add(wall);
}

export function createPrinciple(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass);
}

export function createBayScene(canvas,context,pass=8,scene=null){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const world=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.04,50);
  const abort=new AbortController(),resources=new Set();
  function own(obj){resources.add(obj);return obj;}
  const cube=own(new T.BoxGeometry());
  const title=scene?.name??"principle";
  const lens=pass>=5?own(createLens(renderer,title)):null;
  function group(parent,x=0,y=0,z=0){
    const o=new T.Group();
    o.position.set(x,y,z);parent.add(o);return o;
  }
  function box(parent,x,y,z,w,h,d,color,geo=cube){
    const m=new T.Mesh(geo,own(new T.MeshStandardMaterial({color})));
    m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const motion=(scene?.direct??directPrinciple)(context.steady||context.reducedMotion);
  const manager=scene?.name==="manager";
  const missing=manager||scene?.name==="dennis";
  const refreshments=scene?.name==="refreshments";
  const road=scene?.name==="road",lift=scene?.name==="lift";
  const cast={},outfits=looks(context.imitation);
  for(const [id,look] of Object.entries(outfits)){
    if(!missing&&!refreshments&&(road||lift?id==="gary":scene&&(id==="kevin"||id==="karen")))continue;
    const base=group(world),body=group(base,0,1);
    cast[id]={base,body};
    if(manager&&id!=="gary"){base.visible=false;continue;}
    if(pass===1){
      box(body,0,.28,.057,footprint.width,footprint.height-.56,2.073,look.hex);
      for(const x of [-.733,.733])for(const z of [-.568,.53])box(base,x,.316,z,.23,.632,.632,0xffffff);
      const arrow=own(new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(0,1,0),1.8,0xffff00));
      body.add(arrow);
    }
  }
  const kit={world,own,group,box,cast,pass,signal:abort.signal,award:scene?.name==="award",refreshments,missing};
  const bay=road||lift?scene.build(kit):buildProduceBay(kit);
  if(pass>=4&&(!scene||missing))enamelPanels(kit);
  const staging=road||lift?bay:scene?.build(kit);
  const mug=group(cast.wayne.body,road?.746:.876,-.125,-1.045);
  const {coffee,straw}=buildMug(mug,own,box,group);
  coffee.visible=false;
  const sticker=mug.children.find(o=>o.material?.map);
  if(sticker)sticker.rotation.y=.49;
  world.background=new T.Color(0x182137);
  if(pass===2||pass===3)world.overrideMaterial=own(new T.MeshStandardMaterial({color:0x8a8a8a}));
  const fill=new T.HemisphereLight(0xffffff,0x3e2a30,pass<3?4.4:lift?1.5:1.18);
  world.add(fill);
  const rim=new T.PointLight(0x95eeff,0,9);
  rim.position.set(-6.4,2.3,1.34);world.add(rim);
  if(pass>=3){
    const key=new T.DirectionalLight(0xffdfa5,2.75);
    key.position.set(4,8,5);world.add(key);
    renderer.shadowMap.enabled=key.castShadow=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    key.shadow.mapSize.set(2048,2048);
    Object.assign(key.shadow.camera,{left:-9,right:9,bottom:-9,top:9,far:30});
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias=.009;own(key.shadow);
    const lamp=new T.PointLight(0xffbf78,17,8);
    lamp.position.set(.8,3.6,-2);world.add(lamp);
    // A cool edge from behind lifts paint off the shelves.
    const back=new T.DirectionalLight(0x9cc4ff,road||lift?1.1:.85);
    back.position.set(-5,4.5,-6);world.add(back);
    if(!scene){
      fill.intensity=.62;
      key.intensity=1.78;
      key.shadow.radius=3;
      lamp.position.set(1.45,3.4,-1.43);
      lamp.intensity=26;
      back.intensity=1.1;
      // A narrow spill from the open shutter picks up Gary's tires before
      // they reach the warm pool at the produce display.
      rim.position.set(-5.68,1.13,-.88);
      rim.distance=5.8;
    }
    staging?.lighting?.({fill,lamp,key,back});
    // Keep daylight on the road and the manager's animated freezer lighting.
    // Let the practicals carry faces in the enclosed loading bays.
    if(!road&&!manager){
      fill.intensity*=lift?.68:.61;
      key.color.lerp(new T.Color(0xffcf98),.28);
      back.intensity*=1.1;
    }
  }
  if(pass>=5){
    const room=new RoomEnvironment(),gen=new T.PMREMGenerator(renderer);
    world.environment=own(gen.fromScene(room,.05)).texture;
    room.dispose();gen.dispose();world.environmentIntensity=road?.23:.17;
    world.fog=new T.Fog(0x423448,7,25);
  }
  const ready=pass===1?Promise.resolve():Promise.all([bay.ready,staging?.ready,...Object.entries(cast).filter(([id])=>!manager||id==="gary").map(([id,a])=>
    dress(id,a,outfits[id],context,abort.signal))]).then(()=>{
      if(abort.signal.aborted)return;
      for(const pivot of cast.gary?.wheels??[]){
        const bounds=new T.Box3().setFromObject(pivot,true);
        const center=bounds.getCenter(new T.Vector3());
        for(const side of [-1,1]){
          const tire=group(cast.gary.base,side<0?bounds.min.x:bounds.max.x,center.y,center.z);
          tire.rotation.y=side*Math.PI/2;
          if(missing)pivot.attach(tire);
          box(tire,0,0,0,1,1,1,0xfff6df,own(new T.TorusGeometry(.202,.046,12,48)));
          box(tire,0,0,.017,1,1,1,0xffbd52,own(new T.TorusGeometry(.15,.013,8,48)));
        }
      }
      const tie=cast.gary?.body.getObjectByName("PerfectTie");
      if(tie){tie.position.set(0,-1.335,-1.31);tie.scale.y=.45;}
      staging?.portrait?.(renderer);
      world.traverse(o=>{if(o instanceof T.Mesh&&!o.userData.noShadow)o.castShadow=true;});
    });
  /** @returns {Record<string,number[]>} x, z, yaw, pitch and optional lift height for each cart */
  function posesAt(s){
    return staging?staging.poses(s):{
      gary:[s.x,0,-Math.PI/2,s.pride+s.down],
      kevin:[-1.98,-3.22,-2.66,s.ask],wayne:[.74,-3.22,2.88,s.nod],
      karen:[-4.71,3.05,.18,0],player:[-2.23,3.2,-.51-s.player,0],
    };
  }
  function poseCompression(s){
    if(title==="dennis")return .031*s.windup;
    if(manager&&s.id==="refrigeration"){
      const load=Math.max(0,s.elapsed-1.23),lock=Math.max(0,s.elapsed-2.99);
      return .034*load*8*Math.exp(1-load*8)+.047*lock*13*Math.exp(1-lock*13);
    }
    return 0;
  }
  const length=(scene?.beats??principleBeats).reduce((end,b)=>Math.max(end,b.startSec+(b.pictureDuration??b.duration)),0);
  const weight=context.reducedMotion||pass<2?null:bakeWeight(t=>posesAt(motion.renderAt(t)),length);
  function renderAt(t,shot=null,elapsed=0,compileOnly=false){
    const s=motion.renderAt(t);
    const poses=posesAt(s),clock=s.storyTime??s.t;
    const samples=shot?.voice?.getChannelData(0);
    const center=samples?voiceCenter(shot,elapsed):null;
    const speaker=shot?.line?.split("_")[lift||shot?.line?.startsWith("GARY_")?0:1]?.toLowerCase();
    Object.keys(poses).forEach(id=>{
      const [x,z,yaw,pitch,height=0]=poses[id];
      const actor=cast[id],heard=center!==null&&speaker===id;
      const [tip,roll]=weight?weight(id,s.t):[0,0];
      const nod=heard&&weight?Math.min(.014,.08*loudness(samples,center,7200,24)):0;
      actor.base.position.set(x,height,z);actor.base.rotation.y=yaw;
      actor.body.rotation.x=-pitch-tip-nod;
      actor.body.rotation.z=roll;
      // The hauler alone moves the wheels vertically. Weight transfer at
      // the clamp and transport stops loads the springs under the basket.
      const compression=id==="gary"&&weight ? poseCompression(s) : 0;
      actor.body.position.y=1-compression;
      actor.base.visible=!!staging||!(id==="gary"&&(s.id==="dennis"||s.t>=17.55&&s.t<18.32));
      const pose=staging?staging.acting(id,s):{travel:id==="gary"?x+6.55:0,glance:id==="gary"?s.eyes:id==="kevin"?s.look:0};
      const talk=heard?Math.min(1,9*loudness(samples,center,2400,6)):0;
      actor.apply?.({...pose,t:clock},faceAt(title,id,clock,Math.max(talk,pose.chew??0)),visorAt(title,id,clock));
    });
    straw.rotation.z=.08*s.sip;
    rim.intensity=pass>=3?25*s.light:0;
    if(refreshments||missing)bay.pose({...s,door:4,compression:0,settle:0,page:0});
    if(staging)staging.pose(s,rim);else bay.pose(s);
    const [x,y,z,a,b,d,fov]=s.camera;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    camera.far=s.roof?1100:50;
    camera.aspect=shotAspect(w,h,camera.aspect);
    camera.fov=2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,1.47/camera.aspect))*180/Math.PI;
    camera.updateProjectionMatrix();camera.position.set(x,y,z);camera.lookAt(a,b,d);
    if(compileOnly)renderer.compile(world,camera);
    else if(lens)lens.draw(world,camera,{...s,still:!!context.reducedMotion,calm:context.reducedMotion||context.flashes===false});
    else renderer.render(world,camera);
    let clearance=Infinity;
    if(pass===6){
      const bounds=new T.Box3();
      world.traverseVisible(o=>{
        if(!(o instanceof T.Mesh))return;
        if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
        bounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        const distance=bounds.distanceToPoint(camera.position);
        // Check all instances (including the produce shelves) and the actual
        // surfaces inside the overlapping city and sky bounds on the roof.
        if((s.roof&&distance<=.05)||o instanceof T.InstancedMesh){
          clearance=Math.min(clearance,surfaceGap(o,camera.position,bounds));
        }else clearance=Math.min(clearance,distance);
      });
    }
    return {...s,poses,clearance,aspect:camera.aspect,fov:camera.fov,lightPower:rim.intensity};
  }
  // The inspection pass uses the actual morphed mouth and the highest collar vertex.
  function checkTie(){
    const actor=cast.gary;
    const point=new T.Vector3();
    const local=actor.body.matrixWorld.clone().invert();
    function edge(name,sign){
      const part=actor.body.getObjectByName(name);
      let limit=-Infinity;
      for(let i=0;i<part.geometry.attributes.position.count;i++){
        part.getVertexPosition(i,point);
        point.applyMatrix4(part.matrixWorld).applyMatrix4(local);
        limit=Math.max(limit,sign*point.y);
      }
      return sign*limit;
    }
    return edge("tripo_part_7",-1)-edge("PerfectTie",1);
  }
  // Draw a few moments of each shot while the canvas is hidden. Otherwise the
  // first look at a new prop stops the film to build its materials.
  async function warm(shots,signal,deadline=Infinity){
    const until=Math.min(deadline,performance.now()+6000);
    // The lift reveals a hallway and a whole rooftop at the end. Sample
    // those cuts before spending the budget on additional interior frames.
    const fullLift=lift&&shots.length>1;
    const parts=fullLift?[0,.4,.99]:[0,.2,.4,.6,.8,.99];
    const order=new Set();
    if(fullLift){
      order.add(shots[0]);
      const hall=shots.find(shot=>shot.id==="derg_reveal");
      if(hall)order.add(hall);
      order.add(shots.at(-1));
      // These three sets have different lights. Queue all three shader
      // variants before the first hidden draw waits for the cabin shaders.
      for(const shot of order){
        if(signal?.aborted||performance.now()>=until)return;
        renderAt(shot.startSec,null,0,true);
      }
    }
    for(const shot of shots)order.add(shot);
    for(const shot of order)for(const part of parts){
      if(signal?.aborted||performance.now()>=until)return;
      renderAt(shot.startSec+(shot.pictureDuration??shot.duration)*part);
      await new Promise(done=>setTimeout(done));
    }
  }
  return {ready,warm,renderAt,checkTie,render(shot,t){
    const duration=shot.pictureDuration??(scene?.beats??principleBeats).find(b=>b.id===shot.id).duration;
    renderAt(shot.startSec+Math.min(t,duration-.00001),shot,t);
  },dispose(){
    abort.abort();motion.dispose();staging?.dispose?.();
    for(const a of Object.values(cast))a.dispose?.();
    for(const r of resources)r.dispose();
    // The exporter can reuse this canvas for a second stage after an additive glass pass.
    renderer.resetState();
    renderer.dispose();
    if(pass>=8)renderer.forceContextLoss?.();
  }};
}

function surfaceGap(mesh,point,bounds){
  const {geometry:g}=mesh,positions=g.attributes.position;
  const triangle=new T.Triangle(),nearest=new T.Vector3(),matrix=new T.Matrix4();
  const instanced=mesh instanceof T.InstancedMesh;
  let gap=Infinity;
  const vertex=(target,i)=>target.fromBufferAttribute(positions,g.index?g.index.getX(i):i).applyMatrix4(matrix);
  for(let k=0;k<(instanced?mesh.count:1);k++){
    if(instanced){
      mesh.getMatrixAt(k,matrix);
      matrix.premultiply(mesh.matrixWorld);
    }else matrix.copy(mesh.matrixWorld);
    const distance=bounds.copy(g.boundingBox).applyMatrix4(matrix).distanceToPoint(point);
    if(distance>.05){gap=Math.min(gap,distance);continue;}
    for(let i=0;i<(g.index?.count??positions.count);i+=3){
      vertex(triangle.a,i);vertex(triangle.b,i+1);vertex(triangle.c,i+2);
      triangle.closestPointToPoint(point,nearest);
      gap=Math.min(gap,nearest.distanceTo(point));
    }
  }
  return gap;
}
