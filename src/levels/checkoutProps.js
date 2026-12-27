import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const cream=0xffebbb, gold=0xffb638, red=0xdc2640, wine=0x852337;
const teal=0x197875, mint=0x48b6a0, ink=0x173b49, steel=0x9dbab9;
const halfPi=Math.PI/2;

// Bake rigid colored parts into one draw per assembly. Only the wheel axles,
// train cars and basket shells need their own moving transforms.
function assembly(){
  const parts=[];
  function add(geometry,color,x=0,y=0,z=0){
    const g=geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute("uv");
    const tint=new T.Color(color);
    const colors=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    // Bake warm shadow into the underside of enamel and brass.
    const normal=g.attributes.normal;
    for(let i=0;i<colors.count;i++){
      const up=normal.getY(i);
      const light=1+.26*Math.min(0,up)+.09*Math.max(0,up);
      colors.setXYZ(i,tint.r*light,tint.g*light,tint.b*light);
    }
    g.setAttribute("color",colors);
    g.translate(x,y,z);
    parts.push(g);
    return g;
  }
  function box(color,x,y,z,w,h,d,r=0,tilt=0){
    const g=r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d);
    add(g.rotateX(tilt),color,x,y,z);
  }
  function cylinder(color,x,y,z,top,bottom,h,axis="y",segments=16){
    const g=new T.CylinderGeometry(top,bottom,h,segments);
    if(axis==="x")g.rotateZ(halfPi);
    if(axis==="z")g.rotateX(halfPi);
    add(g,color,x,y,z);
  }
  function build(){
    const merged=mergeGeometries(parts);
    for(const part of parts)part.dispose();
    return merged;
  }
  return {add,box,cylinder,build};
}

// A small mail plane. Local +Z is the nose. Only the propeller turns
// relative to the airframe, so the wings, struts and wheels share one mesh.
export function buildMarketPlane(){
  const body=assembly();
  body.cylinder(red,0,0,-.8,1.4,.42,9,"z");
  body.cylinder(cream,0,0,3.8,1.44,1.44,.6,"z");
  body.cylinder(ink,0,0,4.38,1.23,1.34,.62,"z");
  body.cylinder(gold,0,0,4.92,.3,.65,.76,"z");
  body.add(new T.SphereGeometry(1,12,8).scale(1.05,1.17,1.66),0x315e72,0,.95,.26);
  body.box(red,0,1.08,-4.8,.35,2.96,2.15,.17);
  body.box(cream,0,1.74,-4.81,.39,.44,2.09);
  body.box(red,0,.11,-4.7,5.5,.36,1.92,.17);
  for(const y of [-.81,2.44]){
    body.box(red,0,y,1.1,14.6,.4,2.82,.19);
    body.box(gold,0,y,2.49,14.26,.27,.18);
    for(const side of [-1,1]){
      body.box(cream,side*5.8,y,1.1,.73,.43,2.8);
    }
  }
  for(const side of [-1,1]){
    for(const z of [.23,1.99])body.box(ink,side*4.8,.82,z,.16,3.25,.16);
    body.box(ink,side*1.3,-1.67,1.4,.21,1.51,.26);
    body.cylinder(ink,side*1.31,-2.31,1.4,.65,.65,.48,"x",10);
    body.cylinder(gold,side*1.56,-2.31,1.4,.28,.28,.09,"x",10);
  }
  const plane=new T.Mesh(body.build(),new T.MeshStandardMaterial({vertexColors:true,roughness:.4}));
  plane.name="checkout-mail-plane";
  const prop=new T.Mesh(new RoundedBoxGeometry(.39,5.65,.15,1,.07),
    new T.MeshBasicMaterial({color:0x503e38,transparent:true,opacity:.55,depthWrite:false}));
  prop.position.z=4.79;
  plane.add(prop);
  return plane;
}

const radius=48, railY=-3.15, wheelRadius=.67;

// Deterministic PRNG for procedural grain, stone ballast, and hand-laid sleeper jitter.
function makeRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Merge UV-mapped parts into a single BufferGeometry, remapping each part's UVs
// into a target atlas rect [u0, v0, u1, v1] so multi-material assemblies stay 1 draw.
function uvAssembly() {
  const parts = [];
  function add(geometry, x = 0, y = 0, z = 0, uvRect = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute("uv", new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (uvRect) {
      const [u0, v0, u1, v1] = uvRect;
      const du = u1 - u0, dv = v1 - v0;
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, u0 + uv.getX(i) * du, v0 + uv.getY(i) * dv);
      }
    }
    // Strip vertex color if present so all merged parts share identical attributes.
    if (g.attributes.color) g.deleteAttribute("color");
    g.translate(x, y, z);
    parts.push(g);
    return g;
  }
  function box(x, y, z, w, h, d, uvRect = null, r = 0, tilt = 0) {
    const g = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d);
    if (tilt) g.rotateX(tilt);
    return add(g, x, y, z, uvRect);
  }
  function cylinder(x, y, z, top, bottom, h, uvRect = null, axis = "y", segments = 16) {
    const g = new T.CylinderGeometry(top, bottom, h, segments);
    if (axis === "x") g.rotateZ(halfPi);
    if (axis === "z") g.rotateX(halfPi);
    return add(g, x, y, z, uvRect);
  }
  function build() {
    const merged = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    return merged;
  }
  return { add, box, cylinder, build };
}

// Build a lathe ring with arc-length UVs along the cross-section profile (V) and
// continuous unwrapped circumference along U.
function profiledRing(profile, segments = 160, uvRect = null) {
  const pts = profile.map(([x, y]) => new T.Vector2(x, y));
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += pts[i].distanceTo(pts[i - 1]);
    lengths.push(total);
  }
  const geo = new T.LatheGeometry(pts, segments);
  const uv = geo.attributes.uv;
  const rows = pts.length;
  const [u0, v0, u1, v1] = uvRect ?? [0, 0, 1, 1];
  const du = u1 - u0, dv = v1 - v0;
  for (let s = 0; s <= segments; s++) {
    const u = u0 + (s / segments) * du;
    for (let r = 0; r < rows; r++) {
      const idx = s * rows + r;
      const v = v0 + (total > 0 ? lengths[r] / total : 0) * dv;
      uv.setXY(idx, u, v);
    }
  }
  const nonIndexed = geo.toNonIndexed();
  geo.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

export function buildMarketRailway(art, fruit=null){
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.12});
  const instances=[];
  const createdTextures=[];
  const createdMaterials=[];
  function makeTex(w, h, draw, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 8 } = {}) {
    if (typeof document === "undefined" || !document?.createElement) return null;
    const canvas = document.createElement("canvas");
    if (!canvas?.getContext) return null;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    draw(ctx, w, h);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);
    map.anisotropy = anisotropy;
    createdTextures.push(map);
    return map;
  }
  function makeMat(props) {
    const m = new T.MeshStandardMaterial(props);
    createdMaterials.push(m);
    return m;
  }
  function model(parent,name,geometry,material=paint){
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    parent.add(mesh);
    return mesh;
  }
  function repeat(name,geometry,count,material=paint,perInstance=null){
    const group=new T.InstancedMesh(geometry,material,count);
    group.name=name;
    const m=new T.Matrix4();
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count;
      m.makeRotationY(-a).setPosition(radius*Math.cos(a),railY,radius*Math.sin(a));
      if(perInstance)perInstance(group,i,a,m);
      else group.setMatrixAt(i,m);
    }
    art.add(group);
    instances.push(group);
    return group;
  }

  // --- 1. Profiled Vignoles steel rails (burnished running crown, oxidized iron web & foot) ---
  const railAlbedo = makeTex(512, 256, (c, w, h) => {
    const rng = makeRng(4101);
    // V: [0..0.34] outer foot & web (oxidized iron-rust), [0.34..0.66] crowned steel head, [0.66..1.0] inner web & foot
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.00, "#3b2822");
    grad.addColorStop(0.16, "#583526");
    grad.addColorStop(0.30, "#473028");
    grad.addColorStop(0.37, "#858f94");
    grad.addColorStop(0.45, "#d8e0e4");
    grad.addColorStop(0.50, "#eef3f6");
    grad.addColorStop(0.55, "#cfd8dd");
    grad.addColorStop(0.63, "#7b858b");
    grad.addColorStop(0.70, "#462f27");
    grad.addColorStop(0.84, "#5d3827");
    grad.addColorStop(1.00, "#362520");
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    // Longitudinal wheel-wear streaks along the steel running head.
    for (let i = 0; i < 180; i++) {
      const y = h * (0.38 + rng() * 0.24);
      const bright = rng() > 0.42;
      c.fillStyle = bright ? "rgba(255,252,240,0.22)" : "rgba(42,52,60,0.20)";
      c.fillRect(rng() * w, y, 28 + rng() * 140, 1 + (rng() > 0.7 ? 1 : 0));
    }
    // Pitted mill-scale & warm iron-oxide rust streaks on both webs & feet.
    for (let i = 0; i < 950; i++) {
      const band = i % 2 === 0 ? rng() * h * 0.34 : h * (0.66 + rng() * 0.34);
      c.fillStyle = i % 3 === 0 ? "rgba(138,71,36,0.34)" : i % 3 === 1 ? "rgba(38,24,20,0.36)" : "rgba(168,104,54,0.22)";
      c.fillRect(rng() * w, band, 2 + rng() * 14, 1 + rng() * 4);
    }
    // Subtle dark flange-rub wear band on inner crown edge & rail joint seam.
    c.fillStyle = "rgba(30,36,44,0.38)";
    c.fillRect(0, h * 0.59, w, 3);
    c.fillStyle = "#1d1514";
    c.fillRect(w * 0.5 - 2, 0, 3, h);
    c.fillStyle = "rgba(255,236,195,0.28)";
    c.fillRect(w * 0.5 + 1, h * 0.38, 2, h * 0.24);
  }, { repeatX: 64, repeatY: 1, srgb: true });

  const railRough = makeTex(256, 128, (c, w, h) => {
    const rng = makeRng(4102);
    // Bright = rough (rust web), dark = smooth (burnished steel crown).
    c.fillStyle = "#cfcfcf";
    c.fillRect(0, 0, w, h);
    const head = c.createLinearGradient(0, h * 0.34, 0, h * 0.66);
    head.addColorStop(0.0, "#969696");
    head.addColorStop(0.28, "#3e3e3e");
    head.addColorStop(0.5, "#2b2b2b");
    head.addColorStop(0.72, "#424242");
    head.addColorStop(1.0, "#9e9e9e");
    c.fillStyle = head;
    c.fillRect(0, h * 0.34, w, h * 0.32);
    for (let i = 0; i < 420; i++) {
      c.fillStyle = i % 2 ? "rgba(255,255,255,0.18)" : "rgba(20,20,20,0.22)";
      c.fillRect(rng() * w, rng() * h, 4 + rng() * 26, 1 + rng() * 2);
    }
    c.fillStyle = "#181818";
    c.fillRect(w * 0.5 - 1, 0, 2, h);
  }, { repeatX: 64, repeatY: 1, srgb: false });

  const railMat = makeMat({
    color: 0xffffff,
    map: railAlbedo,
    roughnessMap: railRough,
    bumpMap: railRough,
    bumpScale: 0.018,
    roughness: 0.85,
    metalness: 0.78,
  });

  const railsGeo = uvAssembly();
  for (const side of [-1, 1]) {
    const rc = radius + side * 1.34;
    // Counter-clockwise in (r, y) starting at bottom center so v = 0.5 lands squarely on the crown.
    // Flat-bottomed Vignoles T-rail: base at y = -0.22, wheel tread top at y = 0.00.
    const profile = [
      [rc,         -0.220],
      [rc + 0.135, -0.220],
      [rc + 0.135, -0.192],
      [rc + 0.118, -0.178],
      [rc + 0.044, -0.162],
      [rc + 0.040, -0.078],
      [rc + 0.095, -0.062],
      [rc + 0.102, -0.022],
      [rc + 0.076, -0.004],
      [rc,          0.000],
      [rc - 0.076, -0.004],
      [rc - 0.102, -0.022],
      [rc - 0.095, -0.062],
      [rc - 0.040, -0.078],
      [rc - 0.044, -0.162],
      [rc - 0.118, -0.178],
      [rc - 0.135, -0.192],
      [rc - 0.135, -0.220],
      [rc,         -0.220],
    ];
    railsGeo.add(profiledRing(profile, 160));
  }
  model(art, "checkout-rails", railsGeo.build(), railMat).position.y = railY;

  // --- 2. Crushed-stone ballast bed seated beneath the sleepers ---
  const ballastAlbedo = makeTex(512, 512, (c, w, h) => {
    const rng = makeRng(4201);
    c.fillStyle = "#4d4b48";
    c.fillRect(0, 0, w, h);
    // Warm granite, slate gray, dusty market limestone, and iron-oxide pebbles.
    const stonePalette = [
      "#6e6961", "#857d71", "#575553", "#9b8e7b", "#494746",
      "#786c5e", "#636264", "#a99a82", "#5a4d42", "#3f3e3f",
    ];
    for (let i = 0; i < 4200; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const rw = 3 + rng() * 9;
      const rh = 2.5 + rng() * 7;
      // Dark crevice shadow under each stone chip.
      c.fillStyle = "rgba(20,18,18,0.52)";
      c.fillRect(x + 1.2, y + 1.4, rw, rh);
      c.fillStyle = stonePalette[Math.floor(rng() * stonePalette.length)];
      c.beginPath();
      c.ellipse(x + rw * 0.5, y + rh * 0.5, rw * 0.56, rh * 0.52, rng() * Math.PI, 0, Math.PI * 2);
      c.fill();
      if (rng() > 0.62) {
        c.fillStyle = "rgba(255,243,215,0.22)";
        c.fillRect(x + 1, y + 0.5, rw * 0.45, 1.4);
      }
    }
    // Locomotive oil & brake-dust darkening along the center of the gauge (V around 0.5).
    const oil = c.createLinearGradient(0, 0, 0, h);
    oil.addColorStop(0.0, "rgba(28,24,22,0.45)");
    oil.addColorStop(0.18, "rgba(56,42,30,0.16)");
    oil.addColorStop(0.36, "rgba(38,28,20,0.34)");
    oil.addColorStop(0.50, "rgba(26,22,20,0.42)");
    oil.addColorStop(0.64, "rgba(38,28,20,0.34)");
    oil.addColorStop(0.82, "rgba(56,42,30,0.16)");
    oil.addColorStop(1.0, "rgba(28,24,22,0.45)");
    c.fillStyle = oil;
    c.fillRect(0, 0, w, h);
  }, { repeatX: 72, repeatY: 1, srgb: true });

  const ballastBump = makeTex(256, 256, (c, w, h) => {
    const rng = makeRng(4202);
    c.fillStyle = "#525252";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const v = Math.floor(95 + rng() * 145);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.beginPath();
      c.ellipse(rng() * w, rng() * h, 1.5 + rng() * 4, 1.2 + rng() * 3.5, rng() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
  }, { repeatX: 72, repeatY: 1, srgb: false });

  const ballastMat = makeMat({
    color: 0xffffff,
    map: ballastAlbedo,
    bumpMap: ballastBump,
    bumpScale: 0.085,
    roughness: 0.94,
    metalness: 0.03,
  });

  // Trapezoidal gravel bed nestled inside the steel girder trough up to the sleeper undersides.
  // Decreasing r across the top ensures upward-facing (+Y) normals on LatheGeometry.
  const ballastProfile = [
    [radius + 1.98, -0.56],
    [radius + 1.84, -0.37],
    [radius + 1.48, -0.32],
    [radius,        -0.31],
    [radius - 1.48, -0.32],
    [radius - 1.84, -0.37],
    [radius - 1.98, -0.56],
  ];
  model(art, "checkout-ballast", profiledRing(ballastProfile, 144), ballastMat).position.y = railY;

  // --- 3. Riveted plate-girder viaduct (weathered enamel steel flanges & splice plates) ---
  const viaductAlbedo = makeTex(512, 256, (c, w, h) => {
    const rng = makeRng(4301);
    // V runs along the girder cross-section: top cream flange -> teal web -> brass lower flange -> dark underside.
    // Top-half V [0..0.5]: underside & dark iron trough; [0.5..1.0]: painted riveted side girders.
    // Actually we use a 4-band horizontal atlas so every ring band maps cleanly.
    // Band 0 (v 0..0.25): dark cast-iron underside deck plate with bolted seams.
    c.fillStyle = "#1c3640";
    c.fillRect(0, h * 0.75, w, h * 0.25);
    for (let i = 0; i < 600; i++) {
      c.fillStyle = i % 2 ? "rgba(12,20,26,0.34)" : "rgba(110,136,142,0.16)";
      c.fillRect(rng() * w, h * 0.75 + rng() * h * 0.25, 4 + rng() * 24, 1 + rng() * 2);
    }
    // Band 1 (v 0.25..0.55): weathered antique-teal steel girder web with rivets, splice seams & rain streaks.
    const webY = h * 0.45, webH = h * 0.30;
    const webGrad = c.createLinearGradient(0, webY, 0, webY + webH);
    webGrad.addColorStop(0.0, "#124244");
    webGrad.addColorStop(0.20, "#236e6c");
    webGrad.addColorStop(0.76, "#1b5d5c");
    webGrad.addColorStop(1.0, "#103a3d");
    c.fillStyle = webGrad;
    c.fillRect(0, webY, w, webH);
    // Vertical splice plates and double rows of rivets.
    for (let bx = 0; bx < w; bx += 128) {
      c.fillStyle = "rgba(14,34,38,0.45)";
      c.fillRect(bx, webY, 10, webH);
      c.fillStyle = "rgba(255,228,170,0.18)";
      c.fillRect(bx + 10, webY, 2, webH);
      for (let ry = webY + 8; ry < webY + webH - 6; ry += 12) {
        c.fillStyle = "#0e2b30";
        c.beginPath(); c.arc(bx + 5, ry + 1, 2.3, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#76b0aa";
        c.beginPath(); c.arc(bx + 4.5, ry, 1.8, 0, Math.PI * 2); c.fill();
      }
    }
    // Horizontal rivet rows along top & bottom flange angles + rust rainwater streaks.
    for (let rx = 16; rx < w; rx += 16) {
      for (const ry of [webY + 8, webY + webH - 8]) {
        c.fillStyle = "rgba(18,30,34,0.65)";
        c.beginPath(); c.arc(rx + 1, ry + 1.2, 2.4, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#d9a95b";
        c.beginPath(); c.arc(rx, ry, 1.9, 0, Math.PI * 2); c.fill();
      }
      if (rng() > 0.55) {
        const streak = c.createLinearGradient(0, webY + 8, 0, webY + webH);
        streak.addColorStop(0, "rgba(92,46,24,0.34)");
        streak.addColorStop(1, "rgba(92,46,24,0)");
        c.fillStyle = streak;
        c.fillRect(rx - 1, webY + 9, 2.4, webH * (0.35 + rng() * 0.55));
      }
    }
    for (let i = 0; i < 650; i++) {
      c.fillStyle = i % 3 ? "rgba(255,238,195,0.10)" : "rgba(38,24,22,0.18)";
      c.fillRect(rng() * w, webY + rng() * webH, 3 + rng() * 14, 1 + rng() * 2);
    }
    // Band 2 (v 0.55..0.80): weathered cream-enamel top curb flange with subtle chipped edges.
    const capY = h * 0.20, capH = h * 0.25;
    const capGrad = c.createLinearGradient(0, capY, 0, capY + capH);
    capGrad.addColorStop(0.0, "#d8bd8b");
    capGrad.addColorStop(0.35, "#f5dfb2");
    capGrad.addColorStop(0.75, "#e6cb96");
    capGrad.addColorStop(1.0, "#a8895c");
    c.fillStyle = capGrad;
    c.fillRect(0, capY, w, capH);
    for (let i = 0; i < 550; i++) {
      c.fillStyle = i % 2 ? "rgba(115,78,42,0.17)" : "rgba(255,250,235,0.22)";
      c.fillRect(rng() * w, capY + rng() * capH, 4 + rng() * 22, 1 + rng() * 2);
    }
    // Dark weathered edge chips along top flange seam.
    for (let i = 0; i < 42; i++) {
      c.fillStyle = "rgba(74,48,34,0.36)";
      c.fillRect(rng() * w, capY + capH - 4, 4 + rng() * 12, 3);
    }
    // Band 3 (v 0.80..1.00): brushed tarnished brass bottom flange molding with rivets.
    const brassY = 0, brassH = h * 0.20;
    const brGrad = c.createLinearGradient(0, brassY, 0, brassY + brassH);
    brGrad.addColorStop(0.0, "#8f6123");
    brGrad.addColorStop(0.32, "#e5ae49");
    brGrad.addColorStop(0.62, "#f6cc6f");
    brGrad.addColorStop(1.0, "#7a4e1c");
    c.fillStyle = brGrad;
    c.fillRect(0, brassY, w, brassH);
    for (let i = 0; i < 480; i++) {
      c.fillStyle = i % 2 ? "rgba(255,244,200,0.24)" : "rgba(68,38,14,0.24)";
      c.fillRect(rng() * w, brassY + rng() * brassH, 8 + rng() * 44, 1);
    }
    for (let rx = 16; rx < w; rx += 32) {
      c.fillStyle = "#5c3914";
      c.beginPath(); c.arc(rx, brassY + brassH * 0.5, 2.2, 0, Math.PI * 2); c.fill();
    }
  }, { repeatX: 1, repeatY: 1, srgb: true });

  const viaductBump = makeTex(256, 128, (c, w, h) => {
    const rng = makeRng(4302);
    c.fillStyle = "#969696";
    c.fillRect(0, 0, w, h);
    // Raised rivet bumps & recessed plate joints.
    const webY = h * 0.45, webH = h * 0.30;
    for (let bx = 0; bx < w; bx += 64) {
      c.fillStyle = "#3c3c3c";
      c.fillRect(bx, webY, 3, webH);
    }
    for (let rx = 8; rx < w; rx += 8) {
      for (const ry of [webY + 4, webY + webH - 4]) {
        c.fillStyle = "#f0f0f0";
        c.beginPath(); c.arc(rx, ry, 1.5, 0, Math.PI * 2); c.fill();
      }
    }
    for (let i = 0; i < 600; i++) {
      c.fillStyle = i % 2 ? "rgba(255,255,255,0.16)" : "rgba(24,24,24,0.18)";
      c.fillRect(rng() * w, rng() * h, 4 + rng() * 18, 1);
    }
  }, { repeatX: 1, repeatY: 1, srgb: false });

  const viaductMat = makeMat({
    color: 0xffffff,
    map: viaductAlbedo,
    roughnessMap: viaductBump,
    bumpMap: viaductBump,
    bumpScale: 0.032,
    roughness: 0.58,
    metalness: 0.34,
  });

  // Note: Three.js CanvasTexture flips Y by default, so canvas top (y=0..0.2) is v=[0.8..1.0].
  const UV_DECK_DARK  = [0, 0.01, 48, 0.24];
  const UV_GIRDER_WEB = [0, 0.26, 48, 0.54];
  const UV_CAP_CREAM  = [0, 0.56, 48, 0.79];
  const UV_BRASS_TRIM = [0, 0.81, 48, 0.99];

  const deck = uvAssembly();
  function addGirderBand(profile, uvRect) {
    deck.add(profiledRing(profile, 144, uvRect));
  }
  // Underside dark iron deck slab & structural trough.
  addGirderBand([
    [radius - 1.98, -0.54],
    [radius - 1.98, -1.24],
    [radius + 1.98, -1.24],
    [radius + 1.98, -0.54],
  ], UV_DECK_DARK);
  for (const side of [-1, 1]) {
    const out = radius + side * 2.02;
    const flangeOut = radius + side * 2.18;
    const inner = radius + side * 1.94;
    // Recessed riveted teal steel girder web.
    addGirderBand(
      side > 0
        ? [[out, -1.16], [out + 0.06, -1.16], [out + 0.06, -0.56], [out, -0.56]]
        : [[out, -0.56], [out - 0.06, -0.56], [out - 0.06, -1.16], [out, -1.16]],
      UV_GIRDER_WEB,
    );
    // Protruding chamfered cream-enamel top curb flange hiding sleeper ends.
    const c0 = side > 0 ? inner : flangeOut;
    const c1 = side > 0 ? flangeOut : inner;
    addGirderBand(
      side > 0
        ? [[c0, -0.56], [c1, -0.56], [c1, -0.44], [c1 - 0.04, -0.40], [c0, -0.40], [c0, -0.56]]
        : [[c0, -0.56], [c1, -0.56], [c1, -0.40], [c0 + 0.04, -0.40], [c0, -0.44], [c0, -0.56]],
      UV_CAP_CREAM,
    );
    // Heavy riveted brass bottom flange & angle bracket.
    const b0 = side > 0 ? inner : flangeOut + side * 0.03;
    const b1 = side > 0 ? flangeOut + side * 0.03 : inner;
    addGirderBand([
      [b0, -1.28], [b1, -1.28], [b1, -1.14], [b0, -1.14], [b0, -1.28],
    ], UV_BRASS_TRIM);
  }
  model(art, "checkout-viaduct", deck.build(), viaductMat).position.y = railY;

  // Physical 3D vertical girder stiffener ribs & riveted splice plates along both flanges.
  const ribGeo = uvAssembly();
  for (const side of [-1, 1]) {
    const xWeb = side * 2.09;
    // Vertical T-stiffener web + flange plate + brass rivet bosses.
    ribGeo.box(xWeb, -0.86, 0, 0.13, 0.58, 0.11, [0, 0.27, 0.5, 0.53]);
    ribGeo.box(xWeb + side * 0.055, -0.86, 0, 0.045, 0.58, 0.22, [0, 0.27, 0.5, 0.53]);
    ribGeo.cylinder(xWeb + side * 0.08, -0.66, 0, 0.038, 0.038, 0.04, [0, 0.82, 0.5, 0.98], "x", 6);
    ribGeo.cylinder(xWeb + side * 0.08, -1.06, 0, 0.038, 0.038, 0.04, [0, 0.82, 0.5, 0.98], "x", 6);
  }
  repeat("checkout-girder-ribs", ribGeo.build(), 128, viaductMat);

  // --- 4. Weathered split-oak timber sleepers + cast-iron tie plates & hex spikes ---
  const tieAlbedo = makeTex(512, 256, (c, w, h) => {
    const rng = makeRng(4401);
    // Warm aged oak timber base.
    const baseGrad = c.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0.0, "#8f613f");
    baseGrad.addColorStop(0.14, "#7a4c2e");
    baseGrad.addColorStop(0.50, "#885636");
    baseGrad.addColorStop(0.86, "#6d4227");
    baseGrad.addColorStop(1.0, "#8c5f3e");
    c.fillStyle = baseGrad;
    c.fillRect(0, 0, w, h);
    // Wood grain fibers running lengthwise along U (sleeper X axis).
    for (let y = 0; y < h; y += 2) {
      const wave = Math.sin(y * 0.11) * 14 + Math.cos(y * 0.045) * 9;
      c.strokeStyle = y % 6 === 0
        ? "rgba(44,22,12,0.34)"
        : y % 4 === 0 ? "rgba(182,132,86,0.22)" : "rgba(72,39,20,0.22)";
      c.lineWidth = 1 + (y % 8 === 0 ? 1.2 : 0.6);
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(w * 0.33, y + wave * 0.5, w * 0.66, y - wave * 0.4, w, y + (rng() - 0.5) * 4);
      c.stroke();
    }
    // Wood knots & dark longitudinal drying checks/splits.
    for (const [kx, ky, kr] of [[112, 74, 15], [358, 178, 13], [244, 118, 10]]) {
      for (let r = kr; r >= 3; r -= 3.5) {
        c.strokeStyle = r < 7 ? "rgba(32,16,9,0.55)" : "rgba(56,29,15,0.30)";
        c.lineWidth = 1.6;
        c.beginPath();
        c.ellipse(kx, ky, r * 1.9, r * 0.65, 0.06, 0, Math.PI * 2);
        c.stroke();
      }
    }
    for (let i = 0; i < 18; i++) {
      const sy = rng() * h;
      const sx = rng() * w * 0.7;
      c.fillStyle = "rgba(28,14,8,0.62)";
      c.fillRect(sx, sy, 40 + rng() * 140, 1.2 + rng() * 1.6);
      c.fillStyle = "rgba(196,154,108,0.18)";
      c.fillRect(sx, sy + 1.8, 40 + rng() * 140, 1);
    }
    // Dark creosote / oil & iron-rust staining concentrated at the two rail-seat zones.
    for (const uFrac of [0.16, 0.84]) {
      const cx = w * uFrac;
      const stain = c.createRadialGradient(cx, h * 0.5, 10, cx, h * 0.5, 68);
      stain.addColorStop(0.0, "rgba(26,16,12,0.66)");
      stain.addColorStop(0.55, "rgba(58,28,16,0.34)");
      stain.addColorStop(1.0, "rgba(58,28,16,0.0)");
      c.fillStyle = stain;
      c.fillRect(cx - 72, 0, 144, h);
    }
    // Sun-bleached weathered pale edges along top & bottom borders.
    const topEdge = c.createLinearGradient(0, 0, 0, 22);
    topEdge.addColorStop(0, "rgba(222,190,142,0.36)");
    topEdge.addColorStop(1, "rgba(222,190,142,0)");
    c.fillStyle = topEdge;
    c.fillRect(0, 0, w, 22);
    const botEdge = c.createLinearGradient(0, h - 22, 0, h);
    botEdge.addColorStop(0, "rgba(222,190,142,0)");
    botEdge.addColorStop(1, "rgba(222,190,142,0.32)");
    c.fillStyle = botEdge;
    c.fillRect(0, h - 22, w, 22);
  }, { repeatX: 1, repeatY: 1, srgb: true });

  const tieBump = makeTex(256, 128, (c, w, h) => {
    const rng = makeRng(4402);
    c.fillStyle = "#c8c8c8";
    c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const v = Math.floor(168 + (rng() - 0.5) * 60);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 20; i++) {
      c.fillStyle = "#2b2b2b";
      c.fillRect(rng() * w * 0.65, rng() * h, 24 + rng() * 90, 1.5);
    }
    // Slightly oil-slicked lower roughness right under the rail seats.
    for (const uFrac of [0.16, 0.84]) {
      const g = c.createRadialGradient(w * uFrac, h * 0.5, 4, w * uFrac, h * 0.5, 32);
      g.addColorStop(0, "rgba(110,110,110,0.65)");
      g.addColorStop(1, "rgba(110,110,110,0)");
      c.fillStyle = g;
      c.fillRect(w * uFrac - 34, 0, 68, h);
    }
  }, { repeatX: 1, repeatY: 1, srgb: false });

  const tieMat = makeMat({
    color: 0xffffff,
    map: tieAlbedo,
    roughnessMap: tieBump,
    bumpMap: tieBump,
    bumpScale: 0.045,
    roughness: 0.88,
    metalness: 0.04,
  });

  // Beveled oak sleeper with preserved UVs; top rests at y = -0.24 under the tie plates.
  const tieGeo = new RoundedBoxGeometry(3.96, 0.24, 0.74, 2, 0.036);
  tieGeo.translate(0, -0.36, 0);
  const tieJitterRng = makeRng(4499);
  const tieMatrices = [];
  const tieEuler = new T.Euler();
  const tieQuat = new T.Quaternion();
  const tiePos = new T.Vector3();
  const tieScale = new T.Vector3(1, 1, 1);
  const tieColor = new T.Color();
  const tiePalette = [0xf2e4d2, 0xe8d4be, 0xffeedb, 0xdcc4aa, 0xf6dfc6, 0xe2ccb4];
  repeat("checkout-ties", tieGeo, 128, tieMat, (mesh, i, a, m) => {
    // Keep radial jitter <= 0.002 m so index 32 stays within toBeCloseTo(48) precision.
    const dr = (tieJitterRng() - 0.5) * 0.004;
    const dy = (tieJitterRng() - 0.5) * 0.012;
    const yaw = (tieJitterRng() - 0.5) * 0.026;
    const pitch = (tieJitterRng() - 0.5) * 0.014;
    const roll = (tieJitterRng() - 0.5) * 0.012;
    const r = radius + dr;
    tiePos.set(r * Math.cos(a), railY + dy, r * Math.sin(a));
    tieEuler.set(pitch, -a + yaw, roll, "YXZ");
    tieQuat.setFromEuler(tieEuler);
    tieScale.set(1 + (tieJitterRng() - 0.5) * 0.016, 1, 1 + (tieJitterRng() - 0.5) * 0.05);
    m.compose(tiePos, tieQuat, tieScale);
    mesh.setMatrixAt(i, m);
    tieMatrices.push(m.clone());
    tieColor.setHex(tiePalette[Math.floor(tieJitterRng() * tiePalette.length)]);
    mesh.setColorAt(i, tieColor);
  });

  // Cast-iron tie plates, rail clamping shoulders, and 8 hex spikes per sleeper (1 draw!).
  const hardwareAlbedo = makeTex(256, 256, (c, w, h) => {
    const rng = makeRng(4501);
    // Lower half (v 0..0.5): pitted oxidized cast-iron tie plate.
    c.fillStyle = "#35373a";
    c.fillRect(0, h * 0.5, w, h * 0.5);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = i % 3 === 0 ? "rgba(116,58,28,0.34)" : i % 3 === 1 ? "rgba(22,22,26,0.36)" : "rgba(148,154,160,0.22)";
      c.fillRect(rng() * w, h * 0.5 + rng() * h * 0.5, 2 + rng() * 8, 2 + rng() * 6);
    }
    // Upper half (v 0.5..1.0): burnished dark-bronze/iron hex bolt & spike heads.
    c.fillStyle = "#6c5234";
    c.fillRect(0, 0, w, h * 0.5);
    for (let i = 0; i < 600; i++) {
      c.fillStyle = i % 2 ? "rgba(235,192,118,0.24)" : "rgba(38,24,16,0.32)";
      c.fillRect(rng() * w, rng() * h * 0.5, 3 + rng() * 14, 1 + rng() * 2);
    }
  }, { repeatX: 1, repeatY: 1, srgb: true });

  const hardwareMat = makeMat({
    color: 0xffffff,
    map: hardwareAlbedo,
    bumpMap: hardwareAlbedo,
    bumpScale: 0.022,
    roughness: 0.56,
    metalness: 0.64,
  });

  const plateAsm = uvAssembly();
  const UV_IRON_PLATE = [0.02, 0.02, 0.98, 0.48];
  const UV_HEX_SPIKE  = [0.02, 0.52, 0.98, 0.98];
  for (const side of [-1, 1]) {
    const rx = side * 1.34;
    // Heavy cast-iron tie plate seated on top of timber tie (y = -0.24) under rail foot (-0.22).
    plateAsm.box(rx, -0.226, 0, 0.48, 0.032, 0.50, UV_IRON_PLATE, 0.008);
    // Raised clamping shoulders & forged Pandrol clip brackets gripping both sides of rail base.
    for (const edge of [-1, 1]) {
      plateAsm.box(rx + edge * 0.165, -0.194, 0, 0.09, 0.056, 0.34, UV_IRON_PLATE, 0.01);
      plateAsm.box(rx + edge * 0.135, -0.172, 0, 0.07, 0.028, 0.14, UV_HEX_SPIKE, 0.006);
      // Four hex rail spikes / coach screws bolted into the tie corners.
      for (const sz of [-0.155, 0.155]) {
        plateAsm.cylinder(rx + edge * 0.195, -0.195, sz, 0.036, 0.038, 0.062, UV_HEX_SPIKE, "y", 6);
        plateAsm.cylinder(rx + edge * 0.195, -0.215, sz, 0.052, 0.052, 0.016, UV_IRON_PLATE, "y", 8);
      }
    }
  }
  const tiePlates = new T.InstancedMesh(plateAsm.build(), hardwareMat, 128);
  tiePlates.name = "checkout-tie-plates";
  for (let i = 0; i < 128; i++) tiePlates.setMatrixAt(i, tieMatrices[i]);
  art.add(tiePlates);
  instances.push(tiePlates);

  // Bolted rail-joint fishplates at regular 32-bay intervals along both rails (1 draw!).
  const fishAsm = uvAssembly();
  for (const side of [-1, 1]) {
    const rx = side * 1.34;
    for (const face of [-1, 1]) {
      fishAsm.box(rx + face * 0.064, -0.122, 0, 0.036, 0.088, 0.72, UV_IRON_PLATE, 0.006);
      for (const bz of [-0.25, -0.09, 0.09, 0.25]) {
        fishAsm.cylinder(rx + face * 0.092, -0.122, bz, 0.022, 0.022, 0.032, UV_HEX_SPIKE, "x", 6);
      }
    }
  }
  repeat("checkout-fishplates", fishAsm.build(), 32, hardwareMat);

  // --- 5. Architectural masonry & cast-iron viaduct piers (waterline weathering + rivets) ---
  const pierAlbedo = makeTex(512, 512, (c, w, h) => {
    const rng = makeRng(4601);
    // 4-quadrant atlas (note Three flipY: canvas top y=0..256 is UV v=0.5..1.0):
    // Top-Left (u 0..0.5, v 0.5..1.0): Cream fluted limestone / painted masonry column with rain streaks.
    c.fillStyle = "#efe0be";
    c.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 24) {
      c.fillStyle = "rgba(136,102,68,0.12)";
      c.fillRect(x, 0, 3, 256);
      c.fillStyle = "rgba(255,250,235,0.20)";
      c.fillRect(x + 3, 0, 2, 256);
    }
    // Subtle ashlar masonry drum seams & natural vertical weathering streaks from top capital.
    for (let y = 64; y < 256; y += 64) {
      c.fillStyle = "rgba(116,86,58,0.16)";
      c.fillRect(0, y, 256, 1.5);
      c.fillStyle = "rgba(255,250,235,0.20)";
      c.fillRect(0, y + 1.5, 256, 1);
    }
    const rainTop = c.createLinearGradient(0, 0, 0, 120);
    rainTop.addColorStop(0, "rgba(72,62,48,0.44)");
    rainTop.addColorStop(1, "rgba(72,62,48,0)");
    c.fillStyle = rainTop;
    c.fillRect(0, 0, 256, 120);
    for (let i = 0; i < 36; i++) {
      const rx = rng() * 256;
      const streak = c.createLinearGradient(0, 0, 0, 70 + rng() * 140);
      streak.addColorStop(0, "rgba(78,64,46,0.28)");
      streak.addColorStop(1, "rgba(78,64,46,0)");
      c.fillStyle = streak;
      c.fillRect(rx, 0, 2 + rng() * 4, 210);
    }
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = i % 2 ? "rgba(130,96,64,0.14)" : "rgba(255,250,234,0.18)";
      c.fillRect(rng() * 256, rng() * 256, 1 + rng() * 3, 1 + rng() * 3);
    }

    // Top-Right (u 0.5..1.0, v 0.5..1.0): Weathered teal cast-iron collars, capitals & knee braces.
    c.fillStyle = "#1d6363";
    c.fillRect(256, 0, 256, 256);
    const ironShade = c.createLinearGradient(256, 0, 256, 256);
    ironShade.addColorStop(0.0, "rgba(14,34,40,0.42)");
    ironShade.addColorStop(0.25, "rgba(96,178,166,0.14)");
    ironShade.addColorStop(0.75, "rgba(18,52,58,0.12)");
    ironShade.addColorStop(1.0, "rgba(12,26,32,0.52)");
    c.fillStyle = ironShade;
    c.fillRect(256, 0, 256, 256);
    // Cast-iron rivets & subtle chipped enamel revealing warm primer/iron.
    for (let rx = 270; rx < 506; rx += 22) {
      for (const ry of [18, 238]) {
        c.fillStyle = "rgba(10,24,28,0.6)";
        c.beginPath(); c.arc(rx + 1, ry + 1, 3, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#76b8ae";
        c.beginPath(); c.arc(rx, ry, 2.2, 0, Math.PI * 2); c.fill();
      }
    }
    for (let i = 0; i < 1100; i++) {
      c.fillStyle = i % 5 === 0 ? "rgba(122,68,38,0.22)" : i % 2 ? "rgba(255,244,210,0.09)" : "rgba(12,28,34,0.22)";
      c.fillRect(256 + rng() * 256, rng() * 256, 2 + rng() * 6, 1 + rng() * 3);
    }

    // Bottom-Left (u 0..0.5, v 0..0.5): Damp canal-waterline ashlar masonry footing (dark wet base + moss tide-mark).
    c.fillStyle = "#26414c";
    c.fillRect(0, 256, 256, 256);
    // Dressed stone blocks.
    for (let row = 0; row < 6; row++) {
      const y = 256 + row * 43;
      const shift = (row % 2) * 32;
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + shift;
        const shade = 36 + Math.floor(rng() * 24);
        c.fillStyle = `rgb(${shade},${shade + 22},${shade + 30})`;
        c.fillRect(Math.max(0, x + 2), y + 2, Math.min(60, 256 - x - 2), 39);
      }
    }
    // Wet canal tide-line darkening & greenish-teal mineral/algae patina near bottom.
    const tide = c.createLinearGradient(0, 256, 0, 512);
    tide.addColorStop(0.0, "rgba(38,56,64,0.12)");
    tide.addColorStop(0.45, "rgba(28,74,62,0.42)");
    tide.addColorStop(0.68, "rgba(14,34,36,0.68)");
    tide.addColorStop(1.0, "rgba(8,20,24,0.88)");
    c.fillStyle = tide;
    c.fillRect(0, 256, 256, 256);
    for (let i = 0; i < 800; i++) {
      c.fillStyle = i % 3 === 0 ? "rgba(68,128,88,0.24)" : "rgba(14,24,28,0.28)";
      c.fillRect(rng() * 256, 256 + rng() * 256, 2 + rng() * 7, 1 + rng() * 3);
    }

    // Bottom-Right (u 0.5..1.0, v 0..0.5): Brushed tarnished antique brass rings & bronze flutes.
    const br = c.createLinearGradient(256, 256, 256, 512);
    br.addColorStop(0.0, "#855720");
    br.addColorStop(0.28, "#dfa747");
    br.addColorStop(0.55, "#f4ca6c");
    br.addColorStop(0.82, "#b57c32");
    br.addColorStop(1.0, "#684118");
    c.fillStyle = br;
    c.fillRect(256, 256, 256, 256);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = i % 2 ? "rgba(255,244,204,0.20)" : "rgba(66,38,14,0.22)";
      c.fillRect(256 + rng() * 256, 256 + rng() * 256, 8 + rng() * 48, 1);
    }
  }, { repeatX: 1, repeatY: 1, srgb: true });

  const pierBump = makeTex(256, 256, (c, w, h) => {
    const rng = makeRng(4602);
    c.fillStyle = "#b0b0b0";
    c.fillRect(0, 0, w, h);
    // Column flutes & masonry joints.
    for (let x = 0; x < 128; x += 8) {
      c.fillStyle = "#626262";
      c.fillRect(x, 0, 2, 128);
    }
    // Lower damp stone footing: glossy wet bottom (dark roughness) & rough blocks above.
    const wet = c.createLinearGradient(0, 128, 0, 256);
    wet.addColorStop(0, "#d0d0d0");
    wet.addColorStop(0.55, "#888888");
    wet.addColorStop(1, "#383838");
    c.fillStyle = wet;
    c.fillRect(0, 128, 128, 128);
    // Brass quadrant: smoother metallic finish.
    c.fillStyle = "#5c5c5c";
    c.fillRect(128, 128, 128, 128);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = i % 2 ? "rgba(255,255,255,0.16)" : "rgba(20,20,20,0.18)";
      c.fillRect(rng() * w, rng() * h, 2 + rng() * 8, 1 + rng() * 2);
    }
  }, { repeatX: 1, repeatY: 1, srgb: false });

  const pierMat = makeMat({
    color: 0xffffff,
    map: pierAlbedo,
    roughnessMap: pierBump,
    bumpMap: pierBump,
    bumpScale: 0.042,
    roughness: 0.68,
    metalness: 0.22,
  });

  const UV_PIER_STONE = [0.01, 0.51, 0.49, 0.99];
  const UV_PIER_TEAL  = [0.51, 0.51, 0.99, 0.99];
  const UV_PIER_WET   = [0.01, 0.01, 0.49, 0.49];
  const UV_PIER_BRASS = [0.51, 0.01, 0.99, 0.49];

  // One fluted masonry & riveted cast-iron pier per bay, feet seated in the canal
  // with damp waterline staining and tangent braces leaving the four footbridges clear.
  const pier = uvAssembly();
  pier.cylinder(0, -8.56, 0, 1.50, 1.72, 0.96, UV_PIER_WET, "y", 14);
  pier.cylinder(0, -7.95, 0, 1.32, 1.50, 0.48, UV_PIER_TEAL, "y", 14);
  pier.cylinder(0, -7.66, 0, 1.30, 1.30, 0.15, UV_PIER_BRASS, "y", 14);
  pier.cylinder(0, -5.12, 0, 0.88, 1.16, 5.04, UV_PIER_STONE, "y", 14);
  // 8 carved bronze/iron fluting pilasters + riveted mid-shaft collar ring.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    pier.add(new T.BoxGeometry(0.13, 4.42, 0.12).rotateZ(0.056).translate(1.00, -5.12, 0).rotateY(a), 0, 0, 0, UV_PIER_BRASS);
  }
  pier.cylinder(0, -7.28, 0, 1.18, 1.22, 0.56, UV_PIER_TEAL, "y", 14);
  pier.cylinder(0, -6.95, 0, 1.20, 1.20, 0.12, UV_PIER_BRASS, "y", 14);
  pier.cylinder(0, -5.15, 0, 1.07, 1.07, 0.24, UV_PIER_TEAL, "y", 14);
  pier.cylinder(0, -5.15, 0, 1.10, 1.10, 0.07, UV_PIER_BRASS, "y", 14);
  pier.cylinder(0, -3.14, 0, 0.99, 1.03, 0.52, UV_PIER_TEAL, "y", 14);
  pier.cylinder(0, -3.45, 0, 1.03, 1.03, 0.12, UV_PIER_BRASS, "y", 14);
  pier.cylinder(0, -2.66, 0, 1.10, 1.10, 0.22, UV_PIER_BRASS, "y", 14);
  pier.cylinder(0, -2.26, 0, 1.58, 1.06, 0.64, UV_PIER_TEAL, "y", 14);
  // Stepped capital bolster & riveted iron girder seat.
  pier.box(0, -1.72, 0, 4.08, 0.48, 2.58, UV_PIER_STONE, 0.04);
  pier.box(0, -1.36, 0, 4.44, 0.26, 2.86, UV_PIER_WET, 0.03);
  for (const side of [-1, 1]) {
    // Riveted gusset diamond badges on inner/outer shaft neck.
    pier.add(new T.BoxGeometry(0.14, 0.72, 0.72).rotateX(0.785), side * 0.99, -3.67, 0, UV_PIER_TEAL);
    pier.add(new T.BoxGeometry(0.10, 0.44, 0.44).rotateX(0.785), side * 1.065, -3.67, 0, UV_PIER_BRASS);
    // Diagonal tangent knee-braces with gusset collars & tie-rod struts.
    pier.box(-0.07, -2.14, side * 2.08, 0.68, 0.38, 3.92, UV_PIER_TEAL, 0.03, -side * 0.46);
    pier.box(-0.07, -2.14, side * 2.08, 0.74, 0.09, 3.65, UV_PIER_BRASS, 0, -side * 0.46);
    pier.box(0, -2.55, side * 1.55, 0.22, 0.18, 2.20, UV_PIER_WET);
    // Decorative brass bearing bosses at pier cap ends.
    pier.cylinder(side * 2.08, -1.70, 0, 0.21, 0.21, 0.16, UV_PIER_BRASS, "x", 10);
    pier.cylinder(side * 2.16, -1.70, 0, 0.10, 0.10, 0.08, UV_PIER_WET, "x", 6);
    for (const z of [-2.3, 0, 2.3]) {
      const r = radius + side * 2.18;
      pier.cylinder(side * 2.18 - z * z / (2 * r), -0.86, z, 0.105, 0.105, 0.10, UV_PIER_BRASS, "x", 6);
    }
  }
  repeat("checkout-piers", pier.build(), 32, pierMat);

  const loco=assembly();
  loco.box(ink,0,.93,0,2.5,.65,5.1,.18);
  loco.box(red,0,1.32,0,2.96,.39,5.38,.15);
  loco.box(gold,0,1.51,0,3,.11,5.36);
  loco.box(teal,0,2.72,-1.52,2.68,2.41,2.1,.21);
  loco.box(gold,0,3.96,-1.52,3.1,.17,2.64,.08);
  loco.box(ink,0,4.16,-1.52,3.28,.35,2.83,.17);
  loco.box(mint,0,4.36,-1.52,2.72,.12,2.24,.06);
  for(const side of [-1,1]){
    const x=side*1.34;
    loco.box(cream,x,3,-1.52,.09,1.43,1.59,.04);
    loco.box(ink,x*1.04,3,-1.52,.08,1.24,1.41);
    loco.box(0x489694,x*1.07,3.14,-1.52,.04,.88,1.23);
    for(const z of [-1.88,-1.23])loco.box(0xb4e4ce,x*1.09,3.23,z,.035,.63,.1,0,-.4);
    loco.box(gold,x*1.09,3,-1.52,.07,1.37,.1);
    loco.box(red,x,1.88,-1.52,.09,.27,1.65);
    for(const z of [-2.17,-.87])loco.cylinder(gold,side*1.4,1.88,z,.075,.075,.07,"x",8);
    loco.box(gold,x,1.64,-1.52,.12,.045,1.78);
    loco.box(teal,side*1.43,.98,-1.52,.46,.13,1.23);
    loco.box(gold,side*1.64,1,-1.52,.08,.11,1.25);
    // Winged brass badge between the boiler bands.
    loco.box(gold,side*1.034,2.36,.5,.06,.105,1.14);
    loco.add(new T.BoxGeometry(.09,.61,.61).rotateX(.785),gold,side*1.08,2.36,.5);
    loco.add(new T.BoxGeometry(.06,.45,.45).rotateX(.785),teal,side*1.14,2.36,.5);
    loco.cylinder(cream,side*1.18,2.36,.5,.126,.126,.05,"x",10);
    for(let i=0;i<4;i++)loco.box(wine,side*1.026,2.35,1.52+i*.17,.04,.39,.075);
    loco.cylinder(gold,side*1.04,1.77,1.03,.083,.083,2.79,"z",8);
    loco.cylinder(ink,side*.89,1.01,2.77,.26,.26,.36,"z",10);
    loco.cylinder(gold,side*.89,1.01,2.97,.19,.19,.06,"z",10);
  }
  loco.cylinder(red,0,2.36,.96,1.03,1.03,3.08,"z",24);
  for(const z of [-.18,1.18,2.34])loco.cylinder(gold,0,2.36,z,1.07,1.07,.13,"z",24);
  loco.cylinder(ink,0,2.36,2.53,.95,.95,.31,"z",24);
  loco.cylinder(gold,0,2.36,2.71,.67,.67,.18,"z");
  loco.cylinder(ink,0,3.64,1.68,.47,.34,.91);
  loco.cylinder(gold,0,4.05,1.68,.56,.56,.17);
  loco.cylinder(ink,0,4.21,1.68,.61,.54,.17);
  loco.cylinder(gold,0,3.48,.3,.28,.38,.4);
  loco.add(new T.SphereGeometry(.3,12,7),gold,0,3.68,.3);
  loco.box(gold,0,3,-2.58,2.08,1.43,.09);
  loco.box(ink,0,3,-2.65,1.92,1.25,.08);
  loco.box(gold,0,3,-2.72,.1,1.37,.08);
  for(let i=-3;i<=3;i++)loco.box(i%2?cream:red,i*.33,.64,2.82,.31,.68,.21,0,-.48);
  const engine=model(art,"checkout-engine",loco.build());
  const lamp=new T.Mesh(new T.SphereGeometry(.5,16,10),
    new T.MeshBasicMaterial({color:0xffefac,toneMapped:false}));
  lamp.scale.z=.43;
  lamp.position.set(0,2.36,2.8);
  engine.add(lamp);

  const cart=assembly();
  cart.box(ink,0,.93,0,2.55,.62,4.67,.16);
  cart.box(teal,0,1.36,0,3.04,.48,4.94,.17);
  cart.box(gold,0,1.58,0,3.06,.13,4.88);
  cart.box(ink,0,1.04,2.74,.41,.29,1.18);
  for(const side of [-1,1]){
    for(const y of [1.86,2.33])cart.box(0xce7130,side*1.46,y,0,.17,.38,4.6);
    for(const z of [-2.16,0,2.16])cart.box(cream,side*1.54,2.1,z,.17,1.19,.23);
    cart.box(teal,0,2.05,side*2.31,3.02,.97,.21);
  }
  if(!fruit){
    const berry=new T.SphereGeometry(1,18,12);
    const p=berry.attributes.position;
    for(let i=0;i<p.count;i++){
      const k=1.32*(1+.32*p.getY(i));
      p.setXYZ(i,p.getX(i)*k,p.getY(i)*1.57,p.getZ(i)*k);
    }
    berry.computeVertexNormals();
    cart.add(berry,red,0,3.22,0);
    for(let i=0;i<24;i++){
      const a=i*2.399,y=.83-i*.053,r=Math.sqrt(1-y*y)*1.32*(1+.32*y);
      cart.add(new T.SphereGeometry(.073,6,4).scale(1,1.54,1),cream,r*Math.cos(a),3.22+y*1.57,r*Math.sin(a));
    }
    for(let i=0;i<6;i++){
      const leaf=new T.SphereGeometry(1,8,5).scale(.4,.17,.91).rotateX(.35).translate(0,4.61,.56);
      cart.add(leaf,i%2?0x7dbd37:0x329c52,0,0,0).rotateY(i*Math.PI/3);
    }
    cart.cylinder(0x548548,0,4.97,0,.1,.19,.68);
  }
  const wagon=model(art,"checkout-wagon",cart.build());
  if(fruit){
    // The scan rests on its side with the leaves toward +X.
    fruit.rotation.z=Math.PI/2-.18;
    // Lift the photographed reds into the railway's warm enamel palette.
    for(const part of fruit.children)part.material.color.setRGB(2.35,1.65,1.45);
    const bounds=new T.Box3().setFromObject(fruit,true);
    const size=bounds.getSize(new T.Vector3());
    const mount=new T.Group();
    mount.scale.set(2.7/size.x,3.66/size.y,2.7/size.z);
    mount.position.y=1.65;
    fruit.position.set(-(bounds.min.x+bounds.max.x)/2,-bounds.min.y,-(bounds.min.z+bounds.max.z)/2);
    mount.add(fruit);
    wagon.add(mount);
  }

  const wheel=assembly();
  wheel.cylinder(ink,0,0,0,wheelRadius,wheelRadius,.32,"x",20);
  for(const side of [-1,1]){
    wheel.cylinder(red,side*.16,0,0,.54,.54,.07,"x");
    for(let i=0;i<4;i++)wheel.add(new T.BoxGeometry(.06,.094,.99).rotateX(i*Math.PI/4),gold,side*.2,0,0);
    wheel.cylinder(cream,side*.23,0,0,.19,.19,.09,"x",10);
  }
  const wheels=wheel.build(),axles=[];
  for(const car of [engine,wagon]){
    for(const x of [-1.34,1.34])for(const z of [-1.58,1.58]){
      const axle=model(car,"checkout-wheel",wheels);
      axle.position.set(x,wheelRadius,z);
      axles.push(axle);
    }
  }
  // The coupled axles share a crank angle, so the connecting rods translate
  // in a circle without changing length or rotating relative to the cab.
  const linkage=assembly();
  for(const side of [-1,1]){
    linkage.box(cream,side*1.65,0,0,.09,.14,3.16);
    for(const z of [-1.58,1.58]){
      linkage.cylinder(ink,side*1.61,0,z,.148,.148,.24,"x",10);
      linkage.cylinder(gold,side*1.75,0,z,.095,.095,.065,"x",8);
    }
  }
  const rods=model(engine,"checkout-rods",linkage.build());
  function place(car,a){
    car.position.set(radius*Math.cos(a),railY,radius*Math.sin(a));
    car.rotation.y=-a;
  }
  return {
    update(ms,reduced){
      const phase=reduced?1.2:ms*.00017+1.2;
      place(engine,phase);
      place(wagon,phase-.119);
      const angle=phase*radius/wheelRadius;
      for(const axle of axles)axle.rotation.x=angle;
      rods.position.set(0,wheelRadius+.37*Math.cos(angle),.37*Math.sin(angle));
    },
    dispose(){
      for(const batch of instances)batch.dispose();
      for(const tex of createdTextures)tex.dispose();
      for(const mat of createdMaterials)mat.dispose();
    }
  };
}

// Continuous rounded rectangular section. The same profile follows the rim,
// tapered shell and bottom lip, so there are no gaps at the four corners.
function rim(w,d,r,thickness,height){
  const positions=[];
  function loop(inset,y){
    const points=[];
    for(let i=0;i<4;i++){
      for(let j=0;j<=5;j++){
        const a=(i+j/5)*halfPi;
        points.push([(i===0||i===3?w-r:r-w)+(r-inset)*Math.cos(a),y,
          (i<2?d-r:r-d)+(r-inset)*Math.sin(a)]);
      }
    }
    return points;
  }
  const rings=[loop(0,0),loop(0,height),loop(thickness,height),loop(thickness,0)];
  for(let i=0;i<4;i++){
    const a=rings[i],b=rings[(i+1)%4];
    for(let j=0;j<a.length;j++){
      const k=(j+1)%a.length;
      positions.push(...a[j],...b[j],...a[k],...b[j],...b[k],...a[k]);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  g.computeVertexNormals();
  return g;
}

export function buildMarketBasket(texture,halfWidth){
  const shell=assembly(), glow=assembly();
  const depth=3.78;
  shell.add(rim(halfWidth,depth,.95,.24,1.35),red,0,-1.45,0);
  shell.add(rim(halfWidth+.12,depth+.12,1.07,.5,.34),wine,0,-.48,0);
  shell.add(rim(halfWidth+.16,depth+.16,1.11,.56,.19),cream,0,-.19,0);
  shell.add(rim(halfWidth+.045,depth+.045,.995,.33,.135),gold,0,-1.46,0);
  // The handles lie down outside the opening. Leave the inside clear for carts.
  for(const side of [-1,1]){
    shell.box(gold,0,.11,side*(depth-.15),10.85,.22,.29,.105);
    shell.box(ink,0,.13,side*(depth-.15),4.2,.32,.42,.14);
    for(let j=-5;j<=5;j++)shell.box(teal,j*.31,.14,side*(depth-.15),.088,.35,.44);
    for(const end of [-1,1]){
      shell.box(gold,end*1.94,.13,side*(depth-.15),.15,.36,.46,.06);
      shell.box(wine,end*4.56,-.69,side*(depth-.09),1.26,1.11,.31,.13);
      shell.cylinder(gold,end*4.56,-.79,side*(depth+.07),.22,.22,.095,"z",10);
    }
    for(const end of [-1,1]){
      shell.box(gold,end*5.32,.115,side*1.93,.26,.23,3.6,.1);
      shell.box(ink,end*5.6,.1,side*.24,1.18,.34,.34,.11);
      shell.cylinder(gold,end*halfWidth,-.69,side*.24,.32,.32,.29,"x",12);
      shell.cylinder(ink,end*(halfWidth+.16),-.69,side*.24,.17,.17,.12,"x",10);
    }
  }
  // Wide vents and stout ribs keep the silhouette readable during a fall.
  for(let j=0;j<=3;j++){
    const inset=j*.19;
    shell.add(rim(halfWidth-inset,depth-inset,.94,.27,j===3?.69:.34),
      j===3?wine:red,0,-1.72-j*1.59,0);
  }
  for(const side of [-1,1]){
    for(let j=-5;j<=5;j++){
      shell.box(red,j,-3.74,side*(depth-.4),.36,4.88,.24,0,side*.119);
    }
    for(let j=-2;j<=2;j++){
      const rib=new T.BoxGeometry(.24,4.88,.37).rotateZ(-side*.119);
      shell.add(rib,red,side*(halfWidth-.4),-3.74,j);
    }
    // Corner posts join both banks of vents.
    for(const end of [-1,1]){
      const post=new T.BoxGeometry(.51,4.97,.64).rotateY(side*end*.785)
        .rotateX(side*.119).rotateZ(-end*.119);
      shell.add(post,wine,end*(halfWidth-.69),-3.76,side*(depth-.69));
    }
  }
  shell.box(wine,0,-6.56,0,11.44,.36,6.36,.17);
  // Brass oval with a pair of cherries on the street-facing side.
  shell.add(new T.SphereGeometry(1,24,10).scale(2.16,1.41,.22),gold,0,-3.62,depth-.21);
  shell.add(new T.SphereGeometry(1,24,10).scale(1.96,1.23,.19),teal,0,-3.62,depth-.09);
  for(const side of [-1,1]){
    shell.add(new T.BoxGeometry(.1,.99,.09).rotateZ(side*.48),cream,side*.23,-3.41,depth+.11);
    shell.add(new T.SphereGeometry(.49,12,8),red,side*.52,-3.96,depth+.18);
    shell.add(new T.SphereGeometry(.105,8,5),cream,side*.52-.14,-3.79,depth+.61);
  }
  shell.add(new T.SphereGeometry(1,10,6).scale(.53,.19,.12).rotateZ(.28),mint,.48,-2.9,depth+.12);

  // Recessed liner. The lane signal lights the inside lip and the arrows,
  // without putting an opaque plate across the basket opening.
  const liner=texture(512,256,ctx=>{
    const w=512,h=256;
    const shade=ctx.createRadialGradient(w*.5,h*.48,9,w*.5,h*.48,274);
    shade.addColorStop(0,"#291829");shade.addColorStop(1,"#601d30");
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    ctx.strokeStyle="#220f2390";ctx.lineWidth=5;
    for(let i=0;i<5;i++){
      ctx.beginPath();ctx.roundRect(10+i*14,10+i*14,w-20-i*28,h-20-i*28,24);ctx.stroke();
    }
  }).map;
  const floor=new T.Mesh(new T.PlaneGeometry(11.18,6.08),new T.MeshBasicMaterial({map:liner}));
  floor.rotation.x=-halfPi;
  floor.position.y=-6.31;
  const lip=depth-.27;
  shell.box(ink,0,-.86,lip,10.64,.78,.1,.05);
  for(const side of [-1,1]){
    glow.box(cream,side*3.84,-.87,lip-.066,2.23,.17,.04);
    for(const x of [-1.6,0,1.6]){
      glow.add(new T.BoxGeometry(.74,.18,.055).rotateZ(side*.46),cream,x+side*.295,-.84,lip-.069);
    }
  }
  glow.add(rim(halfWidth-.32,depth-.32,.63,.13,.12),cream,0,-.04,0);
  const body=new T.Mesh(shell.build(),new T.MeshStandardMaterial({vertexColors:true,roughness:.36}));
  body.name="checkout-basket";
  const lightGeometry=glow.build();
  return function attach(bag){
    bag.add(body.clone(),floor.clone());
    const light=new T.Mesh(lightGeometry,new T.MeshBasicMaterial({
      color:0xffbc39,transparent:true,opacity:0,depthWrite:false,toneMapped:false
    }));
    light.name="checkout-mouth";
    bag.add(light);
    return light;
  };
}
