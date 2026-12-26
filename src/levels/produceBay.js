import {fruitNest,lettering,stockSoup,supervisorBadge} from "./produceProps.js";
import {buildBoothStagingAtlasTexture,storeCrateGeometry,remapGeometryUvV,shippingLabelGeometry} from "./storeStaging.js";
import {displayBananas} from "./displayBananas.js";
import {loadStockProp} from "./stockProps.js";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import * as T from "three";
import {cupPlayerName} from "../progression/cupPlayerName.js";

// Each static rack shares the same carton model. Keep one draw per primitive,
// including the side aisle's quarter-turn and each parcel's tint and yaw.
async function stockCartons(world,own,signal,atlas,slots){
  const model=await loadStockProp("carton",own,signal);
  if(signal?.aborted)return;
  const color=new T.Color(),paper=own(new T.MeshStandardMaterial({map:atlas}));
  function batch(geometry,material,name){
    const cartons=own(new T.InstancedMesh(geometry,material,slots.length));
    cartons.name=name;
    slots.forEach(({transform,tint},i)=>{
      cartons.setMatrixAt(i,transform);
      cartons.setColorAt(i,color.setHex(tint));
    });
    world.add(cartons);
  }
  if(!model){
    const crate=own(storeCrateGeometry());
    crate.scale(1/1.1,1/1.1,1/1.1);
    return batch(crate,paper,"FallbackCartons");
  }
  for(const part of model.children){
    if(part instanceof T.Mesh)batch(part.geometry,part.material,"StockCartons");
  }
  // Reuse the shipping barcode printed on the old staging atlas.
  batch(own(shippingLabelGeometry()),paper,"ShippingLabels");
}

// Stack a pair of frames per bay with decks under the existing parcel bases
// (0.19, 1.19, 2.19, 3.19 m). The uprights alone touch the floor.
async function stockRacks(world,own,signal,box,racks){
  const rack=await loadStockProp("rack",own,signal);
  if(signal?.aborted)return;
  if(!rack){
    for(const frame of racks){
      box(frame,-1.06,2,0,.087,4,.63,0x477593);
      for(let j=0;j<4;j++)box(frame,0,.14+j,0,2.11,.095,.7,0xe07836);
    }
    return;
  }
  for(const part of rack.children){
    const {geometry,material}=part;
    geometry.computeBoundingBox();
    const upright=geometry.boundingBox.min.y<-.49;
    // Keep painted rails legible under the dim loading-bay lights.
    material.metalness*=.48;
    material.color.multiplyScalar(1.65);
    // The model's two steel shelves are 62.3% of the unit height apart.
    const height=upright?2:1/.623;
    const base=upright?1:.19+.332*height;
    const row=own(new T.InstancedMesh(geometry,material,racks.length*2));
    row.name=rack.name;
    const local=new T.Matrix4().makeScale(2.157,height,.69);
    const placement=new T.Matrix4();
    racks.forEach((frame,i)=>{
      for(let j=0;j<2;j++){
        local.setPosition(0,base+2*j,0);
        row.setMatrixAt(2*i+j,placement.multiplyMatrices(frame.matrix,local));
      }
    });
    world.add(row);
  }
}

async function parkLift(world,own,signal,group,box,missing,sideAisle){
  const truck=await loadStockProp("lifttruck",own,signal);
  if(!truck||signal?.aborted)return;
  // Leave the tow route in front of the rear racks free for the finale.
  // The award portrait and coffee queue use the corner beyond the soup.
  const bay=missing?group(world,-3.85,0,-3.94)
    :sideAisle?group(world,3.6,0,-2.86):group(world,-4.08,0,-2.77);
  bay.rotation.y=missing?Math.PI:1.94;
  const scale=missing ? .70 : .77;
  truck.scale.set(3.73*scale,2.17*scale,1.36*scale);
  truck.position.y=truck.scale.y/2;
  bay.add(truck);
  for(const side of [-1,1])box(bay,0,.004,.81*scale*side,4*scale,.004,.049,0xeaae39);
  box(bay,-2*scale,.004,0,.049,.004,1.62*scale,0xeaae39);
}

export function buildProduceBay({world,own,group,box,cast,pass,signal,award=false,refreshments=false,missing=false}){
  const navy=0x18334a,cream=0xffedb7,gold=0xeaa938,wood=0x986035;
  const floor=box(world,0,-.09,0,22,.18,20,0x59606e);
  floor.receiveShadow=true;
  const shutter=group(world,-5.4);
  shutter.visible=!refreshments;
  box(shutter,0,1.9,0,.12,3.8,4,0x526578);
  if(!missing){
    const mat=box(world,-3.94,.015,0,1,1,1,0xba263e,own(new RoundedBoxGeometry(2.88,.03,2.13,2,.014)));
    mat.receiveShadow=true;
    if(pass>=4){
      // Repeating ribbed pile and a sewn edge on the tiny entrance carpet.
      const cloth=document.createElement("canvas");
      cloth.width=cloth.height=128;
      const pen=cloth.getContext("2d");
      for(let y=0;y<128;y++)for(let x=0;x<128;x+=2){
        const v=202+Math.floor(14*Math.sin(161*x+y*7))+23*Math.cos(y*Math.PI/4);
        pen.fillStyle="rgb("+v+","+v+","+v+")";
        pen.fillRect(x,y,2,1);
      }
      const pile=lettering(cloth,own);
      pile.wrapS=pile.wrapT=T.RepeatWrapping;
      pile.repeat.set(6,5);
      mat.material.map=mat.material.bumpMap=pile;
      mat.material.bumpScale=.002;
      for(const z of [-1.04,1.04])box(world,-3.94,.03,z,2.85,.006,.02,0x641a29);
    }
  }
  function principleProps(){
    const tray=group(world,2.24,0,0);
    // Recess the backing behind the front and end planks.
    box(tray,.11,.48,0,1.01,.96,3.26,wood);
    const spring=group(tray);
    const pad=box(spring,-.988,.52,0,1,1,1,gold,own(new RoundedBoxGeometry(.096,.23,1.63,3,.028)));
    pad.material.metalness=.32;
    pad.material.roughness=.36;
    box(spring,0,.97,0,.89,.11,3.28,0x316047);
    const fruit=displayBananas(spring,own,group,pass);
    if(missing)fruit[4].visible=false;
    const binder=group(cast.karen.body,0,.77,.59);
    box(binder,0,0,0,1,.56,.16,0x9c2334);
    const form=box(binder,0,.41,0,.69,.54,.02,cream);
    function details(board){
      // Fit rubber tread flush with the contact face.
      for(const z of [-.59,0,.59]){
        box(spring,-1.034,.52,z,1,1,1,0x252732,own(new RoundedBoxGeometry(.012,.14,.39,2,.006)));
      }
      for(const z of [-1.7,1.7]){
        for(let i=0;i<4;i++)board(tray,.11,.14+i*.222,z,.99,.206,.114);
        for(const x of [-.38,.6])box(tray,x,.5,z,.065,.96,.14,0x613d2b);
      }
      for(let i=0;i<4;i++)board(tray,.644,.14+i*.222,0,.034,.205,3.42);
      for(const z of [-1.67,0,1.67])box(tray,.668,.49,z,.045,.96,.087,0x613d2b);
      for(const y of [.08,.915])box(tray,.677,y,0,.049,.075,3.54,0x543421);
      // The inspection folder shows above Karen's basket in the wide shot.
      box(binder,0,.273,0,.94,.026,.118,cream);
      box(binder,-.435,0,.081,.062,.549,.008,0x5c1725);
      box(binder,.117,.06,.082,.53,.22,.008,cream);
      for(let i=0;i<3;i++)box(binder,.094,.113-i*.055,.087,.406,.018,.003,navy);
    }
    function fixtures(board){
      const nest=fruitNest(own);
      for(let i=-3;i<=3;i++){
        board(spring,0,.997,i*.47,.54,.076,.43);
        const seat=nest.clone();
        seat.position.set(0,1.035,i*.47);
        spring.add(seat);
      }
      for(const z of [-.59,.59]){
        box(spring,-.63,.52,z,.73,.07,.07,navy);
        for(let j=0;j<7;j++)box(spring,-.91+j*.075,.52,z,1,1,1,0xb6bcd1,own(new T.TorusGeometry(.078,.015,6,16))).rotation.y=Math.PI/2;
      }
      for(let i=-3;i<=3;i++)board(tray,-.425,.49,i*.5,.04,.82,.465);
      for(const y of [.13,.87])box(tray,-.47,y,0,.09,.11,3.56,0x643d27);
      for(const z of [-1.7,1.7])board(tray,.04,1.033,z,1.12,.13,.094);
      box(tray,-.49,.57,1.15,.092,.318,.85,0x653d23);
      sign(tray,-.54,.57,1.15,.82,.29,"FRESH",0x184738,cream,-Math.PI/2);
    }
    function pose(s){
      // Reverse angle from Dennis’s position. Keep the fruit behind the lens.
      tray.visible=missing||s.t<18.32;
      shutter.position.y=s.door;
      spring.position.x=s.compression;
      fruit[4].rotation.x=-.16*(1-s.settle);
      // The peel rocks about its seated tip as the tray takes the bump.
      fruit[4].rotation.z=s.rock??0;
      form.position.y=.51-.51*s.page;
    }
    return {details,fixtures,pose};
  }
  const props=award?null:principleProps();
  if(award)shutter.position.y=3.56;
  if(!refreshments)for(const side of [-1,1]){
    box(world,-5.4,2.5,side*4.55,.24,5,5.1,navy);
    box(world,-5.35,1.92,side*2.07,.34,3.84,.19,gold);
  }
  box(world,0,2.8,-5.3,20,5.6,.16,navy);
  box(world,5.6,2.8,0,.16,5.6,12,0x224b52);
  function sign(parent,x,y,z,w,h,text,bg,fg,angle=0,panel=""){
    const c=document.createElement("canvas");
    c.width=1536;c.height=Math.round(c.width*h/w);
    const g=c.getContext("2d");
    const css=n=>"#"+n.toString(16).padStart(6,"0");
    const receiving=panel==="dock",dept=panel==="leaf";
    const base=dept?"#105347":css(bg);
    g.fillStyle=base;g.fillRect(0,0,c.width,c.height);
    g.strokeStyle=g.fillStyle=css(fg);g.lineWidth=10;
    g.strokeRect(20,20,c.width-40,c.height-40);
    g.font="900 "+c.height*.68+"px Arial Black, Arial";g.textAlign="center";g.textBaseline="middle";
    if(receiving){
      const [bay,number]=text.split("/").map(part=>part.trim());
      g.fillStyle="#ffc54d";g.fillRect(1150,20,366,c.height-40);
      g.fillStyle=base;g.fillText(number,1330,c.height*.54,284);
      g.fillStyle=css(fg);g.fillText(bay,563,c.height*.54,954);
      g.fillText("/",1080,c.height*.54,57);
    }else if(dept){
      // A two-leaf produce crest in the left end of the enamel panel.
      g.fillStyle="#ffd064";
      for(const [px,py,ang] of [[107,99,.82],[174,82,-.83]]){
        g.beginPath();g.ellipse(px,py,62,28,ang,0,Math.PI*2);g.fill();
      }
      g.fillStyle=css(fg);g.fillText(text,864,c.height*.54,1186);
    }else g.fillText(text,c.width/2,c.height*.54,c.width-112);
    if(dept||receiving){
      const glaze=g.createLinearGradient(0,0,0,c.height);
      glaze.addColorStop(0,"#fffbdf40");glaze.addColorStop(.48,"#ffffff00");glaze.addColorStop(1,"#0a152320");
      g.fillStyle=glaze;g.fillRect(0,0,c.width,c.height);
      for(const px of [39,c.width-39])for(const py of [39,c.height-39]){
        g.beginPath();g.arc(px,py,10,0,Math.PI*2);g.fillStyle="#d9bc85";g.fill();
        g.fillStyle=css(navy);g.fillRect(px-8,py-2,16,4);
      }
    }
    const label=box(parent,x,y,z,w,h,1,0xffffff,own(new T.PlaneGeometry()));
    label.material.map=lettering(c,own);
    label.rotation.y=angle;return label;
  }
  let ready;
  if(pass>1){
    for(let i=0;i<22;i++)box(shutter,.067,.09+i*.17,0,.022,.025,4,navy);
    box(shutter,0,.05,0,.18,.1,4,0x121a21);
    supervisorBadge({cast,group,box,own});
    const atlas=own(buildBoothStagingAtlasTexture());
    const plank=own(new T.BoxGeometry());
    remapGeometryUvV(plank,.03,.46);
    const board=(parent,x,y,z,w,h,d)=>{
      const mesh=box(parent,x,y,z,w,h,d,0xffe4cc,plank);
      mesh.material.map=atlas;
    };
    props?.details(board);
    box(cast.player.body,0,.23,.96,1.21,.27,.058,navy);
    sign(cast.player.body,0,.23,.99,1.18,.24,cupPlayerName(),navy,cream);
    props?.fixtures(board);
    if(!missing)for(const z of [-.986,.986])box(world,-3.94,.034,z,2.84,.009,.037,gold);
    if(!missing)sign(world,-2.78,.038,0,1.61,.33,"PRODUCE",0x9e2127,cream).rotation.set(-Math.PI/2,0,Math.PI/2);
    const shelf=group(world,1.99,0,-3.31);
    const table=Promise.all(["table","crate"].map(kind=>loadStockProp(kind,own,signal))).then(([model,crate])=>{
      if(signal?.aborted)return;
      if(model){
        model.scale.set(1.69,.92,.67);
        model.rotation.y=Math.PI/2;
        model.position.y=.46;
        shelf.add(model);
        if(crate){
          crate.scale.set(.62,.177,.424);
          crate.rotation.y=Math.PI/2;
          crate.position.set(0,.405,.391);
          shelf.add(crate);
        }
        return;
      }
      box(shelf,0,.435,0,.59,.87,1.46,wood);
      board(shelf,0,.885,0,.65,.07,1.54);
      for(let i=0;i<4;i++)board(shelf,0,.128+i*.21,.753,.61,.194,.041);
      for(const x of [-.29,.29])box(shelf,x,.433,.764,.046,.84,.056,0x593c27);
      for(let i=0;i<4;i++)board(shelf,-.307,.128+i*.21,0,.04,.194,1.46);
      for(const z of [-.68,.68])box(shelf,-.337,.433,z,.044,.84,.07,0x593c27);
    });
    const racks=[],slots=[],parcel=new T.Object3D();
    function stockRack(rack,i){
      rack.updateMatrix();
      racks.push(rack);
      for(let j=0;j<4;j++){
        for(let k=0;k<3;k++){
          const x=(k-1)*.66,h=.47+.13*((i+j+k+3)%3);
          const tint=[0xffead0,0xeec493,0xfff4e1][(i+j+k+3)%3];
          parcel.position.set(x,.19+j+h/2,0);
          parcel.scale.set(.615,h,.57);
          parcel.rotation.y=.045*Math.sin(i*13+j*5+k);
          parcel.updateMatrix();
          slots.push({transform:new T.Matrix4().multiplyMatrices(rack.matrix,parcel.matrix),tint});
        }
      }
    }
    for(let i=-2;i<3;i++)stockRack(group(world,i*2.17,0,-4.88),i);
    if(award){
      for(let i=-1;i<=2;i++){
        const aisle=group(world,5.12,0,i*2.17);
        aisle.rotation.y=-Math.PI/2;
        stockRack(aisle,i);
      }
    }
    ready=Promise.all([table,parkLift(world,own,signal,group,box,missing,award||refreshments),stockRacks(world,own,signal,box,racks),
      stockSoup(shelf,own,signal),stockCartons(world,own,signal,atlas,slots)]);
    box(world,-.49,3.14,-4.49,3.98,.7,.096,navy);
    box(world,-5.26,3.9,0,.274,.56,4.15,navy);
    sign(world,-.49,3.14,-4.44,3.92,.64,"RECEIVING   /   03",navy,cream,0,"dock");
    sign(world,-5.12,3.9,0,3.7,.5,"PRODUCE  DEPT.",navy,cream,Math.PI/2,"leaf");
    for(let i=-5;i<=5;i++){
      box(world,2*i,.001,0,.015,.002,17,0x333d47);
      box(world,0,.001,2*i,18,.002,.015,0x333d47);
    }
  }
  return {ready,pose:props?.pose};
}
