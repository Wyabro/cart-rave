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

  // Single customer-facing price display above a compact keypad and till.
  let registerFace = null;
  let displayUntil = 0;
  function drawRegisterFace(step) {
    const {ctx,map} = registerFace;
    ctx.fillStyle = "#08292b";
    ctx.fillRect(0,0,512,144);
    ctx.textAlign = "center";
    ctx.fillStyle = "#a0ffcf";
    ctx.font = "bold 42px monospace";
    if (step === -1) ctx.fillText(receipts[0],256,91,478);
    else {
      ctx.fillStyle = "#ffc963";
      ctx.fillText("TOTAL",85,85,137);
      ctx.fillStyle = "#acffdb";
      ctx.font = "bold 105px monospace";
      ctx.fillText("$"+(10+step%79)+".99",332,109,319);
    }
    polygon(ctx,"#ccfff813",[0,0],[285,0],[184,144],[0,144]);
    map.needsUpdate = true;
  }

  function buildRegister(z) {
    const cabinet = group(art,0,0,z);
    cabinet.name = "checkout-register";
    // One linear map for the brushed trim and fine wipe marks in the lacquer.
    const polish = detailed ? texture(128, 64, c => {
      // Keep the original brush spacing in half-resolution texels.
      c.scale(.5, .5);
      c.fillStyle = "#dedede";
      c.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 960; i++) {
        c.fillStyle = i % 3 ? "#ffffff55" : "#60483055";
        c.fillRect((i * 73.17) % 256, (i * 41.73) % 128, 4 + i % 51, 1);
      }
    }).map : null;
    if (polish) polish.colorSpace = T.NoColorSpace;
    function finishPart(part, roughness, metalness) {
      if (!polish) return part;
      const key = "register:" + part.material.color.getHex() + ":" + roughness + ":" + metalness;
      if (!materials.has(key)) {
        materials.set(key, new T.MeshStandardMaterial({
          color: part.material.color, map: part.material.map,
          roughnessMap: polish, roughness, metalness,
        }));
      }
      part.material = materials.get(key);
      return part;
    }
    // Leave the north footbridge open underneath and clear the inner rail.
    block(cabinet,0,-3.92,.16,21,7.74,9.28,INK,.7);
    finishPart(block(cabinet,0,1.5,0,21.6,4.5,10,RED,.72,.28), .31, .14).userData.enamel=true;
    finishPart(block(cabinet,0,3.42,0,21.8,.38,10.18,GOLD,.15,.29), .36, .62);
    // The drawer must sit above the deck line when seen across the belts.
    block(cabinet,0,1.64,5,19.9,2.95,.5,INK,.22);
    finishPart(block(cabinet,0,1.56,5.62,19.32,2.36,1.44,0xa41c36,.24,.32), .31, .14);
    finishPart(block(cabinet,0,1.6,6.34,18.84,1.93,.12,RED,.05,.3), .31, .14);
    const drawer=texture(1536,160,c=>{
      const enamel=c.createLinearGradient(0,0,0,160);
      for(const [t,color] of [[0,"#831d35"],[.12,"#ff6554"],[.33,"#e3393d"],[.86,"#b62039"],[1,"#731732"]])
        enamel.addColorStop(t,color);
      c.fillStyle=enamel;c.fillRect(0,0,1536,160);
      for(const inset of [7,14]){
        c.strokeStyle=inset===7?"#ffd481":"#f2a954";c.lineWidth=inset===7?3:1.6;
        c.beginPath();c.roundRect(inset,inset,1536-2*inset,160-2*inset,13);c.stroke();
      }
      for(const sign of [-1,1]){
        c.save();c.translate(768,83);c.scale(sign,1);
        for(let i=0;i<3;i++){
          c.fillStyle="#ffcf76";c.fillRect(94+i*33,7+i*10,570-i*48,3);
        }
        polygon(c,"#ffda86",[660,17],[686,7],[721,17],[686,27]);
        polygon(c,"#af2034",[678,17],[687,13],[697,17],[687,21]);
        for(const y of [-49,45]){
          c.beginPath();c.arc(734,y,7,0,Math.PI*2);c.fillStyle="#ffd587";c.fill();
          c.fillStyle="#793530";c.fillRect(730,y-1,8,2);
        }
        c.restore();
      }
    });
    const facing=label(cabinet,0,1.6,6.415,18.67,1.82,drawer.map);
    facing.material.roughness=.32;
    if (polish) facing.material.roughnessMap = polish;
    const rear = label(cabinet,0,1.54,-5.02,19.8,2.3,drawer.map);
    rear.rotation.y = Math.PI;
    const badge=texture(640,196,c=>{
      c.fillStyle="#125854";c.fillRect(0,0,640,196);
      for(const inset of [6,14]){
        c.strokeStyle="#ffcd71";c.lineWidth=inset===6?5:2;
        c.beginPath();c.roundRect(inset,inset,640-2*inset,196-2*inset,21);c.stroke();
      }
      print(c,"Market",388,138,118,"#ffedbd");
      for(const x of [77,136]){
        c.strokeStyle="#ffcf68";c.lineWidth=8;c.beginPath();
        c.moveTo(112,54);c.lineTo(x,124);c.stroke();
        c.fillStyle="#e73446";c.beginPath();c.arc(x,124,28,0,Math.PI*2);c.fill();
        c.fillStyle="#fff5bd";c.beginPath();c.arc(x-10,114,6,0,Math.PI*2);c.fill();
      }
      c.fillStyle="#7dcb83";c.beginPath();c.ellipse(138,51,31,13,-.3,0,Math.PI*2);c.fill();
    });
    label(cabinet,-3,8.35,-1.17,11.71,3.58,badge.map).rotation.y=Math.PI;
    finishPart(block(cabinet,0,2,6.45,5.9,.75,.26,GOLD,.13), .36, .62);
    block(cabinet,0,1.86,6.63,4.95,.35,.34,INK,.13);
    for(const x of [-6.4,6.4]) block(cabinet,x,1.73,6.45,3.6,.2,.09,INK,.04);
    finishPart(mesh(cabinet,new T.CylinderGeometry(.44,.44,.21,16),mat(GOLD),0,1.05,6.45), .36, .62).rotation.x=Math.PI/2;
    block(cabinet,0,1.05,6.59,.14,.48,.06,INK);
    finishPart(block(cabinet,0,4.4,-.86,19.6,2.6,7.4,RED,.7,.27), .31, .14);
    block(cabinet,-3,6,-.28,2,2,1.1,INK,.18);
    finishPart(block(cabinet,-3,8.35,0,12.7,4.5,2.3,RED,.6,.23), .31, .14);
    finishPart(block(cabinet,-3,8.35,1.13,12.14,3.94,.38,GOLD,.17,.32), .36, .62);
    const face=texture(512,144,()=>{});
    registerFace={ctx:face.ctx,map:face.map,step:-1};
    const display=label(cabinet,-3,8.35,1.35,11.5,3.31,face.map);
    display.material.emissiveMap=face.map;
    display.material.emissive.setHex(0x90ffdb);
    display.material.emissiveIntensity=.7;
    display.name="checkout-price";
    block(cabinet,5.4,5.89,-2,5,.58,1.4,cream,.2);
    block(cabinet,5.4,6.17,-2,3.94,.1,.54,INK);
    const pad=group(cabinet,3.4,4.48,3.98);
    pad.userData.batchChildren = true;
    pad.rotation.x=-.53;
    block(pad,0,0,0,8.76,3.58,.54,INK,.23);
    const digits=texture(384,384,c=>{
      for(let i=0;i<9;i++)print(c,String(i+1),64+i%3*128,99+Math.floor(i/3)*128,98,"#16383a","monospace");
    });
    const labels=new T.MeshBasicMaterial({map:digits.map,alphaTest:.4});
    for(let j=0;j<3;j++)for(let i=0;i<3;i++){
      const x=-3.36+i*1.5, y=1.08-j*1.08;
      finishPart(block(pad,x,y,.39,1.29,.88,.48,cream,.14,.39), .46, 0);
      const face=new T.PlaneGeometry(.91,.78);
      const uv=face.attributes.uv;
      for(let v=0;v<uv.count;v++)uv.setXY(v,(i+uv.getX(v))/3,(2-j+uv.getY(v))/3);
      mesh(pad,face,labels,x,y,.64);
    }
    finishPart(block(pad,1,0,.39,1.36,3.06,.48,GOLD,.2), .46, 0);
    finishPart(block(pad,3,0,.39,1.98,3.06,.48,TEAL,.2), .46, 0);
    // Tactile clear and enter marks on the two tall keys.
    for(const tilt of [-.78,.78]){
      block(pad,1,0,.642,.88,.135,.024,INK).rotation.z=tilt;
    }
    block(pad,2.68,-.15,.642,.66,.16,.024,cream).rotation.z=-.78;
    block(pad,3.16,.075,.642,1.29,.16,.024,cream).rotation.z=.86;
    const scan=group(cabinet,-5.45,4.5,3.98);
    scan.rotation.x=-.53;
    block(scan,0,0,0,6.95,3.5,.55,cream,.2);
    block(scan,0,0,.31,6.41,2.96,.2,INK,.1,.16);
    block(scan,0,0,.46,5.78,.18,.09,0xff493c).material.emissive.setHex(0xff493c);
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
