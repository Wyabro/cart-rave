// Printed art is authored in pixels. No scene subtitle or guide is baked into a prop.
const ink="#171e36", cream="#fff3d2", yellow="#ffcc37", red="#bc233b";
function type(c,text,x,y,size,color,max,font="Arial Black, Arial"){
  c.textAlign="center";
  c.font="900 "+size+"px "+font;
  c.fillStyle=color;
  c.fillText(text,x,y,max);
}
function dot(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
}
function fade(c,w,h,colors){
  const g=c.createLinearGradient(0,0,0,h);
  colors.forEach((k,i)=>g.addColorStop(i/(colors.length-1),k));
  c.fillStyle=g;c.fillRect(0,0,w,h);
}

function grain(c,w,h,seed,amount,metal=false){
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const data=c.getImageData(0,0,w,h);
  for(let y=0;y<h;y++){
    const row=metal?(rand()-.5)*amount*.75:0;
    for(let x=0;x<w;x++){
      const offset=(y*w+x)*4;
      const n=row+(rand()-.5)*amount;
      for(let i=0;i<3;i++)data.data[offset+i]+=n;
    }
  }
  c.putImageData(data,0,0);
  for(let i=0;i<420;i++){
    c.fillStyle=i%2?"#080f2221":"#ffffee2a";
    c.fillRect(rand()*w,rand()*h,1+rand()*(metal?65:4),1+rand());
  }
}

export function surface(c,kind){
  const tile=kind==="tile";
  c.fillStyle=tile?"#82798d":"#e8e9ee";c.fillRect(0,0,768,768);
  for(let i=0;i<4&&tile;i++)for(let j=0;j<4;j++){
    c.fillStyle=(i+j)%2?"#ded4c4":"#abc2be";
    c.fillRect(i*192+1,j*192+1,189,189);
    c.fillStyle="#ffffff44";c.fillRect(i*192+1,j*192+1,188,2);
    c.fillStyle="#67574722";c.fillRect(i*192+1,j*192+188,188,2);
  }
  grain(c,768,768,782,kind==="steel"?33:24,kind==="steel");
  for(let i=1;i<560;i++){
    const x=i*149%768,y=i*i*73%767;
    c.strokeStyle=i%4?"#fcf8ee32":"#1e1c2426";c.lineWidth=i%7?.8:1.8;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+(i%22),y+(kind==="steel"?0:12-i%30));c.stroke();
  }
  if(tile)for(let j=0;j<9;j++){
    c.strokeStyle="#44364316";c.lineWidth=2+j%3;c.beginPath();
    c.arc(121*j%768,313*j%768,69+j*21,j,j+.55);c.stroke();
  }
}

export function sundial(c,cover) {
  fade(c,1440,900,["#36215f","#a3397a","#fa6d56","#ffbf59","#852f60"]);
  const glow=c.createRadialGradient(720,446,60,720,446,415);
  glow.addColorStop(0,"#fff49f");glow.addColorStop(1,"#ffb54800");
  c.fillStyle=glow;c.fillRect(0,0,1440,900);
  dot(c,720,441,97,"#fffbca");
  for(let i=0;i<18;i++){
    c.fillStyle="#ffcfab80";c.fillRect(i*291%1420,246+i*47%216,56+i*13%174,3+i%7);
  }
  c.fillStyle="#593563";c.fillRect(0,521,1440,379);
  for(let i=0;i<970;i++){
    const x=i*367%1440,y=521+i*i*73%379;
    c.fillStyle=Math.abs(x-700)<83+42*Math.sin(i)?"#ffe289":"#f372834e";
    c.fillRect(x,y,13+i%59,2+i%6);
  }
  c.fillStyle="#341d49";c.fillRect(933,493,530,22);c.fillRect(947,461,520,5);
  for(let i=0;i<10;i++)c.fillRect(946+i*59,458,9,130);
  c.fillRect(332,427,12,293);
  c.beginPath();c.ellipse(38,864,696,200,0,0,Math.PI*2);c.fill();
  for(let i=0;i<6;i++){
    const x=107+i*77, color=i%2?"#fa4246":cream;
    c.fillStyle=color;c.beginPath();c.moveTo(338,346);c.lineTo(x,451);c.lineTo(x+77,451);c.fill();
    c.beginPath();c.arc(x+38.5,450,38.5,0,Math.PI);c.fill();
  }
  if(!cover)return;
  c.strokeStyle=cream;c.lineWidth=42;c.strokeRect(0,0,1440,900);
  c.save();c.transform(1,0,-.13,1,14,0);
  type(c,"SUNDIAL STATION",836,191,126,ink,1036);
  type(c,"SUNDIAL STATION",828,181,126,cream,1036);c.restore();
  type(c,"G E T   A W A Y   F R O M   I T   A L L",828,265,44,cream,990);
  c.fillStyle=yellow;c.fillRect(638,756,709,76);
  type(c,"EMPLOYEE TRAVEL GUIDE",990,809,40,ink,655);
  grain(c,1440,900,984,17);
  c.fillStyle="#ffc78a33";c.fillRect(717,0,7,900);
  c.fillStyle="#54244838";c.fillRect(724,0,4,900);
}

export function receipt(c,employee){
  fade(c,1120,1190,["#dccfba","#fff9ed","#fdf7ec","#fffdf2","#f5eddf"]);
  c.save();
  c.translate(46,0);c.scale(1028/1120,1);
  c.fillStyle="#efe3c4";
  for(let i=0;i<1190;i+=6)c.fillRect(0,i,1120,1);
  type(c,"CART CLASH    /    STAFF",560,54,39,ink,950);
  type(c,"PERFORMANCE REVIEW",560,134,80,ink,990);
  c.setLineDash([15,10]);c.strokeStyle="#65564b";c.lineWidth=4;
  for(const y of [169,343,832]){
    c.beginPath();c.moveTo(48,y);c.lineTo(1072,y);c.stroke();
  }
  type(c,employee,560,281,98,ink,993,"Arial");
  c.font="bold 67px Courier New, monospace";
  ["CONDITION","PERFORMANCE","ATTITUDE"].forEach((v,i)=>{
    c.fillStyle=ink;c.textAlign="left";c.fillText(v,47,450+i*162,446);
    c.textAlign="right";c.fillText(i===0?"ACCEPTABLE":"SATISFACTORY",1069,450+i*162,507);
  });
  c.fillStyle=red;c.fillRect(34,864,1052,137);
  type(c,"SCHEDULED FOR RECYCLING",560,960,78,"#fff9ed",1016);
  type(c,"THANK YOU FOR YOUR SERVICE.",560,1099,64,ink,1016,"Courier New");
  for(let i=0;i<108;i++)c.fillRect(73+9*i,1123,2+i*i%7,41);
  c.restore();
  c.setLineDash([6,5]);c.strokeStyle="#978a79";c.lineWidth=1.7;
  for(const x of [45,1075]){
    c.beginPath();c.moveTo(x,0);c.lineTo(x,1190);c.stroke();
  }
  const shadow=c.createLinearGradient(0,0,1120,0);
  for(const [k,v] of [[0,.16],[.05,.025],[.23,0],[.75,.03],[.95,0],[1,.13]])
    shadow.addColorStop(k,"rgba(92,66,36,"+v+")");
  c.fillStyle=shadow;c.fillRect(0,0,1120,1190);
  grain(c,1120,1190,481,19);
  c.globalCompositeOperation="destination-out";
  for(const x of [22,1098])for(let y=27;y<1190;y+=56)dot(c,x,y,10,"black");
  for(let x=0;x<=1120;x+=12)dot(c,x,0,4,"black");
  c.globalCompositeOperation="source-over";
}

export function sign(c,text,bg,fg){
  const {width:w,height:h}=c.canvas;
  c.fillStyle=bg;c.fillRect(0,0,w,h);
  c.lineWidth=4;c.strokeStyle=fg;c.strokeRect(9,9,w-18,h-18);
  type(c,text,w/2,h*.736,h*.67,fg,w-45);
  grain(c,w,h,331,17);
}

export function studio(c){
  fade(c,1440,900,["#1c348c","#4788db","#77e0ee","#fff3ad"]);
  for(const x of [265,1168]){
    dot(c,x,387,54,"#fffcdf");dot(c,x+76,365,74,"#fffcdf");dot(c,x+157,396,49,"#fffcdf");
    c.fillStyle="#fffcdf";c.fillRect(x,390,158,52);
  }
  c.save();c.translate(0,-69);
  c.fillStyle=ink;
  for(const x of [658,782])c.fillRect(x,0,4,238);
  c.save();c.translate(720,268);c.fillStyle=yellow;
  for(let i=0;i<16;i++){
    c.rotate(Math.PI/8);c.beginPath();c.moveTo(-16,-70);c.lineTo(0,-120);c.lineTo(16,-70);c.fill();
  }
  c.restore();dot(c,720,268,81,yellow);
  for(const x of [692,748])dot(c,x,250,9,ink);
  c.beginPath();c.arc(720,270,44,.3,Math.PI-.3);c.strokeStyle=ink;c.lineWidth=8;c.stroke();c.restore();
}

export function title(c,confirmed){
  fade(c,1200,900,["#131e53","#4c268a","#d95191"]);
  for(let i=0;i<15;i++){
    c.fillStyle="#ff88ea74";c.fillRect(0,603+i*i*2,1200,3);
    c.beginPath();c.moveTo(600+(i-7)*58,603);c.lineTo(600+(i-7)*220,900);c.strokeStyle="#ff88ea";c.lineWidth=3;c.stroke();
  }
  for(let i=1;i<76;i++)dot(c,i*347%1200,i*i*47%569,i%3+1,cream);
  c.save();c.translate(600,378);c.rotate(-.075);c.transform(1,0,-.14,1,0,0);
  type(c,"THE CART CLASH",9,0,167,ink,1110);
  type(c,"THE CART CLASH",4,-14,167,"#ff4f96",1110);
  type(c,"THE CART CLASH",0,-25,167,cream,1110);
  type(c,"CUP",0,135,135,yellow,940);c.restore();
  c.fillStyle=ink;c.fillRect(90,598,1020,125);
  type(c,confirmed?"REGISTRATION CONFIRMED":"EMPLOYEE ORIENTATION",600,682,73,"#54fff0",957);
}
