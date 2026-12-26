import * as T from "three";
import { surface } from "./opening-prints.js";

// Molded tread and a stamped pair of arrows. Keep the wear fixed to the cap
// when the acknowledgement lamp changes its colour.
function tread(c){
  surface(c,"paint");
  c.translate(384,384);
  c.lineJoin="round";
  for(let j=-14;j<=14;j++)for(let i=-14;i<=14;i++){
    const x=i*25+(j%2)*12.5,y=j*23;
    if(Math.hypot(x,y)>317||Math.abs(x)<114&&Math.abs(y)<130)continue;
    for(const dy of [-2,2]){
      c.fillStyle=dy<0?"#26180067":"#ffffeea4";
      c.beginPath();c.moveTo(x-10,y+dy);c.lineTo(x,y-6+dy);
      c.lineTo(x+10,y+dy);c.lineTo(x,y+6+dy);c.fill();
    }
  }
  for(const y of [-66,28]){
    c.beginPath();c.moveTo(-90,y+28);c.lineTo(0,y-22);c.lineTo(90,y+28);
    c.strokeStyle="#fffde9";c.lineWidth=59;c.stroke();
    c.strokeStyle="#664628";c.lineWidth=52;c.stroke();
  }
}

function enamel(c){
  const g=c.createLinearGradient(0,0,0,256);
  g.addColorStop(0,"#ffb120");g.addColorStop(.2,"#ffdf71");g.addColorStop(1,"#ffbd24");
  c.fillStyle=g;c.fillRect(0,0,1200,256);
  c.fillStyle="#191929";
  for(const x of [18,80,1080,1142]){
    c.beginPath();c.moveTo(x+25,0);c.lineTo(x+60,0);
    c.lineTo(x+10,256);c.lineTo(x-25,256);c.fill();
  }
  c.textAlign="center";c.font="900 205px Arial Black, Arial";
  c.fillText("REGISTER",600,201,922);
  c.globalCompositeOperation="multiply";surface(c,"steel");
}

export function registrationSwitch({own,texture,coat,soft,box,disk,pic,steel,plate,rubber,coal}){
  const base=new T.Group(),cap=new T.Group();
  base.rotation.y=-.438;
  base.add(cap);
  function turn(parent,material,profile){
    const section=profile.map(([radius,y])=>new T.Vector2(radius,y));
    const geometry=own(new T.LatheGeometry(section,112));
    parent.add(new T.Mesh(geometry,material));
    return geometry;
  }

  // Shallow steel retaining flange with a rolled edge, rubber seal and
  // countersunk screws. Tile level is -.005, pressed tread level is .003.
  turn(base,rubber,[[.802,-.006],[.793,.001],[.77,.002],[.63,.001],[.62,-.003],[.57,-.003]]);
  turn(base,steel,[[.79,-.003],[.787,.003],[.777,.009],[.769,.01],
    [.762,.01],[.76,.007],[.697,.007],[.691,.012],[.684,.012],[.678,.006],[.677,0]]);
  const lamp=coat(0xffab24,"paint",.26);
  // Clear the two contact shadow planes at y=.009 as the caster arrives.
  turn(base,lamp,[[.678,.005],[.675,.011],[.653,.011],[.648,.004],[.646,.001]]);
  function fasten(x,z,y){
    disk(base,coal,x,y,z,.053,.003);
    disk(base,steel,x,y+.002,z,.043,.005);
    box(base,rubber,x,y+.005,z,.036,.001,.007).rotation.y=x*6+z;
  }
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/4;
    fasten(.728*Math.sin(a),.728*Math.cos(a),.008);
  }

  // The nameplate shares the flange's fasteners and finish.
  const z=.832;
  soft(base,rubber,0,.006,z,1.63,.032,.37,.016);
  soft(base,plate,0,.021,z,1.608,.028,.352,.012);
  soft(base,coal,0,.034,z,1.44,.012,.327,.006);
  const map=texture(1200,256,enamel);
  const badge=own(new T.MeshStandardMaterial({map,roughness:.49,metalness:.05,
    emissiveMap:map,emissive:0xffffff,emissiveIntensity:.18}));
  pic(base,badge,0,.041,z,1.41,.301,true);
  for(const x of [-.759,.759])fasten(x,z,.035);

  // The sliding sleeve disappears into the floor as the tread goes down.
  turn(cap,plate,[[.586,-.155],[.586,-.122],[.602,-.119],[.607,-.113],
    [.607,-.093],[.6,-.09],[.6,-.081],[.61,-.08],[.614,-.072],[.614,-.058]]);
  turn(cap,rubber,[[.622,-.073],[.629,-.064],[.629,-.053],[.62,-.048]]);
  const amber=0xffa014,active=0x12aba0;
  const edge=coat(amber,"paint",.34,.12);
  turn(cap,edge,[[.621,-.056],[.628,-.052],[.63,-.046],[.63,-.024],
    [.628,-.016],[.623,-.009],[.614,-.003],[.604,0],[.582,0],[.577,-.005],
    [.573,-.008],[.565,-.008],[.56,-.005],[.555,0],[.54,0]]);
  const grip=coat(amber);
  grip.map=grip.bumpMap=texture(768,768,tread);
  grip.bumpScale=.004;
  const top=turn(cap,grip,[[.54,0],[0,0]]);
  const {position,uv}=top.attributes;
  for(let i=0;i<position.count;i++){
    uv.setXY(i,.5+position.getX(i)/1.26,.5-position.getZ(i)/1.26);
  }
  return (parent,s)=>{
    base.position.set(s.button[0],0,s.button[2]);
    cap.position.y=s.button[1]+.06-.05*s.press;
    edge.color.setHex(s.pressed?active:amber);
    grip.color.copy(edge.color);
    lamp.emissive.setHex(s.pressed?0x26ffdc:0xff830f);
    lamp.emissiveIntensity=s.pressed?2.2:.54;
    lamp.color.copy(lamp.emissive);
    parent.add(base);
  };
}
