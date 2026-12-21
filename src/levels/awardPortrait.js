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
  g.fillStyle="#123754";g.fillRect(0,0,1800,1200);
  for(let i=0;i<32;i++){
    g.save();g.translate(950,675);g.rotate(i*Math.PI/16);
    g.beginPath();g.moveTo(0,0);g.lineTo(1700,-90);g.lineTo(1700,90);
    g.fillStyle="#1e5170";g.fill();g.restore();
  }
  g.fillStyle="#09243b";g.fillRect(0,0,1800,213);
  g.fillStyle="#ffca61";g.fillRect(0,206,1800,9);
  g.textAlign="center";g.font="900 124px Arial";
  g.fillText("EMPLOYEE OF THE MONTH",900,157,1660);
  for(const x of [210,1470]){
    g.font="bold 116px Arial";g.fillText("★",x,500);
    g.font="bold 56px Arial";g.fillText("★",x-117,402);g.fillText("★",x+117,402);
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
