// Local diagnostic view. It never connects to a room or executes tape text.
import { writeFileSync } from "node:fs";
export function writeView(path, tape) {
  const samples = tape.frames.map((f) => [
    f.now,
    f.poses.map((p) => [p[0], p[1], p[2]]),
    f.scores,
  ]);
  const data = JSON.stringify({
    samples,
    slots: tape.roster.map((c) => c[0]),
    level: tape.level,
    rules: tape.rules,
  }).replaceAll("<", "\\u003c");
  const html = `<!doctype html><meta charset="utf-8"><title>Cart Clash replay</title>
  <style>body{background:#101420;color:#eef;font:16px system-ui;max-width:680px;margin:auto}canvas{width:100%;background:#182033;border-radius:12px}button,input{accent-color:#65e2dc}input{width:78%}button{background:#65e2dc;padding:10px 20px;border:0;border-radius:6px;margin:10px}pre{font-size:15px}</style>
  <h2 id="heading"></h2><canvas width="680" height="520"></canvas>
  <button id="toggle">Play</button><input aria-label="Physics step" type="range" min="0" value="0" step="1"><pre></pre>
  <script>
  const {samples,slots,level,rules}=${data};
  const slider=document.querySelector("input"),ctx=document.querySelector("canvas").getContext("2d");
  document.querySelector("h2").textContent=level+" / "+rules+"    ·    Recorded positions";
  slider.max=samples.length-1;
  let running=false,origin=0,extent=10;
  for(const [,poses] of samples)for(const [x,,z] of poses)extent=Math.max(extent,Math.abs(x),Math.abs(z));
  const scale=230/extent, colors=["#68eae3","#ffa15a","#c3abff","#f46d96"];
  function draw(){
    const i=+slider.value,[now,poses,scores]=samples[i];
    ctx.clearRect(0,0,680,520);
    ctx.strokeStyle="#2a374c";ctx.lineWidth=1;
    for(let k=-5;k<=5;k++){ctx.beginPath();ctx.moveTo(340+k*46,30);ctx.lineTo(340+k*46,490);ctx.moveTo(110,260+k*46);ctx.lineTo(570,260+k*46);ctx.stroke()}
    poses.forEach(([x,y,z],n)=>{
      ctx.strokeStyle=ctx.fillStyle=colors[n%4];ctx.lineWidth=2;ctx.beginPath();
      for(let j=Math.max(i-25,0);j<=i;j++){const [a,,b]=samples[j][1][n];ctx.lineTo(340+a*scale,260+b*scale)}
      ctx.stroke();ctx.beginPath();ctx.arc(340+x*scale,260+z*scale,10,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#101420";ctx.font="bold 13px system-ui";ctx.fillText(slots[n],336+x*scale,265+z*scale);
    });
    document.querySelector("pre").textContent="Step "+(i+1)+" / "+samples.length+"   "+((now-samples[0][0])/1000).toFixed(2)+" s   Scores "+slots.map(s=>scores[s]??0).join(" / ");
  }
  function pause(){running=false;toggle.textContent="Play"}
  function tick(t){
    if(!running)return;
    while(+slider.value<samples.length-1&&samples[+slider.value+1][0]<=t-origin)slider.stepUp();
    draw();if(+slider.value===samples.length-1)pause();else requestAnimationFrame(tick);
  }
  slider.oninput=()=>{pause();draw()};
  const toggle=document.querySelector("button");
  toggle.onclick=()=>{if(running)return pause();if(+slider.value===samples.length-1)slider.value=0;
    origin=performance.now()-samples[+slider.value][0];running=true;toggle.textContent="Pause";requestAnimationFrame(tick)};
  draw();
  </script>`;
  writeFileSync(path, html, { flag: "wx" });
}
