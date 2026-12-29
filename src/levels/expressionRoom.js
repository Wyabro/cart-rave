import * as T from "three";
import {cupPlayerName} from "../progression/cupPlayerName.js";
import {produceHardware} from "./dennisProps.js";
import {employeeForm,placard} from "./breakRoomPrint.js";

export function furnish({own,box,group,world,wall,board,form,door,cast}){
  const cream=0xf8e5bf,ink=0x302542,red=0xc13445,steel=0x597a89;
  const {pad,pin,screw,steel:chrome}=produceHardware({own,box});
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
    const map=own(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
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
      pad(lockers,x,2.87,.387,.58,.27,.034,.014,chrome);
      print(lockers,x,2.87,.405,.51,.19,["0"+(4+i)]);
      for(const y of [.37,3.33])for(let j=0;j<4;j++)box(lockers,x,y+j*.083,.39,.68,.04,.04,ink);
      pad(lockers,x-.36,1.82,.391,.2,.48,.041,.016,ink);
      pad(lockers,x-.36,1.84,.44,.144,.37,.095,.04,chrome);
      pin(lockers,x-.36,1.72,.489,.037,.009,ink);
    }
    const schedule=group(row,-3.94,2.54,.22);
    pad(schedule,0,0,0,2.8,2,.13,.05,0x774937);
    box(schedule,0,0,.062,2.67,1.87,.021,0xb58058);
    print(schedule,0,.73,.078,2.56,.36,["SHIFT SCHEDULE"],red,cream);
    for(let i=-2;i<=2;i++){
      const sheet=print(schedule,i*.49,-.16,.08,.45,1.17,[["M","T","W","T","F"][i+2],"08:00","12:00","16:00","20:00"],i===1?0xffca5d:cream);
      sheet.rotation.z=.032*i;
      pin(schedule,i*.49,.381,.096,.036,.032,i===1?red:ink);
    }
    const clock=group(row,-1.96,1.83,.23);
    pad(clock,0,0,-.072,.858,1.255,.27,.067,ink);
    pad(clock,0,0,.077,.816,1.215,.295,.055,red);
    pad(clock,0,.32,.219,.723,.317,.039,.018,ink);
    print(clock,0,.32,.241,.66,.256,["PUNCH IN"],0xffcc53);
    pad(clock,0,-.025,.245,.663,.166,.127,.036,chrome);
    pad(clock,0,-.049,.306,.582,.079,.018,.009,ink);
    const card=group(clock,0,-.05,.313);card.rotation.x=-.115;
    placard(own,card,0,-.16,0,.424,.322,(_c,rect,line,h)=>{
      rect(0,0,1024,h,"#fff5d7");line("08:00",203,236,"#182f42");
      for(let y=370;y<730;y+=114)rect(54,y,916,12,"#779693");
      for(const x of [223,513,803])rect(x,370,10,350,"#779693");
    });
    for(const side of [-1,1])screw(clock,side*.327,-.5,.227,.024);
    const led=pin(clock,.278,-.235,.228,.032,.018,0x17edc0);
    led.material.emissive.setHex(0x0fc997);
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
  pad(wall,0,3.855,-4.57,2.98,.465,.123,.052,ink);
  placard(own,wall,0,3.855,-4.506,2.79,.37,(_c,rect,line,h)=>{
    rect(0,0,1024,h,"#163448");
    for(const x of [16,806])for(const y of [48,81])rect(x,y,202,9,"#ffc253");
    line("STAFF ONLY",h*.55,96,"#fff4d2",536);
  });
  box(wall,0,4.66,-4.78,3,1.66,.15,steel);
  for(const side of [-1,1])box(wall,side*1.47,1.91,-4.61,.14,3.82,.22,ink);
  const glass=group(wall,0,2.52,-4.805);
  pad(glass,0,0,0,2.04,1.08,.074,.035,ink);
  const pane=pad(glass,0,0,.026,1.922,.962,.04,.019,0x386078);
  pane.material.metalness=.46;pane.material.roughness=.2;
  // All three pieces travel with the window when the staff door slides.
  pad(glass,0,-1.55,.002,2.65,.13,.054,.018,ink);
  pad(glass,0,-1.55,.038,2.61,.071,.034,.014,chrome);
  pad(glass,0,-2.23,.003,2.72,.398,.049,.01,chrome);
  for(const x of [-1.24,1.24])for(const y of [-2.37,-2.09])screw(glass,x,y,.032,.026);
  for(const x of [-.96,.96])for(const y of [-.482,.482])screw(glass,x,y,.041,.022);
  box(wall,0,2.5,-8.2,16,7,.2,0x335d82);
  for(const side of [-1,1]){
    box(world,side*7.9,2.75,0,.2,5.5,19,steel);
    box(world,side*7.77,1.78,0,.09,.17,19,cream);
  }
  const tag=group(cast.player.body,0,.24,.955);
  pad(tag,0,0,.011,1.32,.348,.05,.023,chrome);
  pad(tag,0,0,.04,1.282,.305,.024,.01,ink);
  print(tag,0,0,.055,1.124,.25,[cupPlayerName().toUpperCase()],ink,cream);
  for(const side of [-1,1]){
    pad(tag,side*.54,0,-.112,.083,.226,.208,.015,ink);
    screw(tag,side*.59,0,.054,.025);
  }
  // Phenolic back, rolled edge and a spring jaw over the paper stack.
  pad(board,0,0,0,.72,.94,.074,.033,0x632638);
  pad(board,0,0,-.034,.692,.91,.018,.008,0xba5732);
  for(const side of [-1,1]){
    pad(board,.126*side,.416,-.113,.042,.081,.022,.01,ink);
    pin(board,.126*side,.416,-.128,.012,.013,chrome,"z");
    pad(wall,side*1.47,1.91,-4.487,.078,3.78,.034,.014,chrome);
    for(const y of [.36,.58,.8])pad(wall,side*1.47,y,-4.462,.115,.094,.024,.01,0xffae36);
  }
  pad(wall,0,.012,-4.47,2.84,.026,.36,.01,chrome);
  for(const z of [-4.59,-4.48,-4.37])box(wall,0,.028,z,2.78,.008,.024,ink);
  box(board,0,-.55,.02,.09,.46,.08,steel);
  pad(board,0,.421,-.088,.34,.116,.046,.02,chrome);
  pin(board,0,.467,-.096,.033,.284,ink,"x");
  const sheets=[];
  for(let i=0;i<3;i++){
    const sheet=i===0?form:group(board,.011*i,.4,0);
    if(i)box(sheet,0,-.39,0,.62,.78,.014,cream);
    const color=["#dd2b57","#0b92c1","#ffaa19"][i];
    placard(own,sheet,0,-.39,-.008,.61,.77,employeeForm(color)).rotation.y=Math.PI;
    sheets.push(sheet);
  }
  return page=>{
    glass.position.x=door.position.x;
    // Each used sheet rolls over the clip and ends behind the board.
    sheets.forEach((sheet,i)=>{
      const u=Math.max(0,Math.min(1,page-i));
      sheet.rotation.x=2*Math.PI*u;
      sheet.position.z=-.088+.017*i+.14*(1-Math.cos(Math.PI*u))*.5;
    });
  };
}
