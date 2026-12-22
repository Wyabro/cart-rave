// node scripts/bake-arena-lightmaps.mjs
// Linear incident light on static driving surfaces. Dimensions in metres.
// Sources use time-averaged emission so animation and gameplay stay live.
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";

const size = 128;
const sun = new Vector3(-58, 56, 46).normalize();
const up = new Vector3(0, 1, 0);
const delta = new Vector3();
const rgb = (r, g, b) => new Vector3(r, g, b);

// A diffuse patch emits into its front hemisphere. Only the positive
// projected area of each receiver contributes. Regularize near-field samples
// over the patch footprint to avoid hot pixels at the rim.
function incident(point, normal, sources) {
  const sum = new Vector3();
  for (const p of sources) {
    delta.subVectors(p.pos, point);
    const cosIn = normal.dot(delta);
    const cosOut = -p.normal.dot(delta);
    if (cosIn <= 0 || cosOut <= 0) continue;
    const d2 = delta.lengthSq() + p.area / Math.PI;
    sum.addScaledVector(p.energy, p.area * cosIn * cosOut / (Math.PI * d2 * d2));
  }
  return sum;
}

// Same asymmetric shoulders and eased toe as sampleSlickrockCapSurface.
function cap(x, z) {
  const a = Math.atan2(z / 29, x / 33);
  const f = Math.hypot(x / 33, z / 29) / (1 + .035 * Math.cos(4*a+.35) + .024 * Math.sin(3*a));
  const t = Math.max(0, Math.min(1, (f - .34) / .66));
  const rise = Math.min(t,.2) ** 2 / .4 + Math.max(0,t-.2) - Math.max(0,t-.8) ** 2 / .4;
  return { y: 4 * rise * Math.cos(a) ** 4, f };
}
function rock(x,z) {
  const {y,f} = cap(x,z);
  const normal = new Vector3(cap(x-.5,z).y-cap(x+.5,z).y,1,cap(x,z-.5).y-cap(x,z+.5).y).normalize();
  return { pos: new Vector3(x,y,z), normal, area: 4 / normal.y, f };
}
function canyon() {
  const sandstone = [];
  for (let x=-34;x<=34;x+=2) for (let z=-30;z<=30;z+=2) {
    const p=rock(x,z);
    if (p.f>1) continue;
    p.energy=rgb(1,.32,.115).multiplyScalar(4.8 * Math.max(0,p.normal.dot(sun)));
    sandstone.push(p);
  }
  const reflected = sandstone.map(p=>incident(p.pos,p.normal,sandstone).multiply(rgb(.54,.26,.14)));
  sandstone.forEach((p,i)=>p.energy.add(reflected[i]));
  return (x,z)=>{
    const p=rock(x,z);
    return incident(p.pos,p.normal,sandstone);
  };
}

// Ceiling panels illuminate the surrounding wallpaper. The dead quadrant
// and dim fixtures follow getFixtureState in backroomsSupermarket.js.
function store() {
  const panels=[], walls=[];
  for(let i=0;i<5;i++) for(let j=0;j<5;j++) {
    const h=(i*7+j*13)%20;
    if ((i<=1 && j>=3) || h<4) continue;
    panels.push({pos:new Vector3((i-2)*13.3,14.28,(j-2)*13.3),normal:new Vector3(0,-1,0),
      area:4.5*1.85,energy:rgb(1,.9,.63).multiplyScalar(h<9?5:18)});
  }
  for(let i=0;i<4;i++) for(let t=-54;t<56;t+=4) for(let y=2;y<14;y+=4) {
    const pos=new Vector3(56,y,t).applyAxisAngle(up,i*Math.PI/2);
    const normal=new Vector3(-1,0,0).applyAxisAngle(up,i*Math.PI/2);
    walls.push({pos,normal,area:16,energy:incident(pos,normal,panels).multiply(rgb(.73,.64,.42))});
  }
  const sources=panels.concat(walls);
  return (x,z)=>incident(new Vector3(x,0,z),up,sources);
}

// Facing strips along the four conveyor rails and the illuminated sign
// behind the register. The moving belt tread and signals remain independent.
function checkout() {
  const sources=[];
  for(let i=0;i<4;i++) for(const side of [-1,1]) for(let j=0;j<8;j++) {
    const pos=new Vector3(side*6.42,.42,6+21*(j+.5)/8).applyAxisAngle(up,i*Math.PI/2);
    const normal=new Vector3(side,0,0).applyAxisAngle(up,i*Math.PI/2);
    sources.push({pos,normal,area:.36*1.3,energy:rgb(15,7,1.8)});
  }
  for(let x=-5;x<=5;x++) sources.push({pos:new Vector3(x,8,-40),
    normal:new Vector3(0,0,1),area:3.35,energy:rgb(11,6.8,3.4)});
  // Return the sunlit red drawer and brass trim to the rear tiles.
  // Weight the forward faces by the key light from (-17,18,12).
  const key=12/Math.hypot(17,18,12);
  for(let x=-9;x<=9;x++) {
    sources.push({pos:new Vector3(x,1.6,-33.6),normal:new Vector3(0,0,1),
      area:1.93,energy:rgb(6,.65,.55).multiplyScalar(key)});
    sources.push({pos:new Vector3(x,3.42,-34.91),normal:new Vector3(0,0,1),
      area:.38,energy:rgb(6,4,1.6).multiplyScalar(key)});
  }
  // Integrate porcelain -> rail -> porcelain using one tile strip per lamp.
  const tiles=sources.slice(0,64).map(p=>{
    const pos=p.pos.clone().addScaledVector(p.normal,.65).setY(0);
    return {pos,normal:up,area:1.6,energy:incident(pos,up,sources).multiply(rgb(.56,.48,.36))};
  });
  const rails=sources.slice(0,64).map(p=>({...p,
    energy:incident(p.pos,p.normal,tiles).multiply(rgb(.65,.48,.25))}));
  const all=sources.concat(rails);
  return (x,z)=>incident(new Vector3(x,0,z),up,all);
}

// Integrate circular emitters by radius. Rotating vinyl therefore cannot
// carry a stationary booth's light around with it.
function vinyl() {
  const rings=[];
  for(const [r,h,sign,color] of [[26.8,.16,-1,rgb(42,1,20)],[27.14,.16,-1,rgb(1,22,36)],[3.7,.32,1,rgb(40,2,22)],[3.83,.16,1,rgb(12,9,1)]]) {
    for(let i=0;i<320;i++) {
      const a=i*Math.PI/160, dir=new Vector3(Math.cos(a),0,Math.sin(a));
      rings.push({pos:dir.clone().multiplyScalar(r).setY(h),normal:dir.multiplyScalar(sign),
        area:2*Math.PI*r*.28/320,energy:color});
    }
  }
  // The illuminated lower grandstand returns a broad violet wash.
  // Sample its radial average including bounced light from the record.
  const vinyl=[];
  for(let i=0;i<160;i++) {
    const a=i*Math.PI/80, pos=new Vector3(26*Math.cos(a),0,26*Math.sin(a));
    vinyl.push({pos,normal:up,area:1.6,energy:incident(pos,up,rings).multiplyScalar(.15)});
  }
  for(let i=0;i<160;i++) {
    const a=i*Math.PI/80, normal=new Vector3(-Math.cos(a),0,-Math.sin(a));
    const pos=normal.clone().multiplyScalar(-53).setY(6);
    const energy=incident(pos,normal,vinyl).multiplyScalar(.45).add(rgb(1.2,.16,2.3));
    rings.push({pos,normal,area:2*Math.PI*53*8/160,energy});
  }
  return (x,z)=>incident(new Vector3(Math.hypot(x,z),0,0),up,rings);
}

// Keep narrow lamps and neon rings at full resolution by folding their
// symmetric axes. Fail the bake if a later layout breaks that symmetry.
// Broad sandstone and fluorescent fields use 2x2 linear area averages.
function pack(name, pixels) {
  const folded = name === "checkout" || name === "rave";
  const width = size / 2;
  const height = name === "checkout" ? size : width;
  const output = Buffer.alloc(width * height * 3);
  const at = (x, y, c) => pixels[(y * size + x) * 3 + c];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        const i = (y * width + x) * 3 + c;
        if (folded) {
          // Three flips PNG rows. UV (0,0) is the lower left.
          const row = size - height + y;
          const value = at(x, row, c);
          const cols = [x, size - 1 - x];
          for (const col of cols) {
            if (at(col, row, c) !== value ||
                (height < size && at(col, size - 1 - row, c) !== value)) {
              throw new Error(name + " bake is no longer symmetric");
            }
          }
          output[i] = value;
        } else {
          const u = x * 2, v = y * 2;
          output[i] = Math.round((at(u,v,c) + at(u+1,v,c) + at(u,v+1,c) + at(u+1,v+1,c)) / 4);
        }
      }
    }
  }
  return sharp(output, {raw: {width, height, channels: 3}});
}

for (const [name,half,range,sample] of [
  ["redRock",36,.03,canyon()],["checkout",28,3,checkout()],
  ["store",39,.65,store()],["rave",28,12,vinyl()],
]) {
  const pixels=Buffer.alloc(size*size*3);
  for(let i=0;i<size*size;i++) {
    const x=((i%size+.5)/size*2-1)*half;
    const z=((Math.floor(i/size)+.5)/size*2-1)*half;
    const light=sample(x,z);
    for(let c=0;c<3;c++) pixels[i*3+c]=Math.round(255*Math.min(1,light.getComponent(c)/range));
  }
  const path=fileURLToPath(new URL("../src/levels/"+name+"GI.png",import.meta.url));
  await pack(name, pixels).png({compressionLevel:9}).toFile(path);
  console.log(name, (await sharp(path).stats()).channels.map(c=>[c.max,Math.round(c.mean)]));
}
