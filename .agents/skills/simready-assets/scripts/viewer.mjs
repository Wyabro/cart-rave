import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { bay } from "./bay.mjs";

const data = document.querySelector("#data");
const bytes = Uint8Array.from(atob(data.textContent), c => c.charCodeAt(0));
data.remove();
const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, "");
const bounds = new T.Box3().setFromObject(scene, true);
const items = [], outlines = new T.Group();
scene.traverse(node => {
  if (node.isMesh) node.castShadow = node.receiveShadow = true;
  const { sizeYUp: size, collider } = node.userData;
  if (!size) return;
  const object = new T.Group();
  object.position.copy(node.position).y -= size[1] / 2;
  object.quaternion.copy(node.quaternion);
  // The assembled GLB uses center pivots. The bay uses floor pivots.
  node.position.set(0, size[1] / 2, 0);
  node.quaternion.identity();
  items.push({ object, size, node });
  if (collider === "box") {
    const edges = new T.EdgesGeometry(new T.BoxGeometry(...size));
    const lines = new T.LineSegments(edges, new T.LineBasicMaterial({
      color: 0x62ffdc, transparent: true, depthTest: false
    }));
    lines.position.copy(object.position).y += size[1] / 2;
    lines.quaternion.copy(object.quaternion);
    lines.renderOrder = 100;
    outlines.add(lines);
  }
});
for (const { object, node } of items) {
  object.add(node);
  scene.add(object);
}
const camera = bay(scene, items, bounds);
outlines.visible = false;
scene.add(outlines);
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.toneMapping = T.AgXToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(bounds.getCenter(new T.Vector3()));
controls.enablePan = false;
controls.minDistance = controls.getDistance() * .38;
controls.maxDistance = controls.getDistance() * 1.32;
controls.minAzimuthAngle = -1.15;
controls.maxAzimuthAngle = 1.15;
controls.maxPolarAngle = 1.53;
controls.minPolarAngle = .21;
controls.update();
controls.saveState();
const draw = () => renderer.render(scene, camera);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.zoom = Math.min(1, camera.aspect / 1.35);
  camera.updateProjectionMatrix();
  draw();
}
controls.addEventListener("change", draw);
addEventListener("resize", resize);
document.querySelector("#reset").onclick = () => { controls.reset(); resize(); };
document.querySelector("#boxes").onclick = e => {
  outlines.visible = !outlines.visible;
  e.currentTarget.setAttribute("aria-pressed", outlines.visible);
  draw();
};
document.querySelector("dialog p").textContent = scene.userData.attribution;
document.querySelector("#source").onclick = () => document.querySelector("dialog").showModal();
document.querySelector("#status").textContent = "Drag to orbit  ·  Scroll to zoom";
resize();
document.body.dataset.ready = outlines.children.length;
