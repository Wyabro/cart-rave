import * as T from "three";
import {lettering} from "./produceProps.js";

export function managerPrint({own,box},{receipt,badge,file,clock,sleeve,door}){
  const dark="#122739",cream="#fff4ce",red="#a7212a",green="#135442";
  function decal(parent,x,y,z,w,h,color,paint){
    const canvas=document.createElement("canvas");
    canvas.width=1440;canvas.height=Math.round(1440*h/w);
    const g=canvas.getContext("2d"),H=canvas.height;
    g.fillStyle=color;g.fillRect(0,0,1440,H);
    g.textAlign="center";g.textBaseline="middle";
    function line(text,y,size,ink=dark,width=1310){
      g.fillStyle=ink;g.font="900 "+size+"px Arial, sans-serif";
      g.fillText(text,720,y*H,width);
    }
    paint(g,line,H);
    const mesh=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    mesh.material.map=lettering(canvas,own);
    return mesh;
  }
  function paper(g,h,edge){
    const stock=g.createLinearGradient(0,0,1440,0);
    stock.addColorStop(0,edge);stock.addColorStop(.13,"#fff5d8");
    stock.addColorStop(.8,"#ffefc4");stock.addColorStop(1,edge);
    g.fillStyle=stock;g.fillRect(0,0,1440,h);
    // Fixed fibres in the paper, including while the printer feeds it.
    g.fillStyle="#59331c14";
    for(let i=0;i<2300;i++)g.fillRect((i*853)%1440,(i*307)%h,2+i%11,2);
  }
  const slip=decal(receipt,0,.296,.005,.782,.589,cream,(g,line,H)=>{
    paper(g,H,"#ddc392");
    // Tractor-feed margins and carbon-copy perforations.
    for(const x of [41,1399]){
      for(let y=44;y<H;y+=84){
        g.fillStyle="#fff9e3";g.beginPath();g.arc(x,y+4,15,0,Math.PI*2);g.fill();
        g.fillStyle=dark;g.beginPath();g.arc(x,y,14,0,Math.PI*2);g.fill();
      }
      g.fillStyle="#8e805e";
      for(let y=0;y<H;y+=19)g.fillRect(x<720?78:1358,y,3,11);
    }
    g.fillStyle=red;g.fillRect(109,45,1222,202);
    g.strokeStyle=cream;g.lineWidth=5;g.strokeRect(123,59,1194,174);
    line("REASSIGNMENT",.145,136,cream,1116);
    line("GARY",.307,100,green);
    g.fillStyle=green;
    for(const x of [115,923])g.fillRect(x,318,402,6);
    g.setLineDash([23,13]);g.lineWidth=5;g.strokeStyle=dark;
    g.beginPath();g.moveTo(114,408);g.lineTo(1326,408);g.stroke();
    line("ASSISTANT TO THE",.507,117,dark,1160);
    line("PRODUCE",.663,184);
    line("ASSISTANT",.822,170);
    g.fillStyle=red;g.fillRect(109,H-72,1222,12);g.fillRect(109,H-49,1222,5);
  });
  decal(badge,0,0,.017,.278,.112,cream,(g,line,H)=>{
    // The replacement plate is plain enamel, a step down from the gold one.
    g.fillStyle=red;g.fillRect(0,H*.55,1440,H*.45);
    g.fillStyle="#efab66";g.fillRect(0,H*.55,1440,10);
    line("GARY",.3,277);
    line("ASSISTANT",.797,202,cream);
    g.fillStyle=dark;
    for(const x of [48,1182])g.fillRect(x,151,210,11);
  });
  const label=decal(file,0,.091,.003,.835,.535,cream,(g,line,H)=>{
    paper(g,H,"#e7b96c");
    g.strokeStyle=dark;g.lineWidth=10;g.strokeRect(15,15,1410,H-30);
    g.lineWidth=4;g.strokeRect(31,31,1378,H-62);
    g.fillStyle=dark;
    for(const x of [61,1219])for(let y=125;y<=185;y+=20)g.fillRect(x,y,160,8);
    // A slightly crooked ink stamp above the filing label.
    g.save();g.translate(720,161);g.rotate(-.039);g.translate(-720,-161);
    g.strokeStyle=red;g.lineWidth=12;g.strokeRect(251,73,938,176);
    line("OPERATION",.183,144,red);
    g.fillStyle="#fff0cd88";
    for(let i=0;i<650;i++)g.fillRect(240+(i*281)%955,68+(i*207)%190,4+i%13,3);
    g.restore();
    line("CART",.47,308);
    line("RECOVERY",.776,236);
    g.fillStyle=red;g.fillRect(68,H-92,1304,11);
  });
  label.rotation.x=-Math.PI/2;
  decal(door,0,.405,.109,1.16,.34,red,(g,line,H)=>{
    g.strokeStyle=cream;g.lineWidth=11;g.strokeRect(18,18,1404,H-36);
    line("CLOSED",.541,295,cream);
  });
  const plaque=decal(clock,0,-.624,.05,1.07,.246,dark,(g,line,H)=>{
    g.strokeStyle="#e7bb73";g.lineWidth=10;g.strokeRect(14,14,1412,H-28);
    line("CLOSE  10 PM",.52,186,cream);
  });
  plaque.material.emissiveMap=plaque.material.map;
  plaque.material.emissive.setHex(0x878787);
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
  face.material.emissiveMap=face.material.map;
  face.material.emissive.setHex(0x929292);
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
