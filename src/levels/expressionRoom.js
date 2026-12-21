import * as T from "three";
import {cupPlayerName} from "../progression/cupPlayerName.js";

export function furnish({own,box,group,world,wall,board,form,mug,door,cast}){
  const cream=0xf8e5bf,ink=0x302542,red=0xc13445,steel=0x597a89;
  function print(parent,x,y,z,w,h,words,bg=cream,fg=ink,angle=0){
    const canvas=document.createElement("canvas");
    canvas.width=512;canvas.height=Math.round(512*h/w);
    const g=canvas.getContext("2d");
    const css=n=>"#"+n.toString(16).padStart(6,"0");
    g.fillStyle=css(bg);g.fillRect(0,0,512,canvas.height);
    g.fillStyle=css(fg);g.textAlign="center";g.textBaseline="middle";
    const step=canvas.height/words.length;
    g.font="900 "+Math.min(104,step*.72)+"px Arial";
    words.forEach((line,i)=>g.fillText(line,256,step*(i+.5),464));
    const map=own(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;
    const label=new T.Mesh(own(new T.PlaneGeometry(w,h)),own(new T.MeshBasicMaterial({map})));
    label.position.set(x,y,z);label.rotation.y=angle;parent.add(label);return label;
  }
  for(const [parent,z,angle] of [[wall,-4.68,0],[world,8.88,Math.PI]]){
    const row=group(parent,0,0,z);row.rotation.y=angle;
    for(const side of [-1,1]){
      for(let i=0;i<7;i++){
        const x=(2+i)*side;
        box(row,x,.86,0,.985,1.72,.06,0x34576a);
        box(row,x,1.73,.04,1,.1,.13,cream);
        box(row,x,.1,.04,1,.18,.13,ink);
      }
    }
    const lockers=group(row,3.7,0,.43);
    for(let i=-1;i<=1;i++){
      const x=i*1.13;
      box(lockers,x,1.91,0,1.12,3.82,.66,ink);
      box(lockers,x,1.91,.34,1.06,3.73,.07,i===0?0x338493:0x417484);
      print(lockers,x,2.87,.38,.52,.21,["0"+(4+i)]);
      for(const y of [.37,3.33])for(let j=0;j<4;j++)box(lockers,x,y+j*.083,.39,.68,.04,.04,ink);
      box(lockers,x-.36,1.82,.42,.08,.4,.12,cream);
    }
    const schedule=group(row,-3.94,2.54,.22);
    box(schedule,0,0,0,2.8,2,.13,0x774937);
    print(schedule,0,.73,.07,2.56,.36,["SHIFT SCHEDULE"],red,cream);
    for(let i=-2;i<=2;i++){
      const sheet=print(schedule,i*.49,-.16,.08,.45,1.17,[["M","T","W","T","F"][i+2],"08:00","12:00","16:00","20:00"],i===1?0xffca5d:cream);
      sheet.rotation.z=.032*i;
    }
    box(row,-1.96,1.83,.23,.81,1.22,.4,red);
    print(row,-1.96,2.16,.44,.66,.23,["PUNCH IN"]);
    box(row,-1.96,1.8,.46,.63,.1,.12,ink);
    box(row,-1.96,1.59,.48,.42,.32,.04,cream);
    if(parent===world){
      box(row,0,1.7,.52,2.14,3.4,1,0xd1dacb);
      box(row,0,2.28,1.03,2.14,.06,.06,ink);
      box(row,.81,1.6,1.1,.1,.82,.12,ink);
      print(row,-.25,1.56,1.026,.79,.87,["LABEL","YOUR","LUNCH"],0xffdc88).rotation.z=.1;
      const arcade=group(row,-6.54,0,1);
      box(arcade,0,1.75,0,1.98,3.5,1.66,0x44335d);
      box(arcade,0,1.56,.87,2.06,.36,.6,0x534376);
      for(let i=-4;i<=4;i++)box(arcade,i*.22,1.82,.86,.18,3.38,.05,0x503c68);
      print(arcade,0,2.65,.91,1.7,.45,["OUT OF ORDER"]);
    }
  }
  print(wall,0,4.05,-4.57,2.95,.5,["STAFF ONLY"],ink,cream);
  box(wall,0,4.66,-4.78,3,1.66,.15,steel);
  for(const side of [-1,1])box(wall,side*1.47,1.91,-4.61,.14,3.82,.22,ink);
  const glass=box(wall,0,2.52,-4.805,1.96,1,.04,ink);
  box(wall,0,2.5,-8.2,16,7,.2,0x335d82);
  for(const side of [-1,1]){
    box(world,side*7.9,2.75,0,.2,5.5,19,steel);
    box(world,side*7.77,1.78,0,.09,.17,19,cream);
  }
  for(let i=-7;i<=7;i++){
    box(world,i,.002,0,.014,.003,18,0x423b53);
    box(world,0,.002,i,16,.003,.014,0x423b53);
  }
  const tag=group(cast.player.body,0,.24,.955);
  print(tag,0,0,.01,1.18,.27,[cupPlayerName().toUpperCase()],ink,cream);
  print(mug,.104,-.02,-.201,.31,.28,["3 DAYS TO","RETIREMENT"],0xffd06b,ink,2.66);
  box(board,0,-.55,.02,.09,.46,.08,steel);
  box(board,0,.42,-.07,.29,.14,.1,steel);
  for(let i=0;i<3;i++){
    const paper=group(i===0?form:board,.025*i,i===0?0:.4,-.014+i*.018);
    print(paper,0,-.39,0,.61,.77,["APPEARANCE","","","ID 0004","________"],cream,ink,Math.PI);
    const color=[red,0x0b92c1,0xffaf19][i];
    box(paper,0,-.3,-.014,.35,.2,.01,color);
    box(paper,0,-.27,-.026,.28,.05,.01,ink);
  }
  return ()=>{glass.position.x=door.position.x;};
}
