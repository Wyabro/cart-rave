// node scripts/cine/pass-review.mjs [opening expression ...] [--width=1280] [--passes=1,2,3,4,5,6] [--no-scan]
import {createServer} from "vite";
import {chromium} from "playwright";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import sharp from "sharp";
const all="opening expression principle award road travel refreshments gary refrigeration loss victory late zeroTolerance enhance binder motionSensor stakeout lockdown arrest codeBrown earlLoss earlVictory paperTrail".split(" ");
const args=process.argv.slice(2), requested=args.filter(a=>!a.startsWith("--"));
const names=requested.length?requested:all;
const width=Number(args.find(a=>a.startsWith("--width="))?.slice(8)??1280);
const passes=(args.find(a=>a.startsWith("--passes="))?.slice(9)??"1,2,3,4,5,6").split(",").map(Number);
if(names.some(n=>!all.includes(n))||passes.some(p=>![1,2,3,4,5,6].includes(p))||!(width>=320&&width<=1920))throw Error("Invalid review arguments");

// The rooftop stage exposes only the final image. Isolate lighting and material
// layers on that exact cast and set. No code in the game bundle is changed.
const roofDraw=`
  const pass=window.reviewPass;
  if(window.inspectOnly){
    world.updateMatrixWorld(true);
    const bounds=new T.Box3();
    s.clearance=Infinity;
    world.traverseVisible(o=>{
      if(!o.isMesh||o.material.blending===T.AdditiveBlending)return;
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      const gap=bounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).distanceToPoint(camera.position);
      s.clearance=Math.min(s.clearance,gap<=.05||o.isInstancedMesh?surfaceGap(o,camera.position,bounds):gap);
    });
  }else if(pass<=4){
    const fog=world.fog;
    world.fog=null;
    if(pass<=3)world.overrideMaterial=clay;
    const lights=[];
    if(pass<3){
      world.traverse(o=>{if(o.isLight&&o.visible){lights.push(o);o.visible=false}});
      world.add(flat);
    }
    renderer.render(world,camera);
    world.remove(flat);
    lights.forEach(l=>l.visible=true);
    world.overrideMaterial=null;
    world.fog=fog;
  }else lens.draw(world,camera,s);`;
const plugin={name:"offline-pass-review",enforce:"pre",transform(src,file){
  if(file.endsWith("/src/levels/nightShift.js")){
    if(!src.includes("lens.draw(world, camera, s);"))throw Error("Update rooftop review hook");
    return 'import {surfaceGap} from "./principle.js";\n'+src.replace("const kit = {",`
    const flat=new T.HemisphereLight(0xffffff,0x454545,4);
    const clay=own(new T.MeshStandardMaterial({color:0x999999,wireframe:window.reviewPass===1}));
    const kit = {`).replace("lens.draw(world, camera, s);",roofDraw);
  }
  if(/\/src\/levels\/(principle|expression|late|zeroTolerance)\.js$/.test(file)){
    // Recompute transforms for the full frame sweep without rasterizing twice.
    return src.replace("function surfaceGap(","export function surfaceGap(")
      .replace(/if\s*\(lens\)\s*lens.draw\(/,"if(window.inspectOnly)world.updateMatrixWorld(true);else if(lens)lens.draw(");
  }
}};
const server=await createServer({cacheDir:".diag-captures/pass-review-cache",plugins:[plugin],logLevel:"error",server:{hmr:false,watch:null,host:"127.0.0.1",port:4486}});
await server.listen();
let browser;
const errors=[];
try{
  browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--use-angle=d3d11"]});
  const page=await browser.newPage();
  page.on("console",m=>{if(m.type()==="error")console.error(m.text().slice(0,200))});
  await page.route("**/blank.html",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><link rel="stylesheet" href="/fonts/fonts.css"><body></body>'}));
  await page.goto(server.resolvedUrls.local[0]+"blank.html");
  await page.evaluate(async()=>{window.review=await import("/scripts/cine/pass-review-browser.js")});
  for(const id of names)for(const pass of passes){
    const path=".diag-captures/cine-"+id+"/pass-0"+pass;
    await mkdir(path,{recursive:true});
    try{
      const data=await page.evaluate(opts=>window.review.capture(opts),{id,pass,width,scan:!args.includes("--no-scan")});
      if(pass===6){
        data.captions=[];
        for(const [width,height] of [[1280,720],[1024,768],[390,844]]){
          await page.setViewportSize({width,height});
          data.captions.push(...await page.evaluate(id=>window.review.captions(id),id));
        }
        await page.setViewportSize({width:1280,height:720});
      }
      const layers=[];
      for(const [i,f] of data.frames.entries()){
        const buf=Buffer.from(f.image,"base64");delete f.image;
        f.file="still-"+String(i).padStart(2,"0")+(id==="opening"?".png":".jpg");
        await writeFile(path+"/"+f.file,buf);
        const thumb=await sharp(buf).resize(320,180,{fit:"contain"}).toBuffer();
        layers.push({input:thumb,left:i%3*320,top:Math.floor(i/3)*180});
      }
      await sharp({create:{width:960,height:Math.ceil(layers.length/3)*180,channels:3,background:"#101318"}})
        .composite(layers).jpeg({quality:90}).toFile(path+"/sheet.jpg");
      await writeFile(path+"/review.json",JSON.stringify(data,null,2));
      console.log(id,pass,data.frames.length,"stills",data.reverse?"matched":"seek difference",data.count,"scanned",data.closest?.gap??"",data.captions?.filter(c=>!c.fits).length??0,"caption flags");
    }catch(e){errors.push([id,pass,e.message]);console.error(id,pass,e.message.slice(0,550))}
  }
}finally{await browser?.close();await server.close()}
const rows=[];
for(const id of all){
  const tiles=[];
  for(let pass=1;pass<=6;pass++){
    const path="cine-"+id+"/pass-0"+pass;
    try{
      const r=JSON.parse(await readFile(".diag-captures/"+path+"/review.json","utf8"));
      tiles.push('<a href="'+path+'/sheet.jpg">0'+pass+' · '+(r.reverse?"Matched":"Seek difference")+'<img loading="lazy" src="'+path+'/sheet.jpg"></a><a href="'+path+'/review.json">Measurements</a>');
    }catch{tiles.push("No capture")}
  }
  if(tiles.some(t=>t!=="No capture"))rows.push("<h2>"+id+"</h2><section>"+tiles.map(t=>"<div>"+t+"</div>").join("")+"</section>");
}
await writeFile(".diag-captures/pass-review.html",'<!doctype html><meta charset=utf-8><title>Campaign passes</title><style>body{background:#11151c;color:#fff;font:16px system-ui;margin:3%}section{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}img{width:100%;display:block}a{color:#ffd482}</style><h1>Campaign review · stages 01–06</h1><p>Shot midpoints and final frame. Matched compares one repeated reverse seek. Rooftop uses diagnostic overrides on production geometry.</p>'+rows.join(""));
if(errors.length){console.error(errors.length,"capture errors");process.exitCode=1}
