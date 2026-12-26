// node scripts/capture-opening.mjs [--clay|--light|--materials|--finish|--camera] [--steady|--reduced|--no-flashes] [--vhs] [--alt] [--hd] [seconds ...]
import { spawn } from "node:child_process";
import { once } from "node:events";
import { build, preview } from "vite";
import { chromium } from "playwright";
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { OPENING_LENGTH, openingTimeline } from "../src/ui/cupOpeningShots.js";
import { captureCamera } from "./cine/camera-review.mjs";

const OPENING_ID = "ch1-s1-another-day-at-work";
const reducedMotion=process.argv.includes("--reduced");
const impactFlashesEnabled=!process.argv.includes("--no-flashes");
const camera=process.argv.includes("--camera");
const steadyCamera=process.argv.includes("--steady");
const finish=(camera||process.argv.includes("--finish"))?{reducedMotion,impactFlashesEnabled,camera,steadyCamera}:null;
const dressed=!!finish||process.argv.includes("--materials");
const alt=process.argv.includes("--alt"),hd=process.argv.includes("--hd");
const lit=dressed||process.argv.includes("--light");
const clay=lit||process.argv.includes("--clay");
const custom = process.argv.slice(2).filter(a=>!a.startsWith("--")).map(Number);
const times = custom.length ? custom : lit ? [6.25,11.45,28.5,44.25,51.58,70.75] : clay ? [6.25,11.45,28.5,48.5,51.58,70.75] : [6.25,11.45,28.5,44.25,49,70.75];
const variant=reducedMotion?"reduced":steadyCamera?"steady":impactFlashesEnabled?"standard":"no-flashes";
const pass=camera?"/pass-06/"+variant+"/":finish?"/pass-05/"+variant+"/":"/pass-04/";
const dir = ".diag-captures/cine-"+OPENING_ID+(dressed?pass+(alt?"contrast":"default")+(hd?"-1080/":"-720/"):lit?"/pass-03/":clay?"/pass-02/":"/pass-01/")+(custom.length?"seeks/":"");
const width=hd?1920:1280, height=hd?1080:720;
let server, bundle;
if(clay){
  const config={outDir:".diag-captures/clay-preview"};
  await build({build:config,logLevel:"error",plugins:[{name:"clay",enforce:"pre",transform(_,id){
    if(id.endsWith("/src/main.js"))return (camera?'import "./ui/styles/tokens.css";import "./ui/styles/cupScene.css";':'')+'import {createClay} from "../scripts/cine/opening-clay.js";window.createClay=createClay;';
  }}]});
  server=await preview({build:config,preview:{host:"127.0.0.1",port:5476}});
}else [bundle] = await build({
  configFile:false, publicDir:false, logLevel:"error",
  build:{write:false,lib:{entry:"scripts/cine/opening-blockout.js",name:"Stage",formats:["iife"]}},
});
const browser=await chromium.launch({channel:"chrome",headless:true});
const frames=[];
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
await mkdir(dir,{recursive:true});
try {
  const page=await browser.newPage({viewport:{width,height}});
  if(dressed)await page.addInitScript(contrast=>{
    localStorage.cartRaveUsername=contrast?"Trolley McTrolleyface":"Wyatt";
    if(contrast){
      localStorage.cartRaveDevUnlocks="all";
      localStorage.cartRaveCustomization=JSON.stringify({
        color:"blue",pattern:"checker",sunglassesStyle:"goldMirror",basketId:"claw-machine",
      });
    }
  },alt);
  if(clay)await page.goto(server.resolvedUrls.local[0],{waitUntil:"domcontentloaded"});
  else await page.addScriptTag({content:bundle.output[0].code});
  await page.evaluate(async ([w,h,light,surface,options])=>{
    window.stage=window.createClay?await window.createClay(w,h,light,surface,options):Stage.createStage(w,h);
    window.renderAt=stage.renderAt;
    // Start at the same entrance mark even for isolated, out-of-order tape seeks.
    if(surface)stage.renderAt(0);
  },[width,height,lit,dressed,finish]);
  if(camera&&!custom.length)await captureCamera(page,dir,finish);
  const seek = async t => {
    const {png,...data}=await page.evaluate(t=>window.renderAt(t),t);
    const bytes=Buffer.from(png.split(",")[1],"base64");
    return { bytes, sha256:hash(bytes), ...data };
  };
  for(const t of times){
    const { bytes,...data }=await seek(t);
    if(dressed)assert.equal(data.state.profile.name,alt?"Trolley McTrolleyface":"Wyatt");
    if(dressed&&alt){
      const {profile}=data.state;
      assert.equal(profile.color,"blue");
      assert.equal(profile.pattern,"checker");
      assert.equal(profile.sunglassesStyle,"goldMirror");
      assert.equal(profile.basketId,"claw-machine");
    }
    const name=t.toFixed(3)+"-"+data.state.beat.id+".png";
    await writeFile(dir+name,bytes);
    frames.push({name,...data});
    console.log(name,data.sha256.slice(0,12));
  }
  for(const b of openingTimeline)assert.equal((await seek(b.startSec)).state.beat.id,b.id);
  if(finish && reducedMotion){
    for(const b of openingTimeline.filter(b=>b.set==="tape")){
      const split=b.id==="offer"?[b.startSec+77/24]:[];
      const cuts=[b.startSec,...split,b.startSec+b.duration];
      let previous;
      for(let i=1;i<cuts.length;i++){
        const first=await seek(cuts[i-1]);
        const last=await seek(cuts[i]-1/24);
        assert.equal(first.sha256,last.sha256,b.id+" moved during a reduced-motion hold");
        assert.notEqual(previous,first.sha256,b.id+" missed a reduced-motion cut");
        previous=first.sha256;
      }
    }
  }
  for(const f of frames.toReversed()) {
    const again=await seek(f.state.t);
    assert.deepEqual(again.state,f.state);
    if(again.sha256!==f.sha256)await writeFile(dir+"reverse-"+f.name,again.bytes);
    assert.equal(again.sha256,f.sha256,f.name+" changed on reverse seek");
  }
  const vhs=finish&&process.argv.includes("--vhs");
  if(vhs||(clay&&!lit&&!custom.length)){
    const fps=vhs?24:12;
    const encoder=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate",String(fps),"-i","-",
      ...(vhs?["-vf","crop="+(height*4/3)+":"+height]:[]),
      "-an","-c:v","libx264","-crf","17","-pix_fmt","yuv420p","-movflags","+faststart",dir+(vhs?"tape.mp4":"clay.mp4")],{stdio:["pipe","inherit","inherit"]});
    const done=once(encoder,"close");
    try {
      for(let i=0;i<(vhs?27:OPENING_LENGTH)*fps;i++){
        if(i%60===0)console.log(i/fps);
        const t=i/fps;
        if(!encoder.stdin.write((await seek(vhs?t+(t<20?15:35):t)).bytes))await once(encoder.stdin,"drain");
      }
    }finally{encoder.stdin.end();}
    assert.equal((await done)[0],0);
  }
  await page.evaluate(()=>stage.dispose());
  await writeFile(dir+"marks.json",JSON.stringify({width,height,chrome:browser.version(),frames,openingTimeline},null,2));
} finally { await browser.close(); await server?.close(); }

if(!custom.length){
  const labels=lit ? ["Brochure and tire","Sunset at the exit","Back row on the fork","Receipt at the slot","Return to the printer","Button contact"] : clay ? ["Catch the brochure","Take the handle","Lift the back row","Read the verdict","Reverse for one last line","Commit to the button"] : ["Catch the brochure","The customer takes the handle","Remove the back row",
    "Print the decision","Leave one cart in the portrait","Press the button"];
  const items=[];
  for(const [i,frame] of frames.entries()){
    const left=24+i%2*660,top=90+Math.floor(i/2)*430;
    const title=`<svg width="640" height="54" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#1b293a"/>
      <text x="15" y="34" fill="#61f4da" font-family="Consolas" font-size="21">${frame.state.t.toFixed(2)} s</text>
      <text x="142" y="34" fill="#f4f7fa" font-family="Arial" font-weight="bold" font-size="22">${labels[i]}</text></svg>`;
    items.push({input:await sharp(dir+frame.name).resize(640).png().toBuffer(),left,top});
    items.push({input:Buffer.from(title),left,top:top+360});
  }
  items.push({left:24,top:18,input:Buffer.from(`<svg width="1300" height="62" xmlns="http://www.w3.org/2000/svg">
    <g font-family="Arial" font-weight="bold"><text x="0" y="36" font-size="27" fill="white">ANOTHER DAY AT WORK</text>
    <text x="366" y="35" font-size="20" fill="#99afc8">${camera?"06   /   CAMERA   "+variant.toUpperCase():finish?"05   /   FINISH   "+variant.toUpperCase():dressed?"04   /   MATERIALS     +     CAST":lit?"03   /   LIGHT     +     SEPARATION":clay?"02   /   CLAY     +     BLOCKING":"01   /   STAGE     +     TIMELINE"}</text>
    <text x="944" y="35" font-size="19" fill="#61f4da">${dressed?(alt?"CONTRAST":"DEFAULT"):lit?"GRAY CLAY":clay?"12 FPS":"→  SIGHTLINE"}</text>
    <text x="1130" y="35" font-size="19" fill="#ffbc69">${dressed?height+"p":lit?"NO FLASH":clay?"75 SEC":"→  ACTION"}</text></g></svg>`)});
  await sharp({create:{width:1348,height:1390,channels:3,background:"#0b111b"}})
    .composite(items).png().toFile(dir+"contact-sheet.png");
}
console.log(dir+"   "+frames.length+" reverse seeks matched.");
