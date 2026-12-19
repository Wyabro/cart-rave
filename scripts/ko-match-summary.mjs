import {existsSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {basename, join, resolve} from "node:path";
import {pathToFileURL} from "node:url";

// Usage: node scripts/ko-match-summary.mjs [cohort directory] [accepted.txt].

const RUN_FILE=/^(high|ultra)-(cold|after)-(\d+)-(match|load)\.json$/;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const q=(a,p=.5)=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
const round=n=>Math.round(n*10)/10;
const rounded=n=>Number.isFinite(n)?round(n):null;
function median(a){
 if(!a.length)return null;
 const sorted=[...a].sort((x,y)=>x-y),mid=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}

// Match the accepted GFX-13 harness: the event interval and the next 100 ms.
function eventPeaks(times,events){
 const frames=times.slice(1).map((t,i)=>[t,t-times[i]]);
 return events.map(t=>Math.max(0,...frames.filter(([x,g])=>x>=t&&x-g<=t+100).map(x=>x[1])));
}

function buildKey(d){
 const b=d.build;
 if(!b||typeof b!=="object")throw Error("Missing build identity for "+d.name);
 return JSON.stringify([b.sha??null,b.bundle??null,b.builtAt??null,b.runtime??null]);
}

export function metrics(d){
 if(!Array.isArray(d.errors))throw Error("Missing error log for "+d.name);
 if(d.errors.length)throw Error(`Invalid run ${d.name}: ${d.errors.join("; ")}`);
 buildKey(d);
 if(!Array.isArray(d.frames)||d.frames.length<2)throw Error("Missing frames for "+d.name);
 if(!Array.isArray(d.falls)||!Array.isArray(d.respawns))throw Error("Missing life event log for "+d.name);
 const times=d.frames.map(f=>f[0]);
 const dt=times.slice(1).map((v,i)=>v-times[i]);
 const inRound=t=>t>=d.start&&t<=times.at(-1);
 const kos=d.kos.filter(inRound);
 const boot=k=>d.timeline?.findLast(x=>x.name===k)?.tMs;
 const warm=d.warm.at(-1)||[];
 const load={play:round(boot("carts-ready")-boot("play-entry")),shader:round(boot("play-shader-end")-boot("play-shader-start")),prepare:round(warm[1]-warm[0]),pass:round(warm[2]-warm[0]),toStart:round(d.start-boot("play-entry")),navigation:round(d.start)};
 if(!Number.isFinite(load.play)||!Number.isFinite(load.shader)||!Number.isFinite(load.prepare))throw Error("Missing startup samples for "+d.name);
 const info={name:d.name,scope:d.scope,build:d.build,phase:d.phase,backend:d.backend,prepared:d.prepared,level:d.level,errors:d.errors.length,counts:[...new Set(d.counts)],sizes:[...new Set(d.sizes.map(String))],...load};
 if(d.scope==="load")return info;
 if(!kos.length)throw Error("Missing KO samples for "+d.name);
 const returns=d.respawns.map(([t])=>t).filter(inRound);
 const hits=d.contacts.filter(([t])=>inRound(t));
 const koPeaks=eventPeaks(times,kos),respawnPeaks=eventPeaks(times,returns);
 const starts=kos.map(t=>times.findIndex(x=>x>=t));
 const longNearKO=dt.filter((v,i)=>v>50&&starts.some(j=>i>=j-1&&i<j+3)).length;
 const slow=dt.map((v,i)=>[round(times[i]-d.start),round(v)]).sort((a,b)=>b[1]-a[1]).slice(0,4);
 return {...info,longNearKO,duration:round((times.at(-1)-d.start)/1000),frames:times.length,fps:round(1000/mean(dt)),p50:round(q(dt)),p95:round(q(dt,.95)),p99:round(q(dt,.99)),long:dt.filter(v=>v>50).length,contacts:hits.length,kos:kos.length,sparks:d.sparks.length,pulses:d.pulses.length,
  firstKoPeak:rounded(koPeaks[0]),laterKoPeak:rounded(median(koPeaks.slice(1))),worstKoPeak:rounded(Math.max(...koPeaks)),koPeaks:koPeaks.map(round),
  returns:returns.length,medianRespawnPeak:rounded(median(respawnPeaks)),respawnPeaks:respawnPeaks.map(round),slow};
}

export function selectRuns(names,load,accepted=null){
 const selected=accepted??names.filter(f=>RUN_FILE.test(f));
 if(!selected.length)throw Error("No matching KO match runs");
 if(new Set(selected).size!==selected.length)throw Error("Duplicate runs in cohort");
 const runs=selected.map(file=>{
  const match=RUN_FILE.exec(file);
  if(!match)throw Error("Invalid run filename "+file);
  const d=load(file);
  if(d.name!==file.slice(0,-5)||d.scope!==match[4])throw Error("Run identity mismatch for "+file);
  return d;
 });
 if(new Set(runs.map(buildKey)).size>1)throw Error("Mixed build cohorts; select one accepted.txt cohort");
 if(!accepted&&runs.some(d=>!d.build.sha||d.build.sha==="unknown"||!d.build.bundle))throw Error("Explicit accepted.txt cohort required for development builds");
 return runs;
}

export function summarizeDirectory(directory,acceptedFile=null){
 const dir=resolve(directory),names=readdirSync(dir);
 const acceptedPath=acceptedFile||(existsSync(join(dir,"accepted.txt"))?join(dir,"accepted.txt"):null);
 const accepted=acceptedPath?readFileSync(acceptedPath,"utf8").trim().split(/\s+/).filter(Boolean).map(file=>basename(file)):null;
 return selectRuns(names,file=>JSON.parse(readFileSync(join(dir,file),"utf8")),accepted).map(metrics);
}

function main(){
 const dir=resolve(process.argv[2]??".diag-captures/ko13/current");
 const results=summarizeDirectory(dir,process.argv[3]?resolve(process.argv[3]):null);
 console.table(results.map(({koPeaks,respawnPeaks,slow,counts,sizes,level,phase,backend,prepared,build,...r})=>({...r,build:build.sha??"unknown",bundle:build.bundle??"dev"})));
 writeFileSync(join(dir,"metrics.json"),JSON.stringify(results,null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
