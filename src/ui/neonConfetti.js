/**
 * Parse CSS color (#rgb / #rrggbb / rgb()) to [r,g,b] 0–255. Fallback: hot pink.
 * @param {string} css
 * @returns {[number, number, number]}
 */
function parseCssRgb(css) {
  if (typeof css !== "string") return [255, 43, 214];
  const hex = css.trim();
  const m3 = /^#([0-9a-f]{3})$/i.exec(hex);
  if (m3) {
    const h = m3[1];
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  const m6 = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m6) {
    const h = m6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const mRgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(hex);
  if (mRgb) {
    return [
      Math.round(Number(mRgb[1])),
      Math.round(Number(mRgb[2])),
      Math.round(Number(mRgb[3])),
    ];
  }
  return [255, 43, 214];
}

// The podium uses its shot clock. Results use their own four-second canvas.
export function createNeonConfetti(w, h, colors, random = Math.random) {
  // * Club confetti palette (gold / cyan / pink / green) — winner color is mixed in.
  const NEON_PAL = ["#fadb2e", "#33c7f5", "#f2578a", "#7aeb66"];
  const palette = [colors[0], ...NEON_PAL, ...colors.slice(1)].filter(Boolean);

  const COUNT = Math.round(Math.min(170, Math.max(100, w / 8)));
  /** @type {{ x: number, y: number, vx: number, vy: number, rot: number, vrot: number, w: number, h: number, flutter: number, phase: number, rgb: [number, number, number], glowR: number }[]} */
  const pieces = [];
  for (let i = 0; i < COUNT; i += 1) {
    // * Weight the winner's color ~40% of pieces, neon accents for the rest.
    const colorCss = random() < 0.4
      ? colors[0]
      : palette[Math.floor(random() * palette.length)];
    const rgb = parseCssRgb(colorCss);
    pieces.push({
      x: random() * w,
      y: -20 - random() * h * 0.35,
      vx: (random() - 0.5) * 120,
      vy: 80 + random() * 170,
      rot: random() * Math.PI * 2,
      vrot: (random() - 0.5) * 10,
      w: 5 + random() * 6,
      h: 8 + random() * 8,
      flutter: 1.5 + random() * 2.5,
      phase: random() * Math.PI * 2,
      rgb,
      // * Soft bloom radius (px) — larger = more Shadertoy-like glow blobs.
      glowR: 10 + random() * 16,
    });
  }

  return (ctx, { elapsed, fade }) => {
    const t = elapsed / 1000;
    // * Additive pass — soft neon glows stack like exp(-dsq) blobs in fragment shaders.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = fade;

    for (const p of pieces) {
      // Integrate drift and gravity from the initial pose, including late frames.
      const y = p.y + p.vy * t + 120 * t * t;
      if (y > h + 40 || y < -80) continue;
      const x = p.x + p.vx * t + (Math.cos(p.phase) - Math.cos(p.phase + t * 4)) * p.flutter * 5.5;

      const [r, g, b] = p.rgb;
      // * Pulse glow slightly so the field feels alive.
      const pulse = 0.75 + 0.25 * Math.sin(p.phase + elapsed * 0.008);
      const gr = p.glowR * pulse;

      // * Soft core: canvas radial gradient ≈ exp falloff (hot center → transparent).
      const grad = ctx.createRadialGradient(x, y, 0, x, y, gr);
      grad.addColorStop(0, `rgba(${r},${g},${b},${0.95 * pulse})`);
      grad.addColorStop(0.25, `rgba(${r},${g},${b},${0.45 * pulse})`);
      grad.addColorStop(0.6, `rgba(${r},${g},${b},${0.12 * pulse})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, gr, 0, Math.PI * 2);
      ctx.fill();

      // * Hard confetti chip on top of the glow (readable “paper” silhouette).
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.rot + p.vrot * t);
      const fold = 0.45 + Math.abs(Math.sin(p.phase + elapsed * 0.006)) * 0.55;
      ctx.scale(1, fold);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      // * Specular glint on the fold.
      ctx.fillStyle = `rgba(255,255,255,${0.35 * fold})`;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w * 0.35, p.h);
      ctx.restore();
    }

    ctx.restore();
  };
}
