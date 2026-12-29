/** Browser half of pass-review.mjs. All clocks use original shot offsets. */
import {cupShots,cupLines} from "../../src/ui/cupShots.js";
import {createStage} from "./opening-blockout.js";
import {createClay} from "./opening-clay.js";
import {createNightShift} from "../../src/levels/nightShift.js";
import {createExpression} from "../../src/levels/expression.js";
import {createPrinciple} from "../../src/levels/principle.js";
import {createLift} from "../../src/levels/liftStage.js";
import {createAward} from "../../src/levels/awardBay.js";
import {createRoad} from "../../src/levels/roadBay.js";
import {createRefreshments} from "../../src/levels/refreshments.js";
import {createDennis} from "../../src/levels/dennis.js";
import {createManager} from "../../src/levels/manager.js";
import {createLate} from "../../src/levels/late.js";
import {createZeroTolerance} from "../../src/levels/zeroTolerance.js";
import "../../src/ui/styles/tokens.css";
import "../../src/ui/styles/cupScene.css";

const factories={expression:createExpression,principle:createPrinciple,travel:createLift,award:createAward,
  road:createRoad,refreshments:createRefreshments,gary:createDennis,refrigeration:createManager,
  loss:createManager,victory:createManager,late:createLate,zeroTolerance:createZeroTolerance};
function timeline(id){
  const context={levelId:"rooftop",rank:2,phase:3,losses:1,imitation:1,complaints:1,
    showPusher:id==="victory",steady:false,reducedMotion:false,flashes:true};
  const shots=cupShots(id,context);
  if(!shots.length)throw Error("Missing shots for "+id);
  return {context,shots};
}
export async function captions(id){
  const {shots}=timeline(id);
  document.body.innerHTML='<dialog id="cr-cup-scene"><p class="cs-words"><b></b><span></span></p><button>Skip <small>Esc / A</small> ▶▶</button></dialog>';
  const d=document.querySelector("dialog"),p=d.querySelector("p");
  d.dataset.scene=id;
  d.showModal();
  const result=[];
  for(const shot of shots.filter(s=>s.line)){
    d.dataset.shot=shot.id;
    if(shot.tape!=null&&!d.querySelector(".cs-tape")){
      const tape=document.createElement("div");
      tape.className="cs-tape";d.append(tape);
    }
    const who=shot.line.split("_")[/^(PP|BR_|UB)/.test(shot.line)?1:0];
    d.querySelector("b").textContent=who==="VHS"?"NARRATOR":who;
    d.querySelector("span").textContent=cupLines[shot.line];
    p.getBoundingClientRect();
    await document.fonts.ready;
    const {left,right,top,bottom}=p.getBoundingClientRect();
    result.push({line:shot.line,left,right,top,bottom,width:innerWidth,height:innerHeight,
      fits:!!cupLines[shot.line]&&left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight&&p.scrollWidth<=p.clientWidth+1});
  }
  d.remove();
  return result;
}
export async function capture({id,pass,width,scan}){
  const {context,shots}=timeline(id);
  const opening=id==="opening",night=!opening&&!factories[id];
  const height=Math.round(width/(opening?16/9:2.39));
  const canvas=document.createElement("canvas");
  canvas.style.cssText="width:"+width+"px;height:"+height+"px";document.body.append(canvas);
  const options={reducedMotion:false,impactFlashesEnabled:true,camera:pass===6,steadyCamera:false};
  const view=opening?(pass===1?createStage(width,height):await createClay(width,height,pass>=3,pass>=4,pass>=5?options:null))
    :night?createNightShift(canvas,id,context):factories[id](canvas,context,pass);
  const marks=shots.map(({id,startSec,duration,pictureDuration,line,at})=>({id,startSec,duration:pictureDuration??duration,line,at}));
  const frames=[];
  window.reviewPass=pass;
  try{
    await view.ready;
    const draw=(m,elapsed)=>{
      const t=m.startSec+elapsed;
      if(!Number.isFinite(t))throw Error("Missing timestamp "+m.id);
      const frame=opening?view.renderAt(t):null;
      const s=opening?frame.state:view.renderAt(t);
      return {shot:m.id,t,clearance:s.clearance,camera:s.camera??s.eye,target:s.target,fov:s.fov,
        poses:s.poses??s.actors,focus:s.focus,lights:s.lights,
        image:(opening?frame.png:canvas.toDataURL("image/jpeg",.94)).split(",")[1]};
    };
    for(const m of marks)frames.push(draw(m,m.duration/2));
    const last=marks.at(-1);
    frames.push(draw(last,Math.max(0,last.duration-1/24)));
    const index=Math.floor(marks.length/2),mid=marks[index];
    const reverse=draw(mid,mid.duration/2).image===frames[index].image;
    let closest=null,count=0,firstIssue=null;
    if(pass===6&&scan){
      window.inspectOnly=true;
      for(const m of marks)for(let i=0;i/24<m.duration;i++){
        const t=m.startSec+i/24;
        const s=opening?view.inspect(t):view.renderAt(t);
        const gap=s.clearance;
        if(!Number.isFinite(gap))throw Error("Missing clearance at "+t);
        if(!closest||gap<closest.gap)closest={shot:m.id,t,gap};
        if(gap<=0&&!firstIssue)firstIssue={shot:m.id,t,gap};
        count++;
      }
    }
    return {id,pass,width,height,marks,frames,reverse,closest,count,firstIssue,
      mode:night?"Rooftop production geometry with diagnostic material and light overrides":"Native review stage"};
  }finally{
    window.inspectOnly=false;
    view.dispose();
    if(!opening)canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  }
}
