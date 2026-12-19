import { ARENA_BY_ID } from "../levels/arenaCatalog.js";

const ART = {
  classicRecord: { number: "01", color: "#fd5ef0", icon: '<circle cx="17" cy="17" r="14"/><circle cx="17" cy="17" r="4"/><path d="M7 17a10 10 0 0 1 10-10M27 17a10 10 0 0 1-10 10"/>' },
  backrooms: { number: "02", color: "#fce384", icon: '<path d="M3 5v24M7 5v21M12 5v21M15 5v21M21 5v21M26 5v21M31 5v24"/>' },
  zanzibar: { number: "03", color: "#ffb657", icon: '<path d="M2 21h30M6 26h22M12 30h10M7 21a10 10 0 0 1 20 0M17 2v4M4 7l3 3M30 7l-3 3"/>' },
  rooftop: { number: "04", color: "#7ae7ff", icon: '<path d="M28 21A13 13 0 0 1 13 4a13 13 0 1 0 15 17ZM24 3v10m-5-5h10"/>' },
  slickrockDivide: { number: "05", color: "#ffc18a", icon: '<path d="M2 27l6-15h5l3 5 4-11h6l6 21H2Zm9 0 6-11m4-9 2 10"/>' },
  lastCheckout: { number: "06", color: "#ffe881", icon: '<path d="M5 3h24v28l-4-3-4 3-4-3-4 3-4-3-4 3ZM10 10h14M10 15h5m5 0h4M10 21h14"/>' },
};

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
  const { color, number, icon } = ART[levelId];
  const title = document.createElement("div");
  title.className = "arena-intro-title";
  title.style.setProperty("--intro-color", color);
  const kicker = document.createElement("span");
  kicker.innerHTML = `<svg aria-hidden="true" viewBox="0 0 34 34">${icon}</svg>ARENA ${number}`;
  const name = document.createElement("strong");
  name.textContent = levelId === "lastCheckout" ? "The Last Checkout" : ARENA_BY_ID[levelId].displayName;
  title.append(kicker, name);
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
