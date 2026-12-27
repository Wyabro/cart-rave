import * as T from "three";
import { getWebGpuTsl } from "../scene.js";
import { getQualityTier } from "../utils/qualityMode.js";
import { buildMarketRailway, buildMarketBasket } from "./checkoutProps.js";
import { buildCheckoutTown } from "./checkoutTown.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const CREAM = 0xffe6af;
const INK = 0x244751;
const RED = 0xb92542;
const TEAL = 0x3d9c91;
const GOLD = 0xe3a442;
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

export function buildCheckoutArt(root, shape, edge, laneHalf, detailed = false, berry = null) {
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

  // A brass fan in the corners repeats the drawer's pinstriping without
  // putting any lettering or product art on the driving surface.
  function fan(ctx,x,y,r){
    ctx.save();ctx.translate(x,y);
    for(let j=0;j<5;j++){
      const a=.17+j*.31;
      ctx.save();ctx.rotate(a);
      const h=r*(1-Math.abs(j-2)*.14);
      polygon(ctx,j%2?"#bb8138":"#297570",[0,0],[h*.81,-h*.11],[h,0],[h*.81,h*.11]);
      ctx.restore();
    }
    ctx.restore();
  }

  // Warm porcelain with a narrow brass inlay and a teal bullnose.
  const porcelain = texture(512, 512, ctx => {
    const colors = ["#f5e7cb","#f4e2c5","#ecdbc2","#f7ead2"];
    ctx.beginPath();
    ctx.roundRect(5,5,502,502,38);
    ctx.fillStyle = "#347572";
    ctx.fill();
    ctx.clip();
    for (let j=0;j<25;j++) {
      const x=j%5*102.4, y=Math.floor(j/5)*102.4;
      ctx.fillStyle=colors[(j*7+Math.floor(j/5))%4];
      ctx.fillRect(x,y,103,103);
    }
    if (detailed) {
      // Recessed grout and a narrow glazed lip, under the brass inlay.
      for (let axis = 0; axis < 2; axis++) {
        ctx.save();
        if (axis) ctx.transform(0,1,1,0,0,0);
        for (let i = 1; i < 5; i++) {
          const x = i * 102.4;
          ctx.fillStyle = "#76533666";
          ctx.fillRect(x - 1, 0, 1.6, 512);
          ctx.fillStyle = "#fffbe1ce";
          ctx.fillRect(x + 0.6, 0, 1.2, 512);
          ctx.fillStyle = "#81553255";
          for (let k = 0; k < 9; k++) {
            ctx.fillRect(x - 2, (k * 139 + i * 33) % 512, 2, 1 + k % 3);
          }
        }
        ctx.restore();
      }
    }
    for (let i=0;i<2400;i++) {
      const x=(i*187.17)%512, y=(i*i*17.38)%512;
      ctx.fillStyle=i%3 ? "#b5896250" : "#ffffffab";
      ctx.fillRect(x,y,.8+i%3,.8+i%2);
    }
    for (const [inset,width,color] of /** @type {const} */ ([[7,14,"#29605e"],[15,3,"#e1ac54"],[21,1,"#42847d"]])) {
      ctx.beginPath();ctx.roundRect(inset,inset,512-2*inset,512-2*inset,34-inset);
      ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
    }
    for(let side=0;side<4;side++){
      fan(ctx,28,28,46);
      for(const x of [78,336]){
        ctx.fillStyle="#bb81389c";ctx.fillRect(x,27,98,1.6);
        ctx.fillStyle="#25615f75";ctx.fillRect(x,31,98,1);
      }
      ctx.translate(512,0);ctx.rotate(Math.PI/2);
    }
  });
  for (let i=0;i<4;i++) {
    const angle = Math.PI / 4 + i * Math.PI / 2;
    const mid = (edge + laneHalf) / Math.SQRT2;
    const tile = label(art, Math.cos(angle)*mid, .013, Math.sin(angle)*mid, 19.4, 19.4, porcelain.map, true);
    if (detailed) tile.material.roughness = 0.52;
    tile.receiveShadow = true;
    tile.userData.tile = true;
    tile.rotateZ(-i * Math.PI / 2);
  }

  // Soft, hand-painted gradient sky behind the toy skyline.
  const horizon = new T.Color(0xc7e5d7);
  const zenith = new T.Color(0x49b8db);
  const skyMat = getWebGpuTsl()?.createCheckoutSkyTsl(horizon, zenith) ?? new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { zenith: { value: zenith }, horizon: { value: horizon } },
    vertexShader: `varying vec3 direction;
      void main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 direction; uniform vec3 zenith; uniform vec3 horizon;
      void main() {
        vec3 ray = normalize(direction);
        // Keep the sun and atmospheric falloff in sync with createCheckoutSkyTsl.
        vec3 color = mix(horizon, zenith, smoothstep(-0.09, 0.43, ray.y));
        color = mix(color, vec3(0.06,0.24,0.57), smoothstep(0.31,0.94,ray.y));
        float d = 1.0-dot(ray,normalize(vec3(-0.88,0.39,-0.41)));
        float glow = 0.31*exp(-21.0*d)+0.23*exp(-190.0*d);
        float disc = 1.0-smoothstep(0.0015,0.0017,d);
        gl_FragColor = vec4(color*0.7+vec3(1.0,0.73,0.34)*(glow+disc),1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = mesh(art, new T.SphereGeometry(350, 32, 16), skyMat, 0, 0, 0);
  sky.renderOrder = -10;
  const ground = mesh(art, new T.CircleGeometry(330, 64), mat(0xeac893), 0, -12.1, 0);
  ground.rotation.x = -Math.PI / 2;
  const economy = ["low","medium"].includes(getQualityTier());
  const town = buildCheckoutTown({art, texture, mesh, group, block, economy, tsl:getWebGpuTsl()});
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
  const train = buildMarketRailway(art, berry);
  const attachBasket = buildMarketBasket(texture, laneHalf + .37);

  function makeChute(parent) {
    const bag = group(parent, 0, -2.65, edge + 3.8);
    const mouthLight = attachBasket(bag);

    // * The black rubber curls over the roller and disappears into the counter. Kept below
    // * the deck line on purpose: nothing may read as a raised trim that could catch a wheel.
    block(parent, 0, -0.26, edge + 0.02, laneHalf * 2 - 0.55, 0.3, 0.62, INK, 0.12);
    const roller = group(parent, 0, -0.69, edge - 0.165);
    roller.userData.batchChildren = true;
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
    new T.Vector3(5.4, 6.12, -42), new T.Vector3(9, 13, -44), new T.Vector3(20, 15, -51),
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

  // Single customer-facing mechanical split-flap price display above a vintage stepped keypad and till.
  let registerFace = null;
  let displayUntil = 0;
  function drawSplitFlapCard(ctx, x, y, w, h, glyph, textColor, fontSize, isSmall = false) {
    // Recessed slot backing.
    ctx.fillStyle = "#08171a";
    ctx.beginPath();
    ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 10);
    ctx.fill();
    // Upper half flap (slightly warmer lit card).
    const topGrad = ctx.createLinearGradient(0, y, 0, y + h * 0.5);
    topGrad.addColorStop(0, "#1d3d40");
    topGrad.addColorStop(1, "#132c2f");
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h * 0.49, [7, 7, 2, 2]);
    ctx.fill();
    // Lower half flap (subtly deeper shaded card).
    const botGrad = ctx.createLinearGradient(0, y + h * 0.5, 0, y + h);
    botGrad.addColorStop(0, "#10272a");
    botGrad.addColorStop(1, "#193538");
    ctx.fillStyle = botGrad;
    ctx.beginPath();
    ctx.roundRect(x, y + h * 0.51, w, h * 0.49, [2, 2, 7, 7]);
    ctx.fill();
    // Subtle aged card rim.
    ctx.strokeStyle = "rgba(232,188,108,0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 7);
    ctx.stroke();
    // Warm glowing backlit typography.
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${fontSize}px ${isSmall ? "Georgia, serif" : "Georgia, 'Times New Roman', serif"}`;
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.fillText(glyph, x + w * 0.5 + 2, y + h * 0.53 + 3, w - 12);
    ctx.fillStyle = textColor;
    ctx.fillText(glyph, x + w * 0.5, y + h * 0.52, w - 12);
    ctx.restore();
    // Horizontal mechanical split-hinge gap & twin brass pivot pins.
    ctx.fillStyle = "#061113";
    ctx.fillRect(x - 1, y + h * 0.5 - 2.5, w + 2, 5);
    ctx.fillStyle = "rgba(255,224,158,0.22)";
    ctx.fillRect(x + 2, y + h * 0.5 + 2.5, w - 4, 1.5);
    ctx.fillStyle = "#d9a44b";
    ctx.fillRect(x - 2, y + h * 0.5 - 6, 7, 12);
    ctx.fillRect(x + w - 5, y + h * 0.5 - 6, 7, 12);
  }

  function drawRegisterFace(step) {
    const { ctx, map } = registerFace;
    const W = 1024, H = 288;
    // Deep espresso-teal mechanical housing interior behind the price flags.
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#091c20");
    bg.addColorStop(0.5, "#0f2a2e");
    bg.addColorStop(1, "#08191d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Brass recessed window inner molding.
    ctx.strokeStyle = "#b88234";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, W - 10, H - 10);
    ctx.strokeStyle = "#f2c66d";
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    if (step === -1) {
      // Event callout banner on wide brass-framed split-flap marquee tiles.
      const msg = (receipts[0] || "RING UP").slice(0, 16);
      drawSplitFlapCard(ctx, 34, 40, W - 68, H - 80, msg, "#fff0c2", 86, true);
    } else {
      // Left engraved brass plaque: "AMOUNT".
      const px = 30, py = 38, pw = 212, ph = 212;
      const plaqueGrad = ctx.createLinearGradient(px, py, px, py + ph);
      plaqueGrad.addColorStop(0, "#e8b352");
      plaqueGrad.addColorStop(0.5, "#c58932");
      plaqueGrad.addColorStop(1, "#9a6622");
      ctx.fillStyle = plaqueGrad;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 12);
      ctx.fill();
      ctx.fillStyle = "#123236";
      ctx.beginPath();
      ctx.roundRect(px + 10, py + 10, pw - 20, ph - 20, 8);
      ctx.fill();
      ctx.strokeStyle = "#f4cb73";
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 16, py + 16, pw - 32, ph - 32);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffd980";
      ctx.font = "bold 36px Georgia, serif";
      ctx.fillText("TOTAL", px + pw * 0.5, py + ph * 0.42, pw - 42);
      ctx.fillStyle = "#9fd8c8";
      ctx.font = "bold 24px Georgia, serif";
      ctx.fillText("LANE 06", px + pw * 0.5, py + ph * 0.68, pw - 42);
      for (const rx of [px + 22, px + pw - 22]) {
        for (const ry of [py + 22, py + ph - 22]) {
          ctx.fillStyle = "#f6d07d";
          ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
        }
      }
      // Six individual split-flap mechanical price flags: $, D1, D2, ., 9, 9.
      const dollars = String(10 + (step % 79));
      const slots = [
        { ch: "$", w: 108, color: "#ffc257", size: 128 },
        { ch: dollars[0], w: 128, color: "#fff2c9", size: 152 },
        { ch: dollars[1], w: 128, color: "#fff2c9", size: 152 },
        { ch: ".", w: 54, color: "#ffc257", size: 132 },
        { ch: "9", w: 128, color: "#fff2c9", size: 152 },
        { ch: "9", w: 128, color: "#fff2c9", size: 152 },
      ];
      let cx = 264;
      for (const slot of slots) {
        drawSplitFlapCard(ctx, cx, 36, slot.w, 216, slot.ch, slot.color, slot.size);
        cx += slot.w + 11;
      }
    }
    // Upper hood overhang shadow + subtle warm antique glass reflection sheen.
    const hoodShadow = ctx.createLinearGradient(0, 0, 0, 56);
    hoodShadow.addColorStop(0, "rgba(4,10,12,0.68)");
    hoodShadow.addColorStop(1, "rgba(4,10,12,0)");
    ctx.fillStyle = hoodShadow;
    ctx.fillRect(0, 0, W, 56);
    polygon(ctx, "rgba(255,248,225,0.09)", [30, 16], [420, 16], [260, H - 16], [30, H - 16]);
    polygon(ctx, "rgba(255,248,225,0.06)", [465, 16], [535, 16], [375, H - 16], [305, H - 16]);
    map.needsUpdate = true;
  }

  function buildRegister(z) {
    const cabinet = group(art, 0, 0, z);
    cabinet.name = "checkout-register";
    // Preserve the exact 128x64 NoColorSpace polish roughness map for detailed mode parity & tests.
    const polish = detailed ? texture(128, 64, c => {
      c.scale(0.5, 0.5);
      c.fillStyle = "#dedede";
      c.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 960; i++) {
        c.fillStyle = i % 3 ? "#ffffff55" : "#60483055";
        c.fillRect((i * 73.17) % 256, (i * 41.73) % 128, 4 + i % 51, 1);
      }
    }).map : null;
    if (polish) polish.colorSpace = T.NoColorSpace;

    // Seeded deterministic painter RNG for register patina & grain.
    let regSeed = 7717;
    const regRand = () => {
      regSeed = (Math.imul(regSeed, 1664525) + 1013904223) >>> 0;
      return regSeed / 4294967296;
    };

    // Authored crimson-enamel lacquer albedo + bump (hammer-tone speckle, panel grime, brass edge wear).
    const enamelTex = texture(512, 512, c => {
      const g = c.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0.00, "#991b33");
      g.addColorStop(0.18, "#c92d46");
      g.addColorStop(0.55, "#b7243f");
      g.addColorStop(0.88, "#941931");
      g.addColorStop(1.00, "#6f1226");
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 512);
      // Fine baked enamel hammer-tone & lacquer micro-speckle.
      for (let i = 0; i < 5400; i++) {
        const x = regRand() * 512, y = regRand() * 512;
        c.fillStyle = i % 3 === 0 ? "rgba(255,190,175,0.10)" : i % 3 === 1 ? "rgba(58,10,20,0.16)" : "rgba(255,226,184,0.07)";
        c.fillRect(x, y, 1 + regRand() * 4, 1 + regRand() * 2);
      }
      // Subtle horizontal cloth-wipe marks & panel crease grime.
      for (let i = 0; i < 140; i++) {
        c.fillStyle = i % 2 ? "rgba(255,220,200,0.08)" : "rgba(48,8,18,0.10)";
        c.fillRect(regRand() * 512, regRand() * 512, 26 + regRand() * 90, 1);
      }
      // Faint recessed seam border & antique brass edge-rub along perimeter.
      c.strokeStyle = "rgba(44,8,16,0.38)";
      c.lineWidth = 6;
      c.strokeRect(3, 3, 506, 506);
      c.strokeStyle = "rgba(224,166,76,0.22)";
      c.lineWidth = 2;
      c.strokeRect(9, 9, 494, 494);
    });
    enamelTex.map.wrapS = enamelTex.map.wrapT = T.RepeatWrapping;

    const enamelBump = texture(256, 256, c => {
      c.fillStyle = "#888888";
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 3200; i++) {
        const v = 110 + Math.floor(regRand() * 44);
        c.fillStyle = `rgb(${v},${v},${v})`;
        c.fillRect(regRand() * 256, regRand() * 256, 1 + regRand() * 3, 1 + regRand() * 2);
      }
      c.strokeStyle = "#3c3c3c";
      c.lineWidth = 3;
      c.strokeRect(2, 2, 252, 252);
    });
    enamelBump.map.colorSpace = T.NoColorSpace;
    enamelBump.map.wrapS = enamelBump.map.wrapT = T.RepeatWrapping;

    // Authored brushed tarnished brass texture (lustrous antique satin brass, subtle crevice patina).
    const brassTex = texture(512, 256, c => {
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0.0, "#bf8a38");
      g.addColorStop(0.24, "#e6b456");
      g.addColorStop(0.50, "#f5cf78");
      g.addColorStop(0.76, "#d9a247");
      g.addColorStop(1.0, "#b27c2e");
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 2200; i++) {
        c.fillStyle = i % 2 ? "rgba(255,248,218,0.13)" : "rgba(92,58,20,0.11)";
        c.fillRect(regRand() * 512, regRand() * 256, 18 + regRand() * 84, 1);
      }
      // Subtle warm patina mottling.
      for (let i = 0; i < 70; i++) {
        c.fillStyle = "rgba(104,68,24,0.08)";
        c.beginPath();
        c.ellipse(regRand() * 512, regRand() * 256, 12 + regRand() * 30, 5 + regRand() * 14, 0, 0, Math.PI * 2);
        c.fill();
      }
    });
    brassTex.map.wrapS = brassTex.map.wrapT = T.RepeatWrapping;

    // Sand-cast dark teal-iron texture (for base plinth, louvers, keybed apron, scanner body).
    const ironTex = texture(256, 256, c => {
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#1d3a44");
      g.addColorStop(0.5, "#254752");
      g.addColorStop(1, "#162e37");
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 3600; i++) {
        c.fillStyle = i % 2 ? "rgba(128,166,174,0.11)" : "rgba(10,20,26,0.24)";
        c.fillRect(regRand() * 256, regRand() * 256, 1 + regRand() * 3, 1 + regRand() * 3);
      }
      c.strokeStyle = "rgba(10,18,24,0.45)";
      c.lineWidth = 4;
      c.strokeRect(2, 2, 252, 252);
    });
    ironTex.map.wrapS = ironTex.map.wrapT = T.RepeatWrapping;

    // Turned oiled walnut wood texture (for mechanical side crank handle grip).
    const woodTex = texture(256, 256, c => {
      c.fillStyle = "#6e3c20";
      c.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 2) {
        const wv = Math.sin(y * 0.14) * 10;
        c.strokeStyle = y % 6 === 0 ? "rgba(38,18,8,0.45)" : "rgba(154,96,52,0.28)";
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(0, y);
        c.bezierCurveTo(85, y + wv, 170, y - wv, 256, y);
        c.stroke();
      }
      for (let i = 0; i < 400; i++) {
        c.fillStyle = "rgba(255,214,162,0.09)";
        c.fillRect(regRand() * 256, regRand() * 256, 10 + regRand() * 30, 1);
      }
    });
    woodTex.map.wrapS = woodTex.map.wrapT = T.RepeatWrapping;

    // Register-specific materials (respecting finishMaps test: 0.14 & 0.62 ONLY when polish exists).
    const regEnamelMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: enamelTex.map,
      bumpMap: enamelBump.map,
      bumpScale: 0.018,
      ...(polish ? { roughnessMap: polish } : {}),
      roughness: polish ? 0.31 : 0.36,
      metalness: polish ? 0.14 : 0.0,
    });
    const regBrassMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: brassTex.map,
      bumpMap: enamelBump.map,
      bumpScale: 0.008,
      ...(polish ? { roughnessMap: polish } : {}),
      roughness: polish ? 0.32 : 0.38,
      metalness: polish ? 0.62 : 0.0,
    });
    const regIronMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: ironTex.map,
      bumpMap: enamelBump.map,
      bumpScale: 0.022,
      roughness: 0.54,
      metalness: 0.38,
    });
    const regWoodMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: woodTex.map,
      roughness: 0.46,
      metalness: 0.04,
    });
    const regRubberMat = new T.MeshStandardMaterial({
      color: 0x263238,
      map: ironTex.map,
      roughness: 0.86,
      metalness: 0.05,
    });
    const regKeyIvoryMat = new T.MeshStandardMaterial({
      color: 0xf8e7c4,
      map: surfaceGrain.map,
      ...(polish ? { roughnessMap: polish } : {}),
      roughness: 0.40,
      metalness: 0.0,
    });
    const regKeyBrassMat = new T.MeshStandardMaterial({
      color: 0xf0be60,
      map: brassTex.map,
      roughness: 0.40,
      metalness: 0.32,
    });
    const regKeyTealMat = new T.MeshStandardMaterial({
      color: 0x2a7d76,
      map: surfaceGrain.map,
      roughness: 0.38,
      metalness: 0.08,
    });

    function regPart(parent, geometry, material, x = 0, y = 0, z = 0) {
      return mesh(parent, geometry, material, x, y, z);
    }
    function regBox(parent, x, y, z, w, h, d, material, radius = 0) {
      const key = `reg:${w},${h},${d},${radius}`;
      if (!geometryPool.has(key)) {
        geometryPool.set(key, radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d));
      }
      return regPart(parent, geometryPool.get(key), material, x, y, z);
    }
    function scaleUVs(geo, sx, sy) {
      const uv = geo.attributes.uv;
      if (!uv) return geo;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
      return geo;
    }

    // --- 1. Stepped cast-iron plinth & under-counter pedestal (open north footbridge underneath) ---
    regBox(cabinet, 0, -3.92, 0.16, 20.9, 7.72, 9.24, regIronMat, 0.36);
    // Cast vertical stiffening pilasters & brass cornice apron under the crimson till body.
    const plinthTrim = group(cabinet, 0, 0, 0);
    plinthTrim.userData.batchChildren = true;
    for (const sx of [-9.4, -3.6, 3.6, 9.4]) {
      regBox(plinthTrim, sx, -3.85, 4.78, 0.68, 7.1, 0.24, regIronMat, 0.05);
      regBox(plinthTrim, sx, -3.85, -4.46, 0.68, 7.1, 0.24, regIronMat, 0.05);
    }
    regBox(cabinet, 0, -0.34, 0.12, 21.75, 0.38, 10.22, regBrassMat, 0.08);
    regBox(cabinet, 0, -0.62, 0.14, 21.35, 0.26, 9.86, regIronMat, 0.06);

    // --- 2. Ornate stepped crimson-enamel lower housing + fluted brass corner pilasters ---
    const mainBody = regBox(cabinet, 0, 1.56, 0, 21.4, 3.55, 9.88, regEnamelMat, 0.26);
    mainBody.userData.enamel = true;
    // Multi-tiered Art-Deco stepped brass belt molding between till & sloped upper chest.
    regBox(cabinet, 0, 3.30, 0, 21.86, 0.28, 10.28, regBrassMat, 0.07);
    regBox(cabinet, 0, 3.50, -0.05, 21.48, 0.18, 9.96, regIronMat, 0.05);
    regBox(cabinet, 0, 3.64, -0.10, 21.15, 0.16, 9.65, regBrassMat, 0.05);

    // Sculpted chamfered brass corner pilasters with stepped caps & ornamental rivets.
    const cornerGroup = group(cabinet, 0, 0, 0);
    cornerGroup.userData.batchChildren = true;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        regPart(cornerGroup, new T.CylinderGeometry(0.42, 0.46, 3.62, 8), regBrassMat, sx * 10.52, 1.56, sz * 4.78);
        regPart(cornerGroup, new T.CylinderGeometry(0.54, 0.48, 0.28, 8), regBrassMat, sx * 10.52, -0.12, sz * 4.78);
        regPart(cornerGroup, new T.CylinderGeometry(0.52, 0.44, 0.26, 8), regBrassMat, sx * 10.52, 3.24, sz * 4.78);
      }
      // Recessed louvered cast-iron & brass ventilation grilles on both lower flanks.
      const flankX = sx * 10.74;
      regBox(cabinet, flankX, 1.58, 0.0, 0.24, 2.38, 6.95, regBrassMat, 0.05);
      regBox(cabinet, flankX + sx * 0.07, 1.58, 0.0, 0.16, 2.02, 6.45, regIronMat, 0.04);
      const louvers = group(cabinet, flankX + sx * 0.14, 1.58, 0);
      louvers.userData.batchChildren = true;
      for (let k = -3; k <= 3; k++) {
        const slat = regBox(louvers, 0, k * 0.24, 0, 0.12, 0.09, 5.95, regBrassMat, 0.02);
        slat.rotation.z = sx * 0.42;
      }
    }

    // --- 3. Sculpted tapered vintage chest housing (ExtrudeGeometry flush behind -0.76 rad keybank/scanner) ---
    const chestProfile = new T.Shape();
    chestProfile.moveTo(-4.62, 3.54);
    chestProfile.lineTo(4.52, 3.54);
    // Raked front backing plane parallel to keyboard/scanner (-0.76 rad), seated flush behind both panels.
    chestProfile.lineTo(2.34, 5.76);
    chestProfile.quadraticCurveTo(2.14, 5.84, 1.88, 5.84);
    chestProfile.lineTo(-3.92, 5.84);
    chestProfile.quadraticCurveTo(-4.48, 5.84, -4.62, 5.24);
    chestProfile.closePath();
    const chestGeo = new T.ExtrudeGeometry(chestProfile, {
      depth: 19.3,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.10,
      bevelSegments: 3,
    });
    chestGeo.translate(0, 0, -9.65);
    chestGeo.rotateY(-Math.PI / 2);
    scaleUVs(chestGeo, 0.16, 0.16);
    regPart(cabinet, chestGeo, regEnamelMat, 0, 0, 0);

    // Sculpted brass cheek moldings wrapping both sides of the tapered chest.
    const cheekProfile = new T.Shape();
    cheekProfile.moveTo(-4.52, 3.62);
    cheekProfile.lineTo(4.54, 3.62);
    cheekProfile.lineTo(2.42, 5.74);
    cheekProfile.lineTo(1.94, 5.76);
    cheekProfile.lineTo(-3.86, 5.76);
    cheekProfile.lineTo(-4.52, 5.18);
    cheekProfile.closePath();
    const cheekGeo = new T.ExtrudeGeometry(cheekProfile, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    cheekGeo.translate(0, 0, -0.11);
    cheekGeo.rotateY(-Math.PI / 2);
    scaleUVs(cheekGeo, 0.22, 0.22);
    for (const sx of [-1, 1]) {
      regPart(cabinet, cheekGeo, regBrassMat, sx * 9.88, 0, 0);
      // Recessed enamel inner panel on each side cheek + vertical brass decorative rib.
      regBox(cabinet, sx * 10.02, 4.64, -1.15, 0.10, 1.18, 5.25, regIronMat, 0.03);
      regBox(cabinet, sx * 10.06, 4.64, -1.15, 0.08, 0.22, 4.75, regBrassMat, 0.02);
    }
    // Top brass crown trim beading along the upper chest rim.
    regBox(cabinet, 0, 5.82, -0.95, 19.65, 0.14, 5.95, regBrassMat, 0.05);
    regBox(cabinet, 0, 5.86, -0.95, 18.85, 0.10, 5.25, regIronMat, 0.04);

    // --- 4. Classic mechanical side crank handle with turned walnut grip (right flank) ---
    const crank = group(cabinet, 10.04, 4.55, 0.65);
    // Cast-brass circular boss & notched gear ratchet flange bolted to the right cheek.
    const boss = regPart(crank, new T.CylinderGeometry(0.92, 1.02, 0.26, 20), regBrassMat, 0.08, 0, 0);
    boss.rotation.z = -Math.PI / 2;
    const ratchet = regPart(crank, new T.CylinderGeometry(0.68, 0.72, 0.28, 12), regIronMat, 0.24, 0, 0);
    ratchet.rotation.z = -Math.PI / 2;
    const hub = regPart(crank, new T.CylinderGeometry(0.42, 0.46, 0.42, 16), regBrassMat, 0.42, 0, 0);
    hub.rotation.z = -Math.PI / 2;
    // Sculpted crank arm sweeping upward and slightly forward (clear of milk bottles & Lane 06 sign).
    const armCurve = new T.CatmullRomCurve3([
      new T.Vector3(0.46, 0.0, 0.0),
      new T.Vector3(0.56, 0.55, 0.22),
      new T.Vector3(0.58, 1.12, 0.68),
      new T.Vector3(0.64, 1.48, 1.08),
    ]);
    regPart(crank, new T.TubeGeometry(armCurve, 14, 0.155, 10, false), regBrassMat, 0, 0, 0);
    const armCap = regPart(crank, new T.CylinderGeometry(0.24, 0.24, 0.24, 12), regBrassMat, 0.64, 1.48, 1.08);
    armCap.rotation.z = -Math.PI / 2;
    // Lathe-turned oiled walnut grip handle extending outward along +X.
    const gripProfile = [
      [0.00, 0.00], [0.16, 0.00], [0.16, 0.12], [0.24, 0.26],
      [0.31, 0.52], [0.33, 0.74], [0.29, 0.96], [0.22, 1.12],
      [0.18, 1.18], [0.00, 1.22],
    ].map(([r, y]) => new T.Vector2(r, y));
    const gripGeo = new T.LatheGeometry(gripProfile, 16);
    gripGeo.rotateZ(-Math.PI / 2);
    regPart(crank, gripGeo, regWoodMat, 0.74, 1.48, 1.08);
    // Brass ferrule collar & dome end-nut on the walnut grip.
    const ferrule = regPart(crank, new T.CylinderGeometry(0.21, 0.21, 0.14, 12), regBrassMat, 0.80, 1.48, 1.08);
    ferrule.rotation.z = -Math.PI / 2;
    const endNut = regPart(crank, new T.SphereGeometry(0.16, 10, 8), regBrassMat, 1.96, 1.48, 1.08);
    endNut.scale.x = 0.65;

    // --- 5. Dimensional front cash till drawer with forged curved brass pull & kick-strip ---
    regBox(cabinet, 0, 1.54, 4.96, 19.95, 2.98, 0.56, regIronMat, 0.14);
    regBox(cabinet, 0, 1.54, 5.60, 19.38, 2.42, 1.42, regEnamelMat, 0.16);
    // Recessed brass trim surround framing the drawer panel.
    regBox(cabinet, 0, 1.54, 6.28, 19.04, 2.12, 0.16, regBrassMat, 0.06);
    regBox(cabinet, 0, 1.54, 6.35, 18.62, 1.80, 0.12, regEnamelMat, 0.04);

    // Rich weathered enamel drawer-front plate with antique pinstriping & hand-wear around till pull.
    const drawer = texture(1536, 192, c => {
      const enamel = c.createLinearGradient(0, 0, 0, 192);
      for (const [t, color] of [[0, "#6d142a"], [0.14, "#c92b42"], [0.46, "#ae1f38"], [0.85, "#89162d"], [1, "#5c1022"]])
        enamel.addColorStop(t, color);
      c.fillStyle = enamel;
      c.fillRect(0, 0, 1536, 192);
      // Hammer-tone enamel micro-grain & subtle aged scuffing.
      for (let i = 0; i < 3200; i++) {
        c.fillStyle = i % 3 ? "rgba(255,212,186,0.08)" : "rgba(44,6,14,0.16)";
        c.fillRect(regRand() * 1536, regRand() * 192, 2 + regRand() * 8, 1 + regRand() * 2);
      }
      // Subtle warm polish wear halo around the center handle & keyhole.
      const wear = c.createRadialGradient(768, 96, 18, 768, 96, 280);
      wear.addColorStop(0, "rgba(255,196,132,0.22)");
      wear.addColorStop(0.55, "rgba(232,140,94,0.09)");
      wear.addColorStop(1, "rgba(232,140,94,0)");
      c.fillStyle = wear;
      c.fillRect(460, 0, 616, 192);
      // Recessed bevel shadows & double antique-brass Art-Deco filigree border.
      for (const [inset, width, color] of /** @type {const} */ ([[8, 5, "#f2c66d"], [17, 2, "#c88d3a"], [24, 1.5, "#420a16"]])) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.beginPath();
        c.roundRect(inset, inset, 1536 - 2 * inset, 192 - 2 * inset, 14);
        c.stroke();
      }
      for (const sign of [-1, 1]) {
        c.save();
        c.translate(768, 96);
        c.scale(sign, 1);
        for (let i = 0; i < 3; i++) {
          c.fillStyle = i === 0 ? "#f5cc74" : "#d89c46";
          c.fillRect(150 + i * 36, -42 + i * 11, 515 - i * 48, 3);
          c.fillRect(150 + i * 36, 40 - i * 11, 515 - i * 48, 2.5);
        }
        // Corner brass diamond medallions & slotted brass screw heads.
        polygon(c, "#f2c56c", [662, 0], [692, -16], [724, 0], [692, 16]);
        polygon(c, "#18474a", [676, 0], [692, -9], [708, 0], [692, 9]);
        polygon(c, "#ffe4a8", [686, 0], [692, -4], [698, 0], [692, 4]);
        for (const y of [-56, 56]) {
          c.beginPath(); c.arc(734, y, 8, 0, Math.PI * 2); c.fillStyle = "#e8b454"; c.fill();
          c.strokeStyle = "#5c2a1e"; c.lineWidth = 2; c.stroke();
          c.fillStyle = "#4d2219"; c.fillRect(728, y - 1.2, 12, 2.4);
        }
        c.restore();
      }
    });
    const facing = label(cabinet, 0, 1.54, 6.425, 18.45, 1.72, drawer.map);
    facing.material.roughness = 0.34;
    if (polish) facing.material.roughnessMap = polish;
    const rear = label(cabinet, 0, 1.54, -4.96, 19.6, 2.24, drawer.map);
    rear.rotation.y = Math.PI;

    // Ornate center brass handle escutcheon, mounting rosettes & sculpted curved forged pull bar.
    regBox(cabinet, 0, 1.84, 6.45, 6.35, 0.72, 0.14, regBrassMat, 0.06);
    for (const sx of [-2.55, 2.55]) {
      const rosette = regPart(cabinet, new T.CylinderGeometry(0.32, 0.38, 0.24, 12), regBrassMat, sx, 1.84, 6.56);
      rosette.rotation.x = Math.PI / 2;
      const cap = regPart(cabinet, new T.CylinderGeometry(0.14, 0.14, 0.28, 8), regIronMat, sx, 1.84, 6.60);
      cap.rotation.x = Math.PI / 2;
    }
    const pullCurve = new T.CatmullRomCurve3([
      new T.Vector3(-2.55, 1.84, 6.56),
      new T.Vector3(-2.36, 1.84, 6.98),
      new T.Vector3(-1.30, 1.84, 7.05),
      new T.Vector3(1.30, 1.84, 7.05),
      new T.Vector3(2.36, 1.84, 6.98),
      new T.Vector3(2.55, 1.84, 6.56),
    ]);
    regPart(cabinet, new T.TubeGeometry(pullCurve, 22, 0.13, 10, false), regBrassMat, 0, 0, 0);
    // Clean proud dark-iron knurled grip sleeve with twin brass collar rings (zero z-fighting).
    const pullGrip = regPart(cabinet, new T.CylinderGeometry(0.185, 0.185, 2.38, 14), regIronMat, 0, 1.84, 7.05);
    pullGrip.rotation.z = Math.PI / 2;
    for (const gx of [-1.22, 1.22]) {
      const collar = regPart(cabinet, new T.CylinderGeometry(0.21, 0.21, 0.14, 14), regBrassMat, gx, 1.84, 7.05);
      collar.rotation.z = Math.PI / 2;
    }
    // Recessed brass trim rails flanking the center handle.
    for (const sx of [-6.35, 6.35]) {
      regBox(cabinet, sx, 1.54, 6.46, 3.85, 0.24, 0.10, regBrassMat, 0.04);
      regBox(cabinet, sx, 1.54, 6.50, 3.45, 0.11, 0.08, regIronMat, 0.02);
    }
    // Sculpted brass keyhole escutcheon plate + lock cylinder.
    regBox(cabinet, 0, 0.98, 6.46, 1.24, 0.72, 0.12, regBrassMat, 0.08);
    const lockCyl = regPart(cabinet, new T.CylinderGeometry(0.32, 0.34, 0.20, 16), regBrassMat, 0, 0.98, 6.53);
    lockCyl.rotation.x = Math.PI / 2;
    regBox(cabinet, 0, 0.98, 6.64, 0.11, 0.36, 0.05, regIronMat);
    // Worn ribbed rubber/steel front kick-strip along the lower till apron.
    regBox(cabinet, 0, 0.34, 6.36, 19.15, 0.24, 0.16, regRubberMat, 0.04);
    regBox(cabinet, 0, 0.47, 6.38, 19.20, 0.07, 0.14, regBrassMat, 0.02);

    // --- 6. Sculpted hooded mechanical price display marquee (`checkout-price`) ---
    // Twin fluted cast-brass & enamel pedestal stanchions supporting the marquee hood.
    for (const sx of [-6.6, 0.6]) {
      regPart(cabinet, new T.CylinderGeometry(0.62, 0.74, 0.98, 12), regEnamelMat, sx, 6.08, -0.05);
      regPart(cabinet, new T.CylinderGeometry(0.84, 0.88, 0.22, 12), regBrassMat, sx, 5.82, -0.05);
      regPart(cabinet, new T.CylinderGeometry(0.76, 0.76, 0.20, 12), regBrassMat, sx, 6.38, -0.05);
    }
    regBox(cabinet, -3, 6.06, -0.05, 6.4, 0.58, 1.05, regIronMat, 0.10);

    // Sculpted crimson-enamel marquee hood with curved Art-Deco crown arch & brass crest.
    const hoodW = 13.0, hoodH = 4.55;
    regBox(cabinet, -3, 8.35, -0.08, hoodW, hoodH, 2.35, regEnamelMat, 0.24);
    // Stepped arched top crown cap + decorative brass market crest finial.
    regBox(cabinet, -3, 10.72, -0.04, 11.4, 0.38, 2.18, regBrassMat, 0.10);
    regBox(cabinet, -3, 10.98, -0.02, 7.6, 0.34, 1.85, regEnamelMat, 0.12);
    regBox(cabinet, -3, 11.18, 0.02, 5.2, 0.24, 1.48, regBrassMat, 0.08);
    // Small diamond crest emblem on crown center.
    const crest = regBox(cabinet, -3, 11.10, 0.80, 0.78, 0.78, 0.18, regBrassMat, 0.06);
    crest.rotation.z = Math.PI / 4;
    const crestCore = regBox(cabinet, -3, 11.10, 0.90, 0.44, 0.44, 0.12, regIronMat, 0.04);
    crestCore.rotation.z = Math.PI / 4;

    // Fluted brass side pilasters & stepped deep inner bezel framing the price display.
    for (const sx of [-9.48, 3.48]) {
      regPart(cabinet, new T.CylinderGeometry(0.38, 0.42, 4.66, 10), regBrassMat, sx, 8.35, 0.98);
      regPart(cabinet, new T.CylinderGeometry(0.50, 0.46, 0.28, 10), regBrassMat, sx, 10.62, 0.98);
      regPart(cabinet, new T.CylinderGeometry(0.50, 0.46, 0.28, 10), regBrassMat, sx, 6.08, 0.98);
    }
    // Overhanging upper hood brow & lower brass sill around the display window.
    regBox(cabinet, -3, 10.42, 1.18, 12.68, 0.42, 0.68, regBrassMat, 0.09);
    regBox(cabinet, -3, 6.28, 1.16, 12.68, 0.40, 0.62, regBrassMat, 0.09);
    // Inner recessed dark bezel ring.
    regBox(cabinet, -3, 8.35, 1.12, 12.14, 3.92, 0.36, regBrassMat, 0.12);
    regBox(cabinet, -3, 8.35, 1.24, 11.76, 3.54, 0.18, regIronMat, 0.06);

    // Rear vintage "Market" cherry plaque on the back of the marquee hood.
    const badge = texture(640, 196, c => {
      c.fillStyle = "#125854";
      c.fillRect(0, 0, 640, 196);
      for (const inset of [6, 14]) {
        c.strokeStyle = "#ffcd71";
        c.lineWidth = inset === 6 ? 5 : 2;
        c.beginPath();
        c.roundRect(inset, inset, 640 - 2 * inset, 196 - 2 * inset, 21);
        c.stroke();
      }
      print(c, "Market", 388, 138, 118, "#ffedbd");
      for (const x of [77, 136]) {
        c.strokeStyle = "#ffcf68";
        c.lineWidth = 8;
        c.beginPath();
        c.moveTo(112, 54);
        c.lineTo(x, 124);
        c.stroke();
        c.fillStyle = "#e73446";
        c.beginPath();
        c.arc(x, 124, 28, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#fff5bd";
        c.beginPath();
        c.arc(x - 10, 114, 6, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = "#7dcb83";
      c.beginPath();
      c.ellipse(138, 51, 31, 13, -0.3, 0, Math.PI * 2);
      c.fill();
    });
    label(cabinet, -3, 8.35, -1.27, 11.71, 3.58, badge.map).rotation.y = Math.PI;

    // Customer-facing split-flap price display mesh (aligned with checkout-final-sale at z = registerZ + 1.4).
    const face = texture(1024, 288, () => {});
    registerFace = { ctx: face.ctx, map: face.map, step: -1 };
    const display = label(cabinet, -3, 8.35, 1.35, 11.5, 3.31, face.map);
    display.material.emissiveMap = face.map;
    display.material.emissive.setHex(0xffe09a);
    display.material.emissiveIntensity = 0.58;
    display.material.roughness = 0.24;
    display.name = "checkout-price";

    // --- 7. Sculpted brass receipt dispenser hood with serrated tear-bar (at 5.4, 6.12, -2) ---
    const chuteHood = group(cabinet, 5.4, 5.82, -2.0);
    // Curved crimson & brass paper-roll housing sitting cleanly on the top chest deck.
    regBox(chuteHood, 0, 0.26, 0, 4.96, 0.56, 1.96, regEnamelMat, 0.12);
    const hoodBarrel = regPart(chuteHood, new T.CylinderGeometry(0.76, 0.76, 4.78, 16, 1, false, 0, Math.PI), regBrassMat, 0, 0.46, -0.18);
    hoodBarrel.rotation.z = Math.PI / 2;
    hoodBarrel.rotation.x = -Math.PI / 2;
    // End cheek plates + paper spindle feed knobs on left & right of dispenser hood.
    for (const sx of [-2.50, 2.50]) {
      regBox(chuteHood, sx, 0.38, -0.06, 0.20, 0.86, 1.80, regBrassMat, 0.06);
      const knob = regPart(chuteHood, new T.CylinderGeometry(0.26, 0.26, 0.28, 12), regIronMat, sx + Math.sign(sx) * 0.17, 0.48, -0.14);
      knob.rotation.z = Math.PI / 2;
    }
    // Recessed dark paper exit slot at exact receiptPath origin (y = 5.82 + 0.30 = 6.12).
    regBox(chuteHood, 0, 0.48, 0.02, 3.88, 0.18, 0.42, regIronMat, 0.03);
    // Serrated brass tear-bar along the front edge of the receipt slot!
    regBox(chuteHood, 0, 0.56, 0.38, 4.24, 0.16, 0.26, regBrassMat, 0.03);
    const teeth = group(chuteHood, 0, 0.66, 0.28);
    teeth.userData.batchChildren = true;
    const toothGeo = new T.ConeGeometry(0.11, 0.18, 4);
    for (let i = -8; i <= 8; i++) {
      const tooth = regPart(teeth, toothGeo, regBrassMat, i * 0.23, 0, 0);
      tooth.rotation.y = Math.PI / 4;
    }

    // --- 8. Cast-brass bell plinth & striker pivot post (aligned to lastCheckout.js bell at 5.4, 5.7, 0.9) ---
    const bellBase = group(cabinet, 5.4, 5.70, 0.9);
    regPart(bellBase, new T.CylinderGeometry(1.76, 1.94, 0.24, 24), regIronMat, 0, 0.02, 0);
    regPart(bellBase, new T.CylinderGeometry(1.68, 1.78, 0.12, 24), regBrassMat, 0, 0.12, 0);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      regPart(bellBase, new T.CylinderGeometry(0.09, 0.09, 0.16, 6), regBrassMat, Math.cos(a) * 1.78, 0.12, Math.sin(a) * 1.78);
    }
    // Cast-brass pivot stanchion grounding the mechanical bell striker at local (2.85, 1.2, 0).
    regPart(bellBase, new T.CylinderGeometry(0.24, 0.34, 0.20, 12), regBrassMat, 2.85, 0.08, 0);
    regPart(bellBase, new T.CylinderGeometry(0.11, 0.15, 1.15, 10), regIronMat, 2.85, 0.64, 0);
    const pivotCollar = regPart(bellBase, new T.CylinderGeometry(0.20, 0.20, 0.24, 12), regBrassMat, 2.85, 1.20, 0);
    pivotCollar.rotation.x = Math.PI / 2;

    // --- 9. Multi-tier stepped vintage register keybank (bakelite caps on brass stems & collars) ---
    const pad = group(cabinet, 3.35, 4.68, 3.72);
    pad.userData.batchChildren = true;
    pad.rotation.x = -0.76;
    // Recessed cast-iron keybed tray inside a beveled brushed-brass surround frame.
    regBox(pad, 0, 0, -0.02, 9.10, 3.16, 0.42, regBrassMat, 0.10);
    regBox(pad, 0, -0.04, 0.14, 8.62, 2.74, 0.22, regIronMat, 0.06);
    // Top vintage denomination rail plaque raised cleanly proud of the keybed & clear of all keys/bezel.
    const denomTex = texture(512, 64, c => {
      c.fillStyle = "#142f34";
      c.fillRect(0, 0, 512, 64);
      c.strokeStyle = "#e6b456";
      c.lineWidth = 4;
      c.strokeRect(3, 3, 506, 58);
      const tags = ["10¢", "25¢", "50¢", "$1", "NO SALE"];
      tags.forEach((txt, idx) => {
        const tx = 52 + idx * 102;
        if (idx > 0) {
          c.fillStyle = "#b88234";
          c.fillRect(idx * 102, 6, 3, 52);
        }
        print(c, txt, tx, 42, idx === 4 ? 22 : 28, "#ffebb8", "Georgia, serif");
      });
    });
    regBox(pad, 0, 1.28, 0.34, 8.56, 0.40, 0.20, regBrassMat, 0.04);
    label(pad, 0, 1.28, 0.448, 8.34, 0.34, denomTex.map);

    // Vintage round-beveled bakelite keycap atlas (serif digits 1-9 inside brass bezel rings).
    const keyAtlas = texture(512, 512, c => {
      const cells = [
        ["7", "#f7e5be", "#1c3338"], ["8", "#f7e5be", "#1c3338"], ["9", "#f7e5be", "#1c3338"],
        ["4", "#f7e5be", "#1c3338"], ["5", "#f7e5be", "#1c3338"], ["6", "#f7e5be", "#1c3338"],
        ["1", "#f7e5be", "#1c3338"], ["2", "#f7e5be", "#1c3338"], ["3", "#f7e5be", "#1c3338"],
      ];
      const cell = 512 / 3;
      cells.forEach(([glyph, bgCol, fgCol], idx) => {
        const col = idx % 3, row = Math.floor(idx / 3);
        const cx = (col + 0.5) * cell, cy = (row + 0.5) * cell;
        // Circular vintage bakelite face with antique brass ring & subtle finger-wear center.
        c.fillStyle = bgCol;
        c.beginPath(); c.arc(cx, cy, cell * 0.45, 0, Math.PI * 2); c.fill();
        const wear = c.createRadialGradient(cx, cy, 4, cx, cy, cell * 0.44);
        wear.addColorStop(0, "rgba(196,158,104,0.22)");
        wear.addColorStop(0.75, "rgba(255,250,235,0.06)");
        wear.addColorStop(1, "rgba(92,58,28,0.24)");
        c.fillStyle = wear;
        c.beginPath(); c.arc(cx, cy, cell * 0.44, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "#c9923a";
        c.lineWidth = 7;
        c.beginPath(); c.arc(cx, cy, cell * 0.41, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = "#3a4b4f";
        c.lineWidth = 2;
        c.beginPath(); c.arc(cx, cy, cell * 0.36, 0, Math.PI * 2); c.stroke();
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "bold 92px Georgia, serif";
        c.fillStyle = fgCol;
        c.fillText(glyph, cx, cy + 4);
      });
    });
    const keyLegendMat = new T.MeshStandardMaterial({
      map: keyAtlas.map,
      transparent: true,
      alphaTest: 0.35,
      roughness: 0.38,
    });
    const stemGeo = new T.CylinderGeometry(0.13, 0.15, 0.42, 10);
    stemGeo.rotateX(Math.PI / 2);
    const collarGeo = new T.CylinderGeometry(0.28, 0.32, 0.14, 12);
    collarGeo.rotateX(Math.PI / 2);
    const capRimGeo = new T.CylinderGeometry(0.42, 0.45, 0.16, 12);
    capRimGeo.rotateX(Math.PI / 2);
    const capTopGeo = new T.CylinderGeometry(0.38, 0.40, 0.18, 12);
    capTopGeo.rotateX(Math.PI / 2);

    // 3 stepped rows of round-octagonal mechanical keys on brass stems.
    for (let j = 0; j < 3; j++) {
      const tierZ = 0.56 - j * 0.08;
      const ky = 0.54 - j * 0.78;
      for (let i = 0; i < 3; i++) {
        const kx = -3.38 + i * 1.48;
        regPart(pad, collarGeo, regBrassMat, kx, ky, 0.24);
        regPart(pad, stemGeo, regBrassMat, kx, ky, tierZ - 0.18);
        regPart(pad, capRimGeo, regBrassMat, kx, ky, tierZ);
        regPart(pad, capTopGeo, regKeyIvoryMat, kx, ky, tierZ + 0.03);
        const legend = new T.PlaneGeometry(0.74, 0.74);
        const uv = legend.attributes.uv;
        for (let v = 0; v < uv.count; v++) uv.setXY(v, (i + uv.getX(v)) / 3, (2 - j + uv.getY(v)) / 3);
        mesh(pad, legend, keyLegendMat, kx, ky, tierZ + 0.125);
      }
    }

    // Two sculpted vintage mechanical function bars: muted brass "CLR" & deep enamel-teal "TOTAL".
    const fnAtlas = texture(512, 256, c => {
      // Left half: antique brass CLR key legend.
      c.fillStyle = "#e8b557";
      c.fillRect(0, 0, 256, 256);
      c.strokeStyle = "#7a4c1b";
      c.lineWidth = 10;
      c.strokeRect(10, 10, 236, 236);
      c.strokeStyle = "#fff0c2";
      c.lineWidth = 3;
      c.strokeRect(20, 20, 216, 216);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "bold 76px Georgia, serif";
      c.fillStyle = "#1b363c";
      c.fillText("CLR", 128, 128);
      // Right half: deep enamel-teal TOTAL key legend.
      c.fillStyle = "#1f6d69";
      c.fillRect(256, 0, 256, 256);
      c.strokeStyle = "#ecc064";
      c.lineWidth = 10;
      c.strokeRect(266, 10, 236, 236);
      c.strokeStyle = "#8cd2c6";
      c.lineWidth = 3;
      c.strokeRect(276, 20, 216, 216);
      c.font = "bold 62px Georgia, serif";
      c.fillStyle = "#fff1c6";
      c.fillText("TOTAL", 384, 118);
      polygon(c, "#f2c66d", [384, 166], [404, 184], [384, 202], [364, 184]);
    });
    const fnLegendMat = new T.MeshStandardMaterial({ map: fnAtlas.map, roughness: 0.38 });

    // CLR bar on twin brass stems.
    for (const sy of [-0.72, 0.26]) {
      regPart(pad, collarGeo, regBrassMat, 1.10, sy, 0.24);
      regPart(pad, stemGeo, regBrassMat, 1.10, sy, 0.34);
    }
    regBox(pad, 1.10, -0.24, 0.48, 1.38, 2.24, 0.26, regBrassMat, 0.08);
    regBox(pad, 1.10, -0.24, 0.56, 1.24, 2.10, 0.16, regKeyBrassMat, 0.06);
    const clrFace = new T.PlaneGeometry(1.12, 1.94);
    const clrUV = clrFace.attributes.uv;
    for (let v = 0; v < clrUV.count; v++) clrUV.setX(v, clrUV.getX(v) * 0.5);
    mesh(pad, clrFace, fnLegendMat, 1.10, -0.24, 0.648);

    // TOTAL bar on twin brass stems.
    for (const sy of [-0.72, 0.26]) {
      regPart(pad, collarGeo, regBrassMat, 2.98, sy, 0.24);
      regPart(pad, stemGeo, regBrassMat, 2.98, sy, 0.34);
    }
    regBox(pad, 2.98, -0.24, 0.48, 1.98, 2.24, 0.26, regBrassMat, 0.09);
    regBox(pad, 2.98, -0.24, 0.56, 1.82, 2.08, 0.16, regKeyTealMat, 0.07);
    const totFace = new T.PlaneGeometry(1.70, 1.94);
    const totUV = totFace.attributes.uv;
    for (let v = 0; v < totUV.count; v++) totUV.setX(v, 0.5 + totUV.getX(v) * 0.5);
    mesh(pad, totFace, fnLegendMat, 2.98, -0.24, 0.648);

    // --- 10. Integrated cast-metal optical scanner / scale unit (left side of raked chest) ---
    const scan = group(cabinet, -5.45, 4.68, 3.72);
    scan.rotation.x = -0.76;
    // Chamfered dark cast-iron chassis bolted inside a heavy brushed-brass flange bezel.
    regBox(scan, 0, 0, -0.02, 7.12, 3.16, 0.44, regIronMat, 0.12);
    regBox(scan, 0, 0, 0.18, 6.72, 2.78, 0.22, regBrassMat, 0.08);
    regBox(scan, 0, 0, 0.26, 6.32, 2.40, 0.14, regIronMat, 0.05);
    // Corner brass hex bolts anchoring the cast scanner bezel.
    for (const bx of [-3.22, 3.22]) {
      for (const by of [-1.26, 1.26]) {
        const bolt = regPart(scan, new T.CylinderGeometry(0.11, 0.11, 0.14, 6), regBrassMat, bx, by, 0.26);
        bolt.rotation.x = Math.PI / 2;
      }
    }
    // Authored smoked optical glass bed with brass reticle ticks, lens reflection & depth shading.
    const scanLens = texture(512, 256, c => {
      const bg = c.createRadialGradient(256, 128, 18, 256, 128, 290);
      bg.addColorStop(0, "#1c4a58");
      bg.addColorStop(0.58, "#102e38");
      bg.addColorStop(1, "#081820");
      c.fillStyle = bg;
      c.fillRect(0, 0, 512, 256);
      // Recessed optical mirror chamber walls.
      c.strokeStyle = "rgba(116,204,198,0.22)";
      c.lineWidth = 3;
      c.strokeRect(18, 18, 476, 220);
      c.strokeRect(42, 42, 428, 172);
      // Central optical bullseye & crosshairs.
      c.strokeStyle = "rgba(235,190,104,0.34)";
      c.lineWidth = 2;
      c.beginPath(); c.arc(256, 128, 56, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(256, 128, 86, 0, Math.PI * 2); c.stroke();
      // Fine brass scale tick marks along top & bottom edges.
      c.fillStyle = "rgba(240,196,112,0.52)";
      for (let i = 0; i <= 24; i++) {
        const tx = 44 + i * (424 / 24);
        const th = i % 4 === 0 ? 16 : 8;
        c.fillRect(tx - 1, 20, 2, th);
        c.fillRect(tx - 1, 236 - th, 2, th);
      }
      // Subtle ruby laser spill halo across center aperture.
      const laserGlow = c.createLinearGradient(0, 96, 0, 160);
      laserGlow.addColorStop(0, "rgba(255,68,54,0)");
      laserGlow.addColorStop(0.5, "rgba(255,72,56,0.34)");
      laserGlow.addColorStop(1, "rgba(255,68,54,0)");
      c.fillStyle = laserGlow;
      c.fillRect(28, 96, 456, 64);
      // Diagonal smoked-glass specular streak.
      polygon(c, "rgba(220,255,248,0.14)", [16, 16], [235, 16], [95, 240], [16, 240]);
      polygon(c, "rgba(220,255,248,0.08)", [268, 16], [312, 16], [172, 240], [128, 240]);
    });
    const lensPane = label(scan, 0, 0, 0.34, 6.08, 2.18, scanLens.map);
    lensPane.material.roughness = 0.14;
    lensPane.material.metalness = 0.18;
    // Recessed ruby-red optical laser emitter bar flanked by brass emitter caps.
    const laserMat = new T.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff3b30,
      emissiveIntensity: 1.5,
      roughness: 0.22,
    });
    regBox(scan, 0, 0, 0.39, 5.18, 0.12, 0.08, laserMat, 0.03);
    for (const ex of [-2.74, 2.74]) {
      regBox(scan, ex, 0, 0.39, 0.36, 0.34, 0.14, regBrassMat, 0.04);
    }
  }

  // * The scanner is the one piece of floor every fight is read against, so it has to separate
  // * from the four belts at a glance: a chunky ivory frame standing proud of the deck, smoky
  // * blue glass that is lighter than the charcoal tread, and a beam that flares with the read.
  function buildScanner(plateSize) {
    const frame = 0.92;
    const inset = plateSize - frame * 2 - 0.26;
    block(art, 0, 0.010, 0, plateSize, 0.020, plateSize, cream, 0.012, 0.41).receiveShadow = true;
    for (const side of [-1, 1]) {
      block(art, 0, 0.030, side * (laneHalf - frame / 2), plateSize, 0.060, frame, cream, 0.024, 0.44).receiveShadow = true;
      block(art, side * (laneHalf - frame / 2), 0.030, 0, frame, 0.060, plateSize - frame * 2, cream, 0.024, 0.44).receiveShadow = true;
    }
    const glass = texture(1024, 1024, ctx => {
      ctx.scale(2,2);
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
      // Recessed optical bed, with a brass index and fine registration lines.
      for(let i=0;i<4;i++){
        const shade=ctx.createLinearGradient(0,0,0,43);
        shade.addColorStop(0,"#08283ad9");shade.addColorStop(1,"#12334500");
        ctx.fillStyle=shade;ctx.fillRect(0,0,512,43);
        ctx.fillStyle="#b1f5e585";ctx.fillRect(22,22,62,3);ctx.fillRect(22,22,3,62);
        for(let j=-5;j<=5;j++)ctx.fillRect(255+j*14,12,2,j===0?15:6);
        ctx.fillStyle="#ffe2a9";ctx.fillRect(244,4,24,3);
        ctx.translate(512,0);ctx.rotate(Math.PI/2);
      }
    });
    const plate = label(art, 0, 0.034, 0, inset, inset, glass.map, true);
    plate.receiveShadow = true;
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

  function update(ms, reducedMotion) {
    town.update(ms, reducedMotion);
    train.update(ms, reducedMotion);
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
      town.dispose();
      train.dispose();
      textures.forEach(map => map.dispose());
    },
  };
}
