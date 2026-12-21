import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The top edge rolls away and the bottom corner folds toward the camera.
// Duplicate the paper back with reversed UVs so the stamp never reads backwards.
function curledSheet() {
  const front = new T.PlaneGeometry(.71,.94,12,16);
  const p = front.attributes.position;
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i);
    const fold=Math.max(0,x-y-.61);
    p.setXYZ(i,x-fold*.75,y+fold*.75,.067*Math.sin(y*7+x*2)+.25*x*x+fold*.94);
  }
  front.computeVertexNormals();
  const back = front.clone();
  const uv = back.attributes.uv;
  for (let i=0;i<uv.count;i++) uv.setX(i,1-uv.getX(i));
  const index = back.index.array;
  for (let i=0;i<index.length;i+=3) [index[i],index[i+1]]=[index[i+1],index[i]];
  back.computeVertexNormals();
  const sheet = mergeGeometries([front,back]);
  front.dispose();
  back.dispose();
  return sheet;
}

function complaintPrint() {
  if (typeof document === "undefined") return null;
  const canvas=document.createElement("canvas");
  canvas.width=384;
  canvas.height=512;
  const c=canvas.getContext("2d");
  if (!c) return null;
  const ink="#241d39", red="#d61642";
  c.fillStyle="#fff3cd";
  c.fillRect(0,0,384,512);
  c.fillStyle="#821438";
  c.fillRect(0,24,384,85);
  c.textAlign="center";
  c.font="900 50px Arial";
  c.fillStyle="#fff8de";
  c.fillText("COMPLAINT",192,85,338);
  c.fillStyle=ink;
  c.font="bold 19px monospace";
  c.fillText("STAFF COPY     /     001",192,141);
  c.strokeStyle=ink;
  c.lineWidth=4;
  for(let i=0;i<4;i++){
    const y=172+i*49;
    c.strokeRect(38,y,25,25);
    c.fillRect(81,y+2,255-i%2*64,7);
    c.fillRect(81,y+16,153+i%2*52,5);
  }
  c.strokeStyle=red;
  c.lineWidth=8;
  c.beginPath();
  c.moveTo(38,178); c.lineTo(51,191); c.lineTo(74,161);
  c.stroke();
  c.fillStyle=ink;
  for(let i=0;i<48;i++) c.fillRect(37+i*5,457,i%3===0?4:2,29);
  c.save();
  c.translate(212,361);
  c.rotate(-.245);
  c.fillStyle="#fff4d9";
  c.fillRect(-147,-58,294,116);
  c.strokeRect(-143,-54,286,108);
  c.fillStyle=red;
  c.font="1000 87px Arial";
  c.fillText("FILED",0,30,259);
  c.restore();
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

export function complaintForm(){
  return new T.Mesh(curledSheet(),new T.MeshStandardMaterial({
    map:complaintPrint(),roughness:.87,emissive:0x19121a,
  }));
}
