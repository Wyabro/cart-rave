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
function makeKit(parent, material, cartons = false) {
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
  function assemble(name, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    parts.length = 0;
    mesh.userData.isThemeProp = true;
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  return { box, disc, oval, bend, silhouette, decal, sweep, put, assemble };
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
  k.put(new THREE.ExtrudeGeometry(curl,{depth:.538,bevelEnabled:false,curveSegments:5}),
    paper,-.269,0,0,0,halfPi);
  print("001",.021,-1.001,.038,.035,ink);
  for (let i=-4;i<=4;i++) k.box(red,i*.054,.126,-.999,.033,.012,.009);
}

function karen(k, complaints) {
  ticketDispenser(k);
  // A lidded coffee and document tray under the binder.
  k.disc(paper, .426,.154,.293,.171,.534,0,.12);
  k.disc(burgundy, .426,.16,.293,.161,.229,0,.143);
  k.disc(ink,.426,.428,.293,.189,.056);
  k.disc(0x493038,.426,.471,.293,.157,.038);
  k.box(ink,.426,.491,.186,.079,.017,.034);
  k.oval(gold,.426,.167,.451,.047,.072,.011,.3);
  k.box(burgundy,0,-.503,.29,1.151,.754,.681);
  k.box(gold,0,-.141,.29,1.179,.056,.704);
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
  return k.assemble("Complaints", -.184, .165, .264);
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
    k.box(ink,0,-.5,.075,1.145,.729,1.125);
    k.box(teal,0,-.146,.075,1.188,.058,1.162);
    // Rival energy drink sponsors. Stepped rims, tabs, printed lightning
    // marks and a double stripe on each tin.
    for (const s of [-1,1]) {
      const x = s*.362, h = s < 0 ? .073 : 0, z = s < 0 ? .048 : .287;
      const color = s < 0 ? 0xc4fa22 : 0xff367e;
      energyCan(k,x,h,z,color);
    }
    // The "winner's" trophy has no engraving.
    k.box(0x3a2944,0,-.036,-.082,.356,.176,.339);
    k.box(gold,0,-.039,-.257,.21,.092,.026);
    k.disc(gold,0,.147,-.082,.052,.215,0,.088);
    k.disc(gold,0,.321,-.082,.177,.192,0,.073);
    k.disc(0xffeb91,0,.423,-.082,.188,.031);
    k.disc(0x935026,0,.442,-.082,.148,.01);
    for (const s of [-1,1]) {
      k.bend(gold,.024,[s*.137,.374,-.082],[s*.234,.389,-.082],[s*.217,.294,-.082],[s*.095,.247,-.082]);
    }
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
  carton(k,-.313,.025,-.22,.623,.571,.806,0xcf8944);
  carton(k,.328,.11,.041,.574,.756,.716,0xede697);
  carton(k,-.272,.521,-.179,.56,.391,.579,0xf4a44e);
  carton(k,.014,-.583,-.174,1.193,.616,1.435,0xc47942);
  for (const [x,y,z] of [[-.16,-.115,.335],[-.352,-.096,.321],[-.22,-.102,.449]]) {
    k.bend(paper,.047,[x-.088,y,z],[x-.053,y+.038,z],[x+.041,y-.028,z],[x+.092,y+.022,z]);
  }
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
  // Packed in three rows, with a supporting crate and a price sticker on
  // every banana. Both ends narrow into a dark tip.
  k.box(0x895524,0,-.53,-.085,1.183,.779,1.445);
  k.box(0xb86a2a,0,-.133,-.085,1.234,.114,1.488);
  for (const s of [-1,1]) {
    k.box(0xe4a055,.594*s,-.028,-.085,.054,.114,1.492);
    for (const t of [-1,1]) k.box(0x864621,.531*s,-.063,-.085+.741*t,.102,.158,.072);
  }
  function banana(x,y,z,r,s,color,tilt,splay) {
    const arc = [
      [-.547,.308,0],[-.489,.208,.054],[-.403,.148,.084],[-.194,.037,.108],
      [.041,0,.12],[.249,.043,.108],[.424,.128,.069],[.509,.21,0],
    ];
    const point = (u,v) => [x+s*r*u,y+r*(v+tilt*u),z+splay*u*r];
    k.sweep(color,arc.map(([u,v,w]) => [...point(u,v),w*r,w*r]));
    const [sx,sy,sz] = point(-.499,.25);
    const [tx,ty,tz] = point(.467,.174);
    const [px,py,pz] = point(.08,.008);
    k.disc(0x61371c,sx,sy,sz,.037*r,.132*r,s*(.551+tilt));
    k.disc(0x865222,tx,ty,tz,.024*r,.089*r,s*(-.805+tilt));
    k.oval(paper,px,py,pz-.112*r,.066*r,.042*r,.016*r,.192*s);
  }
  for (let i=0; i<6; i++) {
    const s = i%2 ? 1 : -1;
    banana(.089*s,.005,-.776+i*.26,1.042,s,i%2 ? 0xffc400 : 0xffde16,.144*s,.095*s);
  }
  banana(-.074,.166,-.578,1,-1,0xffcb19,-.238,.128);
  banana(.094,.184,-.236,.953,1,0xffe014,-.103,.304);
  banana(-.041,.168,.105,.962,1,0xfaba00,.136,.233);
  banana(.087,.177,.368,.993,-1,0xffe932,-.115,-.126);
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
    const hinge = id === "gary" ? gold : id === "karen" ? burgundy : id === "wayne" ? tortoise : ink;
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
    if (parts.some(p => ["parcels","bananas","dispenser"].includes(p))) phones.position.z = .58;
  }
  if (parts.includes("tie")) {
    const tie = necktie(k);
    if (!isRave) tie.position.set(0, -.667, -1.114);
  }
}

export function replacesCargo(uniform) {
  return !!uniform && (EMPLOYEE_IDS.includes(uniform) || /(^|\+)(bananas|parcels|dispenser)(\+|$)/.test(uniform));
}

const builders = { player: playerTag, karen, kevin, wayne, gary };

/**
 * Attach group to a CartVisual after cart material setup. Time is in seconds.
 * @param {"player"|"karen"|"kevin"|"wayne"|"gary"} id
 * @param {{complaints?:number, imitation?:number, reducedMotion?:boolean, isRave?:boolean, uniform?:string, tag?:boolean}} [options]
 */
export function createCupActor(id, { complaints = 0, imitation = 0, reducedMotion = false, isRave = false, uniform = "", tag = true } = {}) {
  if (EMPLOYEE_IDS.includes(uniform)) id = /** @type {typeof id} */ (uniform);
  const parts = id === "player" && uniform ? uniform.split("+") : [];
  const frameId = id !== "player" ? id : parts.includes("catEye") ? "karen"
    : parts.includes("sports") ? "kevin" : parts.includes("executive") ? "gary" : "";
  const useKraft = id === "wayne" || parts.includes("parcels");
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
  const kit = makeKit(art, material, useKraft);
  const prop = id === "player" && !tag ? new THREE.Group()
    : builders[id](kit, id === "karen" ? complaints : imitation, isRave);
  if (parts.length) accessories(kit, parts, isRave);
  const tiePart = parts.includes("tie") ? art.getObjectByName("PerfectTie") : null;
  const headsetPart = parts.includes("headset") ? art.getObjectByName("Headphones") : null;
  const shelf = id === "karen" ? art : id === "wayne" ? art.getObjectByName("StockAndScanner")
    : id === "kevin" && imitation < 4 ? art.getObjectByName("EnergyDrinks") : null;
  const shelfRest = shelf?.position.y;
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
