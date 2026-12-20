import { THEME_COPY, setTitleLines } from "./arenaTitles.js";

let active = null;
let card = null;
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

export function clearArenaIntroTitle() {
  if (!active) return;
  document.documentElement.classList.remove("arena-opening", "arena-titled");
  card?.remove();
  card = null;
  active = null;
}

function showTitle(levelId) {
  const copy = levelId === "lastCheckout"
    ? { meta: "AISLE 06", titleLines: ["THE LAST", "CHECKOUT"] }
    : THEME_COPY[levelId === "classicRecord" ? "classic" : levelId];
  const title = document.createElement("div");
  title.className = "arena-intro-title cr-load__shell";
  const row = document.createElement("div");
  row.className = "cr-load__hd-row";
  const meta = document.createElement("span");
  meta.className = "cr-load__meta";
  meta.textContent = copy.meta;
  const kicker = document.createElement("span");
  kicker.className = "cr-load__kicker";
  kicker.textContent = "GET READY";
  row.append(meta, kicker);
  const name = document.createElement("strong");
  name.className = "cr-load__title";
  setTitleLines(name, copy.titleLines);
  title.append(row, name);
  document.body.appendChild(title);
  return title;
}

function smooth(x) {
  x = Math.max(0, Math.min(x, 1));
  return x * x * (3 - 2 * x);
}

// The round camera is the sole clock for the title, including pause and
// late arrival. A shortened countdown keeps the existing arena name chip.
export function updateArenaIntroTitle(intro, steady) {
  if (!intro) {
    clearArenaIntroTitle();
    return;
  }
  const t = intro.time;
  if (active !== intro) {
    clearArenaIntroTitle();
    active = intro;
    document.documentElement.classList.add("arena-opening");
    if (t < 1.4) {
      document.documentElement.classList.add("arena-titled");
      card = showTitle(intro.levelId);
    }
  }
  if (!card) return;
  if (t >= 2) {
    card.remove();
    card = null;
    return;
  }
  const on = smooth((t - 0.07) / 0.33);
  const off = smooth((t - 1.62) / 0.36);
  card.style.opacity = String(on * (1 - off));
  card.style.transform = steady || reducedMotion?.matches
    ? "none" : `translateY(${(1 - on) * 1.6 - off * 0.65}vh)`;
}
