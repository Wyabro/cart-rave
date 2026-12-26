import * as T from "three";

const ink = 0x143746, teal = 0x186364, jade = 0x429687;
const brass = 0xe9a342, ivory = 0xffe3a4, bronze = 0x975537;

// The four belt exits share the market's painted box, turned post and
// contact-shadow batches. Local +Z points from the scanner to the canal.
export function counterStand({part, walls, posts, pads, economy}) {
  const face = new T.Object3D();
  const box = (...args) => part(walls, face, ...args);
  const post = (x,y,z,r,h,color) => part(posts,face,x,y,z,r,h,r,color);
  const foot = (x,z,w,d) => part(pads,face,x,-12.045,z,w,d,1,0xffffff,0,-Math.PI/2);

  for (let i=0; i<4; i++) {
    face.rotation.y = i*Math.PI/2;
    face.updateMatrix();

    // Fluted boots sit inside the rounded enamel sockets on the cabinet.
    const leg = 21/Math.SQRT2;
    foot(leg,leg,15,15);
    for (const [y,r,h,color] of [
      [-11.79,4.32,.7,ink],[-11.34,4.06,.26,brass],[-11.04,3.88,.4,teal],
      [-9.44,3.3,3.02,ivory],[-8.43,3.74,.27,brass],[-8.14,3.98,.42,ink],
      [-7.83,4.03,.24,brass],[-6.62,3.81,2.27,jade],[-5.23,4.22,.84,ink],
    ]) post(leg,y,leg,r,h,color);
    for (let j=0; j<12; j++) {
      const a=j*Math.PI/6;
      post(leg+3.26*Math.sin(a),-9.7,leg+3.26*Math.cos(a),.135,2.42,bronze);
    }

    // Inset the belt returns between pairs of cast crossmembers underneath.
    box(0,-4.96,16,11.5,.28,19,ink);
    for (const side of [-1,1]) {
      box(side*5.72,-5.28,15.7,.58,.96,19.9,jade);
      box(side*5.72,-5.79,15.7,.66,.13,19.9,brass);
      box(side*12.32,-5.22,16.9,12.7,.86,.88,teal);
      box(side*9.26,-6.08,16.9,6.64,.59,.61,jade,-side*.41);
    }
    if (!economy) for (let j=0;j<6;j++) box(0,-5.14,8+j*3,10.93,.21,.31,teal);

    // Two embossed side covers, with a recessed vent next to the roller
    // and the drawer's winged diamond towards each rounded corner.
    for (const side of [-1,1]) {
      const x=side*14.5;
      box(x,-3,25.95,15.43,2.19,.2,ink);
      box(x,-3,26.05,15.12,1.95,.16,jade);
      box(x,-3,26.13,14.86,1.73,.16,teal);
      box(side*10.4,-3,26.24,5.81,1.41,.12,ink);
      for (let j=-1; j<=1; j++) box(side*10.4,-3+j*.39,26.36,5.38,.16,.33,jade,0,.42);
      const badge=side*17.88;
      box(badge,-3,26.24,1.42,1.42,.17,brass,Math.PI/4);
      box(badge,-3,26.36,.99,.99,.13,ink,Math.PI/4);
      box(badge,-3,26.44,.55,.55,.12,ivory,Math.PI/4);
      for (const end of [-1,1]) {
        for (let j=0;j<3;j++) box(badge+end*(2.36-j*.2),-2.73-j*.26,26.26,2.28-j*.4,.12,.15,brass);
        if (!economy) for (const y of [-3.61,-2.39])
          part(posts,face,x+end*7.12,y,26.22,.102,.15,.102,ivory,0,Math.PI/2);
      }

      // Cradles hold the baskets by the existing handle pins. Leave room
      // below for the bag's vertical squash and stretch on a ring-out.
      const u=side*8.08, z=31.04;
      foot(u,z,6.6,9);
      box(u,-11.6,z,2.14,1.06,4.06,ink);
      box(u,-11.01,z,2.19,.18,4.11,brass);
      box(u,-10.65,z,1.89,.58,3.7,teal);
      box(u,-7.09,z,1.16,7.04,2.43,ivory);
      box(u,-7.36,z+1.21,.61,5.78,.16,jade);
      box(u,-7.36,z+1.31,.18,5.26,.1,brass);
      box(u+side*.59,-7.36,z,.12,5.87,1.67,teal);
      box(u+side*.68,-7.36,z,.12,5.51,1.31,jade);
      for (const y of [-5.4,-9.3])
        box(u+side*.78,y,z,.12,.71,.71,brass,0,Math.PI/4);
      box(u,-4.04,z,1.48,.31,2.89,brass);
      box(u,-3.51,z,1.47,.84,2.86,teal);
      part(posts,face,u,-3.34,z,.93,1.46,.93,teal,Math.PI/2);
      // The wide collars stay outboard even at maximum basket stretch.
      // Only the sliding axle enters the socket on the moving handle.
      part(posts,face,side*6.93,-3.34,z,.17,1.2,.17,ink,Math.PI/2);
      part(posts,face,side*8.66,-3.34,z,.67,.81,.67,brass,Math.PI/2);
      part(posts,face,side*8.66,-3.34,z,.41,.99,.41,ink,Math.PI/2);
      box(u,-6.25,27.91,.7,.52,6.1,teal,0,.52);
    }
    foot(0,30.8,19,12);
  }
  for (const [y,r,h,color] of [[-5,8,.57,ink],[-5.29,7.3,.24,brass],[-5.53,6.74,.39,teal],
    [-5.81,4.74,.23,ink],[-5.96,2.7,.21,brass]]) post(0,y,0,r,h,color);

  // The register overhangs the channel. Two short piers carry its weight.
  face.rotation.y=0;
  face.updateMatrix();
  box(0,-7.82,-40,20.9,.63,9.02,teal);
  box(0,-8.18,-40,20.41,.19,8.92,brass);
  for (const x of [-8.83,8.83]) {
    post(x,-10.34,-40,1.68,4.5,ink);
    post(x,-10.94,-40,1.74,.23,brass);
    post(x,-8.54,-40,1.83,.69,jade);
    for(const y of [-1.23,-6.89]) box(x*.63,y,-44.52,7.45,.18,.16,brass);
    for(let j=0;j<4;j++) box(x*.63,-3-j*.63,-44.57,6.18,.34,.31,teal,0,-.48);
  }
}
