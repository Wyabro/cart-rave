// Scene 1. The stage lives for one opening. The shared Cup director owns
// elapsed time, subtitles, sound, input, skipping and the player's real cart.
import * as T from "three";
import { publicUrl } from "../utils/publicUrl.js";
import { makeCupStageKit } from "./cupDock.js";

const { smoothstep: ease } = T.MathUtils;
const ink = 0x182138, teal = 0x17797c, gold = 0xffb72b, ivory = 0xffedc0;
const filmUrl = name => publicUrl("cinematics/" + name);

function tapePlayer(canvas, reduced) {
  // Never stall the game waiting for a media event. Keep the corresponding
  // card visible on a slow decode, unsupported codec or reduced-motion cut.
  const panel = document.createElement("div");
  panel.className = "cs-tape";
  panel.hidden = true;
  panel.setAttribute("aria-hidden","true");
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  if (!reduced) video.src = filmUrl("orientation.mp4");
  const card = document.createElement("img");
  card.alt = "";
  panel.append(card,video);
  canvas.after(panel);
  let current = "", requested = false;
  function pause(hidden) {
    if (hidden) {
      video.pause();
      requested = false;
    }
  }
  return {
    pause,
    render(shot,t) {
      if (shot.tape == null) {
        if (!panel.hidden) {
          pause(true);
          panel.hidden = true;
        }
        return false;
      }
      if (current !== shot.id) {
        current = shot.id;
        card.src = filmUrl(current+".webp");
        panel.hidden = false;
      }
      const position = shot.tape+t;
      if (!reduced && !video.error && video.readyState >= 1) {
        if (!video.seeking && Math.abs(video.currentTime-position) > .22) video.currentTime = position;
        if (!requested) {
          requested = true;
          video.play().catch(() => {});
        }
      }
      video.hidden = video.paused || video.seeking || video.readyState < 2 || !!video.error;
      return true;
    },
    dispose() {
      pause(true);
      video.removeAttribute("src");
      if (!reduced) video.load();
      panel.remove();
    },
  };
}

function printTexture(w,h,draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function picture(parent,map,x,y,z,w,h) {
  const mesh = new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

// The brochure and the exit share a horizon. Keep this composition for
// the return to Sundial Station at the end of the campaign.
function sundialCard(brochure) {
  return printTexture(1440,900,c => {
    const sky = c.createLinearGradient(0,0,0,900);
    ["#38216b","#c04b8b","#ff8264","#ffda79","#d85364","#572457"].forEach((k,i)=>sky.addColorStop(i/5,k));
    c.fillStyle=sky;
    c.fillRect(0,0,1440,900);
    const glow=c.createRadialGradient(720,450,70,720,450,430);
    glow.addColorStop(0,"#fff5a9");glow.addColorStop(1,"#ff9a4a00");
    c.fillStyle=glow;c.fillRect(0,0,1440,900);
    c.fillStyle="#fffad2";c.beginPath();c.arc(720,445,110,0,Math.PI*2);c.fill();
    for(let i=0;i<20;i++){
      c.fillStyle="#ffcfad72";
      c.fillRect((i*283)%1440,172+(i*113)%300,44+(i*41)%224,3+i%6);
    }
    c.fillStyle="#5b3974";c.fillRect(0,525,1440,375);
    for(let i=0;i<550;i++){
      const x=(i*367)%1440,y=525+(i*i*7)%375;
      c.fillStyle=Math.abs(x-685)<110+50*Math.sin(i)?"#ffd276":"#e56b824d";
      c.fillRect(x,y,22+i%64,3+i%6);
    }
    c.fillStyle="#39214f";c.fillRect(945,496,500,26);
    for(let i=0;i<9;i++) c.fillRect(958+i*60,464,11,122);
    c.fillRect(948,461,492,6);
    for(let i=0;i<6;i++){
      c.fillStyle=i%2?"#fb4b42":"#fff1bc";c.beginPath();
      c.moveTo(337,370);c.lineTo(112+i*75,471);c.lineTo(187+i*75,471);c.fill();
      c.beginPath();c.arc(149.5+i*75,470,37.5,0,Math.PI);c.fill();
    }
    c.fillStyle="#462051";c.fillRect(331,483,12,218);
    c.beginPath();c.ellipse(0,850,710,185,0,0,Math.PI*2);c.fill();
    if (brochure) {
      c.strokeStyle="#fff6d8";c.lineWidth=48;c.strokeRect(0,0,1440,900);
      c.textAlign="center";c.fillStyle="#fff6d8";
      c.font="italic 1000 123px Arial Black, Arial";c.fillText("SUNDIAL STATION",720,180,1280);
      c.font="bold 49px Arial";c.fillText("G E T   A W A Y   F R O M   I T   A L L",720,260);
      c.fillStyle="#ffbd4b";c.fillRect(604,760,728,72);
      c.fillStyle="#35204b";c.font="bold 39px Arial";c.fillText("EMPLOYEE TRAVEL GUIDE",968,810);
    }
  });
}

function entrance(root,kit) {
  const { box, sign } = kit;
  picture(root,sundialCard(false),0,2.05,-9,18,11.25);
  const leaves = [];
  for(const side of [-1,1]){
    const leaf = new T.Group();
    root.add(leaf);
    leaves.push(leaf);
    box(leaf,teal,0,2.8,0,4,5.6,.14);
    box(leaf,ink,0,3.4,.09,3.65,3.9,.1);
    box(leaf,0x25405b,0,3.4,.16,3.48,3.72,.07);
    for(const y of [1.52,1.65]) box(leaf,gold,0,y,.23,3.62,.05,.03,0,true);
    sign(leaf,0,3,.24,1.44,.43,["AUTOMATIC"],"#ffbd2c","#202244");
    box(root,0x32274c,side*9,3,-4.5,10,6,.8);
    box(root,ink,side*4,3,-4, .22,6,.3);
    box(root,0xffdb93,side*4,3,-3.83,.04,5.7,.04,0,true);
    for(let i=0;i<3;i++){
      const x=side*(4.7+i*.85);
      box(root,ink,x,.67,-2.2,.29,1.34,.29,.08);
      box(root,gold,x,1.31,-2.2,.31,.21,.31,.055);
    }
  }
  box(root,ink,0,6.5,-4,18,2,.5);
  sign(root,0,5.95,-3.73,3.4,.68,["EXIT   ›"],"#11685c","#fffce1");
  const beam = picture(root,printTexture(256,256,c=>{
    const g=c.createLinearGradient(0,0,0,256);
    g.addColorStop(0,"#ffd974");g.addColorStop(1,"#ff863300");
    c.fillStyle=g;c.fillRect(0,0,256,256);
  }),0,.009,1,8,10);
  beam.material.transparent=true;
  beam.material.blending=T.AdditiveBlending;
  beam.material.depthWrite=false;
  beam.rotation.x=-Math.PI/2;
  return amount=>{
    leaves.forEach((leaf,i)=>leaf.position.set((i?1:-1)*(2+4*amount),0,-4));
    beam.scale.x=Math.max(.001,amount);
    beam.material.opacity=amount*.63;
  };
}

function kiosk(room,kit) {
  const {box,sign,disk}=kit;
  box(room,0x296169,0,3,-3.5,24,9,.3);
  for(let i=-10;i<=10;i++) {
    box(room,0x183b4b,i,2.9,-3.33,.014,8,.02);
    box(room,0xbacbba,i,.6,-3.22,.99,1.2,.18);
  }
  box(room,gold,0,1.32,-3.23,24,.12,.15);
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const x=side*(4.2+1.22*i);
      box(room,ink,x,2,-2.6,1.22,4,1.27,.04);
      box(room,i%2?0x397886:0x478890,x,2,-1.951,1.15,3.88,.05,.02);
      for(let j=0;j<5;j++)box(room,ink,x,3.6-j*.08,-1.91,.66,.034,.032);
      box(room,ivory,x,2.94,-1.91,.42,.14,.03);
      box(room,ink,x+.34,1.83,-1.87,.11,.39,.1,.024);
    }
    box(room,ink,side*3.32,2.78,-3.1,.17,5.56,.26);
    box(room,0xffedc4,side*3.32,2.78,-2.94,.07,5.33,.03,0,true);
  }
  // Tube TV, twin dials and cartridge deck.
  box(room,ink,0,1.36,-2,3.56,2.72,2,.12);
  box(room,0x594962,0,3.91,-2,3.95,2.5,2.25,.16);
  box(room,ink,-.21,3.91,-.87,3.12,2.32,.24,.1);
  const loader=new T.TextureLoader();
  function still(name){
    const map=loader.load(filmUrl(name+".webp"));
    map.colorSpace=T.SRGBColorSpace;
    return map;
  }
  const monitor=picture(room,still("offer"),-.21,3.91,-.73,2.85,2.14);
  picture(room,still("portrait"),-2.44,3.72,-3.13,1.46,1.1);
  for (const y of [4.69,4.15]) {
    disk(room,ink,1.58,y,-.84,.206,.12);
    disk(room,ivory,1.58,y,-.76,.16,.054);
    box(room,ink,1.58,y,-.724,.03,.26,.02).rotation.z=.38;
  }
  for(let i=0;i<8;i++)box(room,ink,1.58,3.64-i*.09,-.83,.42,.036,.12);
  box(room,0x6c7d90,0,2.35,-.965,3.38,.51,.25,.054);
  box(room,0x090e1c,0,2.36,-.82,2.54,.23,.1);
  const tape=new T.Group();
  room.add(tape);
  box(tape,ink,0,0,0,2.42,.19,1.38,.018);
  sign(tape,0,0,.7,2.26,.166,["STAFF TRAINING    •    APR 1997"],"#fff4cd","#131439");
  box(tape,0xc74434,.96,0,.724,.17,.14,.01);
  sign(room,0,1.65,-.972,2.84,.4,["EMPLOYEE SERVICES"],"#ffc735");
  box(room,0x070918,0,1.29,-.91,2.58,.14,.24,.034);
  for(let i=0;i<3;i++) disk(room,i?teal:gold,1.35+i*.103,2.35,-.812,.035,.08,true);
  return {tape,monitor};
}

// Keep the header at the slot and expose each line as the paper advances.
function receipt(parent) {
  const paper = printTexture(840,960,()=>{});
  const slip = picture(parent,paper,0,.61,-.756,1.12,1.28);
  function print(employee) {
    const c = paper.image.getContext("2d");
    c.fillStyle="#fff2cf";c.fillRect(0,0,840,960);
    c.textAlign="center";c.fillStyle="#181735";
    c.font="900 68px Arial";c.fillText("CART CLASH",420,100);
    c.font="bold 40px Courier New";c.fillText("EMPLOYEE PERFORMANCE REVIEW",420,161);
    const rule="----------------------------";
    c.fillText(rule,420,210);
    c.font="900 62px Arial";c.fillText(employee,420,293,750);
    c.font="bold 46px Courier New";
    for(const [i,line] of ["CONDITION     ACCEPTABLE","PERFORMANCE SATISFACTORY","ATTITUDE    SATISFACTORY"].entries()){
      c.fillText(line,420,395+i*72,765);
    }
    c.fillText(rule,420,617);
    c.fillStyle="#bb263e";c.fillRect(30,642,780,99);
    c.fillStyle="#fff3cf";c.font="900 57px Arial";
    c.fillText("SCHEDULED FOR RECYCLING",420,710,750);
    c.fillStyle="#171630";c.font="bold 44px Courier New";c.fillText("THANK YOU FOR YOUR SERVICE.",420,843,780);
    for(let i=0;i<84;i++) c.fillRect(76+8*i,884,2+(i*i%5),42);
    paper.needsUpdate=true;
  }
  const feed=[0,224,325,419,490,631,766,960];
  return (shot,t)=>{
    const {id}=shot;
    slip.visible=id==="review"||id==="notice"||(id==="thanks"&&t<2.6);
    if(!slip.visible)return;
    if(shot.employee && !paper.userData.printed) {
      print(shot.employee);
      paper.userData.printed=true;
    }
    const row=id==="review"?Math.min(4,Math.floor(t/1.45)):id==="notice"?5:6;
    const progress=ease(t-(id==="review"?row*1.45:0),0,.36);
    const height=T.MathUtils.lerp(feed[row],feed[row+1],progress)/960;
    slip.scale.y=height;
    slip.position.y=1.25-.64*height;
    paper.repeat.y=height;
    paper.offset.y=1-height;
  };
}

// Only the customer has a hand. The cuff and sleeve leave the frame with
// the cart, while the camera stays on the doors.
function customer(lobby, {box}) {
  const hand=new T.Group();
  lobby.add(hand);
  const glove=0xffdb87;
  box(hand,0x29456d,0,.72,1.23,.56,.58,2.03,.13).rotation.x=-.46;
  box(hand,0xedd8ae,0,.317,.398,.54,.52,.21,.06).rotation.x=-.46;
  box(hand,glove,0,.163,.101,.51,.27,.54,.127);
  for(let i=0;i<4;i++) box(hand,glove,i*.12-.18,.051,-.114,.12,.36,.18,.057);
  box(hand,glove,.21,.014,.17,.17,.23,.3,.081).rotation.z=.38;
  hand.rotation.y=-.19;
  return hand;
}

export function createOpeningStage(canvas,{reducedMotion,steady}) {
  const kit=makeCupStageKit();
  const {box,sign,disk}=kit;
  const root=new T.Group(), lobby=new T.Group(), room=new T.Group();
  root.add(lobby,room);
  const doors=entrance(lobby,kit);
  const hand=customer(lobby,kit);
  const {tape,monitor}=kiosk(room,kit);
  const print=receipt(room);
  const film=tapePlayer(canvas,reducedMotion);
  const brochure=picture(root,sundialCard(true),0,.028,0,1.12,.7);
  const floor=printTexture(512,512,c=>{
    c.fillStyle="#59475e";c.fillRect(0,0,512,512);
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      c.fillStyle=(i+j)%2?"#807389":"#736580";
      c.fillRect(128*i+2,128*j+2,124,124);
      c.fillStyle="#ffffff21";c.fillRect(128*i+3,128*j+2,123,2);
    }
  });
  floor.wrapS=floor.wrapT=T.RepeatWrapping;
  floor.repeat.set(6,5);
  const tile=picture(root,floor,0,0,5,24,20);
  tile.rotation.x=-Math.PI/2;
  tile.material.color.set(0x907b96);
  const plate=disk(room,ink,-.45,.049,1,.76,.098);
  plate.rotation.x=0;
  const button=disk(room,gold,-.45,.15,1,.66,.13,true);
  button.rotation.x=0;
  const label=sign(room,-.45,.01,2.06,1.97,.47,["REGISTER"],"#ffd131");
  label.rotation.x=-Math.PI/2;
  const title=new T.Group();
  room.add(title);
  sign(title,0,2,1,4.6,.71,["REGISTRATION CONFIRMED"],"#46efbf");
  sign(title,0,.99,1,6.1,1.02,["CART CLASH    /    SHIFT CUPS"],"#ffca31");

  return {
    root,
    pause:film.pause,
    render(shot,t,q,player,frame,{world,key,rim,fill}){
      if(film.render(shot,t))return true;
      const {id}=shot;
      const outside=id==="sunset"||id==="brochure"||id==="doors";
      room.visible=!outside;
      lobby.visible=outside;
      world.fog=null;
      key.color.set(outside?0xffba78:0xffefcc);
      rim.color.set(outside?0xff6825:0x38cfdc);
      rim.position.set(-1,3,-2.8);
      rim.intensity=outside?85:32;
      fill.position.set(3,3,4);
      fill.intensity=outside?22:36;
      brochure.visible=outside||id==="choice"||id==="register";
      brochure.rotation.set(-Math.PI/2,0,.14);
      title.visible=id==="confirmed";
      print(shot,t);
      monitor.visible=id==="choice"||id==="register"||id==="confirmed";
      plate.visible=button.visible=label.visible=monitor.visible;
      tape.position.set(0,2.36,-1.52+(id==="cassette" ? .9*(1-ease(t,.45,1.25)) : 0));
      if(outside){
        const pull=id==="doors"?ease(t,.49,1.68):0;
        hand.visible=id==="doors";
        const reach=1-ease(t,0,.38);
        hand.position.set(-.59,1.88+.65*reach,2.08+4*pull+.91*reach);
        const open=id==="sunset"?ease(t,.5,3):id==="doors"?1-ease(t,1,2.5):1;
        doors(open);
        const wind=id==="sunset"?ease(t,3,5):1;
        const z=1.15+pull*4;
        player.pose(-.77,z,Math.PI-.19,.79,"idle",pull>0&&pull<1 ? -4 : 0,0);
        brochure.position.set(3.6-3.64*wind,.036+.21*Math.sin(wind*Math.PI)+.21*pull,-3.1+3.21*wind+4.25*pull);
        brochure.rotation.z+=.63*(1-wind);
        if(id==="brochure"){
          player.hub.visible=false;
          const tilt=steady?0:ease(t,3.25,5.3);
          frame(.06+tilt*1.4,1.47+.55*tilt,.48+tilt*1.73,0,.02+tilt*2,.1-tilt*8);
        }else if(id==="doors"){
          frame(2.65,1.36,5.22,-.52,1.26,-.93);
        }else frame(2.69-q*.85,.86+q*.83,6.36-q*.62,-.13,1.36,-2.5);
      }else if(id==="cassette"){
        frame(.12,2.61,1.23-.43*q,0,2.33,-.83);
      }else if(id==="review"||id==="notice"||(id==="thanks"&&t<2.6)){
        frame(0,.69,1.62-.1*q,0,.63,-.76);
      }else if(id==="alone"||id==="thanks"){
        const leave=id==="alone"?ease(t,2,3.34)-ease(t,3.34,4):0;
        const droop=id==="alone"?ease(t,0,2)-ease(t,3.34,4):ease(t,2.65,3.4);
        player.pose(-.3*leave,1.9+.15*leave,.1-.68*leave,.8,"loss",0,.115*droop);
        frame(.15,1.39,6.82-.48*q,0,1.21,1.9);
      }else if(id==="choice"||id==="register"){
        const drive=id==="register"?ease(t,1.5,3):0;
        const x=1.91-drive*1.75;
        const glance=id==="choice"?ease(t,.6,2.2)-ease(t,3.3,5):0;
        player.pose(x,1,-1.42+.36*glance,.76,"idle",drive>0&&drive<1?1.37:0,.09*glance);
        brochure.position.set(x-.15,.28,1.49);
        button.position.y=.15-.1*ease(drive,.62,.83);
        if(id==="choice")frame(3.6-q*2,2.3,9.9-q*1.25,.67,2.28,-.38);
        else frame(1.41-q,1.42,4.97,-.16,.68,1.13);
      }else{
        tape.position.z+=.89*ease(t,2.4,2.86);
        frame(0,1.5,7.5-.24*q,0,1.5,1);
      }
      return false;
    },
    dispose(){
      film.dispose();
      const resources=new Set();
      root.traverse(obj=>{
        if(!obj.isMesh)return;
        resources.add(obj.geometry);
        resources.add(obj.material);
        if(obj.material.map)resources.add(obj.material.map);
      });
      for(const item of resources)item.dispose();
    },
  };
}
