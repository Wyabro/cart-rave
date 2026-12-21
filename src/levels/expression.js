import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {furnish} from "./expressionRoom.js";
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
  const motion=choreography({...context,samePaint:outfits.kevin.hex===outfits.player.hex});
  const controller=new AbortController();
  const resources=new Set();
  function own(item){ resources.add(item);return item; }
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
  for(const [id,color] of Object.entries({karen:0xd33761,kevin:0x347aff,wayne:0xff9326,player:0x4cffca})){
    const base=group(world),body=group(base,0,1,0);
    cast[id]={base,body};
    if(pass===1){
      box(body,0,0,.057,footprint.width,footprint.height,2.073,color);
      const gaze=new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(0,1.1,0),1.85,0xffff00,.38,.32);
      body.add(gaze);cast[id].gaze=gaze;
    }
  }
  const wall=group(world);
  box(world,0,-.09,0,24,.18,24,0x756b82);
  for(const side of [-1,1])box(wall,side*5.27,2.6,-4.78,7.64,5.2,.15,0x578498);
  const door=box(wall,0,2,-4.88,2.96,4,.1,0xeeaa49);
  box(world,0,.008,-4.45,3.2,.015,.16,0xffcd31);
  box(world,0,2.8,9,18,5.6,.2,0x76adb5);
  box(world,.47,.48,-1.75,.09,.96,.1,0xffcc34);
  const hinge=group(world,.47,.88,-1.75);
  const panel=box(hinge,0,0,-.893,.038,.4,1.786,0x4cffca);
  const mug=group(cast.wayne.body,.74,-.07,-.99);
  const cylinder=own(new T.CylinderGeometry(.5,.5,1,32));
  box(mug,0,0,0,.45,.48,.45,0xfde8b0,own(new T.CylinderGeometry(.5,.5,1,32,1,true))).material.side=T.DoubleSide;
  box(mug,0,-.224,0,.45,.03,.45,0xfde8b0,cylinder);
  const coffee=box(mug,0,.22,0,.446,.008,.446,0x352128,cylinder);
  box(mug,0,-.22,.19,.37,.07,.47,0x4c3854);
  const straw=group(mug,0,.27,-.055);
  box(straw,0,-.2,0,.055,.44,.055,0xff3653,cylinder);
  box(straw,-.26,-.037,-.036,.055,.55,.055,0xff3653,cylinder).rotation.z=1.71;
  const board=group(cast.karen.body,-.62,1.31,.8);
  board.rotation.y=-.78;
  box(board,0,0,0,.68,.88,.07,0x813429);
  const form=group(board,0,.4,-.05);
  box(form,0,-.39,0,.62,.78,.014,0xfff5d3);
  const room=pass>=4?furnish({own,box,group,world,wall,board,form,mug,door,cast}):null;
  const leaves=Array.from({length:4},(_,i)=>box(hinge,.028+i*.013,0,-.83,.012,.39,1.66,[0xe7bc22,0xb5214c,0x4981e6,0x6fcc3d][i]));
  box(world,.535,.85,-1.75,.14,.15,.13,0x443c57);
  const colors=[0xe7bc22,0xb5214c,0x4981e6,0x6fcc3d,outfits.player.hex,0xf14525];
  if(pass>=5){
    const studio=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
    world.environment=own(pmrem.fromScene(studio,.06)).texture;
    pmrem.dispose();studio.dispose();
    world.environmentIntensity=.18;
    world.fog=new T.Fog(0x594365,10,34);
    const pixels=new Uint8Array(256*256*4);
    let seed=41;
    for(let i=0;i<pixels.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const shade=seed%41+214;
      pixels.set([shade,shade,shade,255],i);
    }
    const finish=own(new T.DataTexture(pixels,256,256));
    finish.wrapS=finish.wrapT=T.RepeatWrapping;
    finish.repeat.set(5,5);finish.needsUpdate=true;
    world.traverse(o=>{
      if(o.geometry===cube&&o.scale.x>1&&o.scale.z+o.scale.y>1){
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
    world.add(new T.HemisphereLight(0xcadeff,0xcd8fa8,1.23));
    key.intensity=1.45;
    light(0xff86bc,24,-3,3.3,1.45);
    light(0xffe0a6,29,3,4,-3);
    for(const z of [-3,2,6]){
      box(world,0,4.52,z,5,.18,.55,0x444454);
      box(world,0,4.41,z,4.8,.07,.4,0xffffff).material.emissive.setHex(0xffe2ac);
    }
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    key.castShadow=true;
    key.shadow.mapSize.set(2048,2048);
    Object.assign(key.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.1,far:24});
    key.shadow.normalBias=.012;
    own(key.shadow);
    world.children.find(o=>o.position.y===-.09).receiveShadow=true;
  }
  const ready=pass===1?Promise.resolve():Promise.all(Object.entries(cast).map(([id,actor])=>
    dress(id,actor,outfits[id],context,controller.signal))).then(()=>{
      for(const actor of Object.values(cast))actor.base.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    });
  function renderAt(t,shot,elapsed){
    const s=motion.renderAt(t);
    const samples=shot?.voice?.getChannelData(0);
    let peak=0;
    if(samples){
      const start=Math.floor((elapsed-shot.at)*shot.voice.sampleRate);
      for(let i=start;i<Math.min(start+1600,samples.length);i+=4)peak=Math.max(peak,Math.abs(samples[i]));
    }
    const actors={
      karen:[-1.5,0,-1.65+1.32*Math.min(1,s.run/.68),s.inspect],
      kevin:[1.8-s.nudge,-s.run,s.yaw,s.lean],
      player:[0,s.entry,-Math.PI+s.look,s.down],
      wayne:[-4.62,-1.76,-1.24,.09*s.check],
    };
    for(const [id,[x,z,yaw,pitch]] of Object.entries(actors)){
      const {base,body,gaze}=cast[id];
      base.position.set(x,0,z);base.rotation.y=yaw;body.rotation.x=-pitch;
      cast[id].apply?.(s,peak>.04&&shot.line.split("_")[1]===id.toUpperCase());
      if(gaze)gaze.setDirection(new T.Vector3(Math.sin(id==="kevin"?s.eyes:0),0,-1).normalize());
    }
    form.rotation.x=-Math.PI*2*s.page;
    coffee.position.y=-.2+.42*s.drain;
    coffee.visible=s.drain>0;
    straw.rotation.z=.08*s.sip;
    panel.rotation.z=.08*Math.sin(s.click*Math.PI);
    leaves.forEach((leaf,i)=>{
      leaf.rotation.y=context.reducedMotion?0:-.4*Math.max(0,1-Math.abs(s.click-i-.5)*2);
      leaf.position.x=.028+i*.013+leaf.rotation.y*.83;
    });
    spill.intensity=pass>=3?10*s.spill:0;
    spill.color.setRGB(.2+.12*s.spill,.7,1);
    door.position.x=-s.door;room?.();
    const swatch=colors[Math.round(s.click)];
    panel.material.color.setHex(swatch);
    panel.material.emissive.setHex(swatch);
    panel.material.emissiveIntensity=.68;
    hinge.position.z=-1.75-Math.max(0,s.nudge-.28);
    hinge.rotation.y=(1-s.rack)*Math.PI/2;
    const [x,y,z,a,b,c,fov]=s.camera;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.fov=2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,1.47/camera.aspect))*180/Math.PI;
    camera.updateProjectionMatrix();camera.position.set(x,y,z);camera.lookAt(a,b,c);
    wall.visible=z>-4.7;
    renderer.render(world,camera);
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
    return {...s,clearance,fog:world.fog?.toJSON(),swatch,paint:outfits.player.hex,lights:[key,...lights].map(l=>[l.position.toArray(),l.intensity,l.color.getHex()]),actors,aspect:camera.aspect,fov:camera.fov,hinge:hinge.rotation.y,beats};
  }
  return {ready,renderAt,render(shot,t){renderAt(shot.startSec+Math.min(t,shot.duration,beats.find(b=>b.id===shot.id).duration-.00001),shot,t);},
    dispose(){controller.abort();for(const actor of Object.values(cast))actor.dispose?.();motion.dispose();for(const item of resources)item.dispose();renderer.dispose();}};
}
