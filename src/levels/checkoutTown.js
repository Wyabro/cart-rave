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
  // Periodic wave slopes and refracted light drift independently.
  const n=economy?128:256, pixels=new Uint8Array(n*n*4);
  const waves=texture(n,n,c=>{
    c.fillStyle="#22acc3";c.fillRect(0,0,n,n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=i*2*Math.PI/n,y=j*2*Math.PI/n,k=(j*n+i)*4;
      const a=4*x+3*y+1.4*Math.sin(5*y-x), b=7*y-2*x+Math.sin(6*x+y);
      const u=Math.sin(a)+.46*Math.cos(9*x+5*y),v=Math.cos(b)+.36*Math.sin(3*x+14*y);
      pixels[k]=128+52*u;pixels[k+1]=128+54*v;pixels[k+2]=243;pixels[k+3]=255;
      const focus=Math.abs(Math.cos(a)+Math.sin(b)+.34*Math.sin(x*7+y*6));
      if(focus<.16){
        c.fillStyle=focus<.055?"#84ecdf":"#4bc6c9";c.fillRect(i,j,1,1);
      }
    }
  }).map;
  const slopes=new T.DataTexture(pixels,n,n);
  slopes.magFilter=T.LinearFilter;slopes.minFilter=T.LinearMipmapLinearFilter;
  slopes.generateMipmaps=true;slopes.needsUpdate=true;
  for(const map of [waves,slopes]){
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.set(8,8);
  }
  const channel=new T.RingGeometry(38.2,51.8,320,16);
  const colors=[],point=new T.Vector3();
  for(let i=0;i<channel.attributes.position.count;i++){
    point.fromBufferAttribute(channel.attributes.position,i);
    const r=point.length(),angle=Math.atan2(point.y,point.x);
    const edge=Math.min(r-38.2,51.8-r);
    const pier=Math.hypot(r-48,3*Math.sin(angle*16));
    const depth=.4+.6*Math.min(1,edge/2);
    const shade=.48+.52*T.MathUtils.smoothstep(pier,1.4,3);
    colors.push(depth*shade,depth*shade,shade);
  }
  channel.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  const wet={envMap:sky,envMapIntensity:2.6,roughness:.145,metalness:.14};
  const water=mesh(art,channel,new T.MeshStandardMaterial({
    ...wet,emissive:0x093e49,map:waves,vertexColors:true,normalMap:slopes,normalScale:new T.Vector2(.55,.72)
  }),0,-11.64,0);
  water.name="checkout-canal";
  water.rotation.x=-Math.PI/2;
  // Soft, broken reflections of the viaduct feet. Fade them toward the
  // middle of the channel and leave a light fringe where water meets stone.
  const reflections=texture(512,256,c=>{
    const rand=i=>.5+.5*Math.sin(i*172.47+Math.cos(i*.8)*20);
    for(let y=0;y<256;y++){
      const d=y/256, x=256+Math.sin(y*.31)*14+Math.sin(y*.93)*11;
      const w=(80+rand(y)*27)*(1-.65*d);
      c.globalAlpha=.54*(1-d)*(1-d);
      c.fillStyle=y<55?"#073e4d":rand(y)<.55?"#ffe599":"#125669";
      c.fillRect(x-w,y,2*w,1);
      c.globalAlpha=.34*(1-d);
      c.fillStyle="#e0ffff";
      c.fillRect(x-w-11,y,rand(y+3)*38,1);
    }
    c.globalAlpha=.75;
    c.strokeStyle="#aeffff";c.lineWidth=3;
    for(let i=0;i<3;i++){
      c.beginPath();c.ellipse(256,0,94+i*10,65+i*6,0,.24+i*.53,2.89-i*.21);c.stroke();
    }
  }).map;
  const echoes=new T.InstancedMesh(new T.PlaneGeometry(8,6),
    new T.MeshBasicMaterial({map:reflections,transparent:true,depthWrite:false,opacity:.85}),32);
  const echo=new T.Object3D();
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    echo.position.set(45*Math.sin(a),-11.62,45*Math.cos(a));
    echo.rotation.set(-Math.PI/2,a,Math.PI,"YXZ");
    echo.updateMatrix();echoes.setMatrixAt(i,echo.matrix);
  }
  art.add(echoes);
  for(const radius of [38.2,51.8]){
    const curb=mesh(art,new T.TorusGeometry(radius,.54,8,160),
      new T.MeshStandardMaterial({color:0xffd19d}),0,-11.74,0);
    curb.rotation.x=-Math.PI/2;
  }

  const fountains=[];
  const bead=new T.SphereGeometry(1,8,6);
  const froth=new T.MeshBasicMaterial({color:0xddffff});
  const brass=new T.MeshStandardMaterial({color:0xffc647,emissive:0x643407,roughness:.27,metalness:.43,envMap:sky});
  const ceramic=new T.MeshStandardMaterial({color:0xffe2ac,roughness:.35});
  const enamel=new T.MeshStandardMaterial({color:0x409694,roughness:.23,envMap:sky});
  const ringMaterial=new T.MeshBasicMaterial({color:0xbaffff,transparent:true,opacity:.62,depthWrite:false});
  const spout=new T.MeshStandardMaterial({...wet,color:0x80fbff,emissive:0x2fbbd1,transparent:true,opacity:.82,side:T.DoubleSide});
  const bowlWater=new T.MeshStandardMaterial({...wet,color:0xffffff,map:waves,emissive:0x097783,normalMap:slopes,normalScale:new T.Vector2(.32,.32)});
  const lathe=profile=>new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),32);
  const bowl=lathe([[.96,-.2],[1.24,.25],[1.28,.54],[1.94,1],[2.06,1.21],[1.84,1.22],[1.65,.8],[0,.8]]);
  const stem=lathe([[.72,1],[.7,1.5],[.42,1.82],[.32,2.84],[.52,3.16],[1.14,3.46],[1.26,3.74],[1.04,3.74],[0,3.38]]);
  const band=new T.TorusGeometry(1,.075,8,32);
  const surface=new T.CircleGeometry(1,32);
  const ring=new T.RingGeometry(.94,1,32,1,0,5.47);
  const gleam=new T.MeshBasicMaterial({color:0xd6fffe,transparent:true,opacity:.83});
  const arc=new T.QuadraticBezierCurve3(new T.Vector3(0,3.76,0),
    new T.Vector3(2.16,6.4,0),new T.Vector3(4.32,-.08,0));
  const stream=new T.TubeGeometry(arc,24,.105,8,false);
  const highlight=new T.TubeGeometry(arc,24,.027,5,false);
  const plume=lathe([[.24,0],[.13,.45],[.1,.82],[.18,.97],[.34,1],[0,.98]]);
  // Narrow spillways leave the enamel stem visible between the falls.
  const overflow=new T.QuadraticBezierCurve3(new T.Vector3(1,3.76,0),
    new T.Vector3(1.5,4.34,0),new T.Vector3(1.55,1.16,0));
  const spill=new T.TubeGeometry(overflow,16,.085,6,false);
  const drop=new T.Object3D();
  const count=economy?8:16;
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
    const fixed=group(art,fountain.position.x,fountain.position.y,fountain.position.z,angle);
    fixed.userData.townDetail=true;
    mesh(fixed,bowl,ceramic,0,0,0);
    mesh(fixed,stem,enamel,0,0,0);
    for(const [y,r] of [[.54,1.27],[1.22,1.99],[1.54,.63],[3.14,.5],[3.73,1.2]]){
      const rim=mesh(fixed,band,brass,0,y,0);
      rim.rotation.x=-Math.PI/2;rim.scale.set(r,r,1);
    }
    for(const [y,r] of [[1.16,1.86],[3.69,1.1]]){
      const pool=mesh(fixed,surface,bowlWater,0,y,0);
      pool.rotation.x=-Math.PI/2;pool.scale.setScalar(r);
    }
    for(const side of [-1,1]){
      const jet=mesh(fixed,stream,spout,0,0,0);
      jet.rotation.y=side<0?Math.PI:0;
      const glint=mesh(fixed,highlight,gleam,0,.035,-.094);
      glint.rotation.y=jet.rotation.y;
    }
    for(let j=0;j<6;j++){
      const fall=mesh(fixed,spill,spout,0,0,0);
      fall.rotation.y=(j+.5)*Math.PI/3;
    }
    const crown=mesh(fountain,plume,spout,0,3.68,0);
    crown.name="checkout-plume";
    const spray=new T.InstancedMesh(bead,froth,count*3+12);
    spray.name="checkout-spray";
    const ripples=new T.InstancedMesh(ring,ringMaterial,9);
    ripples.name="checkout-ripples";
    // These bounds include the entire flight, including the highest spray.
    spray.boundingSphere=new T.Sphere(new T.Vector3(0,3,0),7);
    ripples.boundingSphere=new T.Sphere(new T.Vector3(),6);
    fountain.add(spray,ripples);
    fountains.push({crown,spray,ripples});
  }

  function animateFountains(t){
    fountains.forEach(({crown,spray,ripples},i)=>{
      const time=t+i*.41;
      const height=2.15+.45*Math.sin(time*2.1);
      crown.scale.y=height;
      let index=0;
      function sparkle(x,y,z,r,h){
        drop.position.set(x,y,z);drop.scale.set(r,h,r);drop.updateMatrix();
        spray.setMatrixAt(index++,drop.matrix);
      }
      for(let j=0;j<count;j++){
        const u=(time*1.14+j/count)%1, a=j*2.4;
        const r=u*(.76+.14*(j%3));
        sparkle(r*Math.cos(a),3.68+height*(1-u*u)+1.15*u*(1-u),r*Math.sin(a),.075,.1+.13*u);
      }
      for(let k=0;k<2;k++){
        const sign=k?1:-1;
        for(let j=0;j<count;j++){
          const u=(time*1.6+j/count)%1,a=j*2.4;
          if(j%4===0){
            arc.getPoint(u,point);
            sparkle(sign*point.x,point.y+.07,0,.064,.11);
          }else{
            const r=.12+u*(.54+.12*(j%3));
            sparkle(sign*4.32+r*Math.cos(a),.04+u*(1-u)*(1.6+j%4),r*Math.sin(a),.074,.105);
          }
        }
        for(let j=0;j<3;j++){
          const u=(time*.93+j/3)%1;
          drop.position.set(sign*4.32,.012+j*.005,0);
          drop.rotation.set(-Math.PI/2,0,j*2.1+k*3);
          drop.scale.setScalar(.28+1.17*u);
          drop.updateMatrix();ripples.setMatrixAt(k*3+j,drop.matrix);
          drop.rotation.set(0,0,0);
        }
      }
      for(let j=0;j<6;j++){
        const a=(j+.5)*Math.PI/3, u=(time*1.35+j*.38)%1;
        overflow.getPoint(u,point);
        sparkle(point.x*Math.cos(a),point.y,-point.x*Math.sin(a),.09,.13);
        sparkle(1.56*Math.cos(a),1.19+.7*u*(1-u),-1.56*Math.sin(a),.092,.08);
      }
      for(let j=0;j<3;j++){
        const u=(time*.83+j/3)%1;
        drop.position.set(0,j===2?3.715:1.18,0);
        drop.rotation.set(-Math.PI/2,0,time*.4+j*3);
        drop.scale.setScalar(j===2?.22+u*.82:.62+1.18*u);
        drop.updateMatrix();ripples.setMatrixAt(6+j,drop.matrix);
      }
      drop.rotation.set(0,0,0);
      spray.instanceMatrix.needsUpdate=ripples.instanceMatrix.needsUpdate=true;
    });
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
  let parked=false;
  return {
    update(ms,reduced){
      if(reduced && parked)return;
      parked=reduced;
      const t=reduced?0:ms*.001;
      waves.offset.set((t*.026)%1,(t*.013)%1);
      slopes.offset.set((-t*.019)%1,(t*.034)%1);
      echoes.rotation.y=.0028*Math.sin(t*1.9);
      animateFountains(t);
      for(const {balloon,y} of balloons)balloon.position.y=y+1.7*Math.sin(t*.37+y);
    },
    dispose(){
      ridge.dispose();
      echoes.dispose();
      slopes.dispose();
      for(const {spray,ripples} of fountains){
        spray.dispose();
        ripples.dispose();
      }
    }
  };
}
