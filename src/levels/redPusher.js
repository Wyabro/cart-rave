import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadStockProp } from "./stockProps.js";
import { applyCartWear } from "../carts/cartWear.js";

const rubber = 0x1b1924, graphite = 0x444756, steel = 0xc3bec0, red = 0xaf1823;
const amber = 0xffa21b, ivory = 0xfff2cb;

// One decal sheet for the side plates, electrical warning and service label.
// Keep the operator anonymous even in the close-ups.
function fleetPlate() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  if (!c) return null;
  const backing = c.createLinearGradient(0,0,0,160);
  backing.addColorStop(0,"#202330");
  backing.addColorStop(.48,"#303542");
  backing.addColorStop(1,"#1a1922");
  c.fillStyle = backing;
  c.fillRect(0,0,512,256);
  c.fillStyle = "#ffbf43";
  for (let i = 0; i < 3; i++) {
    const x = 26 + i*58;
    c.beginPath();
    c.moveTo(x,25); c.lineTo(x+34,25); c.lineTo(x+68,80);
    c.lineTo(x+34,135); c.lineTo(x,135); c.lineTo(x+34,80);
    c.fill();
  }
  c.fillStyle = "#fff2d7";
  c.font = "italic 1000 137px Arial";
  c.textBaseline = "middle";
  c.fillText("01",222,90);
  c.fillStyle = "#111522";
  c.fillRect(406,25,82,112);
  c.fillRect(433,17,28,10);
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i ? "#9cffce" : "#3b655e";
    c.fillRect(416,36+24*i,62,16);
  }

  // High voltage symbol beside the slotted speaker grille.
  c.fillStyle="#ffc342";
  c.beginPath();
  c.moveTo(57,169); c.lineTo(99,244); c.lineTo(15,244); c.fill();
  c.fillStyle="#222430";
  c.beginPath();
  c.moveTo(68,184); c.lineTo(43,214); c.lineTo(57,214);
  c.lineTo(51,236); c.lineTo(73,206); c.lineTo(58,206); c.fill();
  for (let i=0; i<5; i++) {
    c.fillStyle="#6e7281";
    c.fillRect(118,178+i*14,110,7);
    c.fillStyle="#0e0f17";
    c.fillRect(118,176+i*14,110,7);
  }
  // Faded inspection sticker with an inventory barcode.
  c.fillStyle="#e8e1cb";
  c.fillRect(256,160,256,96);
  c.fillStyle="#242838";
  c.fillRect(264,167,240,29);
  c.font="900 22px Arial";
  c.fillStyle="#ffde7f";
  c.fillText("SERVICE   /   01",290,183);
  c.fillStyle="#292530";
  for (let i=0; i<55; i++) c.fillRect(275+i*4,204,1+((i*i+3*i)%5)*.5,38);
  for (let i=0; i<930; i++) {
    c.fillStyle=i%3 ? "#21161342" : "#fff4d64c";
    c.fillRect((i*79)%512,(i*i*13+7*i)%257,1+(i%7),1+(i%3));
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// The same paint, scuff and clear coat response as the playable cart.
// Fix the seed per finish so the marks stay in place across cuts.
function finish(mesh, role, seed) {
  applyCartWear(mesh.material,role,mesh.geometry,1);
  const wear = mesh.material.userData.cartWearUniforms;
  wear.uWearSeed.value.set(21.1,seed,37.3);
  wear.uWearScuff.value = .62;
  wear.uWearGrime.value = .68;
  if (role==="body") {
    wear.uWearChip.value = .91;
    wear.uWearScratch.value = .58;
    wear.uWearBump.value = .55;
  }
}

// Scraped enamel along exposed edges. Paint red and orange swatches once,
// reserving the last strip for hardware that keeps its own vertex color.
function panelPaint() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const c = canvas.getContext("2d");
  if (!c) return null;
  let state = 4201;
  const rand = () => (state = Math.imul(1664525,state) + 1013904223 >>> 0) / 4294967296;
  c.fillStyle = "white";
  c.fillRect(0,0,512,512);
  for (const {y,base,edge} of [
    {y:0, base:"#b92126", edge:"#76131b"},
    {y:240, base:"#f67923", edge:"#a7440d"},
  ]) {
    c.save();
    c.translate(0,y);
    const coat = c.createLinearGradient(0,0,0,240);
    coat.addColorStop(0,edge);
    coat.addColorStop(.14,base);
    coat.addColorStop(.7,base);
    coat.addColorStop(1,edge);
    c.fillStyle = coat;
    c.fillRect(0,0,512,240);
    for (let i=0; i<2100; i++) {
      c.fillStyle = i%3 ? "#180d1330" : "#ffe59f38";
      c.fillRect(rand()*512,rand()*240,1+rand()*3,1+rand()*2);
    }
    for (let i=0; i<64; i++) {
      c.save();
      c.translate(9+rand()*494,rand()<.5 ? 5+rand()*25 : 209+rand()*25);
      c.rotate((rand()-.5)*.55);
      // Separate the dark primer from the glint of the steel edge.
      for(let j=0;j<7;j++) {
        const x=rand()*15-7, v=rand()*3-1, w=rand()*9;
        c.fillStyle="#220f15ac";
        c.fillRect(x,v,w,1.8);
        c.fillStyle="#eedabc9c";
        c.fillRect(x,v+1,w*.78,1.2);
      }
      c.restore();
    }
    c.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Small surface variations keep the painted covers legible under the dock lights.
function powderCoat() {
  const data = new Uint8Array(128*128*4);
  for (let i=0; i<data.length; i+=4) {
    const grain = Math.sin(i*7.126)*.5 + Math.cos(i*1.8675)*.5;
    data[i] = 128 + 54*grain;
    data[i+1] = 206 + 45*grain;
    data[i+2] = data[i+3] = 255;
  }
  const map = new T.DataTexture(data,128,128);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Local +X is forward. The cabless unit keeps the low red hood, orange control
// box and paired lamps visible even in the distant cart-return silhouette.
function chassis(root, own, fallback) {
  const enamel = [], metal = [], trim = [], lamps = [];
  const paint = panelPaint();
  if (paint) own(paint);
  function piece(bucket, shape, color, x,y,z, rz=0, ry=0) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.rotateZ(rz).rotateY(ry).translate(x,y,z);
    const tint = new T.Color(color);
    if (paint && bucket===enamel) {
      const panels = shape.type==="RoundedBoxGeometry" && (color===red || color===0xc31924 || color===0xf66615);
      if (panels) tint.setHex(color===red ? 0xeaeaea : 0xffffff);
      const uv = geo.attributes.uv;
      const top = color===0xf66615 ? 240 : 0;
      for (let i=0; i<uv.count; i++) {
        if (panels) uv.setY(i,1-(top+4+(1-uv.getY(i))*232)/512);
        else uv.setY(i,.03);
      }
    }
    const rgb = new T.BufferAttribute(new Float32Array(geo.attributes.position.count*3),3);
    for (let i=0; i<rgb.count; i++) rgb.setXYZ(i,tint.r,tint.g,tint.b);
    geo.setAttribute("color",rgb);
    bucket.push(geo);
  }
  function block(bucket,color, x,y,z, w,h,d, r=0, rz=0) {
    piece(bucket,r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),color,x,y,z,rz);
  }
  function drum(bucket,color,x,y,z,r,d,axis="z",segments=16) {
    const cylinder = new T.CylinderGeometry(r,r,d,segments);
    if (axis==="z") cylinder.rotateX(Math.PI/2);
    if (axis==="x") cylinder.rotateZ(Math.PI/2);
    piece(bucket,cylinder,color,x,y,z);
  }

  // Rolled sheet fenders follow the tires. A dark inner lip leaves a visible
  // gap above the tread, with a narrow strip of exposed metal on the rim.
  function arch(bucket,color,x,z,inside,outside,depth) {
    const section = new T.Shape();
    const a=.24, b=Math.PI-a;
    section.absarc(0,0,outside,a,b,false);
    section.absarc(0,0,inside,b,a,true);
    section.closePath();
    const cover = new T.ExtrudeGeometry(section,{
      curveSegments:10,depth,bevelSegments:2,bevelSize:.004,bevelThickness:.004,
    });
    piece(bucket,cover,color,x,.24,z-depth/2);
  }

  // Recessed belly, split steel wheel guards and a raised battery lid.
  block(trim,rubber,0,.335,0,1.72,.32,.656,.052);
  block(metal,graphite,0,.53,0,1.84,.123,.92,.041);
  block(enamel,red,-.024,.724,0,1.74,.358,.904,.105);
  block(trim,rubber,-.035,.895,0,1.55,.033,.803,.013);
  block(enamel,0xc31924,-.035,.94,0,1.57,.092,.825,.041);
  // Ribbed lid pad and a recessed handle between its latches.
  block(trim,rubber,.253,.986,0,.798,.014,.623,.006);
  for (const side of [-1,1]) for (let i=0; i<6; i++) {
    block(trim,graphite,-.062+.126*i,.996,side*.169,.076,.009,.235,.004);
  }
  block(metal,graphite,.26,.999,0,.449,.011,.083,.005);
  block(trim,rubber,.26,1.005,0,.406,.006,.054,.003);
  block(trim,rubber,-.425,.994,0,.401,.039,.563,.017);
  block(trim,rubber,-.854,.55,0,.125,.29,.84,.044);
  for (const side of [-1,1]) {
    const z = side*.457;
    block(enamel,0xad141a,0,.413,z,.523,.295,.083,.035);
    block(trim,rubber,0,.291,z,.59,.064,.11,.022);
    for (const x of [-.55,.55]) {
      arch(metal,graphite,x,side*.419,.258,.32,.203);
      arch(enamel,0x971724,x,side*.482,.28,.327,.093);
      arch(metal,steel,x,side*.53,.278,.289,.01);
      for (const dx of [-.257,.257]) drum(metal,steel,x+dx,.403,side*.536,.016,.012,"z",6);
    }
    for (let i=0; i<5; i++) {
      const x = -.699 + i*.061;
      block(trim,rubber,x,.736,z,.035,.168,.015,.006,-.21);
      block(metal,graphite,x+.012,.742,z+side*.01,.012,.147,.013,.004,-.21);
    }
    // Exposed edge around the darker, recessed fleet panel.
    block(metal,steel,.204,.733,z,.87,.283,.022,.011);
    block(trim,0x202837,.204,.733,side*.469,.853,.263,.017,.008);
    for (const x of [-.195,.602]) drum(metal,steel,x,.733,side*.482,.009,.01,"z",6);
    block(trim,rubber,.004,.424,side*.501,.349,.166,.023,.01);
    for (let i=0; i<4; i++) block(metal,steel,0,.368+i*.037,side*.516,.299,.012,.021,.005);
    for (const x of [-.185,.185]) drum(metal,steel,x,.425,side*.508,.012,.017,"z",6);
    block(lamps,amber,.749,.699,z,.088,.054,.016,.008);
    block(lamps,0xff3b1a,-.868,.703,side*.323,.073,.116,.123,.018);
    // Hinged front arms carry the twin rubber cart stops.
    block(metal,steel,.854,.322,side*.263,.322,.09,.078,.014,.42);
    block(trim,rubber,.824,.731,side*.254,.1,.176,.269,.035);
    block(metal,steel,.874,.733,side*.254,.016,.129,.225,.008);
    block(lamps,ivory,.886,.736,side*.254,.018,.097,.202,.008);
    for (let i=-2; i<=2; i++) block(metal,graphite,.898,.736,side*.254+i*.036,.01,.098,.004);
    for (const y of [.336,.505]) drum(metal,graphite,1.014,y,side*.336,.092,.023,"y",24);
    drum(metal,steel,1.014,.423,side*.336,.045,.312,"y");
    drum(trim,rubber,1.014,.423,side*.336,.088,.243,"y");
    drum(enamel,amber,1.014,.423,side*.336,.09,.071,"y");
    // Guard rails and insulated grips behind the control box.
    block(metal,graphite,-.693,1.191,side*.304,.063,.569,.061,.019,.32);
    drum(metal,steel,-.774,1.429,side*.304,.034,.186,"x");
    block(trim,rubber,-.591,1.005,side*.29,.153,.057,.121,.022);
    for (const x of [-.627,.48]) {
      block(metal,graphite,x,.896,side*.404,.117,.084,.034,.012);
      drum(metal,steel,x,.919,side*.422,.015,.131,"x");
      block(metal,steel,x,.891,side*.422,.067,.035,.014,.005);
    }
  }
  block(metal,graphite,.966,.402,0,.103,.159,.748,.028);
  block(enamel,amber,1.022,.414,0,.031,.132,.521,.01);
  for (let i=-2; i<=2; i++) piece(trim,new T.BoxGeometry(.009,.142,.053).rotateX(.46),rubber,1.04,.414,i*.096);
  block(trim,rubber,.857,.72,0,.032,.169,.188,.013);
  for (const y of [.67,.72,.77]) block(metal,steel,.874,y,0,.011,.014,.148);
  // Tall orange power head, reflective waist, emergency stop and amber lens.
  block(metal,graphite,-.459,1.179,0,.185,.442,.45,.038);
  for (const y of [1.06,1.097,1.134]) block(trim,rubber,-.459,y,0,.23,.025,.478,.011);
  block(enamel,0xf66615,-.449,1.338,0,.421,.393,.647,.078);
  block(trim,rubber,-.449,1.303,0,.434,.068,.662,.024);
  block(enamel,ivory,-.449,1.303,0,.437,.032,.665,.015);
  block(trim,rubber,-.449,1.531,0,.379,.064,.607,.029);
  block(metal,graphite,-.237,1.419,0,.031,.145,.429,.015);
  for (const side of [-1,1]) {
    drum(metal,steel,-.212,1.42,side*.187,.012,.019,"x",6);
    block(metal,graphite,-.45,1.561,side*.202,.236,.023,.09,.01);
  }
  drum(metal,graphite,-.448,1.587,0,.108,.064,"y");
  drum(lamps,0xff8b13,-.448,1.667,0,.088,.111,"y");
  for (let i=0; i<5; i++) drum(lamps,i===2?ivory:amber,-.448,1.632+i*.018,0,.092,.012,"y",24);
  drum(trim,graphite,-.448,1.729,0,.086,.023,"y");
  drum(trim,rubber,-.866,1.429,0,.047,.732);
  for (const side of [-1,1]) for (let i=0; i<8; i++) {
    drum(trim,graphite,-.866,1.429,side*(.09+i*.027),.049,.008);
  }
  drum(enamel,amber,-.696,1.367,0,.083,.074,"x");
  drum(enamel,red,-.755,1.367,0,.062,.059,"x");
  for (const side of [-1,1]) {
    drum(enamel,amber,-.865,1.429,side*.326,.051,.024);
    // Recessed selector, charge lamp and black retaining clip.
    block(trim,rubber,-.454,1.428,side*.324,.178,.079,.021,.01);
    for (let i=0; i<3; i++) drum(lamps,i===0?0x7bffb2:amber,-.501+i*.047,1.43,side*.339,.013,.008);
    block(metal,graphite,-.452,1.189,side*.325,.109,.071,.02,.007);
    block(metal,steel,-.452,1.192,side*.339,.086,.017,.013);
    for(const dx of [-.078,.078]) drum(metal,graphite,-.448+dx,1.662,side*.073,.009,.141,"y",8);
    const cable = new T.CatmullRomCurve3([
      new T.Vector3(-.602,1.393,side*.209),new T.Vector3(-.757,1.288,side*.209),
      new T.Vector3(-.718,1.08,side*.209),new T.Vector3(-.51,.991,side*.209),
    ]);
    piece(trim,new T.TubeGeometry(cable,12,.015,6,false),rubber,0,0,0);
    for(const x of [-.58,-.324]) drum(metal,steel,x,1.437,side*.327,.012,.012,"z",6);
  }
  if (fallback) for (const side of [-1,1]) for (const x of [-.55,.55]) {
    drum(trim,rubber,x,.24,side*.409,.24,.179,"z",32);
    drum(metal,steel,x,.24,side*.502,.145,.017);
    drum(trim,graphite,x,.24,side*.516,.071,.015);
  }

  // Four fixed draws regardless of the number of fittings.
  function batch(parts,material,name,role="",seed=0) {
    const mesh = new T.Mesh(own(mergeGeometries(parts)),own(material));
    mesh.name = name;
    if (role) finish(mesh,role,seed);
    root.add(mesh);
    for (const part of parts) part.dispose();
  }
  const coat = own(powderCoat());
  batch(enamel,new T.MeshPhysicalMaterial({map:paint,vertexColors:true,metalness:.26,roughness:.44,
    clearcoat:.52,clearcoatRoughness:.23,roughnessMap:coat,bumpMap:coat,bumpScale:.001}),"Enamel","body",4);
  batch(metal,new T.MeshPhysicalMaterial({vertexColors:true,metalness:.7,roughness:.36,
    roughnessMap:coat,clearcoat:.19,clearcoatRoughness:.31}),"Hardware","fork",8);
  batch(trim,new T.MeshPhysicalMaterial({vertexColors:true,roughness:.82,roughnessMap:coat,bumpMap:coat,
    bumpScale:.0015}),"Bumpers","wheel",12);
  batch(lamps,new T.MeshBasicMaterial({vertexColors:true}),"Running lights");
  const map = fleetPlate();
  if (map) {
    const faces = [];
    function label(w,h,u,v,width,height) {
      const face = new T.PlaneGeometry(w,h);
      const uv = face.attributes.uv;
      for(let i=0;i<uv.count;i++) uv.setXY(i,(u+uv.getX(i)*width)/512,1-(v+(1-uv.getY(i))*height)/256);
      return face;
    }
    for (const side of [-1,1]) {
      const plane = label(.734,.229,1,1,510,158);
      if (side<0) plane.rotateY(Math.PI);
      faces.push(plane.translate(.204,.733,side*.479));
    }
    faces.push(label(.336,.12,2,162,249,92).rotateY(Math.PI/2).translate(-.22,1.419,0));
    faces.push(label(.213,.081,259,163,250,90).rotateZ(-.083).rotateX(-Math.PI/2).translate(.271,.988,.355));
    const panel = new T.Mesh(own(mergeGeometries(faces)),own(new T.MeshStandardMaterial({map:own(map),roughness:.53})));
    panel.name = "Fleet plates";
    root.add(panel);
    for(const face of faces) face.dispose();
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 160;
    const c = canvas.getContext("2d");
    const contact = (x,y,w,h,opacity)=>{
      c.save();
      c.translate(x,y);
      c.scale(w,h);
      const fade = c.createRadialGradient(0,0,0,0,0,1);
      fade.addColorStop(0,"rgba(8,6,22,"+opacity+")");
      fade.addColorStop(1,"rgba(8,6,22,0)");
      c.fillStyle = fade;
      c.fillRect(-1,-1,2,2);
      c.restore();
    };
    contact(128,80,125,78,.65);
    for(const x of [73,183]) for(const y of [39,121]) contact(x,y,28,20,.91);
    const shadow = new T.Mesh(own(new T.PlaneGeometry(2.56,1.6)),own(new T.MeshBasicMaterial({
      map:own(new T.CanvasTexture(canvas)),transparent:true,depthWrite:false,
    })));
    shadow.name = "Wheel contact";
    shadow.rotation.x = -Math.PI/2;
    shadow.position.y = .006;
    root.add(shadow);
  }
}

export function createRedPusher(parent, own, signal, loadTires=true) {
  const p = new T.Group();
  p.name = "Red cart pusher";
  parent.add(p);
  const wheels = [];
  function build(model) {
    if (signal.aborted) return;
    // The C01's cab and mast stay off the pedestrian unit. Recover the
    // original tire proportions after the stock loader's unit-box fit.
    const tires = [1,2,3,4].map(n=>model?.getObjectByName("Axle"+n));
    const complete = tires.every(part=>part?.isMesh);
    chassis(p,own,!complete);
    if (!complete) return;
    for (const tire of tires) {
      const g = tire.geometry;
      g.scale(1.9,1.96,1);
      g.computeBoundingBox();
      const center = g.boundingBox.getCenter(new T.Vector3());
      g.translate(-center.x,-center.y,-center.z);
      tire.scale.set(.24/g.boundingBox.max.x,.24/g.boundingBox.max.y,.089/g.boundingBox.max.z);
      tire.position.set(Math.sign(center.x)*.55,.24,Math.sign(center.z)*.411);
      p.add(tire);
      wheels.push(tire);
    }
  }
  const ready = loadTires ? loadStockProp("tug",own,signal).then(build) : Promise.resolve(build(null));
  return {p,ready,roll(distance) {
    for (const wheel of wheels) wheel.rotation.z = -distance/.24;
  }};
}
