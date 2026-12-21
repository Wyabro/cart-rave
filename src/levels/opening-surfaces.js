import { publicUrl } from "../utils/publicUrl.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { receipt, sign, studio, sundial, surface, title } from "./opening-prints.js";

// Material pass for the review stage. All resources belong to this preview.
export async function createSurfaces(employee,finished=false){
  const assets=new Set(), stock=new Map();
  const own=o=>{assets.add(o);return o;};
  const cube=own(new T.BoxGeometry()), drum=own(new T.CylinderGeometry(.5,.5,1,48));
  const plane=own(new T.PlaneGeometry());
  const rounds=new Map();
  function soft(r,m,x,y,z,w,h,d,rad=.04){
    const id=[w,h,d,rad].join("/");
    if(!rounds.has(id))rounds.set(id,own(new RoundedBoxGeometry(w,h,d,2,rad)));
    return make(r,rounds.get(id),m,[x,y,z],[1,1,1]);
  }
  const loader=new T.TextureLoader();
  let env;
  function texture(w,h,draw){
    const canvas=Object.assign(document.createElement("canvas"),{width:w,height:h});
    draw(canvas.getContext("2d"));
    const map=own(new T.CanvasTexture(canvas));
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=8;
    return map;
  }
  function print(map){
    // Printed sRGB art has its own white point. Grade the room around it.
    return own(new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:!finished,fog:!finished}));
  }
  function key(name,w,h,draw){
    if(!stock.has(name))stock.set(name,print(texture(w,h,draw)));
    return stock.get(name);
  }
  const slip=key("paper",1120,1190,c=>receipt(c,employee));
  const cover=key("travel",1440,900,c=>sundial(c,true));
  const beach=key("sky",1440,900,c=>sundial(c,false));
  const backdrop=key("studio",1440,900,studio);
  // Extend the sky beyond the wide shot without moving the sun or clouds.
  if(finished)backdrop.map.repeat.y=9.5/9;
  const approved=key("confirmed",1200,900,c=>title(c,true));
  const [offer,portrait,orientation]=await Promise.all(["offer","portrait","orientation"].map(async name=>{
    const map=own(await loader.loadAsync(publicUrl("cinematics/"+name+".webp")));
    map.colorSpace=T.SRGBColorSpace;
    return print(map);
  }));
  const paints={};
  for(const kind of ["tile","steel","paint"]){
    const map=texture(768,768,c=>surface(c,kind));
    map.wrapS=map.wrapT=T.RepeatWrapping;
    if(kind==="tile")map.repeat.set(4.5,4.5);
    if(kind==="steel")map.repeat.set(2,2);
    paints[kind]=map;
  }
  function coat(color,kind="paint",rough=.57,metal=.11){
    const map=paints[kind];
    return own(new T.MeshStandardMaterial({map,color,roughness:rough,roughnessMap:map,
      metalness:metal,bumpMap:map,bumpScale:kind==="tile" ? .012 : .002}));
  }
  const tile=coat(0xe2d4d0,"tile",.46),plate=coat(0x8c99aa,"steel",.58,.65);
  const steel=coat(0xd5dcda,"steel",.43,.6), coal=coat(0x262337), rubber=coat(0x171624,"paint",.98,0);
  const teal=coat(0x22606a), blue=coat(0x478398), yellow=coat(0xffb233), rust=coat(0xe76032);
  const bone=coat(0xffeccc), plastic=coat(0x52485e), denim=coat(0x324367), gold=coat(0xffbe21,"steel",.3,.32);
  const paint=coat(0x58678d,"tile",.48);
  const make=(root,g,m,p,size)=>{
    const o=new T.Mesh(g,m);
    o.position.fromArray(p);o.scale.fromArray(size);root.add(o);
    return o;
  };
  function box(r,m,x,y,z,w,h,d){return make(r,cube,m,[x,y,z],[w,h,d]);}
  function disk(r,m,x,y,z,d,h,zAxis=false){
    const o=make(r,drum,m,[x,y,z],[d,h,d]);
    if(zAxis)o.rotation.x=Math.PI/2;
    return o;
  }
  function pic(r,m,x,y,z,w,h,flat=false){
    const o=make(r,plane,m,[x,y,z],[w,h,1]);
    if(flat)o.rotation.x=-Math.PI/2;
    return o;
  }
  function label(text,bg="#ffbe34",fg="#1a1730",h=212){
    return key(text+bg+h,1024,h,c=>sign(c,text,bg,fg));
  }
  function entrance(r,s,group,proxy){
    pic(r,beach,0,1.86,-10,18,11.25);
    for(const k of [-1,1]){
      const x=k*(1.75+3.5*s.aperture);
      box(r,teal,k*7.5,3,-4.3,8,6,.4);
      box(r,plate,k*3.58,2.75,-4,.19,5.5,.4);
      box(r,coal,x,2.76,-3.87,3.5,5.52,.12);
      box(r,blue,x,3.31,-3.79,3.25,3.76,.065);
      box(r,teal,x,.78,-3.79,3.26,1.15,.064);
      for(const y of [1.43,1.52])box(r,yellow,x,y,-3.73,3.4,.044,.034);
      pic(r,label("AUTOMATIC"),x,2.41,-3.72,1.62,.36);
      for(const dx of [3.94,4.78,5.62]){
        disk(r,coal,k*dx,.68,-2.7,.28,1.36);
        disk(r,yellow,k*dx,1.21,-2.7,.29,.18);
        disk(r,plate,k*dx,.06,-2.7,.44,.12);
      }
    }
    box(r,steel,0,.014,-3.97,7,.025,.56);
    for(let i=0;i<5;i++)box(r,coal,0,.032,-4.18+.1*i,7,.014,.02);
    proxy(r,s.position,s.yaw);
    if(s.t>=11){
      const cuff=group(r,[s.position[0]+.35,2.03+.8*(1-s.reach),s.position[2]+.9+1.43*(1-s.reach)]);
      soft(cuff,bone,0,.064,.06,.47,.21,.46,.104);
      for(let i=0;i<4;i++)soft(cuff,bone,i*.115-.17,-.06,-.119,.098,.29,.152);
      soft(cuff,bone,.17,-.073,.197,.13,.24,.15);
      soft(cuff,yellow,0,.19,.29,.5,.42,.19).rotation.x=-.49;
      soft(cuff,denim,0,.97,1.77,.45,.39,3.31,.126).rotation.x=-.49;
    }
    const card=group(r,s.brochure);
    card.rotation.x=s.flutter;
    box(card,bone,0,0,0,1.12,.018,.7);
    pic(card,cover,0,.011,0,1.12,.7,true);
  }

  function printer(r,feed){
    // The leading edge travels up the guides. Only the strip above the
    // roller is visible, with a constant distance between printed lines.
    const slot=.48, advance=.179*feed, radius=.05;
    soft(r,coal,-1.5,1.09,-2.461,1.33,1.37,.068);
    for(const x of [-2.11,-.89]){
      soft(r,steel,x,1.1,-2.414,.064,1.31,.045,.01);
      box(r,rubber,x,1.1,-2.39,.017,1.26,.006);
    }
    soft(r,steel,-1.5,.353,-2.46,1.69,.205,.186);
    soft(r,rubber,-1.5,.419,-2.397,1.45,.128,.098);
    if(advance>0){
      slip.map.repeat.y=feed/7;
      slip.map.offset.y=1-feed/7;
      pic(r,slip,-1.5,slot+advance/2,-2.415,1.18,advance);
    }
    // Pinch the paper against the back plate. Drive roller rotation from
    // paper travel so direct seeks and normal playback match.
    const roller=new T.Group();
    roller.position.set(-1.5,slot-radius,-2.415+radius);
    roller.rotation.x=advance/radius;
    r.add(roller);
    disk(roller,coal,0,0,0,radius*2,1.35).rotation.z=Math.PI/2;
    for(const x of [-.658,.658]){
      disk(roller,steel,x,0,0,.108,.055).rotation.z=Math.PI/2;
      box(roller,yellow,x,0,.054,.049,.018,.004);
    }
  }
  function staff(r,s,group,proxy){
    for(const k of [-1,1]){
      box(r,teal,0,2.78,k>0?6.18:-4.45,13,5.56,.14);
      box(r,teal,6.12*k,2.78,.89,.18,5.56,10.5);
      // Fly the removable bank behind the register camera out of this shot.
      if(k>0 && s.beat.id==="register")continue;
      const row=group(r,[0,0,k>0?5.52:-3.81],k>0?Math.PI:0);
      for(let i=0;i<9;i++){
        const x=-5.2+1.25*i;
        if(k<0 && x<=.6 && x>=-3.6)continue;
        box(row,coal,x,2,0,1.24,4,1.09);
        box(row,i%3===0?teal:blue,x,2,.55,1.19,3.87,.06);
        for(let j=0;j<5;j++){
          box(row,coal,x,3.61-j*.092,.586,.69,.043,.016);
          box(row,plate,x,3.64-j*.092,.61,.695,.019,.044);
        }
        box(row,coal,x+.39,1.76,.61,.122,.43,.1);
        box(row,steel,x+.39,1.78,.67,.084,.26,.1);
        box(row,plate,x,2.58,.603,.51,.24,.047);
        pic(row,label("C  "+(21+i),"#efe4bb","#24223b",428),x,2.58,.631,.448,.182);
        for(const y of [.57,3.12])box(row,plate,x-.56,y,.596,.064,.27,.055);
      }
    }
    const door=group(r,[-5.96,1.85,.86],Math.PI/2);
    box(door,coal,0,0,0,2.82,3.76,.16);
    box(door,blue,0,0,.1,2.65,3.6,.1);
    box(door,plate,0,-.33,.19,2.4,.22,.09);
    pic(door,label("BREAK ROOM"),0,.78,.16,1.97,.42);
    const poster=group(r,[5.984,1.99,1.73],-Math.PI/2);
    poster.scale.setScalar(.83);
    box(poster,coal,0,0,0,2.48,2.31,.092);
    box(poster,bone,0,0,.05,2.4,2.24,.026);
    pic(poster,portrait,0,.21,.073,2.26,1.695);
    pic(poster,label("ONE TEAM   •   ONE FAMILY","#20465c","#fff2cb",175),0,-.879,.073,2.26,.364);
    for(let i=0;i<4;i++)box(poster,plate,i%2?1.046:-1.046,i<2?1:-1,.086,.11,.065,.021);
    // CRT, cassette deck and service printer share the same pedestal.
    soft(r,plastic,-1.5,1.16,-3.4,3.59,2.32,1.61);
    soft(r,plate,-1.5,1.03,-2.59,3.43,1.89,.05);
    box(r,coal,-1.5,1,-2.55,2.91,1.93,.05);
    box(r,plastic,-1.5,.96,-2.517,2.82,1.8,.032);
    for(const x of [-2.81,-.19])for(const y of [.18,1.74]){
      disk(r,steel,x,y,-2.48,.059,.041,true);
      box(r,coal,x,y,-2.454,.043,.009,.009).rotation.z=x;
    }
    soft(r,coal,-1.5,3.64,-3.43,3.88,2.66,1.71);
    box(r,plastic,-1.5,3.64,-2.58,3.77,2.54,.085);
    box(r,rubber,-1.5,3.65,-2.515,3.19,2.41,.14);
    pic(r,s.t>=72?approved:s.t>=62?offer:s.t>=35?portrait:orientation,-1.5,3.65,-2.436,3.02,2.265);
    for(const y of [4.35,3.79]){
      disk(r,coal,.21,y,-2.54,.33,.12,true);
      disk(r,steel,.21,y,-2.47,.246,.11,true);
      box(r,coal,.21,y,-2.403,.025,.19,.03).rotation.z=y;
    }
    for(let i=0;i<10;i++)box(r,coal,.21,3.4-i*.076,-2.5,.272,.032,.091);
    box(r,rubber,-1.5,2.14,-2.54,2.49,.22,.2);
    printer(r,s.feed);
    pic(r,label("EMPLOYEE SERVICES"),-1.5,1.935,-2.396,1.53,.165);
    for(let i=0;i<3;i++)box(r,i===0?yellow:coal,-.13+i*.107,2.15,-2.48,.084,.095,.158);
    if(s.cassette>0){
      const z=-2.02-1.21*(1-s.cassette);
      box(r,rubber,-1.5,2.14,z,2.34,.154,1.21);
      pic(r,label("STAFF TRAINING   •   APR 1997","#fff0c8","#17142a",101),-1.5,2.14,z+.608,1.84,.132);
      box(r,rust,-.49,2.14,z+.609,.118,.107,.01);
      for(const x of [-2.23,-.77])disk(r,steel,x,2.22,z,.44,.009);
    }
    disk(r,rubber,-.78,.012,1.733,1.41,.026);
    disk(r,s.pressed?teal:yellow,s.button[0],s.button[1]+.034*s.press,s.button[2],1.26,.12-.1*s.press);
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16;
      box(r,i%2?coal:yellow,-.78+.673*Math.sin(a),.03,1.733+.673*Math.cos(a),.077,.018,.05).rotation.set(.73,a,0,"YXZ");
    }
    pic(r,label("REGISTER"),-.78,.013,2.627,1.72,.373,true).rotation.z=-.32;
    proxy(r,s.position,s.yaw);
    // Fold the leaflet across the rail between the two caster mounts.
    const rack=group(r,s.position,s.yaw);
    box(rack,plate,.535,.553,-.015,.22,.045,.52);
    const fold=group(rack,[.746,.493,-.018],Math.PI/2);
    fold.rotation.order="YXZ";
    fold.rotation.x=.49;
    box(fold,bone,0,0,0,.487,.014,.33);
    pic(fold,cover,0,.009,0,.487,.33,true);
  }

  function tape(r,s,group,proxy){
    if(s.beat.id==="offer"){
      const ad=key("ad",1200,900,c=>{
        const g=c.createLinearGradient(0,0,0,900);
        g.addColorStop(0,"#111448");g.addColorStop(1,"#b1418c");
        c.fillStyle=g;c.fillRect(0,0,1200,900);
        c.fillStyle="#fff2a1";
        for(let i=0;i<132;i++)c.fillRect(i*79%1200,i*i*113%900,4,4);
        c.fillStyle="#ef395f";c.beginPath();
        for(let i=0;i<36;i++){
          const a=i*Math.PI/18,d=i%2?155:244;
          c.lineTo(600+Math.cos(a)*d,444+Math.sin(a)*d);
        }
        c.fill();
      });
      pic(r,ad,0,2,-2,9.4,7.05);
    }else pic(r,backdrop,0,finished?2.32:2.07,-4,14.4,finished?9.5:9);
    if(s.beat.id==="orientation"){
      pic(r,orientation,0,2,1.6,6.5,4.87);
      return;
    }
    if(s.beat.id==="offer"){
      const base=group(r,[0,2,0]);
      disk(base,steel,0,-1.02,0,1.84,.1);
      disk(base,coal,0,-.88,0,1,.15);
      pic(base,label("THE CART CLASH CUP","#24214f","#ffdc52",190),0,-.878,.514,1.03,.16);
      const cup=group(base,[0,0,0],s.turn);
      disk(cup,gold,0,-.49,0,.19,.77);
      for(let i=0;i<10;i++)disk(cup,gold,0,-.08+i*.104,0,.86+.085*i,.111);
      for(const k of [-1,1]){
        box(cup,gold,k*.92,.68,0,.57,.11,.1);
        box(cup,gold,k*1.15,.39,0,.11,.59,.1);
        box(cup,gold,k*.87,.14,0,.57,.11,.1);
      }
      pic(r,label("WIN THE CART CLASH CUP","#24214f","#ffdc52"),0,3.61,0,4.41,.62);
      pic(r,label("PERMANENT EXEMPTION FROM RECYCLING","#24214f","#ffdc52",110),0,.58,0,6,.48);
      pic(r,label("TRIAL PROGRAM   /   REVIEW DUE MAY 1997","#24214f","#fff0be",100),0,.216,0,4.46,.23);
      return;
    }
    if(s.load){
      const deck=group(r,s.load);
      box(deck,plate,0,-.088,0,5.33,.176,1.62);
      box(deck,yellow,0,-.091,.819,5.32,.12,.018);
      for(const x of [-1.8,0,1.8])proxy(deck,[x,0,0],Math.PI,.81,true);
    }
    if(s.forklift){
      const lift=group(r,s.lift);
      box(lift,yellow,.36,.74,0,1.33,.94,1.24);
      box(lift,coal,.36,2.33,0,1.42,.11,1.3);
      for(const z of [-.56,.56])box(lift,coal,.9,1.7,z,.12,1.2,.13);
      box(lift,plate,-.15,1.47,0,.16,2.93,1.46);
      box(lift,coal,-2.7,s.forkY,0,5.07,.13,.93);
      disk(lift,rust,.76,2.48,0,.24,.19);
      for(const x of [0,.81]){
        disk(lift,rubber,x,.36,0,.72,1.48,true);
        disk(lift,steel,x,.36,.75,.39,.04,true);
      }
      pic(lift,label("CR-97","#24214f","#ffdc52",320),.38,.964,.624,.84,.244);
    }
    for(const x of [-1.88,0,1.88])proxy(r,[x,0,.96],Math.PI,.94);
    if(s.photo){
      const tilt=.067, w=3.12, h=.495;
      const drop=(w*Math.sin(tilt)+h*Math.cos(tilt))/2;
      // Keep both smiles and floor clear. Each support meets the tilted board.
      const y=drop+.045;
      for(const x of [-1.22,1.22]){
        const post=y+x*Math.tan(tilt)-h/(2*Math.cos(tilt))+.035;
        box(r,coal,x,post/2,2.203,.046,post,.04);
        box(r,steel,x,.012,2.203,.24,.024,.16);
      }
      box(r,coal,0,y,2.197,w+.012,h+.012,.06).rotation.z=tilt;
      pic(r,label("OUR FAMILY","#d52671","#fff4cd"),0,y,2.23,w,h).rotation.z=tilt;
    }
  }
  return {
    // Keep the paused TV on the same family and trophy as the new inserts.
    freezeTape(id,canvas){
      const m=id==="portrait"?portrait:offer;
      const w=canvas.height*4/3;
      m.map=texture(w,canvas.height,c=>c.drawImage(canvas,(canvas.width-w)/2,0,w,canvas.height,0,0,w,canvas.height));
    },
    draw(world,s,renderer,group,proxy){
      if(!env){
        const generator=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
        env=own(generator.fromScene(room,.05));
        generator.dispose();room.dispose();
      }
      world.environment=env.texture;
      world.environmentIntensity=.31;
      if(s.beat.id!=="orientation")box(world,s.beat.set==="tape"?paint:tile,0,-.065,0,18,.12,18);
      ({entrance,staff,tape})[s.beat.set](world,s,group,proxy);
    },
    dispose(){for(const a of assets)a.dispose();},
  };
}
