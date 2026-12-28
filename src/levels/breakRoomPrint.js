import * as T from "three";
import {lettering} from "./produceProps.js";

// Ink and enamel shared by the two visits to the break room.
const navy="#112d43",red="#b62d3d",paper="#fff3d3",teal="#146270";

export function placard(own,parent,x,y,z,w,h,paint){
  const sheet=document.createElement("canvas");
  sheet.width=1024;sheet.height=Math.round(1024*h/w);
  const c=sheet.getContext("2d");
  c.textAlign="center";c.textBaseline="middle";
  function rect(x,y,width,height,color){
    c.fillStyle=color;c.fillRect(x,y,width,height);
  }
  function line(text,y,size,color,width=930){
    c.font="900 "+size+"px Arial, sans-serif";c.fillStyle=color;
    c.fillText(text,512,y,width);
  }
  paint(c,rect,line,sheet.height);
  const map=lettering(sheet,own);
  const mesh=new T.Mesh(own(new T.PlaneGeometry(w,h)),own(new T.MeshBasicMaterial({map})));
  mesh.position.set(x,y,z);parent.add(mesh);
  return mesh;
}

export function employeeForm(color){
  return (c,rect,line,h)=>{
    rect(0,0,1024,h,paper);
    rect(36,112,952,192,navy);line("APPEARANCE",219,169,paper,891);
    // Kevin's three photos have matching headsets and different paint.
    rect(111,351,802,593,"#b5d9da");
    for(const x of [260,653])rect(x,813,110,85,navy);
    rect(233,445,558,401,color);
    rect(243,445,539,38,navy);
    c.lineWidth=37;c.strokeStyle=navy;
    c.beginPath();c.arc(512,587,271,Math.PI,Math.PI*2);c.stroke();
    rect(174,517,99,201,navy);rect(751,517,99,201,navy);
    rect(229,541,565,99,navy);rect(477,602,70,38,color);
    rect(292,558,66,21,paper);rect(569,558,66,21,paper);
    c.beginPath();c.arc(512,681,104,.11*Math.PI,.89*Math.PI);c.stroke();
    line("ID 0004",1062,164,navy);
    // File the three paint samples together under the employee number.
    [teal,red,color].forEach((paint,i)=>{
      rect(115+i*270,1166,248,57,navy);
      rect(122+i*270,1173,234,43,paint);
    });
  };
}

export function assignment(c,rect,line,h){
  rect(0,0,1024,h,paper);
  for(const x of [26,998]){
    for(let i=0;i<12;i++){
      c.beginPath();c.arc(x,36+i*63,11,0,Math.PI*2);
      c.fillStyle="#9b825d";c.fill();
    }
    c.setLineDash([9,8]);c.strokeStyle="#ac9871";c.lineWidth=2;
    const edge=x===26?57:967;
    c.beginPath();c.moveTo(edge,0);c.lineTo(edge,h);c.stroke();
  }
  rect(81,27,862,7,red);rect(81,47,862,3,red);
  rect(90,108,116,7,red);rect(818,108,116,7,red);
  line("REPORT TO",117,87,red,556);
  rect(80,182,864,160,navy);line("NIGHT SHIFT",270,119,paper,812);
  line("AUTHORIZED BREAK",413,72,navy,817);
  rect(85,471,854,4,teal);
  c.save();c.translate(512,568);c.rotate(-.027);c.translate(-512,-568);
  c.setLineDash([]);c.lineWidth=8;c.strokeStyle=red;c.strokeRect(122,503,780,132);
  line("15 MINUTES",577,109,red,743);c.restore();
  for(let x=232;x<790;x+=13)rect(x,676,3+(x%9),42,navy);
}

export function timeDisplay(late){
  return (c,rect,line,h)=>{
    rect(0,0,1024,h,"#091b2c");
    rect(14,14,996,139,"#ffc253");line("BREAK START  8:00",92,104,navy,944);
    const digits=late?"816":"815",on=late?"#ff774d":"#76ffeb";
    const lit={1:"bc",5:"acdfg",6:"acdefg",8:"abcdefg"};
    function bar(x,y,length,vertical,active){
      c.save();c.translate(x,y);if(vertical)c.rotate(Math.PI/2);
      c.beginPath();c.moveTo(0,0);c.lineTo(23,-23);c.lineTo(length-23,-23);
      c.lineTo(length,0);c.lineTo(length-23,23);c.lineTo(23,23);c.closePath();
      c.fillStyle=active?on:"#163344";c.fill();c.restore();
    }
    for(const [i,x] of [84,458,737].entries()){
      const segments=lit[digits[i]];
      for(const [j,id] of [..."agd"].entries())bar(x,222+j*167,197,false,segments.includes(id));
      for(const [j,id] of [..."febc"].entries())bar(x+(j>=2?197:0),222+j%2*167,167,true,segments.includes(id));
    }
    for(const y of [314,469])rect(350,y-21,42,42,on);
    rect(0,0,1024,4,"#739599");rect(0,h-4,1024,4,"#38556a");
  };
}
