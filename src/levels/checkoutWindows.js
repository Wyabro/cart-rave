import * as T from "three";

// Twelve small painted rooms share one opaque surface. The sills and frames
// stand proud of the glass, but the blinds and stock can mip down together.
export function marketWindows(canvas, batch, economy) {
  const size = economy ? 96 : 192;
  const map = canvas(4*size, 3*size, c => {
    c.scale(size/192,size/192);
    for (let row=0;row<3;row++) for (let col=0;col<4;col++) {
      c.save();
      c.translate(col*192,row*192);
      c.beginPath();c.rect(0,0,192,192);c.clip();
      const room = c.createLinearGradient(0,0,0,192);
      room.addColorStop(0,"#152f39");
      room.addColorStop(.54,["#377070","#984b32","#354759"][row]);
      room.addColorStop(1,["#202a38","#ffd467","#182638"][row]);
      c.fillStyle=room;c.fillRect(0,0,192,192);
      if (row===1) {
        const pool=c.createRadialGradient(91,83,6,91,83,115);
        pool.addColorStop(0,"#fff3a2");pool.addColorStop(1,"#ec853200");
        c.fillStyle=pool;c.fillRect(0,0,192,192);
        c.fillStyle="#512836";c.fillRect(91,0,5,64);
        c.beginPath();c.ellipse(94,67,28,15,0,Math.PI,Math.PI*2);c.fill();
      }
      if (col===0 || col===3) {
        // Rolled linen shades stop at different heights.
        const hem=col===3?44:row===1?32:122+row*22;
        c.fillStyle=["#d4c09b","#ebbc73","#669d95"][row];
        c.fillRect(0,0,192,hem);
        c.fillStyle="#733b304c";
        for(let k=0;k<hem;k+=17)c.fillRect(0,k,192,4);
        c.fillStyle="#ffeabb";c.fillRect(0,hem,192,6);
        c.fillRect(149,hem,3,19);c.fillRect(146,hem+19,9,10);
      }
      if (col===1) {
        for (let i=0;i<2;i++) {
          c.translate(192,0);c.scale(-1,1);
          c.fillStyle=["#cd5741","#8d3635","#52a197"][row];
          c.beginPath();c.moveTo(0,0);c.lineTo(87,0);
          c.quadraticCurveTo(79,84,36,111);c.lineTo(63,192);c.lineTo(0,192);c.fill();
          c.fillStyle="#fda858";c.fillRect(0,109,43,8);
        }
      } else if (col===2) {
        // Preserves on two shelves in the stockrooms.
        for (const y of [99,169]) {
          for(let j=0;j<5;j++){
            const x=17+j*34, h=19+(row*8+j*17+y)%30;
            c.fillStyle=["#dc8643","#fae19e","#8a342f","#79af72","#4e9d99"][(j+row+y)%5];
            c.fillRect(x,y-h,24,h);
            c.fillStyle="#ffe1a4";c.fillRect(x-1,y-h-3,26,6);c.fillRect(x+4,y-h*.69,16,9);
          }
          c.fillStyle="#692e23";c.fillRect(0,y,192,11);
        }
      } else if (col===3 && row!==2) {
        c.fillStyle="#245c52";
        for(const a of [-.71,.31,1]){
          c.beginPath();c.ellipse(127+16*a,132,11,31,a,0,Math.PI*2);c.fill();
        }
        c.fillStyle="#bf6638";c.fillRect(101,149,57,38);
        c.fillStyle="#ef9653";c.fillRect(96,146,67,11);
      }
      const shade=c.createLinearGradient(0,0,0,54);
      shade.addColorStop(0,"#141326d0");shade.addColorStop(1,"#09133100");
      c.fillStyle=shade;c.fillRect(0,0,192,54);
      c.transform(1,0,-.41,1,0,0);
      c.fillStyle="#cdf6ed38";c.fillRect(73,0,24,192);c.fillRect(105,0,8,192);
      c.fillStyle="#fbfbe624";c.fillRect(202,0,38,192);
      c.restore();
    }
  });
  const positions=[],uvs=[],indices=[];
  const v=new T.Vector3();
  function pane(s,x,y,z,w,h,lit) {
    const start=positions.length/3;
    const col=(start/4+Math.round(Math.abs(x*3)))%4;
    const row=lit?1:Math.floor(start/12)%2*2;
    for(const j of [0,1])for(const i of [0,1]){
      v.set(x+(i-.5)*w,y+(j-.5)*h,z).applyMatrix4(s.matrix);
      positions.push(v.x,v.y,v.z);
      // Bleed guard for minified windows.
      uvs.push((col+.035+i*.93)/4,1-(row+.965-j*.93)/3);
    }
    indices.push(start,start+1,start+2,start+1,start+3,start+2);
  }
  function finish() {
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const glass=new T.MeshStandardMaterial({map,roughness:.34});
    batch(geo,glass,[[new T.Matrix4(),0xffffff]]).name="checkout-windows";
  }
  return {pane,finish};
}
