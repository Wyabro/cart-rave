import { playCue } from "./interfaceMotion.js";
import { playMenuSound } from "./menuSounds.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { CART_COLORS, PALETTE } from "../config.js";
import { EMPLOYEE_IDS, PART_SLOTS } from "../../shared/uniform.js";
import { BASKET_COLLECTIONS } from "../../shared/baskets.js";
import { publicUrl } from "../utils/publicUrl.js";
import { CART_PATTERNS, makePatternMiniCartSvg } from "../carts/cartPatternConfig.js";
import { SUNGLASSES_STYLES } from "../carts/cartThemeConfig.js";
import {
  loadPlayerCustomization, loadMyCart, employeeLook, normalizeCustomization, ownsLook,
  savePlayerCustomization,
} from "../carts/customization.js";
import { getCupScreenModel } from "../progression/shiftCups.js";
import { CHAPTERS } from "../progression/cupChapters.js";
import { staffCard, STAFF, STAMPS, chapterStamps, PART_NAMES, togglePart } from "../progression/staff.js";
import {
  getPatternUnlockStatus, getCustomColorUnlockStatus, getSunglassesUnlockStatus,
  getBasketUnlockStatus, isDevUnlockAll,
} from "../stores/unlockStore.js";
import { BASKET_UNLOCKS, PATTERN_UNLOCKS, SUNGLASSES_UNLOCKS, rarityRank } from "../unlockConfig.js";
import { buy, getBalance, hasBought } from "../stores/wallet.js";
import { employeePortrait } from "./employeePortrait.js";
import { wireLockerCamera } from "./lockerCameraControls.js";
import "./styles/locker.css";

const colors = ["Hot Pink", "Electric Blue", "Lime", "Lemon", "Tangerine"];
const hex = value => "#" + value.toString(16).padStart(6, "0");
const partsOf = look => look.uniform ? look.uniform.split("+") : [];
const same = (a, b) => ["color", "pattern", "sunglassesStyle", "basketId", "uniform"].every(k => a[k] === b[k])
  && (a.colorMode !== "custom" || a.customHue === b.customHue);
const prize = id => STAMPS.find(s => s.parts.includes(id));
/** Free first, then cheapest to rarest. Saved lists keep their own order for other uses. */
const shelve = (items, unlocks) => [...items].sort((a, b) => rarityRank(unlocks[a.id]) - rarityRank(unlocks[b.id]));
const SHELF = {
  patterns: shelve(Object.entries(CART_PATTERNS).map(([id, meta]) => ({ id, ...meta })), PATTERN_UNLOCKS),
  shades: shelve(SUNGLASSES_STYLES, SUNGLASSES_UNLOCKS),
  baskets: shelve(BASKET_COLLECTIONS, BASKET_UNLOCKS),
};
const lock = '<svg class="lk-lock" viewBox="0 0 18 20" aria-hidden="true"><path d="M4 9V6a5 5 0 0 1 10 0v3" stroke="currentColor" stroke-width="2.4" fill="none"/><rect x="1" y="8" width="16" height="11" rx="2" fill="currentColor"/><path d="M9 12v4" stroke="#1a1432" stroke-width="2"/></svg>';
const shades = color => `<svg class="lk-icon" viewBox="0 0 72 32" aria-hidden="true">
  <path d="M2 4h29l5 4 5-4h29l-5 19-4 4H45l-5-4-4-11-4 11-5 4H11l-5-4Z" fill="${color}" stroke="#fff8ed" stroke-width="2"/>
  <path d="M12 18l7-9m-2 11 7-9m22 7 7-9m-2 11 7-9" stroke="#fff" stroke-width="3" opacity=".85"/></svg>`;
const partsArt = {
  tie:"M22 4h20l-5 12H27z M28 19h8l6 24-10 9-10-9z",
  goldRim:"M4 16l36-5 20 7-34 8z M4 16v8l22 11 34-9v-8 M26 26v9",
  bananas:"M10 37h44l-4 13H14z M12 31Q36 32 41 5Q54 34 12 31 M24 31Q48 31 55 14Q59 34 24 31",
  dispenser:"M13 37V9h38v28H40M23 37H13M20 18h24M20 24h24M24 30h16v19H24z M29 38h6",
  headset:"M10 28a22 22 0 0 1 44 0 M8 26h9v16H8z M47 26h9v16h-9z M51 42q0 7-16 7h-6",
  scanner:"M14 8h33l7 18H35l-4 23H19l3-24h-8z M43 9l6 17M22 32h10M25 17h10",
  evidence:"M6 24h34v26H6z M6 32h34M16 38h14 M22 6h32v20H40v-2H22zM22 13h32M32 18h12",
  lunch:"M8 24h36v26H8z M18 24v-6h16v6 M8 34h36 M46 50V30h12v20z M46 36h12 M52 30v-9h6",
  stache:"M32 24Q22 12 12 24 8 30 3 27 6 42 20 40 29 39 32 32 35 39 44 40 58 42 61 27 56 30 52 24 42 12 32 24z",
  hiVis:"M14 8l10-3 8 12 8-12 10 3v44H14z M14 28h36M14 38h36M32 17v35",
  cap:"M10 30Q8 10 32 10T54 30z M6 30h52l-6 10H12z M28 16h8v8l-4 3-4-3z",
  monitors:"M5 28h26v22H5z M9 32h18v13H9z M34 28h25v22H34z M38 32h17v13H38z M18 4h28v20H18z M22 8h20v11H22z",
  beacon:"M18 36V22a14 14 0 0 1 28 0v14z M12 36h40v12H12z M32 4V1M9 14l-5-4M55 14l5-4 M27 22h10",
  parcels:"M9 15l23-9 23 9v25l-23 9-23-9zM9 15l23 9 23-9M32 24v25M20 11l24 9v10",
};
function finishIcon(slot, color) {
  const shape = slot === "wheel"
    ? `<circle cx="36" cy="24" r="21" fill="#10101c" stroke="#777588"/>
       <circle cx="36" cy="24" r="15" fill="none" stroke="${color}" stroke-width="8"/>
       <path d="M19 21a17 17 0 0 1 14-14" stroke="#fff" opacity=".7" fill="none" stroke-width="2"/>
       <circle cx="36" cy="24" r="6" fill="#c4c7dc"/><circle cx="36" cy="24" r="3" fill="#29253b"/>`
    : `<g transform="rotate(-14 36 24)">
       <path d="M2 31v-7h68v7" fill="none" stroke="#b2b2c8" stroke-width="4"/>
       <rect x="6" y="15" width="60" height="18" rx="5" fill="${color}" stroke="#ffffff60"/>
       <path d="M11 19h50" stroke="white" stroke-width="2" opacity=".6"/>
       <path d="M12 16v16m5-16v16m38-16v16m5-16v16" stroke="#0c0b19" opacity=".55" stroke-width="3"/></g>`;
  return `<svg class="lk-icon" viewBox="0 0 72 48" aria-hidden="true">${shape}</svg>`;
}

function partIcon(id) {
  if (PART_SLOTS[id] === "frames") return shades({ catEye:"#ec417a", sports:"#03cce6", executive:"#ffbc35", aviators:"#c3d4ee" }[id]);
  return `<svg class="lk-icon" viewBox="0 0 64 56" aria-hidden="true"><path d="${partsArt[id]}" fill="#161529" stroke="currentColor" stroke-width="3.25" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// All dynamic player text is set via textContent. Only local icon templates use markup.
function item(parent, id, text, icon, owned, selected, action, { price = 0, rarity = "" } = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.item = id;
  button.className = "cr-lk-item";
  button.setAttribute("aria-pressed", String(selected));
  const cost = !owned && price ? price.toLocaleString("en-US") : "";
  const name = cost ? text + " " + cost + " Store Credit" : text;
  button.setAttribute("aria-label", [name, rarity, !owned && !price && "Locked"].filter(Boolean).join(" · "));
  if (rarity) button.dataset.rarity = rarity;
  button.innerHTML = icon + (!owned && !price ? lock : "");
  const label = document.createElement("span");
  label.textContent = text;
  button.append(label);
  if (cost) {
    const badge = document.createElement("b");
    badge.className = "lk-price";
    badge.textContent = cost;
    button.append(" ", badge);
  }
  button.addEventListener("click", action);
  parent.append(button);
  return button;
}

function progress(status) {
  if (status.unlocked) return "";
  const routes = status.routes;
  return routes?.length > 1 ? routes.map(r => r.progress + "/" + r.goal).join(" or ")
    : status.progress + "/" + status.goal;
}

function characterHint(id) {
  const chapter = Object.values(CHAPTERS).find(c => c.boss === id);
  return chapter ? `Defeat ${STAFF[id].name} in ${chapter.title}.` : "Finish ahead of " + STAFF[id].name + " in a Cup match.";
}

export function createLocker(root, { preview, render, close }) {
  const find = selector => root.querySelector(selector);
  const all = selector => root.querySelectorAll(selector);
  const holder = find("#cr-customize-cart-holder");
  const done = find("#cr-customize-done");
  const hue = find("#cr-custom-hue-slider");
  const wall = find(".lk-scroll");
  const title = find("#lk-title");
  const count = find("#lk-count");
  const stock = find("#lk-stock");
  const info = find("#lk-item");
  const goal = find("#lk-goal");
  const progressText = find("#lk-progress");
  const track = find("#lk-meter");
  const balance = find("#lk-balance");
  let draft, wearing, card, history, focusPart;
  let station = "locker", category = "body", activeStamp = "";
  // The shop item the footer button buys, and the one waiting for a second press.
  let offer = null, confirming = "";
  const owns = id => isDevUnlockAll() || card[id];
  const shown = () => wearing ? employeeLook(wearing) : draft;

  function describe(name, detail = "", status = null) {
    info.textContent = name;
    goal.textContent = [status?.rarity, detail].filter(Boolean).join(" · ");
    // An affordable item needs no meter. The Buy button says enough.
    if (status?.price && status.progress >= status.goal) status = null;
    progressText.textContent = status ? progress(status) : "";
    // Keep alternate unlock routes and the Jackpot reels in their own formats.
    track.hidden = !status || status.unlocked || status.routes?.length > 1;
    if (!track.hidden) {
      track.max = status.goal;
      track.value = status.progress;
    }
  }

  function basketInfo(model) {
    const status = getBasketUnlockStatus(model.id);
    describe(status.unlocked || status.price ? model.label : status.title, status.unlocked ? model.description : status.hint, status);
    if (model.id === "jackpot") {
      track.hidden = true;
      progressText.replaceChildren();
      progressText.className = "lk-reels";
      for (const [index, n] of status.counts.entries()) {
        const reel = document.createElement("b");
        reel.textContent = String(status.unlocked ? 7 : n);
        reel.title = ["Wins", "Knockouts", "Spills"][index];
        reel.classList.toggle("stopped", reel.textContent === "7");
        progressText.append(reel);
      }
    }
  }

  function change(patch, part = "") {
    draft = normalizeCustomization({ ...draft, ...patch });
    focusPart = part;
    confirming = "";
    draw();
  }

  function drawChoices(row) {
    const gear = partsOf(draft);
    if (category === "body") {
      PALETTE.forEach((key, i) => {
        const active = draft.color === key;
        const button = item(row, key, colors[i], '<i class="lk-swatch"></i>', true, active,
          () => change({colorMode:"preset", color:key}));
        button.style.setProperty("--paint", hex(CART_COLORS[key].hex));
        if (active) describe(colors[i], "Standard issue paint");
      });
      const custom = getCustomColorUnlockStatus();
      const active = draft.colorMode === "custom";
      item(row, "custom", "Custom", '<i class="lk-swatch lk-spectrum"></i>', custom.unlocked, active,
        () => change({colorMode:"custom"}), custom);
      find("#cr-custom-hue-wrap").hidden = !active;
      if (active) {
        hue.value = String(draft.customHue);
        find("#cr-custom-hue-val").textContent = draft.customHue + "°";
        describe("Custom paint", custom.unlocked ? "Choose your own hue." : custom.hint, custom);
      }
    } else if (category === "pattern") {
      for (const { id, label, description } of SHELF.patterns) {
        const status = getPatternUnlockStatus(id);
        item(row, id, label, "", status.unlocked, draft.pattern === id,
          () => change({pattern:id}), status);
        if (draft.pattern === id) describe(label, status.unlocked ? description : status.hint, status);
      }
    } else if (category === "sunglasses") {
      const frame = gear.find(p => PART_SLOTS[p] === "frames");
      if (frame) describe(PART_NAMES[frame], "Choose a finish to replace these frames.");
      for (const style of SHELF.shades) {
        const status = getSunglassesUnlockStatus(style.id);
        const active = !frame && draft.sunglassesStyle === style.id;
        item(row, style.id, style.label, shades(hex(style.color)), status.unlocked, active,
          () => change({sunglassesStyle:style.id, uniform:frame ? togglePart(draft.uniform, frame) : draft.uniform}), status);
        if (active) describe(style.label + " mirror", status.unlocked ? "Standard frames" : status.hint, status);
      }
    } else if (category === "basket") {
      const cargo = gear.find(p => PART_SLOTS[p] === "cargo");
      if (cargo) describe(PART_NAMES[cargo], "Choose a basket to replace this cargo.");
      for (const model of SHELF.baskets) {
        const status = getBasketUnlockStatus(model.id);
        const active = !cargo && model.id === draft.basketId;
        item(row, model.id, model.label, `<img src="${publicUrl(model.thumbPath)}" alt="" draggable="false">`,
          status.unlocked, active, () => change({basketId:model.id, uniform:cargo ? togglePart(draft.uniform,cargo) : draft.uniform}), status);
        if (active) basketInfo(model);
      }
    } else if (category === "wheels" || category === "grips") {
      const slot = category === "wheels" ? "wheel" : "handle";
      const current = gear.find(p => PART_SLOTS[p] === slot);
      const noun = slot === "wheel" ? "wheels" : "grip";
      stock.dataset.item = slot + "stock";
      stock.setAttribute("aria-label", "Stock " + noun);
      stock.setAttribute("aria-pressed", String(!current));
      stock.onclick = () => {
        if (current) change({ uniform: togglePart(draft.uniform, current) });
      };
      if (!current) describe("Stock " + noun, "Original finish");
      for (const style of SUNGLASSES_STYLES) {
        const id = slot + style.finishKey;
        const active = current === id;
        item(row, id, style.label, finishIcon(slot, hex(style.color)), true, active, () => {
          if (!active) change({ uniform: togglePart(draft.uniform, id) });
        });
        if (active) describe(style.label + " " + noun, "Matches " + style.label + " shades.");
      }
    } else if (category === "parts") {
      describe("Employee parts", "Mix parts from your stamps. Select an item again to remove it.");
      for (const stamp of STAMPS) for (const part of stamp.parts) {
        const active = gear.includes(part);
        const btn = item(row, part, PART_NAMES[part], partIcon(part), owns(stamp.id), active, () => {
          const patch = {uniform:togglePart(draft.uniform,part)};
          if (PART_SLOTS[part] === "frames") patch.sunglassesStyle = "silverMirror";
          if (PART_SLOTS[part] === "cargo") patch.basketId = "groceries";
          change(patch, active ? "" : part);
        });
        btn.style.setProperty("--accent", employeeLook(stamp.owner).cssHex);
        if (active && part === focusPart) describe(PART_NAMES[part], stamp.title + " · " + (owns(stamp.id) ? "Select again to remove." : stamp.hint));
      }
    }
    count.textContent = category === "parts" ? gear.filter(prize).length + " ON CART" :
      (row.childElementCount - row.querySelectorAll(".lk-lock,.lk-price").length) + " / " + row.childElementCount;
  }

  function drawStaff(row) {
    title.textContent = "Employee Directory";
    count.textContent = EMPLOYEE_IDS.filter(owns).length + " / " + EMPLOYEE_IDS.length;
    row.className = "lk-staff";
    for (const id of ["", ...EMPLOYEE_IDS]) {
      const look = id ? employeeLook(id) : draft;
      const entry = STAFF[id];
      const button = item(row, id || "myCart", entry?.name ?? "My Cart",
        employeePortrait(id) || makePatternMiniCartSvg(look.pattern, look.cssHex), !id || owns(id), wearing === id,
        () => { wearing = id; draw(); });
      if (id && !owns(id)) button.classList.add("lk-silhouette");
    }
    const secret = document.createElement("div");
    secret.className = "lk-redacted";
    secret.textContent = "REDACTED";
    row.append(secret);
    if (!wearing) return describe(cupPlayerName(), "Temporary employee. Change parts in the locker.");
    const entry = STAFF[wearing];
    const past = history[wearing] ? history[wearing].wins + " victories" : (history.history[wearing] ?? 0) + " finishes ahead";
    describe(entry.job, owns(wearing) ? entry.bio + " · " + past : characterHint(wearing));
  }

  function drawCard(row) {
    let last = 0;
    title.textContent = "Punch Card";
    count.textContent = STAMPS.filter(s => card[s.id]).length + " / " + STAMPS.length;
    row.className = "lk-stamps";
    for (const stamp of Object.keys(CHAPTERS).flatMap(n => chapterStamps(Number(n)))) {
      if ((stamp.chapter ?? 1) !== last) {
        last = stamp.chapter ?? 1;
        const heading = document.createElement("h4");
        heading.textContent = CHAPTERS[last].title;
        row.append(heading);
      }
      const taken = card[stamp.id];
      const button = item(row, stamp.id, stamp.title, "", true, activeStamp === stamp.id,
        () => { activeStamp = stamp.id; draw(); });
      const name = document.createElement("small");
      name.textContent = STAFF[stamp.owner].name;
      const punch = document.createElement("b");
      punch.textContent = taken ? "Stamped" : "Open";
      button.prepend(name);
      button.append(punch);
      button.classList.toggle("stamped", taken);
      if (activeStamp === stamp.id) {
        const wayne = stamp.id === "transfer" ? " · " + (card.home ? "Home ✓" : "Home —") +
          (card.away ? " / Away ✓" : " / Away —") : "";
        describe(stamp.parts.map(p => PART_NAMES[p]).join(" + "), stamp.hint + wayne);
      }
    }
  }

  // The saved look owns the checkmark, even while another tile is previewed.
  function markChoices(row, equipped) {
    const gear = partsOf(equipped);
    const part = slot => gear.find(id => PART_SLOTS[id] === slot);
    const saved = {
      body: equipped.colorMode === "custom" ? "custom" : equipped.color,
      pattern: equipped.pattern,
      sunglasses: part("frames") ? null : equipped.sunglassesStyle,
      basket: part("cargo") ? null : equipped.basketId,
      wheels: part("wheel"),
      grips: part("handle"),
    };
    for (const button of row.querySelectorAll(".cr-lk-item")) {
      const id = button.dataset.item;
      if (button.getAttribute("aria-pressed") === "true") {
        const color = category === "body" ? PALETTE.indexOf(id) : -1;
        playCue(button, "tile" + (color < 0 ? 1 : color));
      }
      if (category === "parts" ? gear.includes(id) : saved[category] === id) {
        playCue(button, "equipped");
      }
    }
  }

  /** Locked picks on My Cart, the open tab first. */
  function lockedPicks() {
    const gear = partsOf(draft);
    const worn = slot => gear.some(p => PART_SLOTS[p] === slot);
    const picks = [
      draft.colorMode === "custom" && { tab: "body", name: "Custom paint", ...getCustomColorUnlockStatus() },
      { tab: "pattern", name: CART_PATTERNS[draft.pattern].label, ...getPatternUnlockStatus(draft.pattern) },
      !worn("frames") && { tab: "sunglasses", name: SUNGLASSES_STYLES.find(s => s.id === draft.sunglassesStyle).label + " mirror",
        ...getSunglassesUnlockStatus(draft.sunglassesStyle) },
      !worn("cargo") && { tab: "basket", name: BASKET_COLLECTIONS.find(b => b.id === draft.basketId).label,
        ...getBasketUnlockStatus(draft.basketId) },
    ].filter(pick => pick && !pick.unlocked);
    return picks.sort((a, b) => Number(b.tab === category) - Number(a.tab === category));
  }

  /** Sell the open tab's pick. A locked feat on that tab keeps its goal on screen instead. */
  function nextOffer() {
    const [first] = lockedPicks();
    return first?.price && (first.tab === category || !focusPart) ? first : null;
  }

  function draw() {
    if (!draft) return;
    const focused = document.activeElement?.getAttribute("data-item");
    const scroll = wall.scrollTop;
    const equipped = loadPlayerCustomization();
    const look = shown();
    const activeTab = station === "locker" ? category : station;
    const isCard = station === "card";
    count.hidden = activeTab === "wheels" || activeTab === "grips";
    stock.hidden = !count.hidden;
    const changed = !same(equipped, look);
    const owned = ownsLook(look);
    const fixed = !!wearing;
    const redacted = fixed && !owns(wearing);
    root.style.setProperty("--cart-ink", look.cssHex);
    root.classList.toggle("lk-locked", redacted);
    find("#lk-identity").textContent = fixed ? STAFF[wearing].name : "My Cart";
    find("#lk-state").textContent = !owned ? "Locked preview" : changed ? "Preview" : "Equipped";
    find("#lk-state").classList.toggle("owned", !changed);
    find(".lk-categories").hidden = station !== "locker";
    for (const b of all("[data-station]")) if (b.dataset.station) b.setAttribute("aria-pressed", String(station === b.dataset.station));
    for (const b of all("[data-tab]")) b.setAttribute("aria-pressed", String(activeTab === b.dataset.tab));
    for (const el of all("[data-section]")) el.hidden = el.dataset.section !== activeTab;
    const panel = find(`[data-section="${activeTab}"]`);
    const row = panel.querySelector(".lk-grid") ?? panel;
    row.replaceChildren();
    progressText.className = "";
    title.textContent = "My Cart";
    if (station === "staff") drawStaff(row);
    else if (isCard) drawCard(row);
    else {
      drawChoices(row);
      markChoices(row, equipped);
    }
    find("#lk-revert").disabled = !changed;
    offer = owned || isCard || fixed ? null : nextOffer();
    const short = offer ? offer.price - getBalance() : 0;
    done.disabled = !owned && (!offer || short > 0);
    done.textContent = offer ? (short > 0 ? `Need ${short.toLocaleString("en-US")} more`
      : (confirming === offer.key ? "Confirm " : "Buy · ") + offer.price.toLocaleString("en-US"))
      : !owned ? "Locked" : changed ? "Equip" : "Done";
    balance.textContent = getBalance().toLocaleString("en-US") + " Store Credit";
    balance.hidden = station !== "locker" || isDevUnlockAll();
    if (!owned && !isCard && !fixed && !(category === "parts" && focusPart) && !progressText.textContent) {
      const missing = offer ?? lockedPicks()[0];
      const need = partsOf(draft).map(prize).find(s => s && !owns(s.id));
      if (missing || need) describe(missing?.name ?? "Locked preview", missing?.hint ?? need.hint, missing || null);
    }
    render();
    wall.scrollTop = scroll;
    if (focused) {
      const target = Array.from(row.querySelectorAll("button")).find(b => b.dataset.item === focused);
      target?.focus({ preventScroll:true });
    }
  }

  function reset() {
    history = getCupScreenModel();
    card = staffCard();
    draft = loadMyCart();
    const { uniform } = loadPlayerCustomization();
    wearing = EMPLOYEE_IDS.includes(uniform) ? uniform : "";
    station = wearing ? "staff" : "locker";
    category = "body";
    activeStamp = STAMPS.find(s => !card[s.id])?.id ?? STAMPS[0].id;
    focusPart = confirming = "";
    wall.scrollTop = 0;
    draw();
    find(`[data-station="${station}"]`).focus();
  }

  /** Point the camera at what the open tab changes. */
  function frame(options) {
    preview()?.view?.show(station === "locker" ? category : "whole", options);
  }

  function selectTab() {
    confirming = "";
    wall.scrollTop = 0;
    draw();
    frame();
  }
  for (const b of all("button[data-station]")) b.onclick = () => {
    station = b.dataset.station;
    if (station === "locker") wearing = "";
    selectTab();
  };
  for (const b of all("[data-tab]")) b.onclick = () => { category = b.dataset.tab; selectTab(); };
  wireLockerCamera({ root, holder, view: () => preview()?.view, reset: frame });
  hue.oninput = () => change({customHue:Number(hue.value)});
  hue.onkeydown = e => {
    if (e.isTrusted || !["ArrowLeft","ArrowRight"].includes(e.key)) return;
    change({customHue:Number(hue.value) + (e.key === "ArrowRight" ? 1 : -1) * (e.repeat ? 6 : 1)});
  };
  done.onclick = () => {
    const look = shown();
    if (offer) {
      playMenuSound("scanBeep");
      // Points are gone once spent, so buying takes a second press.
      const { key, price } = offer;
      if (confirming !== key) {
        confirming = key;
        return draw();
      }
      confirming = "";
      const bought = buy(key);
      draw();
      if (!bought && !hasBought(key)) {
        describe("Could not buy", getBalance() < price ? "Not enough Store Credit." : "Check your save storage.");
      }
      return;
    }
    if (!ownsLook(look)) return;
    if (same(look, loadPlayerCustomization())) {
      playMenuSound("scanBeep");
      return close();
    }
    if (!same(look, savePlayerCustomization(look))) return describe("Could not equip", "Check your save storage.");
    playMenuSound("ratchet");
    draw();
  };
  find("#lk-revert").onclick = () => { reset(); frame(); };
  // Also called when the lazy preview finishes loading after a fast tab change.
  async function showSamples() {
    if (!draft || station !== "locker" || category !== "pattern") return;
    const color = draft.hex;
    const tiles = await preview()?.patternSamples(color);
    if (!tiles || draft?.hex !== color || station !== "locker" || category !== "pattern") return;
    for (const { id, canvas } of tiles) {
      find(`[data-section="pattern"] [data-item="${id}"]`)?.prepend(canvas);
    }
  }
  return { reset, frame, look: () => draft && shown(), refresh: draw, showSamples };
}
