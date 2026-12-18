// Run with node scripts/gfx15-preview.mjs. Isolated Solo session, no gameplay changes.
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const out = ".diag-captures/gfx15";
await mkdir(out,{recursive:true});
const server = await createServer({server:{host:"127.0.0.1",port:5315,strictPort:true,open:false,hmr:false}});
await server.listen();
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage({viewport:{width:1600,height:900}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error") errors.push(m.text().slice(0,600));});
  await page.addInitScript(()=>{
    Object.assign(localStorage,{cartRaveUsername:"Preview",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:"rooftop",cartRaveDevUnlocks:"all",cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"true"});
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
  await page.goto("http://127.0.0.1:5315/?room=solo&level=rooftop&preset=high&diag=1&renderer=webgl");
  await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running" && window.driver?.body,null,{timeout:60000});
  for(const [route,x,z,yaw] of [["east",21,-27,Math.PI],["sign",10,12,Math.PI+.14],["west",-21,27,0],["vent",6,8,.25],["stage",7,-6,-1.35],["city",-4,-17,-.34]]){
    const result=await page.evaluate(async ([x,z,yaw,compareSign])=>{
      const {camera,scene,composer,renderer}=window.__cartRavePerf;
      const effects=["rooms","reflection","air","marquee"].map(key=>scene.getObjectByName("night-shift-"+key));
      if(effects.some(effect=>!effect?.visible)) throw Error("Missing Night Shift effect");
      const signScale=effects[3].scale.x;
      function select(mode,scale=signScale){
        effects.forEach((effect,i)=>{effect.visible=mode.includes("ABCD"[i]);});
        effects[3].scale.setScalar(scale);
      }
      const cart=window.driver;
      const park=()=>{
        let npc=0;
        for(const other of window.carts){
          if(!other?.body||other===cart)continue;
          other.body.setTranslation({x:17+npc++*5,y:.58,z:16},true);
          other.body.setLinvel({x:0,y:0,z:0},true);
          other.body.setAngvel({x:0,y:0,z:0},true);
        }
        const p={x,y:.58,z}, q={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
        cart.body.setTranslation(p,true);
        cart.body.setRotation(q,true);
        cart.body.setLinvel({x:0,y:0,z:0},true);
        cart.body.setAngvel({x:0,y:0,z:0},true);
        cart.prevPosition=p;
        cart.prevRotation=q;
      };
      const timer=setInterval(park,10);
      await new Promise(r=>setTimeout(r,1800));
      clearInterval(timer);
      if(!scene.getObjectByName("night-shift-blockout")) throw Error("Wrong arena");
      const images={};
      function snap(name){
        composer.render();
        images[name]=renderer.domElement.toDataURL("image/png").split(",")[1];
      }
      select("");
      snap("before");
      for(const mode of ["A","B","C","D","ABCD"]){
        select(mode);
        snap(mode);
      }
      if(compareSign){
        select("ABCD",1);
        snap("original");
        select("ABCD");
        snap("smaller");
      }
      select("ABCD");
      return {images,position:camera.position.toArray()};
    },[x,z,yaw,route==="east" || route==="sign"]);
    console.log(route,result.position,errors.slice(0,2));
    const thumbs={};
    for(const [name,png] of Object.entries(result.images)){
      const data=Buffer.from(png,"base64");
      await writeFile(out+"/"+route+"-"+name+".png",data);
      thumbs[name]=await sharp(data).resize(800).png().toBuffer();
      if(name==="before" || name==="original") continue;
      const reference=name==="smaller"?"original":"before";
      if(name==="smaller" && png===result.images.original) throw Error("Sign size did not change");
      if(png===result.images.before && (name!=="D" || route==="east")) throw Error("No effect: "+name);
      await sharp({create:{width:1608,height:450,channels:3,background:"#222534"}})
        .composite([{input:thumbs[reference],left:0,top:0},{input:thumbs[name],left:808,top:0}])
        .jpeg({quality:96}).toFile(out+"/"+route+"-"+name+"-pair.jpg");
    }
  }
  // Test the real driving controls from each ramp approach after the fixed views.
  for (const side of [-1, 1]) {
    await page.evaluate(side=>{
      const cart=window.driver;
      const position={x:side*23,y:.58,z:-side*30};
      const rotation={x:0,y:side>0?1:0,z:0,w:side>0?0:1};
      cart.body.setTranslation(position,true);
      cart.body.setRotation(rotation,true);
      cart.body.setLinvel({x:0,y:0,z:0},true);
      cart.body.setAngvel({x:0,y:0,z:0},true);
      cart.prevPosition=position;
      cart.prevRotation=rotation;
    },side);
    await page.keyboard.down("KeyW");
    try {
      await page.waitForFunction(side=>{
        const p=window.driver?.body?.translation();
        return p && Math.abs(p.x-side*23)<6 && side*p.z>=-6 && p.y>3.4;
      },side,{timeout:3500});
      console.log("Reached ramp crest",side,await page.evaluate(()=>window.driver.body.translation()));
    } finally {
      await page.keyboard.up("KeyW");
    }
  }
  if(errors.length)throw Error(errors[0]);
} finally {await browser.close(); await server.close();}
