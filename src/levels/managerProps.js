import {managerPrint} from "./managerPrint.js";
import * as T from "three";
import {organicBanana,displayBananas} from "./displayBananas.js";
import {clipboardHalf,fruitContact,produceHardware} from "./dennisProps.js";
import {createGaryTransporter,createGaryArmor} from "../modes/garyVisuals.js";
import {createRedPusher} from "./redPusher.js";
import {awardPortrait} from "./awardPortrait.js";

export function managerProps(kit,objects,context){
  const {world,cast,group,own,pass}=kit;
  const {cold,door,clock,board,printer,receipt,badge,tug,tray,file,fruit}=objects;
  const {ink,steel,brass,cream,red,pad,pin,disc,pipe,screw}=produceHardware(kit);
  const steady=context.steady||context.reducedMotion;
  const transport=own(createGaryTransporter()),armor=own(createGaryArmor());
  const carriage=group(cold,0,.927,0);
  carriage.rotation.y=Math.PI;carriage.scale.setScalar(.79);
  carriage.add(transport.group);
  const sidePanels=group(cast.gary.body);
  sidePanels.scale.setScalar(.79);sidePanels.add(armor.group);
  sidePanels.visible=false;
  for(const side of [-1,1]){
    const bumper=group(cast.gary.base,side*.706,.52,-.998);
    bumper.rotation.y=Math.PI;
    pad(bumper,0,0,0,.096,.113,.015,.009,ink);
    screw(bumper,0,0,.009,.021);
    const brace=group(sidePanels,side*.93,0,-.907);
    brace.rotation.y=Math.PI;
    pad(brace,0,0,0,.077,.694,.027,.011,ink);
    for(const y of [-.25,0,.25])screw(brace,0,y,.014,.023);
  }
  pad(door,0,1.97,0,4.42,3.94,.112,.035,steel);
  pad(door,0,0,0,4.46,.14,.18,.036,ink);
  for(let i=0;i<22;i++)pad(door,0,.14+i*.174,.059,4.39,.025,.021,.009,ink);
  pad(door,0,.405,.077,1.207,.382,.057,.022,ink);
  for(const side of [-1,1]){
    for(const y of [.283,.527])screw(door,side*.523,y,.115,.018);
    const x=side*1.248;
    for(const dx of [-.163,.163]){
      pad(door,x+dx,.33,.079,.082,.162,.031,.014,ink);
      for(const y of [.275,.385])screw(door,x+dx,y,.098,.011);
    }
    pipe(door,[[x-.163,.33,.09],[x-.145,.33,.171],[x+.145,.33,.171],[x+.163,.33,.09]],.024,steel);
  }
  pin(clock,0,0,0,.562,.127,red);
  pin(clock,0,0,.059,.509,.043,brass);
  pin(clock,0,0,.086,.476,.022,cream);
  for(const [angle,h] of [[10.333*Math.PI/6,.247],[Math.PI*2/3,.37]]){
    const arm=group(clock,0,0,.112);
    arm.rotation.z=-angle;
    pad(arm,0,h/2,0,.038,h,.018,.008,ink);
  }
  pin(clock,0,0,.13,.052,.025,red);
  const second=group(clock,0,0,.132);
  pad(second,0,.138,0,.013,.535,.01,.004,red);
  pin(second,0,-.113,0,.032,.012,red);
  const banana=organicBanana(own);
  const contact=fruitContact(kit,fruit,.42,.16);
  fruit.add(banana);
  const bounds=new T.Box3();
  const pan=group(world,-2.79,.585,1.153);
  pad(pan,0,0,0,.974,.053,.363,.021,brass);
  pad(pan,0,-.034,0,.883,.038,.325,.011,ink);
  for(const side of [-1,1]){
    pad(pan,side*.47,.036,0,.031,.042,.352,.013,steel);
    screw(pan,side*.412,-.004,.182,.013);
  }
  for(const x of [-.296,.296])pipe(pan,[[x,0,-.06],[x,-.08,-.18],[x,-.12,-.41]],.026,steel);
  const pusher=context.showPusher===false?null:createRedPusher(tug,own,kit.signal);
  const half=group(board,-.302,.221,0);
  clipboardHalf(kit,half,group(board,-.302,.221,0),-1);
  board.scale.setScalar(1.17);
  pipe(board,[[0,.11,-.26],[.18,.11,-.51],[.52,.01,-.51]],.033,steel);
  const sleeve=group(board,0,-.063,.143),photo=group(board,0,0,.155);
  pad(sleeve,0,0,0,.451,.328,.006,.003,ink);
  pad(photo,0,0,0,.401,.278,.005,.002,cream);
  const frame=group(photo,0,0,.003);
  frame.rotation.y=Math.PI;frame.scale.setScalar(.3);
  const stand=group(world),mount=group(stand);
  mount.rotation.y=Math.PI/2;
  const bunch=displayBananas(mount,own,group,pass);
  bunch.forEach((a,i)=>a.visible=i===4);bunch[4].position.setScalar(0);
  for(const side of [-1,1])pad(sleeve,side*.175,-.079,-.055,.04,.137,.108,.009,ink);
  // Two pen strokes. Each grows from its start point to the moving tip.
  function stroke(x,y,dx,dy){
    const pivot=group(board,x,y,.039);
    pivot.rotation.z=Math.atan2(dy,dx);
    const len=Math.hypot(dx,dy);
    pad(pivot,len/2,0,0,len,.009,.003,.001,red);
    return pivot;
  }
  const down=stroke(-.179,-.058,.008,-.014),up=stroke(-.171,-.072,.030,.037);
  // Roller feed. The lower edge stays at the slot.
  disc(printer,-.691,.32,.078,ink);
  disc(printer,-.377,.057,.62,steel);
  pad(printer,0,0,0,1.01,.273,.429,.061,ink);
  pad(printer,0,.417,-.039,.903,.696,.056,.026,steel);
  const roller=group(printer,0,.132,.045);
  pin(roller,0,0,0,.045,.834,ink,"x");
  for(const side of [-1,1]){
    pin(roller,side*.366,0,0,.046,.052,steel,"x");
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7;
      pad(roller,side*.366,.046*Math.sin(a),.046*Math.cos(a),.04,.007,.007,.002,ink);
    }
  }
  const paper=pad(receipt,0,.296,0,.788,.592,.007,.003,cream);
  pad(badge,0,0,0,.367,.146,.027,.012,steel);
  pad(badge,0,0,.013,.291,.121,.006,.003,ink);
  pad(tray,0,-.03,0,1.173,.067,.834,.025,ink);
  disc(tray,-.289,.06,.487,steel);
  disc(tray,-.495,.31,.068,ink);
  for(const x of [-.556,.556])pad(tray,x,.033,0,.059,.158,.852,.022,red);
  pad(file,0,.04,0,.965,.043,.675,.014,0xcb8542);
  for(let i=0;i<3;i++)pad(file,.011*(i%2),.064+i*.007,.014*i,.915,.006,.623,.002,cream);
  pad(file,0,.085,0,.962,.009,.652,.004,0xffbf63);
  pad(file,-.3,.04,-.36,.351,.034,.113,.015,0xcb8542);
  // Clip bridges the folded edge of the file, clear of the stamped text.
  pipe(file,[[-.424,.065,-.174],[-.425,.069,-.35],[-.401,.103,-.354],
    [-.397,.106,-.186],[-.416,.106,-.143],[-.434,.106,-.184],[-.432,.104,-.295]],.006,steel);
  const carriageArm=group(board,-.298,0,.145);
  pad(board,-.298,-.031,.145,.052,.377,.058,.014,steel);
  pad(carriageArm,0,0,0,.068,.058,.079,.011,ink);
  screw(carriageArm,0,0,.042,.013);
  const rail=group(carriageArm);
  pad(rail,.5,0,0,1,.017,.018,.003,steel);
  const pen=group(carriageArm);
  pin(pen,0,0,-.092,.005,.024,red);
  pin(pen,0,0,-.051,.012,.071,brass);
  pin(pen,0,0,0,.018,.043,ink);
  pin(pen,0,0,.022,.012,.008,red);
  pad(clock,0,-.624,0,1.1,.267,.095,.022,ink);
  pipe(clock,[[0,0,-.08],[0,.88,-.1],[0,.93,-1.96]],.048,steel);
  for(const x of [-2.178,2.178]){
    pad(door,x,.019,.067,.087,.143,.117,.024,brass);
    for(let i=0;i<5;i++)pad(door,x*.827-Math.sign(x)*i*.166,0,.092,.079,.105,.008,.003,brass).rotation.z=-.42;
  }
  for(const x of [-.432,.432]){
    pad(printer,x,.44,.008,.054,.64,.054,.012,ink);
    pad(printer,x,.137,.051,.091,.113,.142,.022,steel);
    pin(printer,x,.137,.126,.027,.009,brass);
  }
  for(let i=0;i<6;i++)pad(printer,-.386+i*.053,-.014,.216,.027,.077,.007,.003,steel);
  pin(printer,.378,.006,.212,.035,.014,brass);
  const lamp=pin(printer,.378,.006,.221,.023,.005,0x09af7a).material;
  lamp.emissive.setHex(0x19a270);
  for(const x of [-.156,.156]){
    pin(badge,x,.002,.016,.013,.006,ink);
    screw(badge,x,.002,.021,.009);
    pin(badge,x,.063,.003,.015,.033,steel);
    pin(badge,x,.063,.022,.008,.008,ink);
  }
  // Delivery chute behind the IN tray. Folder slides down the rails and drops.
  const chute=group(tray,0,.207,-.724);
  chute.rotation.x=.33;
  pad(chute,0,0,0,1.065,.045,.904,.018,steel);
  for(const x of [-.512,.512])pad(chute,x,.054,0,.046,.13,.91,.014,ink);
  for(let j=-2;j<3;j++)pin(chute,0,.02,.15*j,.038,.95,ink,"x");
  pad(chute,0,-.24,0,.159,.49,.18,.026,steel);
  for(const x of [-.156,.156])pad(badge,x,.066,-.04,.021,.07,.102,.009,steel);
  const feed=pass>=4?managerPrint(kit,{receipt,badge,file,clock,sleeve,door}):null;
  for(const side of [-1,1]){
    pad(sleeve,side*.221,0,.023,.012,.324,.024,.004,steel);
    pad(sleeve,side*.213,0,.031,.004,.319,.004,.002,cream);
  }
  pad(sleeve,0,-.16,.023,.449,.014,.022,.005,brass);
  const amber=new T.PointLight(0xff8a12,0,1.25);
  transport.beacon.add(amber);amber.position.set(0,.13,-.108);
  for(const y of [-.122,-.096,.106])disc(transport.beacon,y,.152,.018,ink);
  for(let i=0;i<12;i++){
    const guard=group(transport.beacon);
    guard.rotation.y=i*Math.PI/6;
    pad(guard,0,.005,.14,.006,.19,.007,.003,brass);
  }
  disc(transport.beacon,.119,.136,.012,brass);
  // Fresnel ridges stay fixed to the lens while its reflector rotates.
  for(const y of [-.066,-.033,0,.033,.066])disc(transport.beacon,y,.14,.006,0xd76c15);
  for(const y of [-.094,.094])disc(transport.beacon,y,.145,.008,brass);
  disc(transport.beacon,.131,.044,.016,steel);
  disc(transport.beacon,.146,.024,.015,ink);
  const gleam=pin(transport.beacon,0,.02,-.143,.051,.013,cream);
  gleam.material.emissive.setHex(0xffbf2f);
  // Layer soft, backlit vapor over the floor. Use the scene clock for every wisp.
  const mist=[];
  if(pass>=5){
    const plane=own(new T.PlaneGeometry());
    for(let i=0;i<2;i++){
      const m=new T.Mesh(plane,own(new T.ShaderMaterial({
        uniforms:{strength:{value:0}},
        transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        vertexShader:`varying vec2 v;
          void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 v;
          uniform float strength;
          void main(){
            vec2 p=v-.5;
            float wave=.047*sin(42.*p.x)+.033*sin(74.*p.x+.56);
            float haze=exp(-19.*p.x*p.x-25.*pow(abs(p.y+wave),2.));
            float curl=exp(-25.*p.x*p.x-84.*pow(abs(p.y-.09-wave),2.));
            gl_FragColor=vec4(.52,.82,1.,floor(255.*strength*(haze+.53*curl)+.5)/255.);
          }`
      })));
      m.scale.set(8.81,1.37+.21*i,1);world.add(m);mist.push(m);
    }
  }
  let lights;
  return {
    ready:pusher?.ready,
    lighting(value){lights=value;},
    portrait(renderer){
      if(pass>=4)awardPortrait({frame,cast,rig:badge,mount,own,renderer});
      stand.visible=false;
    },
    pose(s,rim){
      if(tug.visible)pusher?.roll(tug.position.x+2.27);
      const chiller=s.id==="refrigeration"?s.chill:0;
      for(const [i,wisp] of mist.entries()){
        wisp.castShadow=false;wisp.visible=chiller>0&&s.lift<1;
        if(wisp.visible){
          const drift=steady?0:Math.max(0,s.elapsed-.52)*1.06;
          wisp.position.set(-4.8+i*1.8+drift,.17+.13*Math.cos(i*6.72+s.elapsed),1.55-1.93*i);
          wisp.material.uniforms.strength.value=chiller*.41*(1-s.lift);
        }
      }
      const late=s.id==="closing"?s.dark:0;
      second.rotation.z=-(7+s.tick)*Math.PI/30;
      if(lights){
        // Pull the warm practical off the back wall and onto the lectern.
        // The blue aisle stays readable after the overheads cut out.
        lights.lamp.position.set(-.58,3.44,1.5);
        lights.lamp.intensity=14*(1-chiller)*(1-late);
        lights.key.intensity=1.78-1.5*chiller-.85*late;
        lights.back.intensity=1.18-.21*chiller-.65*late;
        lights.fill.color.setHex(0xc9dfff);
        lights.fill.intensity=.87-.31*chiller-.29*late;
        rim.color.setHex(chiller?0x59beff:late?0xffb15c:0x95eeff);
        rim.intensity=6+5*chiller-3.5*late;
        if(pass>=5){
          world.environmentIntensity=.23-.18*late-.143*chiller;
          world.fog.color.setHex(0x132343);
          world.fog.near=3;world.fog.far=12.5;
        }
        // Bring the work beacon up with the compressor and keep it lit on retry.
        amber.intensity=cold.visible?(s.id==="refrigeration"?chiller:1)*.68:0;
      }
      const first=Math.min(1,s.mark/.4),secondStroke=Math.max(0,(s.mark-.4)/.6);
      const retract=T.MathUtils.smoothstep(s.elapsed,1.15,1.35);
      carriageArm.visible=s.id==="checklist";
      carriageArm.position.y=-.058-.014*first+.037*secondStroke;
      pen.position.x=rail.scale.x=.119+.008*first+.030*secondStroke-.112*retract;
      pen.position.z=rail.position.z=.018*T.MathUtils.smoothstep(s.elapsed,1.09,1.15);
      const {id,t}=s,inspection=id==="inspection";
      const lift=id==="refrigeration"?s.lift:1;
      cold.scale.y=1;
      transport.update(s.elapsed,lift,steady,{phase:3});
      cold.position.z=s.z;
      sidePanels.visible=id==="manager"&&context.phase===2;
      pan.visible=inspection;
      banana.rotation.x=(inspection?.18*s.examine:(s.roll-1)*11.82)-.49;
      contact?.(inspection?.614:.004,.68);
      if(fruit.visible){
        fruit.position.y=0;
        fruit.updateMatrixWorld(true);
        fruit.position.y=(inspection?.613:.004)-bounds.setFromObject(banana,true).min.y;
      }
      sleeve.visible=photo.visible=t>=33.49;
      down.visible=id==="checklist"&&first>0;
      up.visible=id==="checklist"&&secondStroke>0;
      down.scale.x=first;up.scale.x=secondStroke;
      photo.position.y=-.064+.319*(1-s.photo);
      roller.rotation.x=-s.print*.592/.045;
      lamp.emissiveIntensity=s.print>=1?2.4:.25;
      feed?.(s.print);
      paper.visible=s.print>.001;
      file.rotation.x=.33*(1-s.file);
      file.rotation.y=-.046*s.file;
      badge.rotation.z=steady?0:s.swing;
      board.rotation.z=steady?0:s.give;
    }
  };
}
