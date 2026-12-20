// Record a separate live run for each layout. Preserve the browser frame times.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

export async function record({page,movie,width,height,out,diagnostic,wait,toggle}) {
  assert.ok(["trackside","versus"].includes(movie));
  await toggle(movie);
  const cdp=await page.context().newCDPSession(page);
  const frames=[];
  cdp.on("Page.screencastFrame",({data,metadata,sessionId})=>{
    cdp.send("Page.screencastFrameAck",{sessionId}).catch(()=>{});
    frames.push({time:metadata.timestamp,bytes:Buffer.from(data,"base64")});
  });
  await cdp.send("Page.startScreencast",{format:"jpeg",quality:94,maxWidth:+width,maxHeight:+height});
  const start=performance.now();
  const at=ms=>wait(Math.max(0,start+ms-performance.now()));
  await at(750);
  await page.keyboard.down("Shift");
  await at(1600);
  await page.keyboard.down("w");
  await at(2230);
  await page.keyboard.up("Shift");
  await at(3050);
  await page.keyboard.up("w");
  await diagnostic("forceKillFeed",{verb:"SPILLED",victimSlotIndex:2,attackerSlotIndex:1});
  await diagnostic("forceKillFeed",{verb:"RAMMED",victimSlotIndex:1,comboTier:2,comboMultiplier:2});
  await page.evaluate(async()=>{
    const {gameStore}=await import("/src/stores/gameStore.js");
    gameStore.getState().setLocalCombo(2,performance.now()+5000);
  });
  await diagnostic("setScores",{0:16,1:14,2:9,3:6});
  await at(5190);
  await page.keyboard.down("a");
  await at(5630);
  await page.keyboard.up("a");
  await at(6400);
  await diagnostic("setScores",{0:16,1:16,2:9,3:6});
  await diagnostic("rewindRoundClock",4350);
  await at(9800);
  await diagnostic("setScores",{0:85,1:85,2:9,3:6});
  await diagnostic("rewindRoundClock",740);
  await page.waitForSelector("#hud.hud-sudden-death",{timeout:5000});
  await at(13400);
  await cdp.send("Page.stopScreencast");
  await cdp.detach();
  console.log(movie,frames.length,"frames",frames.at(-1).time-frames[0].time,"seconds");
  const ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","30","-vcodec","mjpeg","-i","pipe:0",
    "-vcodec","libx264","-pix_fmt","yuv420p","-crf","16","-preset","veryfast","-movflags","+faststart","-an",out+"/"+movie+".mp4"],
    {stdio:["pipe","ignore","inherit"],windowsHide:true});
  const done=once(ff,"close");
  let i=0;
  for(let f=0;f<402;f++){
    while(i+1<frames.length&&frames[i+1].time-frames[0].time<=f/30)i++;
    if(!ff.stdin.write(frames[i].bytes))await once(ff.stdin,"drain");
  }
  ff.stdin.end();
  assert.equal((await done)[0],0);
}
