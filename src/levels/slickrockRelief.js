import * as T from "three";

export function buildCanyonRelief(root, sun, trails = []) {
  function subdivide(source) {
    const geo = new T.BufferGeometry();
    const arrays = Object.entries(source.attributes).map(([name, attr]) =>
      ({name, size: attr.itemSize, data: Array.from(attr.array)}));
    const edges = new Map(), count = source.attributes.position.count;
    const point=source.attributes.position;
    function midpoint(a,b) {
      // Edge-local tests keep neighboring triangles in agreement.
      const x=(point.getX(a)+point.getX(b))/2, z=(point.getZ(a)+point.getZ(b))/2;
      const range=Math.hypot(x,z);
      if(range>350 || Math.max(point.getY(a),point.getY(b)) < -65)return -1;
      const limit=Math.hypot(x-150,z+124)<35 ? .48 : range<230 ? 1.85 : 4.2;
      if(Math.hypot(point.getX(a)-point.getX(b),point.getY(a)-point.getY(b),
        point.getZ(a)-point.getZ(b))<limit)return -1;
      const id = Math.min(a,b)*count + Math.max(a,b);
      if (edges.has(id)) return edges.get(id);
      const index = count + edges.size;
      edges.set(id,index);
      for (const {size,data} of arrays) {
        for(let j=0;j<size;j++) data.push((data[a*size+j]+data[b*size+j])*.5);
      }
      return index;
    }
    const indices = source.index.array, result = [];
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i], b=indices[i+1], c=indices[i+2];
      const ab=midpoint(a,b), bc=midpoint(b,c), ca=midpoint(c,a);
      if(ab>=0 && bc>=0 && ca>=0)result.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
      else if(ab>=0 && bc>=0)result.push(a,ab,c, ab,b,bc, ab,bc,c);
      else if(bc>=0 && ca>=0)result.push(b,bc,a, bc,c,ca, bc,ca,a);
      else if(ca>=0 && ab>=0)result.push(c,ca,b, ca,a,ab, ca,ab,b);
      else if(ab>=0)result.push(a,ab,c, ab,b,c);
      else if(bc>=0)result.push(b,bc,a, bc,c,a);
      else if(ca>=0)result.push(c,ca,b, ca,a,b);
      else result.push(a,b,c);
    }
    for(const {name,size,data} of arrays) geo.setAttribute(name,new T.Float32BufferAttribute(data,size));
    geo.setIndex(result);
    return geo;
  }

  const {sin,cos,abs,hypot}=Math, {smoothstep}=T.MathUtils;
  const changes=[];
  for(const name of ["slickrock-formations","slickrock-canyon-escarpment"]){
    const mesh=root.getObjectByName(name), base=mesh.geometry;
    const first=subdivide(base), rock=subdivide(first);
    first.dispose();
    const {position:p,normal:n,color:c}=rock.attributes;
    const normal=new T.Vector3(), original=n.clone();
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      normal.fromBufferAttribute(n,i).normalize();
      const arch=1-smoothstep(hypot(x-150,z+124),33,55);
      const mask=smoothstep(y,-115,-57)*(1-smoothstep(hypot(x,z),280,435));
      if(!mask)continue;
      // Recess weak layers and vertical drainages. The thin arch spans need less displacement.
      const span=arch*smoothstep(y,4,12);
      const height=y+.8*sin(x*.094+z*.11)+.36*sin(z*.31-x*.14);
      const shelf=Math.tanh(2.4*(sin(height*.53)+.46*cos(height*1.23)+.27*sin(height*2.31)));
      const cut=abs(sin(x*.22+z*.167+.035*y+.7*cos(z*.24))+.38*sin(z*.53-x*.16));
      const channel=1-smoothstep(cut,.015,.32);
      const fluting=sin(z*.74+x*.45+sin(x*.23)+.064*y)*cos(x*.38-z*.14);
      const chips=sin(x*2.57-y*.74+z)*cos(z*1.57+y*2.84)+.45*cos(x*4.3+z*3.1-y*1.37);
      const strength=mask*(.68+.32*arch)*(1-.72*span)*(1-.48*abs(normal.y));
      const offset=strength*(.75*shelf-1.52*channel+.53*fluting+.29*chips);
      // Retain the color relief on crawler trails. Displacing their flat
      // triangles would lift the wheels clear of the rock on alternate laps.
      const deck = y > 0 && trails.some(site => y === site.y
        && Math.abs(x - site.cx) < site.rx * 3 && Math.abs(z - site.cz) < site.rz * 4);
      if (!deck) p.setXYZ(i,x+normal.x*offset,y+normal.y*offset,z+normal.z*offset);
      const value=1+mask*(.11*shelf-.32*channel+.09*chips+.08*fluting);
      c.setXYZ(i,c.getX(i)*value,c.getY(i)*value,c.getZ(i)*value);
    }
    rock.computeVertexNormals();
    const prior=new T.Vector3();
    for(let i=0;i<n.count;i++){
      prior.fromBufferAttribute(original,i).normalize();
      normal.fromBufferAttribute(n,i);
      normal.lerp(prior,normal.dot(prior)<.25?.88:.32).normalize();
      n.setXYZ(i,normal.x,normal.y,normal.z);
    }
    rock.computeBoundingSphere();
    if(!Number.isFinite(rock.boundingSphere.radius)) throw Error(name);
    changes.push({mesh,base,rock});
  }
  bakeSun(changes.map(change=>change.rock),sun);
  return {
    dispose(){for(const {rock} of changes)rock.dispose();},
    select(on){for(const {mesh,base,rock} of changes)mesh.geometry=on?rock:base;}
  };
}

// Rasterize both stationary meshes into one temporary sun depth buffer.
// Only the shaded vertex colors survive level construction.
function bakeSun(meshes, sun) {
  const size=1536, scale=size/670;
  const depth=new Float32Array(size*size).fill(-Infinity);
  const right=new T.Vector3().crossVectors(T.Object3D.DEFAULT_UP,sun).normalize();
  const up=new T.Vector3().crossVectors(sun,right);
  const point=new T.Vector3();
  const projected=meshes.map(geo=>{
    const p=geo.attributes.position;
    const view=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i);
      view[i*3]=point.dot(right)*scale+size/2;
      view[i*3+1]=point.dot(up)*scale+size/2;
      view[i*3+2]=point.dot(sun);
    }
    const ids=geo.index.array;
    for(let i=0;i<ids.length;i+=3){
      const a=ids[i]*3,b=ids[i+1]*3,c=ids[i+2]*3;
      const x=view[a],y=view[a+1],z=view[a+2];
      const bx=view[b]-x,by=view[b+1]-y,cx=view[c]-x,cy=view[c+1]-y;
      const det=bx*cy-by*cx;
      if(Math.abs(det)<1e-5)continue;
      const endX=Math.min(size-1,Math.floor(Math.max(x,view[b],view[c])));
      const endY=Math.min(size-1,Math.floor(Math.max(y,view[b+1],view[c+1])));
      const startX=Math.max(0,Math.ceil(Math.min(x,view[b],view[c])));
      for(let v=Math.max(0,Math.ceil(Math.min(y,view[b+1],view[c+1])));v<=endY;v++){
        for(let u=startX;u<=endX;u++){
          const l=((u-x)*cy-(v-y)*cx)/det, m=((v-y)*bx-(u-x)*by)/det;
          if(l<0||m<0||l+m>1)continue;
          const k=v*size+u;
          depth[k]=Math.max(depth[k],z+l*(view[b+2]-z)+m*(view[c+2]-z));
        }
      }
    }
    return view;
  });
  const {smoothstep,lerp}=T.MathUtils;
  meshes.forEach((geo,index)=>{
    const {color,normal,position}=geo.attributes,view=projected[index];
    for(let i=0;i<color.count;i++){
      const strength=1-smoothstep(point.fromBufferAttribute(position,i).length(),265,415);
      if(strength<=0)continue;
      const u=Math.round(view[i*3]),v=Math.round(view[i*3+1]);
      const facing=point.fromBufferAttribute(normal,i).dot(sun);
      let shade=0;
      if(u>0&&v>0&&u<size-1&&v<size-1){
        for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
          shade+=smoothstep(depth[(v+y)*size+u+x]-view[i*3+2],.48,1.65)/9;
        }
      }
      const lit=smoothstep(facing,-.18,.68)*(1-shade);
      color.setXYZ(i,
        color.getX(i)*lerp(1,lerp(.66-.24*shade,1.32,lit),strength),
        color.getY(i)*lerp(1,lerp(.77-.29*shade,1.22,lit),strength),
        color.getZ(i)*lerp(1,lerp(.94-.33*shade,1.08,lit),strength));
    }
  });
}
