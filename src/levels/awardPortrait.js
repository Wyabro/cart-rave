import * as T from "three";
import {lettering} from "./produceProps.js";

// Photograph the dressed actors once, before the first timeline sample.
export function awardPortrait({frame,cast,rig,mount,own,renderer}){
  const photo=new T.Scene();
  const lens=new T.OrthographicCamera(-1.63,1.63,2.73,.28,.05,12);
  lens.position.set(0,0,5);
  const key=new T.DirectionalLight(0xfff2cb,2.25);
  key.position.set(-2,4,4);
  photo.add(key,new T.HemisphereLight(0xe4fbff,0xffbc79,1.93));
  const canvas=document.createElement("canvas");
  canvas.width=1800;canvas.height=1200;
  const g=canvas.getContext("2d");
  const halo=g.createRadialGradient(1130,770,60,1130,770,1140);
  halo.addColorStop(0,"#17818e");halo.addColorStop(.58,"#14456d");halo.addColorStop(1,"#101f45");
  g.fillStyle=halo;g.fillRect(0,0,1800,1200);
  for(let i=0;i<28;i++){
    g.save();g.translate(1130,770);g.rotate(i*Math.PI/14);
    g.beginPath();g.moveTo(0,0);g.lineTo(1700,-94);g.lineTo(1700,94);
    g.fillStyle="#60ede31f";g.fill();g.restore();
  }
  const foil=g.createLinearGradient(0,0,0,197);
  foil.addColorStop(0,"#d79439");foil.addColorStop(.27,"#fff4be");
  foil.addColorStop(.55,"#ffdb72");foil.addColorStop(.76,"#f6ac37");foil.addColorStop(1,"#ffe48a");
  g.fillStyle="#0d2343";g.fillRect(0,0,1800,198);
  g.fillStyle=foil;
  for(const y of [10,181])g.fillRect(0,y,1800,7);
  g.textAlign="center";g.font="900 130px Arial Black, Arial";
  g.save();g.transform(1,0,-.095,1,11,0);
  g.fillStyle="#692b28";g.fillText("EMPLOYEE OF THE MONTH",904,154,1510);
  g.fillStyle=foil;g.fillText("EMPLOYEE OF THE MONTH",900,146,1510);g.restore();
  for(const [x,y,r] of [[68,97,48],[1732,97,48],[195,339,26],[1195,355,43],
    [1285,290,19],[1711,609,32],[1658,684,14],[1138,943,22]]){
    g.fillStyle=foil;
    g.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,k=i%2?r*.28:r;
      g.lineTo(x+k*Math.cos(a),y+k*Math.sin(a));
    }
    g.closePath();g.fill();
  }
  const backdrop=own(new T.CanvasTexture(canvas));
  backdrop.colorSpace=T.SRGBColorSpace;
  photo.background=backdrop;
  const gary=cast.gary.base,parent=gary.parent,stand=mount.parent,bay=stand.parent;
  const home=stand.position.clone();
  const target=own(new T.WebGLRenderTarget(1536,1024,{samples:4}));
  const old=renderer.getRenderTarget();
  try{
    rig.visible=false;
    photo.add(gary,stand);
    gary.position.set(-.47,0,0);gary.rotation.y=Math.PI+.13;
    mount.scale.setScalar(1.48);stand.position.set(.94,.68,1.15);
    mount.rotation.z=.08;
    renderer.setRenderTarget(target);
    renderer.render(photo,lens);
  }finally{
    renderer.setRenderTarget(old);
    parent.add(gary);bay.add(stand);stand.position.copy(home);rig.visible=true;
    gary.position.setScalar(0);gary.rotation.y=0;
    mount.position.setScalar(0);mount.scale.setScalar(1);mount.rotation.z=0;
  }
  const print=new T.Mesh(own(new T.PlaneGeometry(1.236,.824)),own(new T.MeshBasicMaterial({map:target.texture})));
  print.rotation.y=Math.PI;print.position.z=-.06;frame.add(print);
}

// A soft reflection sweeps across the glazing without covering the title.
export function awardGlass(frame,own){
  const c=document.createElement("canvas");c.width=1024;c.height=512;
  const g=c.getContext("2d"),band=g.createLinearGradient(0,0,1024,320);
  band.addColorStop(0,"#77ccff00");band.addColorStop(.42,"#77ccff00");
  band.addColorStop(.48,"#62d8ff65");band.addColorStop(.5,"#e8fbff95");
  band.addColorStop(.52,"#8bdcff31");band.addColorStop(.64,"#77ccff00");
  g.fillStyle=band;g.fillRect(0,0,1024,512);
  const map=lettering(c,own);
  const glass=new T.Mesh(own(new T.PlaneGeometry(1.25,.834)),own(new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  })));
  glass.position.z=-.063;glass.rotation.y=Math.PI;frame.add(glass);
  return map;
}
