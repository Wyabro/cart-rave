import {readFileSync, readdirSync, writeFileSync} from "node:fs";
// Run from the repo root after scripts/ko-match.mjs. Keep raw observations for replayable analysis.
process.chdir(".diag-captures/ko13");
const files=readdirSync(".").filter(f=>/^(high|ultra)-(cold|after)-\d+.json$/.test(f));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const q=(a,p=.5)=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
const round=n=>Math.round(n*10)/10;
function metrics(d){
 const times=d.frames.map(f=>f[0]);
 const dt=times.slice(1).map((v,i)=>v-times[i]);
 const kos=d.kos.filter(t=>t>=d.start && t<=times.at(-1));
 const hits=d.contacts.filter(([t])=>t>=d.start&&t<=times.at(-1));
 // Score can occur between ticks. Include the interval containing it and the next three.
 const windows=kos.map(t=>{
   const i=times.findIndex(x=>x>=t);
   return Math.max(...dt.slice(Math.max(0,i-1),i+3));
 });
 const boot=k=>d.timeline?.findLast(x=>x.name===k)?.tMs;
 const warm=d.warm.at(-1)||[];
 const load={play:round(boot("carts-ready")-boot("play-entry")),shader:round(boot("play-shader-end")-boot("play-shader-start")),prepare:round(warm[1]-warm[0]),pass:round(warm[2]-warm[0]),toStart:round(d.start-boot("play-entry")),navigation:round(d.start)};
 if(!Number.isFinite(load.play) || !Number.isFinite(load.shader) || !Number.isFinite(load.prepare)) throw Error("Missing startup samples for "+d.name);
 const info={name:d.name,phase:d.phase,backend:d.backend,prepared:d.prepared,level:d.level,errors:d.errors.length,counts:[...new Set(d.counts)],sizes:[...new Set(d.sizes.map(String))],...load};
 if(d.scope==="load")return info;
 const starts=kos.map(t=>times.findIndex(x=>x>=t));
 const longNearKO=dt.filter((v,i)=>v>50 && starts.some(j=>i>=j-1 && i<j+3)).length;
 const slow=dt.map((v,i)=>[round(times[i]-d.start),round(v)]).sort((a,b)=>b[1]-a[1]).slice(0,4);
 return {...info,longNearKO,duration:round((times.at(-1)-d.start)/1000),frames:times.length,fps:round(1000/mean(dt)),p50:round(q(dt)),p95:round(q(dt,.95)),p99:round(q(dt,.99)),long:dt.filter(v=>v>50).length,contacts:hits.length,kos:kos.length,sparks:d.sparks.length,pulses:d.pulses.length,first:round(windows[0]),repeat:round(q(windows.slice(1))),worst:round(Math.max(...windows)),slow,peaks:windows.map(round)};
}
const results=files.map(f=>metrics(JSON.parse(readFileSync(f))));
console.table(results.map(({peaks,slow,counts,sizes,level,phase,backend,prepared,...r})=>r));
writeFileSync("metrics.json",JSON.stringify(results,null,2));
