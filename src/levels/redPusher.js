import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadStockProp } from "./stockProps.js";

const rubber = 0x171b27, graphite = 0x343c49, steel = 0xa5b1b9, red = 0xc72024;
const amber = 0xffa21b, ivory = 0xfff2cb;

// Printed fleet number, reflective slashes and service sticker. No attendant name.
function fleetPlate() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#212736";
  c.fillRect(0,0,512,160);
  c.fillStyle = "#ffcc55";
  for (let i = 0; i < 3; i++) {
    const x = 26 + i*58;
    c.beginPath();
    c.moveTo(x,25); c.lineTo(x+34,25); c.lineTo(x+68,80);
    c.lineTo(x+34,135); c.lineTo(x,135); c.lineTo(x+34,80);
    c.fill();
  }
  c.fillStyle = "#fff6dd";
  c.font = "italic 1000 142px Arial";
  c.textBaseline = "middle";
  c.fillText("01",227,90);
  c.fillStyle = "#8895a5";
  c.fillRect(399,22,3,116);
  c.fillStyle = "#a2ffce";
  for (let i = 0; i < 4; i++) c.fillRect(424,33+25*i,59,16);
  // Chips along the edges of the vinyl.
  for (let i = 0; i < 220; i++) {
    c.fillStyle = i%2 ? "#a9bac138" : "#291e2736";
    c.fillRect((i*79)%512,(i*i*13)%161,1+(i%9),1+(i%3));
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
  function piece(bucket, shape, color, x,y,z, rz=0, ry=0) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    if (geo !== shape) shape.dispose();
    geo.rotateZ(rz).rotateY(ry).translate(x,y,z);
    const tint = new T.Color(color);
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

  // Recessed belly, split steel wheel guards and a raised battery lid.
  block(trim,rubber,0,.335,0,1.72,.32,.656,.052);
  block(metal,graphite,0,.53,0,1.84,.123,.92,.041);
  block(enamel,red,-.024,.724,0,1.74,.358,.904,.082);
  block(trim,rubber,-.035,.895,0,1.55,.033,.803,.013);
  block(enamel,0xe32b28,-.035,.943,0,1.57,.088,.825,.039);
  block(trim,graphite,-.218,.99,0,.17,.023,.61,.011);
  block(trim,rubber,-.854,.55,0,.125,.29,.84,.044);
  for (const side of [-1,1]) {
    const z = side*.457;
    block(enamel,0xad141a,0,.413,z,.523,.295,.083,.035);
    block(trim,rubber,0,.291,z,.59,.064,.11,.022);
    for (const x of [-.55,.55]) {
      block(enamel,red,x,.549,z,.578,.087,.108,.036);
      block(trim,rubber,x,.501,z,.544,.041,.102,.016);
      for (const dx of [-.218,.218]) drum(metal,steel,x+dx,.55,side*.514,.016,.012,"z",6);
    }
    for (let i=0; i<5; i++) {
      const x = -.699 + i*.061;
      block(trim,rubber,x,.736,z,.035,.168,.015,.006,-.21);
      block(metal,graphite,x+.012,.742,z+side*.01,.012,.147,.013,.004,-.21);
    }
    block(metal,steel,.204,.733,z,.87,.283,.022,.011);
    block(trim,0x202837,.204,.733,side*.469,.853,.263,.017,.008);
    for (const x of [-.195,.602]) drum(metal,steel,x,.733,side*.482,.009,.01,"z",6);
    block(trim,rubber,.004,.424,side*.501,.349,.166,.023,.01);
    for (let i=0; i<4; i++) block(metal,graphite,0,.374+i*.032,side*.516,.299,.014,.015,.005);
    block(lamps,amber,.749,.699,z,.088,.054,.016,.008);
    block(lamps,0xff3b1a,-.868,.703,side*.323,.073,.116,.123,.018);
    // Hinged front arms carry the twin rubber cart stops.
    block(metal,steel,.854,.322,side*.263,.322,.09,.078,.014,.42);
    block(trim,rubber,.824,.731,side*.254,.1,.176,.269,.035);
    block(lamps,ivory,.879,.742,side*.254,.024,.098,.202,.01);
    for (let i=-1; i<=1; i++) block(metal,graphite,.895,.742,side*.254+i*.045,.012,.098,.006);
    drum(metal,steel,1.014,.423,side*.336,.045,.312,"y");
    drum(trim,rubber,1.014,.423,side*.336,.088,.243,"y");
    drum(enamel,amber,1.014,.423,side*.336,.09,.071,"y");
    // Guard rails and insulated grips behind the control box.
    block(metal,graphite,-.693,1.191,side*.304,.063,.569,.061,.019,.32);
    drum(metal,steel,-.774,1.429,side*.304,.034,.186,"x");
    block(trim,rubber,-.591,1.005,side*.29,.153,.057,.121,.022);
    for (const x of [-.627,.48]) block(metal,steel,x,.904,side*.408,.104,.061,.033,.008);
  }
  block(metal,graphite,.966,.402,0,.103,.159,.748,.028);
  block(enamel,amber,1.022,.414,0,.031,.132,.521,.01);
  for (let i=-2; i<=2; i++) piece(trim,new T.BoxGeometry(.009,.142,.053).rotateX(.46),rubber,1.04,.414,i*.096);
  block(trim,rubber,.857,.72,0,.032,.169,.188,.013);
  for (const y of [.67,.72,.77]) block(metal,steel,.874,y,0,.011,.014,.148);
  // Tall orange power head, reflective waist, emergency stop and amber lens.
  block(metal,graphite,-.459,1.179,0,.185,.442,.45,.038);
  block(enamel,0xf66615,-.449,1.329,0,.421,.409,.647,.064);
  block(trim,ivory,-.449,1.306,0,.427,.065,.655,.022);
  block(trim,rubber,-.449,1.531,0,.372,.055,.607,.025);
  drum(metal,graphite,-.448,1.587,0,.108,.064,"y");
  drum(lamps,0xff9d17,-.448,1.667,0,.088,.111,"y");
  drum(lamps,0xffdf77,-.448,1.666,0,.089,.021,"y");
  drum(trim,graphite,-.448,1.729,0,.086,.023,"y");
  drum(trim,rubber,-.866,1.429,0,.047,.732);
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
  function batch(parts,material,name) {
    const mesh = new T.Mesh(own(mergeGeometries(parts)),own(material));
    mesh.name = name;
    root.add(mesh);
    for (const part of parts) part.dispose();
  }
  const coat = own(powderCoat());
  batch(enamel,new T.MeshStandardMaterial({vertexColors:true,metalness:.24,roughness:.49,
    roughnessMap:coat,bumpMap:coat,bumpScale:.002}),"Enamel");
  batch(metal,new T.MeshStandardMaterial({vertexColors:true,metalness:.58,roughness:.38}),"Hardware");
  batch(trim,new T.MeshStandardMaterial({vertexColors:true,roughness:.8}),"Bumpers");
  batch(lamps,new T.MeshBasicMaterial({vertexColors:true}),"Running lights");
  const map = fleetPlate();
  if (map) {
    const faces = [];
    for (const side of [-1,1]) {
      const plane = new T.PlaneGeometry(.734,.229);
      if (side<0) plane.rotateY(Math.PI);
      faces.push(plane.translate(.204,.733,side*.479));
    }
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
