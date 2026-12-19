import { MathUtils } from "three";
import { ARENA_BY_ID } from "../levels/arenaCatalog.js";

const { exp } = Math;
const { smoothstep: arc } = MathUtils;
const sat = (x) => MathUtils.clamp(x, 0, 1);
const ease = (x) => 1 - (1 - sat(x)) ** 3;
const W = 1600,
  H = 900;
const pink = "#ff38b0",
  ice = "#72faff",
  gold = "#ffde54",
  ink = "#0b0617",
  white = "#fcfaf0";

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
  function alignBand(anchorY) {
    const scale = MathUtils.clamp(camera.aspect / (W / H), 0.48, 1.65);
    g.setTransform(1, 0, 0, scale, 0, anchorY * (1 - scale));
  }
  const { ko, points, fall } = film;
  const score = ko && points ? "+" + points + " PTS" : "";
  const headline = ko ? "KNOCKOUT" : "HARD HIT";
  const [attacker, victim] = film.slots.map((i) => (slots?.[i]?.name || "P" + (i + 1)).toUpperCase());
  const venue = (
    arena === "lastCheckout" ? "The Last Checkout" : ARENA_BY_ID[arena]?.displayName || "Cart Clash"
  ).toUpperCase();
  const draw = (s, x, y, px, color, face = "Goldman", align = "left", max = 1480, spacing = 0) => {
    g.textAlign = /** @type {CanvasTextAlign} */ (align);
    g.font = (face === "Goldman" ? "700" : "400") + " " + px + 'px "' + face + '",sans-serif';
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
  function bumper(k, t, f, angle, flashes) {
    g.save();
    if (k === "a") {
      alignBand(0);
      block(54, 47, 294, 52, "#080614ed", 13);
      block(54, 47, 169, 52, gold, 13);
      icon(92, 74, ink, 0.86);
      draw("REPLAY", 114, 82, 23, ink);
      draw(venue, 244, 79, 16, white, "Goldman", "left", 97);
      block(353, 47, 6, 52, gold, 13);
      block(364, 47, 3, 52, gold, 13);
      g.shadowColor = "#060514";
      g.shadowBlur = 5;
      draw(angle, 1546, 80, 19, white, "Goldman", "right", 366, 2);
      const show = 1 - arc(t, 0.93, 1.29);
      alignBand(H);
      g.globalAlpha = show;
      block(54, 764, 437, 66, "#080612df", 16);
      block(54, 764, 7, 66, pink, 16);
      draw(attacker, 89, 811, 39, white, "Road Rage", "left", 116);
      draw("VS", 213, 804, 17, gold);
      draw(victim, 254, 810, 36, white, "Road Rage", "left", 220);
    } else if (k === "b") {
      alignBand(0);
      const hot = f >= 0;
      const color = hot ? ice : pink;
      g.shadowColor = "#0d061a";
      g.shadowBlur = 10;
      block(44, 45, 70, 48, color, 14);
      icon(84, 69, ink);
      draw("REPLAY", 142, 87, 53, white, "Road Rage");
      draw(angle, 1553, 81, 23, white, "Goldman", "right", 436, 2);
      g.shadowBlur = 0;
      for (let i = 0; i < 3; i++) block(1500 + i * 15, 47, 10, 11, color, 5);
      if (t < 1.43) {
        alignBand(H);
        const v = 1 - arc(t, 1.1, 1.43);
        g.globalAlpha = v;
        const name = t < 0.83 ? attacker : victim;
        const n = Math.min(420, Math.max(173, 44 + 21 * name.length));
        block(53, 775, n, 58, "#090516df", 18);
        block(53, 775, 8, 58, name === attacker ? pink : gold, 18);
        draw(name, 82, 817, 42, white, "Road Rage", "left", n - 34);
      }
      if (flashes && t > 0.25 && t < 4.41) {
        g.resetTransform();
        const amount = exp(-((t - 1.51) ** 2) / 0.015) + exp(-((t - 2.53) ** 2) / 0.008);
        g.globalAlpha = 0.45 * amount;
        for (let i = 0; i < 40; i++) {
          const y = (i * 97) % 920,
            L = 30 + ((i * 49) % 245),
            x = i % 2 ? 1600 : 0,
            sign = i % 2 ? -1 : 1;
          poly([x, y, x + sign * L, y + ((450 - y) * L) / 800, x, y + 1 + (i % 5)], i % 3 ? color : white);
        }
      }
    } else {
      alignBand(0);
      block(0, 0, 1600, 64, "#06040c");
      icon(68, 32, gold, 0.68);
      draw("REPLAY", 96, 40, 20, white, "Goldman", "left", 144, 2);
      draw(venue, 1544, 39, 18, "#f9eee5", "Goldman", "right", 246, 3);
      alignBand(H);
      block(0, 836, 1600, 64, "#06040c");
      alignBand(H / 2);
      const fade = 1 - arc(t, 0.73, 1.03);
      g.globalAlpha = fade;
      g.translate(800, 421 - 26 * arc(t, 0.69, 1.04));
      g.rotate(-0.035);
      g.shadowColor = "#060313";
      g.shadowBlur = 23;
      draw("PLAY OF THE MATCH", 0, 49, 119, white, "Road Rage", "center", 1056);
      g.shadowBlur = 0;
      block(-151, 75, 310, 6, gold, 5);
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
    alignBand(H);
    g.translate(800, 751 + 99 * (1 - z));
    g.rotate(-0.037);
    g.shadowColor = "#050314";
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    if (k === "c") {
      draw(ko ? "OVER THE EDGE" : "HARD HIT", 0, -24, 117, white, "Road Rage", "center", 888);
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      block(-247, 2, 488, 46, gold, 18);
      draw(
        [attacker, ko ? "KO" : "HIT", score].filter(Boolean).join("   /   "),
        0,
        35,
        26,
        ink,
        "Goldman",
        "center",
        426,
      );
    } else if (k === "b") {
      draw(headline, -6, -15, 143, ice, "Road Rage", "center");
      draw(headline, 7, -12, 143, pink, "Road Rage", "center");
      draw(headline, 0, -18, 143, white, "Road Rage", "center");
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      block(-193, 17, 373, 47, ice, 18);
      draw(attacker + "    " + score, 0, 51, 27, ink, "Goldman", "center", 330);
    } else {
      block(-339, -10, 667, 76, "#0b0716f6", 21);
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      block(-340, -10, 135, 76, gold, 21);
      draw(ko ? "KO" : "HIT", -260, 49, 66, ink, "Road Rage", "center");
      draw(attacker, -71, 48, 62, white, "Road Rage", "center", 245);
      draw(score, 214, 41, 36, gold, "Goldman", "center", 202);
    }
    g.restore();
  }
  function show(k, t, f, angle, flashes) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
    if (flashes) {
      lightHit(origin, f, k === "b" ? ice : "#ff902e");
      if (fall) lightHit(crash, f - fall, pink);
      if (ko) lightHit(air, f - 42, gold);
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
      g.fillStyle = "#090510";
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
