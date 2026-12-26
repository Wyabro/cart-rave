import * as THREE from "three";

// The close-up figure is one mesh. Each ring is in its joint's local space,
// so only the joint transforms have to change when a foot lifts.
export function createHighliner() {
  const bones = [], positions = [], colors = [], indices = [], joints = [], weights = [];
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3(), point = new THREE.Vector3();
  const rotation = new THREE.Quaternion();

  function joint(name) {
    const bone = new THREE.Bone();
    bone.name = name;
    bones.push(bone);
    return bone;
  }

  // Cross sections run from bottom to top. Shift their centres for the
  // bent shell, the shoe last, and the slope of the pack against the spine.
  function loft(bone, color, rings, sides = 10, orientation = null, origin = null) {
    const first = positions.length / 3;
    const link = bones.indexOf(bone);
    for (const [y, rx, rz, z = 0, x = 0, shade = 1] of rings) {
      tint.setHex(color).multiplyScalar(shade);
      for (let i = 0; i < sides; i++) {
        const angle = i * 2 * Math.PI / sides;
        point.set(x + rx * Math.sin(angle), y, z + rz * Math.cos(angle));
        if (orientation) point.applyQuaternion(orientation).add(origin);
        positions.push(point.x, point.y, point.z);
        colors.push(tint.r, tint.g, tint.b);
        joints.push(link, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
    }
    const last = first + (rings.length - 1) * sides;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      for (let a = first; a < last; a += sides) {
        indices.push(a+i, a+j, a+i+sides, a+j, a+j+sides, a+i+sides);
      }
      if (i > 0 && j > 0) indices.push(first, first+j, first+i, last, last+i, last+j);
    }
  }

  function band(bone, color, x, y, z, w, h, d) {
    loft(bone, color, [
      [y-h, w*.82, d*.82, z, x, .66], [y-h*.65, w, d, z, x],
      [y+h*.64, w, d, z, x], [y+h, w*.84, d*.84, z, x, 1.1],
    ], 8);
  }

  function strap(bone, color, width, a, b) {
    const from = new THREE.Vector3(...a);
    axis.fromArray(b).sub(from);
    const length = axis.length();
    rotation.setFromUnitVectors(up, axis.normalize());
    loft(bone, color, [[0, width, width], [length, width, width]], 6, rotation, from);
  }

  const shell = 0x1bc1c4, yoke = 0x137389, seam = 0x123749, fabric = 0x374d62;
  const rubber = 0x18212c, sun = 0xffbd38, ochre = 0xff6727, skin = 0xc88257;
  const body = joint("jacket"), head = joint("helmet");
  // Tucked windbreaker with a contrasting shoulder panel and high collar.
  loft(body, shell, [
    [-.02,.17,.13,0,0,.44], [.103,.188,.136], [.15,.166,.12],
    [.32,.211,.151,.018], [.435,.235,.146,.012], [.52,.195,.12],
  ], 12);
  loft(body, yoke, [[.393,.23,.15,.014], [.486,.246,.137], [.547,.18,.113], [.57,.092,.086]], 12);
  band(body, shell, 0,.555,-.03,.156,.07,.146);
  band(body, seam, 0,.604,-.012,.112,.031,.116);
  band(body, skin, 0,.639,.014,.076,.073,.08);
  strap(body, seam, .009, [0,.094,.135], [0,.385,.179]);
  strap(body, seam, .009, [0,.385,.179], [0,.539,.12]);
  band(body, sun, 0,.443,.17,.012,.037,.009);

  // Roll-top pack, lid, compression straps and webbing.
  loft(body, ochre, [[.093,.113,.055,-.173,0,.55],[.129,.169,.091,-.187],
    [.41,.171,.102,-.191],[.475,.126,.078,-.18]], 8);
  band(body, 0xbf4424, 0,.424,-.207,.177,.056,.108);
  band(body, ochre, 0,.485,-.203,.173,.033,.08);
  band(body, seam, 0,.19,-.22,.177,.025,.081);
  band(body, sun, 0,.309,-.297,.04,.035,.009);
  band(body, fabric, 0,-.023,-.012,.191,.087,.14);
  band(body, rubber, 0,.064,0,.211,.05,.16);
  band(body, ochre, 0,.063,0,.215,.027,.166);
  band(body, seam, 0,.067,.166,.052,.038,.017);
  band(body, 0xc0ced2, 0,.067,.182,.032,.021,.006);

  // Jaw, nose, hair, wraparound lenses and the lip of a vented climbing helmet.
  loft(head, skin, [[-.133,.049,.055,.03,0,.61],[-.098,.092,.1,.018],
    [-.036,.12,.117,.014],[.072,.121,.128]], 12);
  band(head, 0x472d2b, 0,-.008,-.056,.13,.086,.093);
  band(head, skin, 0,-.045,.128,.024,.025,.024);
  band(head, 0x793e34, 0,-.087,.118,.031,.005,.007);
  band(head, rubber, 0,.002,.032,.135,.039,.113);
  band(head, 0xef7a22, 0,.061,0,.156,.022,.175);
  loft(head, sun, [[.064,.161,.17],[.116,.152,.157],[.162,.11,.123],[.188,.05,.054]], 12);

  const sides = [-1, 1].map(side => {
    const x = side * .117;
    strap(body, seam, .03, [x,.51,-.18], [x,.544,.08]);
    strap(body, seam, .03, [x,.544,.08], [x,.394,.15]);
    strap(body, seam, .028, [x,.394,.15], [x*.86,.092,.107]);
    band(body, 0xb5cacc, x*.95,.293,.149,.03,.016,.018);
    strap(body, rubber, .014, [x,.175,-.293], [x,.455,-.29]);
    band(head, skin, side*.119,-.039,-.002,.02,.032,.022);
    strap(head, rubber,.01, [side*.126,.045,.04],[side*.065,-.119,.038]);
    band(head, 0x286078, side*.057,.002,.123,.058,.035,.027);
    band(head, 0x84d2d8, side*.056,.018,.147,.037,.006,.005);
    band(head, 0x723e26, side*.143,.102,.031,.011,.013,.031);
    band(head, 0x723e26, side*.14,.104,-.052,.011,.013,.021);

    // Upper arms, elbows, gathered sleeves, cuffs and half gloves.
    const upper = joint("sleeve"), lower = joint("cuff"), hand = joint("hand");
    loft(upper, shell, [[-.12,.055,.058], [.08,.092,.094], [.48,.084,.086],
      [.84,.074,.07], [1.06,.067,.068]], 8);
    loft(upper, yoke, [[-.14,.058,.061],[0,.094,.098],[.23,.096,.095]], 8);
    loft(upper, 0xffe4a1, [[.24,.094,.092],[.325,.09,.093]], 8);
    loft(lower, shell, [[-.12,.059,.062],[.08,.077,.078],[.34,.08,.073],
      [.74,.061,.063],[.81,.067,.066],[.94,.049,.046]], 8);
    loft(lower, seam, [[.88,.057,.053],[1.06,.046,.046]], 8);
    band(hand, rubber, 0,.042,0,.039,.065,.052);
    for (let finger = 0; finger < 4; finger++) {
      const tip = .157 - .007 * (finger - 2)**2;
      strap(hand, skin, .013, [0,.09,.024*finger-.036], [-side*.012,tip,.029*finger-.043]);
    }
    band(hand, skin, 0,.05,.056,.024,.043,.022);
    const thigh = joint("thigh"), shin = joint("shin"), shoe = joint("sole");
    loft(thigh, fabric, [[-.09,.082,.093],[.09,.106,.12],[.43,.095,.098],
      [.8,.077,.077],[1.08,.069,.067]], 8);
    loft(thigh, rubber, [[.18,.11,.122],[.32,.105,.119]], 8);
    loft(thigh, ochre, [[.205,.113,.125],[.26,.111,.124]], 8);
    loft(shin, fabric, [[-.1,.064,.063],[.09,.077,.08],[.32,.081,.084],
      [.76,.056,.061],[.87,.062,.062],[1,.051,.05]], 8);
    loft(shin, rubber, [[.84,.064,.065],[1.06,.052,.052]], 8);
    loft(shoe, rubber, [[0,.069,.15,.047],[.036,.077,.163,.045],[.056,.076,.16,.046]]);
    loft(shoe, ochre, [[.039,.077,.156,.046],[.071,.073,.149,.045],
      [.108,.069,.095,.002],[.155,.058,.061,-.01]]);
    band(shoe, seam, 0,.092,.096,.064,.017,.046);
    return { side, upper, lower, hand, thigh, shin, shoe };
  });

  const leash = joint("leash"), tail = joint("tail"), ring = joint("ring");
  for (const segment of [leash, tail]) {
    loft(segment, ochre, [[0,.014,.014],[1,.014,.014]], 6);
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * i / 6, b = Math.PI * (i+1) / 6;
    strap(ring, 0x788790, .016, [.09*Math.cos(a), .14*Math.sin(a), 0],
      [.09*Math.cos(b), .14*Math.sin(b), 0]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const walker = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({
    roughness: .8, vertexColors: true,
  }));
  walker.name = "slickrock-highline-walker";
  walker.add(...bones);
  walker.bind(new THREE.Skeleton(bones));
  walker.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .91, 0), 1.5);

  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  function span(bone, from, to) {
    bone.position.copy(from);
    axis.subVectors(to, from);
    bone.scale.y = axis.length();
    bone.quaternion.setFromUnitVectors(up, axis.divideScalar(bone.scale.y));
  }
  function onBody(p, x, y, z) {
    return p.set(x, y, z).applyQuaternion(body.quaternion).add(body.position);
  }

  function pose(gait, balance, stepping, stride, turn, heightAt, t) {
    const sin = Math.sin(turn), cos = Math.cos(turn);
    const pitch = Math.atan((heightAt(.12) - heightAt(-.12)) / .24);
    const breathe = Math.sin(t * 1.8);
    const hip = .963 + .022 * Math.cos(gait * 4 * Math.PI) * stepping;
    body.position.set(.043 * balance, hip, -.034);
    body.rotation.set(.125 + .016 * breathe, .14 * balance, .092 * balance);
    onBody(head.position, 0, .749, .042);
    head.rotation.set(.187 + .04 * breathe, .065 * balance, .035 * balance);
    for (let i = 0; i < 2; i++) {
      const { side, upper, lower, hand, thigh, shin, shoe } = sides[i];
      // Bend the arms independently to keep the hands above shoulder level
      // as weight shifts from one loaded leg to the other.
      const lean = side * (.63 * balance + .35 * breathe + .21 * Math.sin(.83*t) - .26);
      onBody(a, side*.197, .476, .003);
      const reach = .35 + lean*.77;
      b.set(a.x + side*.307, a.y - .019 + .131 * lean, a.z - side*.094);
      c.set(b.x + side*.303*Math.cos(reach), b.y + .314*Math.sin(reach), b.z + .087 - side*.071);
      span(upper, a, b);
      span(lower, b, c);
      hand.position.copy(c);
      hand.rotation.set(.25, side*.15, -side * (1.43 - reach));

      const phase = (gait + i*.5) % 1;
      const swing = Math.max(0, phase*2 - 1);
      const step = phase < .5 ? .5 - phase*2 : swing*swing*(3-2*swing) - .5;
      // Pivot on one boot at each end, letting the other swing clear.
      const lift = Math.sin(Math.PI*swing)*stepping + i*sin*(1-stepping);
      const z = stride * step * stepping - i*.309*(1-stepping);
      const x = side*(.013*stepping + .125*lift);
      shoe.position.set(x, heightAt(z*cos - x*sin) + .174*lift, z);
      shoe.rotation.set(-pitch*cos + lift*.22, 0, -pitch*sin);
      onBody(a, side*.103, -.01, 0);
      c.copy(shoe.position);
      c.y += .118;
      b.copy(a).lerp(c, .51);
      b.x += side*.028;
      b.z += .122 + lift*.123;
      span(thigh, a, b);
      span(shin, b, c);
    }
    // Run the safety leash outside the stepping leg to a captive ring.
    onBody(a, .181, .058, -.073);
    b.set(.252, .43 + .04 * balance, -.448 + .042 * breathe);
    // Counter-rotate the ring so it stays threaded even at mid-turn.
    const rear = -.6 * cos;
    ring.rotation.y = -turn;
    ring.position.set(-sin*rear, heightAt(rear) - .081, cos*rear);
    c.set(.074*cos, .083 + .057*sin, 0).applyQuaternion(ring.quaternion).add(ring.position);
    span(leash, a, b);
    span(tail, b, c);
  }
  return { walker, pose };
}
