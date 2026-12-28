// One symbol per event type. Names stay in the existing live regions.
const fixed = k => ({ a: 0, k });
const keys = frames => ({ a: 1, k: frames.map(([t, ...s]) => ({
  t, s, i: { x: [.26], y: [1] }, o: { x: [.2], y: [.1] },
})) });

function stroke(vertices, width, color) {
  // Lottie converts both tangent arrays to absolute coordinates in place.
  const zeros = () => vertices.map(() => [0, 0]);
  return [
    { ty: "sh", ks: fixed({ v: vertices, i: zeros(), o: zeros(), c: false }) },
    { ty: "st", c: fixed(color), w: fixed(width), o: fixed(100), lc: 2, lj: 2 },
  ];
}

function glyph(challenge) {
  const ink = [.035, .035, .063, 1];
  const layer = (ind, shapes, motion = {}) => ({
    ty: 4, ind, ip: 0, op: 24, st: 0, sr: 1, shapes,
    ks: {
      p: fixed([16, 16, 0]), a: fixed([16, 16, 0]), r: fixed(0),
      s: fixed([100, 100, 100]), o: fixed(100), ...motion,
    },
  });
  const pop = { s: keys([[0, 70, 70, 100], [7, 112, 112, 100], [12, 100, 100, 100]]) };
  const layers = challenge ? [
    layer(1, [
      ...stroke([[4, 16], [12, 24], [28, 7]], 5, ink),
      { ty: "tm", s: fixed(0), e: keys([[0, 0], [10, 100]]), o: fixed(0), m: 1 },
    ], pop),
  ] : [
    layer(1, [
      { ty: "rc", p: fixed([15.5, 22]), s: fixed([21, 16]), r: fixed(2) },
      { ty: "fl", c: fixed(ink), o: fixed(100), r: 1 },
    ], pop),
    layer(2, stroke([[10, 17], [10, 11], [11, 7.5], [14, 4.7], [17, 4],
      [20, 4.7], [23, 7.5], [24, 11]], 3.5, ink), {
      p: keys([[0, 16, 21, 0], [5, 16, 21, 0], [10, 16, 14, 0], [15, 16, 16, 0]]),
    }),
  ];
  return { v: "5.12.2", fr: 30, ip: 0, op: 24, w: 32, h: 32, assets: [], layers };
}

const active = new WeakMap();
let chime = () => {};
export function setUnlockChime(play) {
  chime = play;
}

export function stopRewardMotion(notice) {
  active.get(notice)?.();
}

// Keep the static CSS symbol until the optional SVG player is ready. Never
// attach a late download to the next grant or a recycled arena notice.
export function playRewardMotion(notice, title, kind) {
  stopRewardMotion(notice);
  if (kind !== "unlock" && kind !== "challenge") return;
  if (kind === "unlock") chime();
  if (!title?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  const start = performance.now();
  const name = title.animate([
    { opacity: .2, transform: "translateX(-7px) scale(.94)" },
    { opacity: 1, transform: "translateX(2px) scale(1.025)", offset: .6 },
    { opacity: 1, transform: "none" },
  ], { duration: 320, easing: "ease-out" });
  const mark = document.createElement("span");
  mark.className = "reward-motion";
  mark.setAttribute("aria-hidden", "true");
  let player;
  const clear = () => {
    player?.destroy();
    player = null;
    mark.remove();
  };
  const stop = () => {
    active.delete(notice);
    // Replacing a notice cancels its title and rejects the current finished promise.
    name.finished?.catch(error => {
      if (error.name !== "AbortError") throw error;
    });
    name.cancel();
    clear();
  };
  active.set(notice, stop);
  import("lottie-web/build/player/lottie_light.js").then(({ default: lottie }) => {
    if (active.get(notice) !== stop) return;
    if (performance.now() - start > 500 || !notice.isConnected) return clear();
    player = lottie.loadAnimation({
      container: mark, renderer: "svg", loop: false, autoplay: true,
      animationData: glyph(kind === "challenge"),
    });
    player.addEventListener("complete", clear);
    player.addEventListener("data_failed", clear);
    notice.append(mark);
  }).catch(clear);
}
