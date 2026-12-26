import * as T from "three";
import { counterStand } from "./checkoutCounter.js";
import { marketWindows } from "./checkoutWindows.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Street addresses are degrees clockwise from the bakery-side footbridge.
// Distances are measured to the front wall, leaving space for shop furniture.
const shops = /** @type {const} */ ([
  // bearing, radius, width, eaves, plaster, trim, lettering, window display
  [-19, 69, 19, 15, 0xf5bd72, 0xa73732, "BAKERY", "loaf"],
  [ 19, 71, 13, 12, 0xf4ae99, 0x346557, "TEA ROOM", "tea"],
  [ 42, 69, 21, 12, 0xffd798, 0x296c52, "FRUIT MARKET", "fruit"],
  [105, 70, 14, 14, 0xe9a1a0, 0x814357, "FLORIST", "flowers"],
  [140, 68, 20, 16, 0xffe4ae, 0x387688, "DAIRY", "milk"],
  [219, 70, 16, 17, 0xc7664c, 0x2c5051, "POST OFFICE", "post"],
  [253, 68, 18, 13, 0xb5cfaa, 0x9a4736, "GROCER", "produce"],
]);

const cream=0xffedbd,teal=0x145455,red=0xc93243,gold=0xf8af32;
const slate=0x284651,terracotta=0xb84e36,copper=0x358277,glass=0x27515c;
const colors=[red,cream,teal,gold,0xef8452];

// Keep the windows below the awnings. Paint stock into the recess, then
// place the door, timber frames, sill and shade in front of the glass.
function shopfront(canvas, name, display, trim, width){
  return canvas(768,384,(c,w,h)=>{
    const accent="#"+trim.toString(16).padStart(6,"0");
    const sky=c.createLinearGradient(0,102,0,h);
    sky.addColorStop(0,"#152e39");sky.addColorStop(.55,"#584034");sky.addColorStop(1,"#d7874a");
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    c.fillStyle=accent;c.fillRect(0,0,w,101);
    c.strokeStyle="#efb960";c.lineWidth=3;c.strokeRect(7,6,w-14,89);
    c.font="bold "+Math.round(1010/width)+"px Georgia";
    c.fillStyle="#fff1cd";c.textAlign="center";
    c.lineWidth=1;c.strokeRect(12,11,w-24,79);
    c.shadowColor="#231721aa";c.shadowOffsetY=4;c.shadowBlur=3;
    c.fillText(name,w/2,70,652);
    c.shadowBlur=0;c.shadowOffsetY=0;
    for(const x of [34,w-34]){
      c.save();c.translate(x,51);c.rotate(Math.PI/4);c.fillStyle="#ffd477";c.fillRect(-7,-7,14,14);c.restore();
    }
    function oval(x,y,rx,ry,color,angle=0){
      c.beginPath();c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);c.fillStyle=color;c.fill();
    }
    for(const row of [0,1]){
      const base=352-row*91;
      for(let j=0;j<10;j++){
        const x=40+j*76;
        const tint=["#ef9149","#c63e48","#91b45d","#fbd564"][(j+row)%4];
        if(display==="loaf"){
          oval(x,base-22,35,20,"#ca6620",-.2);
          for(const t of [-14,0,14])oval(x+t,base-29-t*.2,4,10,"#ffd18a",-.5);
        }else if(display==="fruit"||display==="produce"){
          c.fillStyle="#cc763c";c.fillRect(x-35,base-28,70,28);
          for(const dx of [-20,0,20])oval(x+dx,base-31-(dx?0:14),15,15,tint);
        }else if(display==="milk"){
          for(const dx of [-16,16]){
            c.fillStyle="#ffebce";c.fillRect(x+dx-12,base-46,24,46);c.fillRect(x+dx-7,base-56,14,12);
            c.fillStyle=dx<0?"#66a6ab":"#ba3841";c.fillRect(x+dx-8,base-60,16,6);c.fillRect(x+dx-12,base-33,24,15);
          }
        }else if(display==="flowers"){
          c.fillStyle="#54876a";c.fillRect(x-5,base-47,10,40);
          for(const dx of [-17,0,17])oval(x+dx,base-41-(dx?0:13),14,14,tint);
          c.fillStyle="#ba5a30";c.fillRect(x-19,base-22,38,22);
        }else if(display==="post"){
          c.fillStyle="#e6ad65";c.fillRect(x-33,base-44,66,44);
          c.fillStyle="#704128";c.fillRect(x-6,base-44,8,44);
          c.fillStyle="#fff2cc";c.fillRect(x+9,base-37,17,11);
        }else{
          oval(x,base-21,25,20,"#ffeec4");oval(x+22,base-18,12,9,"#ffeec4");
          oval(x,base-3,34,4,tint);oval(x,base-39,18,6,tint);
        }
      }
      c.fillStyle="#e3964c";c.fillRect(0,base,w,9);
    }
    c.transform(1,0,-.42,1,0,0);c.fillStyle="#ffedc724";
    for(const x of [190,260,658,687])c.fillRect(x,119,x===190?56:20,265);
  });
}

// Cross sections give each cloud a continuous scalloped crest and a
// shaded belly. Bake the lighting once so the drift needs no extra lights.
function cloudBank(wispy=false){
  const points=[],colors=[],faces=[];
  const base=new T.Color(0x9fbdd0),peach=new T.Color(0xffdfb9),light=new T.Color(0xfff8df);
  const slices=wispy?32:56,ring=wispy?8:14;
  for(let i=0;i<=slices;i++){
    const x=2*i/slices-1;
    const round=Math.sqrt(1-x*x);
    let crest=.14*round;
    for(const [u,r,h] of [[-.69,.24,.29],[-.39,.32,.57],[.03,.41,.91],[.45,.28,.46],[.71,.2,.27]]){
      crest=Math.max(crest,h*Math.sqrt(Math.max(0,1-((x-u)/r)**2)));
    }
    if(wispy)crest=round*(.74-.45*x);
    for(let j=0;j<ring;j++){
      const a=j*2*Math.PI/ring;
      const y=(crest+.24*round)*.5*(1+Math.cos(a))-.24*round;
      const z=Math.sin(a)*(.53*round+.47*crest);
      points.push(x,y+(wispy?.44*x*x:0),z);
      const color=base.clone().lerp(peach,T.MathUtils.smoothstep(y+.12*x,-.25,.15));
      color.lerp(light,T.MathUtils.smoothstep(y+.26*x,.04,.52));
      if(wispy)color.lerp(light,.66);
      colors.push(color.r,color.g,color.b);
      if(i===slices)continue;
      const k=i*ring+j,next=i*ring+(j+1)%ring;
      faces.push(k,next,k+ring,next,next+ring,k+ring);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geo.setIndex(faces);
  return geo;
}

export function market({part,batch,canvas,paint,shade,economy,stock}){
  const walls=[],facades=[],lights=[],roofs=[],gables=[],trees=[],towers=[],leaves=[],caps=[],posts=[],pads=[],clouds=[],wisps=[],hills=[],meadows=[];
  const props=[],flags=[],identity=new T.Object3D();
  const satin=()=>new T.MeshStandardMaterial({map:paint,roughness:.49});
  counterStand({part,walls,posts,pads,economy});
  const windows=marketWindows(canvas,batch,economy);
  const cube=()=>new T.BoxGeometry();
  function address(degrees,r){
    const a=degrees*Math.PI/180+.098;
    const node=new T.Object3D();
    node.position.set(Math.sin(a)*r,-12.08,Math.cos(a)*r);
    node.rotation.y=a+Math.PI;
    node.updateMatrix();
    return node;
  }
  function shadow(s,x,z,w,d){
    part(pads,s,x,.045,z,w,d,1,0xffffff,0,-Math.PI/2);
  }
  function windowPair(s,x,y,z,w,h,trim,lit=false){
    part(walls,s,x,y,z,w+.38,h+.4,.28,trim);
    windows.pane(s,x,y,z+.18,w,h,lit);
    part(walls,s,x,y+.28*h,z+.28,w,.12,.13,cream);
    part(walls,s,x,y,z+.28,.12,h,.12,cream);
    part(walls,s,x,y-h*.5-.18,z+.23,w+.76,.25,.66,cream);
    if(h>2.6){
      if(h>4.7)part(walls,s,x,y-h*.13,z+.28,w,.13,.13,cream);
      part(walls,s,x,y+h*.5+.22,z+.23,w+.78,.32,.68,cream);
      part(walls,s,x,y+h*.5-.07,z+.25,w+.22,.29,.12,0x784637);
      for(const side of [-1,1])
        part(walls,s,x+side*w*.5,y,z+.2,.16,h,.24,trim);
    }
  }
  function shutters(s,x,y,w,h,tint){
    for(const side of [-1,1]){
      const u=x+side*(w/2+.68);
      part(walls,s,u,y,.27,.86,h+.21,.36,tint);
      for(const offset of [-.33,.33])part(walls,s,u,y+h*offset,.49,.79,.15,.11,cream);
    }
  }
  function balcony(s,x,y,w){
    part(walls,s,x,y,1,w,.36,2.12,cream);
    part(walls,s,x,y+1.43,1.94,w,.15,.18,teal);
    for(let i=0;i<=10;i++)part(walls,s,x+w*(i/10-.5),y+.75,1.94,.11,1.42,.11,teal);
    for(const sign of [-1,1]){
      part(walls,s,x+sign*w*.5,y+1.43,.96,.14,.15,2,teal);
      part(walls,s,x+sign*w*.39,y-.57,.71,.29,.24,1.97,teal,0,-.58);
    }
  }
  function house(s,x,z,w,h,d,plaster,roof,rise){
    part(facades,s,x,h/2,z-d/2,w,h,d,plaster);
    for(const side of [-1,1]){
      const u=x+side*(w/2-.34);
      part(posts,s,u,h*.49,z+.17,.13,h*.95,.13,roof);
      for(const y of [1.22,h*.55,h-.68])part(posts,s,u,y,z+.17,.19,.18,.19,gold);
    }
    part(walls,s,x,.51,z+.05,w+.14,1.04,d*.04,0x945d47);
    part(walls,s,x,h-.15,z-d/2,w+.48,.5,d+.45,cream);
    if(!economy && x===0 && w>=10 && d<=11){
      // Gaps between shop fronts expose the return walls during a fall.
      const end=new T.Object3D();
      for(const side of [-1,1]){
        end.position.set(side*w/2,0,z-d/2).applyMatrix4(s.matrix);
        end.rotation.y=s.rotation.y+side*Math.PI/2;
        end.updateMatrix();
        part(walls,end,0,.53,.05,d,1.06,.24,0x945d47);
        for(const dx of [-2.13,2.13])windowPair(end,dx,h-3.23,.05,1.95,3.04,cream,side*dx>0);
        part(walls,end,0,h-5.18,.09,d,.27,.36,roof);
      }
    }
    if(!rise){
      // A stepped brick parapet hides the flat roof of the sorting office.
      for(const side of [-1,1])part(walls,s,x+side*(w/2-.18),h+.46,z-d/2,.46,1.03,d,plaster);
      part(walls,s,x,h+.45,z-d+.21,w,1,.42,plaster);
      part(walls,s,x,h+.22,z-d*.55,w-.84,.42,d-1.46,slate);
      part(walls,s,x,h+.61,z-d*.54,w*.56,.38,d*.4,roof);
      for(const side of [-1,1])
        part(walls,s,x,h+1.01,z-d*(.54+side*.09),w*.5,.18,d*.21,0x6ba6a8,0,side*.36);
      for(let j=0;j<3;j++){
        part(walls,s,x,h+.55+j*1.08,z-.4,w-j*3.16,1.1,.89,plaster);
        part(walls,s,x,h+1+j*1.08,z-.4,w-j*3.16+.32,.22,1.22,cream);
      }
      for(let i=-2;i<=2;i++)part(walls,s,x+i*1.39,h+1.62,z+.17,.85,1.61,.21,roof);
      shadow(s,x,z-d*.38,w*1.68,d*2.28);
      return;
    }
    part(gables,s,x,h,z-d,w,rise,d,plaster);
    const pitch=Math.atan2(rise,w/2);
    if(rise>3){
      part(walls,s,x,h+rise*.51,z+.52,1.52,1.52,.16,cream,Math.PI/4);
      part(walls,s,x,h+rise*.51,z+.63,1.21,1.21,.11,roof,Math.PI/4);
      for(let j=-1;j<=1;j++)part(walls,s,x,h+rise*.51+j*.28,z+.74,1.12-.42*Math.abs(j),.09,.14,gold);
    }
    for(const side of [-1,1]){
      const len=Math.hypot(w*.5,rise)+.9;
      part(roofs,s,x+side*w*.25,h+rise*.5,z-d/2,len,.55,d+1.38,roof,-side*pitch);
      part(walls,s,x+side*w*.25,h+rise*.5,z+.72,len,.35,.12,cream,-side*pitch);
    }
    part(roofs,s,x,h+rise+.14,z-d/2,.68,.54,d+1.58,roof);
    shadow(s,x,z-d*.38,w*1.68,d*2.28);
  }
  function door(s,x,z,color){
    part(walls,s,x,2.62,z+.25,2.82,5.24,.52,cream);
    part(walls,s,x,2.52,z+.54,2.42,5.04,.16,color);
    part(walls,s,x,3.42,z+.65,1.76,2.31,.09,glass);
    part(walls,s,x,3.95,z+.73,1.74,.12,.08,cream);
    part(walls,s,x,1.11,z+.65,1.79,1.32,.11,0x183e42);
    part(walls,s,x+.77,2.1,z+.76,.17,.68,.24,gold);
    part(walls,s,x,.15,z+.85,3.52,.3,1.31,0xdea77c);
  }
  function canopy(s,x,y,z,w,tint){
    const n=11;
    for(let j=0;j<n;j++){
      const u=x+(j-5)*w/n, stripe=j%2?cream:tint;
      part(walls,s,u,y,z+1.53,w/n+.005,.18,3.28,stripe,0,.32);
      part(walls,s,u,y-.81,z+3.04,w/n,.6,.17,stripe);
      part(leaves,s,u,y-1.06,z+3.04,w/n*.5,.32,.089,stripe);
    }
    for(const side of [-1,1])part(walls,s,x+side*(w/2-.18),y-1.05,z+1.52,.12,.14,3.36,teal,0,-.36);
  }
  function flowerBox(s,x,y,z,width){
    part(walls,s,x,y,z,width,.6,.8,0xa05238);
    part(walls,s,x,y+.36,z,width+.18,.19,.91,0xde8553);
    for(let j=-2;j<=2;j++){
      const u=x+j*width*.187;
      part(leaves,s,u,y+.64,z,.49,.41,.43,0x5e984d);
      part(leaves,s,u,y+.94+(j%2)*.14,z+.21,.28,.31,.29,j%2?gold:red);
    }
  }
  let chimney;
  for(const [angle,r,w,h,plaster,trim,name,display] of shops){
    const s=address(angle,r);
    const rise=display==="post"||display==="produce"?0:display==="fruit"?2.1:4.1;
    const roof=display==="loaf"||display==="tea"?terracotta:slate;
    house(s,0,0,w,h,10,plaster,roof,rise);
    const front=[];
    part(front,s,0,5.1,.26,w-1.1,7.8,1,0xffffff);
    batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:shopfront(canvas,name,display,trim,w)}),front).name="checkout-fascia";
    for(const side of [-1,1]){
      part(walls,s,side*(w/2-.38),4.6,.22,.67,9.3,.61,trim);
      part(walls,s,side*w*.23,3.81,.38,.14,5.31,.23,trim);
    }
    part(walls,s,0,1.18,.34,w-.65,.37,.64,cream);
    part(walls,s,0,9.21,.35,w+.23,.35,1,cream);
    const entry=display==="milk"||display==="post"?-w*.32:display==="tea"?w*.3:0;
    door(s,entry,.33,trim);
    if(display!=="post")canopy(s,0,6.28,.38,w-.77,trim);
    const n=w>=17?3:2;
    for(let j=0;j<n;j++){
      const x=(j-(n-1)/2)*w/(n+.6);
      windowPair(s,x,(h+9.26)/2,.12,2.4,Math.min(3.51,h-10.1),trim,j===0);
      if(display==="loaf"||display==="milk")shutters(s,x,(h+9.26)/2,2.4,3.51,trim);
      if(display==="flowers"||display==="tea")flowerBox(s,x,10,.77,3.07);
    }
    if(display==="loaf"){
      part(walls,s,-5.2,h+2,-4,1.79,7,1.85,0x9e4329);
      part(walls,s,-5.2,h+5.44,-4,2.29,.68,2.29,cream);
      chimney=new T.Vector3(-5.2,h+5.9,-4).applyMatrix4(s.matrix);
      for(const side of [-1,1]){
        part(walls,s,side*5,.74,2.32,3.2,1.48,1.76,0x925231);
        for(let j=-2;j<=2;j++)part(leaves,s,side*5+j*.56,1.86,2.32,.33,.85,.31,0xe09736,-.16);
      }
    }
    if(display==="fruit"||display==="produce"){
      for(const side of [-1,1])for(let j=0;j<3;j++){
        const x=side*(3.2+j*2.32);
        const color=[red,gold,0x8cbc45][j];
        if(stock?.crate){
          // Keep the slatted plinth and nest a vented produce tray on top.
          part(walls,s,x,.7,2.36,2.25,1.4,2.26,0xa6582f);
          for(const dy of [.37,.97])part(walls,s,x,dy,3.51,2.12,.46,.13,0xe6a44b);
          part(walls,s,x,1.39,2.36,2.27,.12,2.39,cream);
          stock.crate(x,1.77,2.36,2.22,.64,2.02,0,null,s.matrix);
          for(let row=-1;row<=1;row++)for(let k=-1;k<=1;k++){
            part(leaves,s,x+k*.65,1.89+.05*((k+row+j)&1),2.36+row*.58,.35,.39,.33,color);
          }
          part(walls,s,x,1.78,3.42,.85,.44,.07,cream);
          part(walls,s,x,1.78,3.46,.54,.11,.04,red);
        }else{
          part(walls,s,x,1,2.36,2.25,1.9,2.26,0xa6582f);
          for(const dy of [.4,1,1.6])part(walls,s,x,dy,3.51,2.12,.46,.13,0xe6a44b);
          for(let k=-1;k<=1;k++)part(leaves,s,x+k*.62,2.13,2.73,.4,.38,.41,color);
        }
      }
    }
    if(display==="flowers")for(const side of [-1,1])flowerBox(s,side*4,.42,2,4);
    if(display==="post"){
      balcony(s,0,10.02,12);
      part(posts,s,5,1.41,3.9,.86,2.8,.86,red);
      part(posts,s,5,2.92,3.9,1.06,.32,1.06,red);
      part(walls,s,5,2.18,4.74,.92,.22,.09,slate);
      part(walls,s,5,1.5,4.76,.52,.68,.07,cream);
    }
  }

  // Tables beside the tea room leave the path to the door open.
  const terrace=address(19,71);
  for(const x of [-3.97,1.08]){
    part(posts,terrace,x,1.2,6,.13,2.4,.13,teal);
    part(posts,terrace,x,2.01,6,1.39,.18,1.39,cream);
    part(posts,terrace,x,3.62,6,.083,3.4,.083,teal);
    part(caps,terrace,x,5.62,6,2.44,1.21,2.44,red);
    part(posts,terrace,x,5.02,6,2.44,.19,2.44,cream);
    shadow(terrace,x,6,6,5.2);
    for(const side of [-1,1]){
      part(posts,terrace,x+side*1.77,.61,6,.41,1.22,.41,teal);
      part(posts,terrace,x+side*1.77,1.21,6,.58,.17,.58,gold);
    }
  }

  // Market hall. The clock is visible over the stalls from the opposite belt.
  const hall=address(0,78);
  for(const side of [-1,1]){
    const x=side*10.6;
    house(hall,x,0,11.2,11.6,12,0xe29859,copper,3.2);
    for(const dx of [-2.55,2.55]){
      windowPair(hall,x+dx,5.39,.15,3.43,8,teal,true);
      part(walls,hall,x+dx,4,.5,.14,5,.21,teal);
    }
    part(walls,hall,x,2,2.2,10.5,4,1.36,0xd47642);
    canopy(hall,x,6.61,0,11,side===1?red:teal);
  }
  part(walls,hall,0,13,-4,10,26,11,0xdf9658);
  for(const x of [-4.57,4.57])part(walls,hall,x,13,1.64,.71,26,.6,cream);
  for(const y of [9,16,25.6])part(walls,hall,0,y,-4,11.07,.74,12,cream);
  for(const x of [-2.83,0,2.83])windowPair(hall,x,12.5,1.7,1.47,4.1,teal,true);
  part(walls,hall,0,3.4,1.72,6.3,6.8,.52,teal);
  for(const side of [-1,1])door(hall,side*1.36,1.84,teal);
  part(walls,hall,0,7.45,1.93,8.51,1.85,.67,teal);
  for(const y of [6.64,8.24])part(walls,hall,0,y,2.26,8.59,.12,.22,gold);
  const marketSign=canvas(512,96,c=>{
    c.fillStyle="#165657";c.fillRect(0,0,512,96);
    c.fillStyle="#ffedbd";c.font="bold 85px Georgia";c.textAlign="center";
    c.fillText("MARKET",256,78,438);
    for(const x of [22,490]){
      c.save();c.translate(x,48);c.rotate(Math.PI/4);
      c.fillStyle="#ffba49";c.fillRect(-8,-8,16,16);c.restore();
    }
  });
  const board=[];
  part(board,hall,0,7.45,2.3,8.26,1.41,1,0xffffff);
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:marketSign}),board);
  part(walls,hall,0,26.44,-4,11.7,.93,12.27,teal);
  part(posts,hall,0,28.3,-4,3.83,3.45,3.83,copper);
  part(posts,hall,0,30,-4,4.12,.51,4.12,gold);
  part(leaves,hall,0,30,-4,3.93,3.68,3.93,copper);
  part(posts,hall,0,34,-4,.17,2.7,.17,teal);
  part(leaves,hall,0,35.6,-4,.52,.59,.52,gold);
  const face=canvas(384,384,c=>{
    c.translate(192,192);
    function disc(radius,color){
      c.fillStyle=color;c.beginPath();c.arc(0,0,radius,0,Math.PI*2);c.fill();
    }
    disc(191,"#1d4c4a");disc(174,"#e2a13e");disc(161,"#fff1cd");
    disc(115,"#bd7634");disc(111,"#fff1cd");
    c.fillStyle="#905831";
    for(let i=0;i<60;i++){c.fillRect(-2,-150,4,12);c.rotate(Math.PI/30);}
    c.fillStyle="#213d44";
    for(let i=0;i<12;i++){
      c.fillRect(-6,-150,12,29);c.rotate(Math.PI/6);
    }
    c.rotate(-Math.PI/3);c.fillRect(-10,-90,20,100);
    c.rotate(2*Math.PI/3);c.fillRect(-7,-118,14,128);
    disc(17,"#b13f32");
  });
  const dial=[];
  part(dial,hall,0,20.94,2.07,8.33,8.33,1,0xffffff);
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:face,alphaTest:.35}),dial).name="checkout-clock";

  // Two short strings run from the gallery to the finials at the corners.
  for(const side of [-1,1]){
    part(walls,hall,side*16,13.55,1.6,.15,6.8,.15,teal);
    part(leaves,hall,side*16,17,1.6,.35,.35,.35,gold);
    const sag=t=>16.94-6.9*t*(1-t);
    for(let i=0;i<9;i++){
      const t=(i+.5)/9,x=side*(4.6+t*11.4);
      const slope=Math.atan2(side*(sag((i+1)/9)-sag(i/9)),11.4/9);
      part(walls,hall,x,sag(t),1.72,1.51,.099,.12,teal,slope);
      part(flags,hall,x,sag(t),1.73,.97,1.55,.08,[red,cream,gold,copper][i%4],Math.PI+slope);
    }
  }

  // The western mill stands behind two low flour sheds. All sails share
  // a single moving parent and stay clear of the tower at every angle.
  const mill=address(-45,84);
  part(posts,mill,0,1,-3,7,2,7,0xb15a39);
  part(posts,mill,0,.15,-3,7.37,.3,7.37,0x7d4235);
  part(towers,mill,0,12,-3,6.48,21,6.48,cream);
  part(posts,mill,0,22.68,-3,5.06,.9,5.06,teal);
  part(caps,mill,0,26,-3,5.93,6.15,5.93,terracotta);
  part(posts,mill,0,29.36,-3,.18,1.69,.18,gold);
  // A projecting gallery sits below the swept tips of the four canvas sails.
  for(const [y,r,h,color] of [
    [1.91,7.08,.37,teal],[2.2,6.81,.25,gold],[5.14,7.81,.61,teal],
    [5.48,7.85,.18,gold],[21.72,4.87,.64,terracotta],
    [22.25,5.18,.19,gold],[23.04,5.91,.41,cream],[24.47,4.71,.34,gold],
  ]) part(posts,mill,0,y,-3,r,h,r,color);
  // A ring of balusters keeps the deck edge open.
  const railing=new T.Object3D();
  railing.position.set(0,0,-3).applyMatrix4(mill.matrix);
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    part(posts,mill,7.45*Math.sin(a),5.93,7.45*Math.cos(a)-3,.094,.94,.094,cream);
    railing.rotation.y=mill.rotation.y+a+Math.PI/24;
    railing.updateMatrix();
    part(walls,railing,0,6.4,7.39,2.02,.18,.22,teal);
  }
  for(const side of [-1,1]){
    windowPair(mill,side*3.15,14.51,1.55,1.2,2.24,teal);
    part(walls,mill,side*3.15,14.51,.78,1.46,2.59,1.44,terracotta);
  }
  part(leaves,mill,0,30.43,-3,.55,.55,.55,gold);
  door(mill,0,3.55,teal);
  windowPair(mill,0,9.35,2.8,1.52,2.71,teal);
  shadow(mill,0,-3,22,21);
  // A short garden fence connects the mill path to the end cottages.
  for(const side of [-1,1]){
    for(const y of [.58,1.49])part(walls,mill,side*7.27,y,4,10.62,.25,.27,cream);
    for(let i=0;i<8;i++){
      const x=side*(2.16+i*1.44);
      part(walls,mill,x,1.04,4.12,.49,2.08,.31,cream);
      part(gables,mill,x,2.06,3.97,.49,.39,.31,cream);
      if(i>1)part(leaves,mill,x,1.27,3,1.36,1.45+.37*Math.sin(i*4),1.32,i%2?0x609539:0x518844);
    }
    shadow(mill,side*7.27,4,14,4);
  }
  const rotor=[],spoke=new T.Object3D();
  for(let i=0;i<4;i++){
    spoke.rotation.z=i*Math.PI/2;spoke.updateMatrix();
    part(rotor,spoke,0,6,0,.38,12,.42,0x874329);
    part(rotor,spoke,1.12,7.86,0,2.08,8.36,.16,cream);
    part(rotor,spoke,1.12,11.23,.12,2.08,1.18,.12,red);
    part(rotor,spoke,2.11,7.86,.12,.16,8.36,.16,terracotta);
    part(rotor,spoke,1.12,10.21,.12,2.08,.33,.12,gold);
    part(rotor,spoke,1.12,4.11,.12,2.08,.79,.12,teal);
    if(!economy)part(rotor,spoke,1.1,7.42,.16,.12,5.51,.15,0xbc7742);
    for(const y of [3.8,6.18,8.56,10.68])part(rotor,spoke,1.12,y,.16,2.32,.1,.18,0xb67542);
  }
  const blades=batch(cube(),satin(),rotor);
  blades.name="checkout-mill";
  blades.position.set(0,18.86,4.21).applyMatrix4(mill.matrix);
  blades.rotation.order="YXZ";
  blades.rotation.y=mill.rotation.y;
  part(leaves,mill,0,18.86,3.24,1.16,1.16,2.05,teal);
  part(leaves,mill,0,18.86,5.09,.66,.66,.43,gold);
  part(posts,mill,0,18.86,4.68,1.21,.31,1.21,red,0,Math.PI/2);
  part(posts,mill,0,18.86,4.87,.95,.13,.95,gold,0,Math.PI/2);
  // Stone flour store on the open side of the mill, facing the canal.
  const flour=address(-55,78);
  house(flour,0,0,10.8,7.48,10,0xffda96,copper,2.72);
  part(walls,flour,0,3.02,.19,8.38,6.04,.51,teal);
  for(const x of [-1.96,1.96]){
    part(walls,flour,x,2.84,.52,3.81,5.64,.24,0xad5733);
    part(walls,flour,x,2.84,.69,.35,6.21,.21,cream,Math.sign(x)*.57);
    for(const y of [.44,5.34])part(walls,flour,x,y,.71,3.74,.32,.23,cream);
  }
  for(let i=0;i<4;i++){
    const x=-3.81+i*1.72, h=1.1+.18*(i%3);
    part(props,flour,x,h*.7,1.88,1.61,1.4*h,1.6,cream);
    part(leaves,flour,x,h*1.32,1.88,.8,h*.54,.78,cream);
    part(posts,flour,x,1.88*h,1.88,.29,.39,.29,0x925231);
    part(walls,flour,x,h*.75,2.68,.54,.54,.11,teal,Math.PI/4);
  }
  shadow(flour,-1,1.92,13,5);

  // Orchard glasshouse with a sawtooth roof and a planted forecourt.
  const garden=address(88,78);
  for(let i=-1;i<=1;i++){
    const x=i*9;
    house(garden,x,0,9,10,13,0x76bbb2,copper,4.14);
    for(const dx of [-3,0,3]){
      part(walls,garden,x+dx,5.32,.18,2.72,8.35,.36,0x337875);
      part(walls,garden,x+dx,7.43,.43,2.72,3.8,.19,0x9cd3c4);
      part(walls,garden,x+dx,7.45,.54,.14,3.87,.1,cream);
      for(const side of [-1,1]){
        part(walls,garden,x+dx+side*.61,7.34,.54,.17,2.1,.025,0xd4f5d5,-.36);
        part(leaves,garden,x+dx+side*.52,2.81,.42,.61,1.29,.22,side<0?0x689b52:0x89b859,-side*.31);
      }
    }
    for(const y of [1,5.31,9.53])part(walls,garden,x,y,.58,9,.22,.16,cream);
    part(gables,garden,x,10,.1,7.25,3.34,.32,0xafdaca);
    if(i!==0)flowerBox(garden,x,.6,2.31,7);
  }
  door(garden,0,.53,teal);

  // A loading yard faces the back of the register. Its water tank and
  // chimney stacks share the brick and copper palette of the market hall.
  const depot=address(183,78);
  for(let i=-1;i<=1;i++){
    const x=i*14.8;
    house(depot,x,-2,14.76,12,16,0xba6142,slate,4.4);
    part(walls,depot,x,4.2,-1.7,10,8.4,.41,0x203739);
    const bottom=i===0?5.61:i===1?2.26:.12;
    part(walls,depot,x,(bottom+8.4)/2,-1.4,9.83,8.4-bottom,.32,i===1?0x984434:teal);
    for(let y=bottom+.22;y<8.34;y+=.76)part(walls,depot,x,y,-1.2,9.76,.1,.17,i===1?0xd67839:copper);
    for(const side of [-1,1]){
      part(walls,depot,x+side*5.27,4.26,-1.62,.59,8.52,.79,cream);
      part(walls,depot,x+side*5.27,1.05,-1.44,.81,2.1,1,teal);
      part(walls,depot,x+side*5.27,6.73,-.13,.26,.31,4.23,teal,0,.58);
    }
    part(roofs,depot,x,8.29,.24,13.85,.4,4.85,copper,0,.17);
    part(walls,depot,x,7.84,2.63,13.9,.38,.21,cream);
    part(walls,depot,x,7.54,2.67,13.9,.24,.22,teal);
    windowPair(depot,x,10.22,-1.9,9,1.64,cream,i===0);
    for(const dx of [-3,-1.5,1.5,3])part(walls,depot,x+dx,10.22,-1.51,.15,1.7,.19,cream);
    if(i===-1)continue;
    part(walls,depot,x,.55,.83,11.8,1.1,5.91,0x764332);
    part(walls,depot,x,1.11,.83,12,.22,6,0xf0a557);
    for(let j=0;j<(i?3:6);j++){
      const u=x+(j%3-1)*2.52+i*1.3, y=2.09+Math.floor(j/3)*1.74;
      if(stock?.carton){
        const tint=new T.Color(j%2?0xffb277:0xffda94);
        stock.carton(u,y,1.31,2.41,1.74,2.38,0,tint,depot.matrix);
      }else part(walls,depot,u,y,1.31,2.41,1.74,2.38,j%2?0xca7437:0xe5964d);
      part(walls,depot,u,y,2.54,.33,1.7,.1,0x8c4229);
      part(walls,depot,u+.64,y+.25,2.54,.7,.56,.1,cream);
    }
  }
  // The short curve feeds three roller tables from the raised loading dock.
  // With no curve, run a straight transfer line along the dock edge.
  if(stock?.conveyor){
    const surface=1.22, height=surface/.66, z=6.51;
    if(stock.bend){
      stock.bend(1,.92,5.67,3.78,1.84,3.74,Math.PI/2,null,depot.matrix);
      shadow(depot,1,5.68,5.34,5.88);
    }
    for(let i=0;i<3;i++){
      const x=4.67+i*3.6;
      stock.conveyor(x,height/2,z,2.06,height,3.6,Math.PI/2,null,depot.matrix);
      shadow(depot,x,z,6.13,4.57);
      if(stock.carton){
        const h=i===1?1.15:.86;
        stock.carton(x,surface+h/2,z,1.47,h,1.23,0,new T.Color(0xffdbb4),depot.matrix);
        part(walls,depot,x,surface+h/2,z+.62,.21,h,.04,0x994326);
        part(walls,depot,x,surface+h+.01,z,.21,.04,1.25,0x994326);
        part(walls,depot,x+.37,surface+.51,z+.62,.41,.29,.04,cream);
      }
    }
    // Conveyor sections carry legs at their input only. Frame the free end.
    const steel=0x1e5182;
    for(const side of [-1,1]){
      part(walls,depot,8.02,.055,z+side*.80,11.34,.11,.39,steel);
      part(walls,depot,13.58,.68,z+side*.93,.15,1.36,.12,steel);
      part(walls,depot,13.58,.045,z+side*.93,.42,.09,.29,slate);
    }
    part(walls,depot,13.58,.36,z,.12,.13,1.9,steel);
    part(walls,depot,13.62,1.27,z,.11,.16,2.04,gold);
  }
  if(stock?.handtruck){
    for(const [x,z,yaw] of [[-4.9,5.24,.39],[14.82,6.42,-.67]]){
      stock.handtruck(x,1.84,z,1.37,3.68,1.30,yaw,null,depot.matrix);
      shadow(depot,x,z,3.2,3.1);
    }
  }
  for(const x of [-12,-7]){
    part(posts,depot,x,12,-12,1.52,24,1.52,0x9c4932);
    for(const y of [17,21,23.8])part(posts,depot,x,y,-12,1.61,.77,1.61,cream);
    part(posts,depot,x,24.34,-12,1.83,.51,1.83,slate);
    part(posts,depot,x,24.61,-12,1.42,.09,1.42,0x252d36);
  }
  // A cream parcel van backs up to one of the side bays.
  const van=address(167,66);
  part(props,van,0,1.7,0,7.66,1.44,3.26,red);
  part(props,van,1.29,3.46,0,4.96,2.64,3.28,cream);
  part(walls,van,1.29,3.38,1.69,4.93,.52,.13,red);
  part(props,van,-2.27,3.05,0,2.53,1.69,3,glass);
  part(props,van,-2.27,3.94,0,2.7,.32,3.22,red);
  for(const side of [-1,1]){
    for(const x of [-2.54,2.54]){
      part(posts,van,x,.98,side*1.59,.96,.49,.96,slate,0,Math.PI/2);
      part(posts,van,x,.98,side*1.86,.49,.09,.49,cream,0,Math.PI/2);
    }
    part(walls,van,-2.24,3,side*1.52,.14,1.71,.11,cream);
    part(walls,van,-3.57,3,side*1.52,.18,1.71,.11,red);
    part(walls,van,-3.87,1.86,side*1.16,.2,.61,.54,cream);
    part(walls,van,1.29+side*.57,3.46,1.8,.12,1.45,.15,gold,side*.89);
  }
  part(walls,van,-3.9,1.19,0,.42,.38,3.57,teal);
  shadow(van,0,0,11,6.5);
  const tank=address(204,76);
  for(const x of [-3,3])for(const z of [-3,3])part(walls,tank,x,7,z,.62,14,.62,teal);
  for(const side of [-1,1])part(walls,tank,0,7,3,.43,13,.37,teal,side*.49);
  part(posts,tank,0,16,0,4.72,7,4.72,0xbe5e35);
  for(const y of [13,15,18.97])part(posts,tank,0,y,0,4.86,.32,4.86,cream);
  part(caps,tank,0,21,0,5.65,4.12,5.65,teal);
  part(posts,tank,0,12.43,0,5.34,.63,5.34,teal);
  part(posts,tank,0,12.84,0,5.41,.19,5.41,gold);
  part(posts,tank,0,19.29,0,5.35,.27,5.35,gold);
  part(posts,tank,0,22.91,0,1.13,1.13,1.13,cream);
  part(caps,tank,0,23.97,0,1.64,1.29,1.64,terracotta);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    part(posts,tank,4.68*Math.sin(a),16,4.68*Math.cos(a),.13,6.29,.13,0x853d2a);
  }
  for(const x of [-3.73,-2.36])part(posts,tank,x,7,4.31,.14,14,.14,teal);
  for(let j=0;j<14;j++)part(walls,tank,-3.04,.61+j,4.31,1.54,.15,.14,gold);
  part(walls,tank,0,16.91,4.68,2.28,2.28,.34,teal,Math.PI/4);
  part(walls,tank,0,16.91,4.93,1.66,1.66,.23,cream,Math.PI/4);
  part(walls,tank,0,16.91,5.11,.97,.97,.16,gold,Math.PI/4);
  shadow(tank,0,0,15,17);

  // The paired ends of the terraces are workshops, with a projecting
  // office upstairs. Smaller cottages share a tile porch and shutters.
  for(const [angle,r,w,h,tint,roof] of [
    [29,76,10,16,0xf9d69c,slate],[55,74,10,11,0xf49c61,terracotta],
    [119,74,14,17,0xebc391,copper],[129,73,10,12,0x89aba6,slate],
    [155,79,15,11,0xefd09b,terracotta],[232,72,14,11,0x7fbdb0,terracotta],
    [242,79,10,15,0xf5c897,slate],[285,71,17,17,0xe18958,teal],
    [298,72,14,13,0xffce85,terracotta],
    [-32,72,12,10,0xe79753,terracotta],
  ]){
    const s=address(angle,r);
    const workshop=angle===119||angle===285;
    const bay=angle===298||angle===232||angle===155;
    const entry=workshop?w*.29:-w*.22;
    house(s,0,0,w,h,11,tint,roof,workshop?0:w*.32);
    door(s,entry,0,workshop?teal:roof);
    if(workshop){
      // Deep timber shopfront, warehouse sash and a shallow loading canopy.
      part(walls,s,-w*.17,3.49,.29,w*.55,6.98,.77,teal);
      windowPair(s,-w*.17,3.94,.69,w*.46,4.27,cream,true);
      for(const dx of [-1,1])part(walls,s,w*(-.17+.115*dx),3.92,1,.14,4.27,.2,cream);
      part(roofs,s,0,7.16,1.01,w-.49,.36,2.53,roof,0,.26);
      part(walls,s,0,6.83,2.27,w-.5,.39,.24,cream);
      for(const side of [-1,1]){
        part(walls,s,side*(w*.5-.96),5.81,1,.22,.21,2.9,teal,0,-.72);
        part(walls,s,side*(w*.5-.86),12,.21,.59,9.84,.68,cream);
      }
      for(let i=-1;i<=1;i++){
        windowPair(s,i*w*.242,9.73,.14,w*.186,2.94,teal,i===0);
        windowPair(s,i*w*.242,14.23,.12,w*.176,3.43,cream,i<0);
      }
      balcony(s,0,12.2,w*.74);
    }else{
      const u=w*.21;
      if(bay){
        part(walls,s,u,3.2,.71,w*.41,5.74,1.54,roof);
        windowPair(s,u,3.72,1.49,w*.34,3.94,cream,true);
        part(roofs,s,u,6.11,.89,w*.47,.34,2.28,terracotta,0,.31);
        part(walls,s,u,5.72,1.99,w*.47,.32,.24,cream);
        flowerBox(s,u,1.25,2.06,w*.36);
      }else{
        windowPair(s,u,3.62,.14,w*.28,3.92,cream,false);
        if(!economy)flowerBox(s,u,1.18,.77,w*.3);
      }
      for(const side of [-1,1]){
        const x=side*w*.22;
        windowPair(s,x,h-2.63,.12,w*.206,3.27,cream,side<0);
        if(h<=13)shutters(s,x,h-2.63,w*.206,3.27,bay?teal:roof);
      }
      if(h>=15){
        balcony(s,0,h-4.69,w*.79);
        windowPair(s,0,8.27,.12,w*.51,2.84,teal,true);
      }
      part(roofs,s,entry,5.79,.84,3.85,.31,2.16,roof,0,.31);
      part(walls,s,entry,5.44,1.88,3.91,.23,.23,cream);
      for(const side of [-1,1])part(walls,s,entry+side*1.58,4.93,.88,.16,.16,2.09,teal,0,-.55);
    }
    const stack=h+(workshop?1.51:2.29);
    part(walls,s,w*.31,stack,-6,1.67,4.76,1.7,0xa25339);
    part(walls,s,w*.31,stack+2.28,-6,1.98,.51,2.04,cream);
    for(const dx of [-.46,.46])part(posts,s,w*.31+dx,stack+2.91,-6,.36,.86,.36,terracotta);
  }

  // Plant in groups around paths and orchard rows, with clear views from
  // the footbridges. A dark patch at the base ties each trunk to the paving.
  for(const [angle,r,h] of [[-11,67,8],[10,68,9],[35,65,7],[57,65,9],
    [78,66,8],[99,65,6],[114,68,10],[151,66,8],[157,67,6],[208,64,8],
    [225,65,7],[263,68,10],[274,67,8],[327,65,7]]){
    const s=address(angle,r);
    part(posts,s,0,h*.31,0,.4,h*.62,.4,0x824328);
    const double=angle===35||angle===99||angle===157||angle===225||angle===327;
    part(trees,s,0,h*.91,0,2.18,h*(double?.34:.52),2.12,angle<90?0x498b4c:0x296e51);
    if(double)part(leaves,s,0,h*1.29,0,1.36,h*.2,1.36,0x64943a);
    part(posts,s,0,.36,0,1.42,.69,1.42,terracotta);
    part(posts,s,0,.72,0,1.54,.22,1.54,cream);
    part(posts,s,0,.86,0,1.33,.1,1.33,0x60342a);
    for(let i=0;i<8;i++){
      const x=Math.sin(i*Math.PI/4),z=Math.cos(i*Math.PI/4);
      part(leaves,s,x,1,z,.52,.34,.51,0x539440);
      part(leaves,s,x,1.31,z,.22,.17,.22,i%2?gold:cream);
    }
    shadow(s,0,0,7,6);
  }
  for(const [angle,r,h] of [[61,73,8],[68,72,11],[74,79,7],[66,86,12],[60,87,12],
    [164,70,10],[212,82,11],[268,85,10],[273,79,9],[331,91,13],[40,93,11]]){
    const s=address(angle,r);
    part(posts,s,0,h*.4,0,.62,h*.8,.62,0x784126);
    part(leaves,s,0,h,0,4.29,4.64,4.28,0x4e8d41);
    part(leaves,s,2.8,h-.91,1,2.64,2.64,2.57,0x8eaf44);
    part(leaves,s,-2,h-1.6,2,3.01,2.51,2.56,0x70a53d);
    if(angle<80)for(const [x,y,z] of [[-2,1,3.7],[.4,2,3.8],[3,-1,3.5],[-1,-2,4.5]])
      part(leaves,s,x,h+y,z,.48,.51,.48,red);
    shadow(s,0,0,14,11);
  }
  // Paired lanterns frame the crossing, instead of marking every facade.
  for(const a of [0,90,180,270]){
    const s=address(a,62.6);
    // The last three boards step down onto the two towpaths. The inner
    // edge of the north crossing goes through the arch under the till.
    const span=address(a,45);
    for(const end of [-1,1]){
      for(let j=0;j<3;j++){
        const h=1.05-.34*j,z=end*(7.72+.34*j);
        part(walls,span,0,h*.5,z,5.15,h,.36,0xac5e39);
        part(walls,span,0,h,z,5.18,.08,.39,cream);
      }
      shadow(span,0,end*8.21,8.2,5.76);
    }
    for(const side of [-1,1]){
      const x=side*4.24;
      if(a!==180){
        const u=side*8.22;
        part(walls,s,u,.48,-1.17,5.39,.96,1.78,terracotta);
        part(walls,s,u,1,-1.17,5.68,.23,2,cream);
        part(walls,s,u,1.17,-1.17,5.41,.16,1.78,0x733e2e);
        for(let j=-2;j<=2;j++){
          part(leaves,s,u+j,1.63,-1.17,.74,j%2?.54:.8,.85,j%2?0x39815a:0x71a343);
          if(!economy)part(leaves,s,u+j,1.89,-.54,.27,.32,.32,j%2?red:gold);
        }
        shadow(s,u,-1.12,9.4,4.8);
      }
      for(const z of [-7.28,7.28]){
        part(posts,span,side*2.43,2.26,z,.32,.4,.32,teal);
        part(leaves,span,side*2.43,2.86,z,.34,.34,.34,gold);
      }
      part(posts,s,x,2.8,0,.15,5.6,.15,teal);
      part(posts,s,x,.56,0,.42,1.12,.42,teal);
      part(posts,s,x,5.42,0,.55,.2,.55,gold);
      part(lights,s,x,6.06,0,.8,1.16,.8,0xffe6a2);
      part(caps,s,x,7.01,0,.95,.86,.95,teal);
      shadow(s,x,0,2,2);
    }
  }

  // Low pasture and islands of distant rooftops leave gaps to the sky.
  for(const [angle,r,w,h] of [[-21,139,65,20],[12,132,47,13],[54,129,60,19],
    [88,146,68,28],[128,139,56,18],[168,146,69,23],[216,132,61,17],
    [254,151,74,28],[295,132,52,14],[320,141,55,21]]){
    const s=address(angle,r);
    const lane=angle===88||angle===254||angle===168||angle===320;
    part(lane?hills:meadows,s,0,-2,0,w,h,42,angle%3?0xedffe8:0xffefc6);
    part(meadows,s,w*.48,-1,7,w*.62,h*.7,31,0xccf1dc);
    // Sink the bases into the ellipsoid to allow for the faceted surface.
    // Keep the centre of the crop rows open between the shelterbelts.
    for(const side of [-1,1]){
      const count=side<0?6:4;
      for(let j=0;j<count;j++){
        const x=side*w*(.14+j*.069),z=5+Math.sin(angle+j*.73)*5;
        const ground=h*Math.sqrt(1-(x/w)**2-(z/42)**2)-2;
        const height=5+2*Math.cos(angle+j*2)+j%2;
        if(angle===54||angle===88||angle===295){
          part(posts,s,x,ground+.6,z,.38,3.1,.38,0x774831);
          part(leaves,s,x,ground+height*.55,z,2.4,height*.42,2.27,j%2?0x699246:0x417956);
        }else{
          part(caps,s,x,ground+height*.38,z,2.63,height+1,2.63,0x26665a);
          part(caps,s,x,ground+height*.76,z,1.89,height*.72,1.89,j%2?0x448460:0x548e65);
        }
      }
    }
  }
  for(const angle of [28,122,231]){
    const s=address(angle,147);
    const roof=angle===28?terracotta:angle===122?copper:slate;
    const tower=angle===28?29:angle===122?24:33;
    part(meadows,s,0,-3,0,38,15,24,0xe1edb8);
    for(const [x,w,y] of [[-21,11,17],[-9,9,20],[.4,7.6,tower],[11,12,19],[23,9,13]]){
      part(facades,s,x,y/2,0,w,y,11,x<0?0xe6b580:0xffdfae);
      part(walls,s,x,y-.35,0,w+.44,.68,11.6,cream);
      part(walls,s,x,y-4.04,5.65,w,.31,.54,roof);
      if(x===.4){
        part(walls,s,x,y+.2,0,w+1,1.2,12,cream);
        if(angle===122){
          part(leaves,s,x,y+.8,0,5.47,5.54,5.47,copper);
        }else{
          const height=angle===231?13:8;
          part(caps,s,x,y+height*.5+.65,0,6.65,height,6.65,angle===231?slate:copper);
        }
        const top=y+(angle===122?6:angle===231?13.4:8.4);
        part(posts,s,x,top+1,0,.19,3,.19,gold);
        part(leaves,s,x,top+2.44,0,.65,.65,.65,gold);
        part(flags,s,x,top+1.24,0,2.1,4.36,.18,red,-Math.PI/2);
        for(const side of [-1,1])part(walls,s,x+side*3.5,y-5,5.59,.5,10,.5,cream);
      }else{
        part(gables,s,x,y,-5.5,w,3.8,11,cream);
        for(const side of [-1,1])part(roofs,s,x+side*w*.25,y+1.9,0,Math.hypot(w*.5,3.8)+.6,.68,12,roof,-side*Math.atan2(3.8,w*.5));
        part(walls,s,x,y+1.3,5.65,1.44,1.44,.34,roof,Math.PI/4);
        part(walls,s,x+w*.32,y+2,-1,1.43,5,1.74,terracotta);
        part(walls,s,x+w*.32,y+4.56,-1,1.82,.58,2.12,cream);
      }
      for(const side of [-1,1])for(const dy of [2.3,6,9.65]){
        const u=x+side*w*.22;
        part(walls,s,u,y-dy,5.61,1.98,2.86,.28,cream);
        part(walls,s,u,y-dy,5.81,1.44,2.32,.17,side*x<0&&dy===6?gold:slate);
        part(walls,s,u,y-dy+.31,5.94,1.54,.16,.17,cream);
      }
    }
  }
  for(const [a,y,w] of [[-65,32,1.3],[-17,22,1],[32,41,1.22],[54,18,.67],[109,28,1.4],
    [153,31,.91],[193,21,1.25],[217,34,.73],[257,25,1.24],[276,41,.69]]){
    const s=address(a,156);
    const height=12+y;
    part(clouds,s,0,height,0,24*w,(14+5*Math.sin(a))*w,9*w,0xffffff);
    if(a%3===0)part(clouds,s,-15*w,height-1,-2,15*w,14*w,7*w,0xfff4e3);
    part(clouds,s,31*w,height+3*w,-9,9*w,5*w,4*w,0xf4fbff);
    if(a%2)part(wisps,s,-27*w,height-6*w,5,13*w,2.1*w,2*w,0xffefd9);
  }
  // High wind streaks above the cumulus layer.
  for(const a of [-78,-44,17,79,139,172,206]){
    const s=address(a,202);
    const y=103+21*Math.sin(a);
    part(wisps,s,0,y,0,36,3,2,0x9dd8ee,.065);
    part(wisps,s,22,y+6,-3,18,1.66,1,0xc1e3f2,.075);
  }
  const shape=new T.Shape();
  shape.moveTo(-.5,0);shape.lineTo(.5,0);shape.lineTo(0,1);shape.closePath();
  const gableGeo=new T.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false});
  batch(gableGeo,satin(),gables);
  batch(gableGeo,satin(),flags);
  windows.finish();
  batch(cube(),satin(),walls).name="checkout-shop";
  // Box top UV runs across the pitch. Mirror the tile bevel so both
  // slopes catch light, with staggered joints along the ridge.
  function masonry(tiles){
    const map=canvas(512,512,(c,w,h)=>{
      c.fillStyle=tiles?"#837777":"#e0d6cb";c.fillRect(0,0,w,h);
      if(tiles){c.translate(w,0);c.rotate(Math.PI/2);}
      const step=tiles?64:32;
      for(let j=0;j<h/step;j++)for(let i=-1;i<8;i++){
        const x=i*64+(j%2)*32,y=j*step;
        const v=248-((i+7)*(j+11)%13)*(tiles?3:1);
        c.fillStyle="rgb("+v+","+v+","+v+")";
        c.fillRect(x+1,y+1,62,step-2);
        c.fillStyle="#fff9";c.fillRect(x+2,y+2,60,tiles?4:1);
        if(tiles){
          c.fillStyle="#47182642";c.fillRect(x+1,y+54,62,9);
          c.fillStyle="#fff6";c.fillRect(x+2,y+49,60,5);
        }
      }
      if(!tiles){
        const wash=c.createLinearGradient(0,0,0,h);
        wash.addColorStop(0,"#59283266");wash.addColorStop(.15,"#59283200");
        wash.addColorStop(.73,"#59283200");wash.addColorStop(1,"#67241e55");
        c.fillStyle=wash;c.fillRect(0,0,w,h);
      }
    });
    return new T.MeshStandardMaterial({map,roughness:.72});
  }
  batch(cube(),masonry(true),roofs);
  batch(cube(),masonry(false),facades);
  batch(cube(),new T.MeshBasicMaterial({toneMapped:false}),lights);
  batch(new T.CylinderGeometry(.7,1,1,24),satin(),towers);
  batch(new T.ConeGeometry(1,1,16),satin(),caps);
  // Give each crown a sunny tip and a cool skirt on the same mesh.
  const crown=new T.IcosahedronGeometry(1,2);
  const points=crown.attributes.position;
  const colors=new T.BufferAttribute(new Float32Array(points.count*3),3);
  for(let i=0;i<points.count;i++){
    const t=(points.getY(i)+1)*.5;
    colors.setXYZ(i,.42+1.26*t,.56+.86*t,.82+.08*t);
  }
  crown.setAttribute("color",colors);
  const foliage=satin();
  foliage.vertexColors=true;
  batch(crown,foliage,trees).name="checkout-topiary";
  // Project the fields from above so the beds stay wide at the crest.
  // A winding farm lane crosses the furrows between the hedges.
  function paintFields(c,w,h,lane){
    const crops=lane?["#95be60","#eec35b","#71ae68","#bbd568","#e3a050"]:
      ["#96b955","#b7cc69","#e3b761","#79ad64","#78a750"];
    c.fillStyle="#81aa5d";c.fillRect(0,0,w,h);
    for(let row=0;row<6;row++)for(let col=0;col<6;col++){
      c.save();
      c.translate(col*218-35+(row%2)*87,row*185+80);
      c.rotate((col-row)*.031);
      c.fillStyle=crops[(col*3+row*2)%5];
      c.fillRect(-110,-94,220,188);
      c.fillStyle="#396e4538";
      if(lane||(row+col)%2){
        for(let i=-100;i<100;i+=18)c.fillRect(i,-94,7,187);
      }else{
        for(let i=-90;i<90;i+=21)c.fillRect(-110,i,220,9);
      }
      c.fillStyle="#fff8ad88";
      for(let j=0;j<61;j++)c.fillRect((j*67)%205-103,(j*j*17)%172-85,4,3);
      c.fillStyle="#547e48";c.fillRect(-110,82,220,12);
      c.fillStyle="#729947";
      for(let i=-110;i<110;i+=12){
        c.beginPath();c.arc(i,83,7+2*Math.cos(i),0,Math.PI*2);c.fill();
      }
      c.restore();
    }
    if(!lane)return;
    c.beginPath();
    for(let y=0;y<=h;y+=4)c.lineTo(w*.5+74*Math.sin(y*.009+1.5),y);
    c.strokeStyle="#81994a";c.lineWidth=36;c.stroke();
    c.strokeStyle="#f6da89";c.lineWidth=23;c.stroke();
  }
  const pasture=new T.SphereGeometry(1,32,20);
  const fieldPos=pasture.attributes.position;
  for(let i=0;i<fieldPos.count;i++){
    pasture.attributes.uv.setXY(i,.5+.5*fieldPos.getX(i),.5-.5*fieldPos.getZ(i));
  }
  for(const group of [hills,meadows]){
    const fields=canvas(1024,1024,(c,w,h)=>paintFields(c,w,h,group===hills));
    batch(pasture,new T.MeshStandardMaterial({map:fields}),group);
  }
  const sky=batch(cloudBank(),new T.MeshBasicMaterial({vertexColors:true,fog:false}),clouds);
  sky.name="checkout-clouds";
  const highClouds=batch(cloudBank(true),sky.material,wisps);
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,opacity:.78}),pads);
  const town={
    chimney,
    update(ms,animate){
      blades.rotation.z=.43+(animate?ms*.00018:0);
      sky.rotation.y=animate?ms*.000002:0;
      highClouds.rotation.y=sky.rotation.y*.36;
    }
  };
  // The two Lane 06 wings sit outside the chute.
  for(const side of [-1,1]){
    const x=side*12.87;
    part(props,identity,x,-5.05,-40,3.68,13.8,6.8,teal);
    part(props,identity,x,1.98,-40,3.79,.31,7,cream);
    part(props,identity,x,1.55,-36.57,3.66,.21,.13,gold);
    for(const z of [-36.58,-43.39]){
      part(props,identity,x,-3.91,z,2.87,9.64,.14,0x348479);
      part(props,identity,x,-3.91,z+.09*Math.sign(z+40),2.47,9.17,.14,teal);
      for(const y of [-.52,-7.32])
        part(props,identity,x,y,z+.2*Math.sign(z+40),.96,.96,.16,gold,Math.PI/4);
    }
    if(side<0&&stock?.terminal&&stock.scanner){
      // Face the till into the arena. The original sign post stays behind it.
      stock.terminal(x-.53,3.205,-38.16,2.16,2.14,1.57,0);
      stock.scanner(x+1.15,2.495,-38.13,.87,.72,2.28,0);
      part(props,identity,x+1.15,2.16,-37.71,.96,.05,1.68,slate);
      part(props,identity,x+1.15,2.17,-37.98,.96,.1,1.16,slate);
      // Restore the thin steel drawer lost to mesh reduction. Its handle
      // and indicator use the same rounded trim batch.
      part(props,identity,x-.53,2.36,-38.16,2.19,.45,1.61,slate);
      part(props,identity,x-.53,2.36,-37.34,2.09,.34,.06,red);
      part(props,identity,x-.53,2.39,-37.29,.72,.09,.07,gold);
      part(props,identity,x-1.34,2.39,-37.30,.13,.05,.06,0x84f8cb);
      // A separate display leaves the main register's animated total intact.
      const display=canvas(384,248,(c,w,h)=>{
        c.fillStyle="#092d32";c.fillRect(0,0,w,h);
        c.fillStyle="#147268";c.fillRect(0,0,w,64);
        c.font="bold 32px monospace";c.fillStyle="#fff6cf";
        c.fillText("LANE 06",20,42);c.fillText("OPEN",w-102,42);
        c.textAlign="center";c.font="bold 53px monospace";
        c.fillStyle="#a7ffdf";c.fillText("SCAN ITEM",w/2,142);
        for(let i=0;i<45;i++)c.fillRect(36+i*7,178,1+i*3%5,42);
      });
      const screen=[];
      part(screen,identity,x-.53,3.75,-37.393,1.30,.84,1,0xffffff);
      batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:display,toneMapped:false}),screen);
    }else for(let j=0;j<3;j++){
      const u=x+(j-1)*1.03,t=1.4+((j+side+2)%3)*.53;
      const tint=colors[(j+3+side)%5];
      if(side<0){
        part(props,identity,u,2.14+t/2,-38.14,.96,t,1.16,tint);
        part(props,identity,u,2.14+t/2,-37.54,.72,.65,.055,cream);
        part(props,identity,u,2.14+t/2,-37.49,.46,.13,.06,red);
        part(props,identity,u,2.2+t,-38.14,.91,.14,1.09,gold);
      }else{
        // Porcelain milk bottles echo the display across the tracks.
        part(posts,identity,u,1.94+t/2,-38.14,.48,t-.4,.48,cream);
        part(leaves,identity,u,1.74+t,-38.14,.48,.32,.48,cream);
        part(posts,identity,u,1.99+t,-38.14,.27,.36,.27,cream);
        part(posts,identity,u,2.18+t,-38.14,.33,.14,.33,j%2?red:copper);
        part(posts,identity,u,1.93+t/2,-38.14,.49,.49,.49,j%2?red:copper);
      }
    }
    part(props,identity,x,5.04,-40,.21,6,.2,gold);
    part(props,identity,x,7.03,-40,3.37,3.04,.38,red);
    part(props,identity,x,7.03,-39.79,3.14,2.81,.09,cream);
  }
  const laneSign=canvas(256,224,(c,w,h)=>{
    c.fillStyle="#1b5959";c.fillRect(0,0,w,h);
    c.fillStyle="#ffde94";c.font="bold 34px Georgia";c.textAlign="center";c.fillText("LANE",128,47);
    c.font="bold 168px Georgia";c.fillText("06",128,191);
  });
  const signs=[];
  for(const x of [-12.87,12.87])part(signs,identity,x,7.03,-39.72,2.94,2.62,1,0xffffff);
  identity.rotation.y=Math.PI;
  identity.updateMatrix();
  for(const x of [-12.87,12.87])part(signs,identity,x,7.03,40.21,2.94,2.62,1,0xffffff);
  batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:laneSign}),signs);
  batch(new T.CylinderGeometry(1,1,1,12),satin(),posts);
  batch(new T.SphereGeometry(1,8,6),satin(),leaves);
  batch(new RoundedBoxGeometry(1,1,1,1,.05),satin(),props);
  return town;
}

// Open bag with inset gussets, reinforced rim and two paper handles.
export function foldedBag(){
  const positions=[],uv=[];
  function panel(a,b,c,d){
    positions.push(...a,...b,...c,...a,...c,...d);
    uv.push(0,0,1,0,1,1,0,0,1,1,0,1);
  }
  for(const side of [-1,1]){
    const z=side*.29;
    panel([-.46,-.5,z],[.46,-.5,z],[.5,.5,z],[-.5,.5,z]);
    panel([-.5,.5,z],[.5,.5,z],[.5,.44,z*1.06],[-.5,.44,z*1.06]);
    for(const x of [-1,1]){
      panel([x*.46,-.5,z],[x*.34,-.5,0],[x*.4,.5,0],[x*.5,.5,z]);
    }
    for(let j=0;j<10;j++){
      const a=j*Math.PI/10,b=a+Math.PI/10;
      const at=(angle,r)=>[r*Math.cos(angle),.48+r*Math.sin(angle),z*1.02];
      panel(at(a,.23),at(b,.23),at(b,.29),at(a,.29));
    }
  }
  panel([-.46,-.5,-.29],[.46,-.5,-.29],[.46,-.5,.29],[-.46,-.5,.29]);
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  return geo;
}
