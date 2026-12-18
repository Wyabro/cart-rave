import {getRoundState, setRoundScores} from "/src/stores/gameStore.js";
import {RAPIER,getRapierBuild} from "/src/physics/rapierInstance.js";
import {changes,state,pose,methods,encode,decode,check} from "./tape.mjs";
const api=window.replay01={};
const request=window.replayRequest;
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
  tape={format:1,level:request.level,rules:request.rules,build:request.build,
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
  api.export=()=>JSON.stringify(tape,encode);
}
export function draw() {
  const value=Math.random();
  if(frame)frame.random.push(value);
  return value;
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
    guard(()=>play(run,args,carts,JSON.parse(request.play,decode)));
    stop("playback");
    return;
  }
  const cb=args.callbacks;
  const wrapped=guard(()=>{
    if(!tape)start(args,carts);
    if(carts.length!==prior.length||carts.some((c,i)=>c.body.handle!==tape.roster[i][1]||c.slotIndex!==tape.roster[i][0])){
      stop("roster boundary");return;
    }
    frame={now:args.now,scores:round.scores,ops:pending,random:[],ai:[],
      delta:carts.map((c,i)=>changes(prior[i],state(c))),remote:[]};
    pending=[];
    return {...args,callbacks:{...cb,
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
