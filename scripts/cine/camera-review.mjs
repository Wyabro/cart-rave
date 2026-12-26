import { writeFile } from "node:fs/promises";
import sharp from "sharp";
import { cupLines } from "../../src/ui/cupShots.js";
import { OPENING_LENGTH } from "../../src/ui/cupOpeningShots.js";

export async function captureCamera(page,dir,options){
  const original=page.viewportSize();
  const proof=await page.evaluate(({length,locked})=>{
    const shots=[];
    let min=Infinity, closest, previous;
    for(let i=0;i<length*24;i++){
      const s=stage.inspect(i/24);
      const pose=JSON.stringify([s.eye,s.target,s.fov]);
      const cut=[s.beat.id,s.reaction,s.paperCut,s.t>=8.5&&s.t<11,s.t>=50.67&&s.t<51.04,
        s.t>=68.92&&s.t<70.54,s.t>=73.86].join("/");
      if(locked&&previous?.cut===cut&&previous.pose!==pose)throw Error("Unlocked camera at "+s.t);
      if(s.clearance<min){min=s.clearance;closest=s.t;}
      if(previous?.cut!==cut)shots.push({time:s.t,id:s.beat.id,from:pose});
      shots.at(-1).to=pose;
      previous={pose,cut};
    }
    return {frames:length*24,min,closest,shots};
  },{length:OPENING_LENGTH,locked:options.steadyCamera||options.reducedMotion});
  console.log("lens",proof.frames,proof.min,proof.closest);
  await writeFile(dir+"clearance.json",JSON.stringify(proof,null,2));
  for(const w of [original.height*4/3,Math.round(original.height*8/9)]){
    for(const t of [7.9,44.25,52.7,70.875,74.4]){
      const frame=await page.evaluate(([t,w,h])=>stage.frame(t,w/h),[t,w,original.height]);
      await sharp(Buffer.from(frame.png.split(",")[1],"base64"))
        .extract({left:(original.width-w)/2,top:0,width:w,height:original.height})
        .toFile(dir+w+"-"+frame.state.beat.id+".png");
    }
  }
  // Only the three VHS shots carry lines. Use the actual dialog stylesheet
  // and reserve one stable 4:3 rectangle for the entire tape, including holds.
  const captions=[];
  await page.evaluate(async ()=>{
    document.body.innerHTML='<dialog id="cr-cup-scene"><div class="cs-tape"><img></div><p class="cs-words" role="status"><b>NARRATOR</b><span></span></p><button>Skip <small>Esc / A</small> ▶▶</button></dialog>';
    document.querySelector("dialog").showModal();
    await document.fonts.ready;
  });
  for(const [width,height] of [[1280,720],[1024,768],[640,720],[844,390]]){
    await page.setViewportSize({width,height});
    for(const t of [23.5,28.5,57]){
      const result=await page.evaluate(async ({t,lines})=>{
        const {png,state}=renderAt(t);
        const d=document.querySelector("dialog"), words=d.querySelector("p"),span=words.querySelector("span");
        d.dataset.shot=state.beat.id;
        const img=d.querySelector("img");
        const skip=d.querySelector("button").getBoundingClientRect();
        const bottom=Math.min(...Object.entries(lines).filter(([k])=>k.startsWith("VHS_")).map(([,v])=>{
          span.textContent=v;
          return words.getBoundingClientRect().top;
        }));
        span.textContent=lines[state.beat.lineId];
        const rect=words.getBoundingClientRect();
        const frame=new Image();
        frame.src=png;
        await frame.decode();
        const c=document.createElement("canvas");
        c.width=frame.height*4/3;c.height=frame.height;
        c.getContext("2d").drawImage(frame,(c.width-frame.width)/2,0);
        img.src=c.toDataURL();
        await img.decode();
        const h=Math.min(bottom-8,innerWidth*.75);
        const top=skip.left<(innerWidth+h*4/3)/2?skip.bottom+4:0;
        const size=Math.min(h,bottom-top-8);
        img.parentElement.style.zIndex="1";
        Object.assign(img.style,{width:size*4/3+"px",height:size+"px",top:(top+bottom-8-size)/2+"px",left:(innerWidth-size*4/3)/2+"px"});
        const box=img.getBoundingClientRect();
        if(rect.left<0||rect.right>innerWidth||rect.bottom>innerHeight||box.bottom>rect.top||
          (skip.left<box.right&&skip.bottom>box.top))throw Error("Unsafe caption or skip at "+t);
        return {t,id:state.beat.id,gap:rect.top-box.bottom,box:box.toJSON(),caption:rect.toJSON()};
      },{t,lines:cupLines});
      captions.push({width,height,...result});
      await page.screenshot({path:dir+width+"x"+height+"-"+result.id+".png"});
    }
  }
  await page.setViewportSize(original);
  await writeFile(dir+"captions.json",JSON.stringify(captions,null,2));
  console.log("caption frames",captions.length,"minimum gap",Math.min(...captions.map(f=>f.gap)));
}
