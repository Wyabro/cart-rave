import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const out = ".diag-captures/ko09";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({channel:"chrome", headless:true});
try {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.on("pageerror", console.error);
  page.on("console", m => { if (m.type()==="error") console.error(m.text().slice(0,300)); });
  await page.addInitScript(()=>{
    Object.assign(localStorage,{cartRaveUsername:"KOtest",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:"classicRecord",cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"true"});
    window.tick = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => tick(t=>{if(!window.freezeArena) cb(t);});
  });
  await page.route("https://cloudflareinsights.com/**",r=>r.fulfill({status:204}));
  await page.goto("http://127.0.0.1:4000/?room=solo&level=classicRecord&preset=high&diag=1&quarksKo=1");
  await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running",null,{timeout:60000});
  console.log(await page.evaluate(async()=>{
    const fx=await import("/src/effects/koHitmarkerFx.js");
    const {scene,camera,renderer,composer}=window.__cartRavePerf;
    const gl=renderer.getContext();
    const gpu=gl.getExtension("WEBGL_debug_renderer_info");
    const target=camera.position.clone();
    function place(){
      const dir=camera.getWorldDirection(target);
      dir.y=0;
      dir.normalize().multiplyScalar(14).add(camera.position);
      target.y=1;
      target.x+=4.6*camera.matrixWorld.elements[0];
      target.z+=4.6*camera.matrixWorld.elements[2];
    }
    place();
    await import("/src/effects/quarksKo.js");
    fx.spawnKoWorldHitmarker(scene,target.x,1,target.z);
    await new Promise(r=>setTimeout(r,180));
    const live=scene.getObjectByName("quarksKo")?.children[0]?.geometry.instanceCount;
    await new Promise(r=>setTimeout(r,850));
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));
    const limit=performance.now()+5000;
    while(camera.position.x>24 && performance.now()<limit) await new Promise(r=>tick(r));
    window.freezeArena=true;
    place();
    const pixel=new Uint8Array(4);
    window.testKo=async(mode,count,frames,save)=>{
      fx.clearKoHitmarkers();
      history.replaceState(null,"","?quarksKo="+mode);
      const times=[], images=[];
      let calls=0;
      const info=renderer.info;
      info.autoReset=false;
      for(let i=save?0:-30;i<frames;i++){
        if(!save) await new Promise(r=>tick(r));
        info.reset();
        const start=performance.now();
        if(i%30===0){
          for(let j=0;j<count;j++){
            const pos=target.clone();
            pos.x+= (j-(count-1)/2)*2*camera.matrixWorld.elements[0];
            pos.z+= (j-(count-1)/2)*2*camera.matrixWorld.elements[2];
            fx.spawnKoWorldHitmarker(scene,pos.x,pos.y,pos.z,0xff2bd6,1);
          }
          window.epoch=performance.now();
        }
        fx.updateKoHitmarkers(epoch+((i+30)%30)*1000/30,1/30);
        composer.render();
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if(i<0) continue;
        times.push(performance.now()-start);
        calls+=info.render.calls;
        if(save) images.push(renderer.domElement.toDataURL("image/jpeg",0.94).split(",")[1]);
      }
      if(mode && !scene.getObjectByName("quarksKo")) throw Error("Missing burst");
      return {mode,count,times,calls:calls/frames,images};
    };
    if(live!==84) throw Error("Live burst did not emit 84 shards");
    return {live,gpu:gpu&&gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL),camera:camera.position.toArray(),target:target.toArray(),size:[gl.drawingBufferWidth,gl.drawingBufferHeight],tier:localStorage.cartRaveQualityTier};
  }));
  for(const mode of [0,1]){
    const {images}=await page.evaluate(m=>testKo(m,1,30,true),mode);
    for(const [i,img] of images.entries()) await writeFile(out+"/"+mode+"-"+i+".jpg",Buffer.from(img,"base64"));
  }
  const rows=[];
  for(const count of [1,4]){
    for(const mode of [0,1,1,0,1,0,0,1]){
      const row=await page.evaluate(([m,c])=>testKo(m,c,90,false),[mode,count]);
      rows.push(row);
      console.log(count,mode,row.calls,row.times.reduce((a,b)=>a+b)/90);
      await writeFile(out+"/results.json",JSON.stringify(rows));
    }
  }
} finally { await browser.close(); }
