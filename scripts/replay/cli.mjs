import {createServer} from "vite";
import {chromium} from "playwright";
import {readFileSync,writeFileSync} from "node:fs";
import {gzipSync,gunzipSync} from "node:zlib";
import {execFileSync} from "node:child_process";
import {decode} from "./tape.mjs";
const [action,path="match.ccr",level="classicRecord",rules="classic",steps="15000"]=process.argv.slice(2);
const play=action==="record"?null:gunzipSync(readFileSync(path)).toString();
const data=play?JSON.parse(play,decode):null;
const request={play,ai:process.argv.includes('--ai'),level:data?.level??level,rules:data?.rules??rules,limit:play?15000:Number(steps),
 build:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim()};
if(!Number.isInteger(request.limit)||request.limit<1||request.limit>20000)throw Error("Invalid step limit");
const server=await createServer({server:{host:"127.0.0.1",watch:null,port:5278,open:false},logLevel:"error",
 plugins:[{name:"replay-only",enforce:"pre",transform(code,id){
 if(!id.endsWith("/src/simulation.js"))return;
 if(!code.includes("export function runFixedPhysicsStep({"))throw Error("Replay hook needs review");
 return 'import {drive,draw,observe} from "/scripts/replay/driver.mjs";\n'+
 code.replace("export function runFixedPhysicsStep({","function fixedStep({").replaceAll("Math.random()","draw()")
 .replaceAll("_aiZoneObjective?.()", "observe('zone',_aiZoneObjective)")
 .replace("getRoundClockNowMs() - round.startedAtMs","observe('elapsed',()=>getRoundClockNowMs() - round.startedAtMs)")+
 "\nexport function runFixedPhysicsStep(args){return drive(fixedStep,args)}";
 }}]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({channel:"chrome",args:["--enable-gpu","--ignore-gpu-blocklist"]});
 const page=await browser.newPage({viewport:{width:640,height:360}});
 page.on("pageerror",e=>console.error(e.message.slice(0,240)));
 await page.addInitScript(r=>{
   window.replayRequest=r;
   Object.assign(localStorage,{cartRaveUsername:"Replay",cartRaveHowToSeen:"1",cartRaveBootSeen:"1",cartRaveLevel:r.level,cartRaveAiDifficulty:"hard",cartRaveQualityTier:"low",cartRaveTierMigration:"2",cartRaveMuted:"true"});
 },request);
 const url=new URL(server.resolvedUrls.local[0]);
 url.search=new URLSearchParams({room:"solo",level:request.level,rules:request.rules,preset:"low",renderer:"webgl"});
 await page.goto(url.href,{waitUntil:"domcontentloaded"});
 if(!play){
   await page.waitForFunction(()=>window.replay01?.steps||window.replay01?.done,null,{timeout:90000});
   await page.keyboard.down("w");
   await page.keyboard.down("a");
 }
 await page.waitForFunction(()=>window.replay01?.done,null,{timeout:240000});
 const result=await page.evaluate(()=>({...window.replay01,export:undefined}));
 console.log(result);
 if(result.error)throw Error(result.error);
 if(!play){
   const length=await page.evaluate(()=>{window.output=window.replay01.export();return window.output.length});
   let json="";
   for(let i=0;i<length;i+=2000000)json+=await page.evaluate(i=>window.output.slice(i,i+2000000),i);
   writeFileSync(path,gzipSync(json),{flag:"wx"});
 }
}finally{await browser?.close();await server.close()}
