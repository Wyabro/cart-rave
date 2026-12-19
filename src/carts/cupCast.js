// Chapter 1 accessories sit on the visual root. The cart still owns its face,
// wheel pivots, paint and physics. Front points down local -Z.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const ink = 0x221b32;
const gold = 0xffba35;
const paper = 0xfff6cf;
const red = 0xef3452;
const teal = 0x23ebf7;
const burgundy = 0x89103e;
const steel = 0x9babc5;
const halfPi = Math.PI / 2;

// Fine scuffs and pits stay in object UVs when the loose parts move.
function scuffMap() {
  const bytes = new Uint8Array(64 * 64 * 4);
  let seed = 128;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const scratch = (x + 3 * y) % 53 === 0 && x > 22 && x < 34;
      const lightness = scratch ? 163 : 226 + (seed >>> 27);
      const i = 4 * (x + 64 * y);
      bytes[i] = bytes[i + 1] = bytes[i + 2] = Math.min(lightness, 255);
      bytes[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(bytes, 64, 64);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

// Bake the fixed parts of each prop into one draw, including the multicolor trim.
function makeKit(parent, material) {
  const parts = [];
  function put(shape, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    const count = g.attributes.position.count;
    const rgb = new THREE.Color(color);
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(data, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(data, 3));
    parts.push(g);
  }
  function box(color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    put(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  function disc(color, x, y, z, r, h, axis = 0, base = r) {
    put(new THREE.CylinderGeometry(r, base, h, 14), color, x, y, z, 0, 0, axis);
  }
  function oval(color, x, y, z, w, h, d, tilt = 0) {
    put(new THREE.SphereGeometry(1, 12, 8).scale(w, h, d), color, x, y, z, 0, 0, tilt);
  }
  function bend(color, r, ...points) {
    const path = new THREE.CatmullRomCurve3(points.map(([x,y,z]) => new THREE.Vector3(x,y,z)));
    put(new THREE.TubeGeometry(path, 12, r, 6), color, 0, 0, 0);
  }
  function silhouette(color, z, points, thickness = .04) {
    const outline = new THREE.Shape(points.map(([x,y]) => new THREE.Vector2(x, y)));
    put(new THREE.ExtrudeGeometry(outline, {
      depth: thickness, bevelSegments: 1, bevelThickness: .012, bevelSize: .012,
    }), color, 0, 0, z);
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
  return { box, disc, oval, bend, silhouette, assemble };
}

function barcode(kit, x, y, z, w) {
  kit.box(paper, x, y, z, w, .18, .018);
  for (let i = 0; i < 11; i++) {
    kit.box(ink, x + (i - 5) * w / 13, y, z + .012, (i % 3 === 1 ? .055 : .024) * w, .116, .01);
  }
}

function playerTag(k) {
  // Die-stamped temporary employee number on the handle. Raised numerals
  // remain legible in the chase view even at low texture quality.
  k.box(ink, 0, 0, 0, .77, .36, .048);
  k.box(0xffd322, 0, 0, .028, .74, .323, .022);
  for (const sign of [-1,1]) k.box(ink, .289 * sign, .18, -.043, .042, .17, .16);
  const masks = ["0110000", "1101101", "1111111"];
  const strokes = [[0,1],[1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]];
  masks.forEach((mask, i) => strokes.forEach(([x,y], j) => {
    if (mask[j] === "1") k.box(ink, -.195 + i * .165 + x * .054, y * .096, .046, x ? .036 : .13, x ? .11 : .034, .016);
  }));
  return k.assemble("Employee128", 0, -.035, 1.31);
}

function karen(k, complaints) {
  // Molded side-swept bob, with separate caramel tips and ridges in the fringe.
  k.oval(0xd58025, -.036, .15, -.555, .84, .345, .56, -.17);
  k.oval(0xffc647, .22, .27, -.69, .62, .28, .48, .18);
  k.oval(0xffdf77, -.22, .265, -.887, .69, .24, .42, .31);
  // Taper the swept fringe to a point over one eye.
  k.silhouette(0xffc730, -1.215, [[-.753,-.018],[-.832,.256],[-.618,.414],[-.076,.542],[.367,.461],[.286,.382],[-.222,.212],[-.617,.141]], .193);
  k.bend(0xffed89, .032, [-.781,.163,-1.242],[-.543,.32,-1.247],[-.089,.444,-1.239],[.223,.468,-1.175]);
  for (const s of [-1,1]) {
    k.oval(0xffbb31, s * .741, .01, -.67, .176, s < 0 ? .48 : .32, .385, s * .24);
    k.oval(0xffdc55, s * .803, -.075, -.612, .11, .26, .21, s * .3);
  }
  k.bend(0xffefac, .024, [-.658,.161,-1.2],[-.31,.388,-1.237],[.08,.53,-1.06],[.39,.53,-.85]);
  // Insulated takeaway cup.
  k.disc(paper, .459, .16, .285, .17, .515, 0, .12);
  k.disc(burgundy, .459, .166, .285, .161, .229, 0, .143);
  k.disc(ink, .459, .434, .285, .188, .056);
  k.disc(0x453139, .459, .473, .285, .152, .048);
  k.box(burgundy,.007,-.535,.29,1.155,.78,.669);
  k.box(gold,.009,-.165,.29,1.191,.071,.714);
  k.assemble("SalonAndCoffee");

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
  return k.assemble("Complaints", -.273, .165, .451);
}

function kevin(k, imitation) {
  // Two oversized cans with lightning decals. The ear pads stay distinctive
  // after he imitates the player's sunglasses.
  k.box(ink, 0,-.523,.278,1.147,.794,.716);
  k.box(teal,0,-.151,.278,1.188,.071,.746);
  // Sponsor pennant and checkered stripes on the rear.
  k.box(ink, 0,-.327,.921,1.19,.381,.063);
  k.box(0xc4fa22,0,-.327,.971,.486,.271,.045);
  k.silhouette(ink,1,[[.025,-.436],[-.088,-.302],[-.029,-.302],[-.054,-.218],[.104,-.341],[.012,-.341]],.015);
  for (const s of [-1,1]) {
    for (let i=0; i<3; i++) {
      k.box(paper,s*(.311+i*.107),-.327+(i%2 ? .067 : -.067),.964,.109,.129,.033);
    }
    const h = s < 0 ? .09 : 0;
    const color = s < 0 ? 0xc4fa22 : 0xff367e;
    k.disc(ink, s*.228, h+.116, .32, .173, .557);
    k.disc(color, s*.228, h+.109, .32, .177, .429);
    k.disc(steel, s*.228, h+.409, .32, .158, .045);
    k.box(ink, s*.228, h+.434, .32, .064, .015, .115);
    for (const z of [.139,.501]) k.box(ink, s*.228, h+.137, z, .079, .266, .022, 0, 0, -.405);
  }
  k.assemble("EnergyDrinks");
  k.bend(ink, .082, [-.907,-.414,0],[-.86,.248,0],[0,.545,0],[.86,.248,0],[.907,-.414,0]);
  k.bend(teal, .029, [-.899,-.188,-.082],[-.799,.316,-.082],[0,.551,-.082],[.799,.316,-.082],[.899,-.188,-.082]);
  for (const s of [-1,1]) {
    k.disc(ink, s*.858, -.355, 0, .316, .213, halfPi);
    k.disc(imitation >= 3 ? gold : teal, s*.973, -.355, 0, .259, .08, halfPi);
    k.disc(ink, s*1.023, -.355, 0, .217, .047, halfPi);
    for (let i = -1; i <= 1; i++) k.box(teal, s*1.053, -.355, .087*i, .02, i ? .119 : .257, .045);
  }
  k.bend(ink,.032,[-.857,-.475,0],[-.857,-.58,-.375],[-.678,-.713,-.647],[-.428,-.727,-.79]);
  k.oval(0x372456,-.415,-.726,-.81,.153,.079,.089);
  return k.assemble("Headphones",0,0,-.538);
}

function wayne(k) {
  function carton(x, y, z, w, h, d) {
    k.box(0xc97637, x, y, z, w,h,d);
    k.box(0xedac59, x, y+h*.48, z, w+.017,.058,d+.017);
    k.box(0xffdb94, x, y+.013, z, .112,h+.031,d+.024);
    barcode(k, x+w*.151, y, z+d*.5+.022, w*.455);
    k.box(paper,x,y,z-d*.5-.018,w*.5,.163,.013);
    k.box(red,x,y,z-d*.5-.03,w*.355,.056,.017,0,0,-.135);
  }
  carton(-.318,.021,-.22,.691,.571,.826);
  carton(.351,.16,.041,.574,.666,.72);
  carton(-.302,.497,-.179,.556,.376,.579);
  carton(.014,-.561,-.023,1.187,.658,1.137);
  k.box(paper,-.184,.049,.335,.143,.074,.075,0,.05,.426);
  k.box(paper,-.048,.048,.347,.159,.079,.077,.267,-.559,-.426);
  k.box(ink,.614,.18,-.496,.116,.559,.117,.245);
  k.box(0xf99b16,.616,.471,-.442,.249,.251,.389,.21);
  k.box(ink,.616,.514,-.644,.206,.162,.037,.21);
  k.box(red,.616,.514,-.666,.146,.037,.023,.21);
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

function gary(k, imitation, isRave) {
  const frontDrop = isRave ? .199 : 0;
  const front = isRave ? -1.136 : -1.05;
  for (const s of [-1,1]) {
    k.box(gold,s*.78,-.008-frontDrop/2,-.117,.064,.065,2.055,-frontDrop/2);
    for (let i = 0; i < 3; i++) {
      const x = s*(.12+.166*i);
      const y = .331-i*.102;
      const z = -.329+i*.213;
      k.bend(0xffd510, .112, [x,y+.132,z-.365],[x,y,z-.052],[x,y+.056,z+.244],[x,y+.226,z+.464]);
      k.disc(0x76401b,x,y+.246,z+.459,.048,.13);
      k.oval(paper,x,y+.092,z,.062,.031,.083);
    }
  }
  k.box(gold,0,-.008-frontDrop,front,1.62,.063,.069);
  k.box(0x714424,0,-.399,.042,1.245,.902,1.102);
  k.box(0xc58628,0,.074,.042,1.296,.12,1.164);
  k.bend(0xffc717,.124,[-.573,.337,-.549],[-.256,.093,-.649],[.161,.051,-.696],[.526,.185,-.63]);
  k.oval(paper,-.136,.087,-.787,.067,.047,.026);
  k.disc(0x6c3015,-.591,.386,-.563,.057,.155,.437);
  k.box(gold,0,.011,.898,1.62,.063,.069);
  k.box(0x085538,0,-.349,.969,1.075,.553,.083);
  k.box(gold,0,-.349,1.02,1,.48,.032);
  k.box(0x87532d,.002,-.351,1.041,.927,.408,.029);
  k.box(gold,0,-.351,1.06,.876,.351,.025);
  for(const s of [-1,1]) k.box(ink,.269*s,-.361,1.082,.247,.039,.019);
  k.bend(ink,.055,[-.106,-.272,1.088],[0,-.418,1.088],[.125,-.243,1.088]);
  k.assemble("RegionalProduce");
  // The clip is a banana. A defeat can tip the tie, but only briefly.
  k.box(ink,0,-.074,.059,.209,.101,.159);
  for(const s of [-1,1]) {
    k.silhouette(paper,-.002,[[s*.113,-.029],[s*.299,.021],[s*.239,-.148]]);
  }
  k.silhouette(ink,0,[[-.072,-.141],[.072,-.141],[.156,-.609],[0,-.778],[-.156,-.609]]);
  k.silhouette(0x312239,-.017,[[-.157,0],[.157,0],[.071,-.192],[-.071,-.192]]);
  k.bend(gold,.034,[-.125,-.337,-.03],[0,-.396,-.03],[.137,-.307,-.03]);
  return k.assemble("PerfectTie", 0, -1.159, -1.194);
}

function frames(id, k) {
  for (const s of [-1,1]) {
    // Hinges wrap the visor corners, reaching the basket wall on either body.
    const rim = id === "gary" ? gold : id === "karen" ? burgundy : ink;
    const hinge = id === "karen" || id === "kevin" ? .218 : .113;
    k.box(rim, s*.655,hinge,.105,.076,.073,.237);
    if (id === "karen") {
      k.silhouette(burgundy, -.032, [[s*.054,.1],[s*.456,.25],[s*.889,.382],[s*.708,.012],[s*.564,.151],[s*.064,.055]]);
      k.bend(gold,.029,[s*.022,.068,-.063],[s*.343,.151,-.063],[s*.689,.236,-.063],[s*.866,.366,-.063]);
      k.oval(paper, s*.703,.254,-.061,.046,.048,.024);
    } else if (id === "wayne" || id === "gary") {
      const color = id === "wayne" ? 0x432531 : gold;
      for (const side of [-1,1]) {
        k.box(color,s*.382,side*.226,0,.664,.057,.062);
        k.box(color,s*.382+side*.321,0,0,.058,.453,.062);
      }
    } else {
      k.box(ink, s*.396,.225,0,.515,.086,.053,0,0,s*.155);
      k.box(teal, s*.538,.25,-.033,.211,.038,.014,0,0,s*.155);
    }
  }
  if (id === "wayne" || id === "gary") {
    k.box(id === "wayne" ? paper : gold, 0,.03,0,.156,.096,.062);
    if (id === "wayne") {
      for (const x of [-.042,.013]) k.box(0xc19e76,x,.03,-.041,.018,.093,.012,0,0,-.17);
    }
  }
  return k.assemble("EyewearTrim");
}

const builders = { player: playerTag, karen, kevin, wayne, gary };

/**
 * Attach group to a CartVisual after cart material setup. Time is in seconds.
 * @param {"player"|"karen"|"kevin"|"wayne"|"gary"} id
 * @param {{complaints?:number, imitation?:number, reducedMotion?:boolean, isRave?:boolean}} [options]
 */
export function createCupActor(id, { complaints = 0, imitation = 0, reducedMotion = false, isRave = false } = {}) {
  const group = new THREE.Group();
  group.name = "CupActor-" + id;
  const material = new THREE.MeshStandardMaterial({
    map: scuffMap(), vertexColors: true, metalness: .12, roughness: .54, emissive: 0x170e19,
  });
  const art = new THREE.Group();
  group.add(art);
  art.position.y = isRave ? .93 : .51;
  if (!isRave) art.scale.set(.831,.838,1);
  const prop = builders[id](makeKit(art, material), id === "karen" ? complaints : imitation, isRave);
  if (!isRave && id === "gary") prop.position.set(0, -.667, -1.114);
  if (!isRave && (id === "wayne" || id === "player")) prop.position.z -= .097;
  // Preserve the base visor when Kevin copies the player's glasses.
  const trim = id === "player" || (id === "kevin" && imitation >= 3)
    ? null : frames(id, makeKit(group, material));
  const trimY = isRave ? .373 : .207;
  if (trim) {
    trim.position.set(0, trimY, isRave ? -1.274 : -1.151);
    if (!isRave) trim.scale.set(.791,.584,.87);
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
    if (trim) {
      const drop = id === "karen" ? Math.max(0, expression) * .132 + flourish*.021
        : id === "wayne" ? Math.max(0, -expression) * .132 : intensity*.035;
      trim.position.y = trimY - drop * trim.scale.y;
      trim.rotation.z = (id === "wayne" ? .132 : .046) * expression;
    }
    if (id === "karen") {
      prop.rotation.z = -.181 + .128*expression;
      prop.rotation.y = -.22 + .232*flourish;
      prop.rotation.x = -.18 + .127*intensity;
    } else if (id === "kevin") {
      prop.rotation.z = .049*tilt + .099*expression;
      prop.rotation.x = -.195*flourish - .122*expression;
    } else if (id === "wayne") {
      prop.rotation.x = -.075 - .284*flourish - .078*expression;
      prop.rotation.z = -.141 + .096*expression;
    } else if (id === "gary") {
      prop.rotation.z = (.055*tilt + .25*Math.min(0,expression)) * (1-flourish);
    } else {
      prop.rotation.x = -.17 - .146*expression - .069*flourish;
    }
  }
  update(0, 0);
  return {
    group,
    update,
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
