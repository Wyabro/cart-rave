import {bananaGeometry} from "../levels/displayBananas.js";
// Chapter 1 accessories sit on the visual root. The cart still owns its face,
// wheel pivots, paint and physics. Front points down local -Z.
import { EMPLOYEE_IDS, FINISHES, FINISH_PARTS } from "../../shared/uniform.js";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mountCartEyewear, unmountCartEyewear } from "./cartFace.js";

const ink = 0x221b32;
const gold = 0xffba35;
const paper = 0xfff6cf;
const red = 0xef3452;
const teal = 0x23ebf7;
const burgundy = 0x89103e;
const steel = 0x9babc5;
const halfPi = Math.PI / 2;

// Fine scuffs and pits stay in object UVs when the loose parts move.
function scuffMap(cartons) {
  // Wayne's right-hand atlas tile adds a kraft-paper grain, corrugation,
  // weathered corners and a printed 'this way up' mark.
  const size = cartons ? 128 : 64;
  const width = cartons ? size*2 : size;
  const bytes = new Uint8Array(width * size * 4);
  let seed = 128;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const scratch = (x + 3 * y) % 53 === 0 && x > 22 && x < 34;
      let lightness = scratch ? 163 : 226 + (seed >>> 27);
      if (x >= size) {
        const u = x-size;
        lightness = 180 + (seed >>> 26) - (u % 4 === 0 ? 16 : 0);
        const edge = Math.min(u, y, size-u-1, size-y-1);
        if (edge < 2 || ((seed >>> 10) % 41 < 4 && edge < 12)) lightness -= 66;
        const arrow = Math.min(Math.abs(u-18), Math.abs(u-35));
        if ((y >= 89 && y <= 101 && arrow < 4) || (y >= 102 && y <= 112 && arrow <= (112-y)*.7)
          || (y >= 82 && y <= 85 && u >= 10 && u <= 43)) lightness = 30 + (seed >>> 28);
      }
      const i = 4 * (x + width * y);
      bytes[i] = bytes[i + 1] = bytes[i + 2] = Math.min(lightness, 255);
      bytes[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(bytes, width, size);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

// Bake the fixed parts of each prop into one draw, including the multicolor trim.
function makeKit(parent, material, cartons = false, cargo = null) {
  const parts = [];
  function put(shape, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    if (cartons) {
      const uv = g.attributes.uv;
      const start = shape.userData.kraft ? .503 : .003;
      for (let i = 0; i < uv.count; i++) uv.setX(i, start + .494 * uv.getX(i));
    }
    if(color===null){parts.push(g);return;}
    const count = g.attributes.position.count;
    const rgb = new THREE.Color();
    if (typeof color !== "function") rgb.setHex(color);
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      if (typeof color === "function") color(rgb, g.attributes.position.getY(i));
      rgb.toArray(data, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(data, 3));
    parts.push(g);
  }
  function box(color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    put(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  function disc(color, x, y, z, r, h, axis = 0, base = r) {
    put(new THREE.CylinderGeometry(r, base, h, r < .1 ? 7 : 14), color, x, y, z, 0, 0, axis);
  }
  function oval(color, x, y, z, w, h, d, tilt = 0) {
    put(new THREE.SphereGeometry(1, 10, 6).scale(w, h, d), color, x, y, z, 0, 0, tilt);
  }
  function bend(color, r, ...points) {
    const path = new THREE.CatmullRomCurve3(points.map(([x,y,z]) => new THREE.Vector3(x,y,z)));
    put(new THREE.TubeGeometry(path, 8, r, 6), color, 0, 0, 0);
  }
  function silhouette(color, z, points, thickness = .04) {
    const outline = new THREE.Shape(points.map(([x,y]) => new THREE.Vector2(x, y)));
    put(new THREE.ExtrudeGeometry(outline, {
      depth: thickness, bevelSegments: 1, bevelThickness: .012, bevelSize: .012,
    }), color, 0, 0, z);
  }
  // A cutout on the front of a prop, facing -Z.
  function decal(color, z, points) {
    const path = points.map(([x,y]) => new THREE.Vector2(-x, y));
    put(new THREE.ShapeGeometry(new THREE.Shape(path)), color, 0, 0, z, 0, Math.PI);
  }
  // Sweep a tapered ribbon through points in the XY plane. Depth and width
  // vary independently for curved produce and the tie clip.
  function sweep(color, points, sides = 8) {
    const vertices = [], uvs = [], indices = [];
    for (let i = 0; i < points.length; i++) {
      const [x,y,z,w,d] = points[i];
      const prev = points[Math.max(0, i-1)];
      const next = points[Math.min(i+1, points.length-1)];
      const a = Math.atan2(next[1]-prev[1], next[0]-prev[0]);
      for (let j = 0; j < sides; j++) {
        const b = 2 * Math.PI * j / sides;
        const r = w * Math.cos(b);
        vertices.push(x - Math.sin(a)*r, y + Math.cos(a)*r, z + d*Math.sin(b));
        uvs.push(j/sides, i/(points.length-1));
        if (i) {
          const k = i*sides+j, l = i*sides+(j+1)%sides;
          indices.push(k-sides,l-sides,k, k,l-sides,l);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    put(geometry, color, 0, 0, 0);
  }
  function assemble(name, x = 0, y = 0, z = 0, start = 0) {
    const mesh = new THREE.Mesh(mergeGeometries(parts.splice(start)), material);
    mesh.userData.isThemeProp = true;
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  // Only live rivals need detachable items. Keep the original merged meshes
  // for cinematics, previews and uniforms. Tier zero is a non-spilling base.
  function item(name, tier, build) {
    const start = parts.length;
    build();
    if (cargo) track(assemble(name, 0, 0, 0, start), tier);
  }
  function track(mesh, tier) {
    cargo?.push({ mesh, tier });
    return mesh;
  }
  return { box, disc, oval, bend, silhouette, decal, sweep, put, assemble, item, track };
}

function barcode(kit, x, y, z, w) {
  kit.box(paper, x, y, z, w, .18, .018);
  for (let i = 0; i < 11; i++) {
    kit.box(ink, x + (i - 5) * w / 13, y, z + .012, (i % 3 === 1 ? .055 : .024) * w, .116, .01);
  }
}

function playerTag(k) {
  k.box(ink, 0, 0, 0, .77, .36, .048);
  k.box(0xe9ba20, 0, 0, .028, .74, .323, .022);
  for (const sign of [-1,1]) k.box(ink, .289 * sign, .18, -.043, .042, .17, .16);
  barcode(k, 0, 0, .05, .58);
  return k.assemble("EmployeeBadge", 0, -.035, 1.31);
}

// A red customer-service ticket dispenser with an exposed roll cap and
// a permanent first ticket. Karen never gets to the next customer.
function ticketDispenser(k) {
  const enamel = 0xf12a32;
  // The roll is bolted to the front half of the document tray.
  k.box(burgundy,0,-.492,-.465,1.025,.748,.799);
  k.box(gold,0,-.126,-.465,1.064,.056,.838);
  k.disc(enamel,0,.237,-.392,.405,.881,halfPi);
  for (const side of [-1,1]) {
    k.disc(burgundy,.449*side,.237,-.392,.38,.03,halfPi);
    k.disc(0xd82534,.478*side,.237,-.392,.352,.048,halfPi);
    k.disc(paper,.509*side,.237,-.392,.243,.02,halfPi);
    k.disc(enamel,.525*side,.237,-.392,.197,.017,halfPi);
    k.box(paper,.539*side,.237,-.374,.015,.066,.197);
    for (const s of [-1,1]) k.box(paper,.539*side,.237+s*.046,-.453,.015,.056,.164,-s*.723);
  }

  // Raised label on the nose. Individual print strokes stay readable in
  // the wire-cart fallback as well as in the close-up cinematics.
  k.silhouette(enamel,-.781,[[-.46,.162],[-.46,.529],[-.385,.607],[.385,.607],
    [.46,.529],[.46,.162],[.394,.119],[-.394,.119]],.334);
  k.box(burgundy,0,.434,-.797,.839,.297,.024);
  const glyphs = {
    T:[7,2,2,2,2], A:[2,5,7,5,5], K:[5,5,6,5,5], E:[7,4,7,4,7],
    N:[9,13,15,11,9], U:[5,5,5,5,7], M:[17,27,21,17,17],
    B:[6,5,6,5,6], R:[6,5,6,5,5], " ":[0,0,0,0,0],
    0:[7,5,5,5,7], 1:[2,6,2,2,7],
  };
  function print(text, y, z, dx, dy, color) {
    const width = char => char === "M" ? 5 : char === "N" ? 4 : 3;
    let x = ([...text].reduce((n,c) => n+width(c)+1,0)-1)*dx/2;
    for (const c of text) {
      glyphs[c].forEach((row,i) => {
        for (let col=width(c)-1; col>=0; col--) {
          if (!(row & (1 << col))) continue;
          const px = x-(width(c)-1-col)*dx, py = y + (2.5-i)*dy;
          k.decal(color,z,[[px,py],[px-dx,py],[px-dx,py-dy],[px,py-dy]]);
        }
      });
      x -= (width(c)+1)*dx;
    }
  }
  print("TAKE A",.502,-.811,.029,.021,paper);
  print("NUMBER",.369,-.811,.029,.022,paper);

  // Roller, throat and metal cutter. Curl the ticket over the lip, then
  // back up at the torn edge. Its front stays inside the basket's front rim.
  k.box(ink,0,.205,-.801,.803,.132,.053);
  k.disc(steel,0,.245,-.841,.031,.71,halfPi);
  const curl = new THREE.Shape();
  curl.moveTo(.81,.218);
  curl.bezierCurveTo(.936,.218,.996,.174,.996,.123);
  curl.lineTo(.996,-.072);
  curl.quadraticCurveTo(1,-.116,1.026,-.101);
  curl.lineTo(1.026,-.118);
  curl.quadraticCurveTo(.977,-.134,.977,-.072);
  curl.lineTo(.977,.123);
  curl.bezierCurveTo(.977,.161,.919,.201,.81,.201);
  curl.closePath();
  k.item("Ticket001", 3, () => {
    k.put(new THREE.ExtrudeGeometry(curl,{depth:.538,bevelEnabled:false,curveSegments:5}),
      paper,-.269,0,0,0,halfPi);
    print("001",.021,-1.001,.038,.035,ink);
    for (let i=-4;i<=4;i++) k.box(red,i*.054,.126,-.999,.033,.012,.009);
  });
}

function karen(k, complaints) {
  ticketDispenser(k);
  // A lidded coffee and document tray under the binder.
  k.item("Coffee", 2, () => {
    k.disc(paper, .426,.154,.293,.171,.534,0,.12);
    k.disc(burgundy, .426,.16,.293,.161,.229,0,.143);
    k.disc(ink,.426,.428,.293,.189,.056);
    k.disc(0x493038,.426,.471,.293,.157,.038);
    k.box(ink,.426,.491,.186,.079,.017,.034);
    k.oval(gold,.426,.167,.451,.047,.072,.011,.3);
  });
  k.item("DocumentTray", 0, () => {
    k.box(burgundy,0,-.503,.29,1.151,.754,.681);
    k.box(gold,0,-.141,.29,1.179,.056,.704);
  });
  k.assemble("TicketsAndCoffee");

  const depth = .064 + Math.min(12, complaints) * .025;
  k.box(burgundy, 0, 0, -.03, .79, .87, .056);
  k.box(paper, .022, 0, depth * .5, .697, .79, depth);
  k.box(burgundy, 0, 0, depth + .02, .79, .885, .043);
  k.box(gold, -.33, 0, depth + .047, .045, .885, .019);
  k.box(paper, .054, .03, depth + .054, .438, .52, .02);
  for (let i = 0; i < 4; i++) {
    k.box(ink, .043, .198 - i * .06, depth + .069, .318, .018, .01);
  }
  k.box(red, .098, -.114, depth + .073, .313, .096, .018, 0, 0, .224);
  for (const y of [-.29,0,.29]) {
    k.bend(gold, .026, [-.31,y,-.04],[-.457,y,depth/2],[-.313,y,depth+.067]);
  }
  return k.track(k.assemble("Complaints", -.184, .165, .264), 1);
}

function energyCan(k,x,h,z,color,loose=false) {
  k.disc(ink,x,h+.097,z,.165,.612);
  k.disc(color,x,h+.116,z,.17,.476);
  k.disc(steel,x,h+.375,z,.137,.063,0,.166);
  k.disc(paper,x,h+.414,z,.149,.019);
  k.disc(steel,x,h+.426,z,.127,.01);
  k.oval(ink,x,h+.434,z-.049,.039,.007,.047);
  k.box(paper,x,h+.438,z+.034,.046,.014,.093);
  for (const y of [.265,.301]) k.disc(ink,x,h+y,z,.174,.013);
  for (const side of [-1,1]) {
    const bolt = [
      [x+.008,h+.22],[x+.084,h+.072],[x+.026,h+.072],
      [x+.055,h-.013],[x-.081,h+.128],[x-.017,h+.128],
    ];
    if (!loose) {
      k.silhouette(ink,z+side*.171-.008,bolt,.016);
      continue;
    }
    // Wrap the bolt around the can for the spinning side view.
    const outline = new THREE.Shape(bolt.map(([px,py]) => new THREE.Vector2(px-x,py-h)));
    const badge = new THREE.ExtrudeGeometry(outline,{depth:.008,bevelEnabled:false});
    const p = badge.attributes.position;
    for(let i=0;i<p.count;i++){
      const theta = p.getX(i)/.17;
      const r = .174+p.getZ(i);
      p.setXYZ(i,r*Math.sin(theta),p.getY(i),r*Math.cos(theta));
    }
    badge.computeVertexNormals();
    k.put(badge,ink,x,h,z,0,side<0?Math.PI:0);
  }
}

function kevin(k, imitation, isRave) {
  // The fake sponsor decal stays with the headphones. Leave the well clear
  // when Kevin upgrades to the player's selected basket at stage four.
  const rear = isRave ? .949 : 1.102;
  k.box(ink, 0,-.327,rear,1.19,.381,.063);
  k.box(0xc4fa22,0,-.327,rear+.05,.486,.271,.045);
  k.silhouette(ink,rear+.079,[[.025,-.436],[-.088,-.302],[-.029,-.302],[-.054,-.218],[.104,-.341],[.012,-.341]],.015);
  for (const s of [-1,1]) {
    for (let i=0; i<3; i++) {
      k.box(paper,s*(.311+i*.107),-.327+(i%2 ? .067 : -.067),rear+.043,.106,.129,.033);
    }
  }
  if (imitation < 4) {
    k.item("DrinksTray", 0, () => {
      k.box(ink,0,-.5,.075,1.145,.729,1.125);
      k.box(teal,0,-.146,.075,1.188,.058,1.162);
    });
    // Rival energy drink sponsors. Stepped rims, tabs, printed lightning
    // marks and a double stripe on each tin.
    for (const s of [-1,1]) {
      const x = s*.362, h = s < 0 ? .073 : 0, z = s < 0 ? .048 : .287;
      const color = s < 0 ? 0xc4fa22 : 0xff367e;
      k.item(s < 0 ? "LimeCan" : "PinkCan", s < 0 ? 1 : 2, () => energyCan(k,x,h,z,color));
    }
    // The "winner's" trophy has no engraving.
    k.item("Trophy", 3, () => {
      k.box(0x3a2944,0,-.036,-.082,.356,.176,.339);
      k.box(gold,0,-.039,-.257,.21,.092,.026);
      k.disc(gold,0,.147,-.082,.052,.215,0,.088);
      k.disc(gold,0,.321,-.082,.177,.192,0,.073);
      k.disc(0xffeb91,0,.423,-.082,.188,.031);
      k.disc(0x935026,0,.442,-.082,.148,.01);
      for (const s of [-1,1]) {
        k.bend(gold,.024,[s*.137,.374,-.082],[s*.234,.389,-.082],[s*.217,.294,-.082],[s*.095,.247,-.082]);
      }
    });
  }
  k.assemble("EnergyDrinks");
  return headset(k, imitation);
}

function headset(k, imitation) {
  k.bend(ink, .082, [-.907,-.414,0],[-.86,.248,0],[0,.545,0],[.86,.248,0],[.907,-.414,0]);
  k.bend(teal, .029, [-.899,-.188,-.082],[-.799,.316,-.082],[0,.551,-.082],[.799,.316,-.082],[.899,-.188,-.082]);
  for (const s of [-1,1]) {
    k.disc(ink, s*.858, -.355, 0, .316, .213, halfPi);
    k.disc(imitation >= 3 ? gold : teal, s*.973, -.355, 0, .259, .08, halfPi);
    k.disc(ink, s*1.023, -.355, 0, .217, .047, halfPi);
    for (let i = -1; i <= 1; i++) k.box(teal, s*1.053, -.355, .087*i, .02, i ? .119 : .257, .045);
  }
  k.bend(ink,.032,[-.857,-.475,0],[-.889,-.67,-.375],[-.771,-.91,-.761],[-.562,-.916,-.814]);
  k.oval(0x372456,-.558,-.924,-.831,.134,.076,.089);
  return k.assemble("Headphones",0,0,-.538);
}

function carton(k,x, y, z, w, h, d, color) {
  const kraft = new THREE.BoxGeometry(w,h,d);
  kraft.userData.kraft = true;
  k.put(kraft, color, x,y,z);
  const top = y+h/2, front = z-d/2;
  // Folded seam, packing tape, overlapping flaps and sorting labels.
  k.box(0x81552f, x,top-.046,z,w+.008,.014,d+.008);
  k.box(0xecab62, x,top-.022,z,w+.01,.038,d+.01);
  k.box(0xfad591, x,top+.007,z,.106,.014,d+.021);
  k.box(0xb7803d, x,top+.016,z,.012,.007,d+.019);
  for (const side of [-1,1]) k.box(0xffcf79,x,top-.083,z+side*(d/2+.011),.106,.176,.012);
  barcode(k, x+w*.169, y-.023, z+d*.5+.023, w*.492);
  k.box(paper,x-w*.101,y-.02,front-.022,w*.565,.162,.017);
  k.box(red,x-w*.101,y+.016,front-.036,w*.469,.045,.014,0,0,-.047);
  for (let i=0; i<2; i++) k.box(ink,x-w*.152,y-.036-i*.03,front-.035,w*.368,.012,.012);
}

function parcels(k) {
  k.item("ParcelLeft", 2, () => carton(k,-.313,.025,-.22,.623,.571,.806,0xcf8944));
  k.item("ParcelRight", 2, () => carton(k,.328,.11,.041,.574,.756,.716,0xede697));
  k.item("ParcelTop", 3, () => carton(k,-.272,.521,-.179,.56,.391,.579,0xf4a44e));
  k.item("ParcelLarge", 1, () => {
    carton(k,.014,-.583,-.174,1.193,.616,1.435,0xc47942);
    for (const [x,y,z] of [[-.16,-.115,.335],[-.352,-.096,.321],[-.22,-.102,.449]]) {
      k.bend(paper,.047,[x-.088,y,z],[x-.053,y+.038,z],[x+.041,y-.028,z],[x+.092,y+.022,z]);
    }
  });
}

// The same painted cargo goes in the basket and over the rim.
export function looseCargo(name, alternate) {
  const kraft = name === "Wayne";
  const material = new THREE.MeshStandardMaterial({
    map: scuffMap(kraft), vertexColors: true, metalness: kraft ? 0 : .35,
    roughness: kraft ? .78 : .36, emissive: 0x18111b,
  });
  const k = makeKit(new THREE.Group(), material, kraft);
  if (kraft) {
    if (alternate) carton(k,0,0,0,.574,.756,.716,0xede697);
    else carton(k,0,0,0,.623,.571,.806,0xcf8944);
  } else {
    energyCan(k,0,-.11,0,alternate ? 0xc4fa22 : 0xff367e,true);
  }
  const mesh = k.assemble(name);
  mesh.removeFromParent();
  return mesh;
}

// Greg packs spares.
export function looseMustache() {
  const material = new THREE.MeshStandardMaterial({ map: scuffMap(false), vertexColors: true, roughness: .8, emissive: 0x18111b });
  const mesh = mustache(makeKit(new THREE.Group(), material));
  mesh.position.set(0,0,0);
  mesh.removeFromParent();
  return mesh;
}

function scanner(k) {
  // Rubber grip, trigger, flared barrel, bumper and inset red scan window.
  const x = .396, z = -.666;
  k.box(0x332838,x,-.197,z,.39,.166,.362);
  k.box(0xf5a622,x,-.124,z,.385,.044,.386);
  k.box(0x21ee94,x,-.189,z-.189,.086,.025,.023);
  k.disc(ink,x,-.053,z,.139,.135,0,.157);
  k.disc(0x404051,x,.181,z,.11,.436,0,.087);
  for (let i=0; i<4; i++) k.disc(ink,x,.041+i*.054,z,.104+i*.004,.027);
  k.box(red,x,.282,z-.111,.09,.122,.081,-.191);
  function barrel(color, y, depth, w, h, length) {
    const octagon = [[-.641,1],[.641,1],[1,.61],[1,-.494],[.722,-1],[-.722,-1],[-1,-.494],[-1,.61]];
    k.silhouette(color, depth, octagon.map(([u,v]) => [x+u*w,y+v*h]), length);
  }
  barrel(0x363044,.487,-.813,.129,.114,.293);
  barrel(0xff9c12,.488,-.876,.155,.126,.259);
  barrel(ink,.487,-.94,.178,.129,.079);
  barrel(0x645466,.489,-.958,.142,.076,.018);
  barrel(0x2b122a,.489,-.975,.121,.06,.018);
  k.box(red,x,.487,-.991,.207,.04,.015);
  k.box(0xffc4bb,x,.489,-1.002,.172,.012,.01);
  k.box(ink,x,.642,-.711,.135,.019,.084);
  k.box(0x22fe89,x,.654,-.711,.088,.013,.04);
  for(const s of [-1,1]) {
    for (let i=0;i<3;i++) k.box(ink,x+s*.167,.473,-.706+i*.034,.016,.096,.016,.227);
  }
}

function wayne(k) {
  parcels(k);
  scanner(k);
  k.assemble("StockAndScanner");

  k.box(0x855235,0,-.337,0,.69,.798,.074);
  k.box(paper,0,-.349,.049,.597,.647,.034);
  k.box(steel,0,-.066,.081,.287,.117,.044);
  k.box(ink,0,-.017,.085,.164,.053,.06);
  k.box(steel,0,-.015,-.027,.157,.041,.337);
  for(let i=0;i<5;i++) {
    k.box(ink,.058,-.202-i*.087,.071,.322,.018,.01);
    k.box(i===4 ? red : 0x37a38e,-.185,-.202-i*.087,.076,.045,.047,.012);
  }
  return k.assemble("Clipboard", .18,.304,1.312);
}

function goldRim(k, isRave) {
  // One continuous flared rim. The front and rear rails on the GLB are at
  // different heights, and the wire cart has a longer, level rectangular lip.
  const front = isRave ? -1.171 : -1.064, back = isRave ? .901 : 1.064;
  const xf = isRave ? .731 : .817, xb = .82;
  function edge(t) {
    return [[-xf+t,front+t],[xf-t,front+t],[xb-t,back-t],[-xb+t,back-t]]
      .map(([x,z]) => new THREE.Vector2(x,z));
  }
  const lip = new THREE.Shape(edge(-.012));
  lip.holes.push(new THREE.Path(edge(.05).reverse()));
  const rim = new THREE.ExtrudeGeometry(lip,{depth:.042, bevelSegments:1, bevelThickness:.008, bevelSize:.008});
  rim.rotateX(halfPi);
  const p = rim.attributes.position;
  for (let i=0; i<p.count; i++) {
    const slope = isRave ? .215 * (p.getZ(i)-back)/(back-front) : 0;
    p.setY(i,p.getY(i)+slope+.027);
  }
  rim.computeVertexNormals();
  k.put(rim,gold,0,0,0);
}

function bananas(k) {
  // Shared display fruit in three rows on a supporting crate.
  k.item("FruitCrate", 0, () => {
    k.box(0x895524,0,-.53,-.085,1.183,.779,1.445);
    k.box(0xb86a2a,0,-.133,-.085,1.234,.114,1.488);
    for (const s of [-1,1]) {
      k.box(0xe4a055,.594*s,-.028,-.085,.054,.114,1.492);
      for (const t of [-1,1]) k.box(0x864621,.531*s,-.063,-.085+.741*t,.102,.158,.072);
    }
  });
  let row = 1, index = 0;
  function banana(x,y,z,r,s,color,tilt,splay) {
    k.item("Banana" + (++index), row, () => {
      const fruit=bananaGeometry(color,false,true).scale(1.19*r,.92*r,.92*r);
      k.put(fruit,null,x,y+.083*r,z,0,s<0?Math.PI-splay:-splay,tilt);
    });
  }
  for (let i=0; i<6; i++) {
    const s = i%2 ? 1 : -1;
    banana(.089*s,.005,-.776+i*.26,1.042,s,i%2 ? 0xffc400 : 0xffde16,.144*s,.095*s);
  }
  row = 2;
  banana(-.074,.166,-.578,1,-1,0xffcb19,-.238,.128);
  banana(.094,.184,-.236,.953,1,0xffe014,-.103,.304);
  banana(-.041,.168,.105,.962,1,0xfaba00,.136,.233);
  banana(.087,.177,.368,.993,-1,0xffe932,-.115,-.126);
  row = 3;
  banana(-.042,.351,-.092,1.077,1,0xffdc1a,-.184,.491);

  k.box(0x085538,0,-.349,.969,1.075,.553,.083);
  k.box(gold,0,-.349,1.02,1,.48,.032);
  k.box(0x87532d,.002,-.351,1.041,.927,.408,.029);
  k.box(gold,0,-.351,1.06,.876,.351,.025);
  for(const s of [-1,1]) k.box(ink,.269*s,-.361,1.082,.247,.039,.019);
  k.bend(ink,.055,[-.106,-.272,1.088],[0,-.418,1.088],[.125,-.243,1.088]);
}

function gary(k, imitation, isRave) {
  goldRim(k, isRave);
  bananas(k);
  k.assemble("RegionalProduce");
  return necktie(k);
}

function necktie(k) {
  // Starched collar, faceted black silk, collar knot and banana tie clip.
  k.box(ink,0,-.064,.119,.316,.094,.229);
  for(const s of [-1,1]) {
    k.silhouette(paper,.014,[[s*.087,-.044],[s*.336,.012],[s*.234,-.194],[s*.126,-.107]]);
  }
  k.silhouette(0x100e1a,0,[[-.072,-.131],[.072,-.131],[.169,-.598],[0,-.757],[-.169,-.598]]);
  k.decal(0x433551,-.018,[[-.069,-.169],[-.022,-.212],[.019,-.641],[0,-.736],[-.152,-.589]]);
  k.decal(0x292134,-.019,[[.065,-.185],[.144,-.578],[.048,-.652]]);
  k.silhouette(0x171423,-.038,[[-.15,-.008],[.15,-.008],[.071,-.186],[-.071,-.186]]);
  k.decal(0x50435e,-.056,[[-.123,-.028],[.097,-.028],[-.059,-.148]]);
  k.sweep(gold,[[-.123,-.326,-.052,0,0],[-.089,-.37,-.052,.023,.02],
    [-.014,-.389,-.052,.031,.022],[.074,-.36,-.052,.027,.02],[.133,-.287,-.052,0,0]]);
  k.disc(0xffec95,.122,-.305,-.052,.018,.059,-.617);
  const tie = k.assemble("PerfectTie", 0, -1.284, -1.182);
  tie.scale.y = .921;
  return tie;
}

// ── Night Shift ─────────────────────────────────────────────────────────────
const vest = 0xd9ff1f, navy = 0x162b54, midnight = 0x0f1c38, amber = 0xffa51f, cream = 0xf4ecd2;
const LETTERS = {
  A:[2,5,7,5,5], B:[6,5,6,5,6], C:[7,4,4,4,7], D:[6,5,5,5,6], E:[7,4,6,4,7], G:[7,4,5,5,7], I:[7,2,2,2,7],
  L:[4,4,4,4,7], N:[5,7,7,7,5], O:[7,5,5,5,7], P:[7,5,7,4,4], R:[6,5,6,5,5], S:[7,4,7,1,7], T:[7,2,2,2,2],
  U:[5,5,5,5,7], W:[5,5,7,7,5], V:[5,5,5,5,2], Y:[5,5,2,2,2], " ":[0,0,0,0,0],
};
// Print the lettering on the patch. Box sides used to obscure the letters
// at a grazing angle and cost more triangles than the equipment itself.
function stencil(k, color, text, x, y, z, width, height, face) {
  const cell = width/(text.length*4-1), row = height/5;
  const turn = face === "back" ? 0 : face === "front" ? Math.PI : face === "left" ? -halfPi : halfPi;
  for (let n=0; n<text.length; n++) for (let r=0; r<5; r++) {
    const bits = LETTERS[text[n]][r];
    for (let c=0; c<3; c++) {
      if (!(bits & (4>>c))) continue;
      let run = 1;
      while (c+run < 3 && bits & (4>>(c+run))) run++;
      const u = (n*4+c+run/2)*cell - width/2, h = y + (2-r)*row;
      k.put(new THREE.PlaneGeometry(cell*run, row*1.01), color,
        x+u*Math.cos(turn), h, z-u*Math.sin(turn), 0, turn);
      c += run;
    }
  }
}

// Embossed trim with clipped corners. Keep the face centered so a rotated
// decal can share the same anchor on either side of the basket.
function panel(k, color, x,y,z, w,h,d, radius, turn=0) {
  const lip = Math.min(.018, d*.28, radius*.4);
  const a=w/2-lip, b=h/2-lip, r=radius-lip;
  const profile = new THREE.Shape([[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r],
    [a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r]].map(([u,v])=>new THREE.Vector2(u,v)));
  const shape = new THREE.ExtrudeGeometry(profile, {
    depth:d-2*lip, bevelSize:lip, bevelThickness:lip, bevelSegments:1,
  });
  k.put(shape.translate(0,0,lip-d/2),color,x,y,z,0,turn);
}

// The brightest thing on the roof says he is not here.
function hiVis(k) {
  for (const s of [-1,1]) {
    panel(k,vest,s*.827,-.55,.04,1.65,.62,.07,.082,s*halfPi);
    for (const y of [-.32,-.78]) k.box(0xdfe9f5,s*.865,y,.04,.012,.073,1.59);
    for (const z of [-.666,.746]) {
      k.box(ink,s*.869,-.55,z,.016,.57,.072);
      k.disc(steel,s*.882,-.55,z,.023,.016,halfPi);
    }
    stencil(k,0x111622,"UNDERCOVER",s*.866,-.55,.04,1.27,.262,s < 0 ? "left" : "right");
  }
  panel(k,vest,0,-.55,.985,1.51,.62,.065,.076);
  for (const y of [-.32,-.78]) k.box(0xdfe9f5,0,y,1.021,1.45,.073,.012);
  stencil(k,0x111622,"UNDERCOVER",0,-.55,1.022,1.3,.262,"back");
  panel(k,ink,0,-1.32,-1.116,1.39,.262,.076,.048);
  panel(k,vest,0,-1.32,-1.155,1.34,.216,.024,.036);
  stencil(k,0x111622,"UNDERCOVER",0,-1.32,-1.17,1.14,.142,"front");
}

function mustache(k) {
  // Two bushy halves held on by one strip of tape.
  for (const s of [-1,1]) {
    // A curled point and a combed ridge on each half, with a break at the tape.
    k.sweep(0x402418,[[0,.059,0,.043,.042],[s*.105,.064,-.013,.103,.089],
      [s*.195,.051,-.023,.111,.097],[s*.284,.02,-.031,.095,.086],
      [s*.39,-.005,-.029,.067,.061],[s*.469,.004,-.01,.043,.041],
      [s*.507,.036,.009,.027,.026],[s*.53,.101,.019,0,0]],10);
    k.sweep(0x75462b,[[s*.032,.099,-.087,0,0],[s*.135,.106,-.102,.016,.011],
      [s*.22,.081,-.114,.014,.01],[s*.306,.048,-.115,.009,.008],[s*.402,.02,-.085,0,0]],6);
    k.sweep(0x291820,[[s*.057,.026,-.074,0,0],[s*.154,.016,-.096,.024,.017],
      [s*.31,-.022,-.092,.024,.021],[s*.41,-.037,-.073,.015,.011],[s*.476,-.022,-.036,0,0]],6);
  }
  k.box(paper,.006,.1,-.099,.112,.054,.017,0,0,.16);
  return k.assemble("FakeMustache",0,-.92,-1.35);
}

function stakeoutKit(k) {
  // Binoculars, a radio and a plant that has followed him to four stores.
  panel(k,0x333844,0,-.51,.02,1.16,.72,1.28,.072);
  panel(k,0x5a6255,0,-.14,.02,1.18,.068,1.3,.032);
  for (const x of [-.41,.41]) k.box(0x232331,x,-.158,-.63,.1,.104,.036);
  k.item("Plant", 3, () => {
    k.disc(0xb25a35,.28,.02,.27,.23,.34,0,.17);
    k.disc(0xc76c42,.28,.19,.27,.25,.06);
    k.disc(0x2c1d14,.28,.225,.27,.21,.02);
    k.disc(0xe28c5a,.28,.136,.27,.231,.027,0,.226);
    // Fold broad leaves down over the rim, with taller shoots in the middle.
    for (let i=0; i<11; i++) {
      const a=i*2.4, height=.32+.055*i, spread=.37-.024*i;
      const blade = new THREE.SphereGeometry(1,6,6);
      const p = blade.attributes.position;
      for (let j=0;j<p.count;j++) {
        const t=(p.getY(j)+1)/2, curl=i<5 ? .53 : .14;
        p.setXYZ(j,spread*t*t + .025*p.getX(j),
          height*(t-curl*t**5) - Math.abs(p.getZ(j))*.043,
          p.getZ(j)*(.117-.004*i));
      }
      blade.computeVertexNormals();
      k.put(blade, [0x2ba761,0x5ed249,0x148553,0x90cb44][i%4],.278,.203,.27,0,a);
    }
  });
  k.item("Binoculars", 2, () => {
    for (const s of [-1,1]) {
      const x=-.28+s*.143;
      k.put(new THREE.CylinderGeometry(.086,.128,.42,12),ink,x,.045,-.36,halfPi);
      k.put(new THREE.CylinderGeometry(.093,.093,.056,12),0x4d5264,x,.045,-.16,halfPi);
      k.put(new THREE.CylinderGeometry(.13,.135,.084,12),0x414858,x,.045,-.538,halfPi);
      k.put(new THREE.CylinderGeometry(.111,.111,.016,12),ink,x,.045,-.583,halfPi);
      k.put(new THREE.CircleGeometry(.091,12),0x2983ad,x,.045,-.593,0,Math.PI);
      k.put(new THREE.CircleGeometry(.027,8),0xbff4ff,x+.031,.083,-.595,0,Math.PI);
    }
    k.box(steel,-.28,.08,-.3,.17,.05,.18);
    k.disc(ink,-.28,.124,-.362,.048,.058);
  });
  k.item("Radio", 1, () => {
    panel(k,ink,-.33,.164,.3,.293,.55,.196,.054);
    k.box(0x76ceaa,-.33,.307,.2,.192,.091,.014);
    for (let i=0;i<4;i++) {
      k.box(0x455163,-.33,.192-.041*i,.197,.184,.018,.018);
      k.box(ink,-.39+.036*i,.285+.007*i,.19,.022,.019+.014*i,.01);
    }
    k.box(red,-.186,.288,.302,.022,.09,.09);
    k.box(0x586376,-.33,.203,.408,.121,.289,.04);
    k.disc(steel,-.418,.45,.3,.045,.097);
    k.disc(ink,-.418,.607,.3,.018,.34);
    k.disc(red,-.263,.456,.3,.035,.057);
  });
  k.track(k.assemble("StakeoutKit"), 0);
}

function greg(k) {
  hiVis(k);
  k.assemble("UndercoverVest");
  stakeoutKit(k);
  return mustache(k);
}

function crt(k,x,y,z,w,h,d,turn = 0) {
  // Rubber bumper, clipped glass and a small tally light on each face.
  // The same feed reads from behind in the chase camera.
  panel(k,0x353f52,x,y,z,w,h,d,h*.153,turn);
  for (const s of [-1,1]) {
    const angle=turn+(s<0 ? Math.PI : 0);
    const sin=Math.sin(angle), cos=Math.cos(angle);
    function face(geometry,color,u,v,depth) {
      k.put(geometry,color,x+cos*u*w+sin*(d/2+depth),y+v*h,z-sin*u*w+cos*(d/2+depth),0,angle);
    }
    function edge(a,b) {
      return new THREE.ShapeGeometry(new THREE.Shape([[-a+.055,-b],[a-.055,-b],[a,-b+.076],[a,b-.076],
        [a-.055,b],[-a+.055,b],[-a,b-.076],[-a,-b+.076]].map(([u,v])=>new THREE.Vector2(u*w,v*h))));
    }
    face(edge(.43,.365),ink,0,.038,.003);
    face(edge(.38,.302),0x0b483d,0,.038,.005);
    for (let i=0; i<3; i++) {
      face(new THREE.PlaneGeometry(w*(.59-.107*i),h*.047),i===1?0xb5ffda:0x43d7ac,-.031,.175-.145*i,.007);
    }
    face(new THREE.PlaneGeometry(w*.113,h*.045),red,.315,-.377,.004);
    face(new THREE.PlaneGeometry(w*.062,h*.045),amber,.202,-.377,.004);
    for (let i=0;i<4;i++) {
      const offset=(i-1.5)*.106*d;
      k.put(new THREE.PlaneGeometry(.052*d,.416*h),midnight,
        x+sin*offset+cos*(w/2+.002),y,z+cos*offset-sin*(w/2+.002),0,angle+halfPi);
    }
  }
}

function monitors(k) {
  k.item("MonitorStand", 0, () => {
    panel(k,midnight,0,-.5,.02,1.17,.74,1.32,.058);
    panel(k,amber,0,-.115,.02,1.2,.045,1.35,.021);
    k.bend(ink,.026,[-.4,.0,-.05],[-.52,-.06,-.3],[-.33,-.05,-.52],[-.05,-.03,-.55]);
  });
  k.item("MonitorLeft", 1, () => crt(k,-.27,.11,.29,.56,.44,.5,.1));
  k.item("MonitorRight", 2, () => crt(k,.31,.097,.31,.48,.38,.44,-.14));
  k.item("MonitorFront", 2, () => crt(k,.17,.157,-.29,.66,.5,.52,.06));
  k.item("MonitorTop", 3, () => crt(k,.02,.51,.27,.5,.36,.42,-.08));
}

function securityCap(k, x = -.218, y = -.016, z = -.828) {
  // A peaked crown above a curved visor and a braid tucked under the badge.
  k.box(midnight,x,y-.098,z-.056,.21,.159,.205);
  k.disc(midnight,x,y+.041,z,.26,.174);
  k.disc(0x234484,x,y+.172,z,.353,.125,0,.257);
  k.disc(0x325ca1,x,y+.25,z,.307,.044,0,.353);
  k.disc(ink,x,y,z,.269,.033);
  k.put(new THREE.SphereGeometry(1,14,4).scale(.255,.026,.206),0x090d18,x,y-.014,z-.24,-.14);
  k.bend(gold,.015,[x-.244,y+.086,z-.112],[x,y+.042,z-.274],[x+.244,y+.086,z-.112]);
  k.silhouette(gold,z-.349,[[x-.082,y+.222],[x,y+.27],[x+.082,y+.222],[x+.07,y+.107],[x,y+.056],[x-.07,y+.107]],.042);
  k.decal(navy,z-.364,[[x-.056,y+.2],[x,y+.236],[x+.056,y+.2],[x+.044,y+.123],[x,y+.096],[x-.044,y+.123]]);
  k.decal(cream,z-.366,[[x,y+.218],[x+.022,y+.168],[x,y+.125],[x-.022,y+.168]]);
}

function beacon(k, x, y, z, size = 1) {
  k.disc(ink,x,y,z,.17*size,.07*size);
  k.disc(amber,x,y+.15*size,z,.12*size,.24*size,0,.145*size);
  k.disc(0xffe2a0,x,y+.14*size,z,.055*size,.27*size);
  for (let i=0; i<4; i++) k.box(steel,x+Math.cos(i*halfPi)*.15*size,y+.13*size,z+Math.sin(i*halfPi)*.15*size,.018*size,.25*size,.018*size);
}

function earl(k) {
  monitors(k);
  securityCap(k);
  beacon(k,.62,-.07,.78);
  // Push bar, rubber teeth and the plate that explains who may touch him.
  panel(k,steel,0,-1.52,-1.2,1.86,.17,.136,.052);
  panel(k,ink,0,-1.52,-1.27,1.74,.072,.034,.026);
  for (const s of [-1,1]) {
    k.box(midnight,s*.752,-1.153,-1.052,.136,.116,.273);
    panel(k,ink,s*.75,-1.27,-1.19,.163,.63,.156,.057);
    panel(k,amber,s*.75,-1.27,-1.265,.097,.506,.046,.045);
    k.put(new THREE.CircleGeometry(.024,8),ink,s*.75,-1.09,-1.29,0,Math.PI);
  }
  panel(k,steel,0,-1.31,-1.215,1.2,.28,.056,.044);
  panel(k,navy,0,-1.31,-1.246,1.13,.225,.016,.029);
  stencil(k,0xffdd78,"SECURITY",0,-1.31,-1.259,.98,.13,"front");
  for (const s of [-1,1]) {
    panel(k,navy,s*.832,-.55,.04,1.58,.526,.068,.083,s*halfPi);
    k.box(amber,s*.868,-.754,.04,.013,.04,1.43);
    for (const z of [-.636,.716]) k.put(new THREE.CircleGeometry(.026,8),steel,s*.87,-.527,z,0,s*halfPi);
    stencil(k,cream,"SECURITY",s*.871,-.52,.04,1.2,.263,s < 0 ? "left" : "right");
  }
  // Telescopic aerial. The tip sits above everything else he owns.
  k.disc(ink,-.71,-.02,.8,.075,.42);
  k.disc(steel,-.71,.49,.8,.034,.7);
  k.disc(steel,-.71,1.12,.8,.022,.66);
  k.disc(red,-.71,1.48,.8,.055,.09);
  k.disc(steel,-.66,-.1,-.44,.085,.24);
  k.assemble("SecurityDesk");
  return lampHead(k);
}

function lampHead(k) {
  k.put(new THREE.CylinderGeometry(.21,.15,.34,20),ink,0,0,0,-halfPi);
  k.put(new THREE.CylinderGeometry(.226,.226,.05,20),steel,0,0,-.165,-halfPi);
  k.put(new THREE.CylinderGeometry(.193,.193,.02,20),navy,0,0,-.194,-halfPi);
  k.put(new THREE.CylinderGeometry(.135,.167,.024,20),0xffd478,0,0,-.214,-halfPi);
  k.put(new THREE.CircleGeometry(.131,20),0xfff8dc,0,0,-.227,0,Math.PI);
  k.put(new THREE.CircleGeometry(.047,12),0xffe8ac,0,0,-.23,0,Math.PI);
  k.box(steel,0,-.16,.02,.1,.14,.12);
  return k.assemble("EarlLamp",-.66,.19,-.44);
}

function evidence(k) {
  carton(k,-.27,.0,-.24,.6,.52,.74,0xd9a35c);
  carton(k,.32,.04,.12,.56,.6,.8,0xe8bf80);
  carton(k,-.24,.42,-.2,.5,.34,.54,0xd49a4f);
  carton(k,.014,-.583,-.05,1.17,.6,1.36,0xb87a3e);
  // Red evidence tape over every lid, whether it needs it or not.
  k.box(red,-.27,.268,-.24,.62,.016,.1);
  k.box(red,.32,.348,.12,.58,.016,.1);
  k.box(red,-.24,.6,-.2,.52,.016,.09,0,.4);
  k.box(paper,.32,.05,.546,.42,.24,.014);
  stencil(k,red,"EVIDENCE",.32,.05,.556,.36,.09,"back");
}

function lunch(k) {
  k.box(0x232138,0,-.51,.02,1.16,.72,1.28);
  k.box(teal,0,-.145,.02,1.2,.05,1.32);
  k.box(0xff367e,-.22,.07,-.16,.62,.36,.5);
  k.box(paper,-.22,.1,-.16,.636,.034,.516);
  k.bend(ink,.034,[-.37,.25,-.16],[-.34,.38,-.16],[-.1,.38,-.16],[-.07,.25,-.16]);
  for (const s of [-1,1]) k.box(gold,-.22+s*.19,.1,-.428,.07,.1,.03);
  k.disc(0x2f8f6a,.35,.14,-.2,.15,.6);
  k.disc(steel,.35,.49,-.2,.12,.12,0,.14);
  k.box(0xe9b66b,-.2,-.03,.4,.44,.09,.3,0,.18);
  k.box(0x52c456,-.2,.03,.4,.47,.03,.33,0,.18);
  k.box(0xf5d08a,-.2,.09,.4,.44,.09,.3,0,.18);
  // Fifteen minutes, wound to sixteen.
  k.put(new THREE.CylinderGeometry(.2,.2,.09,18),paper,.33,.13,.42,halfPi);
  k.box(ink,.33,.19,.474,.022,.12,.014);
  k.box(red,.36,.13,.476,.09,.02,.014);
}

function frames(id, k) {
  // Each lens is cut from its own frame silhouette. A bright rim, dark upper
  // tint and a pair of raked highlights keep the lens legible in low light.
  function lens(shape, frame, tint, center, inset, y = 0) {
    k.silhouette(frame, -.015, shape, .052);
    const glass = shape.map(([x,h]) => [center+(x-center)*inset, y+(h-y)*inset]);
    const shade = new THREE.Color(tint);
    k.decal((rgb, h) => rgb.setHex(0x120f30).lerp(shade, Math.max(0, .45 - h*1.9)), -.031, glass);
  }
  const tortoise = 0x48212a;
  for (const s of [-1,1]) {
    const side = points => points.map(([x,y]) => [s*x,y]);
    const hinge = id === "gary" || id === "greg" ? gold : id === "earl" ? steel : id === "karen" ? burgundy : id === "wayne" ? tortoise : ink;
    k.box(hinge, s*.702,.085,.16,.081,.094,.319);
    if (id === "karen") {
      lens(side([[.046,.07],[.17,.152],[.375,.213],[.833,.297],[.724,-.043],
        [.628,-.146],[.479,-.211],[.287,-.232],[.133,-.182],[.071,-.096]]),
      burgundy, 0xe84b79, s*.36, .79);
      k.decal(gold, -.035, side([[.063,.074],[.391,.203],[.849,.299],[.767,.227],[.39,.173]]));
      k.decal(paper, -.04, side([[.644,.136],[.693,.185],[.736,.141],[.683,.093]]));
    } else if (id === "wayne") {
      lens(side([[.068,.17],[.128,.209],[.655,.209],[.72,.168],[.72,-.147],
        [.662,-.222],[.161,-.222],[.078,-.173]]), tortoise, 0xb1bada, s*.397, .82);
      k.decal(0xd0824c,-.034,side([[.136,.21],[.651,.21],[.687,.188],[.113,.188]]));
      k.box(gold,s*.69,.121,-.035,.028,.028,.013);
    } else if (id === "gary") {
      lens(side([[.067,.133],[.105,.176],[.724,.176],[.75,.131],[.716,-.126],
        [.662,-.177],[.164,-.177],[.106,-.139]]), gold, 0x1abcd2, s*.429, .842);
      k.decal(0xffed95,-.034,side([[.073,.138],[.11,.182],[.734,.182],[.7,.141]]));
      k.box(ink,s*.711,.074,-.029,.032,.046,.012);
    } else if (id === "greg" || id === "earl") {
      // Oversized teardrops. Greg's are a size larger than regulation.
      const wide = id === "greg" ? 1.07 : 1;
      lens(side([[.069,.124],[.097,.172],[.17,.207],[.31,.225],[.54,.219],[.67,.197],[.744,.165],
        [.771,.12],[.778,.049],[.758,-.032],[.701,-.124],[.615,-.2],[.53,-.244],[.43,-.266],
        [.336,-.253],[.25,-.21],[.169,-.136],[.094,-.017],[.069,.06]]
        .map(([x,y]) => [x*wide,y*wide])), id === "greg" ? gold : steel, id === "greg" ? 0x7d5a22 : 0x9fc6ff, s*.43*wide, .865);
      k.decal(id === "greg" ? 0xffe193 : 0xe7f2ff,-.036,
        side([[.12,.176],[.21,.209],[.37,.216],[.55,.205],[.316,.201],[.2,.193]]));
      k.put(new THREE.CircleGeometry(.018,8),ink,s*.748*wide,.094,-.034,0,Math.PI);
    } else {
      // Continuous shield with a deep V on the nose and clipped lower corners.
      k.decal(teal,-.036,side([[.45,.142],[.756,.207],[.698,.118],[.574,.104]]));
    }
    // Parallel glints on both lenses, including the single-piece sports visor.
    const x = s*.37;
    for (const dx of [0,.116]) {
      const w = dx ? .027 : .068;
      k.decal(dx ? 0xa1dee9 : 0xf2fcff, -.04, [[x+dx-.039,.101],[x+dx-.039+w,.101],
        [x+dx+.078,-.052],[x+dx+.078-w,-.052]]);
    }
  }
  if (id === "kevin") {
    lens([[-.784,.228],[-.41,.186],[0,.122],[.41,.186],[.784,.228],[.727,-.079],
      [.528,-.212],[.216,-.212],[0,-.052],[-.216,-.212],[-.528,-.212],[-.727,-.079]],
    ink, 0x089bff, 0, .887);
    k.decal(teal, -.035, [[-.56,.169],[0,.119],[.56,.169],[0,.072]]);
  } else if (id === "greg" || id === "earl") {
    const alloy = id === "greg" ? gold : steel;
    k.box(alloy,0,.164,.011,.24,.03,.05);
    k.bend(alloy,.021,[-.096,.048,0],[0,.089,0],[.096,.048,0]);
  } else if (id === "gary") {
    for (const y of [.14,.028]) k.box(gold,0,y,.011,.221,.049,.055);
  } else if (id === "wayne") {
    k.box(paper, 0,.033,.001,.198,.104,.092);
    for (const x of [-.052,.005,.062]) k.box(0xc19e76,x,.032,-.05,.023,.103,.012,0,0,-.17);
  } else {
    k.box(gold,0,.026,.012,.147,.062,.061);
  }
  const frame = k.assemble("EyewearTrim");
  // Wrap the assembled glasses, including all the inlays, around the basket.
  const p = frame.geometry.attributes.position;
  const n = frame.geometry.attributes.normal;
  const normal = new THREE.Vector3();
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i);
    const bend = id === "kevin" ? .031 : .089;
    p.setZ(i,p.getZ(i)+bend*Math.abs(x));
    normal.set(n.getX(i)-Math.sign(x)*bend*n.getZ(i),n.getY(i),n.getZ(i)).normalize();
    n.setXYZ(i,normal.x,normal.y,normal.z);
  }
  return frame;
}

// Build just the selected geometry. One socket owns the expression animation
// for both the complete employee looks and their separate frames.
function accessories(k, parts, isRave) {
  if (parts.includes("parcels")) { parcels(k); k.assemble("Parcels"); }
  if (parts.includes("bananas")) { bananas(k); k.assemble("Bananas"); }
  if (parts.includes("dispenser")) {
    ticketDispenser(k);
    k.box(burgundy, 0, -.48, -.43, 1.12, .61, .65);
    k.assemble("Counter");
  }
  if (parts.includes("evidence")) { evidence(k); k.assemble("Evidence"); }
  if (parts.includes("lunch")) { lunch(k); k.assemble("LunchBreak"); }
  if (parts.includes("monitors")) { monitors(k); k.assemble("Monitors"); }
  if (parts.includes("hiVis")) { hiVis(k); k.assemble("UndercoverVest"); }
  if (parts.includes("cap")) { securityCap(k); k.assemble("SecurityCap"); }
  if (parts.includes("beacon")) {
    for (const s of [-1,1]) beacon(k,s*.66,-.06,.8,.85);
    k.assemble("Beacons");
  }
  if (parts.includes("stache")) {
    const hair = mustache(k);
    if (!isRave) hair.position.set(0, -.36, -1.21);
  }
  if (parts.includes("scanner")) {
    scanner(k);
    const mount = k.assemble("Scanner");
    if (!parts.includes("parcels")) {
      // Dock to the outside rail when another basket fills the well.
      mount.position.set(.595, -.32, .42);
    }
  }
  if (parts.includes("goldRim")) { goldRim(k, isRave); k.assemble("GoldRim"); }
  if (parts.includes("headset")) {
    const phones = headset(k, 0);
    if (parts.some(p => ["parcels","bananas","dispenser","evidence","lunch","monitors"].includes(p))) phones.position.z = .58;
  }
  if (parts.includes("tie")) {
    const tie = necktie(k);
    if (!isRave) tie.position.set(0, -.667, -1.114);
  }
}

export function replacesCargo(uniform) {
  return !!uniform && (EMPLOYEE_IDS.includes(uniform) || /(^|\+)(bananas|parcels|dispenser|evidence|lunch|monitors)(\+|$)/.test(uniform));
}

/** The same scuffed paint and part builder, for equipment that is not worn. */
export function propPaint() {
  const material = new THREE.MeshStandardMaterial({
    map: scuffMap(false), vertexColors: true, metalness: .22, roughness: .5, emissive: 0x141822,
  });
  return {
    on: parent => ({ ...makeKit(parent, material), stencil }),
    dispose() { material.map.dispose(); material.dispose(); },
  };
}

const builders = { player: playerTag, karen, kevin, wayne, gary, greg, earl };

/**
 * Attach group to a CartVisual after cart material setup. Time is in seconds.
 * @param {"player"|"karen"|"kevin"|"wayne"|"gary"|"greg"|"earl"} id
 * @param {{complaints?:number, imitation?:number, reducedMotion?:boolean, isRave?:boolean, uniform?:string, tag?:boolean, liveCargo?:boolean}} [options]
 */
export function createCupActor(id, { complaints = 0, imitation = 0, reducedMotion = false, isRave = false, uniform = "", tag = true, liveCargo = false } = {}) {
  if (EMPLOYEE_IDS.includes(uniform)) id = /** @type {typeof id} */ (uniform);
  const parts = id === "player" && uniform ? uniform.split("+") : [];
  const frameId = id !== "player" ? id : parts.includes("catEye") ? "karen"
    : parts.includes("sports") ? "kevin" : parts.includes("executive") ? "gary" : parts.includes("aviators") ? "earl" : "";
  const useKraft = id === "wayne" || parts.includes("parcels") || parts.includes("evidence");
  const group = new THREE.Group();
  group.name = "CupActor-" + id;
  // Reuse the named, per-cart GLTF parts. Never modify shared source materials.
  const finishes = parts.filter(part => Object.hasOwn(FINISH_PARTS, part));
  if (finishes.length) {
    const saved = new Map();
    group.addEventListener("added", () => {
      for (const part of finishes) {
        const slot = FINISH_PARTS[part];
        const color = FINISHES[part.slice(slot.length)];
        for (const n of slot === "wheel" ? [1, 2, 3, 4] : [10]) {
          const mesh = group.parent?.getObjectByName("tripo_part_" + n);
          if (mesh?.userData.raveGltfPartRole !== slot) continue;
          const m = mesh.material;
          if (!m?.color || saved.has(m)) continue;
          saved.set(m, [m.color.clone(), m.metalness, m.roughness]);
          m.color.setHex(color);
          m.metalness = .42;
          m.roughness = .28;
        }
      }
    });
    group.addEventListener("removed", () => {
      for (const [m, [color, metalness, roughness]] of saved) {
        m.color.copy(color);
        m.metalness = metalness;
        m.roughness = roughness;
      }
      saved.clear();
    });
  }
  // The player's number is directly above the spawn shield light. Its printed
  // ink needs constant contrast even during the bright opening pulse.
  const finish = { map: scuffMap(useKraft), vertexColors: true };
  const material = id === "player" && !parts.length ? new THREE.MeshBasicMaterial(finish)
    : new THREE.MeshStandardMaterial({ ...finish, metalness: .12, roughness: .54, emissive: 0x170e19 });
  const art = new THREE.Group();
  group.add(art);
  art.position.y = isRave ? .93 : .51;
  if (!isRave) art.scale.set(.831,.838,1);
  const cargo = liveCargo ? [] : null;
  const kit = makeKit(art, material, useKraft, cargo);
  const prop = id === "player" && !tag ? new THREE.Group()
    : builders[id](kit, id === "karen" ? complaints : imitation, isRave);
  if (parts.length) accessories(kit, parts, isRave);
  const tiePart = parts.includes("tie") ? art.getObjectByName("PerfectTie") : null;
  const headsetPart = parts.includes("headset") ? art.getObjectByName("Headphones") : null;
  const shelf = id === "karen" ? art : id === "wayne" ? art.getObjectByName("StockAndScanner")
    : id === "greg" ? art.getObjectByName("StakeoutKit")
    : id === "kevin" && imitation < 4 ? art.getObjectByName("EnergyDrinks") : null;
  const shelfRest = shelf?.position.y;
  if (!isRave && id === "greg") prop.position.set(0, -.36, -1.21);
  if (!isRave && id === "gary") prop.position.set(0, -.667, -1.114);
  if (!isRave && (id === "wayne" || id === "player")) prop.position.z -= .097;
  // Keep the player's selected visor, and Kevin's copy from stage three.
  let trim = null;
  if (frameId && !(id === "kevin" && imitation >= 3)) {
    const socket = new THREE.Group();
    socket.name = "CupEyewear";
    socket.position.set(0, isRave ? .38 : .207, isRave ? -1.265 : -1.151);
    if (!isRave) socket.scale.set(.791,.584,.87);
    group.add(socket);
    const pivot = new THREE.Group();
    socket.add(pivot);
    trim = frames(frameId, makeKit(pivot, material, useKraft));
    let root;
    group.addEventListener("added", () => {
      root = group.parent;
      mountCartEyewear(root, pivot);
    });
    group.addEventListener("removed", () => unmountCartEyewear(root));
  }

  let closed = false;
  let expression = 0;
  function update(dtSeconds, elapsedSeconds, mood = "idle") {
    if (closed) return;
    const t = reducedMotion ? 0 : elapsedSeconds;
    const target = mood === "hit" || mood === "fall" ? -1
      : mood === "loss" ? -.62 : mood === "ko" ? .98
        : mood === "win" ? .8 : mood === "rematch" ? .44 : 0;
    expression += (target - expression) * (reducedMotion ? 1 : 1 - Math.exp(-9 * dtSeconds));
    const intensity = Math.abs(expression);
    // A long pause between gestures keeps the faces still enough to read.
    const flourish = reducedMotion ? 0 : Math.max(0, Math.sin(t * 1.58)) ** 8;
    const tilt = reducedMotion ? 0 : Math.sin(t * 2.6);
    if (tiePart) tiePart.rotation.z = (.055*tilt + .25*Math.min(0,expression)) * (1-flourish);
    if (headsetPart) headsetPart.rotation.z = .049*tilt + .099*expression;
    if (trim) {
      const drop = frameId === "karen" ? Math.max(0, expression) * .119 + flourish*.021
        : frameId === "wayne" ? Math.max(0, -expression) * .068 : intensity*.035;
      trim.position.y = -drop;
      trim.rotation.z = (frameId === "wayne" ? .132 : .046) * expression;
      if (frameId === "gary") trim.rotation.x = .157 * Math.min(0, expression);
    }
    if (id === "karen") {
      prop.rotation.z = -.075 + .09*expression;
      prop.rotation.y = -.092 + .132*flourish;
      prop.rotation.x = -.117 + .098*intensity;
    } else if (id === "kevin") {
      prop.rotation.z = .049*tilt + .099*expression;
      prop.rotation.x = -.072*flourish - .054*expression;
    } else if (id === "wayne") {
      prop.rotation.x = -.075 - .284*flourish - .078*expression;
      prop.rotation.z = -.141 + .096*expression;
    } else if (id === "greg") {
      // One side lets go when he is found out.
      const slip = Math.max(0, -expression);
      prop.rotation.z = .035*tilt - .42*slip;
      prop.position.y = (isRave ? -.92 : -.36) - .06*slip;
    } else if (id === "earl") {
      const pose = group.parent?.userData.earlPose;
      prop.rotation.y = pose?.lamp ?? .8*Math.sin(t*.7);
    } else if (id === "gary") {
      const pose = group.parent?.userData.garyPose;
      prop.rotation.z = pose?.tieAngleRad ?? (.055*tilt + .25*Math.min(0,expression)) * (1-flourish);
      if (pose) {
        prop.position.y = (isRave ? -1.284 : -.667) + pose.tieDropY;
        if (trim) {
          trim.position.y += pose.dropY;
          trim.rotation.x += pose.tiltXRad;
          trim.rotation.z += pose.tiltZRad;
        }
      }
    } else {
      prop.rotation.x = -.17 - .146*expression - .069*flourish;
    }
  }
  update(0, 0);
  return {
    group,
    cargo,
    update,
    setFill(level) {
      // Keep the headset, rear clipboard and eyewear on their mounts.
      if (shelf) shelf.position.y = shelfRest + (level === 0 ? -.193 : (level-1)*.089);
    },
    dispose() {
      if (closed) return;
      closed = true;
      group.removeFromParent();
      group.traverse(child => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      material.map.dispose();
      material.dispose();
    },
  };
}
