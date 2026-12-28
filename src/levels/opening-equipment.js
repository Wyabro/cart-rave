import * as T from "three";

// Both machines share the service counter. Their front datum is z = -2.5.
// The carriage advances seven lines, including the brief false start.
export const linePitch=.17;
export function receiptPoint(u,v,feed){
  const length=linePitch*feed;
  const x=u-.5, y=length*v;
  const curl=Math.max(0,y-length+.16)*Math.min(1,length/.16);
  const bend=curl*curl;
  return [1.21*x, .562+y-.78*bend+.021*x*y,
    .234+.036*y+2.25*bend+.038*x*x+.006*Math.sin(x*13)*v];
}

export function buildEquipment(kit,pass=4){
  const {own,soft,box,pic,disk,coat,texture,slip}=kit;
  const root=new T.Group();
  root.position.set(-1.5,0,-2.5);
  const form=pass>=2, detail=pass>=3, paint=pass>=4;
  const abs=coat(paint?0xe7d6b6:0xcccccc,"paint",.56,.03);
  const trim=coat(paint?0x718083:0x858585), edge=coat(paint?0x394347:0x555555);
  const dark=coat(0x171c23,"paint",.85,.02);
  const chrome=coat(0xc9c7bb,"steel",.37,.66);
  const cabinet=coat(paint?0x333d45:0x777777);
  const accent=coat(paint?0xd87635:0xaaaaaa);
  const lamp=own(new T.MeshBasicMaterial({color:paint?0x84ffbc:0xbbbbbb,toneMapped:false}));
  const panel=(m,x,y,z,w,h,d,r=.03)=>form?soft(root,m,x,y,z,w,h,d,r):box(root,m,x,y,z,w,h,d);
  function mark(text,x,y,z,w,h,bg="#242b30",fg="#eee5d0"){
    if(!paint)return;
    const map=texture(512,96,c=>{
      c.fillStyle=bg;c.fillRect(0,0,512,96);
      c.font="bold 66px monospace";c.textAlign="center";
      c.fillStyle=fg;c.fillText(text,256,71,472);
    });
    pic(root,own(new T.MeshBasicMaterial({map,toneMapped:false})),x,y,z,w,h);
  }
  function screw(x,y,z){
    disk(root,chrome,x,y,z,.039,.009,true);
    box(root,dark,x,y,z+.005,.027,.005,.002).rotation.z=x*4;
  }

  // Blockout. Separate the deep tube, the tape transport and the printer.
  panel(cabinet,0,1.14,-.89,3.53,2.28,1.56,.085);
  panel(edge,0,2.12,-.055,3.54,.36,.31);
  panel(dark,0,2.14,.104,2.49,.217,.025);
  panel(cabinet,0,3.65,-.87,3.77,2.66,1.61,.19);
  panel(trim,0,3.65,-.10,3.84,2.63,.34,.14);
  panel(dark,-.21,3.65,.075,3.19,2.44,.17,.085);
  panel(abs,0,.322,.12,2.36,.476,.8,.069);
  panel(edge,0,1.214,.004,1.54,1.37,.19,.055);
  panel(dark,0,.552,.235,1.57,.038,.205,.014);

  // Form. A bowed 4:3 phosphor surface with rounded corners and a recessed lip.
  const tube=own(new T.PlaneGeometry(2.98,2.235,48,36));
  const points=tube.attributes.position;
  if(form){
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),y=points.getY(i);
      const px=Math.abs(x)/1.49,py=Math.abs(y)/1.1175;
      points.setXYZ(i,x*(1-.031*py**8),y*(1-.04*px**8),.085*(1-px*px)*(1-py*py));
    }
    panel(cabinet,-.21,3.65,.137,3.08,2.34,.065,.032);
    panel(dark,1.539,3.65,.081,.411,2.34,.051,.024);
    panel(trim,0,.12,.136,2.23,.14,.75,.039);
    for(const side of [-1,1])panel(dark,side*.91,.035,.14,.21,.07,.56,.018);
    for(const k of [-1,1]){
      panel(abs,k*.953,.54,.17,.445,.242,.654,.057);
      panel(trim,k*.684,1.19,.124,.098,1.29,.083,.022);
      panel(dark,k*.661,1.19,.17,.018,1.18,.011,.004);
    }
    panel(trim,0,.49,.407,1.54,.11,.181,.035);
    panel(edge,0,.306,.524,1.94,.158,.025,.012);
    panel(dark,0,.335,.541,1.74,.052,.022,.009);
  }
  const screen=new T.Mesh(tube,dark);
  screen.position.set(-.21,3.65,.174);
  root.add(screen);
  const roller=new T.Group();
  roller.position.set(0,.534,.303);
  root.add(roller);
  disk(roller,dark,0,0,0,.13,1.5).rotation.z=Math.PI/2;

  // Detail. Knurled controls, speaker slots, tractor guides and a tear bar.
  if(detail){
    for(const [y,angle] of [[4.46,-.77],[4.02,.54]]){
      disk(root,chrome,1.54,y,.146,.335,.078,true);
      disk(root,edge,1.54,y,.21,.289,.086,true);
      panel(trim,1.54,y,.267,.074,.23,.054,.019).rotation.z=angle;
      for(let i=-4;i<=4;i++){
        const a=i*.56;
        box(root,abs,1.54+.188*Math.sin(a),y+.188*Math.cos(a),.114,.009,.025,.008).rotation.z=-a;
      }
    }
    for(let i=0;i<18;i++)box(root,trim,1.54,3.66-i*.045,.119,.33,.016,.018);
    panel(accent,1.535,2.69,.137,.174,.121,.068,.015);
    disk(root,lamp,1.71,2.69,.126,.042,.035,true);
    mark("AV  27",1.54,3.775,.115,.36,.077);
    mark("CHANNEL",1.54,4.725,.115,.346,.069);
    mark("VISION  •  COLOR",-1.44,2.475,.166,.606,.066);
    mark("VHS",-1.479,2.14,.106,.313,.1);
    for(let i=0;i<4;i++)panel(i===0?accent:trim,1.34+.1*i,2.14,.118,.078,.081,.073,.008);
    for(const k of [-1,1]){
      for(let i=0;i<6;i++)panel(dark,k*1.47,1.56-i*.083,-.096,.37,.024,.038,.01);
      for(const y of [.222,.473])screw(k*1.09,y,.521);
      for(const x of [.688,.613]){
        disk(roller,chrome,k*x,0,0,.135,.047).rotation.z=Math.PI/2;
        box(roller,edge,k*x,0,.068,.044,.013,.005);
      }
      panel(abs,k*.757,.58,.315,.096,.152,.222,.022);
      panel(trim,k*.953,.509,.493,.318,.185,.037,.011);
      for(let i=0;i<3;i++)panel(i===0?accent:dark,k*.953+(i-1)*.085,.486,.52,.066,.052,.028,.009);
      disk(root,lamp,k*.855,.56,.517,.022,.015,true);
    }
    panel(chrome,0,.555,.487,1.432,.033,.038,.009);
    for(let i=0;i<30;i++)box(root,edge,-.684+i*.047,.568,.51,.016,.014,.006).rotation.z=.785;
    mark("EMPLOYEE SERVICES",0,1.81,.116,1.24,.105);
    mark("FEED",.99,.564,.518,.172,.044);
    mark("ONLINE",-.99,.564,.518,.193,.044);
    mark("MATRIX  /  240",0,.249,.543,.61,.063);
    for(let i=0;i<7;i++)box(root,trim,-.88+i*.043,.261,.54,.017,.039,.008);
  }

  if(paint){
    const glass=own(new T.MeshPhysicalMaterial({color:0x7798ac,roughness:.21,metalness:.56,
      transparent:true,opacity:.095,clearcoat:1,depthWrite:false}));
    const reflection=new T.Mesh(tube,glass);
    reflection.position.copy(screen.position);reflection.position.z+=.002;
    root.add(reflection);
  }
  // Keep the stock at real scale. Feed changes the visible UV interval, never
  // the size of the type. The print face curls away from the steel backing.
  const paperGeo=own(new T.PlaneGeometry(1,1,24,44));
  const paper=new T.Mesh(paperGeo,paint?slip:abs);
  paper.frustumCulled=false;
  root.add(paper);
  let previous=-1;
  return (parent,feed,image)=>{
    parent.add(root);
    screen.material=image;
    paper.visible=feed>0;
    if(feed===previous)return;
    previous=feed;
    roller.rotation.x=feed*linePitch/.065;
    const {position,uv}=paperGeo.attributes;
    for(let i=0;i<position.count;i++){
      const u=i%25/24,v=1-Math.floor(i/25)/44;
      const [x,y,z]=receiptPoint(u,v,feed);
      position.setXYZ(i,x,y,form?z:.234);
      uv.setXY(i,u,1-(1-v)*feed/7);
    }
    position.needsUpdate=uv.needsUpdate=true;
    paperGeo.computeVertexNormals();
    paperGeo.computeBoundingSphere();
  };
}
