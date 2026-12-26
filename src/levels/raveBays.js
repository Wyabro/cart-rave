import { staticTextureContext } from "../graphics/staticTextureContext.js";
import * as THREE from "three";

// One wrap covers two bays between the I-beams. Keep the lights, shadowed
// recesses and their spill on the existing metal wall's emissive channel.
export function buildServiceBays(top, depth, radius, low) {
  // Re-project the cabinet parts of the same map onto shallow bevels.
  // Cabinet backs reach past the curved wall, fronts clear the fall path.
  const positions = [], colors = [], uvs = [], indices = [];
  function cabinet(x, y, w, h, recess) {
    for (let sector = 0; sector < 8; sector++) {
      const first = positions.length / 3;
      const ring = (border, r, gain) => {
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const u = (x + sx * (w / 2 + border)) / 512;
          const v = (y + sy * (h / 2 + border)) / 1024;
          const a = (sector + u) * Math.PI / 4;
          positions.push(r * Math.sin(a), depth * (0.5 - v), r * Math.cos(a));
          uvs.push((sector + u) / 8, 1 - v);
          const light = gain * (sy < 0 ? 1.22 : 0.78);
          colors.push(light, light, light);
        }
      };
      ring(3, radius + 0.5, 0.13);
      ring(2, radius - recess + 0.07, 0.42);
      ring(0, radius - recess, 1.1);
      for (let j = 0; j < 8; j++) {
        const a = first + j;
        const b = j % 4 === 3 ? a - 3 : a + 1;
        indices.push(a, b, b+4, a, b+4, a+4);
      }
      indices.push(first+8, first+9, first+10, first+8, first+10, first+11);
    }
  }
  const bay = document.createElement("canvas");
  const scale = low ? 1 : 2;
  bay.width = 512 * scale;
  bay.height = 1024 * scale;
  const g = staticTextureContext(bay);
  g.scale(scale, scale);
  const rect = (color, x, y, w, h) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const circle = (color, x, y, r) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  rect("#000", 0, 0, 512, 1024);
  const ys = [-5.5, -11, -18, -27, -38];
  for (const [row, height] of ys.entries()) {
    const y = (top - height) / depth * 1024 + 10;
    for (let i = 0; i < 4; i++) {
      const cool = (i < 2) !== (row % 2 === 0);
      const ice = cool ? "#78edff" : "#ff85cc";
      const rim = cool ? "#458fb4" : "#ae518e";
      const slot = (i + row) % 4;
      g.save();
      g.translate(64 + i * 128, y);
      const wash = g.createRadialGradient(0, 2, 0, 0, 2, 69);
      wash.addColorStop(0, cool ? "#428ad5" : "#c445a1");
      wash.addColorStop(0.55, cool ? "#143056" : "#50143f");
      wash.addColorStop(1, "#000");
      rect(wash, -64, -7, 128, 78);
      const bulbs = [5, 3, 7, 4][slot];
      const half = bulbs * 4;
      rect("#060416", -half-4, -5, half*2+8, 13);
      rect(rim, -half-3, -5, half*2+6, 1);
      for (let j = 0; j < bulbs; j++) {
        rect(ice, j * 8 - half + 1, -2, 6, 5);
        rect("#fffbfa", j * 8 - half + 1, -2, 6, 1);
      }
      if (row < 3 && slot !== 3) {
        const w = [92, 58, 104][slot];
        const h = row === 0 ? 48 : 58;
        if (row < 2) cabinet(64 + i * 128, y + 14 + h / 2, w + 4, h + 2, [0.44, 0.32, 0.19][slot]);
        rect("#151022", -w/2-3, 13, w+6, h+2);
        rect(rim, -w/2-2, 13, w+4, 1.5);
        rect("#060615", -w/2, 16, w, h-3);
        for (const side of [-1, 1]) {
          rect("#504262", side*w/2-1, 15, 2, h-3);
          rect("#ad9cb2", side*w/2-1, 17, 2, 2);
          rect("#77658b", side*w/2-1, h+7, 2, 2);
        }
        if (slot === 0) {
          // Wall subs. Roll the rims like the cones beside the stage.
          for (const side of [-1, 1]) {
            const x = side * 22, cy = 15 + h/2;
            circle("#4b4059", x, cy, 20);
            circle("#110b21", x, cy, 18);
            circle(rim, x, cy, 16);
            circle("#262039", x, cy + 0.8, 15);
            circle("#09071d", x, cy + 1, 13);
            circle("#564366", x, cy, 6);
            circle("#19152c", x, cy + 1, 5);
          }
        } else if (slot === 1) {
          // Amplifier rack with paired VU ladders and uneven signal levels.
          for (let j = 0; j < 4; j++) {
            const v = j * (h - 5)/4 + 18;
            rect("#282039", -26, v, 52, 8);
            for (let k = 0; k < 4; k++) rect("#0a081a", -24 + k * 4, v+1, 2, 6);
            for (let k = 0; k < 6 - ((j * 3 + row) % 4); k++) rect(k === 5 ? "#ffcd72" : rim, -4 + k * 3, v+3, 2, 2);
            circle(ice, 21, v+4, 1.5);
          }
        } else {
          // Split intake with angled blades and a dark centre mullion.
          for (let j = 0; j < 7; j++) {
            const v = 18 + j * (h-6) / 7;
            rect("#241c37", -49, v, 98, 3);
            rect(j < 2 ? rim : "#51405f", -49, v, 98, 1);
          }
          rect("#130d23", -3, 16, 6, h-4);
        }
      }
      g.restore();
    }
    if (row > 0) rect("rgba(0,0,0," + (1 - Math.pow(0.64, row)) + ")", 0, y - 7, 512, 84);
  }
  const map = new THREE.CanvasTexture(bay);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 8;
  map.anisotropy = 4;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const cabinets = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false }));
  cabinets.name = "classicPitCabinets";
  return { map, cabinets };
}
