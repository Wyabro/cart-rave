import { openingTimeline } from "../../src/ui/cupOpeningShots.js";

// The opening has no rival variants. Keep campaign history out of the
// employee's review, even for older saves that lack the openingSeen flag.
export function openingFrame(id,elapsed,context={}){
  if(context.retry||context.openingSeen)return null;
  const beat=openingTimeline.find(b=>b.id===id);
  if(!beat||!Number.isFinite(elapsed))throw RangeError("Invalid opening cue");
  const t=beat.startSec+Math.min(Math.max(0,elapsed),beat.duration-.00001);
  return {t,retry:false,rank:null,losses:0,imitation:0,complaints:0,phase:1};
}
