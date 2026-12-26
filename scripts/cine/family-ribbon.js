// Title generator for the two 4:3 yearbook photos. Print it onto the picture
// before the VHS raster so the wall poster and the tape get the same artwork.
export function familyRibbon(c,s){
  if(!s.photo)return;
  const t=s.stillTime??s.t;
  const frame=Math.floor((t-(s.beat.id==="family"?23.2:32.1))*24);
  const zoom=[.78,.94,1.035,1.025,1.008][frame]??1;
  c.save();
  c.translate(480,609+(1-zoom)*98);
  c.scale(.87*zoom,.87*zoom);
  c.lineJoin="round";
  const ink="#271341",cream="#fff9d4",gold="#ffd04c";
  function print(path,fill,stroke=ink,width=6){
    const outline=new Path2D(path);
    c.fillStyle=fill;
    c.fill(outline);
    c.strokeStyle=stroke;
    c.lineWidth=width;
    c.stroke(outline);
  }

  // Fold the swallowtails behind the face. A narrow gold rule returns
  // around each fold, while the darker undersides stay in shade.
  for(const side of [-1,1]){
    c.save();
    c.scale(side,1);
    print("M203 -8 Q276 -7 356 8 L318 44 L341 92 Q275 76 202 75 Z","#cf195f");
    print("M203 -1 Q276 0 339 13 L309 43 L327 81 Q265 69 203 68 Z","#dc2064",gold,3);
    print("M203 75 L260 48 L234 -19 L203 -9 Z","#771a50",ink,5);
    c.restore();
  }
  const face=c.createLinearGradient(0,-68,0,51);
  for(const [offset,color] of [[0,"#ff7390"],[.18,"#fc2e77"],[.76,"#d41058"],[1,"#a60a48"]])
    face.addColorStop(offset,color);
  print("M-260 -42 Q0 -93 260 -42 L260 49 Q0 -1 -260 49 Z",face);
  print("M-253 -36 Q0 -85 253 -36 L253 40 Q0 -8 -253 40 Z",face,gold,4);
  // Each letter sits tangent to the curve of the ribbon.
  c.font="900 60px Arial Black, Arial";
  c.textAlign="center";
  const letters=[..."OUR FAMILY"],widths=letters.map(ch=>c.measureText(ch).width+1);
  const scale=449/widths.reduce((a,b)=>a+b,0);
  let cursor=-449/2;
  for(const [i,ch] of letters.entries()){
    const advance=widths[i]*scale,x=cursor+advance/2;
    cursor+=advance;
    c.save();
    c.translate(x,-4+.00038*x*x);
    c.rotate(Math.atan(.00076*x));
    c.transform(scale,0,-.09,1,0,0);
    c.strokeStyle="#741244";
    c.lineWidth=5;
    c.strokeText(ch,1,3);
    c.fillStyle=cream;
    c.fillText(ch,0,0);
    c.restore();
  }
  for(const side of [-1,1]){
    c.save();
    c.translate(286*side,32);
    print("M0 -19 Q3 -3 16 0 Q3 3 0 19 Q-3 3 -16 0 Q-3 -3 0 -19Z",gold,cream,2);
    c.restore();
  }
  c.restore();
}
