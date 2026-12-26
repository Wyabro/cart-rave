import { publicUrl } from "../utils/publicUrl.js";

// Both CRTs await one decoded sheet per scene. No scene-linked GPU textures
// or images survive in a global cache. Rewinding only switches finished maps.
export function prepareSecurityFrames(kit, draw) {
  if (kit.pass === 1 || !kit.pending || typeof Image === "undefined" || !Image.prototype.decode) {
    draw(null);
    return;
  }
  if (!kit.securityFrames) {
    const atlas = new Image();
    atlas.src = publicUrl("cinematics/security-carts.webp");
    kit.securityFrames = atlas.decode().then(() => atlas, () => null);
  }
  kit.pending.push(kit.securityFrames.then(atlas => {
    if (!kit.signal.aborted) draw(atlas);
  }));
}

// Kevin and two angles on unoccupied carts. See scripts/bake-security-carts.mjs.
export function securityCart(g, atlas, view, x, floor, size) {
  g.save();
  g.translate(x, floor);
  g.scale(size, size);
  g.fillStyle = "rgba(0,12,8,.85)";
  g.beginPath();
  g.ellipse(0, -.055, .48, .076, 0, 0, 2*Math.PI);
  g.fill();
  if (atlas) {
    const side = view === 0 ? 512 : 256;
    g.drawImage(atlas, view === 0 ? 0 : 512, view === 2 ? 256 : 0, side, side, -.5, -1, 1, 1);
  } else {
    // Retain the silhouette and time clue on a failed decode.
    g.strokeStyle = g.fillStyle = "#7bffb8";
    g.lineWidth = .044;
    g.strokeRect(-.4, -.8, .8, .54);
    for (const s of [-1, 1]) {
      g.fillRect(s*.21-.12, -.63, .24, .15);
      g.beginPath(); g.arc(s*.28, -.14, .09, 0, 2*Math.PI); g.fill();
    }
  }
  g.restore();
}

/** Security still shared by Earl's basket and the evidence desk. */
export function breakRoomStill(g, W, H, atlas, clock, crt = false) {
  const x = W/2;
  g.fillStyle = "#081c14";
  g.fillRect(0, 0, W, H);
  const light = g.createRadialGradient(x, 360, 20, x, 360, W*.55);
  light.addColorStop(0, "#215940");
  light.addColorStop(1, "#0b291d");
  g.fillStyle = light;
  g.fillRect(0, 114, W, H-114);
  g.fillStyle = "#0b2c20";
  g.fillRect(0, 521, W, H-521);
  g.strokeStyle = "#164834";
  g.lineWidth = 3;
  g.beginPath();
  for (let i = -5; i <= 5; i++) {
    g.moveTo(x+i*117, 521);
    g.lineTo(x+i*250, H);
  }
  for (const y of [521,557,615]) { g.moveTo(0,y); g.lineTo(W,y); }
  g.stroke();

  // Locker bank and refrigerator flank the punch clock.
  g.strokeStyle = "#2c7954";
  g.lineWidth = 5;
  for (let i=0; i<4; i++) {
    const left = W*((crt ? .027 : .054)+i*.067);
    g.strokeRect(left, 166, W*.061, 350);
    g.fillStyle = "#2c7954";
    for (const y of [187,199,211]) g.fillRect(left+W*.012, y, W*.037, 5);
    g.fillRect(left+W*.043, 300, 8, 50);
  }
  g.strokeRect(W*.739, 166, W*.19, 350);
  g.fillRect(W*.739, 256, W*.19, 5);
  g.fillRect(W*.757, 283, 10, 82);
  g.fillStyle = "#04190f";
  g.fillRect(x-227, 137, 454, 150);
  g.fillStyle = "#b8ffd4";
  g.textAlign = "center";
  if (crt) {
    g.font = "900 41px monospace";
    g.fillText("BREAK START 8:00", x, 185);
  }
  g.font = crt ? "900 83px monospace" : "900 127px monospace";
  g.fillText(clock, x, crt ? 267 : 256);
  securityCart(g, atlas, 0, x, H-129, H-427);
}

export function recording(g, W, H, camera, stamp) {
  g.fillStyle = "rgba(70,255,165,.07)";
  for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
  g.fillStyle = "#ff4433";
  g.beginPath(); g.arc(64, 62, 17, 0, Math.PI*2); g.fill();
  g.fillStyle = "#c9ffe2";
  g.font = "900 44px monospace";
  g.textAlign = "left";
  g.fillText("REC  " + camera, 98, 77);
  g.textAlign = "right";
  g.fillText(stamp, W-54, 77);
}

export function breakRoomRecording(g, W, H, atlas, clock, crt = false) {
  breakRoomStill(g, W, H, atlas, clock, crt);
  recording(g, W, H, "CAM-04  BREAK ROOM", crt ? "" : clock);
  g.fillStyle = "#ff5a47";
  g.fillRect(54, H-108, W-108, 78);
  g.fillStyle = "#fff6e0";
  g.textAlign = "center";
  g.font = "900 50px Arial, sans-serif";
  g.fillText(clock.endsWith("8:16") ? "UNAUTHORIZED BREAK  +01:00" : "BREAK IN PROGRESS", W/2, H-53, W-160);
}
