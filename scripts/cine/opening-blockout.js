// Isolated opening review. Only layout and clay use projected guide labels.
// The material stage draws all artwork and lettering on the objects themselves.
import * as T from "three";
import { footprint as cart, openingTimeline, sampleState } from "../../src/ui/cupOpeningShots.js";

const floor = 0x182331, wall = 0x28394c, frame = 0x536577, block = 0x8194a6;
const paper = 0xe4edf1, dark = 0x101a27, line = 0xaabfca;
const look = "#61f4da", action = "#ffbc69";
const vec = p => new T.Vector3(...p);

export function createStage(width, height, clay=null) {
  const renderer = new T.WebGLRenderer({ antialias:!clay || !!clay.surfaces });
  renderer.setSize(width,height);
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const pen = out.getContext("2d",{willReadFrequently:true});
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(38,width/height,.04,60);
  const resources = new Set();
  const materials = new Map();
  const own = obj => { resources.add(obj); return obj; };
  const solid = own(new T.BoxGeometry());
  const ball = own(new T.SphereGeometry(.69,32,20));
  const tire = own(new T.CylinderGeometry(.5,.5,1,24));
  const edges = new Map([solid,tire].map(g => [g,own(new T.EdgesGeometry(g,21))]));
  let inset, viewport, guides;

  function material(color, wire) {
    const key = color + (wire ? "edge" : "face");
    if (!materials.has(key)) materials.set(key, own(wire
      ? new T.LineBasicMaterial({ color })
      : new T.MeshBasicMaterial({ color, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 })));
    return materials.get(key);
  }
  function group(parent, at, yaw=0, scale=1) {
    const root = new T.Group();
    root.position.set(...at);
    root.rotation.y = yaw;
    root.scale.setScalar(scale);
    parent.add(root);
    return root;
  }
  function box(root, p, size, color=wall, edge=line, geometry=solid) {
    const mesh = new T.Mesh(geometry,material(color,false));
    mesh.scale.set(...size);
    mesh.position.set(...p);
    if (edge && !clay) mesh.add(new T.LineSegments(edges.get(geometry), material(edge,true)));
    root.add(mesh);
    return mesh;
  }
  function disc(root,p,d,h,color,axis="y") {
    const obj = box(root,p,[d,h,d],color,line,tire);
    if (axis==="x") obj.rotation.z=Math.PI/2;
    if (axis==="z") obj.rotation.x=Math.PI/2;
    return obj;
  }
  function grid() {
    box(world,[0,-.065,0],[18,.12,18],floor,null);
    if(clay){
      for(let i=-7;i<=7;i++){
        box(world,[i,0,0],[.011,.006,15]).rotation.z=.5;
        box(world,[0,0,i],[15,.006,.011]).rotation.x=.5;
      }
      return;
    }
    for(let i=-8;i<=8;i++) {
      box(world,[i,0,0],[.009,.002,16],0x35475a,null);
      box(world,[0,0,i],[16,.002,.009],0x35475a,null);
    }
  }
  function project(point) {
    const p=vec(point).project(camera);
    return [inset+(p.x+1)*viewport/2,(1-p.y)*height/2];
  }
  function label(text, point, color="#fff", size=20) {
    if(clay && (text==="TO PRINTER"||text==="BACK ROW"||text==="SUNDIAL"))return;
    guides.push(()=>{
      const [x,y]=project(point);
      pen.font="bold "+size+"px Arial";
      pen.textAlign="center";
      pen.textBaseline="middle";
      const w=pen.measureText(text).width+20;
      pen.fillStyle=clay?"#191919":"#0a1321ef";
      pen.fillRect(x-w/2,y-size*.79,w,size*1.58);
      pen.fillStyle=clay?"white":color;
      pen.fillText(text,x,y+1);
    });
  }
  function arrow(a,b,color=look) {
    if(clay)return;
    guides.push(()=>{
      const [x,y]=project(a), [u,v]=project(b);
      const angle=Math.atan2(v-y,u-x);
      pen.save();
      pen.strokeStyle=color;
      pen.fillStyle=color;
      pen.lineWidth=3;
      pen.setLineDash([10,6]);
      pen.beginPath();pen.moveTo(x,y);pen.lineTo(u,v);pen.stroke();
      pen.beginPath();pen.arc(x,y,5,0,Math.PI*2);pen.fill();
      pen.translate(u,v);pen.rotate(angle);
      pen.beginPath();pen.moveTo(0,0);pen.lineTo(-18,8);pen.lineTo(-18,-8);pen.fill();
      pen.restore();
    });
  }
  function proxy(parent,position,yaw,scale=1,rear=false) {
    if(clay)return clay.place(parent,position,yaw,scale,rear);
    const rig=group(parent,position,yaw,scale);
    const outline=new T.LineSegments(edges.get(solid),material(block,true));
    outline.position.set(0,.006,(cart.back+cart.front)/2);
    outline.scale.set(cart.width,.001,cart.back-cart.front);
    rig.add(outline);
    for(const side of [-1,1]) {
      for(const z of [cart.frontAxle,cart.rearAxle]){
        const x=side*cart.trackHalf;
        disc(rig,[x,cart.radius,z],cart.radius*2,.254,dark,"x");
        disc(rig,[x,.316,z],.27,.274,frame,"x");
        box(rig,[side*.55,.52,z],[.14,.38,.17],frame);
      }
      box(rig,[side*.58,1.26,.777],[.095,1.33,.1],frame).rotation.x=.15;
    }
    box(rig,[0,.55,0],[1.16,.07,1.56],frame);
    box(rig,[0,1.877,.884],[1.422,.223,.254],dark);
    box(rig,[0,1.18,-.107],[1.295,1.09,1.64],rear?frame:block,paper);
    box(rig,[0,1.32,-.953],[1.22,.28,.052],dark);
    for(const x of [-.3,.3]) box(rig,[x,1.32,-.986],[.31,.08,.016],paper,null);
    box(rig,[0,.954,-.949],[.53,.055,.04],dark,null);
    box(rig,[0,1.746,1.054],[.608,.355,.08],paper);
    return rig;
  }
  function brochure(p) {
    box(world,p,[1.12,.014,.7],paper);
    box(world,[p[0],p[1]+.01,p[2]],[1.034,.005,.64],frame);
    disc(world,[p[0],p[1]+.015,p[2]],.185,.009,paper);
    box(world,[p[0],p[1]+.018,p[2]+.092],[1.01,.005,.012],paper,null);
  }
  function entrance(s) {
    grid();
    box(world,[0,1.18,-10.17],[22,12,.2],wall,null);
    if(clay){
      const sun=new T.Mesh(ball,material(paper,false));
      sun.position.set(0,1.86,-9.95);
      world.add(sun);
    }else disc(world,s.sun,1.38,.06,paper,"z");
    box(world,[0,.42,-9.9],[22,1.5,.1],block,null);
    for(const k of [-1,1]) {
      box(world,[k*6,2.88,-4.29],[5,5.76,.3]);
      box(world,[k*3.58,2.75,-4],[.19,5.5,.4],frame);
      const center=k*(clay?1.75+3.5*s.aperture:s.open?5.25:1.75);
      box(world,[center,2.75,-3.87],[3.5,5.5,.12],frame);
      if(clay){
        box(world,[center,1.41,-3.76],[3.46,.12,.11]).rotation.x=-.45;
        box(world,[center-k*1.7,2.75,-3.76],[.1,5.5,.11]).rotation.y=.58;
      }
      for(const x of [3.94,4.78,5.62]) disc(world,[k*x,.68,-2.7],.28,1.36,block);
    }
    for(let i=0;i<7;i++) box(world,[1.58+i*.62,.98,-9.2],[.053,.81,.07],dark,null);
    box(world,[3.58,1.32,-9.2],[4.2,.12,.12],dark);
    box(world,[-2.54,1.3,-9],[.058,1.9,.05],dark);
    const shade=box(world,[-2.54,2.21,-9],[1.96,.14,1.17],block);
    shade.rotation.z=-.17;
    const rig=proxy(world,s.position,s.yaw);
    if(clay && s.t>=11){
      const cuff=group(group(world,s.position,s.yaw),[.35,2.03+.8*(1-s.reach),.9+1.43*(1-s.reach)]);
      box(cuff,[0,.064,.06],[.47,.21,.46]);
      for(let i=0;i<4;i++)box(cuff,[i*.115-.17,-.06,-.119],[.098,.29,.152]);
      box(cuff,[.17,-.073,.197],[.13,.24,.15]);
      box(cuff,[0,.19,.29],[.5,.42,.19]).rotation.x=-.49;
      box(cuff,[0,.97,1.77],[.45,.39,3.31]).rotation.x=-.49;
    }else if(s.grip){
      box(rig,[.35,2.029,.894],[.37,.33,.39],paper);
      box(rig,[.35,2.55,1.91],[.48,.51,2.15],frame).rotation.x=-.48;
    }
    if(clay){
      const slip=group(world,s.brochure);
      slip.rotation.x=s.flutter;
      box(slip,[0,0,0],[1.12,.018,.7]);
      for(const side of [-1,1]){
        box(slip,[side*.55,.018,0],[.022,.018,.7]).rotation.z=.78;
        box(slip,[0,.018,side*.34],[1.1,.018,.023]).rotation.x=.78;
      }
      disc(slip,[0,.016,0],.19,.022,paper);
      box(slip,[0,.019,.105],[1.04,.026,.023]);
    }else brochure(s.brochure);
    if(s.beat.id==="brochure"&&s.t<8.5){
      label("SUNDIAL STATION",[-.22,.035,.436],look,24);
      arrow([-.665,.105,.632],[-.45,.03,.632],action);
    }else if(s.open && (s.t<8.5||s.t>=11) && s.t<12){
      arrow([-1.45,1.32,s.position[2]-.99],s.sun);
      arrow([1.54,.02,.632],[.23,.02,.632],action);
      label("SUNDIAL", [0,2.87,-10],look);
    }
  }
  function staff(s) {
    grid();
    box(world,[0,2.78,-4.45],[13,5.56,.14]);
    box(world,[0,2.78,6.18],[13,5.56,.14]);
    box(world,[6.12,2.78,.89],[.18,5.56,10.5]);
    box(world,[-6.12,2.78,.89],[.18,5.56,10.5]);
    for(let i=0;i<9;i++) {
      const x=-5.2+1.25*i;
      box(world,[x,2,5.52],[1.22,4,1.09],wall,frame);
      box(world,[x,2.4,4.94],[.37,.16,.05],frame);
      box(world,[x+.39,1.76,4.91],[.08,.4,.11],frame);
      if(x>.6 || x< -3.6) box(world,[x,2,-3.81],[1.22,4,1.09],wall,frame);
    }
    box(world,[-5.96,1.85,.86],[.16,3.7,2.77],frame);
    box(world,[-1.5,1.16,-3.4],[3.59,2.32,1.61],frame);
    box(world,[-1.5,3.64,-3.43],[3.88,2.66,1.71],wall);
    box(world,s.screen,[3.02,2.265,.09],dark);
    for(const y of [4.35,3.79])disc(world,[.21,y,-2.54],.246,.11,block,"z");
    box(world,[-1.5,2.14,-2.54],[2.49,.17,.2],dark);
    box(world,[-1.5,1.69,-2.53],[1.55,.105,.17],dark);
    if(s.beat.id==="cassette"||s.beat.id==="confirmed"){
      const slide=clay?1.21*(1-s.cassette):0;
      box(world,[-1.5,2.14,-2.02-slide],[2.34,.12,1.21],block);
      if(slide<1.04)label("STAFF TRAINING   /   APR 1997",[-1.5,2.14,-1.41-slide]);
      if(s.pressed){
        label("REGISTRATION CONFIRMED",[-1.5,3.95,-2.47],action);
        label("THE CART CLASH CUP",[-1.5,3.52,-2.47],"white",29);
      }
    }
    if(clay && s.feed>0){
      const h=.179*s.feed;
      box(world,[-1.5,1.66-h/2,-2.45],[1.18,h,.06]);
      for(const x of [-2.09,-.91])box(world,[x,1.66-h/2,-2.42],[.026,h,.034]).rotation.y=.74;
      box(world,[-1.5,1.66-h,-2.42],[1.18,.026,.034]).rotation.x=.76;
      if(s.t>=50.67 && s.t<51.04){
        const jerk=s.feed-6;
        box(world,[-1.5,1.684+jerk*.25,-2.37],[1.42,.068,.114]).rotation.x=.52;
      }
      if(s.t>=35 && s.t<55 && !s.reaction){
        const rows=["PERFORMANCE REVIEW",clay.employee,"CONDITION     ACCEPTABLE","PERFORMANCE     SATISFACTORY","ATTITUDE     SATISFACTORY","SCHEDULED FOR RECYCLING","THANK YOU FOR YOUR SERVICE."];
        rows.forEach((row,i)=>{
          if(s.feed>=i+.82)label(row,[-1.5,1.57-i*.179,-2.4],"white",i>=5?24:18);
        });
      }
    }else if(!clay && s.rows){
      const [x,,z]=s.receipt;
      const h=.179*s.rows;
      box(world,[x,1.66-h/2,z],[1.1,h,.02],paper);
      for(let i=0;i<s.rows;i++)box(world,[x,1.57-i*.179,z+.02],[i===5?.998:.79,.06,.01],dark,null);
      if(["review","notice","thanks"].includes(s.beat.id)&&s.t<53.6){
        label("PERFORMANCE REVIEW",[x,1.57,z]);
        if(s.rows>=6)label("SCHEDULED FOR RECYCLING",[x,.675,z],action);
        if(s.rows===7)label("THANK YOU FOR YOUR SERVICE.",[x,.49,z]);
      }
    }
    disc(world,s.button,1.26,clay ? .12-.1*s.press : s.pressed ? .02 : .12,block);
    if(clay){
      disc(world,[-.78,.012,1.733],1.41,.026,frame);
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16;
        box(world,[-.78+.673*Math.sin(a),.03,1.733+.673*Math.cos(a)],[.077,.018,.05]).rotation.set(.73,a,0,"YXZ");
      }
    }
    const rig=proxy(world,s.position,s.yaw);
    const guide=group(world,s.brochure,s.yaw);
    box(guide,[0,0,0],[1.12,.014,.7],paper);
    box(guide,[0,.009,0],[1.02,.004,.61],frame);
    disc(guide,[.42,.013,0],.166,.005,paper);
    if(s.paperCut)label("SUNDIAL STATION",guide.localToWorld(vec([.33,.025,0])).toArray());
    const visor=rig.localToWorld(vec([0,1.32,-1])).toArray();
    if(clay){
      if(s.beat.id==="register")label("REGISTER",[-.78,.04,2.64]);
      if(s.beat.id==="choice" && !s.paperCut)label("EXEMPTION",s.screen);
      return;
    }
    if(["alone","choice","register"].includes(s.beat.id)||(s.t>=53.6&&s.t<55)){
      if(s.t<55){
        // Stop short of the lens. The receipt itself is behind this camera.
        arrow(visor,vec(visor).lerp(vec(s.gaze),.52).toArray());
        label("TO PRINTER", [.55,.83,-.26],look);
      }else{
        arrow(visor,s.gaze);
        if(s.beat.id==="register"){
          label("REGISTER",[-.78,.04,2.64],action);
          arrow([.92,.025,2.24],[-.55,.025,2.24],action);
        }else label("EXEMPTION",s.screen);
      }
    }
  }
  function tape(s) {
    grid();
    if(clay)box(world,[0,2,-4],[17,9,.16]).rotation.x=.49;
    if(s.beat.id==="orientation"||s.beat.id==="offer"){
      if(clay && s.beat.id==="offer"){
        const cup=group(world,[0,2,0],s.turn);
        disc(cup,[0,-1.02,0],1.84,.1,block);
        disc(cup,[0,-.88,0],1,.15,block);
        disc(cup,[0,-.49,0],.19,.77,block);
        for(let i=0;i<10;i++)disc(cup,[0,-.08+i*.104,0],.86+.085*i,.111,block);
        for(const k of [-1,1]){
          box(cup,[k*.92,.68,0],[.57,.11,.1]);
          box(cup,[k*1.15,.39,0],[.11,.59,.1]);
          box(cup,[k*.87,.14,0],[.57,.11,.1]);
        }
        label("WIN THE CART CLASH CUP",[0,3.61,0],"white",32);
        label("PERMANENT EXEMPTION FROM RECYCLING",[0,.45,0],"white",26);
        return;
      }
      if(clay){
        const logo=group(world,[0,1,.02],Math.PI+Math.PI*2*Math.min(1,s.elapsed/1.3));
        proxy(logo,[0,0,0],0,.96);
        label("EMPLOYEE ORIENTATION",[0,.58,.2],"white",32);
        return;
      }
      disc(world,[0,2,0],2.54,.3,block,"z");
      label(s.beat.id==="offer"?"PERMANENT EXEMPTION":"EMPLOYEE ORIENTATION",[0,2,.19]);
      return;
    }
    if(s.load){
      const deck=group(world,s.load);
      box(deck,[0,-.088,0],[5.33,.176,1.62],frame);
      for(const x of [-1.8,0,1.8])proxy(deck,[x,0,0],Math.PI,.81,true);
    }
    if(s.forklift){
      const lift=group(world,s.lift||[3.42,0,-.84]);
      box(lift,[.36,.74,0],[1.33,.94,1.24],block);
      box(lift,[.36,2.33,0],[1.42,.11,1.3],block);
      box(lift,[.9,1.7,-.56],[.12,1.2,.13],block);
      box(lift,[.9,1.7,.56],[.12,1.2,.13],block);
      box(lift,[-.15,1.47,0],[.16,2.93,1.46],dark);
      box(lift,[-2.7,s.forkY??1.79,0],[5.07,.13,.93],dark);
      for(const x of [0,.81])disc(lift,[x,.36,0],.72,1.48,dark,"z");
      arrow([-1.94,4.04,-.8],[3.19,4.04,-.8],action);
      label("BACK ROW",[-1.29,4.34,-.8],action);
    }
    for(const x of [-1.88,0,1.88])proxy(world,[x,0,.96],Math.PI,.94);
    if(s.forklift) arrow([.36,1.28,1.96],[1.27,1.28,1.96]);
    if(!clay||s.photo)label("OUR FAMILY",[0,.115,2.1]);
  }
  function renderAt(t,freeze=false,inspect=false,aspect=width/height,drawOnly=false) {
    world.clear();
    const s=clay?clay.mark(world,t):sampleState(openingTimeline,t);
    guides=[];
    viewport=s.beat.set==="tape"?Math.round(height*4/3):Math.round(height*aspect);
    inset=(width-viewport)/2;
    // Matte tall slots at 4:3. Wider shots keep the 1.47 composition gate.
    const frameHeight=clay?.checkLens?Math.min(height,Math.round(viewport*.75)):height;
    renderer.setViewport(inset,(height-frameHeight)/2,viewport,frameHeight);
    renderer.setClearColor(clay?0x161616:dark);
    camera.aspect=viewport/frameHeight;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(s.fov/2))*Math.max(1,1.47/camera.aspect)));
    camera.position.set(...s.eye);
    camera.lookAt(...s.target);
    camera.updateProjectionMatrix();
    if(clay?.surfaces)clay.surfaces.draw(world,s,renderer,group,proxy);
    else if(s.beat.set==="entrance") entrance(s);
    else if(s.beat.set==="staff") staff(s);
    else tape(s);
    if(clay?.light)s.lighting=clay.light(world,s,renderer,box);
    if(clay?.finish)s.finish=clay.finish.prepare(world,s,renderer);
    if(clay?.checkLens)s.clearance=clay.checkLens(world,camera,s);
    if(inspect)return s;
    renderer.render(world,camera);
    if(freeze){
      clay.surfaces.freezeTape(s.beat.id,renderer.domElement);
      return;
    }
    pen.drawImage(renderer.domElement,0,0);
    pen.save();
    pen.beginPath();pen.rect(inset,0,viewport,height);pen.clip();
    if(clay?.finish && s.beat.set==="tape")clay.finish.tape(pen,renderer.domElement,s,inset,viewport);
    for(const draw of guides)draw();
    pen.restore();
    if(drawOnly)return out;
    return { png:out.toDataURL(), state:s, verticalFov:camera.fov };
  }
  function dispose(){
    world.clear();
    clay?.dispose();
    for(const obj of resources)obj.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  if(clay?.finish){
    renderAt(33.5,true);
    renderAt(55,true);
  }
  return { surface:renderer.domElement, renderAt, draw:t=>renderAt(t,false,false,width/height,true), inspect:t=>renderAt(t,false,true), frame:(t,aspect)=>renderAt(t,false,false,aspect), dispose };
}
