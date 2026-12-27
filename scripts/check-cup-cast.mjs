// Compare the actual cart GLB and merged Cup props at matched focal lengths.
// node scripts/check-cup-cast.mjs [label]
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

const out = ".diag-captures/pt2-cast";
const label = process.argv[2] ?? "current";
await mkdir(out, {recursive:true});
const server = await createServer({
  configFile:false, logLevel:"error", cacheDir:out+"/vite",
  server:{host:"127.0.0.1",port:0,hmr:false},
  optimizeDeps:{entries:["src/ui/cartPreviewGltf.js","src/carts/cupCast.js","src/scene.js"]},
  plugins:[{ name:"cast-sheet", transformIndexHtml:{order:"pre",handler:()=>`<!doctype html><script type="module">
    import * as T from 'three';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from '/src/ui/cartPreviewGltf.js';
    import { createCupActor } from '/src/carts/cupCast.js';
    import { applyRendererColorGrading } from '/src/scene.js';
    import { CART_COLORS } from '/shared/palette.js';
    window.sheet={T,RoomEnvironment,loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf,createCupActor,applyRendererColorGrading,CART_COLORS};
  </script>`}}],
});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage();
  page.on("pageerror",e=>console.error(e.message));
  page.on("console",e=>{if(e.type()==="error") console.error(e.text());});
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(()=>window.sheet,undefined,{timeout:18000});
  const url=await page.evaluate(async()=>{
    const {T,RoomEnvironment,loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf,createCupActor,applyRendererColorGrading,CART_COLORS}=window.sheet;
    const renderer=new T.WebGLRenderer({antialias:true});
    renderer.setSize(900,900);
    applyRendererColorGrading(renderer,"rooftop");
    const scene=new T.Scene();
    scene.background=new T.Color(0x263347);
    scene.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.04).texture;
    scene.environmentIntensity=.56;
    scene.add(new T.HemisphereLight(0xfff9e1,0x9b9bce,1.3));
    for(const [x,y,z,hue,power] of [[4,5,-4,0xfff2d9,3.1],[-3,3,4,0x8dc9ff,3.8]]){
      const sun=new T.DirectionalLight(hue,power);
      sun.position.set(x,y,z);
      scene.add(sun);
    }
    const canvas=document.createElement("canvas");
    const side=530;
    canvas.width=side*3;
    canvas.height=side*3;
    const ctx=canvas.getContext("2d");
    const camera=new T.PerspectiveCamera(37,1,.1,60);
    const rows=[["player",CART_COLORS.green.hex,"classic","silverMirror"],["greg",0x2c3340,"classic","goldMirror"],["earl",0x1d3a78,"stripes","silverMirror"]];
    for(const [r,[id,hex,pattern,style]] of rows.entries()){
      const cart=await loadPreviewCartGltf("rave",style);
      preparePreviewCartGltf(cart,"rave",hex,pattern);
      const actor=createCupActor(id,{isRave:true,liveCargo:id!=="player"});
      cart.add(actor.group);
      scene.add(cart);
      // Close three-quarter, centered podium and high trailing views.
      for(const [c,[x,y,z]] of [[-3.9,2.5,-5.2],[0,1.12,-7],[4.7,4.5,5.5]].entries()){
        camera.position.set(x,y,z);
        camera.lookAt(0,.41,0);
        actor.update(.5,.4,c===1?"win":"idle");
        renderer.render(scene,camera);
        ctx.drawImage(renderer.domElement,side*c,side*r,side,side);
      }
      actor.dispose();
      scene.remove(cart);
      disposePreviewCartGltf(cart);
    }
    renderer.dispose();
    return canvas.toDataURL();
  });
  await writeFile(out+"/"+label+".png",Buffer.from(url.split(",")[1],"base64"));
} finally {
  await browser?.close();
  await server.close();
}
