// node scripts/bake-security-carts.mjs
// Freeze the actual cast in one tiny atlas. Every CCTV clock and zoom can then
// reuse the same evidence without a second scene, GPU pass or extra GLB load.
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({
  configFile: false,
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0, hmr: false },
  optimizeDeps: { entries: ["src/levels/expressionCast.js", "src/ui/cupLooks.js", "src/ui/cupActing.js"] },
  plugins: [{
    name: "cart-portraits",
    transformIndexHtml: { order: "pre", handler: () => `<!doctype html><script type="module">
      import * as T from 'three';
      import {dress} from '/src/levels/expressionCast.js';
      import {looks} from '/src/ui/cupLooks.js';
      import {faceAt} from '/src/ui/cupActing.js';
      import {prefetchPreviewCartGltf} from '/src/ui/cartPreviewGltf.js';
      window.cast = {T,dress,looks,faceAt,prefetchPreviewCartGltf};
    </script>` },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.on("pageerror", error => console.error(error));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.cast);
  const url = await page.evaluate(async () => {
    const { T, dress, looks, faceAt, prefetchPreviewCartGltf } = window.cast;
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(1024, 1024);
    const scene = new T.Scene();
    scene.add(new T.HemisphereLight(0xffffff, 0x95b6cd, 1.4));
    for (const [x,y,z,intensity] of [[3,5,-3,2.4],[-3,2,4,3.8]]) {
      const light = new T.DirectionalLight(0xffffff, intensity);
      light.position.set(x,y,z);
      scene.add(light);
    }
    const atlas = document.createElement("canvas");
    atlas.width = 768;
    atlas.height = 512;
    const g = atlas.getContext("2d");
    const camera = new T.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, .1, 30);
    function snap(x, y, size, dx, dy, dz) {
      camera.position.set(dx, dy+1, dz);
      camera.lookAt(0,1,0);
      renderer.render(scene, camera);
      const frame = document.createElement("canvas");
      frame.width = frame.height = 1024;
      const ctx = frame.getContext("2d");
      ctx.drawImage(renderer.domElement, 0, 0);
      const pixels = ctx.getImageData(0, 0, 1024, 1024);
      const a = pixels.data;
      let x0=1024, y0=1024, x1=0, y1=0;
      for (let i=0; i<a.length; i+=4) {
        if (!a[i+3]) continue;
        const u=(i/4)%1024, v=Math.floor(i/4096);
        x0=Math.min(x0,u); y0=Math.min(y0,v);
        x1=Math.max(x1,u); y1=Math.max(y1,v);
        const value = Math.max(0, Math.min(1, (.35*a[i]+.35*a[i+1]+.3*a[i+2]-25)/201));
        a[i]=5+170*value**1.7; a[i+1]=24+231*value; a[i+2]=18+191*value**1.25;
      }
      if (!x0 || !y0 || x1 >= 1023 || y1 >= 1023) throw new Error("Clipped cart");
      ctx.putImageData(pixels, 0, 0);
      const span = Math.max(x1-x0, y1-y0) + 10;
      g.drawImage(frame, (x0+x1-span)/2, (y0+y1-span)/2, span, span, x, y, size, size);
    }

    const actor = { base: new T.Group(), body: new T.Group() };
    actor.base.add(actor.body);
    actor.body.position.y = 1;
    scene.add(actor.base);
    await dress("kevin", actor, looks(0).kevin, { imitation: 0 }, new AbortController().signal);
    actor.apply({ travel: 0, glance: 0 }, faceAt("late", "kevin", 6));
    snap(0, 0, 512, -2.4, 2.1, -6);
    actor.dispose();
    actor.base.removeFromParent();

    // The same empty basket used behind Derg. No face or sunglasses.
    const cart = (await prefetchPreviewCartGltf("rave")).clone();
    for (const name of ["tripo_part_7","SunglassesVisor"]) cart.getObjectByName(name).visible = false;
    scene.add(cart);
    cart.position.y = 1;
    snap(512, 0, 256, -4, 2.5, 4);
    snap(512, 256, 256, -5, 2.4, -2.2);
    renderer.dispose();
    return atlas.toDataURL("image/webp", .93);
  });
  if (!url.startsWith("data:image/webp;")) throw new Error("WebP unavailable");
  await writeFile("public/cinematics/security-carts.webp", Buffer.from(url.split(",")[1], "base64"));
} finally {
  await browser?.close();
  await server.close();
}
