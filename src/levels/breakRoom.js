import { publicUrl } from "../utils/publicUrl.js";
import { staffParking } from "../progression/breakRoomDrive.js";
import { bananaGeometry, looseBanana } from "./displayBananas.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
// Employee room scenery only. All static hardware is batched by surface.
// Loose props, the player and navigation belong to the caller.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const ink = 0x202138;
const steel = 0xb4c2c8;
const cream = 0xffe8b0;
const coral = 0xfb5344;
const yellow = 0xffc346;
const mint = 0x58e1cc;

function paintMap(width, height, draw, linear = false) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Fixed speckle positions keep the same scuffs when reopening the room.
function speckle(ctx, w, h, count, length = 2, seedStart = 128) {
  let seed = seedStart;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 ? "#20152c22" : "#fff9da45";
    ctx.fillRect(rand()*w, rand()*h, 1 + rand()*length, 1 + rand()*1.7);
  }
}

function configureRepeat(map, rx, ry) {
  if (!map) return null;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  return map;
}

// Bake broad contact shadows and colored light into a single floor atlas.
// One drawing unit equals a metre. Grout and normal maps still repeat per four tiles.
function floorFinish(tile) {
  if (!tile) return null;
  const floor=paintMap(1536,1152,c=>{
    c.scale(96,96);
    c.translate(8,6);
    for(let z=-6;z<6;z+=4)for(let x=-8;x<8;x+=4)c.drawImage(tile.image,x,z,4,4);
    function wash(x,z,w,h,color) {
      c.save();
      c.translate(x,z);
      c.scale(w,h);
      const g=c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,color);
      g.addColorStop(1,color.slice(0,7)+"00");
      c.fillStyle=g;
      c.fillRect(-1,-1,2,2);
      c.restore();
    }
    for(const side of [-1,1]){
      c.fillStyle="#11203594";
      c.fillRect(side<0?-8:6,-6,2,12);
      for(let j=-6;j<6;j++)for(let i=0;i<2;i++){
        if((i+j)%2===0){
          c.fillStyle="#94dae733";
          c.fillRect(side*(6+i),j,side,1);
        }
      }
      c.fillStyle="#ffce7c99";
      c.fillRect(side*5.91,-6,.048,12);
      for(const z of [-4,-1,2,5])wash(side*7,z,2.25,4,"#0d1025f5");
      for(const x of [3.1,5.9])wash(side*x,-5.33,2.24,2.1,"#100d24ea");
    }
    for(const {x,z} of staffParking)wash(x,z,1.36,1.42,"#111228d9");
    c.globalCompositeOperation="screen";
    /** @type {Array<[number, number, string]>} */
    const pools=[
      [-6,1,"#ff6636"],[-5.8,-4,"#ff973b"],[0,-4,"#48d8ff"],
      [5.8,-4,"#ff3077"],[6,1,"#38aaff"],
    ];
    for(const [x,z,color] of pools){
      wash(x,z,2.3,3.9,color+"85");
      for(const dx of [-.52,.52])wash(x+dx,z+.8,.19,3,color+"53");
    }
    wash(0,1.7,3.6,4.6,"#89baff45");
  });
  tile.dispose();
  return floor;
}

function surfaceMaps(style) {
  if (style === "tiles") {
    const map = paintMap(1024, 1024, (ctx, w, h) => {
      ctx.fillStyle = "#3b3850";
      ctx.fillRect(0, 0, w, h);
      const shades = ["#47536b", "#626d7e", "#48546e", "#637080", "#626f83", "#45526a", "#697585", "#46506a"];
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const x = col * 256, y = row * 256;
          ctx.fillStyle = shades[(row * 3 + col) % shades.length];
          ctx.fillRect(x + 2, y + 2, 252, 252);
          // Subtle tile yellowing variation and chipped grout highlight.
          if ((row + col) % 3 === 0) {
            ctx.fillStyle = "#e8d29c1c";
            ctx.fillRect(x + 2, y + 2, 252, 252);
          }
          ctx.fillStyle = "#f4e5c338";
          ctx.fillRect(x + 3, y + 3, 250, 2);
          ctx.fillRect(x + 3, y + 3, 2, 250);
          ctx.fillStyle = "#26203824";
          ctx.fillRect(x + 3, y + 252, 250, 2);
          ctx.fillRect(x + 252, y + 3, 2, 250);
        }
      }
      // Damp coffee-ring stains.
      ctx.strokeStyle = "#4b2e2230";
      ctx.lineWidth = 4;
      for (const [cx, cy, r] of [[190, 220, 28], [670, 790, 22], [810, 310, 31]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Black heel and caster skid arcs along driving lanes.
      ctx.strokeStyle = "#211c3626";
      ctx.lineWidth = 5;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc(140 + i * 112, 180 + (i % 3) * 260, 175 + (i % 2) * 45, .12, 1.18);
        ctx.stroke();
      }
      speckle(ctx, w, h, 24000, 3, 128);
    });
    const roughnessMap = paintMap(512, 512, (ctx, w, h) => {
      // Waxed floor base (satin sheen) with matte scuffed paths and grout lines.
      ctx.fillStyle = "#888888";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#cfcfcf";
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(i * 128, 0, 3, h);
        ctx.fillRect(0, i * 128, w, 3);
      }
      // Subtle satin wax pools contrasting with matte scuffed arcs (no pinpoint specular glare).
      ctx.fillStyle = "#6c6c6c";
      for (const [cx, cy, r] of [[120, 130, 88], [380, 260, 96], [240, 410, 80]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#b4b4b4";
      ctx.lineWidth = 7;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(70 + i * 74, 90 + (i % 3) * 140, 110, .1, 1.15);
        ctx.stroke();
      }
    }, true);
    const normalMap = paintMap(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "rgb(128,128,255)";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const p = i * 128;
        ctx.fillStyle = "rgb(104,128,245)";
        ctx.fillRect(p, 0, 2, h);
        ctx.fillStyle = "rgb(152,128,245)";
        ctx.fillRect(p + 2, 0, 2, h);
        ctx.fillStyle = "rgb(128,104,245)";
        ctx.fillRect(0, p, w, 2);
        ctx.fillStyle = "rgb(128,152,245)";
        ctx.fillRect(0, p + 2, w, 2);
      }
    }, true);
    return {
      map: floorFinish(map),
      roughnessMap: configureRepeat(roughnessMap, 4, 3),
      normalMap: configureRepeat(normalMap, 4, 3),
    };
  }
  if (style === "paint") {
    const map = paintMap(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#f2f0f0";
      ctx.fillRect(0, 0, w, h);
      // Subtle painted cinderblock mortar grid.
      ctx.fillStyle = "#d9d6d855";
      for (let row = 0; row < 8; row++) {
        const y = row * 64;
        ctx.fillRect(0, y, w, 3);
        const offset = (row % 2) * 64;
        for (let x = offset; x < w; x += 128) ctx.fillRect(x, y, 3, 64);
      }
      // Subtle vertical scuff and tape-residue marks.
      ctx.fillStyle = "#c8c2ba38";
      ctx.fillRect(92, 148, 28, 12);
      ctx.fillRect(344, 276, 34, 10);
      speckle(ctx, w, h, 14200, 3, 256);
    });
    const roughnessMap = paintMap(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d0d0d0";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#e8e8e8";
      for (let row = 0; row < 8; row++) ctx.fillRect(0, row * 32, w, 2);
      ctx.fillStyle = "#a8a8a8";
      ctx.fillRect(46, 74, 16, 8);
      ctx.fillRect(172, 138, 18, 6);
    }, true);
    const normalMap = paintMap(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "rgb(128,128,255)";
      ctx.fillRect(0, 0, w, h);
      for (let row = 0; row < 8; row++) {
        const y = row * 32;
        ctx.fillStyle = "rgb(128,112,248)";
        ctx.fillRect(0, y, w, 2);
        const offset = (row % 2) * 32;
        for (let x = offset; x < w; x += 64) {
          ctx.fillStyle = "rgb(112,128,248)";
          ctx.fillRect(x, y, 2, 32);
        }
      }
    }, true);
    return {
      map: configureRepeat(map, 3, 2),
      roughnessMap: configureRepeat(roughnessMap, 3, 2),
      normalMap: configureRepeat(normalMap, 3, 2),
    };
  }
  if (style === "ceiling") {
    const map = paintMap(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#ecebe7";
      ctx.fillRect(0, 0, w, h);
      // Acoustic drop-ceiling pinhole speckle and a subtle water-stain ring.
      speckle(ctx, w, h, 16000, 2, 512);
      ctx.strokeStyle = "#8a7c6626";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(146, 164, 62, 0, Math.PI * 2);
      ctx.stroke();
    });
    const roughnessMap = paintMap(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#dedede";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#efefef";
      ctx.beginPath();
      ctx.arc(73, 82, 31, 0, Math.PI * 2);
      ctx.fill();
    }, true);
    return {
      map: configureRepeat(map, 6, 4),
      roughnessMap: configureRepeat(roughnessMap, 6, 4),
      normalMap: null,
    };
  }
  const map = paintMap(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#f4f2f3";
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 3100, 22, 384);
  });
  return { map: configureRepeat(map, 1, 1), roughnessMap: null, normalMap: null };
}

function type(ctx, text, x, y, size, color, maxWidth) {
  ctx.fillStyle = color;
  ctx.font = `900 ${size}px "Russo One", "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text,x,y,maxWidth);
}

function makeKit() {
  const paint = surfaceMaps("paint");
  const metal = surfaceMaps("metal");
  const tiles = surfaceMaps("tiles");
  const acoustic = surfaceMaps("ceiling");
  const surfaces = {
    paint: new THREE.MeshStandardMaterial({
      map: paint.map, roughnessMap: paint.roughnessMap, normalMap: paint.normalMap,
      normalScale: new THREE.Vector2(.32, .32), vertexColors: true, roughness: .84,
    }),
    metal: new THREE.MeshStandardMaterial({ map: metal.map, vertexColors: true, roughness: .42, metalness: .24 }),
    lamp: new THREE.MeshBasicMaterial({ map: metal.map, vertexColors: true }),
    tiles: new THREE.MeshStandardMaterial({
      map: tiles.map, roughnessMap: tiles.roughnessMap, normalMap: tiles.normalMap,
      normalScale: new THREE.Vector2(.28, .28), vertexColors: true, roughness: .78,
    }),
    ceiling: new THREE.MeshStandardMaterial({
      map: acoustic.map, roughnessMap: acoustic.roughnessMap, vertexColors: true, roughness: .9,
    }),
  };

  function group(parent,x=0,y=0,z=0,turn=0) {
    const g = new THREE.Group();
    g.position.set(x,y,z);
    g.rotation.y = turn;
    parent.add(g);
    return g;
  }

  function piece(parent, geo, color, x,y,z, surface) {
    const mesh = new THREE.Mesh(geo,surfaces[surface]);
    mesh.position.set(x,y,z);
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i=0;i<colors.length;i+=3) rgb.toArray(colors,i);
    geo.setAttribute("color", new THREE.BufferAttribute(colors,3));
    parent.add(mesh);
    return mesh;
  }

  function box(parent,color,x,y,z,w,h,d,r=0,surface="metal") {
    const geo = r ? new RoundedBoxGeometry(w,h,d,1,r) : new THREE.BoxGeometry(w,h,d);
    return piece(parent,geo,color,x,y,z,surface);
  }
  function drum(parent,color,x,y,z,r,h,side=false) {
    const mesh = piece(parent,new THREE.CylinderGeometry(r,r,h,24),color,x,y,z,"metal");
    if (side) mesh.rotation.x = Math.PI/2;
    return mesh;
  }
  function decal(parent,x,y,z,w,h,draw,lit=false,resolution=512) {
    const map = paintMap(resolution, Math.max(48,Math.round(resolution*h/w)), (c,u,v) => {
      c.save();
      c.scale(resolution/512,resolution/512);
      draw(c,512,v*512/resolution);
      c.restore();
      speckle(c,u,v,Math.round(u*v/64));
    });
    const mat = lit ? new THREE.MeshBasicMaterial({map,transparent:true})
      : new THREE.MeshStandardMaterial({map,transparent:true,roughness:.84});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function label(parent,x,y,z,w,h,bg,fg,text,lit=false) {
    return decal(parent,x,y,z,w,h,(c,u,v)=>{
      c.fillStyle = bg;
      c.fillRect(0,0,u,v);
      type(c,text,u/2,v*.53,v*.73,fg,u*.91);
    },lit);
  }
  function shadow(parent,x,z,w,d) {
    const m = decal(parent,x,.005,z,w,d,(c,u,v)=>{
      c.translate(u/2,v/2);
      c.scale(u/2,v/2);
      const grad = c.createRadialGradient(0,0,0,0,0,1);
      grad.addColorStop(0,"#110d21ef");
      grad.addColorStop(.62,"#110d21a0");
      grad.addColorStop(1,"#110d2100");
      c.fillStyle=grad;
      c.fillRect(-1,-1,2,2);
    },true);
    m.rotation.x = -Math.PI/2;
    m.material.depthWrite=false;
  }
  function batch(root) {
    const batches = new Map();
    root.updateWorldMatrix(true,true);
    const local = root.matrixWorld.clone().invert();
    root.traverse(mesh => {
      if (!mesh.material?.vertexColors) return;
      const raw = mesh.geometry;
      const geometry = raw.index ? raw.toNonIndexed() : raw;
      if (raw.index) raw.dispose();
      geometry.applyMatrix4(mesh.matrixWorld).applyMatrix4(local);
      if (!batches.has(mesh.material)) batches.set(mesh.material,[]);
      batches.get(mesh.material).push({mesh,geometry});
    });
    for (const [material,entries] of batches) {
      const combined = mergeGeometries(entries.map(e => e.geometry));
      root.add(new THREE.Mesh(combined, material));
      for (const {mesh,geometry} of entries) {
        mesh.removeFromParent();
        geometry.dispose();
      }
    }
  }
  function glowPool(parent, x, z, w, d, color) {
    const m = decal(parent, x, .007, z, w, d, (c, u, v) => {
      c.translate(u / 2, v / 2);
      c.scale(u / 2, v / 2);
      const grad = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, `${color}22`);
      grad.addColorStop(.6, `${color}0c`);
      grad.addColorStop(1, `${color}00`);
      c.fillStyle = grad;
      c.fillRect(-1, -1, 2, 2);
    }, true);
    m.rotation.x = -Math.PI / 2;
    m.material.depthWrite = false;
  }
  return {group,box,drum,decal,label,shadow,glowPool,batch};
}

// Open the front wall for the menu camera. The window is an actual opening.
function buildShell(root,ceiling,kit,progress) {
  const {group,box,label,decal,shadow,glowPool} = kit;
  box(root,0xffffff,0,-.08,0,16,.16,12,0,"tiles");
  const wall = (g,x,w) => {
    box(g,0x778698,x,2.67,-.08,w,5.34,.16,0,"paint");
    box(g,0x1b4054,x,.75,.01,w,1.5,.04,0,"paint");
    // Scuffed rubber cove baseboard with top lip and bumper-height scuff strip.
    box(g,ink,x,.11,.05,w,.22,.08);
    box(g,0x171828,x,.23,.035,w,.03,.09);
    box(g,0x255960,x,.42,.032,w,.09,.012,0,"paint");
    box(g,0x25434d,x,1.5,.06,w,.1,.09);
    box(g,0x156073,x,3.72,.012,w,.21,.025,0,"paint");
    box(g,0xf29459,x,3.91,.012,w,.083,.025,0,"paint");
    box(g,ink,x,5.14,.055,w,.22,.13);
    // Dark matte cutaway wall-cap trim at y = 5.34 m (always visible outside ceiling group).
    box(g,0x141320,x,5.36,-.08,w+.04,.08,.26,0,"paint");
    for(let i=-w/2+.36;i<w/2;i+=.72) box(g,0x265760,x+i,.77,.035,.012,1.32,.012);
  };
  const back = group(root,0,0,-6);
  for(const sign of [-1,1]) {
    wall(back,sign*4.91,6.18);
    wall(group(root,8*sign,0,0,-sign*Math.PI/2),0,12);
    for(const x of [1.89,4.57,7.7]) {
      box(back,0x45636a,x*sign,2.51,.06,.06,4.96,.06);
      for(const y of [.45,2.35,4.38]) box(back,steel,x*sign,y,.1,.11,.08,.055);
    }
    for (let i=0;i<10;i++) box(root,0xe2af62,sign*6.33,.006,-4.27+i,.07,.01,.55,0,"paint");
    for (const x of [3.1,5.9]) shadow(root,x*sign,-5.33,3.3,2.42);
  }
  box(back,0x141320,0,5.36,-.08,3.7,.08,.26,0,"paint");
  // Subtle floor reflection pools under practical light sources.
  glowPool(root,0,-4.45,4.6,2.8,"#62cbff");
  glowPool(root,5.9,-4.35,3.2,2.6,"#ff4572");
  glowPool(root,-5.9,-4.35,3.0,2.4,"#f97f50");
  box(back,0x1b4054,0,.54,-.08,3.64,1.08,.16,0,"paint");
  box(back,ink,0,.11,.05,3.64,.22,.08);
  box(back,0x22434c,0,4.41,-.08,3.64,1.86,.16,0,"paint");
  for(const x of [-1.82,1.82]) box(back,ink,x,2.3,.015,.12,2.57,.23);
  for(const y of [1.09,3.48]) box(back,ink,0,y,.02,3.75,.14,.23);
  box(back,0xc5cbbe,0,1.08,.13,3.98,.1,.45,.028);
  // Two little succulents in repurposed tins sit clear of the passing train.
  for(const x of [-1.48,1.42]){
    const pot=group(back,x,1.14,.19);
    kit.drum(pot,x<0?coral:mint,0,.14,0,.148,.28);
    for(const y of [.018,.27])kit.drum(pot,steel,0,y,0,.158,.034);
    for(let j=-2;j<=2;j++){
      const leaf=group(pot,0,.26,0,j*.42);
      leaf.rotation.z=j*.52;
      box(leaf,j%2?0x49ae79:0x9cd960,0,.17,0,.094,.37,.094,.046);
    }
  }
  for (let i=0;i<4;i++) {
    const slat=box(back,0x6e8c9e,0,3.37-i*.092,.13,3.55,.045,.16);
    slat.rotation.x=.47;
    slat.rotation.z=.025;
  }
  box(back,ink,0,3.97,.53,3.88,.64,.18,.05);
  label(back,0,3.96,.63,3.67,.465,"#ffd752","#222236","EMPLOYEES ONLY",true);
  for (const [idx, x] of [-5.1,0,5.1].entries()) {
    for(const dx of [-1.56,1.56])box(ceiling,steel,x+dx,5.12,-3.96,.054,.37,.076);
    box(ceiling,ink,x,4.95,-3.96,3.85,.22,.84,.04);
    // Recessed aluminum louver fins across each fluorescent troffer.
    for (let f = -1.5; f <= 1.5; f += .5) box(ceiling,steel,x+f,4.83,-3.96,.03,.07,.76);
    const tubeTint = idx === 0 ? 0xf7f2c8 : 0xcffefb;
    for (const z of [-4.12,-3.81]) box(ceiling,tubeTint,x,4.795,z,3.55,.105,.14,.03,"lamp");
  }
  // Cover the camera rail beyond the open front, including portrait at the near wall.
  box(ceiling,0x75818a,0,5.36,0,16,.12,12,0,"ceiling");
  box(ceiling,0x43515e,0,5.36,12,26,.12,12,0,"ceiling");
  for(let i=-7;i<=7;i++) box(ceiling,0x43515e,i,5.29,0,.024,.041,12);
  for(let i=-5;i<=5;i++) box(ceiling,0x43515e,0,5.27,i,16,.025,.024);
  // The rubber mat and brass floor lettering are flush with the driving surface.
  box(root,0x243645,0,.009,-4.95,3.6,.018,1.36,.008,"paint");
  const floorText = label(root,0,.022,-4.95,3.45,.78,"#253744","#ecbc66","WHEELS ONLY");
  floorText.rotation.x=-Math.PI/2;
  // Deadpan corporate safety sign raised cleanly beside the Punch Clock (clear of clock & stripe).
  decal(back,-7.38,3.12,.03,.88,1.06,(c,u,v)=>{
    c.fillStyle="#f7eed6"; c.fillRect(0,0,u,v);
    c.strokeStyle="#232238"; c.lineWidth=14; c.strokeRect(10,10,u-20,v-20);
    c.fillStyle="#c93a32"; c.fillRect(18,18,u-36,86);
    type(c,"SAFETY FIRST",u/2,62,42,"#fff2d6",u-54);
    type(c,"DAYS WITHOUT A",u/2,162,36,"#232238",u-54);
    type(c,"BANANA INCIDENT",u/2,216,36,"#232238",u-54);
    c.fillStyle="#ffffff"; c.fillRect(96,262,u-192,232);
    c.strokeStyle="#43515e"; c.lineWidth=6; c.strokeRect(96,262,u-192,232);
    if(progress.dennisMissing) type(c,"31",u/2+18,384,168,"#2322381c",200);
    type(c,progress.dennisMissing?"0":"31",u/2,386,184,"#b82936",220);
    type(c,"KEEP FLOORS DRY",u/2,556,30,"#495266",u-54);
  });
  const left=group(root,-7.94,0,5.15,Math.PI/2);
  decal(left,0,2.43,.03,1.42,1.8,(c,u,v)=>{
    c.fillStyle="#f8dea6"; c.fillRect(0,0,u,v);
    c.fillStyle="#bf4941"; c.fillRect(14,14,u-28,v-28);
    type(c,"DREAM BIG.",u/2,80,70,"#ffe7ab",u-53);
    c.fillStyle="#ffc737"; c.beginPath(); c.arc(256,267,135,0,Math.PI*2); c.fill();
    c.fillStyle="#23404b";
    c.beginPath(); c.moveTo(14,370); c.lineTo(180,230); c.lineTo(294,354);
    c.lineTo(396,275); c.lineTo(498,365); c.lineTo(498,v-14); c.lineTo(14,v-14); c.fill();
    type(c,"DURING YOUR",u/2,442,60,"#fff1d5",u-54);
    type(c,"UNPAID BREAK.",u/2,517,60,"#fff1d5",u-49);
  }).rotation.z=-.054;
  // Employee of the Month frame on the left wall toward the back corner.
  const eotm=group(root,-7.08,1.49,-2.35,Math.PI/2-.58);
  if(progress.completed>=2 && !(progress.champion && progress.secretWin)) {
    // Use the Scene 4 render without loading the cinematic cast into Free Drive.
    box(eotm,0x8f6b32,0,2.48,.08,1.76,1.21,.06,.02);
    const map=typeof document==="undefined"?null:new THREE.TextureLoader().load(publicUrl("cinematics/gary-dennis.webp"));
    if(map) { map.colorSpace=THREE.SRGBColorSpace; map.anisotropy=4; }
    const print=new THREE.Mesh(new THREE.PlaneGeometry(1.64,1.093),new THREE.MeshBasicMaterial({map}));
    print.name="Gary and Dennis";
    print.position.set(0,2.48,.115);
    eotm.add(print);
  } else {
    box(eotm,0x8f6b32,0,2.48,.035,1.22,1.52,.06,.02);
    decal(eotm,0,2.48,.072,1.08,1.38,(c,u,v)=>{
      c.fillStyle="#f6e7c4"; c.fillRect(0,0,u,v);
      c.fillStyle="#2a3548"; c.fillRect(18,18,u-36,92);
      type(c,"EMPLOYEE OF",u/2,48,34,"#ffd764",u-54);
      type(c,"THE MONTH",u/2,86,34,"#ffd764",u-54);
      c.fillStyle="#d8cfb8"; c.fillRect(58,134,u-116,320);
      if (progress.champion && progress.secretWin) {
        c.fillStyle="#265466"; c.fillRect(74,150,u-148,288);
        type(c,"★",u/2,296,112,"#75ffe6",u-170);
        type(c,cupPlayerName(),u/2,520,44,"#222236",u-54);
      } else {
        c.fillStyle="#526a50"; c.fillRect(74,150,u-148,288);
        c.fillStyle="#ffd447"; c.beginPath(); c.arc(u/2,294,76,0,Math.PI*2); c.fill();
        c.fillStyle="#222236"; c.fillRect(u/2-46,274,92,24);
        type(c,"GARY (ACTING)",u/2,520,38,"#222236",u-54);
      }
      type(c,"6 MONTHS RUNNING",u/2,576,26,"#6c5b48",u-54);
    });
  }
  const memo=group(root,7.94,0,-2.73,-Math.PI/2);
  box(memo,0x754634,0,2.24,.041,2.55,2.11,.095,.045,"paint");
  box(memo,0xbf8855,0,2.24,.105,2.42,1.99,.052,0,"paint");
  label(memo,0,2.98,.15,2.19,.34,"#353047","#ffe4ac","CUSTOMER FEEDBACK");
  if(!progress.complaints){
    for(let i=0;i<3;i++){
      const card=group(memo,(i-1)*.69,2.19-i*.12,.145);
      card.rotation.z=[.12,-.09,.21][i];
      box(card,[cream,mint,yellow][i],0,0,0,.55,.71,.01,0,"paint");
      for(let j=0;j<4;j++)box(card,0x604359,0,.14-j*.09,.009,j===3?.22:.39,.023,.005);
      box(card,coral,0,.3,.018,.07,.079,.035,.016);
    }
  }
  for(const x of [-.94,0,.94]){
    box(memo,steel,x,2.577,.154,.153,.067,.022);
    box(memo,coral,x,2.61,.17,.062,.077,.05);
  }
  for (let i=0;i<Math.min(progress.complaints,10);i++){
    const paper=group(memo,-.69+(i%3)*.68,2.38-(i%2)*.56-i*.026,.166+i*.014);
    paper.rotation.z=Math.sin(i*2.1+.3)*.22;
    box(paper,cream,0,0,0,.72,.83,.012,0,"paint");
    label(paper,0,.20,.01,.65,.18,"#ae243c","#fff0e5","COMPLAINT");
    for(let j=0;j<4;j++) box(paper,ink,-.033,-.024-j*.077,.01,.49,.019,.006);
    box(paper,coral,0,.36,.024,.076,.07,.05,.018);
  }
  if(progress.complaints) label(memo,0,1.41,.34,1.81,.27,"#ffe2b8","#9e2440",`${progress.complaints} FILED BY KAREN`);
}

// Trace the top and bottom of each ring of the display mesh in poster space.
function drawMissingFruit(c){
  const fruit=bananaGeometry(0xffce17,true),p=fruit.attributes.position,uv=fruit.attributes.uv;
  const rings=[];
  for(let i=0;i<p.count;i++){
    if(uv.getX(i)===0)rings.push({x:-p.getX(i)*424,lo:Infinity,hi:-Infinity});
    const r=rings.at(-1),y=-p.getY(i)*424;
    r.lo=Math.min(r.lo,y);r.hi=Math.max(r.hi,y);
  }
  fruit.dispose();
  c.save();c.translate(254,436);c.rotate(-.22);
  c.beginPath();
  for(const r of rings)c.lineTo(r.x,r.lo);
  for(const r of rings.reverse())c.lineTo(r.x,r.hi);
  c.closePath();c.strokeStyle="#53271e";c.lineWidth=16;c.lineJoin="round";c.stroke();
  c.clip();c.fillStyle="#ffbf15";c.fillRect(-210,-160,420,320);
  c.fillStyle="#70311a";c.fillRect(164,-160,46,320);c.fillRect(-210,-160,44,320);
  c.strokeStyle="#ffe977";c.lineWidth=9;c.beginPath();
  for(const r of rings)if(Math.abs(r.x)<128)c.lineTo(r.x,r.lo+.31*(r.hi-r.lo));
  c.stroke();c.restore();
}

function staffCorner(root,kit,p) {
  const {group,box,label,decal}=kit;
  for(const {id,x,z} of staffParking) {
    const space=group(root,x,0,z);
    const paint=id==="kevin"?0xffcf51:id==="wayne"?0xf88b5e:0xeb6583;
    for(const side of [-1,1]) {
      box(space,paint,side*.84,.025,0,.046,.012,1.88,0,"paint");
      box(space,paint,side*.66,.025,-.94,.4,.012,.05,0,"paint");
    }
    const tag=label(space,0,.035,.96,1.72,.39,"#2a2438","#fff1c8",id.toUpperCase(),true);
    tag.rotation.x=-Math.PI/2;
    tag.name=id+" parking";
  }

  const fridge=group(root,-7.08,0,-2.35,Math.PI/2-.58);
  fridge.name="Staff fridge";
  box(fridge,ink,0,1.62,-.37,1.92,3.24,.45,.09);
  box(fridge,0xa7e6ea,0,1.59,-.12,1.69,2.91,.07,.02,"lamp");
  for(const side of [-1,1])box(fridge,cream,side*.91,1.63,.15,.105,3.21,.85,.04);
  for(const y of [.17,.94,1.88,2.87,3.23])box(fridge,cream,0,y,.15,1.91,.109,.9,.025);
  box(fridge,0x7e243c,0,3.05,.53,1.79,.3,.1,.018);
  for(let i=-6;i<=6;i++) box(fridge,ink,i*.116,3.055,.595,.045,.16,.026);
  for(let i=0;i<5;i++){
    const x=-.63+.31*i;
    box(fridge,i%2?mint:yellow,x,.52,.18,.253,.57,.38,.025);
    box(fridge,cream,x,.54,.18,.27,.18,.39);
  }
  if (!p.dennisMissing) {
    const fruit=looseBanana(true);
    fruit.name="Dennis";
    fruit.position.set(0,2.28,.36);
    fruit.rotation.y=-.2;
    fruit.scale.setScalar(1.54);
    fridge.add(fruit);
    label(fridge,0,1.885,.615,1.75,.25,"#183b54","#ffdd87","STAFF REFRESHMENTS",true);
  }
  if(p.garyDefeated) {
    const milk=group(fridge,0,1,.24,-.08);
    milk.name="Sunglasses milk";
    box(milk,cream,0,.34,0,.59,.68,.435,.015);
    box(milk,0x358aaf,0,.15,0,.599,.18,.445);
    for(const side of [-1,1]) {
      box(milk,0x368baf,0,.74,side*.116,.585,.042,.295).rotation.x=side*.58;
      box(milk,ink,.145*side,.472,.239,.252,.16,.04,.033);
      box(milk,mint,.145*side-.05,.502,.263,.063,.033,.01);
    }
    box(milk,ink,0,.51,.245,.58,.052,.035);
    box(milk,cream,0,.839,0,.585,.052,.05);
    for(let i=0;i<4;i++)box(fridge,ink,.78-i*.1,2.77-i*.16,.622,.03,.22,.02).rotation.z=i%2?.41:-.68;
  }
  // The fridge door slides down. Keep it separate from the static room batch.
  const door=decal(fridge,0,1.45,.631,1.72,2.8,(c,w,h)=>{
    c.fillStyle="#16606d";c.fillRect(0,0,w,h);
    c.fillStyle="#17364b";c.fillRect(16,16,w-32,h-32);
    c.fillStyle="#eddcb9";c.fillRect(32,32,w-64,h-64);
    c.fillStyle="#c73a42";c.fillRect(48,65,w-96,99);
    type(c,p.garyDefeated?"MISSING":"LUNCH",w/2,117,73,"#fff7db",w-114);
    type(c,p.garyDefeated?"DENNIS":"STAFF ONLY",w/2,234,64,"#232238",w-106);
    if(p.garyDefeated) {
      drawMissingFruit(c);
      type(c,"HAVE YOU SEEN ME?",w/2,627,39,"#832226",w-90);
    }
    for(let i=0;i<5;i++){
      c.fillStyle="#294359";c.fillRect(85,692+i*16,335,6);
    }
  },false,p.garyDefeated?1536:512);
  door.name="Fridge door";
  return door;
}

// A continuous service counter canopy frames the four stations. Keep its
// returns behind the driving limits and leave the cart return window open.
function serviceBays(root,kit) {
  const {group,box}=kit;
  const rail=group(root,0,0,-6);
  rail.name="Service bays";
  for(const side of [-1,1]){
    const wing=group(rail,side*4.94,0,0);
    box(wing,0x15233d,0,4.06,.43,6.12,.88,1.38,.12);
    const flank=group(root,side*8,0,0,-side*Math.PI/2);
    box(flank,0x14253d,0,4.32,.17,12,.61,.79,.08);
    const accent=side<0 ? 0xff9961 : 0x59e9ed;
    for(const [panel,length,y,z] of [[wing,6.02,4.06,1.13],[flank,11.94,4.32,.57]]){
      box(panel,0x245060,0,y,z,length,.48,.1,.045);
      for(const sign of [-1,1]){
        box(panel,steel,0,y+sign*.229,z+.052,length,.044,.055);
        box(panel,accent,0,y+sign*.136,z+.061,length,.048,.04,0,"lamp");
      }
      box(panel,0xffefcb,0,y-.31,z-.11,length,.06,.08,0,"lamp");
    }
    // Punched grille inserts and porcelain indicator lamps.
    for(const x of [3.12,5.91]){
      const vent=group(rail,side*x,4.06,1.21);
      box(vent,ink,0,0,0,1.52,.42,.09,.035);
      for(let i=-6;i<=6;i++)box(vent,0x486071,i*.104,0,.061,.044,.29,.042).rotation.z=-.28;
      for(const dx of [-.87,.87])box(vent,cream,dx,0,0,.073,.18,.052,.02,"lamp");
      const hood=group(rail,side*x,3.63,.7);
      box(hood,0x385668,0,0,0,2.16,.23,1.18,.105);
      box(hood,ink,0,-.09,.35,1.94,.11,.65,.05);
      box(hood,0xfff0c8,0,-.145,.38,1.76,.048,.48,.018,"lamp");
    }
    for(const x of [1.97,4.52,7.63]){
      const post=group(rail,side*x,0,.23);
      box(post,steel,0,3.32,.08,.38,.57,.61,.055);
      box(post,accent,0,1.96,.28,.059,2.15,.035,0,"lamp");
      for(let i=0;i<3;i++){
        box(post,ink,0,3.17+i*.124,.393,.27,.055,.024);
        box(post,yellow,0,.27+i*.13,.41,.22,.05,.026).rotation.z=-.36;
      }
      box(post,ink,0,1.86,0,.29,3.72,.55,.05);
      box(post,0x324857,0,.41,.09,.4,.82,.62,.055);
    }
  }
  for(const y of [3.58,4.36])box(rail,0xffce60,0,y,.612,3.72,.045,.04,0,"lamp");
  for(const x of [-1.82,1.82]){
    box(rail,steel,x,2.22,.18,.093,2.41,.17,.04);
    box(rail,0x76efff,x,2.24,.275,.034,2.25,.033,0,"lamp");
  }
  for(const side of [-1,1]){
    const cabinet=group(root,side*7.24,0,side<0?3.3:4.08,-side*Math.PI/2);
    box(cabinet,ink,0,.13,.57,1.87,.2,.08,.03);
    for(const x of [-.46,.46]){
      box(cabinet,0x23465a,x,.63,.58,.88,.81,.1,.038);
      box(cabinet,0x35767a,x,.61,.64,.74,.63,.044,.02);
      box(cabinet,steel,x,.88,.692,.41,.061,.088,.027);
    }
  }
  box(rail,0x132035,0,4,.23,4.24,1.12,.75,.16);
}

function buildStations(root,kit,p) {
  const {group,box,drum,decal,label}=kit;
  // A brass bell, two card racks, a mechanical punch and a yellowed dial.
  const clock=group(root,-5.9,0,-5.4);
  box(clock,ink,0,.72,0,1.88,1.44,.85,.075);
  box(clock,0xb43935,0,1.94,0,1.81,2.48,.85,.14);
  box(clock,coral,0,1.99,.396,1.63,2.19,.17,.07);
  box(clock,0x864038,0,.29,.41,1.49,.31,.047);
  for(let i=0;i<10;i++) box(clock,ink,-.529+i*.118,.29,.45,.052,.21,.019);
  for(const x of [-.83,.83]) {
    box(clock,0x364353,x,1.5,.425,.34,1.14,.19,.038);
    for(let i=0;i<5;i++){
      box(clock,cream,x,1.13+i*.218,.519,.269,.186,.045,0,"paint");
      box(clock,0xb39874,x,1.06+i*.218,.55,.3,.045,.05);
    }
  }
  box(clock,ink,0,1.37,.494,1.11,.3,.17,.034);
  box(clock,cream,0,1.36,.585,.63,.19,.03);
  box(clock,0xf7ad43,0,1.13,.52,.89,.089,.13,.028,"lamp");
  drum(clock,0xf6b854,0,2.29,.397,.68,.18,true);
  drum(clock,ink,0,2.29,.436,.586,.151,true);
  decal(clock,0,2.29,.517,1.09,1.09,(c,u,v)=>{
    c.translate(u/2,v/2);
    c.beginPath(); c.arc(0,0,255,0,Math.PI*2); c.fillStyle="#ffedc6";c.fill();
    for(let i=0;i<60;i++){
      c.fillStyle="#2a2534"; c.fillRect(-4,-236,i%5?6:14,i%5?18:38);
      c.rotate(Math.PI/30);
    }
    type(c,"QUITTING TIME",0,149,29,"#9d3224",246);
    c.fillStyle="#272238";
    c.fillRect(-10,-174,20,180);
    c.rotate(2.55);c.fillRect(-13,-134,26,140);
    c.rotate(2.14);c.fillStyle="#d03821";c.fillRect(-3,-219,7,236);
  });
  label(clock,0,.775,.53,1.34,.35,"#ffbf40","#321f32","PUNCH IN",true);
  drum(clock,yellow,0,3.23,0,.251,.131);
  drum(clock,ink,0,3.316,0,.098,.057);

  const board=group(root,-3.1,0,-5.42);
  for (const x of [-.8,.8]) {
    box(board,ink,x,1.59,0,.085,3.17,.115);
    box(board,ink,x,.059,0,.29,.105,.96,.044);
  }
  box(board,0x294458,0,2,.064,2.28,2.76,.239,.055);
  box(board,0xcf945f,0,2,.186,2.12,2.55,.064,0,"paint");
  label(board,0,3.01,.232,2.03,.39,"#283241","#ffe2a4","SHIFT SCHEDULE",true);
  const rounds=["STOREROOMS","STOREROOMS","CART RAVE","NIGHT SHIFT","STOREROOMS"];
  rounds.forEach((name,i)=>{
    const sheet = group(board,0,2.572-i*.328,.239);
    sheet.rotation.z = .013*Math.sin(i*5);
    label(sheet,0,0,0,1.896,.304,i<p.completed?"#83cfac":"#f4deb1","#242138",`0${i+1}   ${name}   ${i<p.completed?" / OK":""}`);
    box(sheet,i<p.completed?mint:coral,-.99,0,0,.066,.066,.05,.018);
  });
  label(board,0,.913,.23,1.95,.26,"#ffc555","#2e2139",p.qualified?"REPORT TO PRODUCE":`${p.completed} OF 5   •   ${cupPlayerName()}`);

  const locker=group(root,3.1,0,-5.4);
  box(locker,0x163944,0,1.73,0,1.95,3.34,1.05,.061);
  for(let i=-1;i<=1;i++){
    const door = group(locker,i*.631,0,.543);
    box(door,i===0?0x15a799:0x32807e,0,1.733,0,.588,3.239,.061,.021);
    for(let j=0;j<4;j++) for(const y of [.347,2.67]){
      box(door,ink,0,y+.082*j,.036,.39,.04,.018);
      box(door,0x70c4b8,0,y+.082*j+.018,.046,.424,.018,.02);
    }
    label(door,0,3.148,.034,.404,.181,"#fff4dd","#2c3547",i === 0 ? cupPlayerName() : String(i + 1));
    box(door,steel,.173,1.581,.044,.112,.405,.079,.026);
    box(door,ink,.173,1.64,.093,.064,.2,.031);
    box(door,yellow,.173,1.455,.104,.145,.162,.083,.015);
    for(const y of [.814,2.37]) box(door,0x81a1a2,-.285,y,.04,.048,.167,.034);
  }
  label(locker,0,2.36,.599,1.5,.411,"#163744","#75ffe6","LOCKER",true).rotation.z=.045;
  const brochure=decal(locker,0,1.65,.612,.49,.68,(c,u,v)=>{
    c.fillStyle="#fff2cd"; c.fillRect(0,0,u,v);
    c.fillStyle="#173953"; c.fillRect(16,16,u-32,v-32);
    c.fillStyle="#ffb345"; c.beginPath(); c.arc(256,316,164,0,Math.PI*2); c.fill();
    c.fillStyle="#cd4754"; c.beginPath(); c.moveTo(16,482); c.lineTo(121,310);
    c.lineTo(238,409); c.lineTo(351,257); c.lineTo(496,472); c.fill();
    type(c,"SUNDIAL",256,532,92,"#fff1bf",440);
    type(c,"STATION",256,615,73,"#ffb345",434);
  });
  brochure.rotation.z=-.085;
  box(locker,coral,0,1.94,.632,.072,.072,.03,.012);
  // A lucky sticker after each completed match.
  for(let i=0;i<p.completed;i++) {
    const sticker=label(locker,[-.66,.53,0,.57,-.6][i],[1.96,1.24,1,1.91,.94][i],.61,.428,.32,
      i%2?"#ffda44":"#fa6284","#27273e",["★","KO","DJ","VIP","A+"][i]);
    sticker.rotation.z=.17*Math.sin(i*7+1);
  }
  if (p.wins>0) label(locker,-.62,1.29,.615,.45,.45,"#2d355a","#ffd636",`${p.wins} W`);

  const arcade=group(root,5.9,0,-5.4);
  box(arcade,0x2a1d45,0,1.62,-.147,1.97,3.23,.872,.098);
  for(const x of [-.925,.925]){
    box(arcade,0x77245d,x,1.48,0,.141,2.91,1.026,.057);
    box(arcade,0xff467a,x,1.54,.508,.062,2.79,.04,0,"lamp");
  }
  box(arcade,0x423156,0,3.031,0,2.074,.624,1.146,.09);
  label(arcade,0,3.059,.583,1.925,.414,"#ff548c","#211331","ENDLESS SHIFT",true);
  box(arcade,0x0f1327,0,2.101,.307,1.691,1.25,.153,.064);
  decal(arcade,0,2.101,.39,1.493,1.034,(c,u,v)=>{
    c.fillStyle="#201631"; c.fillRect(0,0,u,v);
    c.fillStyle=p.champion?"#95fdcd":"#fa658d";
    if(p.champion){
      c.beginPath(); c.moveTo(218,44); c.lineTo(333,122); c.lineTo(218,196); c.fill();
    }else {
      c.fillRect(190,109,132,101);
      c.fillRect(208,51,21,69); c.fillRect(283,51,21,69); c.fillRect(215,39,78,22);
      c.fillStyle="#23172f"; c.fillRect(244,134,24,44);
    }
    type(c,p.champion?"INSERT COIN":"LOCKED",u/2,278,61,"#ffedba",u-67);
    c.fillStyle="#140d2345"; for(let i=0;i<v;i+=7)c.fillRect(0,i,u,3);
  },true);
  box(arcade,0x482251,0,1.268,.55,1.86,.29,.49,.065).rotation.x=.31;
  box(arcade,0xff508c,0,1.31,.814,1.74,.041,.035,0,"lamp");
  box(arcade,0x75467d,0,1.377,.375,1.79,.245,.451,.04);
  drum(arcade,steel,-.51,1.613,.46,.032,.268);
  drum(arcade,coral,-.51,1.77,.46,.094,.159);
  for(let i=0;i<3;i++)drum(arcade,[yellow,mint,coral][i],.28+i*.172,1.512,.46,.064,.049);
  box(arcade,0x362344,0,.677,.392,1.745,1.175,.231);
  box(arcade,ink,0,.8,.529,.594,.5,.073);
  for(const x of [-.133,.133])box(arcade,coral,x,.84,.572,.095,.151,.028,0,"lamp");
}

function buildSides(root,kit,p) {
  const {box,group,drum,label,decal,shadow}=kit;
  const vend=group(root,-7.24,0,.8,Math.PI/2);
  shadow(vend,0,0,3.2,1.89);
  box(vend,0x9c283f,0,1.683,0,2.11,3.36,1.242,.111);
  box(vend,ink,-.177,1.995,.622,1.571,1.93,.033,.012);
  label(vend,0,3.104,.624,1.893,.342,"#f04c50","#ffdda8","FRESH-ISH",true);
  for(let i=0;i<4;i++){
    box(vend,steel,-.175,1.17+i*.475,.643,1.51,.044,.013);
    for(let j=0;j<4;j++)box(vend,0x3f475d,-.77+j*.395,1.335+i*.475,.643,.03,.215,.008);
  }
  // One individually wrapped, questionably fresh sandwich.
  for(let i=0;i<3;i++){
    const slice=box(vend,i===1?0x90be4b:cream,-.165,1.725+i*.072,.652,.363,.074,.027);
    slice.rotation.z=-.097;
  }
  label(vend,-.172,1.8,.67,.201,.116,"#ff6531","#312744","-5%");
  for(let i=0;i<3;i++)for(let j=0;j<2;j++)box(vend,cream,.717+j*.129,2.274+i*.128,.637,.084,.076,.048);
  box(vend,ink,.78,1.85,.627,.17,.241,.06);
  box(vend,ink,-.196,.649,.628,1.34,.405,.036);
  label(vend,-.205,.33,.625,1.143,.133,"#842535","#ffe1ad","NO REFUNDS");

  // Stock the upper and lower spirals. The sandwich still owns the middle shelf.
  for(const row of [0,2,3])for(let i=0;i<5;i++){
    const x=-.78+i*.303, y=1.36+row*.475;
    box(vend,[mint,coral,yellow,0x658ed1][(i+row)%4],x,y,.675,.203,.298,.079,.029);
    box(vend,cream,x,y,.719,.198,.075,.016).rotation.z=.23;
    box(vend,steel,x,y+.15,.681,.17,.026,.066);
  }
  for(const x of [-.91,.56])box(vend,0xffc68a,x,2,.72,.034,1.87,.04,0,"lamp");
  const coffee=group(root,-7.24,0,3.3,Math.PI/2);
  shadow(coffee,0,0,2.9,1.82);
  box(coffee,0x356973,0,.55,0,1.864,1.081,1.147,.035);
  box(coffee,cream,0,1.14,0,1.98,.146,1.246,.032);
  box(coffee,ink,0,1.712,-.37,1.194,1.036,.368,.051);
  box(coffee,0x822d31,0,2.167,0,1.288,.409,.947,.068);
  label(coffee,0,2.158,.487,1.133,.302,"#fbbe59","#462226","COFFEE");
  for(const x of [-.49,.49]){
    box(coffee,steel,x,1.63,-.04,.093,.82,.21,.035);
    box(coffee,mint,x,1.86,.073,.066,.064,.031,0,"lamp");
  }
  box(coffee,ink,0,1.24,.19,.89,.053,.6,.02);
  for(let i=0;i<7;i++)box(coffee,steel,i*.11-.33,1.272,.2,.047,.02,.46);
  for(let i=0;i<5;i++)drum(coffee,cream,.762,1.34+i*.062,.18,.14,.24);
  drum(coffee,steel,0,1.875,.188,.125,.168);
  drum(coffee,cream,0,1.426,.233,.16,.404);
  drum(coffee,coral,0,1.424,.233,.164,.125);
  drum(coffee,0x392125,0,1.635,.233,.139,.014);
  decal(coffee,0,3.02,-.66,1.26,.74,(c,u,v)=>{
    c.fillStyle="#fff3d2"; c.fillRect(0,0,u,v);
    c.fillStyle="#2b384c"; c.fillRect(10,10,u-20,66);
    type(c,"COFFEE NOTICE",u/2,44,36,"#ffd66b",u-40);
    type(c,"PLEASE RINSE YOUR MUG.",u/2,126,30,"#222236",u-38);
    type(c,"MANAGEMENT IS AWARE",u/2,176,28,"#7a2638",u-38);
    type(c,"OF MUG #3.",u/2,222,32,"#7a2638",u-38);
  });

  const shelf=group(root,7.275,0,.6,-Math.PI/2);
  shadow(shelf,0,0,5.3,2.03);
  for(const y of [.27,1.09])box(shelf,0xf0b653,0,y,.631,4,.051,.042);
  for(let i=-3;i<=3;i++)box(shelf,ink,i*.53,.37,.595,.42,.17,.048,.019);
  box(shelf,0x875135,0,1.034,0,4,.172,1.25,.025);
  box(shelf,0x62432f,0,.196,0,4,.136,1.23);
  for(const x of [-1.89,0,1.89])box(shelf,0x70432c,x,.526,0,.127,1.047,1.19);
  box(shelf,0x61402b,0,.71,.554,3.96,.506,.112, .014,"paint");
  label(shelf,0,.706,.618,1.861,.328,"#253047","#ffd37f","TROPHY SHELF");
  if(p.qualified||p.champion){
    box(shelf,coral,1.47,.46,.12,.81,.419,.521,.057);
    box(shelf,ink,1.47,.715,.12,.266,.073,.081);
    box(shelf,steel,1.47,.526,.39,.103,.163,.041);
  }
  if(p.champion)label(shelf,.61,3.125,-.635,2.28,.614,"#eaa931","#342231",`CHAMPION   •   ${cupPlayerName()}`,true);
  if (p.completed>=2){
    const photo=group(shelf,-1.253,2.79,-.621);
    photo.rotation.z=-.141;
    decal(photo,0,0,0,1.17,1.29,(c,u,v)=>{
      c.fillStyle="#fff2da"; c.fillRect(0,0,u,v);
      c.fillStyle="#eb4f87"; c.fillRect(25,25,462,402);
      for(const x of [94,335]){
        c.fillStyle="#23223a";c.fillRect(x,355,58,57); c.fillRect(x-18,126,97,123);
      }
      c.fillStyle="#fbce26"; c.fillRect(100,125,303,232);
      c.fillStyle="#1f2038";c.fillRect(92,158,318,93);
      c.fillStyle="#21e9e2"; c.fillRect(110,171,126,49);c.fillRect(261,171,125,49);
      type(c,"TO MY #1 FAN",u/2,476,39,"#211d34",432);
      c.fillStyle="#823398";
      c.font='italic 700 58px Georgia';
      c.fillText("Kevin",u*.7,526);
    });
  }
  // The microwave has never finished reheating its first lunch.
  const oven=group(root,7.25,0,4.08,-Math.PI/2);
  shadow(oven,0,0,3,2);
  box(oven,0x376475,0,.6,0,1.78,1.2,1.087,.041);
  box(oven,cream,0,1.687,0,1.827,.965,1.015,.071);
  box(oven,ink,-.201,1.694,.51,1.234,.702,.048,.024);
  box(oven,steel,.346,1.7,.57,.066,.55,.106,.025);
  for(let i=0;i<8;i++)box(oven,ink,-.61+i*.17,2.171,-.21,.08,.018,.28);
  for(let i=0;i<3;i++){
    box(oven,[mint,cream,coral][i],-.27+i*.037,2.25+i*.166,.18,.86,.145,.49,.05);
    box(oven,steel,-.27+i*.037,2.31+i*.166,.18,.89,.042,.52,.017);
  }
  label(oven,.601,1.912,.518,.457,.186,"#142841","#7afbae","47 MO",true);
  drum(oven,ink,.615,1.59,.512,.129,.115,true);
  label(oven,-.215,1.731,.544,.947,.229,"#24243a","#ffc258","REHEATING",true);
  decal(oven,0,3.05,-.64,1.38,.78,(c,u,v)=>{
    c.fillStyle="#fff2d0"; c.fillRect(0,0,u,v);
    c.fillStyle="#b83430"; c.fillRect(10,10,u-20,64);
    type(c,"MICROWAVE RULES",u/2,42,34,"#fff4d8",u-36);
    type(c,"NO FISH, FOIL, OR",u/2,124,30,"#222236",u-36);
    type(c,"UNVERIFIED PRODUCE.",u/2,172,30,"#222236",u-36);
    type(c,"(INCIDENT #04-GARY)",u/2,226,26,"#6c4d42",u-36);
  });
}

function buildLot(root,kit) {
  const {box,group,decal,drum}=kit;
  const lot=group(root,0,0,-6.32);
  // Mask the exterior beyond the cutaway edges on tall screens.
  for(const y of [-5.1,10.55])box(lot,0x0c0c1b,0,y,0,38,10,.04,0,"lamp");
  for(const x of [-13,13])box(lot,0x0c0c1b,x,2.7,0,10,6,.04,0,"lamp");
  decal(lot,0,3.8,-5.2,36,18,(c,u,v)=>{
    // The window sees the central strip of this wide texture.
    const sky=c.createLinearGradient(0,0,0,v);
    sky.addColorStop(0,"#141528");sky.addColorStop(.32,"#251c48");sky.addColorStop(.62,"#53679f");sky.addColorStop(.82,"#f68573");sky.addColorStop(1,"#693261");
    c.fillStyle=sky;c.fillRect(0,0,u,v);
    c.fillStyle="#ffe197";c.beginPath();c.arc(273,143,10,0,Math.PI*2);c.fill();
    for(let i=0;i<46;i++){
      c.fillStyle="#faedce96";
      c.fillRect(216+(i*31)%81,115+(i*13)%32,.34,.34);
    }
    for(let i=0;i<102;i++){
      const y=169-23*Math.abs(Math.sin(i*22.7));
      c.fillStyle=i%2?"#20274d":"#383765";c.fillRect(5*i,y,6,92);
      for(let j=0;j<5;j++){
        c.fillStyle=(i+j)%3?"#75cbff":"#ffad65";
        c.fillRect(5*i+1,y+2+j*3,2,1);
      }
    }
  },true,1536);
  box(lot,0x355470,0,.951,-4.34,32,.093,9);
  box(lot,0x4e607b,0,1.165,-3.15,30,.349,.27);
  for(const x of [-1.76,1.73]){
    box(lot,ink,x,2.083,-2.6,.073,2.221,.073);
    box(lot,ink,x,3.179,-2.59,.437,.091,.24);
    box(lot,cream,x,3.11,-2.59,.41,.06,.237,0,"lamp");
  }
  // The attendant is deliberately unlabelled until the secret ending.
  const train=group(lot);
  train.name="Cart return";
  for(let i=0;i<9;i++){
    const x=.68+i*.427;
    box(train,steel,x,1.264,0,.514,.045,.35);
    box(train,steel,x,1.679,0,.571,.042,.423);
    box(train,i%2?yellow:mint,x-.22,1.69,.01,.094,.066,.425);
    box(train,steel,x,1.433,.18,.509,.04,.034);
    for(const side of [-1,1]){
      box(train,steel,x+side*.222,1.46,.169,.031,.44,.032).rotation.z=side*-.136;
      drum(train,ink,x+side*.14,1.112,.17,.099,.064,true);
    }
  }
  const attendant=group(train);
  box(attendant,0xcb3028,0,1.394,0,.918,.589,.469,.096);
  box(attendant,0x242135,0,1.221,0,.957,.134,.49,.054);
  box(attendant,0xf3e4ac,.371,1.423,.224,.1,.093,.067,0,"lamp");
  box(attendant,ink,-.212,1.747,0,.081,.502,.32);
  box(attendant,0xf77218,-.227,1.884,0,.252,.288,.41,.034);
  box(attendant,cream,-.227,1.881,0,.261,.042,.421);
  box(attendant,ink,.124,1.582,.231,.312,.117,.043,.017);
  for(const x of [.047,.191])box(attendant,cream,x,1.57,.255,.089,.027,.013);
  for(const x of [-.295,.314]){
    drum(attendant,ink,x,1.133,.189,.146,.163,true);
    drum(attendant,steel,x,1.133,.277,.071,.019,true);
  }
  attendant.removeFromParent();
  kit.batch(attendant);
  kit.batch(train);
  return {train,attendant};
}

/**
 * @param {{completed?:number, qualified?:boolean, dennisMissing?:boolean, garyDefeated?:boolean, complaints?:number, wins?:number, reducedMotion?:boolean, flashes?:boolean, champion?:boolean, secretWin?:boolean}} [progress]
 */
export function buildBreakRoom(progress={}) {
  const p={completed:0,wins:0,complaints:0,...progress};
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x141528);
  const kit=makeKit();
  const set=kit.group(scene);
  const ceiling=kit.group(scene);
  ceiling.name="Ceiling";
  buildShell(set,ceiling,kit,p);
  kit.batch(ceiling);
  serviceBays(set,kit);
  buildStations(set,kit,p);
  buildSides(set,kit,p);
  const door=staffCorner(set,kit,p);
  const {train,attendant}=buildLot(set,kit);
  train.removeFromParent();
  attendant.name="Lunch break";
  if(p.secretWin) {
    // A sandwich rests on the tray of the pusher during the quiet postgame visit.
    const tray=kit.group(scene);
    tray.name="Lunch tray";
    kit.box(tray,ink,7.05,.45,3.38,.5,.049,.47,.017);
    for(let i=0;i<3;i++)kit.box(tray,i===1?0xbae875:cream,7.05,.52+i*.067,3.38,.34,.07,.35,.025);
    kit.batch(tray);
  }
  kit.batch(set);
  scene.add(train,attendant);
  // Blue light from the parking lot meets warm spill from the coin-op.
  scene.add(new THREE.HemisphereLight(0xbcd7ff,0x685298,1.05));
  const key=new THREE.DirectionalLight(0xffdeb8,1.03);
  key.position.set(-3,6,4);
  scene.add(key);
  function lamp(x,y,z,color,strength,range) {
    const light=new THREE.PointLight(color,strength,range);
    light.position.set(x,y,z);
    scene.add(light);
    return light;
  }
  lamp(0,2.64,-5.36,0x48caff,31,9);
  lamp(5.15,2.2,-3.94,0xff2776,18,6);
  lamp(-5.82,2.47,.74,0xff7338,17,7);
  lamp(5.62,3.09,1.2,0x57cfff,14,7);
  const tube=lamp(-4,4.39,-3.74,0xffc578,14,6.6);
  tube.name="Old fluorescent";
  let disposed=false;
  const lunch=scene.getObjectByName("Lunch tray");
  function update(dtSeconds,elapsedSeconds,open=false) {
    if(disposed) return;
    const target=open ? -.5 : p.dennisMissing ? 1.45 : .51;
    door.position.y=p.reducedMotion || !elapsedSeconds ? target : THREE.MathUtils.damp(door.position.y,target,9,dtSeconds);
    const t=p.reducedMotion ? 0 : elapsedSeconds;
    const loop=t%29;
    train.position.set(p.reducedMotion ? -.88 : loop*1.18-6.91,0,-6.93);
    train.visible=loop<8.8;
    attendant.position.copy(train.position);
    attendant.visible=train.visible;
    attendant.rotation.y=0;
    if(lunch) lunch.visible=loop>=14 && loop<24;
    if(lunch?.visible) {
      attendant.visible=true;
      attendant.position.set(7.15,-1,2.92);
      attendant.rotation.y=-Math.PI/2;
    }
    if(p.flashes && !p.reducedMotion && !p.champion) {
      // Restrict the occasional brownout to a single overhead fixture.
      tube.intensity=14-6*Math.exp(-Math.pow(((t%13)-6.3)*8,2));
    }
  }
  update(0,0);
  function setDriving() {
    // Free Drive camera stays below the ceiling plane so fluorescents remain visible.
    ceiling.visible=true;
  }
  return {scene,update,setDriving,dispose() {
    if(disposed) return;
    disposed=true;
    const resources=new Set();
    for(const own of [set,train,attendant,lunch,ceiling]) own?.traverse(mesh=>{
      if(mesh.geometry) resources.add(mesh.geometry);
      if(mesh.material) resources.add(mesh.material);
      if(mesh.material?.map) resources.add(mesh.material.map);
      if(mesh.material?.roughnessMap) resources.add(mesh.material.roughnessMap);
      if(mesh.material?.normalMap) resources.add(mesh.material.normalMap);
    });
    resources.forEach(resource=>resource.dispose());
    scene.remove(set,train,attendant,ceiling);
    lunch?.removeFromParent();
  }};
}
