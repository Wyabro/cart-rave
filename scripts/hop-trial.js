// Controls for the isolated comparison only.
let stronger = true, animate = true, solo = false, badge, timer;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function show() {
  if (!badge) {
    badge = document.createElement("div");
    badge.role = "status";
    badge.style.cssText = "position:fixed;left:50%;top:17%;transform:translateX(-50%);background:#0b1021ed;color:white;border:1px solid #76eddf;border-radius:12px;padding:10px 18px;font:600 16px system-ui;z-index:2147483647;pointer-events:none;white-space:nowrap";
    document.body.append(badge);
  }
  badge.textContent = "J   Turn +" + (stronger ? 75 : 50) + "%     ·     K   Motion " +
    (reduced.matches ? "reduced" : animate ? "on" : "off");
  badge.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(()=>badge.hidden=true,2400);
}
window.addEventListener("keydown", e => {
  if (!solo || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
      e.target.closest?.("input,textarea,[contenteditable=true]")) return;
  if (e.code==="KeyJ") stronger = !stronger;
  else if (e.code==="KeyK") animate = !animate;
  else return;
  show();
});

export function trialMultiplier(mode) {
  const enabled = mode==="solo";
  if (enabled && !solo) show();
  solo = enabled;
  return enabled && !stronger ? 1.5 : undefined;
}

export function trialMotionOff() { return solo && !animate; }
