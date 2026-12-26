import { staticTextureContext } from "../graphics/staticTextureContext.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Four backlit flight-case panels, one mipmapped sheet and one draw.
// Give each mix position its own meter shape and printed track letter.
export function buildBoothPanels(booth, distance, colors) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const g = staticTextureContext(canvas);
  const faces = [];
  for (const [index, color] of colors.entries()) {
    const ink = "#" + color.toString(16).padStart(6, "0");
    g.save();
    g.translate(0, index * 128);
    g.fillStyle = "#0b0916";
    g.fillRect(0, 0, 1024, 128);
    const wash = g.createLinearGradient(0, 0, 0, 128);
    wash.addColorStop(0, ink + "92");
    wash.addColorStop(0.38, ink + "15");
    wash.addColorStop(1, "#040313");
    g.fillStyle = wash;
    g.fillRect(0, 0, 1024, 128);
    for (const side of [-1, 1]) {
      // Die-cut handles and ports. Keep the high-contrast ink in broad groups.
      g.save();
      g.translate(512, 64);
      g.scale(side, 1);
      g.fillStyle = "#403c50";
      g.fillRect(365, -47, 136, 94);
      g.fillStyle = "#0b0810";
      g.fillRect(370, -42, 126, 85);
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i ? "#332940" : ink;
        g.fillRect(385, i * 18 - 31, 96, 7);
      }
      for (let i = 0; i < 15; i++) {
        const length = Math.round(1 + 4 * Math.abs(Math.sin(i * (index + 1) * 0.19 + index)));
        for (let j = 0; j < length; j++) {
          g.fillStyle = j === 4 ? "#ffd276" : ink;
          g.fillRect(91 + i * 17, 32 - j * 15, 12, 10);
        }
      }
      g.restore();
    }
    g.fillStyle = "#090814";
    g.beginPath();
    g.arc(512, 64, 62, 0, Math.PI * 2);
    g.fill();
    for (let j = 0; j < 2; j++) {
      g.strokeStyle = ink;
      g.lineWidth = j ? 3 : 6;
      g.beginPath();
      g.arc(512, 64, 57 - j * 9, j * 3 + 0.3, j * 3 + 5.2);
      g.stroke();
    }
    g.fillStyle = "#fff3e6";
    g.font = "900 82px Arial";
    g.textAlign = "center";
    g.fillText("ABCD"[index], 512, 93);
    g.restore();

    const angle = index * Math.PI / 2;
    const w = booth.platformWidth - 0.6;
    const face = new THREE.PlaneGeometry(w, 0.8);
    const uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, (3 - index + uv.getY(i)) / 4);
    face.rotateY(Math.PI);
    face.translate(0, booth.platformY - 0.2, distance - booth.platformDepth / 2 - 0.025);
    faces.push(face.rotateY(Math.PI / 2 - angle));
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const panels = new THREE.Mesh(mergeGeometries(faces), new THREE.MeshBasicMaterial({ map }));
  for (const face of faces) face.dispose();
  panels.name = "classicBoothPanels";
  return panels;
}
