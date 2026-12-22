import * as T from "three";

// Section centers in local height, depth and width, followed by the peel radius.
// The outer two rings close the blossom end and the stem.
const sections=[
  [0,0,0,0],[.014,-.012,-.009,.047],[.058,-.043,-.037,.079],
  [.15,-.087,-.088,.103],[.3,-.113,-.128,.119],
  [.42,-.11,-.132,.12],[.56,-.079,-.105,.111],
  [.658,-.039,-.053,.09],[.71,-.008,-.011,.059],
  [.742,.009,.019,.037],[.788,.024,.063,.031],
  [.82,.032,.083,.038],[.843,.034,.09,.032],[.85,.034,.09,0],
];

function roundedSections(samples=5){
  const rows=[];
  for(let j=0;j<sections.length-1;j++){
    const a=sections[Math.max(0,j-1)],b=sections[j],c=sections[j+1],d=sections[Math.min(j+2,sections.length-1)];
    for(let k=0;k<samples;k++){
      const t=k/samples;
      rows.push(b.map((v,i)=>v+.5*t*((c[i]-a[i])+t*((2*a[i]-5*v+4*c[i]-d[i])+t*(3*(v-c[i])+d[i]-a[i])))));
    }
  }
  rows.push(sections.at(-1));
  return rows;
}

function shape(pass, loose=false, cargo=false){
  const positions=[],uv=[],indices=[];
  const sides=cargo?8:loose?16:pass===1?10:40;
  const rows=cargo||pass===1?sections:roundedSections(loose?2:5);
  for(let j=0;j<rows.length;j++){
    const [y,x,z,r]=rows[j];
    for(let i=0;i<=sides;i++){
      const u=i/sides,a=(u-.5)*Math.PI*2;
      // Soft longitudinal ridges continue into the narrower fibrous stem.
      const flutes=y>.74?8:5;
      const radius=pass<3?r:r*(1+.033*Math.cos(flutes*a+.55*y));
      const tip=pass<3?0:Math.max(0,(y-.77)/.08);
      positions.push(x-radius*Math.cos(a),y+tip*r*.14*Math.sin(3*a),z+radius*Math.sin(a));
      uv.push(u,y/.85);
      const n=j*(sides+1)+i;
      if(j&&i<sides)indices.push(n-sides-1,n-sides,n,n-sides,n+1,n);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Both UV seam vertices use the same surface normal.
  const normals=geo.attributes.normal;
  const n=new T.Vector3(),m=new T.Vector3();
  for(let j=0;j<rows.length;j++){
    const first=j*(sides+1),last=first+sides;
    n.fromBufferAttribute(normals,first).add(m.fromBufferAttribute(normals,last)).normalize();
    normals.setXYZ(first,n.x,n.y,n.z);
    normals.setXYZ(last,n.x,n.y,n.z);
  }
  return geo;
}

// Paint in peel coordinates. The sticker follows the fruit during the spring motion.
function skin(own,dennis,loose=false,organic=false){
  const size=loose?256:1024;
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext("2d");
  ctx.scale(size/1024,size/1024);
  const peel=ctx.createLinearGradient(0,0,0,1024);
  /** @type {[number,string][]} */
  const stops=[
    [0,"#342116"],[.024,"#5b361e"],[.037,"#899235"],[.105,"#bfd03e"],
    [.205,"#ffde28"],[.48,"#ffcf1f"],[.89,"#ffba16"],[.971,"#dea023"],[.988,"#62341a"],[1,"#402116"],
  ];
  for(const [stop,color] of stops)peel.addColorStop(stop,color);
  ctx.fillStyle=peel;
  ctx.fillRect(0,0,1024,1024);
  let seed=dennis?431:951;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<640;i++){
    const x=rand()*1024,y=rand()*1024;
    ctx.fillStyle=i%2?"#fffde823":"#80431618";
    ctx.fillRect(x,y,.6+rand()*2,rand()*(y<155?115:52));
  }
  for(let i=0;i<490;i++){
    const x=rand()*1024,y=rand()*1024;
    ctx.fillStyle=i%9?"#aa5c163b":"#87441899";
    ctx.beginPath();
    ctx.ellipse(x,y,rand()*2+.5,rand()*3+.5,0,0,2*Math.PI);
    ctx.fill();
  }
  ctx.translate(512,521);
  ctx.rotate(organic?Math.PI/2:.074+(loose?Math.PI/2:0));
  function oval(w,h,color){
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.ellipse(0,0,w,h,0,0,2*Math.PI);
    ctx.fill();
  }
  oval(171,87,"#6f4614");
  oval(168,84,"#fff5cc");
  oval(159,77,dennis?"#133962":"#136248");
  ctx.fillStyle="#fff9ce";
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.font="900 81px Arial";
  if(organic){
    ctx.font="900 53px Arial";
    ctx.fillText("ORGANIC",0,-17,249);
    ctx.font="bold 38px Arial";ctx.fillText("94011",0,29);
  }else ctx.fillText(dennis?"DENNIS":"4011",0,4,264);
  for(const y of [-51,50]){
    ctx.fillStyle="#ffdb6c";
    ctx.fillRect(-56,y,112,4);
  }
  const map=own(new T.CanvasTexture(canvas));
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return own(new T.MeshStandardMaterial({map,roughness:.54}));
}

// Use the same cross sections for batched props. Paint the stem into the
// vertices so a pile of fruit still shares one material and draw call.
export function bananaGeometry(color=0xffce17,detail=false,cargo=false){
  const g=shape(4,!detail,cargo),p=g.attributes.position;
  const rgb=new T.Color(),colors=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    const h=p.getY(i);
    rgb.setHex(h<.021||h>.815?0x603318:h>.735?0x9f9c23:color).toArray(colors,i*3);
  }
  g.setAttribute("color",new T.BufferAttribute(colors,3));
  return g.rotateZ(Math.PI/2).rotateX(-.79).center();
}

export function organicBanana(own){
  const geo=own(shape(4).translate(.097,-.425,.108).rotateY(Math.PI/2).rotateZ(Math.PI/2));
  return new T.Mesh(geo,skin(own,false,false,true));
}

// Knockouts use regular produce. Only the Break Room requests Dennis.
export function looseBanana(dennis=false){
  const geo=shape(4,true).center().rotateZ(Math.PI/2).rotateX(-Math.PI/2);
  const material=typeof document==="undefined"
    ? new T.MeshStandardMaterial({color:0xffce18})
    : skin(resource=>resource,dennis,true);
  return new T.Mesh(geo,material);
}

export function displayBananas(parent,own,group,pass){
  const geo=own(shape(pass));
  const regular=pass<4?own(new T.MeshStandardMaterial({color:0xffcd24})):skin(own,false);
  const named=pass<4?regular:skin(own,true);
  return Array.from({length:7},(_,index)=>{
    const pivot=group(parent,0,1.035,(index-3)*.47);
    pivot.add(new T.Mesh(geo,index===4?named:regular));
    return pivot;
  });
}
