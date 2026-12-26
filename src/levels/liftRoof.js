import * as T from "three";
import {CONFIG} from "../config.js";

export function liftRoof({world,signal,pass,box,own},roof,steady){
  const stage=new T.Scene();
  let arena,cabin;
  const flash=new T.DirectionalLight(0xb9e2ff,0);
  flash.position.set(-5,9,4);roof.add(flash);
  const strike=new T.Group();
  roof.add(strike);
  const bolt=own(new T.MeshBasicMaterial({color:0xdeefff,transparent:true,depthWrite:false,fog:false}));
  for(const path of [
    [[-23,55],[-31,42],[-27,43],[-35,33],[-31,34],[-36,24],[-39,22],[-44,10]],
    [[-35,33],[-42,29],[-41,27],[-48,23]]
  ]){
    /** @type {T.CurvePath<T.Vector3>} */
    const line=new T.CurvePath();
    for(let i=1;i<path.length;i++){
      const v=point=>new T.Vector3(point[0]+22,point[1],-102);
      line.add(new T.LineCurve3(v(path[i-1]),v(path[i])));
    }
    strike.add(new T.Mesh(own(new T.TubeGeometry(line,90,.136,5)),bolt));
  }
  if(pass===1)box(roof,0,-.25,0,44,.5,44,0x334657);
  const ready=pass>1?import("./rooftop.js").then(async({createRooftopScenery,loadRooftopRotor})=>{
    if(signal.aborted)return;
    const rotor=await loadRooftopRotor(signal);
    if(signal.aborted)return rotor?.dispose();
    arena=createRooftopScenery(stage,CONFIG,steady,rotor);
  }):null;
  return {ready,dispose(){arena?.dispose();},pose(s){
    if(!arena)return;
    cabin??={fog:world.fog,background:world.background};
    const set=s.roof?stage:cabin;
    world.background=set.background;
    world.fog=set.fog;
    if(s.roof){
      if(!stage.parent)roof.add(stage);
      const strength=s.elevator.lightning;
      flash.intensity=strength*3.2;
      strike.visible=strength>.01;
      bolt.opacity=strength;
      arena.update(s.elapsed*1000);
    }
  }};
}
