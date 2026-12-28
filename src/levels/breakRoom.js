import { publicUrl } from "../utils/publicUrl.js";
import { loadStockProp } from "./stockProps.js";
import { createRedPusher } from "./redPusher.js";
import { buildCartReturn, returnShadows } from "./cartReturn.js";
import { staffParking, burritoGeometry } from "../progression/breakRoomDrive.js";
import { bananaGeometry, looseBanana } from "./displayBananas.js";
import { chapterOf } from "../progression/cupChapters.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { CART_COLORS } from "../../shared/palette.js";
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
const ROUND_NAMES = { backrooms:"STOREROOMS", classicRecord:"CART RAVE", rooftop:"NIGHT SHIFT", zanzibar:"SUNDIAL" };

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
function floorFinish(tile, parking) {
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
    for(const {x,z} of parking)wash(x,z,1.36,1.42,"#111228d9");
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

// Fixed seed so the wear is identical every time the room opens.
function seeded(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

// Wear, prints and contact shade share one sheet: [x, y, width, height] in 1024px.
const ART = {
  cork:[0,0,512,512], blob:[512,0,256,256], fade:[768,0,256,256],
  scratch:[512,256,256,256], chips:[768,256,256,256],
  transfer:[0,512,256,256], skid:[256,512,256,256], stain:[512,512,256,256], glare:[768,512,256,256],
  snacks:[0,768,256,256], bolt:[256,768,256,256], timeCard:[512,768,256,256],
  hands:[768,768,256,128], decaf:[768,896,256,128],
};

function artAtlas() {
  return paintMap(1024, 1024, ctx => {
    const rand = seeded(71);
    const tile = (name, draw) => {
      const [x,y,w,h] = ART[name];
      ctx.save();
      ctx.translate(x,y);
      ctx.beginPath(); ctx.rect(0,0,w,h); ctx.clip();
      draw(w,h);
      ctx.restore();
    };
    const dot = (x,y,rx,ry,turn,color) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(x,y,rx,ry,turn,0,Math.PI*2); ctx.fill();
    };
    const line = (x1,y1,x2,y2,width,color) => {
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
    };
    const fill = (color,x,y,w,h) => { ctx.fillStyle = color; ctx.fillRect(x,y,w,h); };
    tile("cork", (w,h) => {
      fill("#c98f58",0,0,w,h);
      const grain = ["#8a5a34b0","#e7bd86a0","#a86f42c0","#6d452880"];
      for (let i=0;i<4200;i++) dot(rand()*w,rand()*h,2+rand()*5,1.5+rand()*2.5,rand()*3,grain[i%4]);
      // Sun-faded squares and pin holes from older notices.
      for (const [x,y] of [[38,62],[322,250],[86,330]]) fill("#ffe6b81f",x,y,132,150);
      for (let i=0;i<40;i++) dot(rand()*w,rand()*h,3,3,0,"#3a2214b0");
    });
    tile("blob", w => {
      const g = ctx.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2);
      g.addColorStop(0,"#ffffff"); g.addColorStop(.62,"#ffffffa8"); g.addColorStop(1,"#ffffff00");
      fill(g,0,0,w,w);
    });
    tile("fade", (w,h) => {
      const g = ctx.createLinearGradient(0,h,0,0);
      g.addColorStop(0,"#ffffff"); g.addColorStop(.42,"#ffffff66"); g.addColorStop(1,"#ffffff00");
      fill(g,0,0,w,h);
    });
    tile("scratch", (w,h) => {
      for (let i=0;i<44;i++) {
        const x=rand()*w*.72+w*.08, y=rand()*h*.8+h*.1, turn=-.5+rand()*.35, length=12+rand()*58;
        line(x,y,x+Math.cos(turn)*length,y+Math.sin(turn)*length,1.2+rand()*2,i%3?"#ffffffb0":"#1a1226b0");
      }
    });
    tile("chips", (w,h) => {
      // Small flecks knocked off to primer, mostly where carts and shoes reach.
      for (let i=0;i<46;i++) {
        const x=16+rand()*(w-32), y=h-8-rand()*rand()*rand()*h*.8, r=1.5+rand()*rand()*8;
        ctx.beginPath();
        for (let k=0;k<5;k++) {
          const a=k/5*Math.PI*2+rand()*.8, q=r*(.35+rand()*.9);
          ctx.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q*.55);
        }
        ctx.closePath();
        ctx.fillStyle=i%4?"#1d1726b0":"#d9d2c4a0"; ctx.fill();
      }
    });
    tile("transfer", (w,h) => {
      for (let i=0;i<26;i++) {
        const y=h*.37+rand()*h*.26, x=8+rand()*w*.42;
        line(x,y,x+48+rand()*104,y+(rand()-.5)*5,1+rand()*3.2,"#ffffff"+["40","6c","9c"][i%3]);
      }
    });
    tile("skid", (w,h) => {
      // Two wheel tracks, drawn in pieces so both ends fade out.
      ctx.lineCap="butt"; ctx.strokeStyle="#ffffff";
      for (const radius of [130,149]) for (let k=0;k<16;k++) {
        ctx.globalAlpha=Math.sin((k+.5)/16*Math.PI)*(.65+rand()*.35); ctx.lineWidth=4+rand()*2;
        ctx.beginPath(); ctx.arc(w/2,h+8,radius,Math.PI*(1.3+k*.025),Math.PI*(1.325+k*.025)); ctx.stroke();
      }
    });
    tile("stain", () => {
      dot(112,120,54,52,0,"#ffffff38");
      ctx.strokeStyle="#ffffffd0"; ctx.lineWidth=7;
      ctx.beginPath(); ctx.arc(112,120,57,.4,Math.PI*1.86); ctx.stroke();
      dot(172,172,32,20,.5,"#ffffff68");
      for (let i=0;i<9;i++) { const r=2+rand()*3; dot(48+rand()*162,48+rand()*162,r,r,0,"#ffffff80"); }
    });
    tile("glare", (w,h) => {
      ctx.translate(w/2,h/2); ctx.rotate(.55);
      /** @type {Array<[number, number, string]>} */
      const bands = [[-62,34,"52"],[-16,9,"3c"],[44,46,"24"]];
      for (const [x,width,alpha] of bands) {
        const g=ctx.createLinearGradient(x,0,x+width,0);
        g.addColorStop(0,"#ffffff00"); g.addColorStop(.5,"#ffffff"+alpha); g.addColorStop(1,"#ffffff00");
        fill(g,x,-190,width,380);
      }
    });
    tile("snacks", () => {
      dot(128,128,118,118,0,"#ffc346");
      dot(128,128,101,101,0,"#2a1d3d");
      type(ctx,"SNACK",128,93,49,"#ffe8b0",180);
      type(ctx,"BREAK",128,143,49,"#fb5344",180);
      type(ctx,"EXACT CHANGE ONLY",128,187,15,"#58e1cc",160);
      for (let i=0;i<150;i++) {
        const a=rand()*Math.PI*2, r=96+rand()*24;
        dot(128+Math.cos(a)*r,128+Math.sin(a)*r,1+rand()*3,1+rand()*2,a,"#2b1a3070");
      }
    });
    tile("bolt", () => {
      // Drawn at half height: the cabinet panel stretches it back.
      ctx.scale(1,.5);
      /** @type {Array<[number, string]>} */
      const layers = [[18,"#22e6ff"],[0,"#ff2bd6"],[-18,"#ffe53d"]];
      for (const [dx,color] of layers) {
        ctx.fillStyle=color;
        ctx.beginPath();
        for (const [x,y] of [[156,18],[62,262],[124,252],[82,494],[204,196],[136,212],[196,18]]) ctx.lineTo(x+dx,y);
        ctx.closePath(); ctx.fill();
      }
      for (let i=0;i<70;i++) dot(rand()*256,300+rand()*212,2+rand()*5,3+rand()*9,0,"#241536b0");
    });
    tile("timeCard", (w,h) => {
      fill("#f7ecce",10,4,w-20,h-8);
      fill("#b83430",10,4,w-20,38);
      type(ctx,"TIME CARD",128,25,26,"#fff4d8",210);
      for (let i=0;i<5;i++) {
        fill("#6d6372",26,78+i*34,204,3);
        type(ctx,["8:01","8:16","7:59","8:47","5:00"][i],72,65+i*34,22,"#2a2540",90);
      }
      ctx.save(); ctx.translate(162,148); ctx.rotate(-.32);
      ctx.strokeStyle="#c0283a"; ctx.lineWidth=6; ctx.strokeRect(-52,-24,104,48);
      type(ctx,"LATE",0,2,32,"#c0283a",94);
      ctx.restore();
    });
    tile("hands", (w,h) => {
      fill("#ffe36a",0,0,w,h);
      fill("#00000018",0,h-10,w,10);
      type(ctx,"NOT YOURS?",128,42,32,"#3a2746",232);
      type(ctx,"IT IS NOW.",128,88,32,"#b12a45",232);
    });
    tile("decaf", (w,h) => {
      fill("#ff9fb8",0,0,w,h);
      fill("#00000018",0,h-10,w,10);
      type(ctx,"DECAF IS",128,42,36,"#3a2746",232);
      type(ctx,"BROKEN",128,89,40,"#3a2746",232);
    });
  });
}

function scaleUV(geo, u, v) {
  const uv = geo.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*u,uv.getY(i)*v);
}

function surfaceMaps(style, parking = []) {
  if (style === "wood") {
    const map = paintMap(512, 512, (ctx, w, h) => {
      const rand = seeded(913);
      ctx.fillStyle = "#e9ded0";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 150; i++) {
        const y = rand() * h, sway = 2 + rand() * 7;
        ctx.strokeStyle = i % 4 ? "#6b4a3238" : "#fff6e660";
        ctx.lineWidth = 1 + rand() * 3;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * .33, y - sway, w * .66, y + sway, w, y);
        ctx.stroke();
      }
      ctx.fillStyle = "#3d281c60";
      for (let y = 0; y < h; y += 128) ctx.fillRect(0, y, w, 3);
      for (const [x, y] of [[132, 84], [396, 322], [228, 452]]) {
        ctx.beginPath();
        ctx.ellipse(x, y, 17, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    return { map: configureRepeat(map, 1, 1), roughnessMap: null, normalMap: null };
  }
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
      map: floorFinish(map, parking),
      roughnessMap: configureRepeat(roughnessMap, 4, 3),
      normalMap: configureRepeat(normalMap, 4, 3),
    };
  }
  if (style === "paint") {
    const map = paintMap(512, 512, (ctx, w, h) => {
      const rand = seeded(256);
      ctx.fillStyle = "#f3f1f1";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = i % 2 ? "#3a2c4a09" : "#ffffff30";
        ctx.beginPath();
        ctx.ellipse(rand()*w, rand()*h, 18 + rand()*58, 8 + rand()*24, rand()*3, 0, Math.PI*2);
        ctx.fill();
      }
      speckle(ctx, w, h, 2600, 2, 256);
    });
    return { map: configureRepeat(map, 1, 1), roughnessMap: null, normalMap: null };
  }
  if (style === "wall") {
    const map = paintMap(512, 512, (ctx, w, h) => {
      const rand = seeded(4096);
      ctx.fillStyle = "#c9c4cc";
      ctx.fillRect(0, 0, w, h);
      // Painted block: every block took the roller a little differently.
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 4; col++) {
          const x = col * 128 + (row % 2) * 64, y = row * 64;
          const tone = 232 + Math.floor(rand() * 20);
          ctx.fillStyle = `rgb(${tone},${tone - 2},${tone + 1})`;
          for (const wrap of [0, -w]) ctx.fillRect(x + wrap + 2, y + 2, 125, 61);
          ctx.fillStyle = "#ffffff80";
          for (const wrap of [0, -w]) ctx.fillRect(x + wrap + 2, y + 2, 125, 3);
        }
      }
      // Roller passes, old tape corners and a painted-over patch.
      for (let i = 0; i < 46; i++) {
        ctx.fillStyle = i % 2 ? "#ffffff1c" : "#4a3a5a0c";
        ctx.fillRect(rand()*w, rand()*h, 7 + rand()*16, 60 + rand()*190);
      }
      ctx.fillStyle = "#d8c59a66";
      for (const [x, y] of [[88, 146], [142, 146], [340, 402]]) ctx.fillRect(x, y, 24, 11);
      ctx.fillStyle = "#e3dde6aa";
      ctx.fillRect(300, 196, 92, 54);
      for (let i = 0; i < 5200; i++) {
        ctx.fillStyle = i % 2 ? "#2c21401c" : "#ffffff55";
        ctx.fillRect(rand()*w, rand()*h, 2, 2);
      }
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
      map: configureRepeat(map, 1, 1),
      roughnessMap: configureRepeat(roughnessMap, 1, 1),
      normalMap: configureRepeat(normalMap, 1, 1),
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
    const rand = seeded(384);
    ctx.fillStyle = "#f2f0f2";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = i % 2 ? "#32224408" : "#ffffff38";
      ctx.beginPath();
      ctx.ellipse(rand()*w, rand()*h, 24 + rand()*66, 14 + rand()*34, rand()*3, 0, Math.PI*2);
      ctx.fill();
    }
    const grime = ctx.createLinearGradient(0, h, 0, h * .66);
    grime.addColorStop(0, "#21143430");
    grime.addColorStop(1, "#21143400");
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 34; i++) {
      const x = rand()*w, y = rand()*h;
      ctx.strokeStyle = i % 3 ? "#ffffffaa" : "#22163655";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 8 + rand()*40, y - 4 - rand()*14);
      ctx.stroke();
    }
    // Box faces map edge to edge, so this border wears every corner.
    for (let i = 0; i < 260; i++) {
      const side = i % 4, at = rand()*w, inset = rand()*rand()*11;
      const x = side < 2 ? at : side === 2 ? inset : w - inset;
      const y = side > 1 ? at : side === 0 ? inset : h - inset;
      ctx.fillStyle = i % 5 ? "#ffffffd0" : "#2a1c3c80";
      ctx.fillRect(x - 3, y - 2, 3 + rand()*9, 2 + rand()*4);
    }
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

function makeKit(parking) {
  const wallMaps = surfaceMaps("wall");
  const wood = surfaceMaps("wood");
  const atlas = artAtlas();
  const paint = surfaceMaps("paint");
  const metal = surfaceMaps("metal");
  const tiles = surfaceMaps("tiles", parking);
  const acoustic = surfaceMaps("ceiling");
  const surfaces = {
    wall: new THREE.MeshStandardMaterial({
      map: wallMaps.map, roughnessMap: wallMaps.roughnessMap, normalMap: wallMaps.normalMap,
      normalScale: new THREE.Vector2(.5, .5), vertexColors: true, roughness: .86,
    }),
    paint: new THREE.MeshStandardMaterial({ map: paint.map, vertexColors: true, roughness: .82 }),
    wood: new THREE.MeshStandardMaterial({ map: wood.map, vertexColors: true, roughness: .5 }),
    metal: new THREE.MeshStandardMaterial({ map: metal.map, vertexColors: true, roughness: .42, metalness: .24 }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // Both overlay materials read tint and opacity from four-channel vertex colors.
    decal: new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, transparent: true, depthWrite: false, roughness: .8 }),
    soft: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, transparent: true, depthWrite: false }),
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

  function ball(parent,color,x,y,z,r,surface="metal",theta=Math.PI) {
    const [around,down]=r<.07?[8,6]:[14,10];
    return piece(parent,new THREE.SphereGeometry(r,around,down,0,Math.PI*2,0,theta),color,x,y,z,surface);
  }
  function ring(parent,color,x,y,z,r,thick,surface="metal",arc=Math.PI*2) {
    return piece(parent,new THREE.TorusGeometry(r,thick,6,28,arc),color,x,y,z,surface);
  }
  // Turned shapes: [radius, height] pairs from the bottom up.
  function lathe(parent,color,x,y,z,outline,surface="metal") {
    const points=outline.map(([r,h])=>new THREE.Vector2(r,h));
    return piece(parent,new THREE.LatheGeometry(points,18),color,x,y,z,surface);
  }
  function tube(parent,color,points,radius,segments,surface="metal") {
    const path=/** @type {THREE.CurvePath<THREE.Vector3>} */(new THREE.CurvePath());
    for(let i=1;i<points.length;i++) {
      path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i-1]),new THREE.Vector3(...points[i])));
    }
    return piece(parent,new THREE.TubeGeometry(path,segments,radius,4),color,0,0,0,surface);
  }
  // A side view as [depth, height] pairs, given some thickness across x.
  function profile(parent,color,x,outline,width,surface="metal") {
    const shape=new THREE.Shape(outline.map(([z,y])=>new THREE.Vector2(z,y)));
    const geo=new THREE.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false});
    geo.rotateY(-Math.PI/2);
    geo.translate(width/2,0,0);
    return piece(parent,geo,color,x,0,0,surface);
  }
  // A flat overlay cut from the shared sheet.
  function art(parent,name,x,y,z,w,h,tint=0xffffff,alpha=1,unlit=false) {
    const geo=new THREE.PlaneGeometry(w,h);
    const [left,top,width,height]=ART[name];
    const uv=geo.attributes.uv;
    const colors=new Float32Array(uv.count*4);
    const rgb=new THREE.Color(tint);
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(left+3+uv.getX(i)*(width-6))/1024,1-(top+3+(1-uv.getY(i))*(height-6))/1024);
      colors.set([rgb.r,rgb.g,rgb.b,alpha],i*4);
    }
    geo.setAttribute("color",new THREE.BufferAttribute(colors,4));
    const mesh=new THREE.Mesh(geo,surfaces[unlit?"soft":"decal"]);
    mesh.position.set(x,y,z);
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
  function decal(parent,x,y,z,w,h,draw,lit=false,resolution=512,specks=true) {
    const map = paintMap(resolution, Math.max(48,Math.round(resolution*h/w)), (c,u,v) => {
      c.save();
      c.scale(resolution/512,resolution/512);
      draw(c,512,v*512/resolution);
      c.restore();
      if (specks) speckle(c,u,v,Math.round(u*v/64));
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
    art(parent,"blob",x,.005,z,w,d,0x110d21,.94,true).rotation.x=-Math.PI/2;
  }
  // Only merge local surfaces. Imported hardware may have vertex colors
  // too, but its geometry and texture lifetimes belong to loadStockProp.
  const localSurfaces=new Set(Object.values(surfaces));
  function batch(root) {
    const batches = new Map();
    root.updateWorldMatrix(true,true);
    const local = root.matrixWorld.clone().invert();
    root.traverse(mesh => {
      if (!localSurfaces.has(mesh.material)) return;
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
    art(parent,"blob",x,.007,z,w,d,color,.14,true).rotation.x=-Math.PI/2;
  }
  // A shape that already carries its own vertex colors.
  function place(parent,geo,x,y,z,surface="metal") {
    const mesh=new THREE.Mesh(geo,surfaces[surface]);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  return {group,piece,box,drum,ball,ring,lathe,tube,profile,art,decal,label,shadow,glowPool,batch,place};
}

// Open the front wall for the menu camera. The window is an actual opening.
function buildShell(root,ceiling,kit,progress) {
  const {group,piece,box,drum,art,label,decal,shadow,glowPool} = kit;
  box(root,0xffffff,0,-.08,0,16,.16,12,0,"tiles");
  // Carry the tiles past the driving limit so Free Drive never sees the floor end.
  // The atlas is mirrored across the old front edge.
  const apron=new THREE.PlaneGeometry(16,3.6).rotateX(-Math.PI/2);
  for(let i=0;i<apron.attributes.uv.count;i++) apron.attributes.uv.setY(i,(1-apron.attributes.uv.getY(i))*.3);
  piece(root,apron,0xffffff,0,0,7.8,"tiles");
  // Block courses keep one size on short and long walls.
  const masonry=(g,color,x,y,z,w,h,d)=>scaleUV(box(g,color,x,y,z,w,h,d,0,"wall").geometry,w/2.06,h/2.67);
  const wall = (g,x,w) => {
    masonry(g,0x778698,x,2.67,-.08,w,5.34,.16);
    masonry(g,0x1b4054,x,.75,.01,w,1.5,.04);
    // Baked shade above the baseboard and under the top molding.
    art(g,"fade",x,.74,.048,w,.96,0x0b0817,.62,true);
    art(g,"fade",x,4.74,.052,w,.6,0x0b0817,.62,true).rotation.z=Math.PI;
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
  const sides = {};
  for(const sign of [-1,1]) {
    wall(back,sign*4.91,6.18);
    const side = sides[sign] = group(root,8*sign,0,0,-sign*Math.PI/2);
    // Runs past the driving limit like the floor, so the follow camera never looks outside.
    wall(side,sign*1.8,15.6);
    // Corner shade where the walls meet.
    art(back,"fade",sign*7.5,2.67,.056,5.2,1,0x0b0817,.6,true).rotation.z=sign*Math.PI/2;
    art(side,"fade",-sign*5.5,2.67,.056,5.2,1,0x0b0817,.6,true).rotation.z=-sign*Math.PI/2;
    // A surface-run conduit with its clamps and one labelled junction box.
    drum(side,0x8b9db0,0,4.82,.1,.04,11.7).rotation.z=Math.PI/2;
    for(const x of [-4.4,-1.5,1.4,4.3]) box(side,ink,x,4.82,.09,.09,.13,.1);
    box(side,0x51677a,sign*2.6,4.82,.11,.36,.27,.17,.02);
    box(side,yellow,sign*2.6,4.82,.202,.13,.11,.012);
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
  // Paint scraped off staff carts at bumper height. side, world z, height, color.
  /** @type {Array<[number, number, number, string]>} */
  const scrapes=[[-1,-.85,.78,"pink"],[-1,2.12,.64,"blue"],[1,-3.3,.72,"yellow"],[1,3.1,.6,"green"],[-1,5.2,.7,"yellow"]];
  for(const [sign,z,y,tone] of scrapes) {
    art(sides[sign],"transfer",sign*z,y,.06,.95,.34,CART_COLORS[tone].hex,.62);
  }
  art(back,"transfer",-1.08,.66,.02,.86,.3,CART_COLORS.pink.hex,.55);
  art(back,"chips",1.1,.56,.02,1.1,.8,0xffffff,.8);
  // Tire arcs on the busy lanes and the coffee nobody mopped.
  const floorMark=(name,x,z,size,turn,tint,alpha)=>
    art(root,name,x,.004,z,size,size,tint,alpha,true).rotation.set(-Math.PI/2,0,turn);
  for(const [x,z,turn,size] of [[-2.5,-2.2,.5,1.6],[2,-2.7,-.7,1.4],[-4.2,1.6,2.3,1.8],[2.7,2.9,-2.1,1.6],[4.8,-.5,1.7,1.3]]) {
    floorMark("skid",x,z,size,turn,0x100c1c,.34);
  }
  for(const [x,z,size,alpha] of [[-6.1,3.8,.85,.58],[-5.45,3,.46,.46],[-6.25,2.35,.32,.5],[5.9,4.5,.7,.32]]) {
    floorMark("stain",x,z,size,x,0x3b1f12,alpha);
  }
  // Glass in the return window.
  art(back,"glare",0,2.29,-.03,3.44,2.3,0xffffff,.9,true);
  for(const [x,z] of [[-2.55,-1.5],[2.55,-1.5],[0,2.4]]) {
    box(ceiling,steel,x,5.26,z,.94,.06,.94,.02);
    box(ceiling,ink,x,5.228,z,.8,.012,.8);
    for(let i=-3;i<=3;i++) box(ceiling,0x8fa2ae,x,5.215,z+i*.11,.78,.018,.05);
  }
  // The rubber mat and brass floor lettering are flush with the driving surface.
  box(root,0x243645,0,.009,-4.95,3.6,.018,1.36,.008,"paint");
  const floorText = label(root,0,.022,-4.95,3.45,.78,"#253744","#ecbc66","WHEELS ONLY");
  floorText.rotation.x=-Math.PI/2;
  // Deadpan corporate safety sign raised cleanly beside the Punch Clock (clear of clock & stripe).
  const safetySign = decal(back,-7.38,3.12,.03,.84,1.06,(c,u,v)=>{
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
  safetySign.name="Safety sign";
  if(progress.chapter===2) {
    // Earl's camera over the lockers. It has never blinked either.
    const camera=group(root,4.42,3.78,-5.32);
    camera.name="Break room camera";
    box(camera,steel,0,.1,-.12,.09,.09,.42,.02);
    const head=group(camera,0,0,.2,.62);
    head.rotation.order="YXZ";
    head.rotation.x=.42;
    box(head,cream,0,0,0,.36,.29,.62,.035);
    box(head,0x1b3566,0,.165,.05,.43,.04,.76,.012);
    drum(head,ink,0,0,.36,.105,.13,true);
    drum(head,mint,0,0,.432,.07,.012,true);
    kit.ball(head,coral,.12,.08,.32,.026,"lamp");
  }
  if(progress.earlDefeated) {
    // Positioned in the open wall bay between Trophy Shelf / CHAMPION plaque and Microwave Rules.
    const copy=group(root,7.94,0,2.87,-Math.PI/2);
    copy.name="Photocopied log";
    decal(copy,0,2.77,.03,.8,1.04,(c,u,v)=>{
      c.fillStyle="#f3f1ea"; c.fillRect(0,0,u,v);
      c.fillStyle="#3b3d44"; c.fillRect(0,0,u,18); c.fillRect(0,0,12,v);
      type(c,"RECYCLING LOG",u/2,92,54,"#2a2c33",u-70);
      for(let i=0;i<4;i++){ c.fillStyle="#8b8d93"; c.fillRect(66,150+i*34,u-132,9); }
      type(c,"IN   12",u/2,368,96,"#2a2c33",u-120);
      type(c,"OUT   0",u/2,486,96,"#2a2c33",u-120);
      c.strokeStyle="#c8232f"; c.lineWidth=13;
      c.beginPath(); c.ellipse(u/2,486,190,62,-.05,0,Math.PI*2); c.stroke();
      type(c,"COPY",u/2,602,40,"#8b8d93",u-160);
    }).rotation.z=.04;
    box(copy,steel,0,3.27,.05,.16,.07,.03,.008);
  }
  const left=group(root,-7.94,0,5.15,Math.PI/2);
  decal(left,0,2.43,.03,1.42,1.8,progress.chapter===2?drawBreakPolicy:(c,u,v)=>{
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

function drawBreakPolicy(c,u,v){
  c.fillStyle="#10233d"; c.fillRect(0,0,u,v);
  c.strokeStyle="#ffd85e"; c.lineWidth=14; c.strokeRect(16,16,u-32,v-32);
  type(c,"OVERNIGHT SECURITY",u/2,88,42,"#ffd85e",u-70);
  c.fillStyle="#ffd85e"; c.beginPath(); c.arc(u/2,286,132,0,Math.PI*2); c.fill();
  c.fillStyle="#10233d"; c.beginPath(); c.arc(u/2,286,112,0,Math.PI*2); c.fill();
  type(c,"15",u/2,294,150,"#ffd85e",200);
  type(c,"MINUTES MEANS",u/2,490,54,"#f4ecd2",u-70);
  type(c,"FIFTEEN.",u/2,564,74,"#f4ecd2",u-70);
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

function fridgeNotice(c,w,h,missing) {
  if(missing){
    // The two pins in Late sit just inside this print at 48% scale.
    c.translate(25,14);c.scale(.9,.9);
    c.fillStyle="#10192b77";c.fillRect(5,6,w,h);
    c.fillStyle="#17364b";c.fillRect(0,0,w,h);
    c.fillStyle="#eddcb9";c.fillRect(10,10,w-20,h-20);
    c.fillStyle="#c73a42";c.fillRect(32,65,w-64,99);
    type(c,"MISSING",w/2,117,73,"#fff7db",w-100);
    type(c,"DENNIS",w/2,234,64,"#232238",w-106);
    drawMissingFruit(c);
    type(c,"HAVE YOU SEEN ME?",w/2,627,39,"#832226",w-90);
    c.fillStyle="#294359";
    for(let i=0;i<5;i++)c.fillRect(85,692+i*16,335,6);
  }else{
    c.translate(257,180);c.rotate(-.043);
    c.fillStyle="#10243880";c.fillRect(-161,-90,336,217);
    c.fillStyle="#fff1c9";c.fillRect(-168,-100,336,217);
    c.fillStyle="#c53938";c.fillRect(-155,-81,310,95);
    type(c,"LUNCH",0,-28,76,"#fff2c8",274);
    type(c,"STAFF ONLY",0,63,52,"#20334a",287);
  }
}

function buildStaffFridge(root,kit,p) {
  const {group,box,drum,lathe,art,decal,shadow}=kit;
  const ink=0x162738, enamel=0x226474, rim=0x8cdacb, steel=0xc4d4dc, ivory=0xffefcb;
  const red=0xdb453f, gold=0xffb83e;
  const width=1.96, height=2.8, sill=.24, shut=sill+height/2;

  // Match the vending bay depth without shrinking the stock. The slight toe-in
  // leaves the near rail behind x=-6.68 and the back clear of the masonry.
  const fridge=group(root,-7.585,0,-2.51,Math.PI/2-.205);
  fridge.name="Staff fridge";

  function cabinet() {
    shadow(fridge,0,.02,2.97,1.64);
    // A folded enamel case, insulated liner and recessed toe kick.
    box(fridge,ink,0,.1,.21,2.03,.2,.72,.04);
    box(fridge,enamel,0,1.84,-.145,2.18,3.29,.068,.029);
    // The full-depth compressor hood also carries the existing employee photo.
    box(fridge,rim,0,3.334,.323,2.22,.433,1.004,.088);
    box(fridge,ink,0,3.33,.821,2.1,.36,.079,.038);
    box(fridge,steel,0,3.136,.83,2.06,.027,.062,.009);
    box(fridge,enamel,0,3.33,.86,2.04,.305,.03,.014);
    decal(fridge,0,3.33,.877,1.99,.268,(c,w,h)=>{
      c.fillStyle="#103847";c.fillRect(0,0,w,h);
      for(const x of [5,w-63]){
        for(let i=0;i<3;i++){
          c.fillStyle=["#fb654b","#ffbd45","#8fe8df"][i];c.fillRect(x,17+i*17,58,10);
        }
      }
      type(c,"STAFF REFRESHMENTS",w/2,h*.53,48,"#fff2c3",366);
    },true);
    box(fridge,ink,0,3.118,.679,1.9,.031,.24,.011);
    for(let i=-8;i<=8;i++)box(fridge,steel,i*.106,3.097,.679,.019,.015,.205);
    // Evaporator vents and temperature dial above the top tray.
    box(fridge,0x446270,0,2.931,.008,1.53,.185,.22,.042);
    for(let i=0;i<3;i++)box(fridge,ink,-.13,2.884+i*.046,.119,1.115,.023,.018);
    drum(fridge,ink,.567,2.931,.121,.081,.071,true);
    drum(fridge,ivory,.567,2.931,.168,.066,.062,true);
    box(fridge,red,.58,2.954,.206,.014,.049,.013).rotation.z=-.52;
    // Cold light is baked into the liner. No extra lights on the room or carts.
    decal(fridge,0,1.65,-.108,1.93,2.87,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h);
      g.addColorStop(0,"#234a5d");g.addColorStop(.16,"#79bbc4");g.addColorStop(.85,"#417d91");g.addColorStop(1,"#23394c");
      c.fillStyle=g;c.fillRect(0,0,w,h);
      for(let x=14;x<w;x+=22){
        c.fillStyle="#133c542c";c.fillRect(x,0,8,h);
        c.fillStyle="#d5ffff35";c.fillRect(x+8,0,2,h);
      }
    },true);
    for(const side of [-1,1]){
      box(fridge,enamel,side*1.025,1.68,.192,.154,2.996,.74,.044);
      box(fridge,rim,side*.938,1.66,.173,.03,2.82,.59);
      box(fridge,ink,side*1.015,1.655,.57,.157,2.88,.063,.019);
      box(fridge,steel,side*1.07,1.66,.588,.054,2.92,.062,.016);
      box(fridge,0xd7fffa,side*.912,1.65,.36,.022,2.77,.042,0,"lamp");
      for(const y of [.38,2.92])drum(fridge,ink,side*1.067,y,.62,.014,.009,true);
      // Stamped service panel and a faded racing stripe on each return.
      box(fridge,rim,side*1.103,2.89,.186,.009,.044,.626);
      box(fridge,gold,side*1.103,2.832,.186,.009,.024,.626);
      box(fridge,ink,side*1.102,.663,.131,.012,.489,.572,.006);
      for(let i=0;i<6;i++)box(fridge,enamel,side*1.112,.489+i*.068,.131,.018,.047,.529,.006);
      art(fridge,"chips",side*1.123,.64,.142,.67,.68,0xffffff,.56).rotation.y=side*Math.PI/2;
      art(fridge,"scratch",side*1.104,1.31,.142,.64,.45,0xffffff,.25).rotation.y=side*Math.PI/2;
    }
    // Return air passes through a recessed grille below the shutter pocket.
    box(fridge,enamel,0,.185,.148,2.2,.238,.772,.045);
    box(fridge,ink,0,.196,.622,2.03,.253,.027,.012);
    for(const y of [.123,.174,.225,.276])box(fridge,steel,0,y,.642,1.92,.018,.039).rotation.x=.28;
    for(const x of [-.57,0,.57])box(fridge,enamel,x,.196,.644,.032,.244,.04);
    for(const side of [-1,1]){
      box(fridge,enamel,side*1.03,.193,.578,.075,.26,.153,.026);
    }
    if(p.garyDefeated){
      // Gary's old impact mark follows the right guide, clear of the poster.
      art(fridge,"chips",1.07,2.72,.621,.051,.45,0xffffff,.98);
      art(fridge,"scratch",1.016,2.585,.605,.106,.228,0xffd3af,.88);
      for(const [y,angle] of [[2.67,-.47],[2.612,.57],[2.55,-.31]]){
        box(fridge,ink,1.068,y,.621,.015,.076,.006).rotation.z=angle;
      }
    }
  }

  function stockShelves() {
    const base=.348, lunch=1.094, top=1.976;
    for(const y of [base,lunch,top]){
      // The wire crowns define the product contact plane.
      box(fridge,0x598899,0,y-.042,.178,1.87,.037,.564);
      for(let i=-7;i<=7;i++)box(fridge,steel,i*.12,y-.012,.178,.017,.024,.564);
      for(const side of [-1,1])box(fridge,ink,side*.903,y-.041,.173,.054,.092,.56);
      box(fridge,ink,0,y-.038,.468,1.87,.084,.053,.01);
      box(fridge,steel,0,y-.003,.489,1.86,.03,.044,.012);
      art(fridge,"fade",0,y-.138,-.104,1.86,.2,0x112844,.67,true).rotation.z=Math.PI;
    }
    // Keep the empty plate and food stain as the missing-person clue.
    const plate=top+.046;
    box(fridge,ivory,0,top+.023,.18,1.56,.046,.55,.021);
    art(fridge,"blob",0,plate+.001,.205,1.26,.46,0x532820,.48).rotation.x=-Math.PI/2;
    if(!p.dennisMissing){
      const fruit=looseBanana(true);
      fruit.name="Dennis";
      fruit.scale.setScalar(1.4);
      fruit.geometry.computeBoundingBox();
      fruit.position.set(.04,plate-fruit.geometry.boundingBox.min.y*fruit.scale.y,.18);
      fruit.rotation.y=-.073;
      fridge.add(fruit);
    }

    function stock(name,x,y,z,w,d,turn=0){
      const item=group(fridge,x,y,z,turn);
      item.name=name;
      art(item,"blob",0,.001,0,w,d,0x142139,.84,true).rotation.x=-Math.PI/2;
      return item;
    }

    // Tea and a citrus soda. Shoulders, tamper rings and a fluted heel.
    for(const [x,z,drink,cap,fruit] of [[-.728,.167,0x843e19,0xb23a30,gold],[-.421,.221,0xf4861f,0x32ac86,0xea5c13]]){
      const bottle=stock("Chilled bottle",x,base,z,.39,.37);
      lathe(bottle,drink,0,0,0,[[0,0],[.112,0],[.137,.026],[.137,.061],[.13,.074],[.134,.094],
        [.134,.377],[.138,.395],[.127,.431],[.072,.493],[.056,.516],[.056,.553],[0,.553]]);
      drum(bottle,cap,0,.551,0,.068,.022);
      drum(bottle,cap,0,.6,0,.071,.064);
      drum(bottle,ivory,0,.235,0,.136,.189);
      drum(bottle,cap,0,.166,0,.137,.021);
      drum(bottle,fruit,0,.247,.134,.054,.009,true);
      drum(bottle,ivory,0,.247,.14,.035,.004,true);
      for(const turn of [0,Math.PI/3,-Math.PI/3])box(bottle,fruit,0,.247,.143,.011,.084,.003).rotation.z=turn;
      box(bottle,0x389e5c,.032,.305,.137,.062,.025,.012,.006).rotation.z=.34;
    }

    // A short row of matte red cans. The tab and rolled rims stay metallic.
    for(const [x,z,yaw] of [[.065,.097,.4],[.372,.266,-.18],[.682,.207,.15]]){
      const can=stock("Rush",x,base,z,.34,.34,yaw);
      lathe(can,red,0,0,0,[[0,0],[.092,0],[.112,.036],[.112,.37],[.095,.402],[0,.402]],"paint");
      drum(can,steel,0,.409,0,.1,.018);
      drum(can,steel,0,.01,0,.099,.02);
      box(can,ink,0,.419,.037,.046,.006,.064,.003);
      box(can,steel,0,.426,-.009,.038,.008,.067);
      for(const y of [.086,.306])drum(can,gold,0,y,0,.113,.014);
      box(can,ivory,-.012,.229,.112,.052,.115,.006).rotation.z=-.48;
      box(can,gold,.01,.165,.113,.047,.108,.006).rotation.z=-.48;
    }

    // A folded lunch sack with its owner's name on a torn strip of tape.
    const bag=stock("Paper lunch",-.601,lunch,.188,.59,.55,-.09);
    kit.profile(bag,0xcc8645,0,[[-.177,0],[.177,0],[.169,.317],[.04,.49],[-.044,.49],[-.171,.335]],.43,"paint");
    for(const side of [-1,1]){
      kit.profile(bag,0x9f5b30,side*.215,[[-.135,.03],[.135,.03],[0,.352]],.003,"paint");
    }
    box(bag,0xa26437,0,.463,.038,.44,.094,.078,.008,"paint");
    box(bag,0xe4a361,0,.505,.018,.452,.067,.122,.013,"paint");
    box(bag,red,-.073,.506,.06,.093,.074,.06,.007);
    decal(bag,0,.192,.176,.352,.121,(c,w,h)=>{
      c.fillStyle="#fff1bc";c.fillRect(0,0,w,h);
      type(c,"KEVIN",w/2,h*.53,126,"#172944",451);
    },false,256).rotation.z=.086;

    // Two halves cut diagonally. Thin fillings follow the bread's cut edge.
    const lunchbox=stock("Club sandwich",.569,lunch,.172,.62,.56,.074);
    box(lunchbox,0x2d9197,0,.063,0,.524,.126,.425,.033);
    box(lunchbox,rim,0,.135,0,.553,.041,.45,.016);
    for(const side of [-1,1]){
      const half=group(lunchbox,side*.078,.155,-side*.074,1.085);
      const slice=[[0,0],[.316,0],[0,.334]];
      for(const [x,thickness,color] of [[-.057,.05,0xd08846],[.057,.05,0xd08846],[0,.024,0xf0675c],[-.022,.02,0x85b841],[.022,.02,gold]]){
        const layer=kit.profile(half,color,x,slice,thickness,"paint");
        layer.position.z=-.158;
        // Lettuce and cheese extend past the cut edge.
        if(Math.abs(x)<.05)layer.scale.set(1,1.04,1.04);
      }
      for(const x of [-.084,.084]){
        kit.profile(half,ivory,x,[[.017,.018],[.278,.018],[.017,.295]],.006,"paint").position.z=-.158;
      }
    }

    if(!p.garyDefeated)return;
    const milk=stock("Sunglasses milk",-.037,lunch,.204,.55,.53,-.08);
    const blue=0x258dc4;
    box(milk,ivory,0,.273,0,.411,.546,.392,.012,"paint");
    box(milk,blue,0,.105,0,.417,.158,.398,.006,"paint");
    kit.profile(milk,ivory,0,[[-.196,.54],[0,.7],[.196,.54]],.405,"paint");
    for(const side of [-1,1]){
      box(milk,blue,0,.622,side*.098,.42,.022,.258).rotation.x=side*.685;
      box(milk,ink,.108*side,.384,.211,.203,.157,.047,.022);
      box(milk,0x183456,.108*side,.381,.232,.167,.119,.019,.009);
      box(milk,0x8ae3ee,.108*side-.026,.39,.244,.033,.078,.006).rotation.z=-.52;
      box(milk,ink,.217*side,.436,.078,.027,.048,.292,.008);
    }
    box(milk,ink,0,.441,.218,.446,.044,.043,.012);
    box(milk,ivory,0,.717,0,.416,.056,.026,.006);
    decal(milk,0,.105,.201,.39,.145,(c,w,h)=>{
      c.fillStyle="#136aa6";c.fillRect(0,0,w,h);
      type(c,"MILK",w/2,h*.52,153,"#fff8df",446);
    },false,256);
  }

  // A deep roll-down door keeps the narrow aisle clear. Batch its identical
  // sections top to bottom so the grille can swallow whole slats in one draw.
  function shutter(hardware) {
    const slats=group(hardware);
    const count=22, pitch=height/count;
    for(let i=0;i<count;i++){
      const y=height/2-(i+.5)*pitch;
      box(slats,enamel,0,y,-.051,width,pitch,.09,.014);
      for(const side of [-1,1])box(slats,rim,side*.912,y,-.006,.018,pitch-.022,.004);
    }
    kit.batch(slats);
    const geo=slats.children[0].geometry;
    const perSlat=geo.attributes.position.count/count;
    return travel=>geo.setDrawRange(0,Math.ceil((height-travel)/pitch)*perSlat);
  }

  cabinet();
  stockShelves();

  // Late repositions this assembly as a paper poster and supplies its own glass
  // at z=.627. Everything except the paper must disappear with Fridge hardware.
  const door=group(fridge,0,shut,.631);
  door.name="Fridge door";
  const paper=decal(door,0,0,0,width,height,(c,w,h)=>fridgeNotice(c,w,h,p.garyDefeated),false,p.garyDefeated ? 1536 : 512,false);
  const hardware=new THREE.Group();
  hardware.name="Fridge hardware";
  // The pull, rubber seal, end guides and magnets ride on the leading slat.
  box(hardware,ink,0,1.425,-.051,2.004,.076,.112,.023);
  box(hardware,rim,0,1.398,.008,1.99,.094,.092,.023);
  box(hardware,steel,0,1.433,.048,1.89,.02,.023,.008);
  for(const side of [-1,1]){
    box(hardware,ink,side*.434,1.397,.073,.121,.093,.12,.025);
    drum(hardware,steel,side*.434,1.397,.136,.048,.035,true);
    drum(hardware,ink,side*.434,1.397,.156,.015,.008,true);
    const x=side*(p.garyDefeated ? .666 : .422), y=p.garyDefeated ? 1.242 : 1.118;
    drum(hardware,ink,x,y,.012,.068,.023,true);
    drum(hardware,side<0?red:gold,x,y,.032,.058,.029,true);
  }
  drum(hardware,steel,0,1.397,.125,.038,.869).rotation.z=Math.PI/2;
  drum(hardware,enamel,0,1.397,.125,.045,.62).rotation.z=Math.PI/2;
  art(hardware,"scratch",.63,1.395,.056,.296,.073,0xffffff,.4);
  kit.batch(hardware);
  const feed=shutter(hardware);

  function updateFridge(dt,elapsed,open) {
    const target=open ? -1 : p.dennisMissing ? shut : .51;
    const y=p.reducedMotion||!elapsed ? target : THREE.MathUtils.damp(door.position.y,target,9,dt);
    if(y===door.position.y)return;
    door.position.y=y;
    // Feed the sheet into the slot without stretching the print or crossing the floor.
    const travel=shut-y;
    feed(travel);
    paper.position.y=travel/2;
    paper.scale.y=1-travel/height;
    const map=paper.material.map;
    if(map){
      map.repeat.y=paper.scale.y;
      map.offset.y=1-paper.scale.y;
    }
  }
  return {door,hardware,updateFridge};
}

function staffCorner(root,kit,p) {
  const {group,box,label}=kit;
  for(const {id,x,z} of staffParking(p.chapter)) {
    const space=group(root,x,0,z);
    // Gary lost his office. He parks where Wayne used to.
    const demoted=id==="gary";
    const paint=demoted?0x35b457:0xffcf51;
    for(const side of [-1,1]) {
      box(space,paint,side*.84,.025,0,.046,.012,1.88,0,"paint");
      box(space,paint,side*.66,.025,-.94,.4,.012,.05,0,"paint");
    }
    const tag=label(space,0,.035,.96,1.72,.39,"#2a2438","#fff1c8",demoted?"GARY · TEMP":id.toUpperCase(),true);
    tag.rotation.x=-Math.PI/2;
    tag.name=id+" parking";
  }

  return buildStaffFridge(root,kit,p);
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

// Name plates and one keepsake per locker: Kevin's flyer, your shift card and Wayne's warning.
// The three doors share one print, at 275 drawing units a meter from its top left corner.
function drawLockerDoors(c,owners,p) {
  owners.forEach((name,i)=>{
    const x=82+i*174;
    c.fillStyle="#fff4dd"; c.fillRect(x-63,37,126,52);
    type(c,name,x,65,34,"#2c3547",116);
  });
  // Each drawing is authored 512 wide and pinned on by its middle.
  const stick=(draw,x,y,w,h,turn)=>{
    c.save();
    c.translate(x,y);
    c.rotate(turn);
    c.scale(w/512,w/512);
    c.translate(-256,-h*256/w);
    draw(c,512,h*512/w,p);
    c.restore();
  };
  stick(drawDjFlyer,82,264,124,176,-.04);
  stick(drawShiftCard,256,264,135,209,0);
  if(p.chapter===2) stick(drawVacancy,430,242,130,130,-.05);
  else stick(drawSoupNote,430,242,124,116,.06);
}

function drawDjFlyer(c,u,v) {
  c.fillStyle="#2a1d45"; c.fillRect(0,0,u,v);
  c.fillStyle="#0e0b1a"; c.beginPath(); c.arc(u/2,v*.47,u*.37,0,Math.PI*2); c.fill();
  c.strokeStyle="#ffffff2c"; c.lineWidth=5;
  for(const r of [.31,.25,.19]) { c.beginPath(); c.arc(u/2,v*.47,u*r,0,Math.PI*2); c.stroke(); }
  c.fillStyle="#ff2bd6"; c.beginPath(); c.arc(u/2,v*.47,u*.13,0,Math.PI*2); c.fill();
  c.fillStyle="#2a1d45"; c.beginPath(); c.arc(u/2,v*.47,u*.028,0,Math.PI*2); c.fill();
  type(c,"DJ KEVIN",u/2,v*.11,100,"#ffe53d",u-40);
  type(c,"ALL BANGERS",u/2,v*.85,62,"#22e6ff",u-40);
  type(c,"NO REQUESTS",u/2,v*.94,42,"#fff4dd",u-60);
}

function drawShiftCard(c,u,v,p) {
  c.fillStyle="#fff4d8"; c.fillRect(0,0,u,v);
  c.fillStyle="#cd4754"; c.fillRect(0,0,u,v*.2);
  type(c,"MY SHIFTS",u/2,v*.105,76,"#fff4d8",u-40);
  [[.2,.38],[.5,.38],[.8,.38],[.35,.61],[.65,.61]].forEach(([fx,fy],i)=>{
    const x=u*fx, y=v*fy, r=u*.13;
    c.strokeStyle="#2c354766"; c.lineWidth=7;
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.stroke();
    if(i>=p.completed) { type(c,String(i+1),x,y,62,"#2c354766",r); return; }
    c.fillStyle="#ffb400"; c.strokeStyle="#7a4b00"; c.lineWidth=6;
    c.beginPath();
    for(let k=0;k<10;k++) {
      const a=-Math.PI/2+k*Math.PI/5, q=k%2?r*.48:r*1.08;
      c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q);
    }
    c.closePath(); c.fill(); c.stroke();
  });
  type(c,`${p.wins} ${p.wins===1?"WIN":"WINS"}`,u/2,v*.86,104,"#2c3547",u-40);
}

// Nobody took his soup note down until the locker was empty.
function drawVacancy(c,u,v) {
  c.fillStyle="#f4f0e2"; c.fillRect(0,0,u,v);
  c.strokeStyle="#b12a45"; c.lineWidth=16; c.strokeRect(22,22,u-44,v-44);
  type(c,"LOCKER",u/2,v*.27,88,"#3a2746",u-90);
  type(c,"EMPTY",u/2,v*.53,124,"#b12a45",u-90);
  type(c,"DO NOT ASK",u/2,v*.8,68,"#3a2746",u-90);
}

function drawSoupNote(c,u,v) {
  c.fillStyle="#ffe36a"; c.fillRect(0,0,u,v);
  c.fillStyle="#ffffff70"; c.fillRect(u*.34,0,u*.32,v*.09);
  type(c,"WAYNE'S SOUP",u/2,v*.27,68,"#3a2746",u-30);
  type(c,"DO NOT",u/2,v*.55,104,"#b12a45",u-30);
  type(c,"TOUCH.",u/2,v*.81,104,"#b12a45",u-30);
}

function buildStations(root,kit,p) {
  const {group,box,drum,ball,lathe,profile,tube,ring,art,decal,label}=kit;
  // A wall time clock: the card rack on the left, the recorder and its card slot on the right.
  const clock=group(root,-5.9,0,-5.4);
  box(clock,0x34435a,0,1.93,-.5,2.04,2.75,.08,.04);
  for(const y of [.62,3.24]) box(clock,0x232c40,0,y,-.45,2.04,.09,.03);
  for(const x of [-.96,.96]) for(const y of [.76,3.1]) ball(clock,steel,x,y,-.45,.03);
  label(clock,0,3.02,-.45,1.5,.32,"#ffbf40","#321f32","PUNCH IN",true);
  box(clock,0x718292,-.52,1.75,-.44,.9,1.9,.04,.02);
  decal(clock,-.52,2.56,-.415,.78,.13,(c,u,v)=>{
    ["IN","OUT"].forEach((word,i)=>{
      const x=i*u*.564;
      c.fillStyle=i?"#fb5344":"#58e1cc"; c.fillRect(x,0,u*.436,v);
      type(c,word,x+u*.218,v*.53,v*.73,i?"#fff4dd":"#202138",u*.4);
    });
  },false,512,false);
  for(const [column,x] of [-.74,-.3].entries()) for(let j=0;j<6;j++){
    const y=.98+j*.25, seat=column*6+j, lean=Math.sin(seat*2.7);
    if(seat%5!==3){
      const card=group(clock,x+lean*.01,y+.1,-.395);
      card.rotation.z=lean*.05;
      box(card,cream,0,0,0,.27,.2,.012,0,"paint");
      box(card,[coral,mint,yellow,0x658ed1][seat%4],0,.07,.008,.27,.04,.006,0,"paint");
      for(let k=0;k<2;k++) box(card,0x6f6472,-.02,.022-k*.03,.008,.17,.01,.004);
    }
    box(clock,steel,x,y,-.375,.36,.11,.075,.012);
  }
  // The recorder: enamel case, dial behind glass, and a card standing in the slot.
  box(clock,0xe6d9bb,.5,2.02,-.27,1,1.5,.38,.1);
  box(clock,0x8d8372,.5,2.8,-.27,.8,.09,.32,.03);
  drum(clock,steel,.5,2.36,-.075,.37,.05,true);
  drum(clock,ink,.5,2.36,-.055,.33,.05,true);
  decal(clock,.5,2.36,-.025,.63,.63,(c,u,v)=>{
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
  art(clock,"glare",.5,2.36,-.02,.43,.43,0xffffff,.55,true);
  box(clock,0x3b3848,.5,1.62,-.02,.68,.2,.16,.04);
  box(clock,ink,.5,1.722,0,.38,.014,.05);
  art(clock,"timeCard",.5,1.84,0,.27,.29).rotation.z=-.07;
  ball(clock,mint,.23,1.62,.062,.032,"lamp");
  ball(clock,coral,.77,1.62,.062,.032,"lamp");
  box(clock,coral,.5,1.42,-.065,.36,.09,.05,.03);
  drum(clock,steel,.87,1.39,-.075,.03,.02,true);
  // The stand under it: sign-in clipboard, a pencil and a forgotten cup.
  box(clock,0x2e4a5a,.5,.5,-.24,.92,.84,.44,.04);
  box(clock,ink,.5,.66,-.016,.8,.016,.012);
  for(const y of [.44,.78]) box(clock,steel,.5,y,0,.22,.032,.035,.01);
  for(const x of [.12,.88]) box(clock,ink,x,.04,-.24,.08,.08,.4);
  art(clock,"chips",.5,.45,-.012,.86,.6,0xffffff,.7);
  const pad=group(clock,.34,.93,-.2);
  pad.rotation.y=.25;
  box(pad,0x9a6040,0,.012,0,.34,.024,.28,.006,"wood");
  box(pad,cream,0,.027,.01,.28,.006,.22,0,"paint");
  box(pad,steel,0,.036,-.1,.12,.018,.04);
  drum(clock,yellow,.46,.985,-.1,.012,.22).rotation.z=Math.PI/2;
  lathe(clock,cream,.8,.92,-.24,[[0,0],[.05,0],[.067,.16],[0,.16]]);
  drum(clock,coral,.8,1,-.24,.063,.05);
  // Spoiled cards in a wire bin under the rack.
  lathe(clock,0x5e6b78,-.72,0,-.2,[[0,0],[.13,0],[.17,.42],[.155,.42],[.12,.03],[0,.03]]);
  for(const [x,y,z,r] of [[-.76,.39,-.2,.07],[-.66,.35,-.16,.06],[-.7,.43,-.26,.055]]) ball(clock,cream,x,y,z,r);

  const board=group(root,-3.1,0,-5.42);
  for (const x of [-.8,.8]) {
    box(board,ink,x,1.59,0,.085,3.17,.115);
    box(board,ink,x,.059,0,.29,.105,.96,.044);
  }
  box(board,0x294458,0,2,.064,2.28,2.76,.239,.055);
  box(board,0xcf945f,0,2,.186,2.12,2.55,.064,0,"paint");
  art(board,"cork",0,2,.2195,2.11,2.54);
  // Marker tray, eraser and the frame screws.
  box(board,steel,0,.6,.24,1.98,.045,.17,.012);
  [coral,mint,0x658ed1].forEach((tint,i)=>{ drum(board,tint,-.56+i*.25,.652,.27,.028,.19).rotation.z=Math.PI/2; });
  box(board,0x283241,.54,.662,.27,.27,.075,.09,.022);
  for(const x of [-1.075,1.075]) for(const y of [.72,3.28]) ball(board,steel,x,y,.19,.032);
  label(board,0,3.01,.232,2.03,.39,"#283241","#ffe2a4","SHIFT SCHEDULE",true);
  const rounds=chapterOf(p.chapter).schedule.map(({levelId})=>ROUND_NAMES[levelId]);
  rounds.forEach((name,i)=>{
    const sheet = group(board,0,2.572-i*.328,.239);
    sheet.rotation.z = .013*Math.sin(i*5);
    label(sheet,0,0,0,1.896,.304,i<p.completed?"#83cfac":"#f4deb1","#242138",`0${i+1}   ${name}   ${i<p.completed?" / OK":""}`);
    ball(sheet,i<p.completed?mint:coral,-.99,0,.03,.042);
  });
  label(board,0,.913,.23,1.95,.26,"#ffc555","#2e2139",p.qualified?(p.chapter===2?"REPORT TO SECURITY":"REPORT TO PRODUCE"):`${p.completed} OF 5   •   ${cupPlayerName()}`);

  const locker=group(root,3.1,0,-5.4);
  box(locker,0x163944,0,1.73,0,1.95,3.34,1.05,.061);
  const owners=["KEVIN",cupPlayerName().toUpperCase(),p.chapter===2?"VACANT":"WAYNE"];
  for(let i=-1;i<=1;i++){
    const door = group(locker,i*.631,0,.543);
    box(door,i===0?0x15a799:0x32807e,0,1.733,0,.588,3.239,.061,.021);
    for(let j=0;j<4;j++) for(const y of [.347,2.67]){
      box(door,ink,0,y+.082*j,.036,.39,.04,.018);
      box(door,0x70c4b8,0,y+.082*j+.018,.046,.424,.018,.02);
    }
    // Handles sit low, under each door's one keepsake.
    box(door,steel,.173,1.03,.044,.112,.34,.079,.026);
    box(door,ink,.173,1.08,.093,.064,.17,.031);
    box(door,yellow,.173,.91,.104,.145,.14,.083,.015);
    for(const y of [.814,2.37]) box(door,0x81a1a2,-.285,y,.04,.048,.167,.034);
  }
  // Sloped tops, hinges, feet and a shift's worth of dents on the doors.
  for(let i=-1;i<=1;i++){
    profile(locker,0x1d4752,i*.631,[[-.5,3.39],[.57,3.39],[-.5,3.505]],.6);
    for(const y of [.56,2.92]) drum(locker,steel,i*.631-.3,y,.572,.023,.17);
    art(locker,"chips",i*.631,.66,.577,.56,.66,0xffffff,.9);
    art(locker,"scratch",i*.631+.03,1.3,.577,.5,.72,0xffffff,.6);
  }
  for(const x of [-.86,.86]) box(locker,ink,x,.035,.33,.15,.07,.3,.015);
  label(locker,0,3.17,.6,1.86,.27,"#163744","#75ffe6","LOCKERS",true);
  decal(locker,0,1.93,.6,1.86,1.5,c=>drawLockerDoors(c,owners,p),false,1024,false);

  const arcade=group(root,5.9,0,-5.4);
  box(arcade,0x2a1d45,0,1.62,-.147,1.97,3.23,.872,.098);
  // Shaped side panels: kickplate, control deck, screen recess and marquee.
  const outline=[[-.6,0],[.52,0],[.52,1.04],[.8,1.16],[.8,1.32],[.44,1.54],[.37,2.66],[.66,2.78],[.66,3.37],[-.6,3.37]];
  for(const x of [-1.02,1.02]){
    profile(arcade,0x77245d,x,outline,.1);
    tube(arcade,0xff467a,outline.slice(1).map(([z,y])=>[x,y,z]),.03,64,"lamp");
  }
  art(arcade,"bolt",-1.073,1.75,-.04,.92,1.84).rotation.y=-Math.PI/2;
  for(let i=0;i<12;i++) for(const y of [2.8,3.315]) ball(arcade,i%2?cream:yellow,-.9+i*.1636,y,.578,.022,"lamp");
  // Coin door, lock and a kicked-in bottom plate.
  for(const y of [.53,1.07]) box(arcade,steel,0,y,.556,.66,.032,.05,.008);
  for(const x of [-.315,.315]) box(arcade,steel,x,.8,.556,.032,.56,.05,.008);
  for(const x of [-.133,.133]) box(arcade,steel,x,.93,.572,.036,.11,.02);
  drum(arcade,steel,0,.66,.57,.04,.03,true);
  box(arcade,steel,0,.1,.522,1.84,.17,.03,.008);
  art(arcade,"chips",0,.46,.513,1.6,.66,0xffffff,.85);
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
  ball(arcade,coral,-.51,1.79,.46,.098);
  for(let i=0;i<3;i++){
    drum(arcade,[yellow,mint,coral][i],.28+i*.172,1.512,.46,.062,.052);
    ring(arcade,ink,.28+i*.172,1.503,.46,.073,.012).rotation.x=Math.PI/2;
  }
  box(arcade,0x362344,0,.677,.392,1.745,1.175,.231);
  box(arcade,ink,0,.8,.529,.594,.5,.073);
  for(const x of [-.133,.133])box(arcade,coral,x,.84,.572,.095,.151,.028,0,"lamp");
}

function buildRefreshments(root,kit,vending,brewer,cups=null) {
  const {box,group,piece,drum,ball,ring,lathe,tube,art,label,decal,shadow}=kit;
  const vend=group(root,-7.24,0,.8,Math.PI/2);
  shadow(vend,0,0,3.2,1.89);
  if(vending){
    vending.rotation.y=-Math.PI/2;
    vending.scale.set(1.242,3.36,2.11);
    vending.position.y=1.683;
    for(const {material} of vending.children){
      if(material.name.includes("steelEnamel")){
        material.color.setHex(0x9c283f);
        material.roughness=.6;
      }
      if(material.name.includes("metal__glossy"))material.color.multiplyScalar(.27);
      if(material.name.includes("glass")){
        material.transparent=true;
        material.opacity=.06;
        material.depthWrite=false;
      }
    }
    vend.add(vending);
    // The stock model has six shelves and a six-column rack. The lettering
    // sits above the glass, clear of the card reader and delivery flap.
    label(vend,-.28,3.225,.553,1.39,.255,"#f04c50","#ffdda8","FRESH-ISH",true);
    box(vend,ink,-.28,.876,.585,1.346,.146,.07,.014);
    label(vend,-.28,.88,.624,1.15,.125,"#842535","#ffe1ad","NO REFUNDS");
    for(const x of [-.93,.366])box(vend,0xffc68a,x,2.03,.536,.022,2.14,.016,0,"lamp");
    art(vend,"glare",-.28,2.03,.54,1.3,2.14,0xffffff,.7,true);
    // Restore the keypad and coin return lost to mesh reduction.
    label(vend,.775,3.267,.55,.34,.079,"#842535","#ffe1ad","EXACT CHANGE");
    box(vend,ink,.775,2.553,.57,.358,.218,.048,.016);
    label(vend,.775,2.553,.597,.303,.109,"#10242d","#a3ffc9","$0.99",true);
    box(vend,steel,.775,2.302,.558,.154,.21,.042,.014);
    box(vend,ink,.775,2.302,.581,.026,.142,.016,.007);
    box(vend,steel,.775,1.036,.55,.37,.276,.045,.026);
    box(vend,ink,.775,1.036,.575,.313,.217,.045,.026);
    box(vend,0x454e67,.775,1.053,.595,.283,.152,.024,.014).rotation.x=-.24;
    box(vend,ink,.775,1.922,.561,.356,.282,.043,.011);
    box(vend,steel,.775,1.665,.573,.332,.054,.027,.01);
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)box(vend,cream,.68+j*.095,1.845+i*.078,.59,.069,.056,.025);
  }else{
    box(vend,0x9c283f,0,1.683,0,2.11,3.36,1.242,.111);
    box(vend,ink,-.177,1.995,.622,1.571,1.93,.033,.012);
    label(vend,0,3.104,.624,1.893,.342,"#f04c50","#ffdda8","FRESH-ISH",true);
    for(let i=0;i<4;i++){
      box(vend,steel,-.175,1.17+i*.475,.643,1.51,.044,.013);
      for(let j=0;j<4;j++)box(vend,0x3f475d,-.77+j*.395,1.335+i*.475,.643,.03,.215,.008);
    }
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)box(vend,cream,.717+j*.129,2.274+i*.128,.637,.084,.076,.048);
    box(vend,ink,.78,1.85,.627,.17,.241,.06);
    box(vend,ink,-.196,.649,.628,1.34,.405,.036);
    label(vend,-.205,.33,.625,1.143,.133,"#842535","#ffe1ad","NO REFUNDS");
    for(const x of [-.91,.56])box(vend,0xffc68a,x,2,.72,.034,1.87,.04,0,"lamp");
    for(const x of [-.975,.625]) box(vend,steel,x,1.995,.66,.045,1.98,.08,.012);
    for(const y of [1.02,2.975]) box(vend,steel,-.175,y,.66,1.645,.045,.08,.012);
    art(vend,"glare",-.175,2,.785,1.52,1.9,0xffffff,.9,true);
  }
  // One individually wrapped, questionably fresh sandwich.
  const lunch=vending?group(vend,-.28,1.832,.448):group(vend,-.165,1.725,.652);
  for(let i=0;i<3;i++){
    const slice=box(lunch,i===1?0x90be4b:cream,0,i*.072,0,.363,.074,.027);
    slice.rotation.z=-.097;
  }
  label(lunch,-.007,.075,.018,.201,.116,"#ff6531","#312744","-5%");

  // Cans below, bottles above and snack bags on top, each on its own wire coil.
  const flavors=[mint,coral,yellow,0x658ed1,0x9b6cff];
  const rows=vending?[0,1,3,4,5]:[0,2,3];
  const columns=vending?6:5;
  for(const row of rows)for(let i=0;i<columns;i++){
    const tint=flavors[(i*2+row)%5];
    const slot=vending?group(vend,-.84+i*.224,.975+row*.369,.42):group(vend,-.78+i*.303,1.17+row*.475,.665);
    if(vending){
      slot.scale.setScalar(.75);
      ring(slot,steel,0,.208,.096,.091,.011);
    }else {
      const coil=Array.from({length:37},(_,k)=>{
        const a=k/36*Math.PI*6;
        return [.058*Math.cos(a),.082+.058*Math.sin(a),-.045+k*.0027];
      });
      tube(slot,steel,coil,.008,48);
    }
    if(row===(vending?3:2)&&i===3)continue; // sold out
    if(row<2){
      drum(slot,tint,0,.25,0,.082,.21);
      for(const y of [.138,.362])drum(slot,steel,0,y,0,.07,.022);
      drum(slot,cream,0,.25,0,.085,.064);
    } else if(row!==rows.at(-1)){
      lathe(slot,tint,0,.13,0,[[0,0],[.07,0],[.08,.02],[.08,.16],[.062,.2],[.03,.235],[.03,.27],[0,.27]]);
      drum(slot,cream,0,.22,0,.083,.062);
      drum(slot,ink,0,.413,0,.035,.03);
    } else {
      box(slot,tint,0,.25,0,.21,.23,.115,.052);
      for(const y of [.14,.37])box(slot,tint,0,y,0,.2,.028,.022);
      drum(slot,cream,0,.25,.06,.058,.012,true);
    }
  }
  // Arched sign housing with bulbs.
  const arch=new THREE.Shape();
  arch.moveTo(-1.045,0); arch.lineTo(1.045,0); arch.lineTo(1.045,.09);
  arch.quadraticCurveTo(0,.45,-1.045,.09); arch.closePath();
  const crown=new THREE.ExtrudeGeometry(arch,{depth:1.12,bevelEnabled:false,curveSegments:24});
  crown.translate(0,0,-.56);
  piece(vend,crown,0x9c283f,0,3.34,0,"metal");
  for(let i=0;i<=10;i++){
    const t=i/10;
    ball(vend,i%2?cream:yellow,-.95+1.9*t,3.385+.68*t*(1-t),.566,.031,"lamp");
  }
  // Coin slot, return cup, delivery flap, plinth and side art.
  if(!vending){
    box(vend,steel,.78,1.5,.632,.2,.28,.03,.01);
    box(vend,ink,.78,1.53,.652,.03,.12,.016);
    box(vend,ink,.78,1.18,.64,.17,.14,.06,.028);
    for(const y of [.43,.868]) box(vend,steel,-.196,y,.652,1.4,.04,.06,.012);
    box(vend,0x4a5069,-.196,.66,.662,1.2,.27,.022,.008).rotation.x=-.3;
  }
  if(!vending)box(vend,ink,0,.075,0,2.17,.15,1.3,.03);
  art(vend,"snacks",-1.062,1.95,0,1,1).rotation.y=-Math.PI/2;
  art(vend,"chips",-1.063,.66,0,1.16,.9,0xffffff,.9).rotation.y=-Math.PI/2;
  const coffee=group(root,-7.24,0,3.3,Math.PI/2);
  shadow(coffee,0,0,2.9,1.82);
  box(coffee,0x356973,0,.55,0,1.864,1.081,1.147,.035);
  box(coffee,cream,0,1.14,0,1.98,.146,1.246,.032);
  if(brewer){
    // Face the dispenser toward the aisle and the coffee launch point.
    brewer.rotation.y=-Math.PI/2;
    brewer.scale.set(.94,1.26,.99);
    brewer.position.set(0,1.843,-.05);
    for(const {material} of brewer.children){
      if(material.name.includes("plastic__rough_grey"))material.color.setHex(0x822d31);
      if(material.name.includes("lcd")){
        material.emissiveMap=material.map;
        material.emissive.setHex(0xffc49a);
      }
    }
    coffee.add(brewer);
    label(coffee,0,2.34,.415,.78,.142,"#fbbe59","#462226","COFFEE");
    art(coffee,"decaf",-.195,1.368,.412,.31,.154).rotation.z=-.08;
  }else{
    box(coffee,ink,0,1.712,-.37,1.194,1.036,.368,.051);
    box(coffee,0x822d31,0,2.167,0,1.288,.409,.947,.068);
    label(coffee,0,2.158,.487,1.133,.302,"#fbbe59","#462226","COFFEE");
    for(const x of [-.49,.49]){
      box(coffee,steel,x,1.63,-.04,.093,.82,.21,.035);
      box(coffee,mint,x,1.86,.073,.066,.064,.031,0,"lamp");
    }
    box(coffee,ink,0,1.24,.19,.89,.053,.6,.02);
    for(let i=0;i<7;i++)box(coffee,steel,i*.11-.33,1.272,.2,.047,.02,.46);
    drum(coffee,steel,0,1.875,.188,.125,.168);
    // Glass pot: coffee line, empty glass, lid and handle.
    lathe(coffee,0x4a2418,0,1.262,.233,[[0,0],[.13,0],[.182,.055],[.19,.15],[.176,.19],[0,.19]]);
    lathe(coffee,0xc4eaf2,0,1.262,.233,[[.176,.19],[.164,.235],[.112,.3],[.12,.34]]);
    drum(coffee,ink,0,1.625,.233,.128,.055);
    ring(coffee,ink,.19,1.43,.233,.105,.028,"metal",Math.PI*1.2).rotation.z=-Math.PI*.6;
    art(coffee,"decaf",-.29,1.87,-.182,.34,.17).rotation.z=-.08;
  }
  // These are the nested counter cups. The loose ones still belong to Free Drive.
  if(cups){
    cups.position.set(.76,1.356,.18);
    coffee.add(cups);
    ring(coffee,coral,.76,1.743,.18,.109,.009).rotation.x=Math.PI/2;
  }else{
    for(let i=0;i<5;i++){
      const y=1.31+i*.064;
      lathe(coffee,cream,.76,y,.18,[[0,-.09],[.086,-.09],[.11,.09],[0,.09]]);
      ring(coffee,i===4?coral:0xf2d9a6,.76,y+.09,.18,.11,.012).rotation.x=Math.PI/2;
    }
  }
  // Mug number three, the sugar caddy and yesterday's rings.
  lathe(coffee,mint,-.68,1.214,.3,[[0,0],[.1,0],[.112,.02],[.112,.23],[.094,.23],[.094,.04],[0,.04]]);
  drum(coffee,0x392125,-.68,1.405,.3,.095,.01);
  ring(coffee,mint,-.79,1.33,.3,.062,.02,"metal",Math.PI).rotation.z=Math.PI/2;
  box(coffee,ink,-.72,1.285,-.16,.34,.14,.22,.016);
  for(let i=0;i<5;i++) box(coffee,[cream,0xff8fb0,yellow][i%3],-.85+i*.064,1.38,-.15,.05,.15,.11).rotation.z=Math.sin(i*2.3)*.18;
  art(coffee,"stain",-.34,1.216,.32,.4,.4,0x4a2414,.75).rotation.x=-Math.PI/2;
  box(coffee,steel,0,1.085,.626,1.99,.032,.012);
  art(coffee,"chips",0,.6,.667,1.7,.8,0xffffff,.7);
  decal(coffee,0,3.02,-.66,1.26,.74,(c,u,v)=>{
    c.fillStyle="#fff3d2"; c.fillRect(0,0,u,v);
    c.fillStyle="#2b384c"; c.fillRect(10,10,u-20,66);
    type(c,"COFFEE NOTICE",u/2,44,36,"#ffd66b",u-40);
    type(c,"PLEASE RINSE YOUR MUG.",u/2,126,30,"#222236",u-38);
    type(c,"MANAGEMENT IS AWARE",u/2,176,28,"#7a2638",u-38);
    type(c,"OF MUG #3.",u/2,222,32,"#7a2638",u-38);
  });
}

// The short side walls are outside the cart's 6.6 m driving envelope.
function serviceProps(root,kit,bin,tools,sign){
  const {shadow,box,group}=kit;
  if(bin){
    bin.scale.set(.82,1.14,.86);
    bin.position.set(-7.26,.573,4.91);
    bin.rotation.y=Math.PI/2-.26;
    root.add(bin);
    shadow(root,-7.26,4.91,1.42,1.45);
  }
  if(tools){
    tools.scale.set(.56,1.08,1.24);
    tools.position.set(7.37,.543,-2.40);
    root.add(tools);
    // The trolley under Customer Feedback holds spare copies of the pin-up forms.
    const tray=group(root,7.37,1.005,-2.40,-Math.PI/2);
    for(const side of [-1,1]){
      const cards=group(tray,.234*side,0,0,.09*side);
      for(let i=0;i<4;i++){
        box(cards,[yellow,mint,coral,cream][i],0,.013+i*.026,0,.286,.026,.323,.006,"paint");
      }
      box(cards,coral,0,.106,-.104,.248,.004,.054,0,"paint");
      for(let i=0;i<4;i++)box(cards,ink,-.021,.106,-.04+i*.047,i===3?.121:.198,.004,.009,0,"paint");
    }
    shadow(root,7.37,-2.4,1.07,1.86);
  }
  if(sign){
    sign.scale.set(.312,.819,.364);
    sign.rotation.y=Math.PI+.16;
    sign.position.set(7.07,.413,-3.44);
    root.add(sign);
    shadow(root,7.07,-3.44,.81,.74);
  }
}

function buildSides(root,kit,p) {
  const {group,box,shadow,label,decal}=kit;
  const shelf=group(root,7.275,0,.6,-Math.PI/2);
  shadow(shelf,0,0,5.3,2.03);
  for(const y of [.27,1.09])box(shelf,0xf0b653,0,y,.631,4,.051,.042);
  for(let i=-3;i<=3;i++)box(shelf,ink,i*.53,.37,.595,.42,.17,.048,.019);
  box(shelf,0x9a6040,0,1.034,0,4,.172,1.25,.025,"wood");
  box(shelf,0x62432f,0,.196,0,4,.136,1.23);
  for(const x of [-1.89,0,1.89])box(shelf,0x70432c,x,.526,0,.127,1.047,1.19,0,"wood");
  box(shelf,0x7a5034,0,.71,.554,3.96,.506,.112, .014,"wood");
  // A velvet-backed display with a lit canopy over the awards.
  box(shelf,0x8a2f4a,0,1.124,.2,3.7,.012,.55,0,"paint");
  box(shelf,0x46245c,0,1.53,-.6,3.96,.82,.04,0,"paint");
  for(const y of [1.17,1.89]) box(shelf,0xf0b653,0,y,-.57,3.96,.03,.025);
  for(const x of [-2,2]) box(shelf,0x7a5034,x,1.54,-.49,.1,.86,.28,.02,"wood");
  box(shelf,0x7a5034,0,1.99,-.45,4.12,.1,.38,.025,"wood");
  box(shelf,0xfff0c8,0,1.93,-.36,3.7,.022,.1,0,"lamp");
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
}

// The first lunch never finishes on its own. Ramming the counter serves it. The wall sign and
// stand join the static batch; the appliance stays apart so its door and plate can move.
function buildMicrowave(root,kit,p) {
  const {group,box,drum,lathe,art,decal,shadow,batch,place}=kit;
  const oven=group(root,7.25,0,4.08,-Math.PI/2);
  shadow(oven,0,0,3,2);
  box(oven,0x376475,0,.6,0,1.78,1.2,1.087,.041);
  box(oven,0x9a6a45,0,1.178,.02,2.1,.056,1.34,.02,"wood");
  decal(oven,0,3.05,-.64,1.38,.78,(c,u,v)=>{
    c.fillStyle="#fff2d0"; c.fillRect(0,0,u,v);
    c.fillStyle="#b83430"; c.fillRect(10,10,u-20,64);
    type(c,"MICROWAVE RULES",u/2,42,34,"#fff4d8",u-36);
    type(c,"NO FISH, FOIL, OR",u/2,124,30,"#222236",u-36);
    type(c,"UNVERIFIED PRODUCE.",u/2,172,30,"#222236",u-36);
    type(c,"(INCIDENT #04-GARY)",u/2,226,26,"#6c4d42",u-36);
  });

  // Turned a little toward the front so the window reads from across the room.
  const rig=new THREE.Group();
  rig.name="Microwave";
  rig.position.set(7.22,.006,4.08);
  rig.rotation.y=-Math.PI/2+.22;
  // A hollow case: floor, roof, left wall, control column and the back of the cavity.
  const shell=group(rig);
  box(shell,cream,0,1.28,0,1.827,.16,1.015,.05);
  box(shell,cream,0,2.105,0,1.827,.13,1.015,.05);
  box(shell,cream,-.857,1.7,0,.113,.69,1.015,.03);
  box(shell,cream,.657,1.7,0,.513,.69,1.015,.03);
  box(shell,cream,-.2,1.7,-.355,1.21,.69,.31);
  for(let i=0;i<8;i++) box(shell,ink,-.61+i*.17,2.171,-.21,.08,.018,.28);
  box(shell,0x2a3140,.657,1.7,.51,.44,.66,.012,.02);
  for(let i=0;i<9;i++) box(shell,cream,.552+(i%3)*.105,1.67-Math.floor(i/3)*.07,.522,.078,.048,.014,.008);
  box(shell,coral,.657,1.44,.526,.34,.075,.03,.025);
  for(const y of [1.245,2.14]) box(shell,steel,0,y,.51,1.7,.018,.012);
  // Leftovers in mismatched tubs and one bowl nobody claims.
  for(const [x,y,w,tub,lid] of [[-.34,2.17,.82,0xbfe3e8,coral],[-.27,2.365,.68,0xf7d99a,mint]]){
    box(shell,tub,x,y+.082,.12,w,.155,.46,.062);
    box(shell,lid,x,y+.172,.12,w+.06,.042,.5,.018);
    box(shell,lid,x+w/2+.045,y+.165,.12,.08,.028,.16,.012);
  }
  lathe(shell,0x9b6cff,.5,2.17,.08,[[0,0],[.13,0],[.21,.14],[0,.14]]);
  drum(shell,cream,.5,2.325,.08,.22,.035);
  art(shell,"stain",-.56,2.1,.512,.2,.2,0x6b3a1c,.55);
  batch(shell);

  const lit=paintMap(128,128,(c,u,v)=>{
    const g=c.createRadialGradient(u/2,v/2,4,u/2,v/2,u*.72);
    g.addColorStop(0,"#ffffff"); g.addColorStop(1,"#9a7a5c");
    c.fillStyle=g; c.fillRect(0,0,u,v);
  });
  const glow=new THREE.Mesh(new THREE.BoxGeometry(1.19,.675,.695),
    new THREE.MeshBasicMaterial({map:lit,color:0xffb45e,side:THREE.BackSide}));
  glow.position.set(-.2,1.7,.15);
  rig.add(glow);

  const door=group(rig,-.8,1.7,.535);
  door.name="Microwave door";
  for(const y of [-.3,.3]) box(door,0x2b2838,.6,y,0,1.2,.1,.05,.015);
  for(const x of [.06,1.14]) box(door,0x2b2838,x,0,0,.12,.52,.05,.015);
  box(door,steel,1.13,0,.078,.055,.5,.045,.02);
  for(const y of [-.21,.21]) box(door,steel,1.13,y,.045,.04,.04,.05);
  batch(door);
  // Perforated glass, so the plate shows while the door is shut.
  const holes=paintMap(256,144,(c,u,v)=>{
    c.fillStyle="#1a12304a"; c.fillRect(0,0,u,v);
    c.fillStyle="#140f26a0";
    for(let row=0,y=5;y<v;y+=9,row++) for(let x=row%2?9:4;x<u;x+=10) { c.beginPath(); c.arc(x,y,2,0,Math.PI*2); c.fill(); }
    c.fillStyle="#ffffff24";
    c.beginPath(); c.moveTo(u*.1,v); c.lineTo(u*.34,0); c.lineTo(u*.46,0); c.lineTo(u*.22,v); c.fill();
  });
  const glass=new THREE.Mesh(new THREE.PlaneGeometry(.98,.52),
    new THREE.MeshStandardMaterial({map:holes,transparent:true,opacity:holes?1:.3,depthWrite:false,roughness:.2,
      side:THREE.DoubleSide}));
  glass.position.set(.6,0,.012);
  door.add(glass);

  const plate=group(rig,-.2,1.362,.15);
  plate.name="Turntable";
  drum(plate,0xbfd9e0,0,.014,0,.32,.024);
  drum(plate,cream,0,.042,0,.24,.032);
  batch(plate);
  const lunch=place(plate,burritoGeometry(),0,.143,0,"paint");
  lunch.name="Burrito";

  const screen=paintMap(256,144,()=>{});
  const readout=new THREE.Mesh(new THREE.PlaneGeometry(.4,.225),
    new THREE.MeshBasicMaterial({map:screen,color:screen?0xffffff:0x0d1a16}));
  readout.position.set(.657,1.875,.519);
  rig.add(readout);
  let shown="";
  function show(top,bottom) {
    if(!screen || shown===top+bottom) return;
    shown=top+bottom;
    const c=screen.image.getContext("2d");
    c.fillStyle="#0d1a16"; c.fillRect(0,0,256,144);
    type(c,top,128,32,34,"#ffc258",236);
    type(c,bottom,128,96,76,"#7afbae",236);
    screen.needsUpdate=true;
  }

  function loose(name,geometry,material,count) {
    const mesh=new THREE.InstancedMesh(geometry,material,count);
    mesh.name=name;
    mesh.visible=false;
    mesh.frustumCulled=false;
    rig.add(mesh);
    return mesh;
  }
  const sparks=loose("Foil sparks",new THREE.OctahedronGeometry(.045),new THREE.MeshBasicMaterial({color:0xffffd8}),9);
  // Soft puffs facing the room.
  const puff=paintMap(96,96,(c,u,v)=>{
    for(const [x,y,r] of [[.5,.56,.4],[.33,.45,.26],[.64,.38,.3]]) {
      const g=c.createRadialGradient(u*x,v*y,0,u*x,v*y,u*r);
      g.addColorStop(0,"#ffffffb0"); g.addColorStop(1,"#ffffff00");
      c.fillStyle=g; c.fillRect(0,0,u,v);
    }
  });
  const steam=loose("Microwave steam",new THREE.PlaneGeometry(.34,.34),
    new THREE.MeshBasicMaterial({map:puff,color:0xf4f8ff,transparent:true,opacity:puff?1:.3,depthWrite:false}),8);
  const dummy=new THREE.Object3D();
  function scatter(mesh,pose) {
    for(let i=0;i<mesh.count;i++) {
      pose(i);
      dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }

  let started=0, opened=-1;
  function update(dtSeconds,elapsed,open=false) {
    if(open && opened<0) opened=elapsed;
    if(!open && opened>=0) { opened=-1; started=elapsed; }
    const swing=open ? -1.9 : 0;
    door.rotation.y=p.reducedMotion || !elapsed ? swing : THREE.MathUtils.damp(door.rotation.y,swing,11,dtSeconds);
    const shut=!open && Math.abs(door.rotation.y)<.15;
    lunch.visible=shut;
    if(shut && !p.reducedMotion) plate.rotation.y+=dtSeconds*1.4;
    const left=Math.max(0,47*60-Math.floor(elapsed-started));
    if(!shut) show("DING!","0:00");
    else show("REHEATING",`${Math.floor(left/60)}:${String(left%60).padStart(2,"0")}`);
    glow.material.color.setHex(shut ? 0xffb45e : 0xfff0cc);
    // Foil in a microwave. The sparks respect both comfort settings.
    const beat=elapsed%1.9;
    sparks.visible=elapsed>0 && shut && !p.reducedMotion && !!p.flashes && beat<.16;
    if(sparks.visible) scatter(sparks,i=>{
      const a=i*2.4+Math.floor(elapsed/1.9)*1.7+Math.floor(beat*30);
      dummy.position.set(-.2+Math.cos(a)*.27,1.53+Math.abs(Math.sin(a*1.7))*.2,.22+Math.sin(a)*.16);
      dummy.rotation.set(0,0,a);
      // Thin, long slivers read as arcs rather than crumbs.
      dummy.scale.set(.3,.8+Math.abs(Math.sin(a*3))*1.3,.3);
    });
    const age=open ? elapsed-opened : Infinity;
    steam.visible=!p.reducedMotion && age<1.95;
    if(steam.visible) scatter(steam,i=>{
      const t=Math.max(0,age-i*.07);
      dummy.position.set(-.2+(i%3-1)*.22+Math.sin(t*4+i)*.05,1.72+t*(.55+(i%2)*.2),.56+t*.28);
      dummy.rotation.set(-.3,-rig.rotation.y,i*1.9+t,"YXZ");
      dummy.scale.setScalar(Math.sin(Math.PI*Math.min(1,t/1.45))*(1+(i%3)*.35));
    });
  }
  update(0,0);
  return {rig,update};
}

// Fills the bare back-right corner, well outside the driving limits.
function waterCooler(root,kit,model) {
  const {group,box,drum,ring,lathe,art,shadow}=kit;
  const cooler=group(root,7.36,0,-4.28,-Math.PI/2);
  cooler.name="Water cooler";
  shadow(cooler,0,0,1.35,1.3);
  if(model){
    model.scale.set(.8,1.88,.72);
    model.position.y=.94;
    drum(cooler,steel,-.079,1.277,-.046,.148,.045);
    for(const {material} of model.children){
      // Avoid an extra scene render for refraction through a small prop.
      if(material.transmission){
        material.transmission=0;
        material.transparent=true;
        material.opacity=material.name.includes("clear_bottle") ? .41 : .68;
        material.depthWrite=false;
      }
      // Keep the tiny hot/cold marks visible in the arcade spill.
      if(material.name.includes("plastic__blue"))material.emissive.setHex(0x2596dd);
      if(material.name.includes("plastic__red"))material.emissive.setHex(0xe8303f);
    }
    cooler.add(model);
    return;
  }
  box(cooler,cream,0,.6,0,.66,1.04,.6,.05);
  box(cooler,ink,0,.07,0,.69,.14,.63,.02);
  box(cooler,0x23465a,0,.91,.302,.5,.34,.02,.006);
  for(const [x,tint] of [[-.11,0x47c8ff],[.11,0xff5a5f]]){
    box(cooler,tint,x,1,.34,.085,.07,.09,.018);
    box(cooler,steel,x,.938,.362,.032,.06,.032);
  }
  box(cooler,steel,0,.755,.35,.42,.035,.14,.01);
  drum(cooler,steel,0,1.14,0,.23,.06);
  lathe(cooler,0x8fd8f2,0,1.17,0,[[.07,0],[.09,.06],[.24,.13],[.265,.19],[.265,.6],[.2,.69],[0,.71]]);
  for(const y of [1.46,1.62]) ring(cooler,0x62bce4,0,y,0,.267,.013).rotation.x=Math.PI/2;
  drum(cooler,steel,.39,.96,.08,.052,.4);
  lathe(cooler,cream,.39,.66,.08,[[0,0],[.046,.1],[0,.1]]);
  art(cooler,"scratch",0,.45,.303,.56,.5,0xffffff,.5);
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
  const fallback=new THREE.Group();
  for(let i=0;i<9;i++){
    const x=.68+i*.427;
    box(fallback,steel,x,1.264,0,.514,.045,.35);
    box(fallback,steel,x,1.679,0,.571,.042,.423);
    box(fallback,i%2?yellow:mint,x-.22,1.69,.01,.094,.066,.425);
    box(fallback,steel,x,1.433,.18,.509,.04,.034);
    for(const side of [-1,1]){
      box(fallback,steel,x+side*.222,1.46,.169,.031,.44,.032).rotation.z=side*-.136;
      drum(fallback,ink,x+side*.14,1.112,.17,.099,.064,true);
    }
  }
  kit.batch(fallback);
  train.add(fallback);
  return {train,fallback};
}

/**
 * @param {{chapter?:number, earlDefeated?:boolean, completed?:number, qualified?:boolean, dennisMissing?:boolean, garyDefeated?:boolean, complaints?:number, wins?:number, reducedMotion?:boolean, flashes?:boolean, champion?:boolean, secretWin?:boolean}} [progress]
 * @param {{stock?: string[], cartSource?: Promise<THREE.Group>}} [options] Load only the props visible in the scene.
 */
export function buildBreakRoom(progress={}, {stock=[],cartSource}={}) {
  const p={completed:0,wins:0,complaints:0,...progress};
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x141528);
  const kit=makeKit(staffParking(p.chapter));
  const set=kit.group(scene);
  const ceiling=kit.group(scene);
  ceiling.name="Ceiling";
  buildShell(set,ceiling,kit,p);
  kit.batch(ceiling);
  serviceBays(set,kit);
  buildStations(set,kit,p);
  buildSides(set,kit,p);
  const microwave=buildMicrowave(set,kit,p);
  const abort=new AbortController();
  const assets=new Set(),models=[];
  let coffeeCup;
  async function refreshments(){
    if(!stock.length){
      buildRefreshments(set,kit);
      waterCooler(set,kit);
      return;
    }
    const loaded=await Promise.all([...new Set(stock)].filter(kind=>kind!=="tug").map(async kind=>
      [kind,await loadStockProp(kind,resource=>assets.add(resource),abort.signal)]));
    if(abort.signal.aborted)return;
    const {vending,coffee,cooler,cup,toolcart,bin,wetfloor}=Object.fromEntries(loaded);
    models.push(...loaded.map(([,model])=>model).filter(Boolean));
    if(cup){
      // Free Drive borrows the same normalized paper shell and PBR maps.
      coffeeCup=cup.children[0];
      // One draw per material for all five, sharing the loader's geometry and maps.
      for(const part of [...cup.children]){
        const stack=new THREE.InstancedMesh(part.geometry,part.material,5);
        for(let i=0;i<5;i++){
          const matrix=new THREE.Matrix4().makeRotationY(.8*i)
            .scale(new THREE.Vector3(.22,.28,.22)).setPosition(0,i*.062,0);
          stack.setMatrixAt(i,matrix);
        }
        cup.remove(part);
        cup.add(stack);
        assets.add(stack);
      }
    }
    // The rest of the room was batched synchronously. Batch just these
    // fixtures' local artwork and any fallback geometry, keeping PBR maps.
    const fixtures=kit.group(set);
    buildRefreshments(fixtures,kit,vending,coffee,cup);
    waterCooler(fixtures,kit,cooler);
    serviceProps(fixtures,kit,bin,toolcart,wetfloor);
    kit.batch(fixtures);
  }
  const {door,hardware,updateFridge}=staffCorner(set,kit,p);
  const {train,fallback}=buildLot(set,kit);
  train.removeFromParent();
  const attendant=new THREE.Group();
  attendant.name="Lunch break";
  const pusher=createRedPusher(attendant,asset=>{assets.add(asset);return asset;},abort.signal,stock.includes("tug"));
  const scale=.49;
  pusher.p.scale.setScalar(scale);
  pusher.p.position.set(-.102,1,0);
  let carts;
  async function loadCartReturn() {
    if(!cartSource)return;
    try {
      const [source,{MeshoptSimplifier}]=await Promise.all([cartSource,import("meshoptimizer/simplifier")]);
      await MeshoptSimplifier.ready;
      if(abort.signal.aborted)return;
      carts=buildCartReturn(source,MeshoptSimplifier);
      if(carts){
        assets.add(carts);
        const shadows=kit.group(train);
        returnShadows(shadows,kit.art);
        kit.batch(shadows);
        train.add(carts.root);
        fallback.visible=false;
      }
    } catch(error) {
      if(!abort.signal.aborted)console.warn("[Break room] using fallback carts",error);
    }
  }
  const ready=Promise.all([refreshments(),pusher.ready,loadCartReturn()]);
  if(p.secretWin) {
    // A sandwich rests on the tray of the pusher during the quiet postgame visit.
    const tray=kit.group(scene);
    tray.name="Lunch tray";
    kit.box(tray,ink,0,1.503,-6.93,.39,.036,.36,.017);
    for(let i=0;i<3;i++)kit.box(tray,i===1?0xbae875:cream,0,1.549+i*.056,-6.93,.28,.056,.28,.018);
    kit.batch(tray);
  }
  kit.batch(set);
  door.add(hardware);
  set.add(microwave.rig);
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
  function update(dtSeconds,elapsedSeconds,open=false,lunchOpen=false) {
    if(disposed) return;
    p.reducedMotion=progress.reducedMotion;
    microwave.update(dtSeconds,elapsedSeconds,lunchOpen);
    updateFridge(dtSeconds,elapsedSeconds,open);
    const t=p.reducedMotion ? 0 : elapsedSeconds;
    const loop=t%29;
    const previousX=train.position.x;
    train.position.set(p.reducedMotion ? -.88 : loop*1.18-6.91,0,-6.93);
    train.visible=loop<8.8;
    if(train.visible)carts?.roll(loop*1.18);
    attendant.position.copy(train.position);
    attendant.visible=train.visible;
    if(lunch) lunch.visible=loop>=14 && loop<24;
    pusher.roll(lunch?.visible?0:loop*1.18/scale);
    if(lunch?.visible) {
      attendant.visible=true;
      // Park in the window, clear of the trophy shelf and microwave.
      attendant.position.set(-.095,0,-6.93);
    }
    // Restore full light even if the preference changed during a brownout.
    tube.intensity=p.flashes && !p.reducedMotion && !p.champion
      ? 14-6*Math.exp(-Math.pow(((t%13)-6.3)*8,2)) : 14;
    // The middle of the four-second pass lines up with the middle cart in the window.
    return !p.reducedMotion && train.visible && previousX < -5.1 && train.position.x >= -5.1;
  }
  update(0,0);
  function setDriving() {
    // Free Drive camera stays below the ceiling plane so fluorescents remain visible.
    ceiling.visible=true;
  }
  return {scene,update,setDriving,ready,get coffeeCup(){return coffeeCup;},dispose() {
    if(disposed) return;
    disposed=true;
    abort.abort();
    // The loader owns its textures and closes the underlying image bitmaps.
    pusher.p.removeFromParent();
    for(const model of models)model.removeFromParent();
    for(const asset of assets)asset.dispose();
    const resources=new Set();
    for(const own of [set,train,attendant,lunch,ceiling]) own?.traverse(mesh=>{
      if(mesh.geometry) resources.add(mesh.geometry);
      if(mesh.material) resources.add(mesh.material);
      if(mesh.material?.map) resources.add(mesh.material.map);
      if(mesh.material?.roughnessMap) resources.add(mesh.material.roughnessMap);
      if(mesh.material?.normalMap) resources.add(mesh.material.normalMap);
      if(mesh.isInstancedMesh) mesh.dispose();
    });
    resources.forEach(resource=>resource.dispose());
    scene.remove(set,train,attendant,ceiling);
    lunch?.removeFromParent();
  }};
}
