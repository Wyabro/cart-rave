import * as T from "three";

// Dimensions in stage units. The lip, inside wall and foot share a continuous profile.
export function buildMug(mug,own,box,group){
  const ceramic=0xffe8ba, trim=0x245064, tea=0x70351b;
  function piece(parent,geometry,color,roughness=.29){
    const mesh=new T.Mesh(own(geometry),own(new T.MeshStandardMaterial({color,roughness})));
    parent.add(mesh);
    return mesh;
  }
  const profile=[
    [0,-.218],[.143,-.218],[.15,-.234],[.174,-.234],[.179,-.22],
    [.193,-.212],[.206,-.198],[.214,-.174],[.219,-.13],[.223,.19],
    [.225,.227],[.224,.237],[.219,.243],[.212,.246],[.205,.243],
    [.201,.237],[.2,.22],[.196,-.133],[.189,-.157],[.17,-.176],[.147,-.181],[0,-.181],
  ];
  piece(mug,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),96),ceramic);
  function ring(radius,y,width,color){
    const mesh=piece(mug,new T.TorusGeometry(radius,width,10,96),color);
    mesh.rotation.x=Math.PI/2;
    mesh.position.y=y;
    return mesh;
  }
  ring(.223,.222,.006,trim);
  ring(.222,.192,.003,trim);
  ring(.215,-.151,.004,trim);
  ring(.147,-.178,.003,tea);
  const handle=group(mug);
  handle.rotation.y=-.47;
  const curve=new T.CatmullRomCurve3([
    [.218,.135],[.306,.15],[.361,.112],[.364,.039],[.319,-.063],[.218,-.119],
  ].map(([x,y])=>new T.Vector3(x,y,0)));
  piece(handle,new T.TubeGeometry(curve,44,.032,16,false),ceramic);
  for(const y of [.135,-.119]){
    const join=piece(handle,new T.SphereGeometry(.045,24,12),ceramic);
    join.scale.x=.5;
    join.position.set(.228,y,0);
  }

  // Print onto a curved patch so the edges stay against the glaze.
  const canvas=document.createElement("canvas");
  canvas.width=768;canvas.height=512;
  const ctx=canvas.getContext("2d");
  function panel(inset,radius,color){
    ctx.fillStyle=color;
    ctx.beginPath();ctx.roundRect(inset,inset,768-inset*2,512-inset*2,radius);ctx.fill();
  }
  panel(0,52,"#39291f");panel(10,44,"#fff1c6");panel(23,35,"#153747");panel(32,28,"#ffcb52");
  ctx.fillStyle="#153747";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font="1000 246px Arial";ctx.fillText("3 DAYS",384,162,632);
  ctx.font="bold 72px Arial";ctx.fillText("TO",384,300);
  ctx.fillRect(70,295,230,8);ctx.fillRect(468,295,230,8);
  ctx.font="1000 106px Arial";ctx.fillText("RETIREMENT",384,397,637);
  let seed=121;
  function random(){seed=seed*16807%2147483647;return seed/2147483647;}
  for(let i=0;i<900;i++){
    ctx.fillStyle=i%2?"#f8edd25c":"#46231435";
    ctx.fillRect(32+random()*700,32+random()*442,1+random()*6,1+random()*3);
  }
  const sticker=piece(mug,new T.CylinderGeometry(.224,.221,.269,64,1,true,2.66-.9,1.8),0xffffff,.74);
  sticker.position.y=.012;
  sticker.material.map=own(new T.CanvasTexture(canvas));
  sticker.material.map.anisotropy=8;
  sticker.material.map.colorSpace=T.SRGBColorSpace;
  sticker.material.alphaTest=.5;

  // Dried coffee tide line on the inner glaze. Leave a gap opposite the straw.
  for(let i=0;i<24;i++){
    const stain=piece(mug,new T.CylinderGeometry(.1986,.1986,.002+random()*.009,8,1,true,i*.255,.12+random()*.16),tea,.86);
    stain.material.side=T.BackSide;
    stain.material.transparent=true;
    stain.material.opacity=.14+random()*.29;
    stain.position.y=.128+random()*.004;
  }
  const coffee=piece(mug,new T.CylinderGeometry(.202,.202,.004,64),0x352128,.16);
  box(mug,-.18,-.248,.15,.46,.054,.19,0x373247);
  box(mug,-.355,-.245,.265,.094,.055,.158,0x373247);
  box(mug,-.357,-.161,.297,.083,.21,.086,0x373247);
  ring(.185,-.229,.013,0x48465c);
  ring(.19,-.246,.012,trim);
  const straw=group(mug,0,.305,-.055);
  const bend=new T.CatmullRomCurve3([[0,-.47,0],[0,-.09,0],[0,-.04,0],[-.016,-.012,-.002],
    [-.052,-.004,-.006],[-.32,-.033,.011],[-.672,-.055,.005]].map(v=>new T.Vector3(...v)));
  piece(straw,new T.TubeGeometry(bend,80,.022,16,false),0xd52635);
  for(let i=0;i<9;i++){
    const t=.355+i*.011;
    const ridge=piece(straw,new T.TorusGeometry(.022,.0033,8,20),0xff6051);
    ridge.position.copy(bend.getPointAt(t));
    ridge.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),bend.getTangentAt(t));
  }
  return {coffee,straw};
}
