import * as T from 'three';

// A self-contained receiving bay. No changes to the host game's renderer or world.
export function bay(scene, items, bounds) {
  const center = bounds.getCenter(new T.Vector3()), size = bounds.getSize(new T.Vector3());
  const span = Math.max(size.x, size.y, size.z);
  const room = new T.Group();
  room.position.set(center.x, 0, center.z);
  room.scale.setScalar(span);
  scene.add(room);
  let seed = 53;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function surface(w, h, draw, grain = true) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d");
    draw(c);
    for (let i = 0; grain && i < w * h / 8; i++) {
      c.fillStyle = i % 2 ? "#ffffff12" : "#15151019";
      c.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1);
    }
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  const floor = surface(2048, 2048, c => {
    c.fillStyle = "#534e43";
    c.fillRect(0, 0, 2048, 2048);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      c.fillStyle = "hsl(43 11% " + (49 + rand() * 9) + "%)";
      c.fillRect(i * 128 + 1, j * 128 + 1, 126, 126);
    }
    c.fillStyle = "#deb042";
    for (const x of [732, 1300]) c.fillRect(x, 0, 16, 2048);
    for (let i = 0; i < 3500; i++) {
      c.fillStyle = "#312e2314";
      c.fillRect(2048 * rand(), 2048 * rand(), 1 + rand() * 22, 1 + rand() * 3);
    }
  });
  const wall = surface(2048, 512, c => {
    c.fillStyle = "#a8ac96";
    c.fillRect(0, 0, 2048, 512);
    c.fillStyle = "#365957";
    c.fillRect(0, 392, 2048, 120);
    c.fillStyle = "#d2983c";
    c.fillRect(0, 393, 2048, 12);
    c.fillStyle = "#172728";
    c.fillRect(0, 490, 2048, 22);
    for (let i = 0; i < 16; i++) c.fillRect(i * 128, 0, 1, 512);
    const g = c.createLinearGradient(0, 365, 0, 512);
    g.addColorStop(0, "#15180e00");
    g.addColorStop(1, "#15180e77");
    c.fillStyle = g;
    c.fillRect(0, 365, 2048, 147);
  });
  const sign = surface(700, 200, c => {
    c.fillStyle = "#143936";
    c.fillRect(0, 0, 700, 200);
    c.fillStyle = "#efb440";
    c.fillRect(8, 8, 184, 184);
    c.fillStyle = "#223331";
    c.font = "bold 127px Arial";
    c.fillText("04", 29, 145);
    c.fillStyle = "#fff6d4";
    c.font = "bold 70px Arial";
    c.fillText("RECEIVING", 242, 125);
  });
  const metal = surface(512, 512, c => {
    for (let i = 0; i < 512; i += 16) {
      const g = c.createLinearGradient(0, i, 0, i + 16);
      g.addColorStop(0, "#202d2e");
      g.addColorStop(.3, "#596662");
      g.addColorStop(1, "#3f504f");
      c.fillStyle = g;
      c.fillRect(0, i, 512, 16);
    }
    const shade = c.createLinearGradient(0, 368, 0, 512);
    shade.addColorStop(0, "#08181800");
    shade.addColorStop(1, "#08181888");
    c.fillStyle = shade;
    c.fillRect(0, 368, 512, 144);
  });
  function block(x, y, z, w, h, d, map, tint = 0xffffff) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ map, color: tint, roughness: y < 0 ? .49 : .8 }));
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    room.add(mesh);
    return mesh;
  }
  floor.wrapS = T.RepeatWrapping;
  floor.repeat.x = 2;
  floor.offset.x = -.5;
  block(0, -.01, 0, 9.6, .02, 4.8, floor);
  block(0, .75, -.95, 6, 1.5, .04, wall);
  block(-1.35, .27 + .25 * size.y / span, -.925, .62, .176, .016, sign);
  block(.25, .6, -.91, 1.9, 1.2, .04, metal);
  block(.25, .028, -.876, 1.9, .056, .03, metal, 0x424043);
  for (const x of [-.74, 1.24]) {
    block(x, .6, -.89, .08, 1.2, .12, metal, 0x515952);
  }
  const shadow = surface(128, 128, c => {
    const gradient = c.createRadialGradient(64, 64, 16, 64, 64, 64);
    gradient.addColorStop(0, "#17120cbb");
    gradient.addColorStop(1, "#17120c00");
    c.fillStyle = gradient;
    c.fillRect(0, 0, 128, 128);
  }, false);
  for (const { object, size: [w,,d] } of items) {
    if (object.position.y > 0.001) continue;
    const contact = new T.Mesh(new T.PlaneGeometry(w * 1.8, d * 1.8),
      new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }));
    contact.position.copy(object.position).y = .0005;
    contact.rotation.set(-Math.PI / 2, object.rotation.y, 0, "YXZ");
    scene.add(contact);
  }
  const key = new T.DirectionalLight(0xffedcf, 2.6);
  key.position.copy(center).addScaledVector(new T.Vector3(-.65, 1.4, .55), span);
  key.target.position.copy(center);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: span * 5 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = span * .0015;
  key.shadow.radius = 4;
  const edge = new T.DirectionalLight(0xc5f6ff, 1.6);
  edge.position.set(1, 1, -1);
  const fill = new T.PointLight(0xfff3d9, 1.4 * span ** 2, span * 2);
  fill.position.copy(center).addScaledVector(new T.Vector3(.1, .97, .5), span);
  scene.add(key, key.target, edge, fill, new T.HemisphereLight(0xf4fff2, 0xe5b688, 1.05));

  const camera = new T.PerspectiveCamera(33, 1.6, span * .01, span * 20);
  const direction = new T.Vector3(.47, .47, 1).normalize();
  camera.position.copy(center).add(direction);
  camera.lookAt(center);
  const inv = camera.quaternion.clone().invert(), slope = Math.tan(camera.fov * Math.PI / 360);
  let distance = 0;
  for (const { object } of items) {
    const b = new T.Box3().setFromObject(object, true);
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const p = new T.Vector3(x, y, z).sub(center).applyQuaternion(inv);
      distance = Math.max(distance, p.z + Math.max(Math.abs(p.x) / camera.aspect, Math.abs(p.y)) / (slope * .8));
    }
  }
  camera.position.copy(center).addScaledVector(direction, distance);
  return camera;
}
