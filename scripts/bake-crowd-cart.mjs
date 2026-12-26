// Run node scripts/bake-crowd-cart.mjs from the repo root. Project the
// playable cart onto the low-poly crowd mesh once, offline. Keep the shell
// neutral so each seat still takes the player's palette and its own lighting.
import { chromium } from "playwright";
import { createServer } from "vite";
import { writeFileSync } from "node:fs";

const server = await createServer({
  configFile: false, server: { host: "127.0.0.1", port: 0, hmr: false },
  optimizeDeps: { entries:["src/ui/cartPreviewGltf.js"] },
  plugins: [{ name: "crowd-cart-bake", transformIndexHtml: { order: "pre", handler: () =>
    `<!doctype html><script type="module">import * as T from "three";import * as cart from "/src/ui/cartPreviewGltf.js";
      import {CART_COLORS} from "/shared/palette.js";
      window.preview={T,...cart,CART_COLORS}</script>` } }],
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({channel:"chrome"});
  const page = await browser.newPage();
  page.on("console", m => {if (["error","log"].includes(m.type())) console.log(m.text());});
  page.on("pageerror", e => console.log(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(()=>window.preview);
  const result = await page.evaluate(async () => {
    const {T,loadPreviewCartGltf,preparePreviewCartGltf,disposePreviewCartGltf}=window.preview;
    const cart = await loadPreviewCartGltf("rave", "obsidianMirror");
    preparePreviewCartGltf(cart, "rave", 0xeeeeee, "classic");
    const scene = new T.Scene();
    const renderer = new T.WebGLRenderer({alpha:true,antialias:true});
    renderer.setSize(512,512);
    const key = new T.DirectionalLight(0xffffff, 1.9);
    key.position.set(2,4,-2);
    scene.add(cart, key, new T.HemisphereLight(0xffffff,0x8280af,2.1));
    const rect = new T.Box3().setFromObject(cart);
    const center = rect.getCenter(new T.Vector3());
    const size = rect.getSize(new T.Vector3());
    const canvas = document.createElement("canvas");
    canvas.width=canvas.height=512;
    const g = canvas.getContext("2d");
    const camera = new T.OrthographicCamera(-1,1,1,-1,.01,20);
    for (const [i,xyz] of [[0,[0,0,-1]],[1,[1,0,0]],[2,[0,0,1]],[3,[0,1,0]]]) {
      const halfWidth=(i===1 ? size.z : size.x)*.5;
      const halfHeight=(i===3 ? size.z : size.y)*.5;
      camera.left=-halfWidth;camera.right=halfWidth;
      camera.top=halfHeight;camera.bottom=-halfHeight;
      camera.position.copy(center).addScaledVector(new T.Vector3(...xyz),5);
      camera.up.set(0,i===3?0:1,i===3?-1:0);
      camera.lookAt(center);
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
      g.drawImage(renderer.domElement,i%2*256+4,Math.floor(i/2)*256+4,248,248);
    }
    const shell = canvas.toDataURL("image/webp",.94);
    cart.removeFromParent();
    disposePreviewCartGltf(cart);

    // One row of poses preserves the card shader's full 0..1 UV height.
    // Leave room for the glowsticks so the silhouettes still read at 10px.
    const palette = Object.values(window.preview.CART_COLORS);
    canvas.width = palette.length * 3 * 96;
    canvas.height = 128;
    const hues = ["blueMirror","obsidianMirror","purpleMirror"];
    camera.left=-1.77; camera.right=1.77;
    camera.bottom=-2.36; camera.top=2.36;
    camera.up.set(0,1,0);
    camera.position.set(0,1.32,-6);
    camera.lookAt(0,.67,0);
    camera.updateProjectionMatrix();
    for (const [i,{hex}] of palette.entries()) {
      for (let pose=0;pose<3;pose++) {
        const fan = await loadPreviewCartGltf("rave",hues[pose]);
        preparePreviewCartGltf(fan, "rave", hex, "classic");
        fan.rotation.y = (pose-1)*.48;
        scene.add(fan);
        renderer.render(scene,camera);
        const x = (i*3 + pose)*96;
        for (const s of [-1,1]) {
          if (pose!==1 && pose-1!==s) continue;
          g.lineCap="round";
          g.beginPath();
          g.moveTo(x+48+s*16,69);
          g.lineTo(x+48+s*36,16+pose*3);
          g.strokeStyle = "#" + hex.toString(16).padStart(6,"0");
          g.lineWidth=9;
          g.stroke();
          g.strokeStyle = "white";
          g.lineWidth=4;
          g.stroke();
        }
        g.drawImage(renderer.domElement,x,0,96,128);
        fan.removeFromParent();
        disposePreviewCartGltf(fan);
      }
    }
    renderer.dispose();
    return {cart:shell, fans:canvas.toDataURL("image/webp",.93)};
  });
  for (const [name, data] of Object.entries(result)) {
    if (!data.startsWith("data:image/webp;")) throw new Error("WebP encoder unavailable");
    writeFileSync("public/models/crowd-"+name+".webp", Buffer.from(data.split(",")[1],"base64"));
  }
} finally {
  await browser?.close();
  await server.close();
}
