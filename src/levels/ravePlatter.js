import * as THREE from "three";

// One opaque pressing for the underside. The mirror-facing vinyl stays translucent.
// Unwrap the rolled lip onto the outermost texels so even a grazing fall shows
// the strobe markings. All heights are relative to the visual slab's bottom.
export function buildPlatterBack(outer, inner, labelRadius, print, low) {
  const size = low ? 512 : 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const span = outer + 1;
  const px = size / (2 * span);
  const tau = Math.PI * 2;
  g.translate(size / 2, size / 2);
  g.scale(px, px);
  const arc = (r, w, color, from = 0, to = tau) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r, from, to);
    g.stroke();
  };
  const pool = g.createRadialGradient(0, 0, 0, 0, 0, outer);
  pool.addColorStop(0, "#663166");
  pool.addColorStop(0.3, "#301835");
  pool.addColorStop(0.65, "#100d23");
  pool.addColorStop(0.92, "#271837");
  pool.addColorStop(1, "#613352");
  g.fillStyle = pool;
  g.fillRect(-span, -span, span * 2, span * 2);
  // Hairlines between tracks, pressed relief, and reflected strips of the pit lamps.
  for (let i = 0; i < 86; i++) {
    const r = 7.7 + i * 0.193;
    arc(r, i % 17 ? 0.065 : 0.16, i % 17 ? "#0805179c" : "#04030d");
    if (i % 17 === 0) arc(r + 0.12, 0.06, "#785286");
    for (let j = 0; j < 8; j++) {
      const a = j * tau / 8 + Math.sin(i * 1.7) * 0.018;
      arc(r, 0.075, j % 2 ? "#ff68c52b" : "#56cfff24", a, a + (j % 3 ? 0.12 : 0.18));
    }
  }
  arc(24.6, 0.86, "#0e091a");
  arc(24.97, 0.1, "#ae598c");
  arc(25.25, 0.15, "#f253bf");
  arc(25.7, 0.36, "#311c47");
  arc(26.7, 1.35, "#120d29");
  arc(26.23, 0.11, "#a35287");
  arc(27.09, 0.13, "#fd81e3");
  for (let i = 0; i < 96; i++) {
    const a = i * tau / 96;
    arc(24.56, 0.36, i % 12 ? "#422940" : "#97d7fc", a, a + 0.032);
    arc(26.6, 0.24, i % 4 ? "#9676a9" : "#ffadcf", a, a + 0.042);
    arc(26.88, 0.1, "#668eb9", a + 0.02, a + 0.05);
  }
  arc(7.15, 0.34, "#080415");
  arc(7.35, 0.09, "#4ceaff");
  g.drawImage(print, -labelRadius, -labelRadius, labelRadius * 2, labelRadius * 2);
  arc(inner + 0.1, 0.22, "#ffa9e6");

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const profile = [
    [inner, 0.5], [inner, -0.02], [inner + 0.18, -0.09],
    [labelRadius, -0.09], [labelRadius + 0.3, -0.025],
    [outer - 2.3, -0.025], [outer - 2.1, -0.14], [outer - 1.4, -0.14],
    [outer - 1.1, -0.06], [outer - 0.3, -0.06], [outer + 0.06, 0.08],
    [outer + 0.06, 0.48], [outer, 0.54],
  ];
  const geo = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), low ? 96 : 160);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const row = i % profile.length;
    const scale = (row < 10 ? 1 : (outer + 0.21 + (row - 10) * 0.36) / profile[row][0]) / (2 * span);
    uv.setXY(i, 0.5 + position.getX(i) * scale, 0.5 + position.getZ(i) * scale);
  }
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: 0xdec7f0 }));
  mesh.name = "classicPlatterBack";
  return mesh;
}
