import * as T from "three";
import { getWebGpuTsl } from "../scene.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const CREAM = 0xffe6af;
const INK = 0x244751;
const RED = 0xb92542;
const TEAL = 0x3d9c91;
const GOLD = 0xe3a442;
const PAPER = 0xebbb80;
const SHOP_COLORS = [0xe4a38a, 0xf0cc70, 0x73bab2, 0xdb8696, 0x92a9c9];
const SHOP_NAMES = ["BAKERY", "FRESH FRUIT", "DAIRY", "CORNER MARKET", "PANTRY"];

function ellipse(ctx, x, y, rx, ry, color, tilt = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fill();
}

function polygon(ctx, color, ...points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fill();
}

function print(ctx, content, x, y, size, color, family = "Georgia, serif") {
  ctx.font = `bold ${size}px ${family}`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.fillText(content, x, y);
}

const PACKING_PRINTS = [
  { name: "STRAWBERRY", color: "#f8d1b7", ink: "#a93246", draw(ctx) {
    ellipse(ctx, 256, 210, 84, 107, "#bf3e51", 0.42);
    ellipse(ctx, 227, 199, 53, 75, "#db5960", 0.46);
    polygon(ctx, "#3c7967", [197, 132], [155, 98], [232, 109], [273, 73], [278, 115], [331, 121], [267, 163]);
    for (let i = 0; i < 28; i++) {
      const x = (i % 5 - 2) * 25 + 249;
      const y = 160 + Math.floor(i / 5) * 24;
      if (((x - 247) / 68) ** 2 + ((y - 215) / 84) ** 2 < 0.9) ellipse(ctx, x, y, 3, 7, "#ffe0a3", 0.28);
    }
  }},
  { name: "FRESH MILK", color: "#bde1d8", ink: "#276673", draw(ctx) {
    polygon(ctx, "#fff4d5", [188, 280], [188, 162], [219, 113], [222, 82], [267, 82], [269, 113], [308, 163], [308, 282]);
    polygon(ctx, "#73a4a8", [275, 279], [275, 153], [251, 116], [269, 113], [308, 163], [308, 282]);
    polygon(ctx, "#397580", [182, 89], [182, 78], [279, 78], [279, 98], [182, 98]);
    ctx.fillStyle = "#f1b457";
    ctx.fillRect(188, 173, 120, 70);
    print(ctx, "MILK", 247, 218, 30, "#276673");
  }},
  { name: "SARDINES", color: "#c5d9eb", ink: "#2c5573", draw(ctx) {
    ctx.fillStyle = "#d8a64c";
    ctx.beginPath();
    ctx.roundRect(111, 131, 290, 158, 37);
    ctx.fill();
    ctx.fillStyle = "#34717e";
    ctx.beginPath();
    ctx.roundRect(120, 137, 264, 132, 33);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      ellipse(ctx, 249, 163 + i * 36, 68, 13, "#f5dfad");
      polygon(ctx, "#f5dfad", [192, 163 + i * 36], [157, 149 + i * 36], [157, 177 + i * 36]);
      ellipse(ctx, 290, 160 + i * 36, 3, 3, "#274b67");
    }
    ellipse(ctx, 373, 258, 25, 12, "#f8d684", -0.3);
  }},
  { name: "BANANAS", color: "#f7e0a1", ink: "#89613e", draw(ctx) {
    ctx.lineCap = "round";
    for (let i = 2; i >= 0; i--) {
      ctx.beginPath();
      ctx.moveTo(162 + i * 18, 143 - i * 12);
      ctx.bezierCurveTo(235, 296 - i * 36, 311, 271 - i * 21, 343 + i * 13, 164 - i * 5);
      ctx.strokeStyle = "#9f703d";
      ctx.lineWidth = 43;
      ctx.stroke();
      ctx.strokeStyle = i === 0 ? "#edac49" : "#f8ce61";
      ctx.lineWidth = 35;
      ctx.stroke();
    }
    polygon(ctx, "#82683e", [127, 145], [139, 115], [164, 113], [168, 135], [148, 160]);
  }},
];

export function buildCheckoutArt(root, shape, edge, laneHalf) {
  const art = new T.Group();
  root.add(art);
  const geometryPool = new Map();
  const materials = new Map();
  const textures = [];
  const cream = CREAM;
  function mat(color, roughness = 0.68) {
    const key = `${color}:${roughness}`;
    if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({ color, roughness, map: surfaceGrain.map }));
    return materials.get(key);
  }
  function mesh(parent, geometry, material, x, y, z) {
    const obj = new T.Mesh(geometry, material);
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  function block(parent, x, y, z, w, h, d, color, radius = 0, roughness = 0.68) {
    const key = `${w},${h},${d},${radius}`;
    if (!geometryPool.has(key)) {
      geometryPool.set(key, radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d));
    }
    return mesh(parent, geometryPool.get(key), mat(color, roughness), x, y, z);
  }
  function group(parent, x, y, z, rotation = 0) {
    const node = new T.Group();
    node.position.set(x, y, z);
    node.rotation.y = rotation;
    parent.add(node);
    return node;
  }
  function texture(w, h, paint) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    paint(ctx);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    textures.push(map);
    return { ctx, map };
  }
  const surfaceGrain = texture(128, 128, ctx => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#5c463612";
    for (let i = 0; i < 720; i += 2) {
      ctx.fillRect((i * 73.17) % 128, (i * 41.73) % 128, 1 + (i % 6 === 0 ? 2 : 1), 1);
    }
    ctx.fillStyle = "#ffffff30";
    for (let i = 1; i < 720; i += 2) ctx.fillRect((i * 73.17) % 128, (i * 41.73) % 128, 1, 1);
    ctx.strokeStyle = "#5c46361c";
    for (let i = 0; i < 10; i += 1) {
      const x = (i * 31) % 128, y = (i * 47) % 128;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo((x + 13 + i * 2) % 128, (y + 4) % 128);
      ctx.stroke();
    }
  });
  surfaceGrain.map.wrapS = surfaceGrain.map.wrapT = T.RepeatWrapping;
  surfaceGrain.map.repeat.set(2, 2);
  function label(parent, x, y, z, w, h, map, flat = false) {
    const material = new T.MeshStandardMaterial({
      map, color: flat ? 0xb0b0b0 : 0xdcdcdc, transparent: true, alphaTest: 0.3, roughness: 0.84,
    });
    const face = mesh(parent, new T.PlaneGeometry(w, h), material, x, y, z);
    if (flat) face.rotation.x = -Math.PI / 2;
    return face;
  }

  // Printed enamel counter with a contrasting band below the drivable lip.
  const trim = mesh(art, new T.ExtrudeGeometry(shape, { depth: 0.68, bevelEnabled: false }),
    mat(cream, 0.5), 0, -1.43, 0);
  trim.rotation.x = -Math.PI / 2;
  trim.scale.set(1.002, 1.002, 1);
  const base = mesh(art, new T.ExtrudeGeometry(shape, { depth: 3.15, bevelEnabled: false }),
    mat(0x24605e, 0.55), 0, -4.86, 0);
  base.rotation.x = -Math.PI / 2;
  base.scale.set(0.96, 0.96, 1);
  const sideStripe = mesh(art, new T.ExtrudeGeometry(shape, { depth: 0.31, bevelEnabled: false }),
    mat(GOLD), 0, -4.53, 0);
  sideStripe.rotation.x = -Math.PI / 2;
  sideStripe.scale.set(0.963, 0.963, 1);

  PACKING_PRINTS.forEach((item, i) => {
    const panel = texture(512, 512, ctx => {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(6, 6, 500, 500, 49);
      ctx.fill();
      ctx.strokeStyle = item.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(21, 21, 470, 470, 41);
      ctx.stroke();
      ctx.strokeStyle = "#fff2cd";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(28, 28, 456, 456, 34);
      ctx.stroke();
      ellipse(ctx, 256, 215, 165, 145, "#fff0c9", -0.13);
      item.draw(ctx);
      print(ctx, item.name, 256, 401, 47, item.ink);
      for (let j = 0; j < 2900; j++) {
        const x = (j * 197.219) % 500 + 6;
        const y = (j * 53.173) % 500 + 6;
        if ((x < 52 || x > 460) && (y < 52 || y > 460)) continue;
        ctx.fillStyle = j % 3 ? "#4233200d" : "#fffdf248";
        ctx.fillRect(x, y, 1.3 + j % 3, 1);
      }
      for (let j = 0; j < 18; j++) {
        ctx.fillStyle = "#fff6d84b";
        const x = 38 + j * 25;
        ctx.fillRect(x, 464 + Math.sin(j * 1.7) * 6, 3 + j % 11, 2);
      }
    });
    const angle = Math.PI / 4 + i * Math.PI / 2;
    const mid = (edge + laneHalf) / Math.SQRT2;
    const panelMesh = label(art, Math.cos(angle) * mid, 0.013, Math.sin(angle) * mid, 19.4, 19.4, panel.map, true);
    // * The groceries sit under a molded glossy finish, not a paper matte decal.
    panelMesh.userData.tile = true;
    panelMesh.material.roughness = 0.43;
    panelMesh.rotateZ(-i * Math.PI / 2);
    block(art, Math.cos(angle) * 21, -5, Math.sin(angle) * 21, 8, 7, 8, 0x34786d, 1.6);
  });

  // Soft, hand-painted gradient sky behind the toy skyline.
  const horizon = new T.Color(0xc7e5d7);
  const zenith = new T.Color(0x68bacd);
  const skyMat = getWebGpuTsl()?.createCheckoutSkyTsl(horizon, zenith) ?? new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { zenith: { value: zenith }, horizon: { value: horizon } },
    vertexShader: `varying vec3 direction;
      void main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 direction; uniform vec3 zenith; uniform vec3 horizon;
      void main() {
        vec3 ray = normalize(direction);
        vec3 color = mix(horizon, zenith, smoothstep(-0.11, 0.26, ray.y));
        gl_FragColor = vec4(color * 0.63, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = mesh(art, new T.SphereGeometry(350, 32, 16), skyMat, 0, 0, 0);
  sky.renderOrder = -10;
  const ground = mesh(art, new T.CircleGeometry(330, 64), mat(0xeac893), 0, -12.1, 0);
  ground.rotation.x = -Math.PI / 2;
  const shadow = texture(128, 128, ctx => {
    const gradient = ctx.createRadialGradient(64, 64, 22, 64, 64, 64);
    gradient.addColorStop(0, "#41524d64");
    gradient.addColorStop(1, "#41524d00");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
  const shadowFace = mesh(art, new T.PlaneGeometry(88, 88),
    new T.MeshBasicMaterial({map: shadow.map, transparent: true, depthWrite: false}), 1, -12, 2);
  shadowFace.rotation.x = -Math.PI / 2;
  // * Contact shadows keep the town from reading as cutouts pasted on the display table.
  const contactGeo = new T.PlaneGeometry(1, 1);
  const contactMat = new T.MeshBasicMaterial({
    map: shadow.map, transparent: true, depthWrite: false, opacity: 0.9,
  });
  function contact(x, z, sx, sz) {
    const pad = mesh(art, contactGeo, contactMat, x, -12.03, z);
    pad.rotation.x = -Math.PI / 2;
    pad.scale.set(sx, sz, 1);
    return pad;
  }

  const puffGeometry = new T.SphereGeometry(1, 13, 8);
  const canopyLobes = [
    [-0.42, -0.18, 0, 0.72], [0.42, -0.14, 0.06, 0.68], [0, 0.38, -0.04, 0.78],
  ].map(([x, y, z, scale]) => {
    const geometry = new T.SphereGeometry(1, 10, 7);
    geometry.scale(scale, scale * 0.9, scale);
    geometry.translate(x, y, z);
    return geometry;
  });
  const canopyGeometry = mergeGeometries(canopyLobes, false);
  canopyLobes.forEach(geometry => geometry.dispose());
  if (!canopyGeometry) throw new Error("Checkout canopy merge failed");
  for (let i = 0; i < 9; i++) {
    const angle = i * Math.PI * 2 / 9 + 0.21;
    const cloud = group(art, Math.cos(angle) * 142, 23 + Math.sin(i * 2) * 6, Math.sin(angle) * 142, Math.PI/2-angle);
    for (let j = 0; j < 4; j++) {
      const puff = mesh(cloud, puffGeometry, mat(0xffebcd), (j - 1.5) * 6, Math.sin(j) * 2, 0);
      puff.scale.set(7.5, 2.4 + Math.sin(j) * 1.7, 3.2);
    }
  }

  // Oversized folded-cardboard storefronts face the board, with open sky between clusters.
  const shopDisplays = [null, PACKING_PRINTS[0], PACKING_PRINTS[1], PACKING_PRINTS[3], PACKING_PRINTS[2]]
    .map(item => texture(512, 160, ctx => {
      // Each window has a product display printed into the cardboard backing.
      for (const start of [0, 300]) {
        const gradient = ctx.createLinearGradient(0, 0, 0, 160);
        gradient.addColorStop(0, "#fff0bb");
        gradient.addColorStop(1, item?.color ?? "#edc18c");
        ctx.fillStyle = gradient;
        ctx.fillRect(start, 0, 212, 160);
        ctx.fillStyle = "#926b5c";
        ctx.fillRect(start, 117, 212, 10);
        ctx.fillStyle = "#f7dca5";
        ctx.fillRect(start, 117, 212, 3);
        for (const [index, x] of [start + 55, start + 148].entries()) {
          ctx.save();
          ctx.translate(x, 69 + index * 6);
          ctx.rotate(index === 0 ? -0.11 : 0.12);
          if (item) {
            ellipse(ctx, 0, 0, 43, 48, "#fff5d8");
            ctx.scale(0.26, 0.32);
            ctx.translate(-256, -193);
            item.draw(ctx);
          } else {
            ellipse(ctx, 0, 0, 34, 41, "#b56947", -0.24);
            ellipse(ctx, 1, -3, 29, 34, "#d5924c", -0.24);
            for (const y of [-17, 0, 17]) ellipse(ctx, 1, y, 12, 2.7, "#f5ce85", -0.2);
          }
          ctx.restore();
        }
        ctx.fillStyle = "#f8e0a7";
        ctx.fillRect(start + 51, 121, 25, 14);
        ctx.fillRect(start + 138, 121, 25, 14);
      }
    }).map);
  const displayGeo = new T.PlaneGeometry(9.27, 2.87);
  const displayMaterials = shopDisplays.map(map => new T.MeshStandardMaterial({
    map, alphaTest: 0.5, roughness: 0.88, color: 0xe5d7b9,
  }));
  for (let i = 0; i < 14; i++) {
    const angle = i * Math.PI * 2 / 14 + 0.13;
    const radius = 70 + 10 * Math.sin(i * 4.39);
    const h = 10 + 4 * (1 + Math.sin(i * 2.6));
    const tint = SHOP_COLORS[i % SHOP_COLORS.length];
    const shopType = Math.floor(i / 2) % SHOP_NAMES.length;
    const shop = group(art, Math.sin(angle) * radius, -11.9, Math.cos(angle) * radius, angle + Math.PI);
    block(shop, 0, 0.32, 1.1, 16.8, 0.72, 11.9, 0xd7b38d, 0.31);
    shop.userData.shopHeight = h;
    block(shop, 0, h / 2, 0, 13.5, h, 6.7, tint, 0.38).userData.facade = true;
    block(shop, 0, h, 0.2, 14.2, 0.7, 7.1, cream, 0.16);
    if (i % 3 === 0) {
      for (const side of [-1, 1]) {
        block(shop, side * 3.45, h + 1.67, 0, 7.9, 0.65, 7.35, 0xaa6371, 0.23)
          .rotation.z = -side * 0.44;
      }
      block(shop, 0, h + 1.12, 3.22, 0.45, 2.15, 0.35, cream, 0.12);
    } else {
      block(shop, i % 2 ? -3.9 : 3.9, h + 1.3, -1.2, 1.65, 2.9, 1.7, tint, 0.24);
    }
    block(shop, 0, h * 0.49, 3.4, 10.2, 4.1, 0.18, INK, 0.085);
    for (const side of [-1, 1]) {
      const x = side * 2.7;
      block(shop, x, h * 0.49, 3.52, 3.85, 3.1, 0.12, 0xf3c17b);
      block(shop, x, h * 0.49, 3.6, 0.19, 3.1, 0.12, INK);
      block(shop, x, h * 0.49, 3.6, 3.85, 0.17, 0.12, INK);
      block(shop, side * 5.34, h * 0.43, 3.52, 0.57, h * 0.78, 0.39, cream, 0.09);
      // Score and turned edge where the printed facade wraps around the side wall.
      block(shop, side * 6.44, h * 0.48, 3.35, 0.095, h * 0.83, 0.056, 0x9c7565);
      block(shop, side * 6.59, h * 0.49, 3.34, 0.14, h * 0.85, 0.065, 0xf1d1a8);
    }
    mesh(shop, displayGeo, displayMaterials[shopType], 0, h * 0.49, 3.586);
    block(shop, 0, h * 0.14, 3.38, 2.05, h * 0.27, 0.29, 0x466b69, 0.14);
    block(shop, 0.77, h * 0.14, 3.58, 0.17, 0.61, 0.15, GOLD, 0.07);
    for (let stripe = 0; stripe < 10; stripe++) {
      block(shop, (stripe - 4.5) * 1.25, h * 0.66, 4.15, 1.24, 0.28, 2.9, stripe % 2 ? cream : tint)
        .rotation.x = 0.21;
    }
    if (i % 2 === 0) {
      const shopSign = texture(256, 64, ctx => {
        ctx.fillStyle = "#ffe9b7";
        ctx.fillRect(0, 0, 256, 64);
        const shopName = SHOP_NAMES[shopType];
        ctx.font = "bold 30px Georgia, serif";
        const fontSize = 30 * Math.min(1, 232 / ctx.measureText(shopName).width);
        print(ctx, shopName, 128, 43, fontSize, "#34585c");
      });
      label(shop, 0, h - 1.15, 3.51, 9.6, 2.4, shopSign.map);
    }
    const hill = mesh(art, puffGeometry, mat(i % 2 ? 0x8cbaa1 : 0xa5c58e),
      Math.sin(angle) * (radius + 21), -11.8, Math.cos(angle) * (radius + 21));
    hill.scale.set(19, 10 + i % 5, 17);
    contact(Math.sin(angle) * radius, Math.cos(angle) * radius, 27, 21);
    contact(Math.sin(angle) * (radius + 21), Math.cos(angle) * (radius + 21), 44, 39);
    const groveAngle = angle + 0.15;
    const grove = group(art, Math.sin(groveAngle) * (radius - 7), -11.9, Math.cos(groveAngle) * (radius - 7), angle);
    for (let j = 0; j < 3; j++) {
      const x = (j - 1) * 3.75;
      const y = j === 1 ? 4.3 : 3.2;
      block(grove, x, y * 0.53, j % 2, 0.47, y, 0.47, 0xa67761, 0.2);
      mesh(grove, canopyGeometry, mat(j % 2 ? 0x669a80 : 0x81b58d), x, y, j % 2)
        .scale.set(1.65, 2.6, 1.55);
    }
  }

  // The train circles the board behind the register on a toy railway.
  const trackY = -3.15;
  const trackRadius = 48;
  mesh(art, new T.CylinderGeometry(48, 48, 1.1, 96, 1, true),
    new T.MeshStandardMaterial({color:TEAL,side:T.DoubleSide}), 0, trackY - .86, 0);
  const columns = new T.InstancedMesh(new T.CylinderGeometry(.74, 1.12, 7.8, 8), mat(cream), 32);
  for (let i = 0; i < columns.count; i++) {
    const a = i * Math.PI / 16;
    columns.setMatrixAt(i, new T.Matrix4().makeTranslation(48*Math.cos(a), -8.22, 48*Math.sin(a)));
  }
  art.add(columns);
  for (const r of [trackRadius - 1.3, trackRadius + 1.3]) {
    const rail = mesh(art, new T.TorusGeometry(r, 0.13, 5, 96), mat(0x735b53), 0, trackY, 0);
    rail.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 64; i++) {
    const angle = i * Math.PI / 32;
    const tie = block(art, Math.cos(angle) * trackRadius, trackY - 0.2, Math.sin(angle) * trackRadius,
      3.5, 0.2, 0.45, 0xb78362);
    tie.rotation.y = -angle;
    tie.userData.trackTie = true;
  }
  const engine = group(art, 0, trackY, 0);
  engine.name = "checkout-engine";
  block(engine, 0, 1.0, 0, 2.7, 1.2, 5.2, RED, 0.3);
  block(engine, 0, 2.4, -1.05, 2.6, 2.8, 2.2, TEAL, 0.3);
  block(engine, 0, 3.84, -1.05, 3, 0.39, 2.9, INK, 0.17);
  mesh(engine, new T.CylinderGeometry(1.03, 1.03, 3.15, 16), mat(RED), 0, 2.13, 0.84).rotation.x = Math.PI / 2;
  mesh(engine, new T.CylinderGeometry(0.43, 0.27, 1.57, 12), mat(INK), 0, 3.35, 1.68);
  mesh(engine, new T.CylinderGeometry(.51, .52, .21, 12), mat(GOLD), 0, 4.12, 1.68);
  mesh(engine, new T.CylinderGeometry(.55, .55, .27, 16),
    new T.MeshBasicMaterial({color:0xffdf98}), 0, 2.13, 2.5).rotation.x = Math.PI/2;
  for (const side of [-1,1]) {
    block(engine, side*1.32, 2.66, -1.05, .12, 1.24, 1.35, GOLD, .05);
    block(engine, side*1.4, 2.66, -1.05, .1, 1, 1.08, INK, .04);
    block(engine, side*1.39, 1.34, 0, .1, .16, 4.88, GOLD);
  }
  const wagon = group(art, 0, trackY, 0);
  block(wagon, 0, 1, 0, 2.9, 0.75, 4.8, TEAL, 0.22);
  const berry = mesh(wagon, puffGeometry, mat(RED, 0.41), 0, 2.72, 0.15);
  berry.scale.set(1.45, 1.56, 1.46);
  const crown = mesh(wagon, puffGeometry, mat(0x548548), 0, 4.15, 0.15);
  crown.scale.set(1.03, 0.29, 0.95);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.399;
    const y = 0.88 - i * 0.13;
    const r = Math.sqrt(1 - y * y) * 1.44;
    mesh(wagon, puffGeometry, mat(GOLD), Math.cos(a) * r, 2.72 + y * 1.56, 0.15 + Math.sin(a) * r)
      .scale.set(0.09, 0.13, 0.09);
  }
  const wheel = new T.CylinderGeometry(0.66, 0.66, 0.23, 12);
  for (const car of [engine, wagon]) {
    for (const x of [-1.45, 1.45]) for (const z of [-1.55, 1.55]) {
      mesh(car, wheel, mat(INK), x, 0.58, z).rotation.z = Math.PI / 2;
    }
  }

  function makeChute(parent) {
    const bag = group(parent, 0, -2.65, edge + 3.8);
    const halfWidth = laneHalf + 0.37;
    const depth = 3.78;
    const sides = [];
    const gussetMaterial = new T.MeshStandardMaterial({
      color: 0xd49b68, side: T.DoubleSide, roughness: 0.92, flatShading: true,
    });
    const gussetGeometry = new T.BufferGeometry();
    // Two facets fold inward along the centre crease. It opens as the paper reaches
    // the rolled rim, with the widest pleat near the bottom fold.
    gussetGeometry.setAttribute("position", new T.Float32BufferAttribute([
      0, 0, -depth, -0.15, -0.035, 0, 0, 0, depth,
      0, -3.05, -depth, -0.82, -3.4, 0, 0, -3.35, depth,
      0, -6.8, -depth, -0.53, -6.64, 0, 0, -6.8, depth,
    ], 3));
    gussetGeometry.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 5, 1, 5, 2, 3, 6, 4, 4, 6, 7, 4, 7, 8, 4, 8, 5]);
    gussetGeometry.computeVertexNormals();
    for (const side of [-1, 1]) {
      const front = group(bag, 0, 0, side * depth);
      // * The lane-side rim rides lower than the far one, so the approach looks over it into
      // * the mouth instead of at a closed cream wall.
      const near = side < 0;
      front.rotation.x = near ? 0.04 : 0.09;
      const top = near ? -1.55 : 0;
      block(front, 0, (top - 6.8) / 2, 0, halfWidth * 2, 6.8 + top, 0.21, PAPER, 0.09).userData.wrapper = true;
      block(front, 0, top - 0.16, 0, halfWidth * 2 + 0.06, 0.4, 0.47, cream, 0.17);
      sides.push(front);
      const panel = group(bag, side * halfWidth, 0, 0);
      panel.rotation.z = -side * 0.105;
      mesh(panel, gussetGeometry, gussetMaterial, 0, 0, 0).scale.x = side;
      block(panel, 0, -0.16, 0, 0.42, 0.39, depth * 2, cream, 0.15);
    }
    const stamp = texture(320, 192, ctx => {
      ellipse(ctx, 160, 96, 153, 88, "#e7b27b");
      ellipse(ctx, 160, 96, 147, 82, "#a34848");
      // * The store mascot is the same cherry register as the hero object: brass bell,
      // * ivory keys, and a smile in the number window. It stays readable on a moving bag.
      ctx.fillStyle = "#e3a442";
      ctx.beginPath();
      ctx.arc(160, 48, 18, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(140, 47, 40, 5);
      ctx.fillStyle = "#ffebbf";
      ctx.beginPath();
      ctx.roundRect(91, 56, 138, 88, 17);
      ctx.fill();
      ctx.fillStyle = "#b92542";
      ctx.beginPath();
      ctx.roundRect(98, 60, 124, 76, 13);
      ctx.fill();
      ctx.fillStyle = "#244751";
      ctx.beginPath();
      ctx.roundRect(111, 68, 98, 43, 8);
      ctx.fill();
      ellipse(ctx, 139, 84, 5, 7, "#ffebbf");
      ellipse(ctx, 181, 84, 5, 7, "#ffebbf");
      ctx.strokeStyle = "#ffebbf";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(160, 87, 22, 0.22, Math.PI - 0.22);
      ctx.stroke();
      for (let key = 0; key < 5; key++) {
        ctx.fillStyle = "#ffe6af";
        ctx.beginPath();
        ctx.roundRect(112 + key * 20, 119, 14, 9, 3);
        ctx.fill();
      }
      print(ctx, "THANK YOU", 160, 166, 24, "#ffebbf");
    });
    label(sides[1], 0, -3.2, 0.12, 6, 3.6, stamp.map);
    const innerStamp = label(sides[1], 0, -2.95, -0.121, 4.6, 2.76, stamp.map);
    innerStamp.rotation.y = Math.PI;
    block(bag, 0, -6.75, 0, halfWidth * 1.8, 0.3, depth * 1.8, 0xa87349);
    // * The mouth has to read as a hole from the approach, not as a cream tray. The paper
    // * panels are single-sided (culled from inside), so the throat is an explicit dark floor
    // * set just under the lip: every angle that can see over the rim now sees darkness, and
    // * the outbound mouth light sits on it.
    // * Unlit on purpose: nothing bounces inside a paper bag, and a lit surface read as a tan
    // * tray rather than a hole no matter how dark the colour was.
    const liner = new T.MeshBasicMaterial({ color: 0x2f2016 });
    const throat = mesh(bag, new T.PlaneGeometry(halfWidth * 1.84, depth * 1.84), liner, 0, -0.72, 0);
    throat.rotation.x = -Math.PI / 2;
    for (const side of [-1, 1]) {
      const wall = mesh(bag, new T.PlaneGeometry(depth * 1.84, 3.5), liner, side * (halfWidth - 0.18), -2.4, 0);
      wall.rotation.y = -side * Math.PI / 2;
      const end = mesh(bag, new T.PlaneGeometry(halfWidth * 1.84, 3.5), liner, 0, -2.4, side * (depth - 0.15));
      end.rotation.y = side > 0 ? Math.PI : 0;
    }
    // * Outbound bags light their own mouth from under the lip — machine step 4 has to be
    // * readable without sound, and this is the only cue that sits where the danger is.
    const mouthLight = mesh(bag, new T.PlaneGeometry(halfWidth * 1.62, depth * 1.62),
      new T.MeshBasicMaterial({ color: 0xffa93f, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      0, -0.62, 0);
    mouthLight.rotation.x = -Math.PI / 2;

    // * The black rubber curls over the roller and disappears into the counter. Kept below
    // * the deck line on purpose: nothing may read as a raised trim that could catch a wheel.
    block(parent, 0, -0.26, edge + 0.02, laneHalf * 2 - 0.55, 0.3, 0.62, INK, 0.12);
    const roller = group(parent, 0, -0.69, edge - 0.165);
    const drum = mesh(roller, new T.CylinderGeometry(0.68, 0.68, laneHalf * 2 - 0.65, 20), mat(INK), 0, 0, 0);
    drum.rotation.z = Math.PI / 2;
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      block(roller, 0, Math.cos(angle) * 0.67, Math.sin(angle) * 0.67,
        laneHalf * 2 - 0.65, 0.057, 0.09, 0x728380).rotation.x = angle;
    }
    for (const x of [-laneHalf + 0.2, laneHalf - 0.2]) {
      mesh(parent, new T.CylinderGeometry(0.8, 0.8, 0.35, 16), mat(GOLD), x, -0.82, edge - 0.15)
        .rotation.z = Math.PI / 2;
      // Eccentric pin on the moving axle, below the lip of the lane.
      block(roller, x + Math.sign(x) * .2, .37, 0, .12, .18, .29, INK, .04);
    }
    const dust = new T.Group();
    bag.add(dust);
    for (let i = 0; i < 14; i++) {
      const piece = block(dust, 0, 0, 0, 0.22, 0.012, 0.39, i % 3 ? cream : GOLD);
      piece.rotation.set(i * 0.63, i * 2.399, i * 0.31);
    }
    dust.visible = false;
    return { bag, dust, roller, mouthLight };
  }

  const receipts = [];
  const ambientReceiptLines = ["1  PAPER BAGS", "1  STRAWBERRY", "1  FRESH MILK", "1  LATE SHIFT"];
  let ambientReceiptIndex = 0;
  let nextAmbientPrintAt = null;
  let receiptFeedAt = -Infinity;
  const receipt = texture(256, 1024, () => {});
  receipt.map.wrapT = T.RepeatWrapping;
  receipt.map.repeat.y = 4;
  function drawReceipt(feed = 1) {
    const {ctx, map} = receipt;
    ctx.fillStyle = "#fff0ca";
    ctx.fillRect(0, 0, 256, 1024);
    ctx.save();
    ctx.translate(0, -(1 - feed) * 58);
    ctx.save();
    ctx.translate(128, 125);
    ctx.rotate(Math.PI);
    print(ctx, "LAST CHECKOUT", 0, 0, 32, "#793b49", "monospace");
    ctx.restore();
    ctx.fillStyle = "#a98560";
    for (let row = 0; row < 19; row++) {
      for (let col = 0; col < 18; col++) ctx.fillRect(20 + col * 12, 151 + row * 43, 7, 3);
    }
    for (let i = 0; i < receipts.length; i++) {
      ctx.save();
      ctx.translate(128, 185 + i * 43);
      ctx.rotate(Math.PI);
      print(ctx, receipts[i], 0, 0, 22, "#3a5456", "monospace");
      ctx.restore();
    }
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = "#5f4c52";
      ctx.fillRect(32 + i * 6, 637, i % 3 === 0 ? 4 : 2, 45);
    }
    ctx.restore();
    map.needsUpdate = true;
  }
  drawReceipt();
  const receiptPath = new T.CatmullRomCurve3([
    new T.Vector3(5.4, 5.45, -40), new T.Vector3(9, 13, -44), new T.Vector3(20, 15, -51),
    new T.Vector3(34, 9, -58), new T.Vector3(50, 16, -66), new T.Vector3(66, 11, -78),
    new T.Vector3(77, 2, -90),
  ]);
  const receiptWidth = 3.35;
  const ribbonGeo = new T.PlaneGeometry(receiptWidth, 1, 1, 66);
  const coords = ribbonGeo.attributes.position;
  const across = new T.Vector3();
  for (let i = 0; i < coords.count; i++) {
    const t = Math.floor(i / 2) / 66;
    const p = receiptPath.getPointAt(t);
    across.crossVectors(receiptPath.getTangentAt(t), T.Object3D.DEFAULT_UP).normalize();
    p.addScaledVector(across, (i % 2 - 0.5) * receiptWidth);
    coords.setXYZ(i, p.x, p.y, p.z);
  }
  const ribbonUV = ribbonGeo.attributes.uv;
  for (let i = 0; i < ribbonUV.count; i += 1) ribbonUV.setX(i, 1 - ribbonUV.getX(i));
  ribbonGeo.computeVertexNormals();
  const ribbon = mesh(art, ribbonGeo, new T.MeshStandardMaterial({
    map: receipt.map, color: 0xead9b8, side: T.DoubleSide, roughness: 0.92,
  }), 0, 0, 0);

  // * The register is the hero object, and its face is what sells "a kid could work this with
  // * both hands": a glass window over rolling number drums, ivory keys with inset numerals.
  let registerFace = null;
  let displayUntil = 0;
  function drawRegisterFace(step) {
    const { ctx, map } = registerFace;
    const w = ctx.canvas.width, h = ctx.canvas.height;
    ctx.fillStyle = "#0e2329";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#e3a442";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    if (step === -1) {
      ctx.font = "bold 60px monospace";
      ctx.fillStyle = "#fff3d2";
      ctx.textAlign = "center";
      // The register keys obscure the lower half from the chase camera.
      ctx.fillText(receipts[0], w / 2, h * .52, w - 48);
      map.needsUpdate = true;
      return;
    }
    for (let drum = 0; drum < 5; drum++) {
      const x = 20 + drum * 97;
      ctx.fillStyle = "#fff3d2";
      ctx.beginPath();
      ctx.roundRect(x, 20, 86, h - 40, 11);
      ctx.fill();
      const value = (step * (drum + 3) + drum * 7) % 10;
      print(ctx, String(value), x + 43, h * 0.52, 58, "#243b41", "monospace");
      print(ctx, String((value + 5) % 10), x + 43, h * 0.92, 40, "#68797c", "monospace");
      ctx.strokeStyle = "#d8c39b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 20 + (h - 40) * 0.5);
      ctx.lineTo(x + 86, 20 + (h - 40) * 0.5);
      ctx.stroke();
    }
    polygon(ctx, "#cdf6ff2e", [0, 0], [w * 0.55, 0], [0, h * 0.9]);
    map.needsUpdate = true;
  }

  function buildRegister(z) {
    const cabinet = group(art, 0, 0, z);
    block(cabinet, 0, -5.05, -0.2, 22.6, 4.2, 9.6, 0x6b4355, 0.95);
    const casing = new T.Shape();
    casing.moveTo(-4.76, -3.05);
    casing.lineTo(4.76, -3.05);
    casing.lineTo(4.87, 1.16);
    casing.quadraticCurveTo(4.89, 1.89, 4.23, 2.02);
    casing.lineTo(0.85, 2.86);
    casing.lineTo(-3.44, 2.86);
    casing.quadraticCurveTo(-4.64, 2.70, -4.76, 1.83);
    casing.closePath();
    const casingGeometry = new T.ExtrudeGeometry(casing, {
      depth: 21.68, bevelSegments: 3, bevelThickness: 0.34, bevelSize: 0.34, curveSegments: 10,
    });
    casingGeometry.rotateY(-Math.PI / 2).translate(10.84, 0, 0);
    mesh(cabinet, casingGeometry, mat(RED, 0.32), 0, 0, 0).userData.enamel = true;
    block(cabinet, 0, -2.75, 0.14, 22.38, 0.42, 9.78, GOLD, 0.18, 0.4);
    const drawerFront = 5.25;
    block(cabinet, 0, -1.21, drawerFront - 0.2, 15.2, 2.13, 0.4, 0x8f2941, 0.2);
    block(cabinet, 0, -1.72, drawerFront, 12.7, 0.15, 0.12, 0x5b233a, 0.06);
    block(cabinet, 0, -1.29, drawerFront + 0.07, 4.6, 0.73, 0.18, GOLD, 0.17, 0.44);
    block(cabinet, 0, -1.29, drawerFront + 0.23, 3.9, 0.35, 0.42, cream, 0.16);
    for (const side of [-1, 1]) {
      block(cabinet, side * 6.64, -1.21, drawerFront + 0.03, 0.51, 0.67, 0.15, GOLD, 0.15, 0.47);
      block(cabinet, side * 6.64, -1.21, drawerFront + 0.14, 0.22, 0.042, 0.044, 0x9c6b50);
      block(cabinet, side * 7.95, 3.51, 0.23, 0.69, 2.48, 0.29, GOLD, 0.22, 0.48);
    }
    block(cabinet, 0, 3.31, -1.39, 17.6, 4.2, 3.02, RED, 0.7, 0.3);
    block(cabinet, 0, 3.5, 0.18, 14.75, 3.04, 0.46, GOLD, 0.21, 0.36);
    block(cabinet, 0, 3.5, 0.44, 13.95, 2.52, 0.14, INK, 0.06);
    const face = texture(512, 128, ctx => {
      ctx.fillStyle = "#0e2329";
      ctx.fillRect(0, 0, 512, 128);
    });
    registerFace = { ctx: face.ctx, map: face.map, step: -1 };
    label(cabinet, 0, 3.5, 0.53, 13.3, 1.94, face.map);
    block(cabinet, 0, 2.16, 3.72, 19.9, 0.9, 1.78, 0x90243b, 0.28, 0.43);
    block(cabinet, 0, 2.43, 1.86, 19.9, 0.51, 1.78, 0x90243b, 0.20, 0.43);
    for (let row = 0; row < 2; row++) {
      for (let i = -4; i <= 4; i++) {
        block(cabinet, i * 2.13, 2.97, 3.72 - row * 1.86, 1.57, 0.58, 1.39,
          i === 4 ? TEAL : cream, 0.23, 0.43);
      }
    }
    // Two shared strips of baked shadows under the raised keys.
    const keyShade = texture(576, 64, ctx => {
      for (let i = 0; i < 9; i++) {
        const x = i * 64 + 35;
        const fade = ctx.createRadialGradient(x, 30, 14, x, 30, 33);
        fade.addColorStop(0, "#310e22ea");
        fade.addColorStop(1, "#310e2200");
        ctx.fillStyle = fade;
        ctx.fillRect(64 * i, 0, 64, 64);
      }
    });
    const shadowStrip = new T.MeshBasicMaterial({map:keyShade.map, transparent:true, depthWrite:false});
    const stripGeo = new T.PlaneGeometry(19.17, 1.75);
    for (const [y, depth] of [[2.62, 3.72], [2.70, 1.86]]) {
      mesh(cabinet, stripGeo, shadowStrip, 0, y, depth).rotation.x = -Math.PI / 2;
    }
    const numerals = texture(576, 64, ctx => {
      ctx.clearRect(0, 0, 576, 64);
      for (let i = 0; i < 9; i++) print(ctx, String(i + 1), 32 + i * 64, 50, 52, "#243236", "monospace");
    });
    const numeralMaterial = new T.MeshStandardMaterial({
      map: numerals.map, transparent: true, alphaTest: 0.42, roughness: 0.48,
    });
    for (let row = 0; row < 2; row++) {
      for (let i = -4; i <= 4; i++) {
        const geometry = new T.PlaneGeometry(1.34, 0.5);
        const uv = geometry.attributes.uv;
        const cell = i + 4;
        for (let v = 0; v < uv.count; v++) uv.setX(v, (cell + uv.getX(v)) / 9);
        const key = mesh(cabinet, geometry, numeralMaterial, i * 2.13, 3.272, 3.72 - row * 1.86);
        key.rotation.x = -Math.PI / 2;
      }
    }
    block(cabinet, 5.55, 5.43, -0.11, 6.35, 0.19, 0.52, INK, 0.08);
    for (const side of [-1, 1]) {
      block(cabinet, side * 8.9, 3.95, 0.0, 0.87, 0.58, 1.2, cream, 0.25);
    }
  }

  // * The scanner is the one piece of floor every fight is read against, so it has to separate
  // * from the four belts at a glance: a chunky ivory frame standing proud of the deck, smoky
  // * blue glass that is lighter than the charcoal tread, and a beam that flares with the read.
  function buildScanner(plateSize) {
    const frame = 0.92;
    const inset = plateSize - frame * 2 - 0.26;
    block(art, 0, 0.010, 0, plateSize, 0.020, plateSize, cream, 0.012, 0.41);
    for (const side of [-1, 1]) {
      block(art, 0, 0.030, side * (laneHalf - frame / 2), plateSize, 0.060, frame, cream, 0.024, 0.44);
      block(art, side * (laneHalf - frame / 2), 0.030, 0, frame, 0.060, plateSize - frame * 2, cream, 0.024, 0.44);
    }
    const glass = texture(512, 512, ctx => {
      const gradient = ctx.createLinearGradient(0, 0, 512, 512);
      gradient.addColorStop(0, "#7fbcca");
      gradient.addColorStop(0.55, "#5593a4");
      gradient.addColorStop(1, "#3f7d92");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = "#e9fff532";
      ctx.strokeRect(14, 14, 483, 483);
      for (let i = 0; i < 30; i++) {
        const a = 33 + i * 9.6;
        ctx.fillStyle = "#f4ffe926";
        ctx.fillRect(a, 422, 3 + i % 3, 36);
      }
      polygon(ctx, "#e2fff828", [0, 0], [315, 0], [0, 390]);
      polygon(ctx, "#e2fff81c", [294, 0], [350, 0], [0, 463], [0, 405]);
      polygon(ctx, "#0d2a3338", [512, 0], [512, 240], [240, 512], [0, 512]);
    });
    const plate = label(art, 0, 0.034, 0, inset, inset, glass.map, true);
    plate.material.roughness = 0.17;
    plate.material.envMapIntensity = 1.4;
    const bloom = texture(8, 128, ctx => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      for (const [v,a] of [[0,0],[.35,.23],[.5,1],[.65,.23],[1,0]]) g.addColorStop(v,"rgba(255,108,76,"+a+")");
      ctx.fillStyle = g;
      ctx.fillRect(0,0,8,128);
    });
    const glow = mesh(art, new T.PlaneGeometry(inset, 1.4),
      new T.MeshBasicMaterial({ map:bloom.map, blending:T.AdditiveBlending, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      0, 0.040, 0);
    glow.rotation.x = -Math.PI / 2;
    const beam = mesh(art, new T.PlaneGeometry(inset, 0.14),
      new T.MeshBasicMaterial({ color: 0xff5954, toneMapped: false }), 0, 0.046, 0);
    beam.rotation.x = -Math.PI / 2;
    return { beam, glow };
  }

  function positionTrainCar(car, angle) {
    car.position.set(trackRadius * Math.cos(angle), trackY, trackRadius * Math.sin(angle));
    car.rotation.y = -angle;
  }
  function update(ms, reducedMotion) {
    const phase = reducedMotion ? 1.2 : ms * 0.00017 + 1.2;
    positionTrainCar(engine, phase);
    positionTrainCar(wagon, phase - 0.119);
    // * Drums advance about once a second — a canvas redraw per frame would cost more than
    // * the whole town does.
    const step = ms < displayUntil ? -1 : Math.floor(ms / 900);
    if (registerFace && registerFace.step !== step) {
      registerFace.step = step;
      drawRegisterFace(step);
    }
    if (nextAmbientPrintAt == null) nextAmbientPrintAt = ms + 6500;
    else if (ms >= nextAmbientPrintAt) {
      printReceiptLine(ambientReceiptLines[ambientReceiptIndex % ambientReceiptLines.length], ms);
      ambientReceiptIndex += 1;
      nextAmbientPrintAt = ms + 9000;
    }
    const feed = (ms - receiptFeedAt) / 330;
    if (feed >= 0 && feed < 1) drawReceipt(T.MathUtils.smoothstep(feed, 0, 1));
    else if (receiptFeedAt !== -Infinity) {
      drawReceipt();
      receiptFeedAt = -Infinity;
    }
    ribbon.rotation.z = reducedMotion ? 0 : Math.sin(ms * 0.0015) * 0.0025;
  }

  function printReceiptLine(text, now) {
    receipts.unshift(text.slice(0, 18));
    receipts.length = Math.min(receipts.length, 10);
    receiptFeedAt = now;
  }
  function ringUp(name, now) {
    // Keep the event on the roll and repeat it briefly on the larger register.
    nextAmbientPrintAt = Infinity;
    displayUntil = now + 2200;
    if (registerFace) registerFace.step = null;
    printReceiptLine((name || "CART").toUpperCase(), now);
  }
  function resetReceipt() {
    if (receipts.length > 0) {
      receipts.length = 0;
      drawReceipt();
    }
    displayUntil = 0;
    ambientReceiptIndex = 0;
    nextAmbientPrintAt = null;
    receiptFeedAt = -Infinity;
  }
  // Chutes are attached to the gameplay lane groups after the art is built.
  // The caller traverses the shared scene tree to dispose geometries and materials.
  return {
    update, makeChute, buildRegister, buildScanner, ringUp, resetReceipt,
    disposeTextures: () => {
      columns.dispose();
      textures.forEach(map => map.dispose());
    },
  };
}
