import {createLens} from "./cinematicLens.js";
// The room and employee stay live. Only the two portions of the training
// tape use video. The director owns elapsed time and the separate sound mix.
import * as T from "three";
import { publicUrl } from "../utils/publicUrl.js";
import { loadPlayerCustomization } from "../carts/customization.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { sampleMotion } from "../ui/cupOpeningShots.js";
import { openingFrame } from "./opening-continuity.js";
import { frameOpening } from "./opening-camera.js";
import { createSurfaces } from "./opening-surfaces.js";
import { createLighting } from "./opening-light.js";
import { createFinish } from "./opening-finish.js";
import { cast } from "./opening-actor.js";
import { createOpeningDecision } from "./opening-decision.js";

function tapePlayer(canvas,{reducedMotion,flashes,lines}){
  const panel=document.createElement("div");
  panel.className="cs-tape";
  panel.hidden=true;
  panel.setAttribute("aria-hidden","true");
  const video=document.createElement("video"), card=document.createElement("img");
  video.muted=true;
  video.playsInline=true;
  video.preload="auto";
  if(!reducedMotion)video.src=publicUrl(flashes?"cinematics/orientation.mp4":"cinematics/orientation-stable.mp4");
  card.alt="";
  panel.append(card,video);
  canvas.after(panel);
  let current="",requested=false,width=0,height=0;
  function fit(){
    const dialog=panel.parentElement;
    if(width===dialog.clientWidth&&height===dialog.clientHeight)return;
    width=dialog.clientWidth;height=dialog.clientHeight;
    const skip=dialog.querySelector("button").getBoundingClientRect();
    // Measure a hidden copy. Never announce a future line through the live region.
    const measure=/** @type {HTMLElement} */(dialog.querySelector(".cs-words").cloneNode(true));
    measure.removeAttribute("role");
    measure.setAttribute("aria-hidden","true");
    measure.style.visibility="hidden";
    dialog.append(measure);
    measure.querySelector("b").textContent="NARRATOR";
    const bottom=Math.min(...lines.map(line=>{
      measure.querySelector("span").textContent=line;
      return measure.getBoundingClientRect().top;
    }));
    measure.remove();
    const h=Math.min(bottom-8,width*.75);
    const top=skip.left<(width+h*4/3)/2?skip.bottom+4:0;
    const size=Math.min(h,bottom-top-8);
    for(const element of [card,video])Object.assign(element.style,{
      width:size*4/3+"px",height:size+"px",top:(top+bottom-8-size)/2+"px",left:(width-size*4/3)/2+"px"
    });
  }
  function pause(hidden){
    if(hidden){video.pause();requested=false;}
  }
  return {
    pause,
    render(shot,t){
      if(shot.tape==null){
        if(!panel.hidden){pause(true);panel.hidden=true;}
        return false;
      }
      const still=shot.id==="offer"&&t<77/24?"team":shot.id;
      if(current!==still){
        current=still;
        card.src=publicUrl("cinematics/"+current+".webp");
        panel.hidden=false;
      }
      fit();
      const hold=t>=shot.pictureDuration;
      const position=shot.tape+Math.min(t,shot.pictureDuration-1/24);
      if(!reducedMotion&&!video.error&&video.readyState>=1){
        if(hold)pause(true);
        if(!video.seeking&&Math.abs(video.currentTime-position)>(hold ? .02 : .15))video.currentTime=position;
        if(!requested&&!hold){
          requested=true;
          video.play().catch(()=>{requested=false});
        }
      }
      video.hidden=(!hold&&video.paused)||video.seeking||video.readyState<2||!!video.error;
      return true;
    },
    dispose(){
      pause(true);
      video.removeAttribute("src");
      if(!reducedMotion)video.load();
      panel.remove();
    }
  };
}

export function createOpeningStage(canvas,context){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const world=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.04,60);
  const lens=createLens(renderer,"opening");
  const lighting=createLighting(),geometry=new T.BoxGeometry();
  const finish=createFinish(720,{reducedMotion:context.reducedMotion,impactFlashesEnabled:context.flashes});
  const tape=tapePlayer(canvas,context);
  const controller=new AbortController();
  let actor,surfaces,decision,closed=false;
  const ready=Promise.all([
    cast(loadPlayerCustomization(),true,true,controller.signal).then(a=>{if(closed)a.dispose();else actor=a;}),
    createSurfaces(cupPlayerName(),true).then(m=>{if(closed)m.dispose();else surfaces=m;})
  ]).then(()=>{
    if(!closed)decision=createOpeningDecision(actor.mesh,surfaces.screen,context.reducedMotion);
  });
  function group(parent,at,yaw=0){
    const node=new T.Group();
    node.position.fromArray(at);node.rotation.y=yaw;parent.add(node);
    return node;
  }
  function tube(parent,at,size){
    const mesh=new T.Mesh(geometry,null);
    mesh.position.fromArray(at);mesh.scale.fromArray(size);parent.add(mesh);
    return mesh;
  }
  function renderAt(t){
    const s=sampleMotion(t);
    frameOpening(s,context.steady||context.reducedMotion);
    const scale=Math.min(window.devicePixelRatio,1920/Math.max(1,canvas.clientWidth),1080/Math.max(1,canvas.clientHeight));
    const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    const viewport=Math.min(h,Math.round(w*.75));
    renderer.setViewport(0,(h-viewport)/2,w,viewport);
    renderer.setClearColor(0x161616);
    camera.aspect=w/viewport;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(s.fov/2))*Math.max(1,1.47/camera.aspect)));
    camera.position.fromArray(s.eye);
    camera.lookAt(s.target[0],s.target[1],s.target[2]);
    camera.updateProjectionMatrix();
    world.clear();
    const glint=decision.apply(s);
    surfaces.draw(world,s,renderer,group,(parent,p,yaw,k=1)=>{
      lighting.ground(parent,p,k,"press" in s?s.press:0);
      actor.place(parent,p,yaw,k,s,false);
    });
    lighting.apply(world,s,renderer,tube,glint);
    finish.prepare(world,s,renderer);
    lens.draw(world,camera,s,viewport);
  }
  return {
    ready,pause:tape.pause,renderAt,
    async warm(shots,signal,deadline=Infinity){
      // Exercise both sets and the reflective visor behind the loading slate.
      for(const t of [3.5,42.5,62.4,0]){
        if(closed||signal?.aborted||performance.now()>=deadline)return;
        renderAt(t);
        await new Promise(done=>setTimeout(done));
      }
    },
    render(shot,elapsed){
      if(tape.render(shot,elapsed))return;
      const frame=openingFrame(shot.id,elapsed,context);
      if(frame)renderAt(frame.t);
    },
    dispose(){
      if(closed)return;
      closed=true;
      controller.abort();
      decision?.dispose();
      lens.dispose();tape.dispose();world.clear();actor?.dispose();surfaces?.dispose();
      finish.dispose();lighting.dispose();geometry.dispose();
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}
