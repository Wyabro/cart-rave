import { MathUtils } from "three";
import { ARENA_BY_ID } from "../levels/arenaCatalog.js";

const { exp } = Math;
const { smoothstep: arc } = MathUtils;
const sat = (x) => MathUtils.clamp(x, 0, 1);
const ease = (x) => 1 - (1 - sat(x)) ** 3;
const W = 1600,
  H = 900;
const pink = "#ff55de",
  ice = "#22e6ff",
  ink = "#090910",
  white = "#fbfaff";

export function createReplayOverlay(camera, arena, slots, film, { origin, air, crash }) {
  const canvas = document.createElement("canvas");
  canvas.className = "victory-overlay replay-overlay";
  canvas.width = W;
  canvas.height = H;
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  document.body.classList.add("victory-shot");
  const g = canvas.getContext("2d");
  // Keep captions at their screen edges without stretching the type when
  // the canvas fills a portrait or ultrawide display.
  function alignBand(anchorY, anchorX = 0) {
    const wide = camera.aspect / (W / H);
    const scaleX = camera.aspect < 1.1 ? 1.56 : 1;
    const scaleY = scaleX * wide;
    g.setTransform(scaleX, 0, 0, scaleY, anchorX * (1 - scaleX), anchorY * (1 - scaleY));
  }
  const { ko, points, fall } = film;
  const score = ko && points ? "+" + points + " PTS" : "";
  const headline = ko ? "KNOCKOUT" : "HARD HIT";
  const [attacker, victim] = film.slots.map((i) => (slots?.[i]?.name || "P" + (i + 1)).toUpperCase());
  const venue = (
    arena === "lastCheckout" ? "The Last Checkout" : ARENA_BY_ID[arena]?.displayName || "Cart Clash"
  ).toUpperCase();
  const draw = (s, x, y, px, color, align = "left", max = 1480, spacing = 0) => {
    g.textAlign = /** @type {CanvasTextAlign} */ (align);
    g.font = '400 ' + px + 'px "Russo One",sans-serif';
    g.fillStyle = color;
    g.letterSpacing = spacing + "px";
    g.fillText(s, x, y, max);
    g.letterSpacing = "0px";
  };
  const poly = (pts, c) => {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fillStyle = c;
    g.fill();
  };
  const block = (x, y, w, h, c, s = 0) => poly([x + s, y, x + w + s, y, x + w, y + h, x, y + h], c);
  const screen = (p) => {
    const v = p.clone().project(camera);
    return [(v.x + 1) * 800, (1 - v.y) * 450, v.z];
  };
  function lightHit(point, when, color) {
    if (when < 0 || when > 6) return;
    const [x, y, z] = screen(point);
    if (z > 1 || z < 0) return;
    const glow = (r, h, f) => {
      g.save();
      g.translate(x, y);
      g.scale(1, h / r);
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = sat(f * exp(-when * 0.96));
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
      grad.addColorStop(0, white);
      grad.addColorStop(0.11, color + "c9");
      grad.addColorStop(0.4, color + "51");
      grad.addColorStop(1, color + "00");
      g.fillStyle = grad;
      g.fillRect(-r, -r, 2 * r, 2 * r);
      g.restore();
    };
    glow(590, 17, 0.81);
    glow(270, 166, 0.72);
    glow(310, 3, 0.83);
  }
  function icon(x, y, col, size = 1) {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    for (const u of [-9, 6]) poly([u - 5, 0, u + 8, -10, u + 8, 10], col);
    g.restore();
  }
  const shade = g.createRadialGradient(800, 423, 281, 800, 423, 978);
  shade.addColorStop(0, "#01000b00");
  shade.addColorStop(0.72, "#07001c42");
  shade.addColorStop(1, "#040112a6");
  const floor = g.createLinearGradient(0, 594, 0, 900);
  floor.addColorStop(0, "#08051300");
  floor.addColorStop(1, "#040311bb");
  // Match the timer and scoreboard on every cut. Only the shot and
  // impact treatment change, so the viewer never has to hunt for the score.
  function bumper(k, t, f, angle, flashes) {
    g.save();
    alignBand(0);
    block(48, 42, 555, 66, ink, 16);
    block(48, 42, 204, 66, pink, 16);
    icon(91, 75, ink, 1.1);
    draw("REPLAY", 121, 87, 32, ink);
    draw(venue, 283, 85, 26, white, "left", 295);
    if (angle && angle !== "REPLAY") {
      alignBand(0, W);
      block(1158, 42, 378, 66, ink, 16);
      draw(angle, 1508, 85, 26, white, "right", 319, 1);
    }
    const intro = 1 - arc(t, 1.03, 1.4);
    if (intro > 0) {
      alignBand(H);
      g.globalAlpha = intro;
      block(48, 776, 795, 76, ink, 18);
      block(48, 776, 10, 76, pink, 18);
      draw(attacker, 86, 827, 36, white, "left", 308);
      draw("VS", 445, 824, 26, ice, "center");
      draw(victim, 501, 827, 36, white, "left", 309);
    }
    if (k === "b" && flashes && t > 0.25 && t < 4.41) {
      g.resetTransform();
      const color = f >= 0 ? ice : pink;
      const amount = exp(-((t - 1.51) ** 2) / 0.015) + exp(-((t - 2.53) ** 2) / 0.008);
      g.globalAlpha = 0.45 * amount;
      for (let i = 0; i < 40; i++) {
        const y = (i * 97) % 920, length = 30 + ((i * 49) % 245);
        const x = i % 2 ? 1600 : 0, sign = i % 2 ? -1 : 1;
        poly([x, y, x + sign * length, y + ((450 - y) * length) / 800, x, y + 1 + (i % 5)], i % 3 ? color : white);
      }
    }
    g.restore();
  }
  function finish(k, t) {
    const start = k === "c" ? 5.15 : k === "a" ? 4.65 : 4.45;
    const z = ease((t - start) / 0.27);
    if (!z) return;
    g.save();
    g.globalAlpha = z;
    g.fillStyle = floor;
    g.fillRect(0, 590, W, 310);
    alignBand(H, W / 2);
    g.translate(800, 784 + 24 * (1 - z));
    block(-467, -53, 912, 106, ink, 24);
    block(-467, -53, 327, 106, ice, 24);
    draw(headline, -290, 15, 42, ink, "center", 283);
    draw(attacker, -93, 15, 42, white, "left", score ? 318 : 509);
    if (score) {
      // Continue the printed KO slip on the replay's final score tab.
      block(218, -53, 227, 106, "#fff7e5", 24);
      draw(score, 344, 13, 34, ink, "center", 178);
    }
    g.restore();
  }
  function show(k, t, f, angle, flashes) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
    if (flashes) {
      lightHit(origin, f, k === "b" ? ice : pink);
      if (fall) lightHit(crash, f - fall, pink);
      if (ko) lightHit(air, f - 42, ice);
    }
    if (k === "c") {
      g.save();
      g.globalCompositeOperation = "soft-light";
      g.globalAlpha = 0.22;
      g.fillStyle = "#d2985b";
      g.fillRect(0, 0, W, H);
      g.restore();
    }
    bumper(k, t, f, angle, flashes);
    finish(k, t);
    const rise = 1 - arc(t, 0, 0.108),
      exit = arc(t, 5.88, 6);
    if (rise || exit) {
      g.save();
      g.globalAlpha = Math.max(rise, exit);
      g.fillStyle = ink;
      g.fillRect(0, 0, W, H);
      g.restore();
    }
  }

  return {
    show,
    dispose() {
      canvas.remove();
      document.body.classList.remove("victory-shot");
    },
  };
}
