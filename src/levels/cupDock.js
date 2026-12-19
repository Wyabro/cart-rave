// A miniature soundstage. No gameplay geometry, lights or cameras are shared
// with the arena loading behind the scene.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const ink = 0x17162a, steel = 0x627292, cream = 0xf9e6b6, amber = 0xffad28;
const red = 0xe23833, teal = 0x27ebe0;
const group = (parent, x = 0, y = 0, z = 0) => {
  const obj = new T.Group();
  obj.position.set(x,y,z);
  parent.add(obj);
  return obj;
};

function makeKit() {
  const cube = new T.BoxGeometry(), cylinder = new T.CylinderGeometry(1,1,1,24);
  const materials = new Map();
  function shape(p, geometry, color, x,y,z, lit = false) {
    const key = color + (lit ? "lit" : "");
    if (!materials.has(key)) materials.set(key, lit
      ? new T.MeshBasicMaterial({ color })
      : new T.MeshStandardMaterial({ color, roughness: .69, metalness: color === steel ? .59 : .08 }));
    const obj = new T.Mesh(geometry, materials.get(key));
    obj.position.set(x,y,z);
    p.add(obj);
    return obj;
  }
  function box(p, color, x,y,z, w,h,d, radius = 0, lit = false) {
    const obj = shape(p, radius ? new RoundedBoxGeometry(w,h,d,2,radius) : cube, color,x,y,z,lit);
    if (!radius) obj.scale.set(w,h,d);
    return obj;
  }
  function disk(p, color, x,y,z, r,d, lit = false) {
    const obj = shape(p,cylinder,color,x,y,z,lit);
    obj.scale.set(r,d,r);
    obj.rotation.x = Math.PI / 2;
    return obj;
  }
  function sign(p, x,y,z, w,h, words, bg = "#ffce35", fg = "#171121") {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round(canvas.width * h / w);
    const c = canvas.getContext("2d");
    c.fillStyle = bg;
    c.fillRect(0,0,canvas.width,canvas.height);
    c.fillStyle = c.strokeStyle = fg;
    c.lineWidth = 6;
    c.strokeRect(12,12,1000,canvas.height - 24);
    const height = (canvas.height - 36) / words.length;
    c.textAlign = "center";
    c.textBaseline = "middle";
    words.forEach((line, i) => {
      c.font = "900 " + height * .76 + "px Arial";
      c.fillText(line,512,18+(i+.54)*height,941);
    });
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const obj = new T.Mesh(new T.PlaneGeometry(w,h), new T.MeshBasicMaterial({ map }));
    obj.position.set(x,y,z);
    p.add(obj);
    return obj;
  }
  return { box, disk, sign, shape };
}

function attendant(parent, { box, disk }) {
  const p = group(parent);
  box(p,red,0,.57,0,1.72,.83,.94,.18);
  box(p,ink,0,.31,0,1.88,.21,.99,.07);
  box(p,steel,-.42,1.1,0,.11,.99,.57,.04);
  box(p,0xff7017,-.39,1.25,0,.39,.62,.77,.09);
  box(p,ink,-.39,1.601,0,.19,.088,.68,.03);
  box(p,ink,-.39,1.524,.385,.101,.054,.072);
  box(p,cream,-.39,1.27,0,.401,.104,.779,.035);
  box(p,ink,.21,.79,.454,.84,.24,.09,.04);
  for (const x of [.034,.39]) box(p,cream,x,.79,.507,.19,.05,.02,0,true);
  for (const x of [-.55,.55]) {
    disk(p,ink,x,.24,0,.25,1.02);
    disk(p,steel,x,.24,.515,.14,.054);
    disk(p,ink,x,.24,.55,.063,.033);
  }
  for (let i=0;i<3;i++) box(p,ink,-.66+i*.09,.63,.463,.048,.22,.017);
  box(p,cream,.854,.63,.12,.052,.19,.44,.02,true);
  const tool = group(p,.8,.7,.29);
  disk(tool,ink,0,0,0,.093,.17);
  box(tool,steel,.31,0,0,.74,.082,.072,.02);
  box(tool,steel,.632,0,0,.081,.198,.083,.014);
  for (const s of [-1,1]) box(tool,steel,.71,s*.084,0,.21,.062,.075).rotation.z = s*.22;
  return { p, tool };
}

function delivery(parent, { box, sign }) {
  const carton = group(parent,0,0,-1.85);
  const side = 1.44;
  box(carton,0x906237,0,1.41,-side,2.88,2.82,.05);
  const flaps = [];
  for (const s of [-1,1]) {
    const flap = group(carton,s*side,0,0);
    box(flap,0xac7541,0,1.41,0,.053,2.82,2.88);
    flaps.push(flap);
  }
  const front = group(carton,0,0,side);
  box(front,0xc68d57,0,1.41,0,2.88,2.82,.04);
  box(front,0xdfad72,0,1.41,.029,.3,2.82,.014);
  sign(front,0,1.48,.051,2.17,1.02,["CONTENTS: SHOPPING CART","QUANTITY: 1","ASSEMBLY REQUIRED"],"#ffe3ad");
  for (let i=0;i<22;i++) box(front,ink,.61+i*.028,.46,.032,.007+(i%3)*.006,.32,.009);
  const film = box(parent,0xcceeff,0,1.36,-.77,1.35,.38,.046,.023);
  film.material.transparent = true;
  film.material.opacity = .74;
  const arch = group(parent,0,0,.08);
  sign(arch,0,3.35,0,5.7,.64,["EMPLOYEE ORIENTATION"]);
  sign(arch,0,2.74,.01,4.8,.48,["CHAMPIONSHIP  /  REGISTERED"],"#56ffe0");
  for (const s of [-1,1]) {
    box(arch,amber,s*2.55,1.6,0,.16,3.2,.14);
    box(arch,ink,s*2.55,.25,0,.73,.5,.6,.04);
  }
  const confetti = group(parent);
  for (let i=0;i<82;i++) {
    box(confetti,[amber,teal,0xff3986,cream][i%4],0,0,0,.071,.134,.015,0,true);
  }
  return { carton, front, flaps, film, arch, confetti };
}

function exhibits(parent, { box, sign, disk, shape }) {
  const fruit = group(parent);
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(-.48,.19,0),new T.Vector3(-.24,.044,0),
    new T.Vector3(.12,0,0),new T.Vector3(.37,.095,0),new T.Vector3(.48,.23,0),
  ]);
  shape(fruit,new T.TubeGeometry(curve,18,.105,8,false),0xffd017,0,0,0);
  disk(fruit,0x754115,.52,.29,0,.046,.192).rotation.set(0,0,-.55);
  disk(fruit,0x754115,-.532,.22,0,.046,.091).rotation.set(0,0,.9);
  sign(fruit,-.09,.025,.103,.16,.079,["4011"],"#f8f7ed");
  const folder = group(parent);
  box(folder,0xbe824b,0,0,0,3.6,2.16,.13,.05);
  box(folder,0xbe824b,-1.13,1.05,0,1.29,.41,.12,.055);
  sign(folder,0,.07,.07,3.25,.96,["OPERATION","CART RECOVERY"],"#ffedbe");
  sign(folder,.58,-.58,.08,1.92,.42,["CLASSIFIED"],"#ffe8a6","#b12520").rotation.z = .092;
  for (let i=0;i<28;i++) box(folder,ink,-1.49+i*.043,-.67,.073,.014+.009*(i%3),.343,.012);
  return { fruit, folder };
}

// The truck reverses into receiving before dawn. The same vehicle takes
// the team to both away fixtures, with street lights moving past its windows.
function street(parent, { box, disk, sign }, opening) {
  const road = group(parent);
  road.position.x = 80;
  const truck = group(road);
  box(road,0x292439,0,-.13,0,54,.25,16);
  const skyline = group(road);
  const lamps = group(road);
  const dawn = opening ? 0xffad61 : 0xe381fe;
  disk(road,dawn,-5.6,4.8,-7.8,2.33,.12,true);
  for (let i=-9;i<=9;i++) {
    const h = 2.1+Math.abs(Math.sin(i*2.3))*3.41;
    const x = i*1.85;
    box(skyline,i%2 ? 0x302941 : 0x252039,x,h*.5,-6.6,1.88,h,.85);
    for (let j=0;j<4;j++) {
      box(skyline, j%3 && i%2 ? dawn : 0x8761b5,x-.24,h-.43-j*.46,-6.14,.78,.091,.042,0,true);
    }
    box(lamps,cream,x,.009,1.84,1.1,.017,.099);
    if (i%4===0) {
      box(lamps,ink,x,2.17,-2.39,.123,4.34,.138);
      box(lamps,ink,x+.51,4.32,-2.39,1.07,.134,.38);
      box(lamps,cream,x+.7,4.21,-2.29,.61,.089,.39,0,true);
    }
  }
  if (opening) {
    box(road,ink,-7.88,2.96,-1.34,7,5.98,5.1);
    sign(road,-6.23,3.97,1.25,3.4,.67,["RECEIVING   /   01"]);
    for (let i=0;i<4;i++) box(road,amber,-4.5,.29+i*.49,1.29,.21,.23,.08,0,true);
  }
  box(truck,ink,0,.7,0,5.92,.38,1.82,.081);
  box(truck,0xe1c39c,-.91,1.98,0,4.27,2.39,2.11,.12);
  box(truck,ink,-.91,1.16,1.067,4.22,.2,.07);
  box(truck,amber,-.91,1.165,1.11,4.22,.073,.026,0,true);
  sign(truck,-.91,2.19,1.064,3.78,1.38,["CART CLASH","CHAMPIONSHIP TRANSPORT"],"#331938","#ffefb3");
  box(truck,0x492461,2.08,1.66,0,1.63,2.08,1.89,.18);
  box(truck,0x41205b,2.64,1.08,0,1.19,.93,1.91,.17);
  box(truck,ink,2.09,2.022,0,1.37,.88,1.93,.07);
  box(truck,0x5278aa,2.13,2.05,.967,1.105,.61,.041,.015);
  box(truck,0x5278aa,2.8,2.05,0,.041,.61,1.66,.015);
  box(truck,cream,3.2,1.04,.77,.13,.19,.27,.034,true);
  box(truck,red,-3.072,.88,.87,.1,.21,.24,.024,true);
  box(truck,steel,3.18,.62,0,.49,.22,2,.048);
  box(truck,cream,1.65,1.49,.97,.23,.08,.04);
  const wheels = [];
  for (const x of [-2.28,-1.14,2.26]) {
    disk(truck,ink,x,.52,0,.52,2.03);
    disk(truck,steel,x,.52,1.041,.32,.059);
    disk(truck,ink,x,.52,1.081,.166,.041);
    const hub = group(truck,x,.52,1.114);
    wheels.push(hub);
    for (let i=0;i<5;i++) {
      const a = Math.PI * 2 * i / 5;
      disk(hub,cream,Math.sin(a)*.23,Math.cos(a)*.23,0,.031,.012);
    }
  }
  return { road, truck, skyline, lamps, wheels };
}

function dock(parent, kit, scene, levelId) {
  const { box, disk, sign } = kit;
  const openings = scene === "opening";
  const rave = scene === "travel" && levelId === "classicRecord";
  const roof = scene === "travel" && levelId === "rooftop";
  const boss = !openings && scene !== "travel";
  const accent = rave ? 0xfc44ff : roof ? 0x9fc2ff : boss ? 0x57ffb4 : amber;
  const stage = group(parent);
  box(stage,0x38364c,0,-.11,0,60,.22,50);
  for (let j=-5;j<=5;j++) {
    box(stage,0x222030,j*2,.003,0,.02,.004,20);
    box(stage,0x222030,0,.003,j*2,20,.004,.02);
  }
  for (const s of [-1,1]) {
    box(stage,amber,s*2.22,.008,-.5,.083,.008,12);
    for (let i=0;i<7;i++) box(stage,cream,s*2.53,.009,-5+i*1.6,.19,.008,.67);
    if (roof) {
      for (let i=0;i<8;i++) {
        const h = 1.2+Math.abs(Math.cos(i*4))*5.7;
        const x = s*(4+i*1.8);
        box(stage,0x202445,x,h*.5,-9,1.47,h,1.4);
        for (let j=0;j<6;j++) box(stage,j%2 ? amber:teal,x,h*(.19+j*.14),-8.25,1.11,.054,.08,0,true);
      }
    } else if (rave) {
      for (let i=0;i<3;i++) {
        box(stage,ink,s*4.9,1.03+i*2,-2.28,2,1.98,1.22,.08);
        disk(stage,i%2?teal:accent,s*4.9,1.03+i*2,-1.64,.73,.06,true);
        disk(stage,ink,s*4.9,1.03+i*2,-1.58,.67,.09);
        disk(stage,0x7c4284,s*4.9,1.03+i*2,-1.5,.34,.07);
      }
    } else {
      for (let i=0;i<3;i++) {
        box(stage,amber,s*6,.18+i*1.86,-3.28,5.13,.15,2.3);
        for (let j=0;j<4;j++) {
          const h = 1.04+(i+j)%3*.23, x = s*(4.15+j*1.17);
          box(stage,i%2 ? 0x956849 : 0x704d3b,x,.26+i*1.86+h*.5,-3.17,1.12,h,1.88,.032);
          box(stage,0xc7955d,x,.26+i*1.86+h*.5,-2.216,.17,h,.03);
          box(stage,cream,x+.27,.53+i*1.86,-2.19,.31,.19,.04);
        }
      }
      for (let i=0;i<=4;i++) box(stage,steel,s*(3.55+i*1.22),2.99,-2.08,.12,5.99,.137);
    }
  }

  // The rear of the delivery truck sits flush with the loading bay.
  const bay = group(stage,0,0,-2.5);
  box(bay,ink,0,2.7,-4,7.4,5.4,.1);
  for (const side of [-1,1]) {
    box(bay,steel,side*3.35,2.7,-1.65,.34,5.4,3.8,.055);
    box(bay,accent,side*3.35,2.65,.26,.072,5.2,.057,0,true);
    for (let i=0;i<3;i++) box(bay,red,side*3.1,.43+i*.33,.2,.22,.23,.09,.024,true);
    for (let i=0;i<6;i++) box(bay,steel,side*3.12,2.5,-.2-i*.68,.12,5,.12);
  }
  box(bay,steel,0,5.04,-1.76,7,.42,4.14);
  box(bay,cream,0,4.81,-.56,5.86,.052,.1,0,true);
  const door = group(bay);
  for (let i=0;i<12;i++) box(door,0x514c64,0,.2+i*.4,.08,6.05,.385,.093,.025);
  box(door,amber,0,.062,.18,6,.124,.1);
  sign(door,0,2.72,.14,4.38,1.22,[boss ? "FRESH PRODUCE" : roof ? "FREIGHT  04" : "CART CLASH",boss ? "MANAGEMENT ONLY" : "AUTHORIZED PERSONNEL"],"#221e35","#ffdc82");
  sign(bay,0,5.22,.33,5.38,.69,[boss ? "PRODUCE   /   01" : roof ? "NIGHT SHIFT" : rave ? "CART RAVE" : "RECEIVING   /   01"],"#25203a","#fff0bd");
  return { bay, door };
}

export function createCupDock(scene, levelId) {
  const root = new T.Group();
  const kit = makeKit();
  const bay = dock(root,kit,scene,levelId);
  const actor = attendant(root,kit);
  const props = scene === "opening" ? delivery(root,kit) : null;
  const streetView = props || (scene === "travel" && levelId !== "backrooms") ? street(root,kit,!!props) : null;
  const evidence = scene === "victory" ? exhibits(root,kit) : null;
  return {
    root, ...bay, ...actor, props, evidence, streetView,
    dispose() {
      const resources = new Set();
      root.traverse(obj => {
        if (obj instanceof T.Mesh) {
          resources.add(obj.geometry);
          resources.add(obj.material);
          if (obj.material.map) resources.add(obj.material.map);
        }
      });
      for (const resource of resources) resource.dispose();
    },
  };
}
