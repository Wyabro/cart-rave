// Rebuild only the corporate inserts. The player is always rendered live.
// orientation.webp is the original, static title artwork used in the set.
import {execFileSync} from "node:child_process";
import sharp from "sharp";
const root=".diag-captures/cine-ch1-s1-another-day-at-work/pass-05/";
const marks="16.5 19.5 21.7 22.65 23.25 23.5 24.5 25.5 28.5 29.75 31.15 31.7 31.9 32.125 33.5 34.25 55.25 56.167 56.625 57.5 58.208 60.25".split(" ");
for(const stable of [false,true]){
  const variant=stable?"no-flashes":"standard";
  const args=["scripts/capture-opening.mjs","--finish","--vhs",...(stable?["--no-flashes"]:[]),...marks];
  execFileSync(process.execPath,args,{stdio:"inherit"});
  const dir=root+variant+"/default-720/seeks/";
  const out="public/cinematics/";
  execFileSync("ffmpeg",["-v","error","-y","-i",dir+"tape.mp4","-an","-c:v","libx264","-crf","22","-g","24","-pix_fmt","yuv420p","-movflags","+faststart",out+(stable?"orientation-stable":"orientation")+".mp4"],{stdio:"inherit"});
  if(stable){
    for(const [time,id,file=id] of [["23.500","family"],["28.500","transfer"],["33.500","portrait"],["57.500","offer","team"],["58.208","offer"]]){
      await sharp(dir+time+"-"+id+".png").extract({left:160,top:0,width:960,height:720}).webp({quality:94}).toFile(out+file+".webp");
    }
  }
}
