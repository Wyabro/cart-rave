import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { lettering } from "./produceProps.js";
import { produceHardware } from "./dennisProps.js";
import { loadStockProp } from "./stockProps.js";
import { breakRoomRecording, prepareSecurityFrames, securityCart } from "./securityCamera.js";
import { makeRng } from "./nightShiftCityPlan.js";

function makeCanvas(w, h, draw, own) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  return lettering(c, own);
}

/** Procedural weathered rooftop concrete panel texture (no flat untextured architectural walls!). */
export function concreteWallMap(own) {
  return makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = "#2b374b";
    g.fillRect(0, 0, W, H);
    let seed = 413;
    // Subtle vertical expansion joints & horizontal concrete pour courses.
    g.strokeStyle = "rgba(10, 16, 28, 0.45)";
    g.lineWidth = 3;
    for (let y = 64; y < H; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    for (let x = 128; x < W; x += 128) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    // Fine weathered concrete aggregate speckling + subtle rain streaks.
    for (let i = 0; i < 900; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = (seed >>> 16) % W;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const y = (seed >>> 16) % H;
      g.fillStyle = i % 3 ? "rgba(180, 205, 235, 0.045)" : "rgba(8, 12, 22, 0.08)";
      g.fillRect(x, y, 4 + (i % 8), 2 + (i % 5));
    }
    for (let i = 0; i < 36; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = (seed >>> 16) % W;
      g.fillStyle = "rgba(12, 18, 30, 0.09)";
      g.fillRect(x, 0, 3 + (i % 4), H);
    }
  }, own);
}

/** High-contrast crisp placard with border and optional emissive glow. */
export function plaque(kit, parent, x, y, z, w, h, lines, bg, fg, angleY = 0, emissive = 0.22) {
  const { box, own } = kit;
  const map = makeCanvas(1536, Math.max(256, Math.round(1536 * h / w)), (g, W, H) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = fg;
    g.lineWidth = Math.max(10, Math.round(Math.min(W, H) * 0.025));
    const pad = Math.round(Math.min(W, H) * 0.045);
    g.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const step = (H - pad * 2.8) / lines.length;
    lines.forEach((line, i) => {
      const isHeader = i === 0 && lines.length > 1;
      if (isHeader) {
        g.fillStyle = fg;
        g.fillRect(pad * 1.4, pad * 1.3, W - pad * 2.8, step * 0.92);
        g.fillStyle = bg;
      } else {
        g.fillStyle = fg;
      }
      g.font = `900 ${Math.round(step * (isHeader ? 0.72 : 0.64))}px Arial, sans-serif`;
      g.fillText(line, W / 2, pad * 1.4 + (i + 0.5) * step, W - pad * 4);
    });
  }, own);
  const face = box(parent, x, y, z, w, h, 1, 0xffffff, own(new T.PlaneGeometry()));
  face.rotation.y = angleY;
  face.material.map = map;
  if (emissive > 0) {
    face.material.emissiveMap = map;
    face.material.emissive.setHex(0xffffff);
    face.material.emissiveIntensity = emissive;
  }
  return face;
}

/** Greg's single reflective traffic cone (barely hides his front bumper). */
export function buildTrafficCone(kit, parent) {
  const { group, own, signal, pending } = kit;
  // Keep the wobble pivot on the ground, independent of the model's center.
  const cone = group(parent);
  if (kit.pass === 1) {
    plainCone(kit, cone);
  } else {
    pending.push(loadStockProp("cone", own, signal).then(model => {
      if (signal.aborted) return;
      if (!model) return plainCone(kit, cone);
      const body = group(cone, 0, .425, 0);
      body.name = "StockCone";
      body.scale.set(.58, .85, .58);
      body.add(model);
    }));
  }
  return cone;
}

function plainCone(kit, cone) {
  const { box, own } = kit;
  const { pad } = produceHardware(kit);
  // Weighted rubber octagon base with corner scuffing.
  pad(cone, 0, 0.045, 0, 0.58, 0.09, 0.58, 0.02, 0x1e2028);
  pad(cone, 0, 0.095, 0, 0.44, 0.03, 0.44, 0.012, 0xf25b19);
  const body = box(cone, 0, 0.47, 0, 1, 1, 1, 0xff5a18, own(new T.CylinderGeometry(0.055, 0.21, 0.76, 28)));
  body.material.roughness = 0.42;
  // Two high-vis retroreflective collars.
  for (const [y, rt, rb, h] of [[0.56, 0.118, 0.145, 0.12], [0.34, 0.162, 0.184, 0.1]]) {
    const band = box(cone, 0, y, 0, 1, 1, 1, 0xf4f7ff, own(new T.CylinderGeometry(rt, rb, h, 28)));
    band.material.emissive.setHex(0xd6e6ff);
    band.material.emissiveIntensity = 0.28;
    band.material.roughness = 0.25;
  }
}

/** Greg: Undercover Loss Prevention — neon vest, bushy mustache, camera mast, walkie-talkie. */
export function buildGregRig(kit, actor, pass, detachable = false) {
  const { box, group, own } = kit;
  const { steel, ink, red, pad, disc, pipe, pin } = produceHardware(kit);
  const body = actor.body;
  const rig = group(body);

  // High-vis fluorescent vest wrapping his basket walls — impossible to miss.
  const vestYellow = 0xdfff2a;
  const vestMap = makeCanvas(1024, 512, (g, W, H) => {
    g.fillStyle = "#d9ff1f";
    g.fillRect(0, 0, W, H);
    // Silver reflective safety stripes.
    g.fillStyle = "#dfe9f5";
    g.fillRect(0, 38, W, 38);
    g.fillRect(0, H - 76, W, 38);
    // Crisp dark lettering right across the vest.
    g.fillStyle = "#111622";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "900 108px Arial, sans-serif";
    g.fillText("UNDERCOVER", W / 2, 188, W - 80);
    g.font = "900 84px Arial, sans-serif";
    g.fillText("LOSS PREVENTION", W / 2, 315, W - 80);
  }, own);

  // Side vest panels + rear back-plate hugged tightly to the cart's tapered basket walls.
  for (const side of [-1, 1]) {
    const sideWrap = box(rig, side * 0.635, 0.02, 0.04, 1, 1, 1, vestYellow, own(new RoundedBoxGeometry(0.042, 0.54, 1.24, 2, 0.015)));
    sideWrap.rotation.y = side * 0.045;
    sideWrap.material.emissive.setHex(0x6d8000);
    sideWrap.material.emissiveIntensity = 0.25;
    const panel = box(rig, side * 0.66, 0.02, 0.04, 1.16, 0.5, 1, 0xffffff, own(new T.PlaneGeometry()));
    panel.rotation.y = (side > 0 ? Math.PI / 2 : -Math.PI / 2) + side * 0.045;
    panel.material.map = vestMap;
    panel.material.emissiveMap = vestMap;
    panel.material.emissive.setHex(0xffffff);
    panel.material.emissiveIntensity = 0.22;
  }
  const backVest = box(rig, 0, 0.02, 0.78, 1, 1, 1, vestYellow, own(new RoundedBoxGeometry(1.16, 0.54, 0.05, 2, 0.015)));
  backVest.material.emissive.setHex(0x6d8000);
  backVest.material.emissiveIntensity = 0.25;
  const backPrint = box(rig, 0, 0.02, 0.81, 1.1, 0.5, 1, 0xffffff, own(new T.PlaneGeometry()));
  backPrint.material.map = vestMap;
  backPrint.material.emissiveMap = vestMap;
  backPrint.material.emissive.setHex(0xffffff);
  backPrint.material.emissiveIntensity = 0.26;

  // Front vest collar trim below the face so front close-ups also read "UNDERCOVER".
  const frontTab = pad(rig, 0, -0.32, -0.84, 1.12, 0.23, 0.055, 0.018, vestYellow);
  frontTab.material.emissive.setHex(0x6d8000);
  frontTab.material.emissiveIntensity = 0.22;
  plaque(kit, rig, 0, -0.32, -0.872, 1.06, 0.2, ["UNDERCOVER LOSS PREVENTION"], "#d9ff1f", "#111622", Math.PI, 0.2);

  // Oversized dark aviator visor bridge accent + fake bushy mustache (articulates crooked on shock!).
  const mustache = group(rig, 0, 0.04, -1.07);
  if (pass > 1 && !detachable) {
    for (const side of [-1, 1]) {
      const curl = pipe(mustache, [
        [0, 0.015, 0],
        [side * 0.14, 0.035, -0.025],
        [side * 0.28, -0.02, -0.018],
        [side * 0.36, -0.065, 0.01],
      ], 0.054, 0x2c1b12);
      curl.material.roughness = 0.82;
      // Secondary lower tuft for bushy silhouette.
      const tuft = pipe(mustache, [
        [side * 0.05, -0.015, -0.01],
        [side * 0.2, -0.032, -0.02],
        [side * 0.31, -0.068, 0.004],
      ], 0.038, 0x1e120c);
      tuft.material.roughness = 0.85;
    }
  }

  // Miniature surveillance camera mounted on a bracket above his rear handle.
  const mast = group(rig, 0.42, 0.52, 0.72);
  disc(mast, 0.16, 0.026, 0.34, steel);
  pad(mast, 0, 0.36, -0.04, 0.18, 0.14, 0.28, 0.022, ink);
  pin(mast, 0, 0.36, -0.19, 0.055, 0.06, steel);
  pin(mast, 0, 0.36, -0.225, 0.038, 0.012, 0x1f6294);
  const camLed = pin(mast, 0.055, 0.4, -0.185, 0.014, 0.012, red);
  camLed.material.emissive.setHex(0xff1e14);

  // Walkie-talkie & binoculars inside the basket.
  const radio = group(rig, -0.34, 0.56, -0.25);
  pad(radio, 0, 0, 0, 0.16, 0.34, 0.11, 0.024, ink);
  pad(radio, 0, 0.03, -0.058, 0.12, 0.14, 0.014, 0.005, 0x354354);
  disc(radio, 0.29, 0.014, 0.28, ink);
  const txLed = box(radio, 0.045, 0.13, -0.058, 1, 1, 1, 0xff2211, own(new T.SphereGeometry(0.024, 12, 10)));
  txLed.material.emissive.setHex(0xff1808);
  txLed.material.emissiveIntensity = 0.2;

  // Binoculars resting beside the radio.
  const binos = group(rig, 0.22, 0.48, -0.32);
  binos.rotation.set(0.18, -0.22, 0);
  for (const side of [-1, 1]) {
    pin(binos, side * 0.095, 0, 0, 0.078, 0.34, ink);
    pin(binos, side * 0.095, 0, -0.175, 0.064, 0.02, 0x2a76a8);
  }
  pad(binos, 0, 0.02, 0.02, 0.16, 0.045, 0.12, 0.012, steel);

  return {
    mustache,
    pose(s) {
      // Mustache drops crooked on shock!
      mustache.rotation.z = -0.32 * s.stache;
      mustache.position.y = 0.04 - 0.055 * s.stache;
      txLed.material.emissiveIntensity = s.radio > 0.1 ? 3.2 : 0.15;
      camLed.material.emissiveIntensity = (s.still || s.steady) ? 0.5 : 0.5 + 0.5 * Math.sin(s.t * 4.5);
    },
  };
}

/** Officer Earl: Director of Overnight Loss Prevention — ram bar, tiny cap, CRT monitor, rotating searchlight, extending telescopic antenna. */
export function buildEarlRig(kit, actor, pass) {
  const { box, group, own } = kit;
  const { brass, steel, ink, red, cream, pad, disc, pipe, pin } = produceHardware(kit);
  const body = actor.body;
  const rig = group(body);

  // Reinforced tactical push-bumper bolted across the front nose with mounting brackets.
  pad(rig, 0, -0.47, -0.93, 1.48, 0.13, 0.1, 0.03, steel);
  pad(rig, 0, -0.47, -0.985, 1.4, 0.05, 0.028, 0.01, ink);
  for (const side of [-1, 1]) {
    pad(rig, side * 0.6, -0.28, -0.93, 0.11, 0.48, 0.11, 0.024, ink);
    pad(rig, side * 0.6, -0.28, -0.99, 0.075, 0.42, 0.028, 0.01, 0xffaa18);
    pad(rig, side * 0.5, -0.45, -0.83, 0.08, 0.09, 0.18, 0.015, steel);
  }

  // Engraved steel & gold plate bolted cleanly above the lower crossbar and below the mouth.
  const plate = group(rig, 0, -0.31, -0.965);
  pad(plate, 0, 0, 0, 0.94, 0.22, 0.044, 0.016, steel);
  plaque(kit, plate, 0, 0, -0.025, 0.89, 0.18, ["AUTHORIZED PERSONNEL", "OVERNIGHT SECURITY"], "#122645", "#ffdd78", Math.PI, 0.28);

  // Tiny peaked security officer cap seated directly onto his front upper rim.
  const cap = group(rig, -0.18, 0.51, -0.62);
  cap.rotation.set(0.08, 0.14, -0.06);
  disc(cap, 0.06, 0.28, 0.11, 0x142544);
  disc(cap, 0.12, 0.32, 0.06, 0x1b335c);
  pad(cap, 0, 0.015, -0.24, 0.44, 0.028, 0.24, 0.012, ink); // glossy brim
  pad(cap, 0, 0.08, -0.28, 0.11, 0.095, 0.022, 0.01, brass); // tiny gold cap shield

  // Rotating roof-mounted amber/white searchlight housing on left basket rim.
  const lightMount = group(rig, -0.52, 0.54, -0.35);
  disc(lightMount, 0.08, 0.06, 0.16, steel);
  const lampHead = group(lightMount, 0, 0.24, 0);
  pad(lampHead, 0, 0, 0, 0.26, 0.22, 0.3, 0.045, ink);
  const lensMesh = pin(lampHead, 0, 0, -0.155, 0.095, 0.025, 0xfff8dc);
  lensMesh.material.emissive.setHex(0xe8f6ff);
  lensMesh.material.emissiveIntensity = 1.9;
  const beaconDome = box(lightMount, 0.0, 0.39, 0.06, 1, 1, 1, 0xff9d18, own(new T.CylinderGeometry(0.065, 0.08, 0.13, 20)));
  beaconDome.material.emissive.setHex(0xff8800);
  beaconDome.material.emissiveIntensity = 0.6;

  // 3-stage telescopic security antenna on his rear-left post (extends absurdly high, zero gaps!).
  const antBase = group(rig, -0.56, 0.54, 0.66);
  disc(antBase, 0.14, 0.055, 0.28, ink);
  const stage1 = group(antBase, 0, 0.04, 0);
  disc(stage1, 0.28, 0.028, 0.56, steel);
  const stage2 = group(stage1, 0, 0.04, 0);
  disc(stage2, 0.32, 0.02, 0.64, steel);
  const stage3 = group(stage2, 0, 0.04, 0);
  disc(stage3, 0.38, 0.013, 0.76, steel);
  const tipBall = box(stage3, 0, 0.78, 0, 1, 1, 1, red, own(new T.SphereGeometry(0.042, 14, 12)));
  tipBall.material.emissive.setHex(0xff2818);
  tipBall.material.emissiveIntensity = 1.25;

  // Basket CRT Surveillance Monitor showing grainy 08:16 Break Room freeze-frame of Kevin!
  // Elevated cleanly above the basket rim and aimed straight along Earl's forward sightline.
  const monitor = group(rig, 0.26, 0.92, -0.18);
  monitor.rotation.y = 0.06;
  pad(monitor, 0, 0, 0, 0.76, 0.58, 0.52, 0.038, 0x262f3e);
  pad(monitor, 0, 0, -0.25, 0.66, 0.48, 0.04, 0.018, ink);
  const screen = box(monitor, 0, 0.01, -0.276, 0.59, 0.42, 1, 0xffffff, own(new T.PlaneGeometry()));
  screen.rotation.y = Math.PI;
  prepareSecurityFrames(kit, atlas => {
    const crt = makeCanvas(1024, 768, (g, w, h) => breakRoomRecording(g, w, h, atlas, "08:16", true), own);
    screen.material.map = crt;
    screen.material.emissiveMap = crt;
    screen.material.emissive.setHex(0xffffff);
    screen.material.emissiveIntensity = 0.72;
    screen.material.needsUpdate = true;
  });
  // Monitor mounting pedestal extending solidly into Earl's basket floor + coiled cable.
  pad(monitor, 0, -0.52, 0.02, 0.16, 0.52, 0.18, 0.02, steel);
  if (pass > 1) {
    pipe(monitor, [[-0.25, -0.24, 0.18], [-0.42, -0.32, 0.34], [-0.52, -0.18, 0.56]], 0.018, ink);
  }

  return {
    lampHead,
    monitor,
    pose(s) {
      // Telescopic antenna extends cleanly in two stages with solid overlap (zero floating gaps!).
      const a1 = Math.min(1, s.antenna * 2);
      const a2 = Math.max(0, (s.antenna - 0.5) * 2);
      stage1.position.y = 0.04 + 0.18 * a1;
      stage2.position.y = 0.04 + 0.44 * a1;
      stage3.position.y = 0.04 + 0.52 * a2;
      const still = !!(s.still || s.steady);
      // Slight whip oscillation on the tip when extending (suppressed in steady).
      stage3.rotation.z = !still && s.antenna > 0.02 ? 0.06 * Math.sin(s.t * 14) * Math.max(0, 1 - Math.abs(s.t - 19.2) * 0.9) : 0;
      const beaconOn = s.beacon ?? (s.t >= 20.8);
      const sweepLamp = s.sweep ?? (s.t < 13.5);
      beaconDome.material.emissiveIntensity = beaconOn ? 0.4 + 2.6 * s.alarm : 0.45;
      lampHead.rotation.y = !still && sweepLamp ? 0.25 * Math.sin(s.t * 2.2) : 0.08;
      // Keep cream/brass referenced cleanly (used on cap & monitor).
      void cream;
    },
  };
}

/** Rooftop security checkpoint set pieces: booth, ZERO TOLERANCE policy sign, motorized barrier arm, distant neon skyline + moon. */
export function buildCheckpointProps(kit, pass, returnLane = false) {
  const { world, box, group, own } = kit;
  const { steel, ink, red, cream, pad, disc, pin } = produceHardware(kit);

  // 1. Freestanding ZERO TOLERANCE policy sign on left of elevator exit.
  const signPost = group(world, returnLane ? -7.4 : -3.75, 0, -4.35);
  signPost.rotation.y = 0.34;
  for (const x of [-0.95, 0.95]) {
    pad(signPost, x, 1.25, 0, 0.11, 2.5, 0.11, 0.02, steel);
    pad(signPost, x, 0.08, 0, 0.36, 0.16, 0.36, 0.03, ink);
  }
  pad(signPost, 0, 1.85, 0, 2.48, 1.44, 0.12, 0.04, 0x162945);
  plaque(kit, signPost, 0, 1.85, 0.068, 2.34, 1.32, [
    "OVERNIGHT SECURITY",
    "ZERO TOLERANCE",
    "BREAK LIMIT: 15 MIN",
  ], "#10233d", "#ffd85e", 0, 0.35);

  // 2. Rooftop Security Booth on right (unmanned — no humans on screen!).
  const wallTex = pass >= 4 ? concreteWallMap(own) : null;
  if (wallTex) {
    wallTex.wrapS = wallTex.wrapT = T.RepeatWrapping;
    wallTex.repeat.set(3, 1.5);
  }
  const booth = group(world, returnLane ? 7.4 : 5.85, 0, returnLane ? -2.55 : -3.15);
  booth.rotation.y = -0.34;
  const boothBase = pad(booth, 0, 0.56, 0, 2.65, 1.12, 2.35, 0.04, 0xabbdd1);
  if (wallTex) { boothBase.material.map = wallTex; boothBase.material.roughness = 0.78; }
  pad(booth, 0, 2.58, 0, 2.95, 0.24, 2.65, 0.05, 0x142238);
  pad(booth, 0, 1.10, 0, 2.78, .08, 2.45, .03, steel);
  pad(booth, 0, 1.78, -1.12, 2.48, 1.36, .06, .02, 0x25405c);
  pad(booth, 0, 2.39, .6, 2, .055, .2, .022, cream).material.emissive.setHex(0xffdfa9);
  pad(booth, .31, 1.71, -.36, 1.4, .85, .21, .048, ink);
  if (pass >= 4) prepareSecurityFrames(kit, atlas => {
    const feed = makeCanvas(512, 288, g => {
      g.fillStyle = "#041c20";
      g.fillRect(0, 0, 512, 288);
      for (let i = 0; i < 4; i++) {
        const x = (i % 2)*256, y = i < 2 ? 0 : 144;
        g.fillStyle = "#155054";
        g.fillRect(x+4, y+4, 248, 136);
        g.fillStyle = "#0c363d";
        g.fillRect(x+4, y+104, 248, 36);
        g.fillStyle = "#fb5a39";
        g.fillRect(x+16, y+16, 12, 12);
        if (i < 2) securityCart(g, atlas, i+1, x+151-i*38, y+134, 122);
      }
    }, own);
    const screen = box(booth, .31, 1.71, -.25, 1.28, .73, 1, 0xffffff, own(new T.PlaneGeometry()));
    screen.material.map = screen.material.emissiveMap = feed;
    screen.material.emissive.setHex(0xbcffec);
  });
  pad(booth, .31, 1.23, -.36, .2, .19, .12, .015, steel);
  for (const x of [-1.22, 1.22]) {
    for (const z of [-1.06, 1.06]) {
      pad(booth, x, 1.8, z, 0.16, 1.38, 0.16, 0.02, steel);
    }
  }
  // Glowing glass panels (unmanned desk + monitor silhouette inside).
  const glass = box(booth, 0, 1.8, 1.08, 2.26, 1.26, 0.04, 0x8ad8ff);
  glass.material.transparent = true;
  glass.material.opacity = 0.22;
  glass.material.roughness = 0.1;
  glass.userData.noShadow = true;
  // Unattended mug + stacked policy binders on interior sill.
  pad(booth, -0.55, 1.18, 0.65, 0.42, 0.12, 0.34, 0.015, red);
  pad(booth, -0.52, 1.3, 0.65, 0.4, 0.11, 0.32, 0.015, 0x265985);
  disc(booth, 1.23, 0.08, 0.18, cream).position.set(0.45, 1.23, 0.72);
  plaque(kit, booth, 0, 2.58, 1.34, 2.65, 0.24, ["SECURITY CHECKPOINT"], "#0c1b33", "#67ecff", 0, 0.45);
  const boothBeacon = box(booth, 0, 2.86, 0.2, 1, 1, 1, 0xff9b18, own(new T.CylinderGeometry(0.11, 0.14, 0.26, 20)));
  boothBeacon.material.emissive.setHex(0xff8400);
  boothBeacon.material.emissiveIntensity = 0.8;

  // 3. Motorized Red-and-White Security Barrier Arm across the rooftop exit lane.
  const barrierPost = group(world, 3.85, 0, 1.85);
  pad(barrierPost, 0, 0.62, 0, 0.46, 1.24, 0.46, 0.04, 0xf2b718);
  pad(barrierPost, 0, 0.1, 0, 0.62, 0.2, 0.62, 0.03, ink);
  pad(barrierPost, 0, 1.26, 0, 0.5, 0.12, 0.5, 0.03, ink);
  const armPivot = group(barrierPost, 0, 1.06, 0);
  for (const side of [-1, 1]) {
    pin(barrierPost, 0, 1.06, side*.24, .14, .045, ink);
    pin(barrierPost, 0, 1.06, side*.27, .085, .027, steel);
    pad(barrierPost, 0, .6, side*.232, .33, .49, .025, .01, 0x976319);
    for (const y of [.48, .59, .70]) pad(barrierPost, 0, y, side*.25, .24, .042, .026, .009, ink);
  }
  for (let i = 0; i < 8; i++) {
    pad(armPivot, -0.35 - i * 0.55, 0, 0, 0.54, 0.13, 0.075, 0.016, i % 2 ? 0xf5f5ff : 0xdf2032);
  }
  // Tip warning LED on the end of the barrier arm.
  const armLed = box(armPivot, -4.55, 0.08, 0, 1, 1, 1, red, own(new T.SphereGeometry(0.06, 12, 10)));
  armLed.material.emissive.setHex(0xff1e12);
  armLed.material.emissiveIntensity = 1.4;

  // 4. Rooftop parapet and the towers nearest this checkpoint. The distant
  // district, weather and moon come from Night Shift's sky in lightNightRoof.
  const skyline = group(world);
  const pBack = pad(world, 0, 0.52, 9.4, 21.5, 1.04, 0.42, 0.04, 0x9aaeca);
  const pLeft = pad(world, -9.2, 0.52, 2.0, 0.42, 1.04, 15.2, 0.04, 0x9aaeca);
  // Leave the crossways tug routes open at z = -4.75 and +5.5.
  const pRight = pad(world, 10.4, .52, .35, .42, 1.04, 8.2, .04, 0x9aaeca);
  if (wallTex) {
    for (const m of [pBack, pLeft, pRight]) { m.material.map = wallTex; m.material.roughness = 0.86; }
  }
  const neonStrip = box(world, 0, 1.08, 9.18, 20.6, 0.08, 0.08, 0x38e2ff);
  neonStrip.material.emissive.setHex(0x28d6ff);
  neonStrip.material.emissiveIntensity = 1.1;

  if (pass >= 3) {
    // Occupied offices, blinds and mullions baked together. Vary the UV
    // phase per building so reverse angles don't reveal repeated windows.
    const rng = makeRng(901);
    const winMap = makeCanvas(512, 512, (g, W, H) => {
      g.fillStyle = "#1b263f";
      g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 32) {
        g.fillStyle = "#0c1529";
        g.fillRect(0, y, W, 4);
        const tint = rng() < .56 ? "#8ddcff" : "#ffca8c";
        for (let x = 0; x < W; x += 32) {
          const lit = rng() < .34;
          g.fillStyle = lit ? tint : "#334a6a";
          g.fillRect(x + 3, y + 6, 26, 19);
          g.fillStyle = "rgba(9,17,33,.58)";
          g.fillRect(x + 3, y + 6, 26, rng() < .62 ? 4 : 11);
          g.fillRect(x + 3, y + 20, 26, 6);
          g.fillRect(x + 15, y + 6, 2, 20);
          if (lit) {
            g.fillStyle = "#fff6cd";
            g.fillRect(x + 6, y + 10, 8, 2);
          }
        }
      }
    }, own);
    winMap.wrapS = winMap.wrapT = T.RepeatWrapping;
    const towers = [
      [-26, 22, 14, 24, 12, 0x36d8e8],
      [-11, 31, 12, 17, 12, 0xa45cff],
      [10, 28, 13, 26, 14, 0xff3fa4],
      [28, 22, 14, 18, 12, 0x4aa8ff],
      [-28, -2, 12, 19, 14, 0x36d8e8],
      [-24, -18, 14, 28, 12, 0xa45cff],
      [26, -4, 14, 20, 14, 0x4aa8ff],
      [31, -25, 16, 29, 12, 0x36d8e8],
    ];
    for (const [tx, tz, tw, th, td, accent] of towers) {
      const facade = own(new T.BoxGeometry());
      const uv = facade.attributes.uv;
      const offset = Math.floor(rng()*16)/16;
      for (let i=0; i<uv.count; i++) {
        uv.setXY(i, uv.getX(i)*tw/19 + offset, uv.getY(i)*th/22);
      }
      const m = box(skyline, tx, th * 0.5 - 12, tz, tw, th, td, 0x16223c, facade);
      m.material.map = winMap;
      m.material.emissiveMap = winMap;
      m.material.emissive.setHex(0xc7dcff);
      m.material.emissiveIntensity = 0.86;
      m.material.roughness = 0.82;
      const crown = box(skyline, tx, th - 11.92, tz, tw + 0.25, 0.16, td + 0.25, accent);
      crown.material.emissive.setHex(accent);
      crown.material.emissiveIntensity = .68;
      const cap = box(skyline, tx, th - 11.18, tz, tw*.64, 1.38, td*.6, 0x101e39);
      cap.material.map = winMap;
      for (const mesh of [m, crown, cap]) mesh.userData.noShadow = true;
    }
  }

  return {
    armPivot,
    boothBeacon,
    pose(s) {
      // Barrier starts upright (+1.35 rad) and slams horizontal (0 rad) at lockdown.
      armPivot.rotation.z = -1.35 * (1 - s.barrier);
      const beaconOn = s.beacon ?? (s.t >= 20.8);
      boothBeacon.material.emissiveIntensity = beaconOn ? 0.5 + 3.0 * s.alarm : 0.75;
    },
  };
}
