import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// All maps are baked at round start. Keep the ink and the wear identical on rematch.
function paint(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function wear(c, w, h, count) {
  let seed = 127;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < count; i++) {
    c.fillStyle = rand() > .45 ? "#4c270f26" : "#fffbeb45";
    c.fillRect(rand() * w, rand() * h, i % 31 ? 1.5 : 9, rand() * 2 + .4);
  }
}

function barcode(c, x, y, height) {
  for (const width of [6, 3, 11, 4, 9, 3, 4, 13, 5, 8, 4, 12, 3, 5, 9, 5, 3, 7, 5]) {
    c.fillRect(x, y, width, height);
    x += width + 5;
  }
}

// The luminous seam, not the outer light spill, is the four-metre bank line.
export const SCANNER_RIM = 300;
export function scannerMap() {
  return paint(768, 768, c => {
    c.translate(384, 384);
    const halo = c.createRadialGradient(0, 0, 0, 0, 0, 384);
    /** @type {[number, string][]} */
    const glow = [[0, "#06382fc2"], [212, "#024831ba"], [263, "#21ce5870"],
      [286, "#4bfb5e88"], [300, "#87ff68ff"], [312, "#36ff4288"], [351, "#34ff5b13"], [384, "#34ff5b00"]];
    for (const [r, color] of glow) {
      halo.addColorStop(r / 384, color);
    }
    c.fillStyle = halo;
    c.fillRect(-384, -384, 768, 768);
    function arc(r, w, color, a = 0, b = Math.PI * 2) {
      c.beginPath();
      c.arc(0, 0, r, a, b);
      c.strokeStyle = color;
      c.lineWidth = w;
      c.stroke();
    }
    arc(264, 43, "#062c2bea");
    arc(240, 3, "#9dff9790");
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      arc(264, 30, "#289356", .013, .51);
      arc(264, 23, "#104531", .018, .505);
      arc(278, 4, "#ceff87", .04, .48);
      for (const offset of [-36, 0, 36]) {
        c.strokeStyle = "#d5ff97";
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(offset - 14, -271);
        c.lineTo(offset, -254);
        c.lineTo(offset + 14, -271);
        c.stroke();
      }
      arc(323, 6, "#acff68", .08, .43);
    }
    c.shadowColor = "#64ff2e";
    c.shadowBlur = 22;
    arc(SCANNER_RIM, 17, "#87ff43");
    arc(SCANNER_RIM, 7, "#f1ffd9");
    c.shadowBlur = 0;
    // Brushed metal scanner bezel and dark glass. The sweep runs over this panel.
    /** @type {[number, string][]} */
    const bezel = [[14, "#061f1e"], [9, "#9ae095"], [5, "#21795a"], [0, "#052827"]];
    for (const [d, ink] of bezel) {
      c.fillStyle = ink;
      c.beginPath();
      c.roundRect(-137 - d, -90 - d, 274 + d * 2, 180 + d * 2, 18 + d);
      c.fill();
    }
    c.fillStyle = "#cbff9b";
    barcode(c, -107, -53, 106);
    c.globalAlpha = .38;
    c.translate(-138, -90);
    wear(c, 276, 180, 1800);
  });
}

export function checkoutSign(label = "CHECKOUT", warning = false) {
  return paint(640, 224, c => {
    /** @type {[number, string][]} */
    const edges = [[0, "#06142a"], [8, "#f9ffe7"], [14, "#95ff44"], [24, "#091b20"]];
    for (const [pad, ink] of edges) {
      c.fillStyle = ink;
      c.beginPath();
      c.roundRect(5 + pad, 4 + pad, 630 - pad * 2, 151 - pad * 2, 31 - pad * .7);
      c.fill();
    }
    c.fillStyle = "#a1ff48";
    c.font = "italic 1000 85px Arial, sans-serif";
    c.textAlign = "center";
    if (warning) c.fillStyle = "#ff725c";
    c.fillText(label, 316, 109, 526);
    c.fillStyle = "#caff71";
    for (let i = 0; i < 2; i++) {
      const y = 141 + i * 29;
      c.beginPath();
      c.moveTo(260, y);
      c.lineTo(320, y + 24);
      c.lineTo(380, y);
      c.lineTo(380, y + 21);
      c.lineTo(320, y + 46);
      c.lineTo(260, y + 21);
      c.fill();
    }
  });
}

// A shelf price sticker for a bag knocked out of a rival's cart.
export function priceTag(points) {
  return paint(256, 180, c => {
    /** @type {[number, string][]} */
    const edges = [[0, "#131121"], [9, "#fff6d8"], [17, "#ff547c"]];
    for (const [pad, ink] of edges) {
      c.fillStyle = ink;
      c.beginPath();
      c.roundRect(6 + pad, 6 + pad, 244 - pad * 2, 168 - pad * 2, 30 - pad);
      c.fill();
    }
    c.fillStyle = "#ffffff";
    c.font = "italic 1000 118px Arial, sans-serif";
    c.textAlign = "center";
    c.fillText("+" + points, 122, 132, 200);
  });
}

export function pickupMap() {
  return paint(256, 256, c => {
    const pool = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [r, ink] of [[0,"#000000a8"],[.45,"#00000078"],[.67,"#ffffff16"],[.78,"#ffffff6b"],[1,"#ffffff00"]]) {
      pool.addColorStop(r, ink);
    }
    c.fillStyle = pool;
    c.fillRect(0, 0, 256, 256);
    c.translate(128, 128);
    c.strokeStyle = "#ffffff";
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.lineWidth = 7;
      c.beginPath();
      c.arc(0, 0, 96, .06, 1.51);
      c.stroke();
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 0, 108, .32, 1.25);
      c.stroke();
    }
  });
}

export function bagPaper() {
  // The right quarter supplies the gussets, folded rim, handles and inside.
  return paint(512, 384, c => {
    const paper = c.createLinearGradient(0, 0, 0, 384);
    for (const [y, ink] of [[0,"#fff0a3"],[.12,"#ffcb52"],[.55,"#ffad21"],[.94,"#d87311"],[1,"#964117"]]) {
      paper.addColorStop(y, ink);
    }
    c.fillStyle = paper;
    c.fillRect(0, 0, 512, 384);
    // The narrow panels face the driver for half of each rotation.
    c.fillStyle = "#eb8c1c";
    c.fillRect(384, 0, 88, 384);
    c.fillStyle = "#ffcb46";
    c.fillRect(385, 0, 39, 384);
    c.fillStyle = "#fff1ac";
    c.fillRect(386, 284, 78, 19);
    c.fillRect(386, 326, 78, 8);
    c.save();
    c.translate(424, 162);
    c.scale(.32, 1);
    c.fillStyle = "#772238";
    c.beginPath();
    c.arc(0, 0, 93, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#ffeb92";
    c.beginPath();
    for (const [x, y] of [[6,-75],[-49,11],[-5,11],[-23,76],[50,-15],[9,-15],[32,-75]]) c.lineTo(x, y);
    c.fill();
    c.restore();
    c.fillStyle = "#542219";
    c.fillRect(472, 0, 16, 384);
    c.fillStyle = "#ffe690";
    c.fillRect(488, 0, 24, 384);
    c.fillStyle = "#fa4326";
    c.fillRect(0, 292, 384, 47);
    c.fillStyle = "#ffe577";
    for (let x = -30; x < 384; x += 58) {
      c.beginPath();
      c.moveTo(x, 338);
      c.lineTo(x + 26, 294);
      c.lineTo(x + 40, 294);
      c.lineTo(x + 14, 338);
      c.fill();
    }
    for (const x of [11, 35, 341, 367]) {
      c.fillStyle = "#7b320422";
      c.fillRect(x, 0, 6, 384);
      c.fillStyle = "#fff7cb52";
      c.fillRect(x + 6, 0, 3, 384);
    }
    c.save();
    c.translate(191, 168);
    c.rotate(-.09);
    c.fillStyle = "#4b1726";
    c.beginPath();
    c.roundRect(-125, -93, 250, 193, 19);
    c.fill();
    c.fillStyle = "#fff5cf";
    c.beginPath();
    c.roundRect(-119, -87, 238, 174, 15);
    c.fill();
    c.fillStyle = "#341636";
    c.font = "italic 1000 79px Arial, sans-serif";
    c.textAlign = "center";
    c.fillText("RUSH", -3, -11, 206);
    barcode(c, -106, 3, 60);
    c.restore();
    wear(c, 512, 384, 29000);
  });
}

// A single folded sack mesh. A dark interior separates the groceries from the lip.
export function bagGeometry() {
  const parts = [];
  function part(geo, u, width = 0) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, u + uv.getX(i) * width);
    parts.push(geo);
  }
  for (const side of [1, -1]) {
    const face = new THREE.PlaneGeometry(1.38, 1, 6, 1);
    const v = face.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i);
      v.setXYZ(i, x * (v.getY(i) < 0 ? .9 : 1), v.getY(i), .464 - Math.abs(x) * .04);
    }
    face.computeVertexNormals();
    part(face.rotateY(side < 0 ? Math.PI : 0), .003, .741);
    const gusset = new THREE.PlaneGeometry(.89, 1, 2, 1);
    const p = gusset.attributes.position;
    for (let i = 0; i < p.count; i++) {
      p.setZ(i, (p.getY(i) < 0 ? .62 : .69) - (i % 3 === 1 ? .1 : 0));
    }
    gusset.computeVertexNormals();
    part(gusset.rotateY(side * Math.PI / 2), .755, .15);
    part(new THREE.BoxGeometry(1.43, .1, .065).translate(0, .492, side * .454), .965, .03);
    part(new THREE.BoxGeometry(.063, .1, .89).translate(side * .685, .492, 0), .965, .03);
    part(new THREE.TorusGeometry(.31, .039, 5, 16, Math.PI).translate(0, .445, side * .49), .937);
  }
  part(new THREE.BoxGeometry(1.24, .046, .89).translate(0, -.49, 0), .755);
  part(new THREE.BoxGeometry(1.28, .055, .86).translate(0, .375, 0), .937);
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

export function goldenPineapple() {
  const fruit = new THREE.Group();
  fruit.name = "Golden pineapple";
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(.81, 1),
    new THREE.MeshStandardMaterial({ color: 0xffb017, emissive: 0xb94800, metalness: .45, roughness: .3, flatShading: true }));
  body.scale.y = 1.24;
  const rind = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry, 1),
    new THREE.LineBasicMaterial({ color: 0xffec79, toneMapped: false }));
  body.add(rind);
  const leaves = [];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const leaf = new THREE.ConeGeometry(.21, i % 2 ? 1 : 1.36, 4);
    leaf.rotateZ(i % 2 ? .76 : .35).translate(-.25, 1.12, 0).rotateY(a);
    leaves.push(leaf);
  }
  const crown = new THREE.Mesh(mergeGeometries(leaves),
    new THREE.MeshStandardMaterial({ color: 0xbfff45, emissive: 0x487600, flatShading: true }));
  fruit.add(body, crown);
  return fruit;
}
