import * as THREE from "three";

// The winner's foil ticket is camera-relative, so the same receipt stays in
// frame through the switch from the death camera to the podium.
function printTicket() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(2, 2);
  ctx.beginPath();
  for (let i = 0; i <= 32; i++) ctx.lineTo(i * 8, i % 2 * 8);
  for (let i = 32; i >= 0; i--) ctx.lineTo(i * 8, 512 - i % 2 * 8);
  const foil = ctx.createLinearGradient(-42, 0, 307, 480);
  foil.addColorStop(0, "#ffcc42");
  foil.addColorStop(.25, "#fff1a2");
  foil.addColorStop(.42, "#ffd040");
  foil.addColorStop(.5, "#fac135");
  foil.addColorStop(.595, "#fff8c2");
  foil.addColorStop(.7, "#ffdc45");
  foil.addColorStop(1, "#e79917");
  ctx.fillStyle = foil;
  ctx.fill();
  ctx.strokeStyle = "#904f18";
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 14, 240, 484);
  ctx.textAlign = "center";
  ctx.fillStyle = "#21162b";
  ctx.font = '52px "Road Rage", sans-serif';
  ctx.fillText("CART CLASH", 128, 64, 222);
  ctx.fillRect(15, 76, 226, 5);
  ctx.fillRect(15, 353, 226, 3);
  ctx.font = '214px "Road Rage", sans-serif';
  ctx.fillText("KO", 128, 251, 208);
  ctx.font = '52px "Road Rage", sans-serif';
  ctx.fillText("FINAL BLOW", 128, 323, 218);
  for (let x = 23, i = 0; x < 228; i++) {
    const w = 2 + (i * 19 % 7);
    ctx.fillRect(x, 386, w, 81);
    x += w + 2 + (i * 13 % 5);
  }
  ctx.font = "bold 18px monospace";
  ctx.fillText("WINNING RECEIPT", 128, 488);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

const ease = value => {
  const u = THREE.MathUtils.clamp(value, 0, 1);
  return u * u * (3 - 2 * u);
};

export function createFinalReceipt() {
  if (typeof document === "undefined") return null;
  const map = printTicket();
  if (!map) return null;
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 2, 1, 10), material);
  mesh.name = "finalBlowReceipt";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  mesh.visible = false;
  const vertices = mesh.geometry.attributes.position;

  function update(camera, t, still) {
    const k = 1 - ease((t - 2.83) / .51);
    mesh.visible = k > 0;
    if (!mesh.visible) return;
    const age = still ? 0 : t;
    const pop = still ? 1 : 1 - Math.exp(-10 * t) * Math.cos(t * 11);
    const shift = still ? 1 : ease((t - 1.28) / .68);
    const size = Math.min(1, camera.aspect / 1.35);
    const x = (-1.12 * pop - .036 * Math.sin(age * 3) + .13 * shift) * size;
    const y = -.29 + .11 * pop + .18 * Math.sin(age * 3.5) * Math.exp(-1.5 * age)
      + .28 * shift - (still ? 0 : 1.28 * (1 - k));
    const depth = 2;
    const scale = depth / camera.projectionMatrix.elements[5];
    // Once the podium appears, leave the runner-up and the title clear.
    // The reveal flash covers the change from the large in-arena ticket.
    if (camera.userData?.cinematicState?.onStage) {
      const cornerY = camera.aspect < 1 ? .24 : .61;
      mesh.position.set(-.82 * camera.aspect * scale, cornerY * scale, -depth);
      mesh.scale.setScalar(scale * Math.min(.21, .128 * camera.aspect));
    } else {
      mesh.position.set(x * scale, y * scale, -depth);
      mesh.scale.setScalar(.386 * scale * size * Math.max(.01, pop));
    }
    mesh.position.applyQuaternion(camera.quaternion).add(camera.position);
    mesh.quaternion.copy(camera.quaternion);
    mesh.rotateZ(still ? -.12 : -.2 + .56 * Math.exp(-t * 6) + .045 * Math.sin(t * 4));
    if (!still) {
      mesh.rotateY(-.13 + 1.58 * Math.exp(-9 * t) + .21 * Math.sin(t * 5));
      mesh.rotateX(.16 * Math.sin(t * 6));
    }
    material.opacity = k * (still ? ease(t / .18) : 1);
    for (let j = 0; j < vertices.count; j++) {
      const h = Math.floor(j / 2) / 10;
      vertices.setZ(j, still ? 0 : (.032 + .12 * Math.exp(-3 * t)) * Math.sin(7 * h + t * 8));
    }
    vertices.needsUpdate = true;
  }
  return { mesh, update };
}
