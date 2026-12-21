// Build the synchronized driving comparison from the Solo trial traces.
import {readFileSync, mkdirSync} from "node:fs";
import {execFileSync} from "node:child_process";
import sharp from "sharp";
import assert from "node:assert/strict";

process.chdir(process.argv[2]);
const trial=process.argv.includes("--hop-trial");
const left=trial?"fifty":"ground";
const [ground,hop]=[left,"hop"].map(n=>JSON.parse(readFileSync(n+".json","utf8")));
const landing=hop.findIndex((r,i)=>i>0 && !r.air && hop[i-1].air);
assert.deepEqual(ground.map(r=>r.turn),hop.map(r=>r.turn));
assert.ok(ground.every(r=>(trial || !r.air) && !r.mix));
assert.ok(hop.every(r=>!r.mix && (!r.turn || r.air)));
assert.ok(Math.abs(ground[27].speed-hop[27].speed)<0.01);
assert.ok(Math.hypot(ground[27].x-hop[27].x,ground[27].z-hop[27].z)<0.01);
assert.ok(hop[landing].speed >= hop[landing-1].speed * 0.98, "Lost speed at touchdown");
assert.ok(Math.abs(hop[landing].yaw/ground[landing].yaw-(trial?1.75/1.5:1.75))<0.02);
const blue="#67d8ff",gold="#ffbd59",white="#f6f8ff",dim="#b2bfd1";
const label=(x,y,size,txt,fill=white,weight=600)=>`<text x="${x}" y="${y}" font-family="Segoe UI" font-size="${size}" font-weight="${weight}" fill="${fill}">${txt}</text>`;
const svg=(h,inner)=>sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="${h}"><rect width="100%" height="100%" fill="#0c1320"/>${inner}</svg>`));
function path(rows,i,c) {
  const point=r=>[1015+(r.x-8)*5.7,17+(29-r.z)*5.7];
  const list=rows.slice(0,i+1).map(point);
  const [x,y]=list.at(-1);
  return `<polyline points="${list.join(" ")}" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="7" fill="${c}"/>`;
}
mkdirSync("frames",{recursive:true});
for(let i=0;i<156;i++){
  let art=path(ground,i,blue)+path(hop,i,gold);
  for(const [rows,x,c] of [[ground,55,blue],[hop,1140,gold]]){
    const r=rows[i];
    art+=label(x,52,24,i<landing?"HEADING CHANGE":"HEADING AT LANDING",dim)
      +label(x,146,84,Math.abs(rows[Math.min(i,landing)].yaw).toFixed(1)+"°",c,700)
      +label(x,206,32,r.speed.toFixed(1)+" m/s",white)
      +label(x+350,122,34,r.air?"Airborne":"Grounded",white)
      +label(x+350,171,27,r.turn?"58% left":"Steering centered",r.turn?c:dim);
  }
  await svg(240,art).png().toFile("frames/"+String(i).padStart(3,"0")+".png");
}
for (const speed of [1,2]) {
  await svg(100,label(55,63,42,trial?"Hop +50%":"No hop",blue,700)+label(1015,63,42,trial?"Hop +75%":"Hop, then turn",gold,700)
    +label(548,61,27,"NIGHT SHIFT    /    SOLO",dim)+label(1600,61,27,speed===1?"Normal speed":"Half speed",dim)).png().toFile("top"+speed+".png");
}
const input=(n,rows)=>`[${n}:v]trim=start=${(0.30+rows[34].ms/1000-34/60).toFixed(3)},setpts=PTS-STARTPTS,fps=60,scale=960:540,tpad=stop_mode=clone:stop_duration=1,trim=end_frame=156[v${n}]`;
const graph=[input(0,ground),input(1,hop),
  "[v0][v1]hstack,drawbox=x=958:y=0:w=4:h=ih:color=0x0c1320:t=fill[views]",
  "[views][2:v]vstack=shortest=1,split[a][b]",
  "[3:v][a]vstack=shortest=1,setpts=PTS-STARTPTS[normal]",
  "[4:v][b]vstack=shortest=1,setpts=2*(PTS-STARTPTS),fps=60,tpad=stop_mode=clone:stop_duration=1.2[slow]",
  "[normal][slow]concat=n=2:v=1:a=0[out]"].join(";");
execFileSync("ffmpeg",["-loglevel","error","-y","-i",left+".webm","-i","hop.webm","-framerate","60","-i","frames/%03d.png",
  ...[1,2].flatMap(n=>["-loop","1","-framerate","60","-i","top"+n+".png"]),
  "-filter_complex",graph,"-map","[out]","-an","-pix_fmt","yuv420p","-c:v","libx264","-crf","16","-preset","veryfast","-movflags","+faststart","air-turn.mp4"]);
console.log("Landing",landing,ground[landing].yaw,hop[landing].yaw);
