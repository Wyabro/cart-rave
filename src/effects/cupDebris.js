import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// One vertex-colored mesh per prop. These use the existing shatter integrator
// and disposal path, without creating pickup bodies or consuming AI draws.
function souvenir(name) {
  const pieces = [];
  function add(g, hex, x=0, y=0, z=0) {
    g.translate(x,y,z);
    const color = new T.Color(hex);
    const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for (let i=0; i<colors.count; i++) colors.setXYZ(i,color.r,color.g,color.b);
    g.setAttribute("color",colors);
    pieces.push(g);
  }
  const box = (x,y,z) => new T.BoxGeometry(x,y,z);
  if (name === "Karen") {
    add(box(.55,.72,.014),0xfff2d5);
    add(box(.43,.087,.019),0x972044,0,.24);
    for (let i=0;i<4;i++) add(box(.4,.025,.02),0x364269,0,.11-i*.09);
    add(box(.3,.065,.024).rotateZ(.8),0xf72b42,.11,-.125);
    add(box(.15,.065,.024).rotateZ(-.8),0xf72b42,-.035,-.18);
  } else if (name === "Kevin") {
    add(new T.CylinderGeometry(.14,.14,.48,12),0x7024b6);
    for (const y of [-.24,.24]) add(new T.CylinderGeometry(.145,.145,.045,12),0xdbf6ff,0,y);
    add(new T.CylinderGeometry(.146,.146,.115,12),0x36ffcb);
  } else if (name === "Wayne") {
    add(box(.55,.39,.44),0xc58147);
    add(box(.13,.4,.45),0xffd988);
    add(box(.18,.13,.452),0xfff5df,.14,.03);
  } else {
    const bend = new T.CatmullRomCurve3([new T.Vector3(-.36,.1,0),new T.Vector3(0,-.1,0),new T.Vector3(.35,.19,0)]);
    add(new T.TubeGeometry(bend,10,.098,6),0xffd023);
    for (const end of [0,1]) {
      const tip = bend.getPoint(end);
      add(new T.SphereGeometry(.1,8,5),0xc68116,tip.x,tip.y);
    }
  }
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

export function scatterCupProps(scene, parts, name, point, gentle) {
  if (!["Karen","Kevin","Wayne","Gary"].includes(name)) return;
  const geometry = souvenir(name);
  const material = new T.MeshBasicMaterial({vertexColors:true});
  const count = gentle ? 2 : name === "Karen" ? 8 : 5;
  for (let i=0;i<count;i++) {
    const mesh = new T.Mesh(geometry,material);
    mesh.name = name+"Debris";
    mesh.position.set(point.x,.65,point.z);
    const angle = i*2.4;
    mesh.rotation.y = angle;
    if (name === "Karen" && i === 0) {
      mesh.name = "ComplaintFiled";
      mesh.scale.setScalar(1.65);
    }
    scene.add(mesh);
    const speed = gentle ? 1.4 : 3+i%3;
    parts.push({mesh, sharedGeometry:i!==0,
      vel:new T.Vector3(Math.cos(angle)*speed,gentle?2:5+i%3,Math.sin(angle)*speed),
      angVel:new T.Vector3(2+i%3,3,4-i%4).multiplyScalar(gentle ? .15 : 1)});
  }
}
