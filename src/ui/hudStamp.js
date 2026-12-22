import "./styles/stamps.css";

const stamps = {
  receipt: ["CHECKED OUT", [.68, .08, .29, 1]],
  best: ["PERSONAL BEST", [1, .85, .32, 1]],
  ready: ["READY", [.22, .96, 1, 1]],
  chapter: ["CHAPTER COMPLETE", [1, .25, .8, 1]],
};

const active = new WeakMap();

export function stopStamp(host) {
  active.get(host)?.();
}

let playCue = (kind) => {};
export function setStampCue(play) { playCue = play; }

// Each strike has fresh paths. Lottie mutates path coordinates on load.
function impact(color) {
  const fixed = k => ({ a: 0, k });
  const tween = (start, end) => ({ a: 1, k: [
    { t: 0, s: start, i: { x: [.25], y: [1] }, o: { x: [.2], y: [.6] } },
    { t: 12, s: end },
  ] });
  const shapes = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 0, 1]) {
      shapes.push({ ty: "sh", ks: fixed({
        v: [[x * 51, y * 9], [x * 59, y * 15]],
        i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]], c: false,
      }) });
    }
  }
  shapes.push({ ty: "st", c: fixed(color), w: fixed(1.8), o: fixed(100), lc: 2, lj: 2 });
  return { v: "5.12.2", fr: 30, ip: 0, op: 13, w: 150, h: 48, assets: [], layers: [{
    ty: 4, ind: 1, ip: 0, op: 13, st: 0, sr: 1, shapes,
    ks: { p: fixed([75, 24, 0]), a: fixed([0, 0, 0]), r: fixed(0),
      s: tween([100, 100, 100], [123, 150, 100]), o: tween([100], [0]) },
  }] };
}

/** @param {HTMLElement} host @param {keyof typeof stamps} kind */
export function showStamp(host, kind, delay = 0) {
  stopStamp(host);
  const [label, color] = stamps[kind];
  const mark = document.createElement("span");
  mark.className = "hud-stamp stamp-" + kind;
  mark.textContent = String(label);
  host.replaceChildren(mark);
  const dialog = host.closest("dialog");
  let timer, strike, burst, rays;
  function clear() {
    if (active.get(host) !== stop) return;
    active.delete(host);
    dialog?.removeEventListener("close", stop);
    clearTimeout(timer);
    burst?.destroy();
    rays?.remove();
  }
  function stop() {
    strike?.cancel?.();
    clear();
  }
  active.set(host, stop);
  dialog?.addEventListener("close", stop);
  const visible = () => active.get(host) === stop && mark.isConnected && !mark.closest("[hidden], dialog:not([open])")
    && mark.getClientRects().length > 0;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (reduced || !mark.animate) {
    timer = setTimeout(() => { if (visible()) playCue(kind); clear(); }, delay);
    return;
  }
  const player = import("lottie-web/build/player/lottie_light.js").catch(() => null);
  strike = mark.animate([
    { opacity: 0, transform: kind === "ready" ? "rotate(-10deg) scale(1.12)" : "translateY(-35%) rotate(-16deg) scale(1.65)" },
    { opacity: 1, transform: "rotate(-5deg) scale(.89)", offset: .5 },
    { opacity: 1, transform: "rotate(-7deg) scale(1.06)", offset: .72 },
    { opacity: 1, transform: "rotate(-5deg)" },
  ], { duration: 400, delay, fill: "backwards" });
  timer = setTimeout(async () => {
    if (!visible() || strike.playState === "idle") return clear();
    playCue(kind);
    const loaded = await player;
    if (!loaded || !visible() || strike.playState === "finished") return clear();
    rays = document.createElement("span");
    rays.setAttribute("aria-hidden", "true");
    mark.append(rays);
    try {
      burst = loaded.default.loadAnimation({
        container: rays, renderer: "svg", loop: false, autoplay: true, animationData: impact(color),
      });
      burst.addEventListener("complete", clear);
      burst.addEventListener("data_failed", clear);
    } catch {
      clear();
    }
  }, delay + 200);
}
