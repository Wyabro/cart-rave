import { checkoutJetMaterial, checkoutWaterMaterial } from "./checkoutWater.js";
import * as T from "three";
import { buildMarketPlane } from "./checkoutProps.js";

// Two small flights of gulls below the balloons. The curved wings have
// depth along the flight path so the birds also read from the side.
function marketFlights(art){
  const plane=buildMarketPlane();
  const wing=new T.BufferGeometry();
  wing.setAttribute("position",new T.Float32BufferAttribute([
    0,0,-.33, 0,.12,.45, .82,.61,-.18, .87,.77,.22, 1.97,.21,-.37,
    0,.04,1.02, 0,-.14,0, .16,.03,.05,
  ],3));
  wing.setIndex([0,1,2,2,1,3,2,3,4, 1,5,6,1,6,7,5,7,6]);
  const flock=new T.InstancedMesh(wing,new T.MeshBasicMaterial({color:0x274358,side:T.DoubleSide}),16);
  flock.name="checkout-gulls";
  // The formation circles the market. Its initial bounds do not follow it.
  flock.frustumCulled=false;
  art.add(plane,flock);
  const dummy=new T.Object3D();
  function update(t){
    const a=t*.095-3.05;
    // Leave the upper flock clear of the undercarriage at the low point.
    plane.position.set(103*Math.sin(a),40+4*Math.sin(a*3),103*Math.cos(a));
    // Pitch follows the climb. Bank toward the centre of the turn.
    plane.rotation.set(-Math.atan2(12*Math.cos(a*3),103),a+Math.PI/2,-.16+.12*Math.sin(a*2),"YXZ");
    plane.children[0].rotation.z=t*22;
    for(let i=0;i<8;i++){
      const j=i%4;
      const angle=(i<4?2.4:6.07)-t*.04+j*.043;
      const turn=t*.32+i*.12;
      const radius=87+(j%2?1:-1)*j*2.6+11*Math.sin(turn);
      const heading=angle+Math.atan2(-.04*radius,3.52*Math.cos(turn));
      const phase=t*1.63+i*2.7;
      const y=(i<4?26.5:28)+Math.sin(phase)*.78+j*.7;
      const beat=.49*Math.sin(t*6+i)*Math.max(0,Math.cos(phase));
      dummy.position.set(radius*Math.sin(angle),y,radius*Math.cos(angle));
      dummy.scale.setScalar(1.12+.18*Math.cos(i*3));
      for(let side=0;side<2;side++){
        const bank=.24*Math.sin(turn)*(side?1:-1);
        dummy.rotation.set(0,heading+side*Math.PI,beat+.11+bank,"YXZ");
        dummy.updateMatrix();
        flock.setMatrixAt(i*2+side,dummy.matrix);
      }
    }
    flock.instanceMatrix.needsUpdate=true;
  }
  update(0);
  return {update,dispose(){flock.dispose();}};
}

// The storefronts face inwards at radius 71. The pavement, road and canal
// share their centre with the toy train. All dimensions are in arena units.
export function buildCheckoutTown({art, texture, mesh, group, block, economy, tsl}) {
  const size = economy ? 1024 : 2048;
  const street = texture(size, size, c => {
    c.translate(size/2,size/2);
    c.scale(size/216,size/216);
    function disc(radius, color) {
      c.beginPath(); c.arc(0,0,radius,0,Math.PI*2);
      c.fillStyle=color; c.fill();
    }
    disc(109,"#79aa7a");
    disc(79,"#a07868");
    disc(78.6,"#f0be92");
    for(let i=0;i<10;i++){
      const r=61+i*1.8;
      c.strokeStyle="#ad80694f"; c.lineWidth=.11;
      c.beginPath(); c.arc(0,0,r,0,Math.PI*2); c.stroke();
      c.save();
      if(i%2)c.rotate(Math.PI/224);
      for(let j=0;j<224;j++){
        c.rotate(Math.PI/112);
        c.fillStyle=["#ffe4a835","#fff9ca22","#92302d19","#9d583015","#ffffff09"][(i*7+j*j+j*i)%5];
        c.fillRect(r,.05,1.7,r*Math.PI/112-.1);
        c.fillStyle="#96685966";c.fillRect(r,0,1.76,.11);
        c.fillStyle="#ffefd580";c.fillRect(r+.06,.14,1.68,.09);
      }
      c.restore();
    }
    disc(63,"#b45e4b");disc(62.78,"#f9d184");disc(62.52,"#387873");
    for(let j=0;j<112;j++){
      c.rotate(Math.PI/56);
      c.save();c.translate(61.74,0);c.rotate(Math.PI/4);
      c.fillStyle="#ffe6b3";c.fillRect(-.42,-.42,.84,.84);c.restore();
    }
    disc(61,"#ffe4b8"); disc(60.4,"#63757a"); disc(53.6,"#fff0bd");
    disc(53,"#df9666"); disc(51,"#417d76"); disc(39,"#db9c6a");
    // Kerbstones, drains and patched asphalt. Keep the crossings clear.
    c.save();c.rotate(-.098);
    for(let i=0;i<144;i++){
      c.rotate(Math.PI/72);
      for(const r of [53,60.4]){
        c.fillStyle="#90482999";c.fillRect(r,0,.6,.13);
        c.fillStyle="#fff0c577";c.fillRect(r,.12,.6,.14);
      }
      if(i%18===4){
        c.fillStyle="#2d414a";c.fillRect(59.47,-1,.93,2);
        c.fillStyle="#91a099";
        for(let j=0;j<5;j++)c.fillRect(59.55,-.83+j*.37,.77,.14);
      }
      if(i%11===3){
        c.fillStyle="#34445033";c.fillRect(54.16,0,1.84,2.6);
      }
    }
    for(const r of [54.72,55.78,58.17,59.31]){
      c.strokeStyle="#29384525";c.lineWidth=.28;
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
    }
    c.restore();
    // A tiled service court under the counter, with the same diamond
    // border as the outside pavement. Keep the deep centre in shade.
    disc(37,"#b86849");disc(36.72,"#ffe3a3");disc(36.42,"#32746e");
    for(let j=0;j<64;j++){
      c.rotate(Math.PI/32);
      c.save();c.translate(35.68,0);c.rotate(Math.PI/4);
      c.fillStyle="#ffd382";c.fillRect(-.4,-.4,.8,.8);c.restore();
    }
    disc(35,"#ffe3a3");disc(34.7,"#975942");
    c.save();
    c.beginPath();c.arc(0,0,34.7,0,2*Math.PI);c.clip();
    c.rotate(Math.PI/4);
    for(let i=-12;i<12;i++)for(let j=-12;j<12;j++){
      c.fillStyle=(i+j)%2?"#e7b780":"#f7d395";
      c.fillRect(3*i,3*j,2.92,2.92);
    }
    const occlusion=c.createRadialGradient(0,0,10,0,0,35);
    occlusion.addColorStop(0,"#172535df");occlusion.addColorStop(.65,"#234450aa");
    occlusion.addColorStop(1,"#62282c00");
    c.fillStyle=occlusion;c.fillRect(-36,-36,72,72);
    c.restore();
    // Match the four zebra crossings to the bridge centre lines.
    for(let i=0;i<84;i++){
      c.rotate(Math.PI/42);
      c.fillStyle="#ffeca4"; c.fillRect(56.89,-1.1,.22,2.2);
    }
    c.rotate(Math.PI/2-.098);
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2);
      c.fillStyle="#fff1d0";
      for(let j=0;j<7;j++)c.fillRect(53.95+j*.88,-1.95,.46,3.9);
      c.fillStyle="#cf936d";
      c.fillRect(61,-3.25,13,6.5);
      c.fillStyle="#ffe5bd";
      for(let j=0;j<6;j++)c.fillRect(61+j*2.13,-3.16,2,6.32);
    }
    c.rotate(-Math.PI/2+.098);
    for(let i=0;i<32000;i++){
      const x=(i*153.791)%216-108, y=(i*i*.1371)%216-108;
      c.fillStyle=i%3?"#37314620":"#fff5d840";c.fillRect(x,y,.22,.18);
    }
  }).map;
  const plaza=mesh(art,new T.CircleGeometry(108,128),new T.MeshStandardMaterial({
    map:street,roughness:.83
  }),0,-12.09,0);
  plaza.rotation.x=-Math.PI/2;
  plaza.name="checkout-plaza";

  // Reflect a small painted panorama. No second scene render or camera readback.
  const sky=texture(512,256,c=>{
    const g=c.createLinearGradient(0,0,0,256);
    for(const [p,color] of [[0,"#52d7ff"],[.36,"#c9f8ff"],[.5,"#fff4bc"],[.6,"#13556e"],[1,"#042439"]])
      g.addColorStop(p,color);
    c.fillStyle=g;c.fillRect(0,0,512,256);
    for(let i=0;i<32;i++){
      const h=16+(i*23)%33;
      c.fillStyle=["#145064","#20797b","#d57e54","#133953"][i%4];
      c.fillRect(i*16,136-h,16,h+32);
      c.fillStyle="#ffdc92";c.fillRect(i*16+3,141-h,9,4);
    }
    for(let i=0;i<13;i++){
      c.fillStyle="#ffffff";c.beginPath();
      c.ellipse(20+i*39,25+(i*37)%56,13+i%4*3,5,0,0,Math.PI*2);c.fill();
    }
  }).map;
  sky.mapping=T.EquirectangularReflectionMapping;
  const point=new T.Vector3();
  const canal=checkoutWaterMaterial(tsl,false);
  const bowls=checkoutWaterMaterial(tsl,true);
  const channel=new T.RingGeometry(38.2,51.8,economy?384:768,economy?20:40);
  const water=mesh(art,channel,canal.material,0,-11.64,0);
  water.name="checkout-canal";
  water.rotation.x=-Math.PI/2;
  for(const radius of [38.2,51.8]){
    const curb=mesh(art,new T.TorusGeometry(radius,.54,8,160),
      new T.MeshStandardMaterial({color:0xffd19d}),0,-11.74,0);
    curb.rotation.x=-Math.PI/2;
  }

  const fountains=[];
  const bead=new T.SphereGeometry(1,10,7);
  // Negative flow coordinates select the free droplet shading.
  for(let i=0;i<bead.attributes.uv.count;i++)bead.attributes.uv.setX(i,-1);
  const brass=new T.MeshStandardMaterial({color:0xffc647,emissive:0x643407,roughness:.27,metalness:.43,envMap:sky});
  const ceramic=new T.MeshStandardMaterial({color:0xffe2ac,roughness:.35});
  const enamel=new T.MeshStandardMaterial({color:0x409694,roughness:.23,envMap:sky});
  const jets=checkoutJetMaterial(tsl);
  const lathe=profile=>new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),32);
  const bowl=lathe([[.96,-.2],[1.24,.25],[1.28,.54],[1.94,1],[2.06,1.21],[1.84,1.22],[1.65,.8],[0,.8]]);
  const stem=lathe([[.72,1],[.7,1.5],[.42,1.82],[.32,2.84],[.52,3.16],[1.14,3.46],[1.26,3.74],[1.04,3.74],[0,3.38]]);
  const band=new T.TorusGeometry(1,.075,8,32);
  const surface=new T.RingGeometry(.001,1,48,12);
  const arc=new T.QuadraticBezierCurve3(new T.Vector3(0,3.76,0),
    new T.Vector3(2.16,6.4,0),new T.Vector3(4.32,-.08,0));
  // Equal time steps along each parabola. Narrow the fast downhill
  // section and break up the silhouette without moving either endpoint.
  function flowGeometry(path,radius,steps){
    const sides=economy?7:12;
    const geometry=new T.TubeGeometry(path,steps,radius,sides,false);
    const {position,normal,uv}=geometry.attributes;
    const axis=new T.Vector3();
    for(let i=0;i<=steps;i++){
      const u=i/steps;
      path.getPoint(u,point);
      path.getTangent(u,axis);
      const w=radius*(1.14-.52*u+.19*Math.sin(Math.PI*u));
      for(let j=0;j<=sides;j++){
        const k=i*(sides+1)+j, angle=j*Math.PI*2/sides;
        const x=-Math.cos(angle)*axis.y,y=Math.cos(angle)*axis.x,z=-Math.sin(angle);
        normal.setXYZ(k,x,y,z);
        position.setXYZ(k,point.x+x*w,point.y+y*w,z*w);
        uv.setXY(k,u,j/sides);
      }
    }
    return geometry;
  }
  const stream=flowGeometry(arc,.133,economy?40:80);
  const plume=lathe(Array.from({length:49},(_,i)=>{
    const u=i/48;
    return [.11+.1*Math.exp(-u*9)+.09*u**6,u];
  }));
  const plumeUV=plume.attributes.uv;
  for(let i=0;i<plumeUV.count;i++)plumeUV.setXY(i,plumeUV.getY(i),plumeUV.getX(i));
  // Narrow spillways leave the enamel stem visible between the falls.
  const overflow=new T.QuadraticBezierCurve3(new T.Vector3(1,3.76,0),
    new T.Vector3(1.5,4.34,0),new T.Vector3(1.55,1.16,0));
  const spill=flowGeometry(overflow,.084,economy?26:52);
  const drop=new T.Object3D();
  const count=economy?8:16;
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.098;
    const crossing=group(art,45*Math.sin(a),-11.1,45*Math.cos(a),a);
    crossing.userData.townDetail = true;
    // Leave the last board's width for the steps on each bank.
    block(crossing,0,0,0,5.2,.6,15.1,0xc77751,.15);
    for(let j=-9;j<=9;j++){
      block(crossing,0,.306,j*.79,4.86,.07,.74,j%3?0xe89959:0xd98753);
    }
    for(const z of [-6.95,6.95])block(crossing,0,-.64,z,5.22,1,1.32,0xf6c891);
    for(const side of [-1,1]){
      block(crossing,2.43*side,1.1,0,.31,.32,15.06,0xffd788,.1);
      block(crossing,2.43*side,.65,0,.16,.13,15,0xa94933);
      for(const z of [-7.28,-3.64,0,3.64,7.28]){
        block(crossing,2.43*side,.79,z,.37,1.36,.37,0x286e68);
        block(crossing,2.43*side,1.49,z,.44,.16,.44,0xffce65);
      }
    }
    const angle=i*Math.PI/2+Math.PI/4;
    const fountain=group(art,42*Math.sin(angle),-11.6,42*Math.cos(angle),angle);
    const fixed=group(art,fountain.position.x,fountain.position.y,fountain.position.z,angle);
    fixed.userData.townDetail=true;
    mesh(fixed,bowl,ceramic,0,0,0);
    mesh(fixed,stem,enamel,0,0,0);
    for(const [y,r] of [[.54,1.27],[1.22,1.99],[1.54,.63],[3.14,.5],[3.73,1.2]]){
      const rim=mesh(fixed,band,brass,0,y,0);
      rim.rotation.x=-Math.PI/2;rim.scale.set(r,r,1);
    }
    for(const [y,r] of [[1.16,1.86],[3.69,1.1]]){
      const pool=mesh(fixed,surface,bowls.material,0,y,0);
      pool.rotation.x=-Math.PI/2;pool.scale.setScalar(r);
    }
    for(const side of [-1,1]){
      const jet=mesh(fixed,stream,jets.material,0,0,0);
      jet.rotation.y=side<0?Math.PI:0;
    }
    for(let j=0;j<6;j++){
      const fall=mesh(fixed,spill,jets.material,0,0,0);
      fall.rotation.y=(j+.5)*Math.PI/3;
    }
    const crown=mesh(fountain,plume,jets.material,0,3.68,0);
    crown.name="checkout-plume";
    const spray=new T.InstancedMesh(bead,jets.material,count*3+12);
    spray.name="checkout-spray";
    // These bounds include the entire flight, including the highest spray.
    spray.boundingSphere=new T.Sphere(new T.Vector3(0,3,0),7);
    fountain.add(spray);
    fountains.push({crown,spray});
  }

  function animateFountains(t){
    fountains.forEach(({crown,spray},i)=>{
      const time=t+i*.41;
      const height=2.15+.45*Math.sin(time*2.1);
      crown.scale.y=height;
      let index=0;
      function sparkle(x,y,z,r,h,tilt=0){
        drop.rotation.z=tilt;
        drop.position.set(x,y,z);drop.scale.set(r,h,r);drop.updateMatrix();
        spray.setMatrixAt(index++,drop.matrix);
      }
      for(let j=0;j<count;j++){
        const u=(time*1.14+j/count)%1, a=j*2.4+i;
        const r=.074+u*(.68+.15*(j%3));
        sparkle(r*Math.cos(a),3.68+height*(1-u*u)+(1.3+j%4*.42)*u*(1-u),r*Math.sin(a),.034+.013*(j%4),.06+.08*u);
      }
      for(let k=0;k<2;k++){
        const sign=k?1:-1;
        for(let j=0;j<count;j++){
          const u=(time*1.6+j/count)%1,a=j*2.4;
          if(j%4===0){
            const flight=(t*.89+j/count+k*.1)%1;
            arc.getPoint(flight,point);
            sparkle(sign*point.x,point.y+.24*Math.sin(flight*Math.PI),.26*flight*Math.sin(a),
              .041,.063+.07*flight,-sign*Math.atan2(4.32,5.28-18.24*flight));
          }else{
            const r=.12+u*(.54+.12*(j%3));
            sparkle(sign*4.32+r*Math.cos(a),.04+u*(1-u)*(1.6+j%4),r*Math.sin(a),.044+.011*(j%4),.082);
          }
        }
      }
      for(let j=0;j<6;j++){
        const a=(j+.5)*Math.PI/3, u=(time*1.35+j*.38)%1;
        overflow.getPoint(u,point);
        sparkle(point.x*Math.cos(a),point.y,-point.x*Math.sin(a),.054,.092);
        sparkle(1.56*Math.cos(a),1.19+.7*u*(1-u),-1.56*Math.sin(a),.092,.08);
      }
      spray.instanceMatrix.needsUpdate=true;
    });
  }

  // A distant ridge and striped hot-air balloons surround the shop roofs.
  // A soft blue shadow below the sunlit ridge keeps the nearer farms distinct.
  // Paint the folds and snow once. Turn each instance to vary the skyline.
  const mountain=new T.SphereGeometry(1,24,16);
  const pos=mountain.attributes.position;
  const tint=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const shadow=new T.Color(0x71a4ac),stone=new T.Color(0xb3ccc2),snow=new T.Color(0xfff3d9);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const a=Math.atan2(z,x);
    const fold=.09*Math.sin(5*a)+.055*Math.cos(8*a);
    const width=(1+fold)*(1-.47*Math.max(y,0));
    pos.setXYZ(i,x*width+.13*y,y,z*width);
    const frost=T.MathUtils.smoothstep(y+fold*.67,.824,.9);
    const color=shadow.clone().lerp(stone,Math.max(y,0)).lerp(snow,frost);
    color.multiplyScalar(1+fold*(1-y*y)*1.6);
    tint.setXYZ(i,color.r,color.g,color.b);
  }
  mountain.setAttribute("color",tint);
  const ridge=new T.InstancedMesh(mountain,new T.MeshBasicMaterial({fog:false,vertexColors:true}),32);
  const dummy=new T.Object3D();
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    dummy.position.set(221*Math.sin(a),-19,221*Math.cos(a));
    dummy.scale.set(69,44+16*Math.sin(i*1.9)+13*Math.cos(i*.47),59);
    dummy.rotation.y=i*2.4;
    dummy.updateMatrix();
    ridge.setMatrixAt(i,dummy.matrix);
    ridge.setColorAt(i,new T.Color(i%2?0xe1f3ff:0xfff9ef));
  }
  art.add(ridge);
  const balloons=[];
  const profile=[[.85,-6],[1.2,-5],[3.7,-2],[4.5,.25],[4.2,2.5],[3.1,4],[1.5,4.8],[0,5]]
    .map(([x,y])=>new T.Vector2(x,y));
  const balloonGeo=new T.LatheGeometry(profile,32);
  for(const [i,color] of ["#d13550","#148f91","#f38038","#b9456d"].entries()){
    const a=[.68,1.97,3.97,5.21][i];
    const balloon=group(art,124*Math.sin(a),[25,17,28,19][i],124*Math.cos(a),a);
    const cloth=texture(256,128,c=>{
      c.fillStyle="#fff0bc";c.fillRect(0,0,256,128);
      c.fillStyle=color;
      for(let x=0;x<256;x+=32)c.fillRect(x,0,16,128);
      c.fillRect(0,83,256,12);
      c.fillStyle="#edb647";c.fillRect(0,95,256,3);
      c.fillRect(0,78,256,3);
      for(let x=0;x<256;x+=16){
        c.fillStyle="#4c273435";c.fillRect(x,0,2,128);
        c.save();c.translate(x+8,89);c.rotate(Math.PI/4);
        c.fillStyle="#fff0bc";c.fillRect(-3,-3,6,6);c.restore();
      }
    }).map;
    mesh(balloon,balloonGeo,new T.MeshStandardMaterial({map:cloth,fog:false}),0,0,0);
    block(balloon,0,-8.1,0,2,1.4,1.6,0x995728,.18);
    for(const side of [-1,1])block(balloon,side*.72,-6.65,0,.15,1.75,.15,0x53454c);
    balloons.push({balloon,y:balloon.position.y});
  }
  const flights=marketFlights(art);
  let parked=false;
  return {
    update(ms,reduced){
      if(reduced && parked)return;
      parked=reduced;
      const t=reduced?0:ms*.001;
      jets.time.value=canal.time.value=bowls.time.value=t;
      animateFountains(t);
      flights.update(t);
      for(const {balloon,y} of balloons)balloon.position.y=y+1.7*Math.sin(t*.37+y);
    },
    dispose(){
      flights.dispose();
      ridge.dispose();
      for(const {spray} of fountains)spray.dispose();
    }
  };
}
