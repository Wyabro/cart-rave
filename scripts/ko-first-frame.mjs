// Run against Vite. Time a single KO at a fixed point in the Solo driving view.
// GPU synchronization is diagnostic only. Screenshot encoding is outside timings.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const [label="after",tier="high",runs="3",offset="0"]=process.argv.slice(2);
if(!["after","cold"].includes(label)||!["high","ultra"].includes(tier)) throw Error("Expected cold|after high|ultra [runs] [offset]");
const out=".diag-captures/ko12/"+label+"-"+tier;
await mkdir(out,{recursive:true});
const ultra=tier==="ultra";
const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-gpu","--ignore-gpu-blocklist","--enable-unsafe-webgpu"]});
try {
 for(let run=Number(offset);run<Number(offset)+Number(runs);run++){
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" || /validation error|invalid pipeline/i.test(m.text())) errors.push(m.text().slice(0,350))});
  await page.route("https://cloudflareinsights.com/**",r=>r.fulfill({status:204}));
  await page.addInitScript(t=>{
    Object.assign(localStorage,{cartRaveUsername:"KOperf",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:"classicRecord",cartRaveQualityTier:t,cartRaveTierMigration:"2",cartRaveMuted:"true"});
    window.tick=requestAnimationFrame.bind(window);
    window.requestAnimationFrame=cb=>tick(t=>{if(!window.hold)cb(t)});
  },tier);
  await page.route("**/src/effects/koHitmarkerFx.js*",async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+"\nwindow.koProbe={spawnKoWorldHitmarker,updateKoHitmarkers};"});
  });
  await page.goto("http://127.0.0.1:4000/?room=solo&level=classicRecord&diag=1&quarksKo=3&preset="+tier+"&renderer="+(ultra?"webgpu":"webgl")+(label==="cold"?"&koCold=1":""));
  await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running",null,{timeout:120000}).catch(e=>{console.log(errors.slice(0,4));throw e});
  const result=await page.evaluate(async ultra=>{
    const {scene,camera,renderer:r,composer}=window.__cartRavePerf;
    const device=r.backend?.device;
    if(!!device!==ultra) throw Error("Renderer mismatch");
    const fx=window.koProbe;
    window.hold=true;
    camera.position.set(28,5,0);
    camera.lookAt(17,1,-3);
    camera.updateMatrixWorld();
    const prepared=!!scene.getObjectByName("quarksKo");
    if(scene.getObjectByName("koPulse")?.visible || scene.getObjectByName("quarksKo")?.visible) throw Error("Warmup stayed visible");
    let seed=670;
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const gl=ultra?null:r.getContext(),pixel=new Uint8Array(4);
    const gpu=ultra?device.adapterInfo?.vendor:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    const operations={};
    for(const name of ultra?["createRenderPipeline","createRenderPipelineAsync","createShaderModule"]:["linkProgram","compileShader","texImage2D","bufferData"]){
      const api=device||gl, original=api[name].bind(api);
      api[name]=(...args)=>{operations[name]=(operations[name]||0)+1;return original(...args)};
    }
    const sync=()=>ultra?device.queue.onSubmittedWorkDone():gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    const rows=[];
    let image, visible;
    const contact={x:17,z:-5,vx:-24,vz:9,color:0x2bff7a};
    let epoch;
    for(let i=-6;i<70;i++){
      await new Promise(resolve=>tick(resolve));
      for(const key in operations)operations[key]=0;
      // Freezing the game also stops the WebGPU animation clock. PassNode
      // needs a new frame ID or it will reuse the previous scene texture.
      if(ultra){
        r.info.reset();
        r._nodes.nodeFrame.update();
        r.info.frame=r._nodes.nodeFrame.frameId;
      }
      const start=performance.now();
      if(i===0||i===35){
        epoch=start;
        fx.spawnKoWorldHitmarker(scene,17,-29,-5,0xff2bd6,1,contact);
      }
      if(i>=0)fx.updateKoHitmarkers(epoch+i%35*1000/30,1/30,scene,[]);
      const ready=performance.now();
      composer.render();
      const submitted=performance.now();
      const done=sync();
      if(i===5)visible=scene.children.filter(o=>o.name==="koPulse"||o.name==="quarksKo").map(o=>[o.name,o.visible,o.position.toArray(),o.children[0]?.geometry?.instanceCount]);
      if(i===5)image=r.domElement.toDataURL("image/jpeg",.92).split(",")[1];
      await done;
      rows.push({i,draws:r.info.render.drawCalls??r.info.render.calls,update:ready-start,render:submitted-ready,wait:performance.now()-submitted,ops:{...operations}});

    }
    return {visible,prepared,rows,image,gpu,tier:localStorage.cartRaveQualityTier,backend:ultra?"webgpu":"webgl",pulse:!!scene.getObjectByName("koPulse"),batch:!!scene.getObjectByName("quarksKo"),size:[r.domElement.width,r.domElement.height]};
  },ultra);
  const {image,rows,...meta}=result;
  console.log(run,meta,errors.slice(0,3),rows.filter(x=>[0,1,35].includes(x.i)));
  await writeFile(out+"/"+run+".json",JSON.stringify({...meta,rows,errors}));
  await writeFile(out+"/"+run+".jpg",Buffer.from(image,"base64"));
  if(errors.length || meta.prepared!==(label==="after") || !meta.visible.some(([name,on,,count])=>name==="quarksKo" && on && count===84)
      || !meta.visible.some(([name,on])=>name==="koPulse" && on)) throw Error("Invalid KO sample");
  await page.close();
 }
}finally{await browser.close()}
