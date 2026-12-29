import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import * as T from "three";
import {buildBreakRoom} from "./breakRoom.js";
import {createBreakRoomDrive} from "../progression/breakRoomDrive.js";
import {shotAspect} from "./shotTiming.js";
import {directLate} from "../ui/lateShots.js";
import {prefetchPreviewCartGltf} from "../ui/cartPreviewGltf.js";
import {bakeWeight,faceAt,visorAt} from "../ui/cupActing.js";
import {dress} from "./expressionCast.js";
import {looks} from "../ui/cupLooks.js";
import {createLens} from "./cinematicLens.js";
import {produceHardware} from "./dennisProps.js";
import {assignment,placard,timeDisplay} from "./breakRoomPrint.js";

// Like the opening trophy, the display only registers in the two mirror
// lenses. Sample the lit digits from the actual sign, leaving the rims alone.
function reflectTimer(body,clock){
  const visor=body.getObjectByName("SunglassesVisor");
  const glass=visor?.material?.[1];
  if(!glass)return null;
  if(!visor.geometry.boundingBox)visor.geometry.computeBoundingBox();
  const size=visor.geometry.boundingBox.max;
  const mark=new T.Vector4(0,0,1/size.z,1/size.y);
  glass.onBeforeCompile=shader=>{
    shader.uniforms.timer={value:clock};
    shader.uniforms.mirror={value:mark};
    shader.vertexShader="varying vec2 glassPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nglassPoint=position.zy;");
    shader.fragmentShader="uniform sampler2D timer; uniform vec4 mirror; varying vec2 glassPoint;\n"
      +shader.fragmentShader.replace("#include <opaque_fragment>",`
      if(mirror.x>0.){
        vec2 p=glassPoint*mirror.zw;
        p.x-=sign(p.x)*.51;
        vec2 uv=vec2(.5,.37+mirror.y)+p*vec2(-1.7,.61)+p*dot(p,p)*.08;
        float edge=smoothstep(.41,.56,abs(uv.x-.5));
        edge=max(edge,smoothstep(.27,.37,abs(uv.y-.37)));
        vec3 digits=texture2D(timer,clamp(uv,0.,1.)).rgb;
        vec3 tint=outgoingLight/(1.+outgoingLight);
        vec3 base=mix(outgoingLight,.56*tint,mirror.x);
        outgoingLight=mix(base,.24*tint+1.24*digits,mirror.x*(1.-edge));
      }
      #include <opaque_fragment>`);
  };
  return mark;
}

export function createLate(canvas,context={},pass=8){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const camera=new T.PerspectiveCamera(40,1,.04,50);
  const progress={completed:5,wins:5,champion:true,reducedMotion:true,dennisMissing:true,garyDefeated:true};
  // The assignment and clock shots see through the window. Keep the
  // parking lot still, using the same cached cart as Kevin and the crew.
  const room=buildBreakRoom(progress,pass>1?{
    stock:["vending","tug"],cartSource:prefetchPreviewCartGltf("rave"),
  }:{});
  const world=room.scene,drive=createBreakRoomDrive(world,progress);
  const trophy=world.getObjectByName("GaryTrophy"),poster=world.getObjectByName("Fridge door");
  poster.scale.multiplyScalar(.48);poster.position.y=2.37;
  // Here the shrunk door is a pinned poster, so its handle and frame come off.
  world.getObjectByName("Fridge hardware").visible=false;
  const resources=new Set(),abort=new AbortController();
  function own(a){resources.add(a);return a;}
  function group(p,x=0,y=0,z=0){const g=new T.Group();p.add(g);g.position.set(x,y,z);return g;}
  function box(p,x,y,z,w,h,d,color,geo=own(new T.BoxGeometry(w,h,d))){
    const m=new T.Mesh(geo,own(new T.MeshStandardMaterial({color})));
    p.add(m);m.position.set(x,y,z);return m;
  }
  const steady=context.steady||context.reducedMotion;
  const motion=directLate(steady),lens=pass>=5?own(createLens(renderer,"late")):null;
  const base=group(world),body=group(base,0,1),actor={base,body};
  const dial=group(world,-3.51,2.62,-.93),mount=group(world,-3.54,3.55,-1.04);
  const head=group(mount);
  const printer=group(world,-2.21,.9,-.08),paper=group(printer,0,.14,0);
  const {pad,pin,ink,cream,steel,disc,pipe,brass,red,screw}=produceHardware({box,own});
  // Repeat the victory cups' diamond medallion on the angled plinth.
  disc(trophy,-.342,.209,.013,brass);
  pad(trophy,0,-.282,.19,.22,.074,.025,.009,brass);
  pad(trophy,0,-.282,.204,.201,.056,.007,.003,ink);
  pad(trophy,0,-.282,.209,.03,.03,.006,.003,brass).rotation.z=Math.PI/4;
  for(const side of [-1,1]){
    pad(trophy,.058*side,-.282,.209,.049,.005,.005,.002,brass);
    const x=side*.337;
    pin(poster.parent,x,2.99,.643,.035,.024,ink);
    pin(poster.parent,x,2.99,.658,.03,.013,red);
  }
  const assets=pass===1?room.ready:Promise.all([room.ready,
    dress("kevin",actor,looks(context.imitation??5).kevin,context,abort.signal)]);
  if(pass===1){
    box(body,0,.24,0,1.72,1.43,2.07,0x268abc);
    base.add(own(new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(0,1,0),2)));
  }
  if(pass===2||pass===3)world.overrideMaterial=own(new T.MeshStandardMaterial({color:0x8a8a8a}));
  pad(dial,0,0,0,1.88,.85,.16,.073,ink);
  pad(head,0,0,0,.52,.34,.64,.045,cream);
  pin(head,0,0,.34,.115,.14,ink);
  pad(printer,0,0,0,1.1,.29,.47,.056,steel);
  pad(paper,0,.334,0,.91,.668,.008,.003,cream);
  for(const side of [-1,1]){
    pad(dial,side*.78,.98,0,.047,1.25,.048,.015,steel);
    screw(dial,side*.88,.37,.085,.021);
    screw(dial,side*.88,-.37,.085,.021);
    pad(printer,side*.49,.438,-.017,.055,.84,.071,.013,ink);
    pad(printer,side*.488,.452,.019,.023,.756,.022,.008,steel);
    pad(printer,side*.48,.173,.078,.057,.133,.136,.014,steel);
    screw(printer,side*.48,.185,.15,.019);
    screw(printer,side*.494,-.085,.236,.017);
    screw(head,side*.195,-.115,.323,.014);
  }
  pad(dial,0,0,.079,1.704,.739,.027,.012,steel);
  pad(dial,0,0,.097,1.663,.697,.021,.009,ink);
  pin(dial,-.513,0,.121,.301,.039,brass);
  pin(dial,-.513,0,.14,.286,.014,ink);
  pin(dial,-.513,0,.144,.274,.014,cream);
  const hand=group(dial,-.513,0,.159);
  pad(hand,0,.095,0,.013,.277,.006,.003,red);
  pin(hand,0,0,.009,.023,.013,ink);
  // The ceiling mount pans. The camera tips between the two pivot screws
  // to find Kevin below the clock, while the post stays attached.
  disc(mount,.487,.048,.383,steel);disc(mount,.286,.105,.08,ink);
  pad(mount,0,.261,0,.634,.04,.083,.013,steel);
  for(const side of [-1,1]){
    pad(mount,.301*side,.12,0,.036,.286,.082,.015,steel);
    pin(mount,.294*side,0,0,.057,.082,ink,"x");
    pin(mount,.335*side,0,0,.039,.015,brass,"x");
  }
  pad(head,0,.153,.071,.566,.084,.733,.029,steel);
  pin(head,0,0,.414,.109,.054,steel);
  pin(head,0,0,.446,.098,.029,ink);
  pin(head,0,0,.461,.082,.01,steel);
  pin(head,0,0,.468,.074,.012,ink);
  const optic=pin(head,0,0,.475,.063,.006,0x295a91);
  optic.material.metalness=.47;optic.material.roughness=.16;
  pin(head,0,0,.479,.041,.004,0x10122a);
  pin(head,-.027,.026,.483,.012,.003,cream);
  pin(head,-.044,.01,.483,.004,.003,0xa0eaff);
  for(let j=0;j<20;j++){
    const a=Math.PI*j/10;
    pad(head,.097*Math.sin(a),.097*Math.cos(a),.449,.006,.006,.019,.002,steel).rotation.z=-a;
  }
  pin(head,.182,.061,.327,.028,.018,ink);
  const lamp=pin(head,.182,.061,.337,.018,.013,red);
  lamp.material.emissive.setHex(0xff180c);
  pipe(mount,[[0,.35,0],[.19,.38,-.13],[.21,.245,-.39],[0,.126,-.29]],.014,ink);
  for(let i=0;i<6;i++)pad(head,.259,0,-.21+i*.059,.008,.132,.024,.004,ink);
  disc(printer,-.484,.068,.823,steel);disc(printer,-.857,.35,.086,ink);
  pad(printer,0,.442,-.048,.985,.768,.052,.021,ink);
  const roller=pin(printer,0,.148,.056,.056,.981,ink,"x");
  for(const x of [-.393,-.225,.225,.393]){
    pin(roller,0,x,0,.058,.037,steel,"y");
  }
  pad(printer,0,.092,.241,1.04,.015,.012,.006,ink);
  pad(printer,.208,-.009,.24,.211,.061,.018,.009,ink);
  const readyLamp=pad(printer,.208,-.009,.251,.163,.029,.009,.004,0x50cab6);
  readyLamp.material.emissive.setHex(0x1fcfac);
  for(let i=0;i<7;i++)pad(printer,-.414+i*.049,0,.238,.021,.081,.011,.005,ink);
  pin(printer,.408,.014,.24,.035,.018,brass);
  const slip=placard(own,paper,0,.334,.006,.886,.662,assignment);
  pad(dial,.302,0,.109,1.016,.626,.02,.009,steel);
  const displays=[false,true].map(late=>placard(own,dial,.302,0,.122,.99,.596,timeDisplay(late)));
  let reflection;
  const ready=Promise.resolve(assets).then(()=>{
    if(!abort.signal.aborted&&pass>=5)reflection=reflectTimer(body,displays[0].material.map);
  });
  for(let i=0;i<60;i++){
    const mark=group(dial,-.513,0,.154);mark.rotation.z=i*Math.PI/30;
    pad(mark,0,.244,0,i%5?.004:.013,i%5?.021:.045,.005,.002,ink);
  }
  const hands=[.139,.19].map(l=>{
    const arm=group(dial,-.513,0,.155);
    pad(arm,0,l/2,0,.017,l,.004,.002,ink);
    return arm;
  });
  const glass=new T.Mesh(own(new T.PlaneGeometry(1.68,2.67)),own(new T.MeshStandardMaterial({
    color:0x75dfff,roughness:.12,metalness:.37,transparent:true,opacity:.16,depthWrite:false
  })));
  poster.parent.add(glass);glass.position.set(0,1.53,.627);
  if(pass>=5){
    const studio=new RoomEnvironment(),generator=new T.PMREMGenerator(renderer);
    world.environment=own(generator.fromScene(studio,.05)).texture;studio.dispose();generator.dispose();
    world.environmentIntensity=.15;
  }
  const key=new T.PointLight(0xffc786,0,5);
  key.position.set(-2.1,2.66,1.52);world.add(key);
  const light=new T.PointLight(0xffc476,0,4);world.add(light);
  const path=s=>({kevin:[-3.54,-.94-.31*s.sink,Math.PI,0]});
  const weight=steady?null:bakeWeight(t=>path(motion.renderAt(t)),10);
  function renderAt(t){
    const s=motion.renderAt(t);
    glass.visible=pass>=5;
    const [x,z,yaw]=path(s).kevin;
    base.position.set(x,0,z);base.rotation.y=yaw;
    body.rotation.x=-(weight?.("kevin",s.t)[0]??0)-.043*s.settle;
    body.position.y=1-.044*s.settle;
    actor.apply?.({t:s.t,travel:-.31*s.sink,glance:-.32*s.look,adjust:.042*s.look},
      faceAt("late","kevin",s.t),visorAt("late","kevin",s.t));
    if(reflection){
      reflection.x=s.t<8?.9*s.look:0;
      reflection.y=steady?0:.045*(1-s.settle);
    }
    trophy.position.y=1.48+.39*(1-s.drop);
    trophy.rotation.z=steady?0:.085*Math.sin(4*Math.PI*s.rock)*(1-s.rock);
    mount.rotation.y=.91-1.04*s.turn;
    head.rotation.x=steady?.21:.08+.47*s.turn;
    roller.rotation.x=-s.feed*11.93;
    readyLamp.material.emissiveIntensity=.18+s.feed*.92;
    lamp.material.emissiveIntensity=.32+1.12*s.turn;
    // Run both displays from the same pawl. Advance the minute hand with
    // the last second, without skipping a tick before the actual click.
    hand.rotation.z=(Math.max(0,8-Math.floor(s.t+.18))+1-s.tick)*Math.PI/30;
    hands[0].rotation.z=-(8.25+s.tick/60)*Math.PI/6;
    hands[1].rotation.z=-(15+s.tick)*Math.PI/30;
    displays[0].visible=s.tick<.5;displays[1].visible=!displays[0].visible;
    slip.material.map.repeat.y=s.feed;slip.material.map.offset.y=1-s.feed;
    paper.scale.y=Math.max(.001,s.feed);
    // A dim pool remains around the clock when the security head turns.
    key.intensity=pass>=3?4.6-1.66*s.sink-.53*s.turn:0;
    light.position.set(6.1,2.69,1.7+s.shine);light.intensity=pass>=3?2.65+.65*s.feed:0;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const [a,b,c,d,e,f,fov]=s.camera;
    camera.aspect=shotAspect(w,h,camera.aspect);camera.fov=2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1,1.47/camera.aspect))*180/Math.PI;
    camera.position.set(a,b,c);camera.lookAt(d,e,f);camera.updateProjectionMatrix();
    if(lens)lens.draw(world,camera,{...s,still:!!context.reducedMotion,calm:context.reducedMotion||context.flashes===false});else renderer.render(world,camera);
    let clearance=Infinity;
    if(pass===6){
      const point=new T.Vector3(),tri=new T.Triangle();
      world.traverseVisible(m=>{
        if(!m.isMesh)return;
        const g=m.geometry;
        if(!g.boundingBox)g.computeBoundingBox();
        const gap=g.boundingBox.clone().applyMatrix4(m.matrixWorld).distanceToPoint(camera.position);
        if(gap>.055){clearance=Math.min(clearance,gap);return;}
        const v=g.attributes.position,index=g.index;
        const vertex=(out,i)=>out.fromBufferAttribute(v,index?index.getX(i):i).applyMatrix4(m.matrixWorld);
        for(let i=0;i<(index?.count??v.count);i+=3){
          vertex(tri.a,i);vertex(tri.b,i+1);vertex(tri.c,i+2);
          tri.closestPointToPoint(camera.position,point);
          clearance=Math.min(clearance,point.distanceTo(camera.position));
        }
      });
    }
    return {...s,clearance};
  }
  // The assignment cut reveals an entire room. Prime every camera before
  // spending the rest of the shared loading budget on animated details.
  async function warm(shots,signal,deadline=Infinity){
    const until=Math.min(deadline,performance.now()+6000);
    if(!shots.length||signal?.aborted||performance.now()>=until)return;
    // The first three cameras reveal different parts of the room. Submit
    // their shaders together so the main thread can still receive Skip.
    let timer;
    try{
      const compiled=await Promise.race([
        renderer.compileAsync(world,camera).then(()=>true),
        new Promise(done=>{timer=setTimeout(()=>done(false),Math.max(0,until-performance.now()));})
      ]);
      if(!compiled)return;
    }finally{clearTimeout(timer);}
    for(const part of [0,.5,.98])for(const shot of shots){
      if(signal?.aborted||performance.now()>=until)return;
      renderAt(shot.startSec+shot.duration*part);
      await new Promise(done=>setTimeout(done));
    }
  }
  return {ready,warm,renderAt,gl:renderer.getContext(),render(shot,t){renderAt(shot.startSec+t);},dispose(){
    abort.abort();actor.dispose?.();motion.dispose();drive.dispose();room.dispose();
    for(const a of resources)a.dispose();renderer.dispose();if(pass>=8)renderer.forceContextLoss?.();
  }};
}
