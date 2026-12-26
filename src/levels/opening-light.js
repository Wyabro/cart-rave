import * as T from "three";
import { footprint } from "../ui/cupOpeningShots.js";

// Direction is from the origin to the key. Point sources use inverse square falloff.
const plots = {
  entrance: {
    key:[[2,3,-8],0xffce96,3.2], rim:[[0,2,-3.8],0xffa052,67],
    fill:[[-3,4,4],0xb8dbff,44], practical:[[0,2,-8],0xffe5b0,24],
  },
  tape: {
    key:[[-5,6,4],0xfff2e0,2.9], rim:[[1,5,.3],0xecf5ff,48],
    fill:[[4,3,4],0xffffff,23], practical:[[-3,2,-1.6],0xffffff,11],
  },
  staff: {
    key:[[-3,7,-4],0xe2faff,1.65], rim:[[2.9,3.65,2.76],0x94dfff,43],
    fill:[[-2.2,2.6,.91],0xffedcf,25], practical:[[-1.5,1.8,-1.64],0xffca7d,2.8],
  },
};

export function createLighting(){
  const hemi=new T.HemisphereLight(0xe9efff,0x817986,.64);
  const key=new T.DirectionalLight();
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.05,far:23});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1536,1536);
  key.shadow.normalBias=.012;
  key.shadow.bias=-.0003;
  key.shadow.radius=3;
  const points=[12,11,6].map(distance=>new T.PointLight(0xffffff,1,distance));
  const plane=new T.PlaneGeometry(1,1);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=96;
  const c=canvas.getContext("2d");
  const spot=c.createRadialGradient(48,48,0,48,48,48);
  spot.addColorStop(0,"#000");
  spot.addColorStop(.48,"#0009");
  spot.addColorStop(1,"#0000");
  c.fillStyle=spot;
  c.fillRect(0,0,96,96);
  const map=new T.CanvasTexture(canvas);
  const shade=new T.MeshBasicMaterial({map,transparent:true,opacity:.84,depthWrite:false});
  const tube=new T.MeshBasicMaterial();
  shade.allowOverride=tube.allowOverride=false;
  function contact(parent,x,y,z,d){
    const mesh=new T.Mesh(plane,shade);
    mesh.rotation.x=-Math.PI/2;
    mesh.position.set(x,y,z);
    mesh.scale.setScalar(d);
    parent.add(mesh);
  }
  return {
    apply(world,s,renderer,box,glint=0){
      const set=s.beat.set;
      const plot=plots[set];
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.type=T.PCFShadowMap;
      const lights=[key,...points];
      [plot.key,plot.rim,plot.fill,plot.practical].forEach(([pos,color,power],i)=>{
        lights[i].position.fromArray(pos);
        lights[i].color.set(color);
        lights[i].intensity=power;
      });
      if(set==="entrance"){
        key.intensity*=.15+.85*s.aperture;
        points[0].intensity*=s.aperture;
      }
      if(glint){
        points[2].position.set(-1.5,1.8+1.85*glint,-1.64-.76*glint);
        points[2].intensity+=glint*38;
      }
      world.add(hemi,...lights);
      world.traverse(o=>{
        if(!o.isMesh)return;
        o.receiveShadow=true;
        o.castShadow=o.scale.x<5 && o.scale.z<5;
        if(set==="entrance"&&o.geometry.type==="SphereGeometry"){
          o.material=tube;
          o.castShadow=false;
        }
      });
      tube.color.set(set==="entrance"?0xfff3ce:0xe1ffff);
      if(set==="staff"){
        for(const x of [-3.5,.52])box(world,[x,3.45,-2.73],[.075,2.6,.07]).material=tube;
        box(world,[-1.5,1.76,-2.43],[1.32,.023,.04]).material=tube;
      }
      return {plot,keyPower:key.intensity,rimPower:points[0].intensity};
    },
    ground(parent,p,k,press){
      const anchor=new T.Group();
      anchor.position.fromArray(p);
      anchor.scale.setScalar(k);
      parent.add(anchor);
      contact(anchor,0,.009,0,2.42);
      if(press)contact(anchor,footprint.frontAxle,.009,footprint.trackHalf,.53);
    },
    dispose(){
      key.shadow.dispose();
      map.dispose();plane.dispose();shade.dispose();tube.dispose();
    },
  };
}
