import {voiceCenter,shotAspect} from "./shotTiming.js";
import {createLens} from "./cinematicLens.js";
import {bakeWeight,faceAt,loudness,visorAt} from "../ui/cupActing.js";
import {buildMug} from "./expressionMug.js";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {furnish} from "./expressionRoom.js";
import {surface} from "./opening-prints.js";
import {lettering} from "./produceProps.js";
import {dress} from "./expressionCast.js";
import {looks} from "../ui/cupLooks.js";
import * as T from "three";
import {footprint} from "../ui/cupOpeningShots.js";
import {beats,choreography} from "../ui/expressionShots.js";

export function createExpression(canvas,context={},pass=8){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:pass<8});
  const world=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.05,60);
  world.background=new T.Color(0x29233d);
  const outfits=looks(context.imitation);
  // Keep the Scene 2 paint match even in a standalone replay with no progress.
  outfits.kevin.hex=outfits.player.hex;
  const motion=choreography(context);
  const controller=new AbortController();
  const resources=new Set();
  function own(item){ resources.add(item);return item; }
  const lens=pass>=5?own(createLens(renderer,"expression")):null;
  function group(parent,x=0,y=0,z=0){
    const node=new T.Group();
    node.position.set(x,y,z);parent.add(node);return node;
  }
  const cube=own(new T.BoxGeometry());
  function box(parent,x,y,z,w,h,d,color,geo=cube){
    const mesh=new T.Mesh(geo,own(new T.MeshStandardMaterial({color})));
    mesh.scale.set(w,h,d);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  const cast={};
  for(const [id,color] of Object.entries({karen:0xd33761,kevin:0x4cffca,wayne:0xff9326,player:0x4cffca})){
    const base=group(world),body=group(base,0,1,0);
    cast[id]={base,body};
    if(pass===1){
      box(body,0,0,.057,footprint.width,footprint.height,2.073,color);
      const gaze=new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(0,1.1,0),1.85,0xffff00,.38,.32);
      body.add(gaze);cast[id].gaze=gaze;
    }
  }
  const wall=group(world);
  const floor=box(world,0,-.09,0,24,.18,24,0x756b82);
  for(const side of [-1,1])box(wall,side*5.27,2.6,-4.78,7.64,5.2,.15,0x578498);
  const door=box(wall,0,2,-4.88,2.96,4,.1,0xeeaa49);
  box(world,0,.008,-4.45,3.2,.015,.16,0xffcd31);
  box(world,0,2.8,9,18,5.6,.2,0x76adb5);
  const mug=group(cast.wayne.body,.876,-.125,-1.045);
  const {coffee,straw}=buildMug(mug,own,box,group);
  const board=group(cast.karen.body,-.62,1.31,.8);
  board.rotation.y=-.78;
  if(pass<4)box(board,0,0,0,.68,.88,.07,0x813429);
  const form=group(board,0,.4,-.05);
  box(form,0,-.39,0,.62,.78,.014,0xfff5d3);
  const room=pass>=4?furnish({own,box,group,world,wall,board,form,door,cast}):null;
  if(pass>=5){
    const studio=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
    world.environment=own(pmrem.fromScene(studio,.06)).texture;
    pmrem.dispose();studio.dispose();
    world.environmentIntensity=.18;
    world.fog=new T.Fog(0x594365,10,34);
    // Continue the same worn tile through the door from the opening.
    function coat(kind,repeats){
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=768;
      surface(canvas.getContext("2d"),kind);
      const map=lettering(canvas,own);
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.repeat.set(repeats,repeats);
      return map;
    }
    const finish=coat("paint",3);
    floor.material.color.setHex(0xc5b5b4);
    floor.material.map=floor.material.bumpMap=coat("tile",6);
    floor.material.bumpScale=.012;
    floor.material.roughness=.44;
    world.traverse(o=>{
      if(o.geometry===cube&&o!==floor&&o.scale.x>1&&o.scale.z+o.scale.y>1){
        o.material.map=finish;
        o.material.roughness=.55;
      }
    });
  }
  const clay=pass===2||pass===3;
  if(clay)world.overrideMaterial=own(new T.MeshStandardMaterial({color:0x8a8a8a}));
  world.add(new T.HemisphereLight(0xffffff,0x39334b,3));
  const key=new T.DirectionalLight(0xfff0ca,2);
  key.position.set(-4,6,5);world.add(key);
  if(pass===2){
    world.remove(key);
    const neutral=new T.HemisphereLight(0xffffff,0x333333,4.4);
    neutral.position.set(-.58,1,.32);
    world.remove(world.children.find(o=>o instanceof T.HemisphereLight));
    world.add(neutral);
  }
  const lights=[];
  function light(color,intensity,x,y,z){
    const lamp=new T.PointLight(color,intensity,12);
    lamp.position.set(x,y,z);world.add(lamp);
    lights.push(lamp);return lamp;
  }
  const spill=light(0x69ebff,0,0,3.35,-5.5);
  if(pass>=3){
    world.remove(world.children.find(o=>o instanceof T.HemisphereLight));
    world.add(new T.HemisphereLight(0xcad9ee,0x633a29,.35));
    key.color.setHex(0xffe3bb);
    key.intensity=1.29;
    light(0xffc687,31,-2.72,3.3,.95);
    light(0x92c6ff,24,3.1,3.65,-3.56);
    for(const z of [-3,2,6]){
      box(world,0,4.52,z,5,.18,.55,0x444454);
      box(world,0,4.41,z,4.8,.07,.4,0xffffff).material.emissive.setHex(0xffe2ac);
    }
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    key.castShadow=true;
    key.shadow.mapSize.set(2048,2048);
    Object.assign(key.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.1,far:24});
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias=.012;
    key.shadow.radius=3;
    own(key.shadow);
    floor.receiveShadow=true;
  }
  const ready=pass===1?Promise.resolve():Promise.all(Object.entries(cast).map(([id,actor])=>
    dress(id,actor,outfits[id],context,controller.signal))).then(async ()=>{
      for(const actor of Object.values(cast))actor.base.traverse(o=>{if(o.isMesh&&!o.userData.noShadow)o.castShadow=true;});
      // The first visit assembles this stage offscreen during the training tape.
      // Compile in parallel before drawing the first frame.
      if(!canvas.isConnected&&!controller.signal.aborted)await renderer.compileAsync(world,camera);
    });
  function actorsAt(s){
    return {
      karen:[-1.5,0,-1.65+1.32*Math.min(1,s.run/.58),s.inspect],
      kevin:[s.side,-s.run,s.yaw,s.lean],
      player:[0,s.entry,-Math.PI+s.look,s.down],
      wayne:[-4.62,-1.76,-1.24,.09*s.check],
    };
  }
  const weight=context.reducedMotion||pass<2?null:bakeWeight(t=>actorsAt(motion.renderAt(t)),20);
  function renderAt(t,shot,elapsed){
    const s=motion.renderAt(t);
    const samples=shot?.voice?.getChannelData(0);
    const center=samples?voiceCenter(shot,elapsed):null;
    const speaker=shot?.line?.split("_")[1]?.toLowerCase();
    const actors=actorsAt(s);
    Object.keys(actors).forEach(id=>{
      const [x,z,yaw,pitch]=actors[id];
      const {base,body,gaze}=cast[id],heard=center!==null&&speaker===id;
      const [tip,roll]=weight?weight(id,s.t):[0,0];
      const nod=heard&&weight?Math.min(.014,.08*loudness(samples,center,7200,24)):0;
      base.position.set(x,0,z);base.rotation.y=yaw;
      body.rotation.x=-pitch-tip-nod;
      body.rotation.z=roll+(id==="player"?s.tilt:id==="kevin"?s.copy:0);
      body.position.y=1-(weight ? (id==="wayne" ? .026*s.check : .017*Math.min(1,Math.abs(tip)*14)) : 0);
      const talk=heard?Math.min(1,9*loudness(samples,center,2976,4)):0;
      cast[id].apply?.(s,faceAt("expression",id,s.t,talk),visorAt("expression",id,s.t));
      if(gaze)gaze.setDirection(new T.Vector3(Math.sin(id==="kevin"?s.eyes:0),0,-1).normalize());
    });
    door.position.x=-s.door;
    if(room)room(s.page);
    else form.rotation.x=2*Math.PI*s.page;
    coffee.position.y=-.176+.37*s.drain;
    coffee.visible=s.drain>0;
    straw.rotation.z=-.065*s.sip-(context.reducedMotion?0:.033*s.tug);
    spill.intensity=pass>=3?25*s.spill:0;
    spill.color.setRGB(.2+.12*s.spill,.7,1);
    const [x,y,z,a,b,c,fov]=s.camera;
    const w=canvas.clientWidth||320,h=canvas.clientHeight||180;
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    camera.aspect=shotAspect(w,h,camera.aspect);
    camera.fov=2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,1.47/camera.aspect))*180/Math.PI;
    camera.updateProjectionMatrix();camera.position.set(x,y,z);camera.lookAt(a,b,c);

    if(lens)lens.draw(world,camera,{...s,still:!!context.reducedMotion,calm:context.reducedMotion||context.flashes===false});else renderer.render(world,camera);
    let clearance;
    if(pass===6){
      const bounds=new T.Box3();
      clearance=Infinity;
      world.traverseVisible(o=>{
        if(!o.isMesh)return;
        if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
        bounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        clearance=Math.min(clearance,bounds.distanceToPoint(camera.position));
      });
    }
    return {...s,clearance,fog:world.fog?.toJSON(),kevinPaint:outfits.kevin.hex,paint:outfits.player.hex,lights:[key,...lights].map(l=>[l.position.toArray(),l.intensity,l.color.getHex()]),actors,aspect:camera.aspect,fov:camera.fov,beats};
  }
  return {ready,renderAt,render(shot,t){renderAt(shot.startSec+Math.min(t,shot.duration,beats.find(b=>b.id===shot.id).duration-.00001),shot,t);},
    dispose(){controller.abort();for(const actor of Object.values(cast))actor.dispose?.();motion.dispose();for(const item of resources)item.dispose();renderer.dispose();if(pass>=8)renderer.forceContextLoss?.();}};
}
