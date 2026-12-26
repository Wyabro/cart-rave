import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Only the offline corporate tape renderer needs the NVIDIA SimReady C01.
// Its local +Z points towards the load, +Y is up and the wheel pins run on X.
export async function loadForklift(){
  const url=new URL("../../art/models/simready/forklift.glb",import.meta.url);
  const {scene}=await new GLTFLoader().loadAsync(url.href);
  const resources=new Set();
  scene.traverse(o=>{
    if(!o.isMesh)return;
    resources.add(o.geometry);
    resources.add(o.material);
    for(const v of Object.values(o.material))if(v?.isTexture)resources.add(v);
    if(o.material.name.startsWith("opaque__plastic__red_"))o.material.color.set(0xffb233);
  });
  function part(id){
    const o=scene.getObjectByName("sm_"+id+"_c01_mesh_00");
    if(!o)throw new Error("Missing forklift part: "+id);
    return o;
  }
  const wheels=[1,2,3,4].map(i=>part("wheel"+i));
  const forks=[part("fork1"),part("fork2")];
  const carriage=[...forks,part("mast_stage3"),part("mast_stage4")];
  const slide=part("mast_stage2");
  const rest=new Map([...carriage,slide].map(o=>[o,o.position.y]));
  // Fit the narrow side of the 4:3 frame, keeping the heel next to the riser.
  scene.rotation.y=-Math.PI/2;
  scene.scale.z=.66;
  scene.position.set(.654,0,-.39);
  // Counter the shortened wheelbase at each axle so tires still roll in circles.
  for(const wheel of wheels){
    if(wheel.children.length<2)throw new Error("Incomplete C01 rim or tire: check UDIM export");
    wheel.scale.z=1/scene.scale.z;
  }
  // Extend the blades for the three-cart deck. Leave the vertical mounts intact.
  for(const fork of forks){
    const geometry=fork.geometry;
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i);
      if(z>.18)p.setZ(i,.18+(z-.18)*8);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return {
    place(parent,s){
      parent.add(scene);
      // Absolute transforms keep the motion identical when seeking in reverse.
      // The blade top starts at .140 m, the old fork cue tracked its center.
      const travel=s.forkY+.069-.140;
      slide.position.y=rest.get(slide)+travel*.5;
      for(const o of carriage)o.position.y=rest.get(o)+travel;
      for(const wheel of wheels){
        for(const part of wheel.children)part.rotation.x=-s.lift[0]/wheel.position.y;
      }
    },
    dispose(){
      for(const r of resources)r.dispose();
    },
  };
}
