import { gsap } from "gsap";
import { THEME_COPY, setTitleLines } from "./arenaTitles.js";

let motion = null;

function entrance(card) {
  const title = card.querySelector("strong");
  const words = [...title.children];

  const bar = document.createElement("i");
  bar.className = "arena-intro-rule";
  title.append(bar);
  return gsap.timeline({paused:true,defaults:{ease:"power3.out"}})
    .from(card,{opacity:0,duration:.24},0)
    .from(card.firstChild,{x:-32,opacity:0,duration:.32},.04)
    .from(words,{x:-110,y:12,skewX:-15,opacity:0,duration:.48,stagger:.09,ease:"back.out(1.22)"},.09)
    .from(bar,{scaleX:0,transformOrigin:"left",duration:.42},.2)
    .to(bar,{scaleX:0,transformOrigin:"right",duration:.28,ease:"power2.in"},1.48)
    .to(words,{x:85,opacity:0,skewX:-12,stagger:{each:.06,from:"end"},duration:.29,ease:"power2.in"},1.56)
    .to(card,{opacity:0,duration:.26},1.73);
}

function removeTitle() {
  motion?.kill();
  motion = null;
  card?.remove();
  card = null;
}

let active = null;
let card = null;
const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

export function clearArenaIntroTitle() {
  if (!active) return;
  document.documentElement.classList.remove("arena-opening", "arena-titled");
  removeTitle();
  active = null;
}

function showTitle(levelId) {
  const theme = levelId === "classicRecord" ? "classic" : levelId;
  if (!Object.hasOwn(THEME_COPY, theme)) return null;
  const copy = THEME_COPY[theme];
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
      card = showTitle(intro.levelId);
      if (card) document.documentElement.classList.add("arena-titled");
    }
  }
  if (!card) return;
  if (t >= 2) {
    removeTitle();
    return;
  }
  if (!steady && !reducedMotion?.matches) {
    motion ??= entrance(card);
    motion.totalTime(t, true);
    return;
  }
  if (motion) {
    removeTitle();
    card = showTitle(intro.levelId);
    if (!card) return;
  }
  const on = smooth((t - 0.07) / 0.33);
  const off = smooth((t - 1.62) / 0.36);
  card.style.opacity = String(on * (1 - off));
  card.style.transform = "none";
}
