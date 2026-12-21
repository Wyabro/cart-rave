// Rebuild only the corporate inserts. The player is always rendered live.
// orientation.webp is the original, static title artwork used in the set.
import {execFileSync} from "node:child_process";
import sharp from "sharp";
const root=".diag-captures/cine-ch1-s1-another-day-at-work/pass-05/";
const marks="0.25 3 6.25 9.5 11.45 14 16.5 23.5 24.5 28.5 29.75 33.5 34.25 41.25 44.25 48.5 51.58 52.7 55.25 57 63 65 68.9 70.75 73".split(" ");
for(const stable of [false,true]){
  const variant=stable?"no-flashes":"standard";
  const args=["scripts/capture-opening.mjs","--finish","--vhs",...(stable?["--no-flashes"]:[]),...marks];
  execFileSync(process.execPath,args,{stdio:"inherit"});
  const dir=root+variant+"/default-720/seeks/";
  const out="public/cinematics/";
  execFileSync("ffmpeg",["-v","error","-y","-i",dir+"tape.mp4","-an","-c:v","libx264","-crf","22","-g","24","-pix_fmt","yuv420p","-movflags","+faststart",out+(stable?"orientation-stable":"orientation")+".mp4"],{stdio:"inherit"});
  if(stable){
    for(const [time,id] of [["23.500","family"],["28.500","transfer"],["33.500","portrait"],["55.250","offer"]]){
      await sharp(dir+time+"-"+id+".png").extract({left:160,top:0,width:960,height:720}).webp({quality:94}).toFile(out+id+".webp");
    }
  }
}
