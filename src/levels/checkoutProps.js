import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const cream=0xffebbb, gold=0xffb638, red=0xdc2640, wine=0x852337;
const teal=0x197875, mint=0x48b6a0, ink=0x173b49, steel=0x9dbab9;
const halfPi=Math.PI/2;

// Bake rigid colored parts into one draw per assembly. Only the wheel axles,
// train cars and basket shells need their own moving transforms.
function assembly(){
  const parts=[];
  function add(geometry,color,x=0,y=0,z=0){
    const g=geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute("uv");
    const tint=new T.Color(color);
    const colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    // Bake warm shadow into the underside of enamel and brass.
    const normal=g.attributes.normal;
    for(let i=0;i<colors.count;i++){
      const up=normal.getY(i);
      const light=1+.26*Math.min(0,up)+.09*Math.max(0,up);
      colors.setXYZ(i,tint.r*light,tint.g*light,tint.b*light);
    }
    g.setAttribute("color",colors);
    g.translate(x,y,z);
    parts.push(g);
    return g;
  }
  function box(color,x,y,z,w,h,d,r=0,tilt=0){
    const g=r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d);
    add(g.rotateX(tilt),color,x,y,z);
  }
  function cylinder(color,x,y,z,top,bottom,h,axis="y",segments=16){
    const g=new T.CylinderGeometry(top,bottom,h,segments);
    if(axis==="x")g.rotateZ(halfPi);
    if(axis==="z")g.rotateX(halfPi);
    add(g,color,x,y,z);
  }
  function build(){
    const merged=mergeGeometries(parts);
    for(const part of parts)part.dispose();
    return merged;
  }
  return {add,box,cylinder,build};
}

// A small mail plane. Local +Z is the nose. Only the propeller turns
// relative to the airframe, so the wings, struts and wheels share one mesh.
export function buildMarketPlane(){
  const body=assembly();
  body.cylinder(red,0,0,-.8,1.4,.42,9,"z");
  body.cylinder(cream,0,0,3.8,1.44,1.44,.6,"z");
  body.cylinder(ink,0,0,4.38,1.23,1.34,.62,"z");
  body.cylinder(gold,0,0,4.92,.3,.65,.76,"z");
  body.add(new T.SphereGeometry(1,12,8).scale(1.05,1.17,1.66),0x315e72,0,.95,.26);
  body.box(red,0,1.08,-4.8,.35,2.96,2.15,.17);
  body.box(cream,0,1.74,-4.81,.39,.44,2.09);
  body.box(red,0,.11,-4.7,5.5,.36,1.92,.17);
  for(const y of [-.81,2.44]){
    body.box(red,0,y,1.1,14.6,.4,2.82,.19);
    body.box(gold,0,y,2.49,14.26,.27,.18);
    for(const side of [-1,1]){
      body.box(cream,side*5.8,y,1.1,.73,.43,2.8);
    }
  }
  for(const side of [-1,1]){
    for(const z of [.23,1.99])body.box(ink,side*4.8,.82,z,.16,3.25,.16);
    body.box(ink,side*1.3,-1.67,1.4,.21,1.51,.26);
    body.cylinder(ink,side*1.31,-2.31,1.4,.65,.65,.48,"x",10);
    body.cylinder(gold,side*1.56,-2.31,1.4,.28,.28,.09,"x",10);
  }
  const plane=new T.Mesh(body.build(),new T.MeshStandardMaterial({vertexColors:true,roughness:.4}));
  plane.name="checkout-mail-plane";
  const prop=new T.Mesh(new RoundedBoxGeometry(.39,5.65,.15,1,.07),
    new T.MeshBasicMaterial({color:0x503e38,transparent:true,opacity:.55,depthWrite:false}));
  prop.position.z=4.79;
  plane.add(prop);
  return plane;
}

const radius=48, railY=-3.15, wheelRadius=.67;
export function buildMarketRailway(art, fruit=null){
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.12});
  const instances=[];
  function model(parent,name,geometry){
    const mesh=new T.Mesh(geometry,paint);
    mesh.name=name;
    parent.add(mesh);
    return mesh;
  }
  function repeat(name,geometry,count){
    const group=new T.InstancedMesh(geometry,paint,count);
    group.name=name;
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count;
      group.setMatrixAt(i,new T.Matrix4().makeRotationY(-a)
        .setPosition(radius*Math.cos(a),railY,radius*Math.sin(a)));
    }
    art.add(group);
    instances.push(group);
  }

  // Rectangular sections on concentric circles. Both wheel treads rest at y=0
  // in car space. The brass lips hide the ends of the timber sleepers.
  const deck=assembly();
  function ring(color,r,y,width,height){
    const a=r-width/2,b=r+width/2,lo=y-height/2,hi=y+height/2;
    const points=[[a,lo],[b,lo],[b,hi],[a,hi],[a,lo]].map(([x,v])=>new T.Vector2(x,v));
    const band=new T.LatheGeometry(points,144).toNonIndexed();
    band.computeVertexNormals();
    deck.add(band,color);
  }
  ring(ink,radius,-.85,4.12,.82);
  for(const side of [-1,1]){
    ring(steel,radius+side*1.34,-.1,.21,.2);
    ring(teal,radius+side*2.06,-.83,.14,.74);
    ring(cream,radius+side*2.08,-.51,.22,.17);
    ring(gold,radius+side*2.08,-1.18,.24,.12);
  }
  model(art,"checkout-viaduct",deck.build()).position.y=railY;
  const tie=assembly();
  tie.box(0xa55631,0,-.32,0,3.94,.24,.78);
  for(const side of [-1,1])tie.box(0xd39154,side*1.73,-.19,0,.22,.07,.32);
  repeat("checkout-ties",tie.build(),128);

  // One fluted pier per bay. Put the feet in the canal and brace the
  // beam along its tangent, leaving the four footbridges clear.
  const pier=assembly();
  pier.cylinder(ink,0,-8.51,0,1.47,1.64,.86,"y",12);
  pier.cylinder(teal,0,-7.95,0,1.31,1.48,.45,"y",12);
  pier.cylinder(gold,0,-7.68,0,1.29,1.29,.14,"y",12);
  pier.cylinder(cream,0,-5.12,0,.87,1.16,5.04,"y",12);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    pier.add(new T.BoxGeometry(.125,4.45,.115).rotateZ(.058).translate(1.0,-5.12,0).rotateY(a),0xc78755);
  }
  pier.cylinder(teal,0,-7.28,0,1.17,1.21,.56,"y",12);
  pier.cylinder(gold,0,-6.95,0,1.18,1.18,.11,"y",12);
  pier.cylinder(teal,0,-3.14,0,.98,1.02,.51,"y",12);
  pier.cylinder(gold,0,-3.45,0,1.01,1.01,.11,"y",12);
  pier.cylinder(gold,0,-2.66,0,1.07,1.07,.22,"y",12);
  pier.cylinder(teal,0,-2.26,0,1.56,1.05,.62,"y",12);
  pier.box(cream,0,-1.71,0,4,.46,2.54);
  pier.box(ink,0,-1.36,0,4.38,.24,2.82);
  for(const side of [-1,1]){
    pier.add(new T.BoxGeometry(.12,.69,.69).rotateX(.785),teal,side*.98,-3.67,0);
    pier.add(new T.BoxGeometry(.09,.42,.42).rotateX(.785),gold,side*1.053,-3.67,0);
    pier.box(teal,-.07,-2.13,side*2.06,.66,.37,3.88,0,-side*.46);
    pier.cylinder(gold,side*2.04,-1.7,0,.19,.19,.14,"x",8);
    for(const z of [-2.3,0,2.3]){
      const r=radius+side*2.16;
      pier.cylinder(gold,side*2.16-z*z/(2*r),-.86,z,.102,.102,.09,"x",6);
    }
  }
  repeat("checkout-piers",pier.build(),32);

  const loco=assembly();
  loco.box(ink,0,.93,0,2.5,.65,5.1,.18);
  loco.box(red,0,1.32,0,2.96,.39,5.38,.15);
  loco.box(gold,0,1.51,0,3,.11,5.36);
  loco.box(teal,0,2.72,-1.52,2.68,2.41,2.1,.21);
  loco.box(gold,0,3.96,-1.52,3.1,.17,2.64,.08);
  loco.box(ink,0,4.16,-1.52,3.28,.35,2.83,.17);
  loco.box(mint,0,4.36,-1.52,2.72,.12,2.24,.06);
  for(const side of [-1,1]){
    const x=side*1.34;
    loco.box(cream,x,3,-1.52,.09,1.43,1.59,.04);
    loco.box(ink,x*1.04,3,-1.52,.08,1.24,1.41);
    loco.box(0x489694,x*1.07,3.14,-1.52,.04,.88,1.23);
    for(const z of [-1.88,-1.23])loco.box(0xb4e4ce,x*1.09,3.23,z,.035,.63,.1,0,-.4);
    loco.box(gold,x*1.09,3,-1.52,.07,1.37,.1);
    loco.box(red,x,1.88,-1.52,.09,.27,1.65);
    for(const z of [-2.17,-.87])loco.cylinder(gold,side*1.4,1.88,z,.075,.075,.07,"x",8);
    loco.box(gold,x,1.64,-1.52,.12,.045,1.78);
    loco.box(teal,side*1.43,.98,-1.52,.46,.13,1.23);
    loco.box(gold,side*1.64,1,-1.52,.08,.11,1.25);
    // Winged brass badge between the boiler bands.
    loco.box(gold,side*1.034,2.36,.5,.06,.105,1.14);
    loco.add(new T.BoxGeometry(.09,.61,.61).rotateX(.785),gold,side*1.08,2.36,.5);
    loco.add(new T.BoxGeometry(.06,.45,.45).rotateX(.785),teal,side*1.14,2.36,.5);
    loco.cylinder(cream,side*1.18,2.36,.5,.126,.126,.05,"x",10);
    for(let i=0;i<4;i++)loco.box(wine,side*1.026,2.35,1.52+i*.17,.04,.39,.075);
    loco.cylinder(gold,side*1.04,1.77,1.03,.083,.083,2.79,"z",8);
    loco.cylinder(ink,side*.89,1.01,2.77,.26,.26,.36,"z",10);
    loco.cylinder(gold,side*.89,1.01,2.97,.19,.19,.06,"z",10);
  }
  loco.cylinder(red,0,2.36,.96,1.03,1.03,3.08,"z",24);
  for(const z of [-.18,1.18,2.34])loco.cylinder(gold,0,2.36,z,1.07,1.07,.13,"z",24);
  loco.cylinder(ink,0,2.36,2.53,.95,.95,.31,"z",24);
  loco.cylinder(gold,0,2.36,2.71,.67,.67,.18,"z");
  loco.cylinder(ink,0,3.64,1.68,.47,.34,.91);
  loco.cylinder(gold,0,4.05,1.68,.56,.56,.17);
  loco.cylinder(ink,0,4.21,1.68,.61,.54,.17);
  loco.cylinder(gold,0,3.48,.3,.28,.38,.4);
  loco.add(new T.SphereGeometry(.3,12,7),gold,0,3.68,.3);
  loco.box(gold,0,3,-2.58,2.08,1.43,.09);
  loco.box(ink,0,3,-2.65,1.92,1.25,.08);
  loco.box(gold,0,3,-2.72,.1,1.37,.08);
  for(let i=-3;i<=3;i++)loco.box(i%2?cream:red,i*.33,.64,2.82,.31,.68,.21,0,-.48);
  const engine=model(art,"checkout-engine",loco.build());
  const lamp=new T.Mesh(new T.SphereGeometry(.5,16,10),
    new T.MeshBasicMaterial({color:0xffefac,toneMapped:false}));
  lamp.scale.z=.43;
  lamp.position.set(0,2.36,2.8);
  engine.add(lamp);

  const cart=assembly();
  cart.box(ink,0,.93,0,2.55,.62,4.67,.16);
  cart.box(teal,0,1.36,0,3.04,.48,4.94,.17);
  cart.box(gold,0,1.58,0,3.06,.13,4.88);
  cart.box(ink,0,1.04,2.74,.41,.29,1.18);
  for(const side of [-1,1]){
    for(const y of [1.86,2.33])cart.box(0xce7130,side*1.46,y,0,.17,.38,4.6);
    for(const z of [-2.16,0,2.16])cart.box(cream,side*1.54,2.1,z,.17,1.19,.23);
    cart.box(teal,0,2.05,side*2.31,3.02,.97,.21);
  }
  if(!fruit){
    const berry=new T.SphereGeometry(1,18,12);
    const p=berry.attributes.position;
    for(let i=0;i<p.count;i++){
      const k=1.32*(1+.32*p.getY(i));
      p.setXYZ(i,p.getX(i)*k,p.getY(i)*1.57,p.getZ(i)*k);
    }
    berry.computeVertexNormals();
    cart.add(berry,red,0,3.22,0);
    for(let i=0;i<24;i++){
      const a=i*2.399,y=.83-i*.053,r=Math.sqrt(1-y*y)*1.32*(1+.32*y);
      cart.add(new T.SphereGeometry(.073,6,4).scale(1,1.54,1),cream,r*Math.cos(a),3.22+y*1.57,r*Math.sin(a));
    }
    for(let i=0;i<6;i++){
      const leaf=new T.SphereGeometry(1,8,5).scale(.4,.17,.91).rotateX(.35).translate(0,4.61,.56);
      cart.add(leaf,i%2?0x7dbd37:0x329c52,0,0,0).rotateY(i*Math.PI/3);
    }
    cart.cylinder(0x548548,0,4.97,0,.1,.19,.68);
  }
  const wagon=model(art,"checkout-wagon",cart.build());
  if(fruit){
    // The scan rests on its side with the leaves toward +X.
    fruit.rotation.z=Math.PI/2-.18;
    // Lift the photographed reds into the railway's warm enamel palette.
    for(const part of fruit.children)part.material.color.setRGB(2.35,1.65,1.45);
    const bounds=new T.Box3().setFromObject(fruit,true);
    const size=bounds.getSize(new T.Vector3());
    const mount=new T.Group();
    mount.scale.set(2.7/size.x,3.66/size.y,2.7/size.z);
    mount.position.y=1.65;
    fruit.position.set(-(bounds.min.x+bounds.max.x)/2,-bounds.min.y,-(bounds.min.z+bounds.max.z)/2);
    mount.add(fruit);
    wagon.add(mount);
  }

  const wheel=assembly();
  wheel.cylinder(ink,0,0,0,wheelRadius,wheelRadius,.32,"x",20);
  for(const side of [-1,1]){
    wheel.cylinder(red,side*.16,0,0,.54,.54,.07,"x");
    for(let i=0;i<4;i++)wheel.add(new T.BoxGeometry(.06,.094,.99).rotateX(i*Math.PI/4),gold,side*.2,0,0);
    wheel.cylinder(cream,side*.23,0,0,.19,.19,.09,"x",10);
  }
  const wheels=wheel.build(),axles=[];
  for(const car of [engine,wagon]){
    for(const x of [-1.34,1.34])for(const z of [-1.58,1.58]){
      const axle=model(car,"checkout-wheel",wheels);
      axle.position.set(x,wheelRadius,z);
      axles.push(axle);
    }
  }
  // The coupled axles share a crank angle, so the connecting rods translate
  // in a circle without changing length or rotating relative to the cab.
  const linkage=assembly();
  for(const side of [-1,1]){
    linkage.box(cream,side*1.65,0,0,.09,.14,3.16);
    for(const z of [-1.58,1.58]){
      linkage.cylinder(ink,side*1.61,0,z,.148,.148,.24,"x",10);
      linkage.cylinder(gold,side*1.75,0,z,.095,.095,.065,"x",8);
    }
  }
  const rods=model(engine,"checkout-rods",linkage.build());
  function place(car,a){
    car.position.set(radius*Math.cos(a),railY,radius*Math.sin(a));
    car.rotation.y=-a;
  }
  return {
    update(ms,reduced){
      const phase=reduced?1.2:ms*.00017+1.2;
      place(engine,phase);
      place(wagon,phase-.119);
      const angle=phase*radius/wheelRadius;
      for(const axle of axles)axle.rotation.x=angle;
      rods.position.set(0,wheelRadius+.37*Math.cos(angle),.37*Math.sin(angle));
    },
    dispose(){for(const batch of instances)batch.dispose();}
  };
}

// Continuous rounded rectangular section. The same profile follows the rim,
// tapered shell and bottom lip, so there are no gaps at the four corners.
function rim(w,d,r,thickness,height){
  const positions=[];
  function loop(inset,y){
    const points=[];
    for(let i=0;i<4;i++){
      for(let j=0;j<=5;j++){
        const a=(i+j/5)*halfPi;
        points.push([(i===0||i===3?w-r:r-w)+(r-inset)*Math.cos(a),y,
          (i<2?d-r:r-d)+(r-inset)*Math.sin(a)]);
      }
    }
    return points;
  }
  const rings=[loop(0,0),loop(0,height),loop(thickness,height),loop(thickness,0)];
  for(let i=0;i<4;i++){
    const a=rings[i],b=rings[(i+1)%4];
    for(let j=0;j<a.length;j++){
      const k=(j+1)%a.length;
      positions.push(...a[j],...b[j],...a[k],...b[j],...b[k],...a[k]);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  g.computeVertexNormals();
  return g;
}

export function buildMarketBasket(texture,halfWidth){
  const shell=assembly(), glow=assembly();
  const depth=3.78;
  shell.add(rim(halfWidth,depth,.95,.24,1.35),red,0,-1.45,0);
  shell.add(rim(halfWidth+.12,depth+.12,1.07,.5,.34),wine,0,-.48,0);
  shell.add(rim(halfWidth+.16,depth+.16,1.11,.56,.19),cream,0,-.19,0);
  shell.add(rim(halfWidth+.045,depth+.045,.995,.33,.135),gold,0,-1.46,0);
  // The handles lie down outside the opening. Leave the inside clear for carts.
  for(const side of [-1,1]){
    shell.box(gold,0,.11,side*(depth-.15),10.85,.22,.29,.105);
    shell.box(ink,0,.13,side*(depth-.15),4.2,.32,.42,.14);
    for(let j=-5;j<=5;j++)shell.box(teal,j*.31,.14,side*(depth-.15),.088,.35,.44);
    for(const end of [-1,1]){
      shell.box(gold,end*1.94,.13,side*(depth-.15),.15,.36,.46,.06);
      shell.box(wine,end*4.56,-.69,side*(depth-.09),1.26,1.11,.31,.13);
      shell.cylinder(gold,end*4.56,-.79,side*(depth+.07),.22,.22,.095,"z",10);
    }
    for(const end of [-1,1]){
      shell.box(gold,end*5.32,.115,side*1.93,.26,.23,3.6,.1);
      shell.box(ink,end*5.6,.1,side*.24,1.18,.34,.34,.11);
      shell.cylinder(gold,end*halfWidth,-.69,side*.24,.32,.32,.29,"x",12);
      shell.cylinder(ink,end*(halfWidth+.16),-.69,side*.24,.17,.17,.12,"x",10);
    }
  }
  // Wide vents and stout ribs keep the silhouette readable during a fall.
  for(let j=0;j<=3;j++){
    const inset=j*.19;
    shell.add(rim(halfWidth-inset,depth-inset,.94,.27,j===3?.69:.34),
      j===3?wine:red,0,-1.72-j*1.59,0);
  }
  for(const side of [-1,1]){
    for(let j=-5;j<=5;j++){
      shell.box(red,j,-3.74,side*(depth-.4),.36,4.88,.24,0,side*.119);
    }
    for(let j=-2;j<=2;j++){
      const rib=new T.BoxGeometry(.24,4.88,.37).rotateZ(-side*.119);
      shell.add(rib,red,side*(halfWidth-.4),-3.74,j);
    }
    // Corner posts join both banks of vents.
    for(const end of [-1,1]){
      const post=new T.BoxGeometry(.51,4.97,.64).rotateY(side*end*.785)
        .rotateX(side*.119).rotateZ(-end*.119);
      shell.add(post,wine,end*(halfWidth-.69),-3.76,side*(depth-.69));
    }
  }
  shell.box(wine,0,-6.56,0,11.44,.36,6.36,.17);
  // Brass oval with a pair of cherries on the street-facing side.
  shell.add(new T.SphereGeometry(1,24,10).scale(2.16,1.41,.22),gold,0,-3.62,depth-.21);
  shell.add(new T.SphereGeometry(1,24,10).scale(1.96,1.23,.19),teal,0,-3.62,depth-.09);
  for(const side of [-1,1]){
    shell.add(new T.BoxGeometry(.1,.99,.09).rotateZ(side*.48),cream,side*.23,-3.41,depth+.11);
    shell.add(new T.SphereGeometry(.49,12,8),red,side*.52,-3.96,depth+.18);
    shell.add(new T.SphereGeometry(.105,8,5),cream,side*.52-.14,-3.79,depth+.61);
  }
  shell.add(new T.SphereGeometry(1,10,6).scale(.53,.19,.12).rotateZ(.28),mint,.48,-2.9,depth+.12);

  // Recessed liner. The lane signal lights the inside lip and the arrows,
  // without putting an opaque plate across the basket opening.
  const liner=texture(512,256,ctx=>{
    const w=512,h=256;
    const shade=ctx.createRadialGradient(w*.5,h*.48,9,w*.5,h*.48,274);
    shade.addColorStop(0,"#291829");shade.addColorStop(1,"#601d30");
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    ctx.strokeStyle="#220f2390";ctx.lineWidth=5;
    for(let i=0;i<5;i++){
      ctx.beginPath();ctx.roundRect(10+i*14,10+i*14,w-20-i*28,h-20-i*28,24);ctx.stroke();
    }
  }).map;
  const floor=new T.Mesh(new T.PlaneGeometry(11.18,6.08),new T.MeshBasicMaterial({map:liner}));
  floor.rotation.x=-halfPi;
  floor.position.y=-6.31;
  const lip=depth-.27;
  shell.box(ink,0,-.86,lip,10.64,.78,.1,.05);
  for(const side of [-1,1]){
    glow.box(cream,side*3.84,-.87,lip-.066,2.23,.17,.04);
    for(const x of [-1.6,0,1.6]){
      glow.add(new T.BoxGeometry(.74,.18,.055).rotateZ(side*.46),cream,x+side*.295,-.84,lip-.069);
    }
  }
  glow.add(rim(halfWidth-.32,depth-.32,.63,.13,.12),cream,0,-.04,0);
  const body=new T.Mesh(shell.build(),new T.MeshStandardMaterial({vertexColors:true,roughness:.36}));
  body.name="checkout-basket";
  const lightGeometry=glow.build();
  return function attach(bag){
    bag.add(body.clone(),floor.clone());
    const light=new T.Mesh(lightGeometry,new T.MeshBasicMaterial({
      color:0xffbc39,transparent:true,opacity:0,depthWrite:false,toneMapped:false
    }));
    light.name="checkout-mouth";
    bag.add(light);
    return light;
  };
}
