// Run with node scripts/gfx16-preview.mjs. Isolated Solo session, no gameplay changes.
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdir, writeFile, copyFile } from "node:fs/promises";
import sharp from "sharp";

const out = ".diag-captures/gfx16";
await mkdir(out,{recursive:true});
await copyFile(new URL("./gfx16-compare.html",import.meta.url),out+"/index.html");
const server = await createServer({server:{host:"127.0.0.1",port:5316,strictPort:true,open:false,hmr:false}});
await server.listen();
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage({viewport:{width:1600,height:900}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error") errors.push(m.text().slice(0,600));});
  await page.addInitScript(()=>{
    Object.assign(localStorage,{cartRaveUsername:"Preview",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:"backrooms",cartRaveDevUnlocks:"all",cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"true"});
    const tick = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => tick(t=>{if(!window.freezeArena) cb(t);});
  });
  await page.route("https://cloudflareinsights.com/**",r=>r.fulfill({status:204}));
  await page.route("**/src/frameVisuals.js*",async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace("updateKoHitmarkers(now, dt, deps.scene, allCarts);",
      "window.carts=allCarts;window.driver=allCarts?.[localSlotIndexThisFrame];$&");
    await route.fulfill({response,body});
  });
  // Expose the real material buckets and grid in this page only.
  await page.route("**/src/levels/backroomsSupermarket.js*",async route=>{
    const response=await route.fetch();
    const body=(await response.text())
      .replace("mergeAdd(shelfBoxRedParts, shelfRedMat);",
        "window.cartons=[shelfRedMat,shelfBlueMat,shelfBeigeMat];window.oldCarton=cartonTex;$&")
      .replace("scene.add(floorMesh);",
        "$&window.storeFloor=floorMesh;window.storeThree=THREE;window.oldFloor={buildCarpetTexture,buildCarpetNormalTexture};");
    await route.fulfill({response,body});
  });
  await page.goto("http://127.0.0.1:5316/?room=solo&level=backrooms&preset=high&diag=1&renderer=webgl");
  await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running" && window.driver?.body,null,{timeout:60000});
  const routes=[["center",6,19,.18],["returns",-10,5,.83+Math.PI],["aisle",12,22,.04],["shelf",9,-22,2.65],["pit",-9,-6,.68],["lamps",5,26,.12]];
  for(const [route,x,z,yaw] of routes){
    const result=await page.evaluate(async ([route,x,z,yaw])=>{
      const {camera,scene,composer,renderer}=window.__cartRavePerf;
      if(!window.storeFloor || !window.cartons) throw Error("Missing Storerooms materials");
      if(!window.select16){
        const tile=window.storeFloor.material;
        const carpet=tile.clone();
        carpet.map=window.oldFloor.buildCarpetTexture();
        carpet.normalMap=window.oldFloor.buildCarpetNormalTexture();
        carpet.normalScale.setScalar(.7);
        carpet.roughness=.98;
        carpet.sheen=.3;
        carpet.sheenColor.setHex(0xb6b092);
        carpet.sheenRoughness=.9;
        const maps=window.cartons.map(m=>m.map);
        const parts=["lighting","reflection","air","paper"].map(n=>scene.getObjectByName("store-"+n));
        if(parts.some(part=>!part?.visible))throw Error("Missing integrated effect");
        // Check the center, lips and flat approach on each of the four drop openings.
        const T=window.storeThree;
        const ray=new T.Raycaster();
        const pools=parts[0].children.at(-1);
        for(const sx of [-1,1])for(const sz of [-1,1]){
          for(const dx of [-6,-4,0,4,6])for(const dz of [-6,-4,0,4,6]){
            ray.set(new T.Vector3(20*sx+dx,8,20*sz+dz),new T.Vector3(0,-1,0));
            // The visual grid drops entire quads near the lip. Both overlays must match that grid.
            const distance=Math.max(Math.abs(dx),Math.abs(dz));
            const solid=ray.intersectObject(window.storeFloor,false).length>0;
            if(distance!==4 && solid!==(distance>4.25))throw Error("Floor opening at "+[sx,sz,dx,dz]);
            for(const surface of [parts[1],pools]){
              if(!!ray.intersectObject(surface,false).length!==solid)throw Error("Drop mask: "+surface.name+[sx,sz,dx,dz]);
            }
          }
        }
        window.select16=mode=>{
          parts.forEach((part,i)=>{part.visible=mode.includes("ABCD"[i]);});
          window.storeFloor.material=parts[1].visible?tile:carpet;
          window.cartons.forEach((m,i)=>{m.map=parts[3].visible?maps[i]:window.oldCarton;});
        };
        window.select16("");
      }
      const place=(cart,x,z,angle)=>{
        if(!cart?.body)return;
        const p={x,y:.58,z}, q={x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)};
        cart.body.setTranslation(p,true);
        cart.body.setRotation(q,true);
        cart.body.setLinvel({x:0,y:0,z:0},true);
        cart.body.setAngvel({x:0,y:0,z:0},true);
        cart.prevPosition=p;
        cart.prevRotation=q;
      };
      const timer=setInterval(()=>{
        let npc=0;
        for(const other of window.carts)if(other!==window.driver)place(other,-7+6*npc++,31,0);
        place(window.driver,x,z,yaw);
      },10);
      await new Promise(r=>setTimeout(r,1700));
      clearInterval(timer);
      const original=camera.quaternion.clone();
      if(route==="lamps") camera.rotateX(.43);
      const images={};
      function snap(name){
        composer.render();
        images[name]=renderer.domElement.toDataURL("image/png").split(",")[1];
      }
      window.select16("");
      snap("before");
      for(const mode of ["A","B","C","D","ABCD"]){
        window.select16(mode);
        snap(mode);
      }
      window.select16("ABCD");
      camera.quaternion.copy(original);
      return {images,position:camera.position.toArray()};
    },[route,x,z,yaw]);
    console.log(route,result.position,errors.slice(0,2));
    if(errors.length)throw Error(errors[0]);
    const thumbs={};
    for(const [name,png] of Object.entries(result.images)){
      const data=Buffer.from(png,"base64");
      await writeFile(out+"/"+route+"-"+name+".png",data);
      thumbs[name]=await sharp(data).resize(800).png().toBuffer();
      if(name==="before") continue;
      if(png===result.images.before)throw Error("Unchanged "+route+" "+name);
      await sharp({create:{width:1608,height:450,channels:3,background:"#29291f"}})
        .composite([{input:thumbs.before,left:0,top:0},{input:thumbs[name],left:808,top:0}])
        .jpeg({quality:96}).toFile(out+"/"+route+"-"+name+"-pair.jpg");
    }
  }
} finally {await browser.close(); await server.close();}
