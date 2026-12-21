// Offline source for the silent 4:3 inserts. Run from repo root with Chrome
// and FFmpeg. Narration, score and captions follow the game's audio settings.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";

// Draw on a 960 x 720 studio rostrum, then record a second pass through
// a simulated tape head. The five clean stills double as reduced-motion cuts.
function studio() {
  const frame = () => Object.assign(document.createElement("canvas"), {width:960,height:720});
  const master = frame(), tape = frame();
  const c = master.getContext("2d"), v = tape.getContext("2d");
  const ink="#151b46", white="#fff8d8", pink="#ff4488", yellow="#ffcf31", aqua="#43e5d1";
  const ease = (t,a,b) => { const x=Math.min(1,Math.max(0,(t-a)/(b-a))); return x*x*(3-2*x); };
  function gradient(y,h,...colors) {
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((k,i)=>g.addColorStop(i/(colors.length-1),k));
    return g;
  }
  function box(x,y,w,h,k,r=0) {
    c.fillStyle=k; c.beginPath(); c.roundRect(x,y,w,h,r); c.fill();
  }
  function oval(x,y,w,h,k) {
    c.fillStyle=k; c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); c.fill();
  }
  function path(points,k,stroke=0) {
    c.beginPath();
    for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    if(stroke){c.strokeStyle=k;c.lineWidth=stroke;c.stroke();}
    else {c.fillStyle=k;c.fill();}
  }
  function type(s,x,y,size,color,width=900,face="900 italic",font="Arial Black,Arial",outline=0) {
    c.font=face+" "+size+"px "+font;c.textAlign="center";
    if(outline){c.lineWidth=outline;c.strokeStyle=ink;c.strokeText(s,x,y,width);}
    c.fillStyle=color;c.fillText(s,x,y,width);
  }
  function star(x,y,r,points,k,phase=0) {
    const a=[];
    for(let i=0;i<points*2;i++){
      const l=i%2?r*.56:r,theta=phase+i*Math.PI/points;
      a.push(x+Math.cos(theta)*l,y+Math.sin(theta)*l);
    }
    path(a,k);
  }
  function chrome(x,y,w,h){
    box(x-3,y-3,w+6,h+6,ink,6);box(x,y,w,h,gradient(y,h,"#fafafa","#bfc4f0","#555c92","#eee"),4);
  }
  function cart(x,y,col,t,index,back=false) {
    c.save(); c.translate(x,y);
    if(back)c.scale(.87,.87);
    oval(0,84,106,11,"#19205470");
    for(const dx of [-58,58]){
      box(dx-12,48,24,31,ink,6);
      oval(dx,74,17,17,ink);oval(dx,74,9,9,"#c5bce4");oval(dx,74,5,5,"#494e81");
      if(back&&index===1)path([dx,74,dx+13*Math.cos(t*10),74+13*Math.sin(t*10)],white,3);
    }
    chrome(-80,44,160,12);
    c.rotate((back?(index-1)*.08:0)+.034*Math.sin(index*3+t*3));
    chrome(-120,-63,234,14);
    box(-130,-70,54,26,col,9);
    path([-105,-48,105,-48,83,47,-83,47],ink);
    path([-96,-40,96,-40,76,39,-76,39],col);
    for(let i=-7;i<=7;i++)path([i*12,-36,i*10,37],"#10113a55",4);
    for(let j=0;j<4;j++)box(-78,-26+18*j,156,3,"#11153766");
    box(-105,-58,210,17,col,7);
    box(-98,-55,196,4,"#fff9",2);
    const blink=t!==8.2&&t<17&&Math.sin(t*4.6+index*3.8)>.992;
    for(const dx of [-31,31]){
      oval(dx,-15,29,31,ink);oval(dx,-15,25,blink?3:27,white);
      if(!blink){
        const u=dx+(back?-5:9*ease(t,10,11));
        oval(u,-13,11,17,ink);oval(u+4,-19,4,4,white);
      }
    }
    if(back){
      path([-20,31,-11,23,11,23,20,31],ink,6);
      c.translate(-78,6);c.rotate(-.55);
      box(-29,-9,58,18,"#ffdfb0",5);box(-9,-8,18,16,"#e0a17b",2);
    } else {
      path([-23,18,23,18,15,32,0,36,-15,32],ink);
      oval(0,29,10,4,pink);
    }
    c.restore();
  }
  function set(){
    box(0,0,960,720,gradient(0,720,"#305cb2","#64d8e7","#fff1ab"));
    for(const x of [35,812]){
      oval(x,188,133,25,"#fffbea");oval(x+65,161,64,40,"#fffbea");oval(x-22,157,55,60,"#fffbea");
    }
    box(0,474,960,246,gradient(474,246,"#82cabf","#4376a0"));
    for(let i=-12;i<=12;i++)path([480+i*75,474,480+i*180,720],"#d4fff977",3);
    for(const y of [486,508,546,603,689])box(0,y,960,3,"#dcffff77");
    for(const dx of [-41,41])box(480+dx,0,3,118,ink);
    star(480,136,117,16,yellow); oval(480,136,74,74,"#fff17a");
    for(const x of [456,504]) oval(x,122,6,14,ink);
    c.beginPath(); c.arc(480,131,41,.25,Math.PI-.25); c.lineWidth=6;c.strokeStyle=ink;c.stroke();
  }
  function portrait(t){
    const freeze=t>8.2&&t<10, clock=freeze?8.2:t>17?17:t;
    const zoom=1+.12*ease(t,4.1,4.45)-.12*ease(t,4.9,5.2)+.36*ease(t,16,17.1);
    c.save();c.translate(480,360);c.scale(zoom,zoom);c.translate(-480,-360-93*ease(t,16,17.1));
    set();
    const pickup=ease(t,11.2,12.7), depart=ease(t,12.6,16);
    c.save();c.translate(1030*depart,-74*pickup);
    for(let j=0;j<3;j++)cart(256+224*j,311,["#cd8378","#a2aca7","#a487c4"][j],clock,j,true);
    box(149,386,664,40,ink,3);box(152,390,658,20,"#b16848");
    for(let i=0;i<8;i++)box(170+i*81,410,36,11,"#eaad63");
    c.restore();
    c.save();c.translate(1150-378*ease(t,9.62,11.46)+1030*depart,0);
    box(-18,204,27,314,ink);box(-11,208,8,281,"#798495");
    box(-561*ease(t,10,11.4),427-74*pickup,568*ease(t,10,11.4),11,ink);
    box(8,361,188,137,ink,14);box(14,368,183,108,yellow,10);
    box(28,251,111,127,ink,12);box(39,263,89,94,"#87dcef");
    box(16,237,139,19,ink,6);oval(69,231,17,13,"#ff782f");
    for(const dx of [38,155]){oval(dx,494,39,39,ink);oval(dx,494,23,23,"#a8a4bf");}
    for(let j=0;j<4;j++)path([22+j*40,427,40+j*40,461],ink,15);
    c.restore();
    for(let j=0;j<3;j++)cart(240+240*j,475,["#ed4d79","#12ddc5","#ffb714"][j],clock,j);
    c.restore();
    if(freeze||t>=17.1){
      c.save();c.translate(480,519); c.rotate(-.07);
      type("Our Family",5,18,122,ink,780,"bold italic","Georgia",13);
      type("Our Family",0,10,122,pink,780,"bold italic","Georgia",10);
      type("Our Family",-2,6,122,"#fff1d3",780,"bold italic","Georgia");
      star(342,-55,31,4,white);star(-340,-14,25,4,white);c.restore();
    }
  }
  function graphic(t,offer) {
    box(0,0,960,720,gradient(0,720,"#181e67","#473a93","#be4492"));
    for(let i=0;i<13;i++){
      const y=418+i*i*2;
      box(0,y,960,2,"#ec91ed");
      path([480+(i-6)*56,418,480+(i-6)*225,720],"#ee96ff",2);
    }
    for(let i=0;i<50;i++)oval((i*217)%959,(i*i*79)%400,2,2,white);
    if(!offer){
      c.save(); c.translate(480,260); c.rotate((ease(t,0,1.65)-1)*Math.PI*2-.12);
      path([-320,-147,340,-147,-100,274],aqua);
      path([-300,-171,360,-171,-80,250,-300,-171],white,4);
      c.restore();
      c.save();c.translate(480,157);c.scale(Math.cos(ease(t,.1,1.18)*Math.PI*4),1);
      path([-139,-70,-103,-70,-79,35,80,35,104,-43,-94,-43],yellow,10);
      for(let j=-2;j<=2;j++)path([j*36,-40,j*29,35],yellow,5);
      path([-88,-3,92,-3],yellow,4);
      for(const x of [-52,56])oval(x,58,13,13,yellow);
      c.restore();
      c.save();c.translate(480+1140*(1-ease(t,.6,1.24)),339); c.rotate(-.08);
      type("CART CLASH",7,13,117,pink,825,"900 italic","Arial Black",22);
      type("CART CLASH",0,0,117,white,825,"900 italic","Arial Black",13);c.restore();
      box(115,450,730,90,ink);type("EMPLOYEE ORIENTATION",480,510,44,white,675);
      type("TAPE 1 OF 1    •    APR 1997",480,606,31,yellow,700,"bold","Courier New");
    }else{
      star(480,264,232,15,"#fa538a",t*.34);
      // A glass microwave turntable, complete with the little plastic rollers.
      const angle=t*1.62;
      oval(480,409,178,16,ink);
      for(let i=0;i<5;i++){
        const phase=angle+i*Math.PI*.4;
        oval(480+144*Math.cos(phase),404+13*Math.sin(phase),12,8,white);
      }
      oval(480,393,192,19,"#63d6ef");
      oval(480,388,192,17,"#edfafa");
      for(const side of [-1,1]){
        const width=Math.abs(Math.cos(angle));
        const x=480+side*103*width;
        oval(x,222,60*width,63,yellow);oval(x,222,42*width,43,"#fa538a");
      }
      const metal=gradient(116,289,"#fffdac","#f8a311","#ffe46c","#bd5311");
      box(459,266,42,115,metal);
      path([355,127,605,127,582,257,544,300,481,322,416,300,378,257],metal);
      chrome(349,119,262,16);box(405,355,150,28,yellow);
      box(353,376,254,24,ink,5);
      type("THE CART CLASH CUP",480,394,18,yellow,241,"900","Arial");
      type("1",480+87*Math.sin(angle),250,93,ink,Math.max(.01,76*Math.cos(angle)));
      type("WIN THE CART CLASH CUP",480,91,64,white,850,"900 italic","Arial Black",11);
      box(36,429,888,118,ink,5);
      type("PERMANENT EXEMPTION",480,482,55,yellow,843);
      type("FROM RECYCLING",480,530,43,white,800);
      type("TRIAL PROGRAM  /  REVIEW DUE MAY 1997",480,591,25,white,850,"bold","Courier New");
    }
  }
  return (t,still=false)=>{
    c.lineJoin="round";
    if(t<.25){
      box(0,0,960,720,"#172695");
      box(0,t*3400-90,960,82,"#4249ae");
    }else if(t>=20){
      if(t<20.55){
        box(0,0,960,720,"#172695");
        c.save();
        star(480,285,1250*ease(t,20,20.55),8,"#172695");
        c.clip();
        graphic(t-20,true);
        c.restore();
      }else graphic(t-20,true);
    }
    else {
      if(t>=3)portrait(t);
      if(t<3.46){
        c.save();const x=1300*ease(t,3,3.46);
        path([x-350,0,960,0,960,720,x,720],"#333");
        c.clip();graphic(t,false);c.restore();
      }
    }
    if(still)return master.toDataURL("image/webp",.92).split(",")[1];
    v.fillStyle="#191948";v.fillRect(0,0,960,720);
    v.globalAlpha=.93;
    for(let y=0;y<720;y+=4){
      const drift=Math.sin(y*.04+t*12)*.65;
      const track=Math.abs(y-((t*415)%2100))<6?8*Math.sin(y*4+t):0;
      v.drawImage(master,0,y,960,4,drift+track,y,960,4);
    }
    v.globalAlpha=.1;v.drawImage(master,4,1);
    v.globalAlpha=1;v.fillStyle="#12132b26";
    for(let y=0;y<720;y+=4)v.fillRect(0,y,960,1);
    return tape.toDataURL("image/jpeg",.94).split(",")[1];
  };
}

const dir="public/cinematics/";
const browser=await chromium.launch({channel:"chrome"});
try{
  const page=await browser.newPage();
  await page.addScriptTag({ content: "window.draw = (" + studio.toString() + ")();" });
  for(const [name,t] of Object.entries({orientation:2,family:8.5,transfer:12,portrait:19,offer:23})){
    const data=await page.evaluate(t=>window.draw(t,true),t);
    await writeFile(dir+name+".webp",Buffer.from(data,"base64"));
  }
  const encoder=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","24","-i","-",
    "-an","-pix_fmt","yuv420p","-c:v","libx264","-g","24","-crf","18","-movflags","+faststart",dir+"orientation.mp4"],{stdio:["pipe","inherit","inherit"]});
  const done=once(encoder,"close");
  for(let i=0;i<27*24;i++){
    const data=await page.evaluate(t=>window.draw(t),i/24);
    if(!encoder.stdin.write(Buffer.from(data,"base64")))await once(encoder.stdin,"drain");
  }
  encoder.stdin.end();
  if((await done)[0]) throw Error("VHS encode failed");
}finally{await browser.close();}
