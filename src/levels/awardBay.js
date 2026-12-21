import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {awardPortrait,awardGlass} from "./awardPortrait.js";
import {BokehPass} from "three/addons/postprocessing/BokehPass.js";
import {lettering} from "./produceProps.js";
import * as T from "three";
import {createBayScene} from "./principle.js";
import {directAward,awardBeats} from "../ui/awardShots.js";
import {displayBananas} from "./displayBananas.js";

export function createAward(canvas,context={},pass=8){
  return createBayScene(canvas,context,pass,{direct:directAward,beats:awardBeats,build});
}

function build({world,own,group,box,cast,pass}){
  const frame=group(world,-1.22,1.07,2.05);
  const brass=0xe9a539,navy=0x132c45;
  function rounded(parent,x,y,z,w,h,d,r,color){
    const m=box(parent,x,y,z,1,1,1,color,own(new RoundedBoxGeometry(w,h,d,3,r)));
    if(color===brass){m.material.metalness=.54;m.material.roughness=.26;}
    return m;
  }
  function drum(parent,x,y,z,r,h,color){
    const m=box(parent,x,y,z,1,1,1,color,own(new T.CylinderGeometry(r,r,h,48)));
    if(color===brass)m.material.metalness=.5;
    return m;
  }
  const cream=0xffe9be,black=0x231921;
  rounded(frame,0,0,0,1.38,.95,.082,.035,brass);
  rounded(frame,0,0,.042,1.29,.86,.022,.01,0x553129);
  for(const x of [-.52,.52])for(const y of [-.38,.38]){
    rounded(frame,x,y,.058,.052,.09,.012,.005,black);
    drum(frame,x,y,.065,.012,.008,brass).rotation.x=Math.PI/2;
  }
  rounded(frame,0,-.28,.071,.19,.29,.046,.02,navy);
  rounded(frame,0,-.34,.1,.15,.045,.035,.015,brass);
  rounded(frame,0,0,-.043,1.302,.873,.026,.012,navy);
  box(frame,0,-.59,0,.079,.92,.079,navy);
  box(frame,0,-1.03,0,.72,.08,.43,navy);
  const clipboard=group(world,.614,.81,1.55);
  clipboard.rotation.x=-.4;
  rounded(clipboard,0,0,0,.64,.6,.04,.018,navy);
  rounded(clipboard,0,0,.02,.58,.539,.014,.006,cream);
  rounded(clipboard,0,.259,.038,.209,.076,.027,.012,brass);
  rounded(clipboard,0,.267,.054,.152,.033,.011,.005,black);
  rounded(clipboard,0,0,-.026,.58,.539,.014,.006,cream);
  drum(world,.614,.336,1.47,.035,.672,brass);
  drum(world,.614,.028,1.47,.213,.056,navy);
  const stand=group(world,1.32,.9,1.1);
  drum(stand,0,-.85,0,.34,.10,navy);
  drum(stand,0,-.77,0,.26,.06,brass);
  drum(stand,0,-.44,0,.088,.64,navy);
  for(const y of [-.72,-.17,-.5])drum(stand,0,y,0,.112,.041,brass);
  drum(stand,0,-.094,0,.236,.098,brass);
  drum(stand,0,-.026,0,.215,.063,0x124337);
  const mount=group(stand);
  mount.rotation.y=Math.PI/2;
  const fruit=displayBananas(mount,own,group,pass);
  fruit.forEach((b,i)=>b.visible=i===4);
  fruit[4].position.set(0,0,0);
  const rig=group(cast.gary.base);
  rounded(rig,-1.094,.84,-.729,.834,.105,.147,.026,navy);
  rounded(rig,-.838,.85,-.729,.43,.177,.26,.03,brass);
  drum(rig,-1.425,1.22,-.729,.046,.864,brass);
  const carriage=group(rig,-1.425,1.15,-.729);
  drum(carriage,0,0,0,.084,.157,navy);
  const roller=group(carriage,0,0,-.433);
  drum(carriage,0,0,-.18,.037,.36,brass).rotation.x=Math.PI/2;
  const wool=box(roller,0,0,0,1,1,1,0xffedcb,own(new T.CylinderGeometry(.12,.12,.34,32)));
  wool.rotation.x=Math.PI/2;
  for(const end of [-1,1]){
    drum(roller,0,0,.17*end,.091,.024,navy).rotation.x=Math.PI/2;
    drum(roller,0,0,.187*end,.064,.017,brass).rotation.x=Math.PI/2;
  }
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    const tuft=drum(roller,.108*Math.sin(a),.108*Math.cos(a),0,.017,.333,i%6===0?0x42abae:cream);
    tuft.rotation.x=Math.PI/2;
  }
  rounded(roller,0,0,-.199,.096,.019,.014,.006,navy);
  const light=new T.SpotLight(0x168fff,0,6,.37,.76);
  light.position.set(-1.2,2.9,3.45);
  world.add(light,light.target);
  const glass=pass>=5?awardGlass(frame,own):null;
  if(pass>=4){
    const paper=document.createElement("canvas");
    paper.width=1024;paper.height=940;
    const g=paper.getContext("2d");
    g.fillStyle="#fff6da";g.fillRect(0,0,1024,940);
    g.fillStyle="#123555";g.fillRect(0,91,1024,180);
    g.fillStyle="#fff3b6";g.textAlign="center";g.font="900 98px Arial";
    g.fillText("PERFORMANCE",512,219,910);
    for(let i=0;i<5;i++){
      g.fillStyle="#b0c6be";g.fillRect(92,320+107*i,830,9);
      g.fillStyle="#168066";g.fillRect(100,351+107*i,435+65*i,47);
      g.font="bold 80px Arial";g.fillText("✓",864,404+107*i);
    }
    const map=lettering(paper,own);
    for(const side of [-1,1]){
      const page=box(clipboard,0,0,side*.034,.56,.516,1,0xffffff,own(new T.PlaneGeometry()));
      page.rotation.y=side<0?Math.PI:0;
      page.material.map=map;
    }
  }
  let blur,buffer;
  return {
    portrait(renderer){
      if(pass>=4)awardPortrait({frame,cast,rig,mount,own,renderer});
    },
    focus(renderer,camera,s){
      if(pass<5)return renderer.render(world,camera);
      if(!blur){
        blur=own(new BokehPass(world,camera,{focus:2,aperture:.009,maxblur:.012}));
        blur.renderToScreen=true;
        blur.materialBokeh.fragmentShader=blur.materialBokeh.fragmentShader.replace("gl_FragColor.a = 1.0;","gl_FragColor.a = 1.0;\n#include <colorspace_fragment>");
        buffer=own(new T.WebGLRenderTarget(1,1,{samples:4}));
      }
      const {width,height}=renderer.domElement;
      buffer.setSize(width,height);blur.setSize(width,height);
      blur.uniforms.focus.value=1.45+.66*s.focus;
      blur.uniforms.aperture.value=.009*Math.min(1,(5.19-s.t)/.3);
      renderer.setRenderTarget(buffer);
      renderer.render(world,camera);
      blur.render(renderer,null,buffer);
    },
    poses:s=>({
      gary:[0,-s.back,Math.PI,.045+s.read*.089],
      player:[3.24,1.79,1.37,.106-.17*s.raise+.05*s.follow],
      wayne:[-2.51,-.13,3.35,.124-.23*s.react],
    }),
    acting:(id,s)=>({travel:id==="gary"?-s.back:0,glance:id==="player"?.45*s.follow:id==="gary"?-.26*s.read:.35*s.react}),
    pose(s,rim){
      if(glass)glass.offset.x=.89-1.78*s.shine;
      carriage.position.y=1.135+.39*s.stroke;
      roller.position.x=-.028*(2*s.stroke-1)**2;
      rig.position.x=-.15*Math.min(1,s.back*6);

      roller.rotation.z=s.turn;
      rim.position.set(-2.6+3.8*s.sweep,1.9,2.85);
      rim.color.setHex(0x178fff);
      light.target.position.set(-2.7+3*s.sweep,1.14,2.06);
      light.intensity=pass>=3?64*Math.sin(Math.PI*s.sweep):0;
      rim.intensity=pass>=3?8*Math.sin(Math.PI*s.sweep):0;
    }
  };
}
