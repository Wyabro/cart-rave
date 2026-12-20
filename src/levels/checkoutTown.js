import * as T from "three";

// The storefronts face inwards at radius 71. The pavement, road and canal
// share their centre with the toy train. All dimensions are in arena units.
export function buildCheckoutTown({art, texture, mesh, group, block, economy}) {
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
    }
    for(let i=0;i<224;i++) {
      c.rotate(Math.PI/112);
      c.fillStyle="#96685955"; c.fillRect(61,0,17.5,.09);
    }
    disc(61,"#ffe4b8"); disc(60.4,"#63757a"); disc(53.6,"#fff0bd");
    disc(53,"#df9666"); disc(51,"#417d76"); disc(39,"#db9c6a");
    disc(37,"#75ac74"); disc(31,"#558975");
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

  // Two independently moving layers of ripples, with a raised stone edge.
  const waves=texture(512,512,c=>{
    c.fillStyle="#38bdb5";c.fillRect(0,0,512,512);
    c.lineCap="round";
    for(let i=0;i<245;i++){
      const x=i*149.67%512,y=i*i*11.03%512;
      c.lineWidth=1+i%5;
      c.strokeStyle=["#18778b73","#85e7ca90","#fffcd5a0"][i%3];
      for(const start of [x,x-512]){
        c.beginPath(); c.moveTo(start,y);
        c.quadraticCurveTo(start+10,y+5,start+21+i%29,y);c.stroke();
      }
    }
  }).map;
  waves.wrapS=waves.wrapT=T.RepeatWrapping;
  waves.repeat.set(8,8);
  const water=mesh(art,new T.RingGeometry(38.2,51.8,160),new T.MeshStandardMaterial({
    map:waves,roughness:.22,metalness:.15,bumpMap:economy?null:waves,bumpScale:.13
  }),0,-11.64,0);
  water.name="checkout-canal";
  water.rotation.x=-Math.PI/2;
  const foam=mesh(art,new T.RingGeometry(38.4,51.6,160),new T.MeshBasicMaterial({
    map:waves,transparent:true,opacity:.24,depthWrite:false,blending:T.AdditiveBlending
  }),0,-11.61,0);
  foam.rotation.x=-Math.PI/2;
  for(const radius of [38.2,51.8]){
    const curb=mesh(art,new T.TorusGeometry(radius,.54,8,160),
      new T.MeshStandardMaterial({color:0xffd19d}),0,-11.74,0);
    curb.rotation.x=-Math.PI/2;
  }

  const columns=[], jets=[], pools=[], sprays=[];
  const bead=new T.SphereGeometry(1,8,6);
  const froth=new T.MeshBasicMaterial({color:0xb6fff4});
  const surface=new T.CircleGeometry(1.75,24);
  const lip=new T.TorusGeometry(1.84,.13,8,24);
  const brass=new T.MeshStandardMaterial({color:0xffb53a,roughness:.29,metalness:.4});
  const poolMaterial=new T.MeshBasicMaterial({color:0xd9fff7,transparent:true,opacity:.66,depthWrite:false});
  const spoutMaterial=new T.MeshStandardMaterial({color:0x5bdedd,roughness:.16,emissive:0x10585c});
  const stream=new T.TubeGeometry(new T.QuadraticBezierCurve3(
    new T.Vector3(0,0,0),new T.Vector3(1.85,6,0),new T.Vector3(3.7,-1.52,0)),16,.13,6,false);
  const poolGeometry=new T.RingGeometry(.87,1,28);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.098;
    const crossing=group(art,45*Math.sin(a),-11.1,45*Math.cos(a),a);
    crossing.userData.townDetail = true;
    block(crossing,0,0,0,5.2,.6,16.8,0xc77751,.15);
    for(const z of [-7.8,7.8])block(crossing,0,-.64,z,5.22,1,1.32,0xf6c891);
    for(const side of [-1,1]){
      block(crossing,2.43*side,1.1,0,.31,.32,16.75,0xffd788,.1);
      for(const z of [-7,0,7])block(crossing,2.43*side,.64,z,.32,1,.34,0x286e68);
    }
    const angle=i*Math.PI/2+Math.PI/4;
    const fountain=group(art,42*Math.sin(angle),-11.6,42*Math.cos(angle),angle);
    const basin=mesh(fountain,new T.CylinderGeometry(1.9,1.28,1.45,16),
      new T.MeshStandardMaterial({color:0xffd899}),0,.46,0);
    mesh(fountain,lip,brass,0,1.18,0).rotation.x=-Math.PI/2;
    mesh(fountain,surface,spoutMaterial,0,1.2,0).rotation.x=-Math.PI/2;
    columns.push(mesh(fountain,new T.CylinderGeometry(.23,.4,1,10),spoutMaterial,0,1,0));
    const spray=new T.InstancedMesh(bead,froth,13);
    const drop=new T.Object3D();
    for(let j=0;j<spray.count;j++){
      const a=j*2.4, r=j*.093;
      drop.position.set(r*Math.cos(a),r*(3-3.5*r),r*Math.sin(a));
      drop.scale.setScalar(j===0?.31:.085+.072*(j%3));
      drop.scale.y*=1.42;
      drop.updateMatrix();
      spray.setMatrixAt(j,drop.matrix);
    }
    fountain.add(spray);
    sprays.push(spray);
    for(const side of [-1,1]){
      const jet=mesh(fountain,stream,spoutMaterial,0,basin.position.y+.65,0);
      jet.rotation.y=side<0?Math.PI:0;
      jets.push(jet);
      const pool=mesh(fountain,poolGeometry,poolMaterial,side*3.7,.08,0);
      pool.rotation.x=-Math.PI/2;
      pools.push(pool);
    }
  }

  // A distant ridge and striped hot-air balloons surround the shop roofs.
  const ridge=new T.InstancedMesh(new T.SphereGeometry(1,12,8),
    new T.MeshBasicMaterial({fog:false}),32);
  const dummy=new T.Object3D();
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    dummy.position.set(221*Math.sin(a),-19,221*Math.cos(a));
    dummy.scale.set(57,33+10*Math.sin(i*1.9)+10*Math.cos(i*.47),48);
    dummy.updateMatrix();
    ridge.setMatrixAt(i,dummy.matrix);
    ridge.setColorAt(i,new T.Color(i%2?0x94bab6:0xabc8bc));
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
    }).map;
    mesh(balloon,balloonGeo,new T.MeshStandardMaterial({map:cloth,fog:false}),0,0,0);
    block(balloon,0,-8.1,0,2,1.4,1.6,0x995728,.18);
    for(const side of [-1,1])block(balloon,side*.72,-6.65,0,.15,1.75,.15,0x53454c);
    balloons.push({balloon,y:balloon.position.y});
  }
  return {
    update(ms,reduced){
      const t=reduced?0:ms*.001;
      waves.offset.set((t*.026)%1,(t*.013)%1);
      foam.rotation.z=t*.009;
      columns.forEach((column,i)=>{
        const h=4.5+1.65*Math.sin(2*t+i);
        column.scale.y=h;column.position.y=1+h*.5;
        sprays[i].position.y=1+h;
        sprays[i].rotation.y=t*1.4;
      });
      jets.forEach((jet,i)=>{
        jet.scale.y=.91+.14*Math.sin(t*2+i);
        pools[i].scale.setScalar(.95+.32*Math.sin(3*t+i));
      });
      for(const {balloon,y} of balloons)balloon.position.y=y+1.7*Math.sin(t*.37+y);
    },
    dispose(){ridge.dispose();for(const spray of sprays)spray.dispose();}
  };
}
