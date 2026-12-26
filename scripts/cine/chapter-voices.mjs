// Recut the private Chapter 1 dialogue reels. Only the Opus lines ship.
// node scripts/cine/chapter-voices.mjs <master directory>
import {execFileSync} from "node:child_process";
import {join} from "node:path";
import {cupShots} from "../../src/ui/cupShots.js";
import {managerBeats} from "../../src/ui/managerShots.js";

const root=process.argv[2] || ".diag-captures/cast";
const shots=[
  ...["expression","principle","award","road","travel","refreshments","gary"]
    .flatMap(scene=>cupShots(scene,{levelId:"rooftop",imitation:3,rank:1})),
  ...cupShots("gary",{rank:2}),...managerBeats(),
];
const windows=new Map(shots.filter(s=>s.line).map(s=>[s.line,s.duration-s.at-.27]));
// Seconds in the original stereo recordings, including room for consonants.
const cuts=[
  ["BR_KAREN_01","karen3",0.555,3.17],
  ["BR_KAREN_02","karen3",4.095,5.77],
  ["BR_KAREN_03","karen3",6.645,7.385],
  ["KAREN_007","karen3",8.415,11.215],
  ["BR_KEVIN_01","kevin2",0.515,2.188],
  ["BR_KEVIN_02","kevin2",3.115,5.72],
  ["PP03_KEVIN_01","kevin2",6.575,7.74],
  ["PP03_KEVIN_02","kevin2",8.647,9.352],
  ["KEVIN_008","kevin2",10.395,12.445],
  ["KEVIN_013","kevin2",13.495,14.96],
  ["PP08_KEVIN_01","kevin2",15.64,16.275],
  ["PP03_WAYNE_01","wayne3",0.575,1.62],
  ["PP03_WAYNE_02","wayne3",2.385,3.99],
  ["PP05_WAYNE_01","wayne3",4.795,8.38],
  ["WAYNE_006","wayne3",9.365,10.705],
  ["WAYNE_007","wayne3",11.765,12.92],
  ["PP03_GARY_01","gary",0.515,6.255],
  ["PP03_GARY_02","gary",7.255,9.865],
  ["PP04_GARY_01","gary",10.875,14.15],
  ["PP04_GARY_02","gary",14.955,17.54],
  ["PP07_GARY_01","gary",18.225,21.255],
  ["GARY_006","gary",22.265,25.915],
  ["PP08_GARY_01","gary",27.005,28.055],
  ["GARY_007","gary",29.075,32.455],
  ["GARY_005","gary",33.565,37.685],
  ["GARY_002","gary",38.695,43.082],
  ["GARY_008","gary",43.955,46.48],
  ["GARY_003","gary",47.475,48.495],
  ["GARY_004","gary",49.555,51.907],
  ["GARY_009","gary",52.925,55.025],
  ["GARY_001","gary",56.165,57.66],
];
for(const [id,take,start,end] of cuts){
  const budget=windows.get(id);
  if(!budget || !windows.delete(id))throw Error("Unknown or repeated line "+id);
  const file=name=>join(root,name+".wav");
  const inputs=["-i",file(take)];
  let filter="[0:a]atrim="+start+":"+end+",asetpts=PTS-STARTPTS";
  let duration=end-start;
  if(id==="PP08_KEVIN_01"){
    // Join two performances of the same line at the sibilant before “disgusted”.
    inputs.push("-i",file("kevin"));
    filter+="[a];"+
      "[1:a]atrim=16.386:17.67,asetpts=PTS-STARTPTS,volume=2dB[b];"+
      "[a][b]acrossfade=d=0.012";
    duration+=17.67-16.386-.012;
  }
  const tempo=Math.max(1,duration/(budget-.025));
  if(tempo>1.08)throw Error("Review timing for "+id);
  // Trim silence, preserve vocal pitch and make the last few ms safe on seek.
  filter+=",aformat=channel_layouts=mono,highpass=f=68";
  if(tempo>1)filter+=",atempo="+tempo;
  const level=id==="GARY_001"||id==="PP03_GARY_02"||id==="WAYNE_007"?-19:-17;
  filter+=",loudnorm=I="+level+":LRA=7:TP=-3,aresample=48000,"+
    "atrim=end="+budget.toFixed(3)+",afade=t=in:d=0.007,areverse,afade=t=in:d=0.023,areverse";
  execFileSync("ffmpeg",["-loglevel","error","-y",...inputs,"-filter_complex",filter,
    "-ar","48000","-ac","1","-c:a","libopus","-b:a","96k",join("public/sounds/cup",id+".opus")]);
}
if(windows.size)throw Error("Missing cuts: "+[...windows.keys()].join(", "));
