import {getRoundState, setRoundScores} from "/src/stores/gameStore.js";
import {RAPIER,getRapierBuild} from "/src/physics/rapierInstance.js";
import {changes,state,pose,methods,encode,decode,check} from "./tape.mjs";
import {getZoneWireState} from "/src/modes/blueLightSpecial.js";
import {getCurrentLevelId} from "/src/levels/levelManager.js";
import {getAiAxis,setSoloRubberbandActive} from "/src/simulation.js";
import {getActiveAiDifficulty,setActiveAiDifficulty} from "/src/aiDifficulty.js";
import {resolveNpcChargeHold} from "/src/orchestration/cartOrchestration.js";
let reading, cursor;
export function observe(kind,fn){
  if(reading){
    const pair=reading[cursor++];
    if(pair?.[0]!==kind)throw Error("Unexpected NPC read "+kind);
    return pair[1];
  }
  const value=fn?.();
  if(frame)guard(()=>frame.reads.push([kind,kind==="zone" && value?{...value}:value]));
  return value;
}
import {DIRECTIVES} from "/src/directives/directives.js";
import {CONFIG} from "/src/config.js";
import {stripLifeCargo} from "/src/cargoLoad.js";
function settings(){
  return Object.values(DIRECTIVES).flatMap(d=>d.overrides??[]).map(({path})=>{
    const keys=path.split(".");
    const key=keys.pop();
    const obj=keys.reduce((o,k)=>o[k],CONFIG);
    return {obj,key,base:obj[key]};
  });
}
let config;
const api=window.replay01={};
const request=window.replayRequest;
const playback=request?.play?JSON.parse(await (await fetch("/replay-input.ccr")).text(),decode):null;
let tape, prior, inside=false, pending=[], restore=[], frame;
function stop(reason,error) {
  for(const undo of restore) undo();
  restore=[];
  api.reason=reason;
  if(error) api.error=String(error.stack||error);
  api.done=true;
}
function guard(fn) {
  try {return fn()} catch(error){stop("capture failed",error)}
}
function start(args,carts) {
  if(getCurrentLevelId()!==request.level)throw Error("Wrong arena "+getCurrentLevelId());
  config=settings();
  tape={format:2,multiplayer:request.multiplayer,level:request.level,rules:request.rules,build:request.build,
    variant:getRapierBuild(),version:RAPIER.version(),dt:args.dt,
    snapshot:Array.from(args.world.takeSnapshot()),
    roster:carts.map(c=>[c.slotIndex,c.body.handle,c.collider.handle]),
    local:args.localCart?.slotIndex,npcs:args.npcs.map(c=>c.slotIndex),frames:[]};
  prior=carts.map(()=>({}));
  // Only observe mutations made between fixed steps (e.g. hop and respawn).
  for(const c of carts) for(const name of methods) {
    const body=c.body, original=body[name];
    if(typeof original!=="function")continue;
    const own=Object.hasOwn(body,name);
    body[name]=function(...params){
      if(!inside)guard(()=>pending.push([c.slotIndex,name,structuredClone(params)]));
      return original.apply(this,params);
    };
    restore.push(()=>{if(own)body[name]=original;else delete body[name]});
  }
  const begin=performance.now();
  const timer=setInterval(()=>guard(()=>{
    const round=getRoundState();
    api.phase=round.phase;
    api.duration=performance.now()-begin;
    if(round.phase!=="running"||api.duration>=150000){
      tape.finalScores=round.scores;
      stop(round.phase==="running"?"regulation":round.phase);
    }
  }),100);
  restore.push(()=>clearInterval(timer));
  api.export=()=>JSON.stringify(tape,encode);
}
export function draw() {
  return observe("random",Math.random);
}
export function drive(run,args) {
  if(!request||api.done)return run(args);
  if(!args.isHost){
    if(tape)stop("migration");
    return run(args);
  }
  const round=getRoundState();
  if(round.phase!=="running"){
    if(tape)stop(round.phase);
    return run(args);
  }
  const carts=args.allCarts.filter(c=>c?.body);
  if(request.play){
    guard(()=>play(run,args,carts,playback));
    stop("playback");
    return;
  }
  const cb=args.callbacks;
  const wrapped=guard(()=>{
    if(!tape)start(args,carts);
    if(carts.length!==prior.length||carts.some((c,i)=>c.body.handle!==tape.roster[i][1]||c.slotIndex!==tape.roster[i][0])){
      stop("roster boundary");return;
    }
    frame={now:args.now,modifiers:config.map(({obj,key,base})=>obj[key]===base?null:obj[key]/base),spills:{},zone:getZoneWireState(),scores:round.scores,ops:pending,reads:[],ai:[],difficulty:getActiveAiDifficulty(),
      delta:carts.map((c,i)=>changes(prior[i],state(c))),remote:[]};
    pending=[];
    return {...args,callbacks:{...cb,
      onSpill(c){
        cb.onSpill(c);
        guard(()=>frame.spills[c.slotIndex]=c.spillBoostUntilMs);
      },
      getAxis(){
        const axis=cb.getAxis();
        guard(()=>frame.axis={...axis});
        return axis;
      },
      resolveCartForConn(id){
        const c=cb.resolveCartForConn(id);
        if(c?.body)guard(()=>{
          const {throttle,steer,nitro}=args.remoteInputs.get(id);
          frame.remote.push([c.slotIndex,{throttle,steer,nitro}]);
        });
        return c;
      },
      getAiAxis(now,c){
        const before=guard(()=>state(c));
        const axis=cb.getAiAxis(now,c);
        if(before)guard(()=>frame.ai.push([c.slotIndex,{...axis},changes(before,state(c))]));
        return axis;
      }
    }};
  });
  if(!wrapped)return run(args);
  inside=true;
  try {run(wrapped)} finally {inside=false}
  if(!api.done)guard(()=>{
    prior=carts.map(state);
    frame.poses=carts.map(pose);
    tape.frames.push(frame);
    api.steps=tape.frames.length;
    if(api.steps>=request.limit)stop("limit");
  });
  frame=null;
}

function play(run,args,live,t) {
  if(![1,2].includes(t.format)||!t.frames.length||t.variant!==getRapierBuild()||t.version!==RAPIER.version()||args.dt!==t.dt)
    throw Error("Incompatible replay");
  const world=RAPIER.World.restoreSnapshot(Uint8Array.from(t.snapshot));
  const eventQueue=new RAPIER.EventQueue(true);
  const carts=t.roster.map(([slotIndex,b,c])=>({slotIndex,body:world.getRigidBody(b),collider:world.getCollider(c)}));
  const bySlot=new Map(carts.map(c=>[c.slotIndex,c]));
  const localCart=bySlot.get(t.local);
  const npcs=t.npcs.map(id=>bySlot.get(id));
  const config=settings();
  const slots=carts.map(c=>({kind:npcs.includes(c)?"npc":"human",connId:String(c.slotIndex)}));
  if(request.ai)setSoloRubberbandActive(!t.multiplayer);
  const start=performance.now();
  try {
    for(const [index,f] of t.frames.entries()){
      if(f.modifiers)config.forEach(({obj,key,base},i)=>obj[key]=base*(f.modifiers[i]??1));
      for(const [slot,name,params] of f.ops){
        if(!methods.includes(name))throw Error("Unexpected body operation");
        const c=bySlot.get(slot);
        // Cart cargo updates always clear density and refresh mass in the same call.
        if(name==="setAdditionalMassProperties")c.collider.setDensity(0);
        c.body[name](...params);
        if(name==="setAdditionalMassProperties")c.body.recomputeMassPropertiesFromColliders(true);
      }
      carts.forEach((c,i)=>Object.assign(c,f.delta[i]));
      setRoundScores(f.scores);
      if(request.ai){
        if(!f.reads)throw Error("No AI reads");
        reading=f.reads;
        cursor=0;
        setActiveAiDifficulty(f.difficulty);
      }
      const callbacks={
        onSpill(c){
          stripLifeCargo(c);
          c.spillBoostUntilMs=f.spills?.[c.slotIndex];
        },
        getAxis:()=>({...f.axis}),
        resolveCartForConn:id=>bySlot.get(id),
        triggerRamBoost:(c,now)=>args.callbacks.triggerRamBoost(c,now,{silent:true}),
        getAiAxis(now,c){
          const [,axis,patch]=f.ai.find(([slot])=>slot===c.slotIndex);
          if(request.ai){
            const computed=getAiAxis(now,c,carts,slots);
            Object.assign(computed,resolveNpcChargeHold(c,carts));
            for(const field of new Set([...Object.keys(axis),...Object.keys(computed)])){
              if(axis[field]!==computed[field])throw Error(`Step ${index+1} cart ${c.slotIndex} AI ${field} expected ${axis[field]} got ${computed[field]}`);
            }
            return computed;
          }
          Object.assign(c,patch);
          return axis;
        }
      };
      run({world,eventQueue,allCarts:carts,localCart,npcs,remoteInputs:new Map(f.remote),
        dt:t.dt,now:f.now,isHost:true,callbacks});
      for(const [i,c] of carts.entries())check(index+1,c.slotIndex,f.poses[i],pose(c));
      if(request.ai && cursor!==reading.length)throw Error("Unused NPC reads at step "+(index+1));
      api.steps=index+1;
    }
    api.elapsedMs=performance.now()-start;
  }finally{for(const {obj,key,base} of config)obj[key]=base;reading=null;eventQueue.free();world.free()}
}
