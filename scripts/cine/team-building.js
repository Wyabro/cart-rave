// Silent plate from our Red Rock Rim Solo shoot (What's New, 1440p60).
// 5x8 cells, each 960x720. Source frames floor(i*50/28) for the approach,
// then 50..61 one for one to stretch the hit. No trailer audio or game UI.
import source from "./team-building.webp";

function stamp(c){
  const navy="#180f43",pink="#ff2787",gold="#ffdb36",cream="#fffde0";
  const star=new Path2D();
  for(let i=0;i<30;i++){
    const a=i*Math.PI/15;
    const k=i%2?.72:1;
    star.lineTo(Math.cos(a)*k*220,Math.sin(a)*k*117);
  }
  star.closePath();
  c.lineJoin="round";
  c.lineWidth=7;
  c.strokeStyle=navy;
  c.save();
  c.translate(9,12);
  c.fillStyle="#48efe3";
  c.fill(star);
  c.stroke(star);
  c.restore();
  c.fillStyle=gold;
  c.fill(star);
  c.stroke(star);
  c.save();
  c.clip(star);
  c.fillStyle="#ed5d3080";
  for(let y=-114;y<120;y+=9)for(let x=-220;x<220;x+=9){
    c.beginPath();
    c.arc(x,y,Math.min(2.9,Math.hypot(x,y)/65),0,Math.PI*2);
    c.fill();
  }
  c.restore();
  c.transform(1,0,-.14,1,0,0);
  c.textAlign="center";
  function title(text,y,size,width,color){
    c.font="900 "+size+"px Arial Black, Arial";
    c.strokeStyle=navy;
    c.lineWidth=12;
    c.strokeText(text,4,y+6,width);
    c.fillStyle=pink;
    c.fillText(text,4,y+6,width);
    c.lineWidth=5;
    c.strokeText(text,0,y,width);
    c.fillStyle=color;
    c.fillText(text,0,y,width);
  }
  title("TEAM",-4,85,263,cream);
  c.fillStyle=navy;
  c.fillRect(-190,4,380,71);
  title("BUILDING!",59,65,352,"#6effec");
}

// Feed the freeze and title through the same raster, tracking and stable
// variant as the staged portraits. The run-time stage only needs the MP4.
export async function addTeamBuilding(finish,width,height){
  const atlas=new Image();
  atlas.src=source;
  await atlas.decode();
  const plate=Object.assign(document.createElement("canvas"),{width,height});
  const c=plate.getContext("2d");
  const raster=finish.tape;
  finish.tape=(out,scene,s,left,w)=>{
    const frame=Math.round(((s.stillTime??s.t)-55)*24);
    if(frame<0||frame>=77)return raster(out,scene,s,left,w);
    const i=Math.min(frame,39);
    c.save();
    c.translate(left,0);
    c.scale(w/960,height/720);
    c.drawImage(atlas,(i%5)*960,Math.floor(i/5)*720,960,720,0,0,960,720);
    if(frame>=41){
      const size=[.4,.75,1.02,1.075,1.045,1.01][frame-41]??1;
      c.translate(244,144);
      c.rotate(-.125);
      c.scale(size,size);
      stamp(c);
    }
    c.restore();
    out.drawImage(plate,0,0);
    raster(out,plate,s,left,w);
  };
}
