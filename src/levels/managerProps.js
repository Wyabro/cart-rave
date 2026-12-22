import {managerPrint} from "./managerPrint.js";
import * as T from "three";
import {organicBanana,displayBananas} from "./displayBananas.js";
import {clipboardHalf,produceHardware} from "./dennisProps.js";
import {createGaryTransporter,createGaryArmor} from "../modes/garyVisuals.js";
import {createRedPusher} from "./cupDock.js";
import {awardPortrait} from "./awardPortrait.js";

export function managerProps(kit,objects,context){
  const {world,cast,group,own,pass}=kit;
  const {cold,door,clock,board,printer,receipt,badge,tug,tray,file,fruit}=objects;
  const {ink,steel,brass,cream,red,pad,pin,disc,pipe}=produceHardware(kit);
  const steady=context.steady||context.reducedMotion;
  const transport=own(createGaryTransporter()),armor=own(createGaryArmor());
  const carriage=group(cold,0,.927,0);
  carriage.rotation.y=Math.PI;carriage.scale.setScalar(.79);
  carriage.add(transport.group);
  const sidePanels=group(cast.gary.body);
  sidePanels.scale.setScalar(.79);sidePanels.add(armor.group);
  sidePanels.visible=false;
  pad(door,0,1.97,0,4.42,3.94,.112,.035,steel);
  pad(door,0,0,0,4.46,.14,.18,.036,ink);
  for(let i=0;i<22;i++)pad(door,0,.14+i*.174,.059,4.39,.025,.021,.009,ink);
  pin(clock,0,0,0,.562,.127,red);
  pin(clock,0,0,.059,.509,.043,brass);
  pin(clock,0,0,.086,.476,.022,cream);
  for(const [angle,h] of [[10.333*Math.PI/6,.247],[Math.PI*2/3,.37]]){
    const arm=group(clock,0,0,.112);
    arm.rotation.z=-angle;
    pad(arm,0,h/2,0,.038,h,.018,.008,ink);
  }
  pin(clock,0,0,.13,.052,.025,red);
  const banana=organicBanana(own);
  fruit.add(banana);
  const bounds=new T.Box3();
  const pan=group(world,-2.79,.585,1.153);
  pad(pan,0,0,0,.974,.053,.363,.021,brass);
  for(const x of [-.296,.296])pipe(pan,[[x,0,-.06],[x,-.08,-.18],[x,-.12,-.41]],.026,steel);
  createRedPusher(tug,{
    box:(p,color,x,y,z,w,h,d,r=.004)=>pad(p,x,y,z,w,h,d,r,color),
    disk:(p,color,x,y,z,r,d)=>pin(p,x,y,z,r,d,color)
  });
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
  const check=group(board,0,0,.056);
  pipe(check,[[-.179,-.058,0],[-.171,-.072,0],[-.141,-.035,0]],.006,red);
  // Roller feed. The lower edge stays at the slot.
  disc(printer,-.691,.32,.078,ink);
  disc(printer,-.377,.057,.62,steel);
  pad(printer,0,0,0,1.01,.273,.429,.061,ink);
  pad(printer,0,.417,-.039,.903,.696,.056,.026,steel);
  const roller=pin(printer,0,.132,.045,.045,.834,ink,"x");
  const paper=pad(receipt,0,.296,0,.788,.592,.007,.003,cream);
  pad(badge,0,0,0,.367,.146,.027,.012,steel);
  pad(tray,0,-.03,0,1.173,.067,.834,.025,ink);
  disc(tray,-.289,.06,.487,steel);
  disc(tray,-.495,.31,.068,ink);
  for(const x of [-.556,.556])pad(tray,x,.033,0,.059,.158,.852,.022,red);
  pad(file,0,.04,0,.965,.043,.675,.014,0xcb8542);
  pad(file,0,.069,0,.91,.018,.603,.006,cream);
  pad(file,0,.085,0,.962,.009,.652,.004,0xffbf63);
  pad(file,-.3,.04,-.36,.351,.034,.113,.015,0xcb8542);
  const scanner=group(board,0,0,0);
  pad(scanner,0,0,0,.038,.043,.071,.008,brass);
  pipe(scanner,[[0,0,.028],[-.043,.011,.121],[-.158,.036,.135]],.013,ink);
  pad(board,-.298,-.031,.145,.052,.377,.058,.014,steel);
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
  pin(printer,.378,.006,.221,.023,.005,0x09af7a).material.emissive.setHex(0x19a270);
  for(const x of [-.154,.154])pin(badge,x,.002,.016,.01,.008,ink);
  // Delivery chute behind the IN tray. Folder slides down the rails and drops.
  const chute=group(tray,0,.207,-.724);
  chute.rotation.x=.33;
  pad(chute,0,0,0,1.065,.045,.904,.018,steel);
  for(const x of [-.512,.512])pad(chute,x,.054,0,.046,.13,.91,.014,ink);
  for(let j=-2;j<3;j++)pin(chute,0,.02,.15*j,.038,.95,ink,"x");
  pad(chute,0,-.24,0,.159,.49,.18,.026,steel);
  for(const x of [-.156,.156])pad(badge,x,.066,-.04,.021,.07,.102,.009,steel);
  const feed=pass>=4?managerPrint(kit,{receipt,badge,file,clock,sleeve}):null;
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
  let lights,mouth;
  return {
    lighting(value){lights=value;},
    portrait(renderer){
      if(pass>=4)awardPortrait({frame,cast,rig:badge,mount,own,renderer});
      stand.visible=false;
      mouth=cast.gary.body.getObjectByName("tripo_part_7");
    },
    pose(s,rim){
      // Blend the existing crestfallen pose into the pauses between syllables.
      const weights=mouth?.morphTargetInfluences,indices=mouth?.morphTargetDictionary;
      if(weights&&indices.fall!=null){
        const reaction=s.id==="closing"?.61*s.dark:s.t>=22.35?.67*s.dismay:0;
        weights[indices.fall]=reaction*(1-weights[indices.boost]);
      }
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
      if(lights){
        lights.lamp.intensity=17*(1-chiller)*(1-late);
        lights.key.intensity=2.1-1.82*chiller-1.24*late;
        lights.fill.intensity=1.56-1.03*chiller-.94*late;
        rim.color.setHex(chiller?0x59beff:late?0xffb15c:0x95eeff);
        rim.intensity=6+5*chiller-3.5*late;
        if(pass>=5)world.environmentIntensity=.23-.18*late-.143*chiller;
        amber.intensity=cold.visible?.48:0;
      }
      const m=s.mark;
      scanner.visible=s.id==="checklist";
      scanner.position.set(-.179+.038*m-.154*Math.min(1,Math.max(0,(s.elapsed-1.11)/.23)),-.058+(m<.4?-.035*m:-.014+.062*(m-.4)),.078);
      const {id,t}=s,inspection=id==="inspection";
      const lift=id==="refrigeration"?s.lift:1;
      cold.scale.y=1;
      transport.update(s.elapsed,lift,steady,{phase:3});
      cast.gary.base.position.y=cold.visible?.18*(id==="refrigeration"?s.rise:1):0;
      cold.position.z=s.z;
      sidePanels.visible=id==="manager"&&context.phase===2;
      pan.visible=inspection;
      banana.rotation.x=(inspection?.18*s.examine:(s.roll-1)*11.82)-.49;
      if(fruit.visible){
        fruit.position.y=0;
        fruit.updateMatrixWorld(true);
        fruit.position.y=(inspection?.613:.004)-bounds.setFromObject(banana,true).min.y;
      }
      sleeve.visible=photo.visible=t>=33.49;
      check.visible=id==="checklist"&&s.mark>0;
      check.scale.setScalar(s.mark);
      check.position.set(-.179*(1-m),-.058*(1-m),.056);
      photo.position.y=-.064+.319*(1-s.photo);
      roller.rotation.x=-s.print*.592/.045;
      feed?.(s.print);
      paper.visible=s.print>.001;
      file.rotation.x=.33*(1-s.file);
    }
  };
}
