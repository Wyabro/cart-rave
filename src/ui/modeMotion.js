import { clearCue, enabled, getClip, playCue } from "./interfaceMotion.js";

function available(hud) {
  return typeof CanvasRenderingContext2D !== "undefined" &&
    !hud.root.classList.contains("hud-touch") && enabled();
}

let ring, clip, loading, retryAt = 0;
export function showRing(hud, view) {
  if (!view || (!view.personalInside && !view.personalProgress01) || !available(hud)) {
    ring?.node.remove();
    ring = null;
    return;
  }
  if (!clip) {
    if (performance.now() < retryAt) return;
    loading ??= getClip("ring").then(value => { clip = value; }).catch(() => {
      // The meter updates every frame. Back off while the asset is unavailable.
      retryAt = performance.now() + 5000;
      loading = undefined;
    });
    return;
  }
  const meter = hud.zoneMeter;
  if (ring?.meter !== meter) {
    const node = document.createElement("div");
    node.className = "mode-ring";
    const label = document.createElement("strong");
    const sub = document.createElement("small");
    node.append(clip.buffer, label, sub);
    ring = { node, label, sub, meter, until: 0 };
  }
  const r = ring;
  const now = performance.now();
  const fill = Math.max(0, Math.min(1, view.personalProgress01 || 0));
  const held = !view.personalInside;
  // Ignore resets at zone boundaries. The segment wraps after each award.
  if (r.index !== view.index) {
    r.until = 0;
    clearCue(r.node);
  } else if (r.fill > .75 && fill < .25 && (!held || !r.held)) {
    r.until = now + 480;
    playCue(r.node, "point");
  }
  r.index = view.index;
  r.fill = fill;
  r.held = held;
  const percent = Math.floor(Math.round(fill * 1000) / 10);
  const remaining = (Math.ceil(view.personalRemainingMs / 100) / 10).toFixed(1);
  const point = now < r.until;
  const key = [percent, remaining, held, point].join("/");
  if (key === r.key) return;
  try {
    clip.draw(fill * 96 / 30);
    r.key = key;
    r.label.textContent = point ? "+1" : percent + "%";
    r.sub.textContent = point ? "POINT" : held ? "HELD" : remaining + "s → +1";
    r.node.classList.toggle("held", held && !point);
    if (!r.node.isConnected) meter.before(r.node);
  } catch {
    r.node.remove();
    clip = null;
  }
}

// Measure endpoints only on a pickup or receipt. The two HUD regions move
// independently with display size and safe-area padding.
function fly(hud, cell, type, bank, i) {
  const a = cell.getBoundingClientRect();
  const b = bank ? hud.rushReceipt.getBoundingClientRect() : a;
  const root = hud.root.getBoundingClientRect();
  const x = a.left + a.width / 2 - root.left;
  const y = a.top + a.height / 2 - root.top;
  const dx = bank ? b.left + b.width * (.3 + i * .2) - root.left - x : type === "stolen" ? a.width : 0;
  const dy = bank ? b.top - root.top - y : -a.height * 2;
  const host = document.createElement("div");
  host.className = "mode-flight";
  host.style.left = x + "px";
  host.style.top = y + "px";
  hud.root.append(host);
  playCue(host, "bag" + type);
  const poses = [
    { transform: "scale(.55)" },
    { transform: "translate(" + dx/2 + "px," + (dy/2 - 16) + "px) scale(1.15)" },
    { transform: "translate(" + dx + "px," + dy + "px) scale(.55)" },
  ];
  if (!host.animate) return host.remove();
  const motion = host.animate(bank ? poses : poses.reverse(), { duration: 530, easing: "ease-in-out" });
  motion.onfinish = motion.oncancel = () => host.remove();
}

let bags;
export function showBags(hud, rush, index = 0, count = 0, receipt = null) {
  if (!rush || !available(hud)) {
    if (bags) {
      hud.root.querySelectorAll(".mode-flight").forEach(node => node.remove());
      for (const cell of hud.rushBags.children) clearCue(cell);
      clearCue(hud.rushReceipt);
      bags = null;
    }
    return;
  }
  const cells = hud.rushBags.children;
  if (!bags || bags.cells !== cells || bags.index !== index) {
    bags = { cells, index, types: [], values: [], time: null };
  }
  const bank = receipt && receipt.time !== bags.time;
  if (bank) {
    bags.time = receipt.time;
    playCue(hud.rushReceipt, "bank");
    bags.types.slice(0, receipt.values.length).forEach((type, i) => fly(hud, cells[i], type, true, i));
  }
  let i = 0;
  for (const bag of rush.bags) {
    if (bag.owner !== index) continue;
    const type = bag.stolen ? "stolen" : "normal";
    if (i >= bags.types.length && !bank) fly(hud, cells[i], type, false, i);
    if (bags.types[i] !== type || bags.values[i] !== cells[i].dataset.value) playCue(cells[i], type);
    bags.values[i] = cells[i].dataset.value;
    bags.types[i++] = type;
  }
  bags.types.length = count;
  bags.values.length = count;
}

export function showTier(hud, tier, remainingMs) {
  const badge = hud.comboBadge;
  if (!tier || !available(hud)) {
    if (badge.dataset.motionTier) {
      clearCue(badge);
      delete badge.dataset.motionTier;
      badge.classList.remove("expiring");
    }
    return;
  }
  if (badge.dataset.motionTier !== String(tier)) {
    badge.dataset.motionTier = String(tier);
    playCue(badge, "tier" + tier);
  }
  badge.classList.toggle("expiring", remainingMs <= 1000);
}
