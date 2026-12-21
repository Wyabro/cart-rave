// Isolated review adapter. The production player is wired in Pass 08.
import { createClay } from "./opening-clay.js";
import { openingFrame } from "./opening-continuity.js";

export function createCupSceneView(canvas,scene,context){
  if(scene!=="opening")throw Error(scene);
  const pen=canvas.getContext("2d");
  canvas.width=960;
  canvas.height=540;
  let stage,closed=false;
  const ready=createClay(canvas.width,canvas.height,true,true,{
    camera:true,steadyCamera:context.steady,reducedMotion:context.reducedMotion,
    impactFlashesEnabled:context.flashes
  }).then(view=>{
    if(closed)view.dispose();
    else {
      stage=view;
      // The review draws WebGL offscreen. Report loss to the real scene gate.
      stage.surface.addEventListener("webglcontextlost",()=>{
        if(!closed)canvas.dispatchEvent(new Event("webglcontextlost"));
      },{once:true});
      canvas.addEventListener("review-loss",()=>stage.surface.getContext("webgl2")
        .getExtension("WEBGL_lose_context").loseContext(),{once:true});
    }
  });
  return {
    ready,
    render(shot,elapsed){
      const frame=openingFrame(shot.id,elapsed,context);
      if(!frame)throw Error("Opening already completed");
      const {t}=frame;
      pen.drawImage(stage.draw(t),0,0);
      canvas.dataset.time=String(t);
    },
    dispose(){closed=true;stage?.dispose();}
  };
}
