// Pass 05. Set-local optics only. No shared renderer or gameplay post stack.
import * as T from "three";

const grades={
  entrance:{exposure:.77,fog:[0xffb581,7.8,29]},
  staff:{exposure:.73,fog:[0x76646b,5.8,23]},
  tape:{exposure:.59,fog:null},
};

function canvas(w,h,paint){
  const sheet=Object.assign(document.createElement("canvas"),{width:w,height:h});
  paint(sheet.getContext("2d"),w,h);
  return sheet;
}

export function createFinish(height,{reducedMotion=false,impactFlashesEnabled=true},tapeTitle=null){
  const stable=reducedMotion||!impactFlashesEnabled;
  const assets=[];
  const own=o=>(assets.push(o),o);
  const plane=own(new T.PlaneGeometry());
  const glass=own(new T.MeshStandardMaterial({color:0xb4dfff,metalness:.85,roughness:.12,
    transparent:true,opacity:.15,envMapIntensity:2.8,depthWrite:false}));
  function sheet(world,mat,x,y,z,w,h){
    const o=new T.Mesh(plane,mat);
    o.position.set(x,y,z);
    o.scale.set(w,h,1);
    world.add(o);
    return o;
  }
  // Feather the shaft from both sides. The narrow streaks follow the door rails.
  const shaft=own(new T.CanvasTexture(canvas(512,512,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0);
    for(const [x,a] of [[0,0],[.13,.2],[.22,.62],[.25,.33],[.5,.8],[.79,.37],[.83,.58],[1,0]])
      g.addColorStop(x,"rgba(255,255,255,"+a+")");
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.globalCompositeOperation="destination-in";
    const fade=c.createLinearGradient(0,0,0,h);
    fade.addColorStop(0,"#fff0");fade.addColorStop(.21,"#fff");fade.addColorStop(1,"#fff0");
    c.fillStyle=fade;c.fillRect(0,0,w,h);
  })));
  function light(color,opacity){
    return own(new T.MeshBasicMaterial({map:shaft,color,opacity,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false,fog:false,side:T.DoubleSide}));
  }
  const sun=light(0xffb05a,.18),slot=light(0xffcf8e,.17),gleam=light(0x94dbff,.09);
  const dustGeo=own(new T.BufferGeometry());
  const count=96;
  const positions=new T.BufferAttribute(new Float32Array(count*3),3);
  dustGeo.setAttribute("position",positions);
  const dust=new T.Points(dustGeo,own(new T.PointsMaterial({color:0xffedc2,size:.029,
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending})));
  dust.frustumCulled=false;

  function prepare(world,s,renderer){
    const {exposure,fog}=grades[s.beat.set];
    // Leave the archived tape grade alone. The physical entrance and
    // printer room meter their practicals through the campaign AgX curve.
    renderer.toneMapping=s.beat.set==="tape"?T.ACESFilmicToneMapping:T.AgXToneMapping;
    renderer.toneMappingExposure=exposure;
    world.fog=fog?new T.Fog(fog[0],fog[1],fog[2]):null;
    if(s.beat.set==="entrance"){
      for(const k of [-1,1]){
        const x=k*(1.75+3.5*s.aperture);
        sheet(world,glass,x,3.31,-3.75,3.25,3.76);
        sheet(world,gleam,x+.32,3.33,-3.745,.72,3.35).rotation.z=-.31;
      }
      const a=s.aperture;
      if(a>0){
        sun.opacity=.23*a;
        const beam=sheet(world,sun,0,1.67,-1.32,6.6*a,6.7);
        beam.rotation.x=-1.03;
        const t=stable?0:s.t;
        for(let i=0;i<count;i++){
          const z=(i*47%97)/18-3.52;
          positions.setXYZ(i,a*(2.84*Math.sin(i*3.65)+.15*Math.cos(i+t*.63)),
            .21+(i*37%97)/37+.14*Math.sin(i*9+t*.78),z+.11*Math.cos(i+t*.51));
        }
        positions.needsUpdate=true;
        dust.material.opacity=.44*a;
        world.add(dust);
      }
    }else if(s.beat.set==="staff" && s.feed>0){
      // Narrow pool of light at the print head. The CRT has its own curved glass.
      sheet(world,slot,-1.5,.647,-2.165,1.28,.15).rotation.x=-.13;
    }
    return {exposure,fog,reducedMotion,impactFlashesEnabled,tracking:!stable&&s.beat.set==="tape"};
  }

  // One fixed 360-line raster at either review resolution. Time is the tape
  // transport clock, so it pauses during the printer scene.
  const raster=canvas(960,720,(c,w,h)=>{
    for(let y=1;y<h;y+=2){
      c.fillStyle="rgba(17,6,46,.125)";c.fillRect(0,y,w,1);
    }
    const shade=c.createRadialGradient(480,360,270,480,360,610);
    shade.addColorStop(0,"#13082400");shade.addColorStop(1,"#13082452");
    c.fillStyle=shade;c.fillRect(0,0,w,h);
  });
  const noise=canvas(256,128,(c,w,h)=>{
    let seed=979;
    for(let y=0;y<h;y++)for(let x=0;x<w;x+=2){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      c.fillStyle=seed&0x80000000?"#def":"#230c37";
      c.globalAlpha=(seed>>>16)/65535*.075;
      c.fillRect(x,y,2,1);
    }
  });
  function tape(c,source,s,left,w){
    const scale=height/720;
    const frame=stable?0:Math.floor(s.tapeSec*24);
    c.save();
    c.translate(left,0);c.scale(scale,scale);
    // Small horizontal ghost, without moving the primary silhouette or text.
    c.globalAlpha=.14;
    c.drawImage(source,left,0,w,height,2,0,960,720);
    c.globalAlpha=1;
    if(!stable){
      const y=684+Math.round(6*Math.sin(frame*.048));
      for(let j=0;j<5;j++){
        const dx=Math.round(3*Math.sin(frame*.43+j*4));
        c.drawImage(source,left,(y+j*2)*scale,w,2*scale,dx,y+j*2,960,2);
      }
      c.fillStyle="#eedfff1a";c.fillRect(0,y+3,960,1);
    }
    tapeTitle?.(c,s);
    c.drawImage(raster,0,0);
    for(let y=-(frame*19%128);y<720;y+=128)
      for(let x=-(frame*43%256);x<960;x+=256)c.drawImage(noise,x,y);
    c.restore();
  }
  return {prepare,tape,dispose(){for(const a of assets)a.dispose();}};
}
