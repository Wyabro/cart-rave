// The service counter and cups share a cream, gold and red diner identity.
const cream="#fff2cd",gold="#ffbf45",wine="#8b172c";

export function counterSign(c,w,h){
  const green=c.createLinearGradient(0,0,0,h);
  green.addColorStop(0,"#1d695c");green.addColorStop(1,"#08372f");
  c.fillStyle=green;c.fillRect(0,0,w,h);
  c.strokeStyle=gold;c.lineWidth=9;
  c.beginPath();c.roundRect(13,13,w-26,h-26,25);c.stroke();
  c.fillStyle=gold;
  for(const y of [38,h-44])c.fillRect(293,y,w-384,6);
  // The enamel disc is visible even when Wayne obscures the lettering.
  c.beginPath();c.arc(173,h/2,100,0,Math.PI*2);c.fill();
  c.fillStyle=wine;c.beginPath();c.arc(173,h/2,91,0,Math.PI*2);c.fill();
  c.fillStyle=c.strokeStyle=cream;c.lineWidth=10;
  c.beginPath();c.arc(211,140,20,0,2*Math.PI);c.stroke();
  c.beginPath();c.roundRect(120,116,95,61,[4,4,29,29]);c.fill();
  c.fillRect(111,181,118,9);
  for(const x of [148,170,192]){
    c.beginPath();c.moveTo(x,105);c.bezierCurveTo(x+11,91,x-12,87,x+1,72);c.stroke();
  }
  c.font="900 146px Arial Black, Arial";c.textAlign="center";
  c.fillText("STAFF REFRESHMENTS",868,h/2+53,1160);
}

export function policySign(c,w,h){
  c.fillStyle="#821226";c.fillRect(0,0,w,h);
  c.fillStyle=cream;
  c.beginPath();c.roundRect(24,24,w-48,h-48,24);c.fill();
  c.fillStyle=wine;c.textAlign="center";
  c.font="900 153px Arial Black, Arial";
  c.fillText("UNAUTHORIZED",w/2,205,w-226);
  c.fillRect(49,254,w-98,h-303);
  c.fillStyle=cream;
  c.font="900 151px Arial Black, Arial";
  c.fillText("PRODUCE CONSUMPTION",w/2,451,w-165);
  c.font="900 122px Arial Black, Arial";
  c.fillText("IS A DISCIPLINARY",w/2,653,w-194);
  c.fillStyle=gold;
  c.font="900 235px Arial Black, Arial";
  c.fillText("OFFENSE",w/2,927,w-253);
}

export function sleevePrint(c,w,h){
  c.fillStyle="#bd2130";c.fillRect(0,0,w,h);
  // Pressed flutes catch light between the two printed badges.
  for(let x=0;x<w;x+=17){
    c.fillStyle="#650e242b";c.fillRect(x,0,5,h);
    c.fillStyle="#ffd99926";c.fillRect(x+5,0,3,h);
  }
  c.fillStyle=gold;
  for(const y of [10,h-20])c.fillRect(0,y,w,10);
  for(const x of [w/4,3*w/4]){
    c.fillStyle=gold;
    for(const side of [-1,1]){
      for(let i=-1;i<=1;i++)c.fillRect(x+side*105,129+i*28,side*(142-i*22),13);
    }
    c.beginPath();c.ellipse(x,h/2,158,125,0,0,Math.PI*2);c.fill();
    c.fillStyle=wine;
    c.beginPath();c.ellipse(x,h/2,148,116,0,0,Math.PI*2);c.fill();
    c.fillStyle=cream;c.textAlign="center";c.font="900 80px Arial Black, Arial";
    c.fillText("CART",x,132,216);c.fillText("CAFÉ",x,211,216);
  }
}

export function laminate(c,w,h){
  c.fillStyle="#d2b68b";c.fillRect(0,0,w,h);
  // Fixed speckle pattern and rings from two cups collected earlier.
  let seed=724;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<32000;i++){
    c.fillStyle=i%2?"#5d27191c":"#fffbd12b";
    c.fillRect(random()*w,random()*h,1+4*random(),3);
  }
  for(const [x,y] of [[.24,.61],[.76,.37]]){
    c.strokeStyle="#772d163d";
    for(let i=0;i<4;i++){
      c.lineWidth=3+random()*5;
      c.beginPath();c.arc(w*x,h*y,w*(.098+.008*random()),random()*3,4+2.5*random());c.stroke();
    }
  }
  const shadow=c.createRadialGradient(w/2,h/2,.148*w,w/2,h/2,.24*w);
  shadow.addColorStop(0,"#462713ac");shadow.addColorStop(.24,"#502f1742");shadow.addColorStop(1,"#502f1700");
  c.fillStyle=shadow;c.fillRect(0,0,w,h);
}
