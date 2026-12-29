import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createGaryPeel } from "../modes/garyPeel.js";
import { lettering } from "./produceProps.js";
import { produceHardware } from "./dennisProps.js";
import { makeRng } from "./nightShiftCityPlan.js";

function makeCanvas(w, h, draw, own) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) draw(ctx, w, h);
  return lettering(c, own);
}

/** Tamper-evident amber/black forensic seal strip texture across the pouch top. */
function tamperSealMap(own) {
  return makeCanvas(1024, 128, (g, W, H) => {
    g.fillStyle = "#c89024";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#171a20";
    g.fillRect(0, 0, W, 16);
    g.fillRect(0, H - 16, W, 16);
    for (let x = 24; x < W - 24; x += 260) {
      g.fillStyle = "#171a20";
      g.beginPath();
      g.moveTo(x, 22);
      g.lineTo(x + 28, 22);
      g.lineTo(x + 12, H - 22);
      g.lineTo(x - 16, H - 22);
      g.closePath();
      g.fill();
    }
    g.fillStyle = "#14181e";
    g.font = "900 44px monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("EVIDENCE SEAL  //  TAMPER EVIDENT", W / 2, H / 2 + 2);
  }, own);
}

/** Realistic small-typography archival forensic evidence tag on the containment pouch. */
function evidenceTagMap(own) {
  return makeCanvas(1024, 256, (g, W, H) => {
    g.fillStyle = "#e6e2d5";
    g.fillRect(0, 0, W, H);

    // Subtle paper fiber noise.
    const rng = makeRng(816);
    for (let i = 0; i < 650; i++) {
      g.fillStyle = i % 2 ? "rgba(30, 36, 44, 0.045)" : "rgba(255, 255, 255, 0.08)";
      g.fillRect(rng() * W, rng() * H, 2 + rng() * 6, 1 + rng() * 2);
    }

    // Hairline archival form rules.
    g.strokeStyle = "#26303d";
    g.lineWidth = 4;
    g.strokeRect(12, 12, W - 24, H - 24);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(12, 78);
    g.lineTo(W - 12, 78);
    g.moveTo(12, 178);
    g.lineTo(W - 220, 178);
    g.moveTo(W - 220, 78);
    g.lineTo(W - 220, H - 12);
    g.stroke();

    // Header band.
    g.fillStyle = "#1b2430";
    g.fillRect(14, 14, W - 28, 62);
    g.fillStyle = "#e8e3d4";
    g.font = "700 28px monospace";
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillText("CHAIN OF CUSTODY  //  OVERNIGHT LOSS PREVENTION", 34, 46);

    // Main forensic identifier line (clean, restrained typography — zero cartoon font).
    g.fillStyle = "#141c26";
    g.font = "900 34px monospace";
    g.fillText("EVIDENCE TAG #0816 // EXHIBIT B // DO NOT DISTURB", 34, 128, W - 275);

    // Metadata footer line.
    g.fillStyle = "#3c4756";
    g.font = "700 22px monospace";
    g.fillText("CASE: CC-0816    LOC: ROOF SECTOR 4    SEALED: 08:16", 34, 212);

    // Compact custody barcode block on right.
    g.fillStyle = "#141c26";
    let bx = W - 198;
    for (let i = 0; i < 28; i++) {
      const bw = i % 4 === 0 ? 4 : i % 3 === 0 ? 3 : 1.8;
      g.fillRect(bx, 98, bw, 94);
      bx += bw + (i % 2 ? 3.5 : 2.2);
    }
    g.font = "700 18px monospace";
    g.textAlign = "center";
    g.fillText("0816-B-S4", W - 116, 218);
  }, own);
}

/** Subtle frosted polymer micro-crease map for the translucent evidence containment pouch. */
function pouchFrostMap(own) {
  return makeCanvas(256, 256, (g, W, H) => {
    const rng = makeRng(2099);
    g.fillStyle = "#dbeeff";
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 42; i++) {
      g.strokeStyle = i % 2 ? "rgba(255, 255, 255, 0.26)" : "rgba(130, 165, 195, 0.16)";
      g.lineWidth = 1 + rng() * 2;
      g.beginPath();
      const x = rng() * W;
      const y = rng() * H;
      g.moveTo(x, y);
      g.lineTo(x + (rng() - 0.5) * 90, y + (rng() - 0.5) * 90);
      g.stroke();
    }
  }, own);
}

export function buildCineLockdownProps(kit) {
  const { world, own, group } = kit;
  const hw = produceHardware(kit);
  const { pad, disc, pipe, pin, steel, ink, brass } = hw;

  // ── 1. Forensic Exhibit B Stand (`evidence`) at (0.0, 0, -1.15) ────────────
  // Stand base sits at local z = -0.16 behind the suspended pouch so the peel & pouch
  // hang dead-center at world (0.0, 1.41, -1.15) for the 22.5° macro telephoto shot.
  const evidence = group(world, -.15, 0, -.83);
  evidence.name = "ForensicExhibitB";

  const mastX = 0;
  const mastZ = -0.16;
  // Heavy dark cast-iron 3-legged tripod base.
  const castIron = 0x1b2028;
  const hub = disc(evidence, 0.24, 0.048, 0.12, castIron);
  hub.position.set(mastX, 0.24, mastZ);
  hub.material.metalness = 0.68;
  hub.material.roughness = 0.56;

  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const fx = mastX + Math.cos(a) * 0.34;
    const fz = mastZ + Math.sin(a) * 0.34;
    pipe(evidence, [[mastX, 0.25, mastZ], [fx, 0.03, fz]], 0.017, castIron);
    const foot = disc(evidence, 0.014, 0.034, 0.028, ink);
    foot.position.set(fx, 0.014, fz);
    // Stabilizer spreader struts from lower center collar.
    pipe(evidence, [[mastX, 0.09, mastZ], [(mastX + fx) * 0.55, 0.11, (mastZ + fz) * 0.55]], 0.009, steel);
  }

  // Telescoping brushed-steel forensic pole (total height 1.82 m).
  const lowerPole = disc(evidence, 0.62, 0.021, 1.06, steel);
  lowerPole.position.set(mastX, 0.62, mastZ);
  const lockCollar = disc(evidence, 1.15, 0.03, 0.065, ink);
  lockCollar.position.set(mastX, 1.15, mastZ);
  const upperPole = disc(evidence, 1.49, 0.015, 0.68, steel);
  upperPole.position.set(mastX, 1.49, mastZ);

  // Precision boom knuckle + thumbscrew + cantilevered crossbar extending over world (0, 1.82, -1.15).
  pad(evidence, mastX, 1.82, mastZ, 0.065, 0.072, 0.072, 0.014, ink);
  pin(evidence, mastX + 0.045, 1.82, mastZ, 0.016, 0.032, brass, "x");
  pipe(evidence, [[mastX, 1.82, mastZ], [0, 1.82, 0.02]], 0.014, steel);
  // Horizontal precision crossbar + twin alligator clamp jaws.
  pad(evidence, 0, 1.815, 0, 0.68, 0.022, 0.024, 0.006, steel);
  for (const cx of [-0.26, 0.26]) {
    pad(evidence, cx, 1.79, 0, 0.038, 0.056, 0.036, 0.006, ink);
    pad(evidence, cx, 1.77, 0, 0.024, 0.032, 0.048, 0.004, steel);
  }

  // Suspended backlit translucent evidence containment pouch (centered at world y = 1.41 m).
  const pouchPivot = group(evidence, 0, 1.8, 0);
  pouchPivot.name = "ExhibitBPouch";

  const peel = createGaryPeel();
  own(peel.geometry);
  own(peel.material);
  peel.scale.setScalar(0.27);
  // Tilted nearly vertical inside the 0.84 x 0.78 x 0.24 pouch so all 4 strips + stalk
  // sit cleanly inside the frosted envelope with zero poke-through.
  peel.position.set(0.01, -0.39, -0.115);
  peel.rotation.set(1.28, 0.26, -0.05);
  pouchPivot.add(peel);

  const frostTex = pouchFrostMap(own);
  const pouchMat = own(new T.MeshPhysicalMaterial({
    color: 0xdbeeff,
    map: frostTex,
    transparent: true,
    opacity: 0.34,
    roughness: 0.18,
    metalness: 0.05,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    depthWrite: false,
  }));
  const pouchMesh = new T.Mesh(
    own(new RoundedBoxGeometry(0.84, 0.78, 0.24, 3, 0.055)),
    pouchMat,
  );
  pouchMesh.position.set(0, -0.39, 0);
  pouchMesh.userData.noShadow = true;
  pouchPivot.add(pouchMesh);

  // Welded polymer seam ribs along sides & bottom.
  const seamMat = own(new T.MeshStandardMaterial({
    color: 0xa4bed2,
    transparent: true,
    emissive: 0x97cfff, emissiveIntensity: .86, opacity: .78,
    roughness: 0.28,
    metalness: 0.08,
    depthWrite: false,
  }));
  for (const side of [-1, 1]) {
    const seam = new T.Mesh(own(new T.BoxGeometry(0.018, 0.76, 0.02)), seamMat);
    seam.position.set(side * 0.416, -0.39, 0.04);
    seam.userData.noShadow = true;
    pouchPivot.add(seam);
  }
  const bottomSeam = new T.Mesh(own(new T.BoxGeometry(0.84, 0.02, 0.02)), seamMat);
  bottomSeam.position.set(0, -0.776, 0.04);
  bottomSeam.userData.noShadow = true;
  pouchPivot.add(bottomSeam);

  // Top tamper-evident amber/steel security seal strip.
  const sealGeo = own(new RoundedBoxGeometry(0.86, 0.072, 0.044, 2, 0.008));
  const sealMat = own(new T.MeshStandardMaterial({
    color: 0xffffff,
    map: tamperSealMap(own),
    roughness: 0.42,
    metalness: 0.18,
  }));
  const sealBar = new T.Mesh(sealGeo, sealMat);
  sealBar.position.set(0, -0.028, 0);
  pouchPivot.add(sealBar);

  // Institutional small-type forensic evidence tag on front & back of lower pouch.
  const tagTex = evidenceTagMap(own);
  const tagMat = own(new T.MeshStandardMaterial({
    color: 0xffffff,
    map: tagTex,
    roughness: 0.72,
    metalness: 0.02,
  }));
  const tagGeo = own(new T.PlaneGeometry(0.68, 0.155));
  const frontTag = new T.Mesh(tagGeo, tagMat);
  frontTag.position.set(0, -0.685, 0.124);
  frontTag.userData.noShadow = true;
  pouchPivot.add(frontTag);

  const backTag = new T.Mesh(tagGeo, tagMat);
  backTag.position.set(0, -0.685, -0.124);
  backTag.rotation.y = Math.PI;
  backTag.userData.noShadow = true;
  pouchPivot.add(backTag);
  return pouchPivot;
}
