import { MathUtils } from "three";

const GOLD = "#ffdc51";
const FOIL = [GOLD, "#ff2bd6", "#57f6ff", "#ffffff", "#ffac37"];
const { smoothstep, clamp } = MathUtils;

// Use a private seed. Cosmetic particles must never consume gameplay randomness.
function particles() {
  let seed = 4704;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: 430 }, () => Array.from({ length: 6 }, random));
}
const samples = particles();

function confetti(ctx, elapsed) {
  const { sin, abs, exp } = Math;
  for (let i = 0; i < 198; i++) {
    const [a, b, d, e, u, j] = samples[i];
    const t = elapsed - .075 - u * .94;
    if (t < 0) continue;
    const x = (i % 2 ? -1 : 1) * (875 - (120 + e * 750) * (1 - exp(-2.3 * t))) + 800 + 42 * sin(4 * t + a * 9);
    const y = 910 - t * (780 + 920 * b) + 470 * t * t + 46 * sin(4 * t + d * 10);
    if (y > 940 || y < -70) continue;
    const k = .24 + 1.25 * j ** 3;
    ctx.save();
    ctx.globalAlpha *= x > 525 && x < 1270 && y > 180 && y < 720 ? .58 : .95;
    ctx.translate(x, y);
    ctx.rotate(3 * b + t * (e - .5) * 13);
    ctx.scale(k, k * (.24 + .76 * abs(sin(j * 21 + t * 7))));
    ctx.fillStyle = FOIL[i % FOIL.length];
    ctx.fillRect(-4, -8, 8, 16);
    ctx.fillStyle = "#ffffffa6";
    ctx.fillRect(-4, -8, 4, 10);
    ctx.restore();
  }
}

function fountain(ctx, x, elapsed) {
  ctx.save();
  ctx.translate(x, 725);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 130);
  glow.addColorStop(0, "#ff9831d0");
  glow.addColorStop(.32, "#ff983155");
  glow.addColorStop(1, "#ff983100");
  ctx.fillStyle = glow;
  ctx.fillRect(-130, -130, 260, 260);
  const alpha = ctx.globalAlpha;
  for (const [a, b, c, d, e, j] of samples) {
    const t = elapsed - a * 1.68;
    if (t < 0 || t > .88) continue;
    const u = (b - .5) * 580, v = (470 + 1300 * c) * .76;
    const y = (1050 * t - v) * t;
    if (y > 2) continue;
    const prev = Math.max(0, t - .006 - .023 * d);
    ctx.globalAlpha = alpha * clamp((.87 - t) * 1.4, 0, 1) * (.3 + .7 * d);
    ctx.beginPath();
    ctx.moveTo(u * t, y);
    ctx.lineTo(u * prev, (1050 * prev - v) * prev);
    ctx.lineWidth = 4 + e * 6;
    ctx.strokeStyle = "#ff6c142d";
    ctx.stroke();
    ctx.lineWidth = 1 + e * 3;
    ctx.strokeStyle = "#ffbf63";
    ctx.stroke();
    if (j > .77) {
      ctx.fillStyle = "#fff8a8";
      ctx.fillRect(u * t - 5, y - 1, 10, 2);
      ctx.fillRect(u * t - 1, y - 5, 2, 10);
    }
  }
  ctx.restore();
}

function title(ctx, headline, ribbon, enter, aspect) {
  const ratio = (16 / 9) / aspect;
  const width = Math.min(1.68, ratio);
  const height = width / ratio;
  ctx.save();
  ctx.translate(800, 126 + (1 - height) * 190 - 115 * (1 - enter));
  ctx.scale(width, height);
  ctx.textAlign = "center";
  // Fit long player names without changing the width of individual letters.
  ctx.font = '104px "Russo One", sans-serif';
  const size = Math.min(104, 104 * 990 / Math.max(1, ctx.measureText(headline).width));
  ctx.font = size + 'px "Russo One", sans-serif';
  ctx.fillStyle = "#fbfaff";
  ctx.fillText(headline, 0, size * .36 - 20);
  ctx.font = '31px "Russo One", sans-serif';
  const half = ctx.measureText(ribbon).width / 2 + 34;
  ctx.transform(1, 0, -.18, 1, 12, 0);
  ctx.fillStyle = "#090910";
  ctx.fillRect(-half, 46, half * 2, 58);
  ctx.fillStyle = "#ff55de";
  ctx.fillRect(-half, 46, 10, 58);
  ctx.transform(1, 0, .18, 1, -12, 0);
  ctx.fillStyle = "#22e6ff";
  ctx.fillText(ribbon, 0, 86);
  ctx.restore();
}

export function createVictoryOverlay() {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  canvas.className = "victory-overlay";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  document.body.classList.add("victory-shot");

  function show(t, headline, ribbon, still, flashes, celebrate) {
    const scale = Math.min(1, 1920 / window.innerWidth, 1200 / window.innerHeight);
    const w = Math.round(window.innerWidth * scale), h = Math.round(window.innerHeight * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(w / 1600, 0, 0, h / 900, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, 1600, 900);
    if (headline) {
      const fade = 1 - smoothstep(t, 2.75, 3);
      ctx.globalAlpha = fade;
      const shade = ctx.createRadialGradient(850, 450, 295, 850, 450, 970);
      shade.addColorStop(0, "#01011100");
      shade.addColorStop(1, "#03010f8f");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 1600, 900);
      ctx.globalAlpha *= still ? 1 : smoothstep(t, .71, 1.85);
      const wash = ctx.createLinearGradient(0, 0, 0, 350);
      wash.addColorStop(0, "#0a021af5");
      wash.addColorStop(1, "#0a031900");
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, 1600, 350);
      const enter = still ? 1 : 1 - (1 - clamp((t - 1.27) / .49, 0, 1)) ** 3;
      ctx.globalAlpha = fade * (still ? smoothstep(t, 0, .25) : enter);
      title(ctx, headline, ribbon, enter, w / h);
      if (celebrate && !still) {
        ctx.globalAlpha = fade;
        if (flashes && t > 1.42) {
          fountain(ctx, 40, t - 1.42);
          fountain(ctx, 1560, t - 1.42);
        }
        if (t > 1.12) confetti(ctx, t - 1.12);
      }
    }
    if (!still && t > .19 && t < .54) {
      ctx.globalAlpha = (t < .33 ? smoothstep(t, .19, .33) : 1 - (t - .33) / .21) * .95;
      ctx.fillStyle = flashes ? "#fff9e4" : "#100c1e";
      ctx.fillRect(0, 0, 1600, 900);
    }
  }
  function dispose() {
    canvas.remove();
    document.body.classList.remove("victory-shot");
  }
  return { show, dispose };
}
