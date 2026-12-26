/**
 * Bakes the Customize pictures for every basket from the shipped toys, all under one light.
 * Run after build:baskets: node scripts/bake-basket-icons.mjs [basket id ...]
 * Each icon lists its toys as [name, across, up, toward the camera, turn, scale].
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";
import { createServer } from "vite";

const ICONS = {
  groceries: { toys: [["cereal", -.09, 0, -.06, .3], ["milk", .08, 0, 0, -.25], ["orange", -.05, 0, .13, 0]] },
  "breakfast-of-champions": { t: .3, toys: [["Toast", -.06, .01, -.03, .2, 1.15], ["Bacon", .1, .06, -.05, -.1, 1.1], ["Egg", .04, 0, .1, -.15, .95]] },
  "night-shift": { t: .3, toys: [["Raccoon", 0, 0, 0, -.2]] },
  "clean-up": { t: .3, toys: [["Duck", 0, 0, 0, .1], ["BubbleMid", .12, .24, 0, 0], ["Soap", .1, .02, .14, -.2]] },
  "desert-loot": { t: 0, toys: [["Spike", 0, 0, 0, .1, 1.2], ["Crystals", .09, 0, .12, 0, .9]] },
  "sweet-tooth": { t: 0, toys: [["Dolly", 0, 0, 0, .1]] },
  "splash-pack": { t: 0, toys: [["WholeMilk", .15, 0, -.13, -.1], ["Moo", -.03, 0, .04, .12]] },
  "rocket-fuel": { t: 3.6, toys: [["Rocket", 0, 0, 0, .1]], roll: -.4 },
  "rave-crew": { t: .45, toys: [["Raver3", -.15, 0, 0, .1], ["Raver7", .15, 0, 0, -.1], ["Raver2", 0, 0, .1, 0]] },
  "triple-scoop": { t: 3.6, toys: [["Saucer", 0, .33, 0, .1, .95], ["Daisy", 0, -.02, .02, -.5, 1.35]] },
  "claw-machine": { t: 3.6, toys: [["Crane", 0, 0, 0, Math.PI / 2], ["Bunny", -.1, 0, .14, .2, 1.35], ["Frog", .1, 0, .14, -.2, 1.35]] },
  jackpot: { t: 3.75, toys: [["Slots", 0, 0, 0, 0], ["LuckyCat", -.16, -.02, .16, .1, 1.1]] },
};

const outDir = new URL("../public/brand/baskets/", import.meta.url);
mkdirSync(outDir, { recursive: true });
const wanted = process.argv.slice(2);
const server = await createServer({ server: { host: "127.0.0.1", port: 5198, hmr: false }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

try {
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error.message));
  await page.route("**/__icons", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("http://127.0.0.1:5198/__icons");
  await page.addScriptTag({ type: "module", content: `
    import * as THREE from "/node_modules/three/build/three.module.js";
    import { GLTFLoader } from "/node_modules/three/examples/jsm/loaders/GLTFLoader.js";
    import { MeshoptDecoder } from "/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js";
    import { RoomEnvironment } from "/node_modules/three/examples/jsm/environments/RoomEnvironment.js";
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(768, 768);
    renderer.toneMapping = THREE.NeutralToneMapping;
    const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
    window.bake = async (id, { t = 0, toys, roll = 0 }) => {
      const scene = new THREE.Scene();
      scene.environment = env; scene.environmentIntensity = .55;
      const key = new THREE.DirectionalLight(0xfff1dd, 2.6); key.position.set(-2, 4, 4);
      const rim = new THREE.DirectionalLight(0xb48cff, 1.6); rim.position.set(3, 2, -3);
      scene.add(key, rim);
      const group = new THREE.Group(); group.rotation.z = roll; scene.add(group);
      const place = (o, x = 0, y = 0, z = 0, turn = 0, scale) => {
        o.position.set(x, y, z); o.quaternion.setFromEuler(new THREE.Euler(0, turn, 0));
        o.scale.setScalar(scale ?? 1); group.add(o);
      };
      if (id === "groceries") {
        for (const [name, ...at] of toys) {
          const { scene: toy } = await loader.loadAsync("/models/baskets/groceries/" + name + ".glb");
          const box = new THREE.Box3().setFromObject(toy);
          const size = name === "orange" ? .17 : .36;
          toy.scale.setScalar(size / (box.max.y - box.min.y));
          toy.position.y = -box.min.y * toy.scale.x;
          const holder = new THREE.Group(); holder.add(toy); place(holder, ...at);
        }
      } else {
        const { scene: root, animations } = await loader.loadAsync("/models/baskets/" + id + ".glb");
        const mixer = new THREE.AnimationMixer(root);
        mixer.clipAction(animations[0]).play(); mixer.setTime(t);
        for (const [name, ...at] of toys) {
          const mesh = root.getObjectByName(name);
          if (!mesh) throw new Error(id + " has no toy called " + name);
          place(mesh, ...at);
        }
      }
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3();
      group.traverseVisible((o) => { if (o.isMesh && o.getWorldScale(new THREE.Vector3()).x > .01) box.expandByObject(o, true); });
      const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const camera = new THREE.PerspectiveCamera(20, 1, .1, 20);
      const reach = Math.max(size.x, size.y) * .56 / Math.tan(THREE.MathUtils.degToRad(10)) + size.z / 2;
      camera.position.copy(center).add(new THREE.Vector3(-.2, .24, 1).normalize().multiplyScalar(reach));
      camera.lookAt(center);
      renderer.setClearColor(0, 0);
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL("image/png");
    };` });
  await page.waitForFunction("window.bake");
  for (const [id, icon] of Object.entries(ICONS)) {
    if (wanted.length && !wanted.includes(id)) continue;
    const png = Buffer.from((await page.evaluate(([i, o]) => window.bake(i, o), [id, icon])).split(",")[1], "base64");
    const cut = await sharp(png).trim().toBuffer();
    const art = await sharp(cut).resize(180, 180, { fit: "contain", background: "#0000" }).extend({ top: 6, bottom: 6, left: 6, right: 6, background: "#0000" }).webp({ quality: 90 }).toFile(new URL(`${id}.webp`, outDir).pathname);
    console.log(id, art.size);
  }
} finally {
  await browser.close();
  await server.close();
}
