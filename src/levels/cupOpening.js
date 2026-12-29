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

// The decoder is never composited over the room. Both playback and the
// frame exporter feed the same curved screen and use the scene audio bus.
function tapePlayer(canvas,{reducedMotion,flashes}){
  const video=document.createElement("video");
  video.hidden=true;
  video.muted=true;
  video.playsInline=true;
  video.preload="auto";
  if(!reducedMotion)video.src=publicUrl(flashes?"cinematics/orientation.mp4":"cinematics/orientation-stable.mp4");
  canvas.after(video);
  function material(map){
    map.colorSpace=T.SRGBColorSpace;
    return new T.MeshBasicMaterial({map,toneMapped:false,fog:false});
  }
  const live=reducedMotion?null:material(new T.VideoTexture(video));
  const stills=new Map(),loader=new T.TextureLoader();
  let closed=false,requested=false;
  const ready=Promise.all(["orientation","family","transfer","portrait","team","offer"].map(async id=>{
    const map=await loader.loadAsync(publicUrl("cinematics/"+id+".webp")).catch(()=>null);
    if(!map)return;
    if(closed)map.dispose();
    else stills.set(id,material(map));
  }));
  function pause(hidden){
    if(hidden){video.pause();requested=false;}
  }
  function picture(shot,t,recorded=false){
    if(shot.tape==null){
      if(requested)pause(true);
      return null;
    }
    const still=stills.get(shot.id==="offer"&&t<77/24?"team":shot.id);
    if(!live||video.error||video.readyState<1)return still;
    if(recorded){
      live.map.needsUpdate=true;
      return live;
    }
    const hold=t>=shot.pictureDuration;
    const position=shot.tape+Math.min(t,shot.pictureDuration-1/24);
    if(hold)pause(true);
    if(!video.seeking&&Math.abs(video.currentTime-position)>(hold?.02:.15))video.currentTime=position;
    if(!requested&&!hold){
      requested=true;
      video.play().catch(()=>{requested=false});
    }
    return (!hold&&video.paused)||video.seeking||video.readyState<2?still:live;
  }
  return {
    ready,pause,picture,
    dispose(){
      closed=true;
      pause(true);
      for(const m of [...stills.values(),live]){
        m?.map.dispose();
        m?.dispose();
      }
      video.removeAttribute("src");
      if(!reducedMotion)video.load();
      video.remove();
    }
  };
}

export function createOpeningStage(canvas,context){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const world=new T.Scene(),camera=new T.PerspectiveCamera(38,1,.04,60);
  const lens=createLens(renderer,"opening");
  const lighting=createLighting();
  const finish=createFinish(720,{reducedMotion:context.reducedMotion,impactFlashesEnabled:context.flashes});
  const tape=tapePlayer(canvas,context);
  const controller=new AbortController();
  let actor,surfaces,decision,closed=false;
  const ready=Promise.all([
    tape.ready,
    cast(loadPlayerCustomization(),true,true,controller.signal).then(a=>{if(closed)a.dispose();else actor=a;}),
    createSurfaces(cupPlayerName(),true,null,context.equipmentPass).then(m=>{if(closed)m.dispose();else surfaces=m;})
  ]).then(()=>{
    if(!closed)decision=createOpeningDecision(actor.mesh,surfaces.screen,context.reducedMotion);
  });
  function group(parent,at,yaw=0){
    const node=new T.Group();
    node.position.fromArray(at);node.rotation.y=yaw;parent.add(node);
    return node;
  }
  function renderAt(t,image=null){
    const playing=(t>=15&&t<35)||(t>=55&&t<62);
    // Use the physical staff set on both sides of the interruption. The
    // printed performance review remains in the printer when the tape resumes.
    const s={...sampleMotion(playing?(t<35?14.99:54.99):t),screenImage:image};
    const steady=context.steady||context.reducedMotion;
    if(playing){
      const settle=steady?1:T.MathUtils.smoothstep(t,t<35?15:55,t<35?16.7:56);
      s.eye=[-1.16-.39*settle,3.45+.18*settle,2.53-.47*settle];
      s.target=[-1.59,3.52,-2.35];
      s.fov=37;
    }else frameOpening(s,steady);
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
    lighting.apply(world,s,renderer,null,glint);
    finish.prepare(world,s,renderer);
    lens.draw(world,camera,{...s,still:!!context.reducedMotion,calm:context.reducedMotion||context.flashes===false},viewport);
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
    render(shot,elapsed,dt=0,recorded=false){
      const frame=openingFrame(shot.id,elapsed,context);
      if(frame)renderAt(frame.t,tape.picture(shot,elapsed,recorded));
    },
    dispose(){
      if(closed)return;
      closed=true;
      controller.abort();
      decision?.dispose();
      lens.dispose();tape.dispose();world.clear();actor?.dispose();surfaces?.dispose();
      finish.dispose();lighting.dispose();
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}
