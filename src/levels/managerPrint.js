import * as T from "three";
import {lettering} from "./produceProps.js";

export function managerPrint({own,box},{receipt,badge,file,clock,sleeve}){
  const dark="#122739",cream="#fff4ce",red="#a7212a",green="#135442";
  function decal(parent,x,y,z,w,h,color,paint){
    const canvas=document.createElement("canvas");
    canvas.width=1440;canvas.height=Math.round(1440*h/w);
    const g=canvas.getContext("2d"),H=canvas.height;
    g.fillStyle=color;g.fillRect(0,0,1440,H);
    g.textAlign="center";g.textBaseline="middle";
    function line(text,y,size,ink=dark){
      g.fillStyle=ink;g.font="900 "+size+"px Arial, sans-serif";
      g.fillText(text,720,y*H,1310);
    }
    paint(g,line,H);
    const mesh=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    mesh.material.map=lettering(canvas,own);
    return mesh;
  }
  const slip=decal(receipt,0,.296,.005,.782,.589,cream,(g,line,H)=>{
    g.fillStyle=red;g.fillRect(49,52,1342,206);
    line("REASSIGNMENT",.149,147,cream);
    line("GARY",.316,99,green);
    g.setLineDash([26,16]);g.lineWidth=7;g.strokeStyle=dark;
    g.beginPath();g.moveTo(64,416);g.lineTo(1376,416);g.stroke();
    line("ASSISTANT TO THE",.513,135);
    line("PRODUCE",.666,178);
    line("ASSISTANT",.817,170);
    g.fillStyle=red;g.fillRect(49,H-71,1342,13);
  });
  decal(badge,0,0,.016,.278,.112,cream,(_,line)=>{
    line("GARY",.32,252,red);line("ASSISTANT",.73,204);
  });
  const label=decal(file,0,.091,.003,.835,.535,"#ffcf83",(g,line,H)=>{
    g.strokeStyle=red;g.lineWidth=16;g.strokeRect(10,10,1420,H-20);
    g.fillStyle=red;g.fillRect(43,44,1354,196);
    line("OPERATION",.163,167,cream);
    line("CART",.446,309);
    line("RECOVERY",.79,251);
  });
  label.rotation.x=-Math.PI/2;
  decal(clock,0,-.624,.05,1.07,.246,dark,(_,line)=>line("CLOSE  10 PM",.52,195,cream));
  const face=decal(clock,0,0,.099,.939,.939,"#fff7df",(g,line)=>{
    g.translate(720,720);
    for(let i=0;i<60;i++){
      g.fillStyle=dark;g.fillRect(i%5?-5:-12,-697,i%5?10:24,i%5?38:72);
      if(i%5===0){
        g.save();g.translate(0,-531);g.rotate(-i*Math.PI/30);
        g.font="900 154px Arial";g.fillText(String(i/5||12),0,0);g.restore();
      }
      g.rotate(Math.PI/30);
    }
  });
  face.geometry=own(new T.CircleGeometry(.469,80));
  face.scale.setScalar(1);
  face.material.emissive.setHex(0x191007);
  const glass=decal(sleeve,0,0,.027,.419,.313,"#c4efff",(g,line,H)=>{
    g.fillStyle="#ffffff";
    g.beginPath();g.moveTo(0,H);g.lineTo(425,0);g.lineTo(568,0);g.lineTo(145,H);g.fill();
  });
  glass.material.transparent=true;glass.material.opacity=.12;glass.material.depthWrite=false;
  return feed=>{
    slip.visible=feed>.001;
    slip.material.map.repeat.y=feed;
    slip.material.map.offset.y=1-feed;
  };
}
