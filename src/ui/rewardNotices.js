import { playRewardMotion, stopRewardMotion } from "./rewardMotion.js";

// Grants arrive one by one, often on the same KO. Group adjacent grants for
// one paint and keep the original strings in the store and analytics.
const pending = [];
const menuPages = [];
let menuTimer;
let presentInRound = (_page) => false;
export const roundUnlocks = new Set();

export function setRoundPresenter(present) {
  presentInRound = present;
}

export function clearMenuRewards() {
  clearTimeout(menuTimer);
  menuTimer = null;
  menuPages.length = 0;
  const notice = document.getElementById("cr-reward");
  if (notice) {
    stopRewardMotion(notice);
    if (notice.popover) {
      notice.hidePopover();
      notice.removeAttribute("popover");
    }
    notice.hidden = true;
  }
}

function advanceMenu() {
  const notice = document.getElementById("cr-reward");
  if (!notice || !menuPages.length) return clearMenuRewards();
  const { label, title, durationMs, kind } = menuPages.shift();
  notice.dataset.kind = kind;
  notice.querySelector("small").textContent = label;
  notice.querySelector("strong").textContent = title;
  notice.hidden = false;
  // A Cup dialog is in the browser's top layer. A regular z-index cannot
  // place an award over that dialog. A manual popover keeps controller focus.
  if (notice.showPopover && document.querySelector("dialog[open]")) {
    notice.popover = "manual";
    notice.showPopover();
  }
  playRewardMotion(notice, notice.querySelector("strong"), kind);
  menuTimer = setTimeout(advanceMenu, durationMs);
}

function flush() {
  while (pending.length) {
    const { kind, names } = pending.shift();
    const unlock = kind === "unlock";
    const label = unlock ? (names.length === 1 ? "UNLOCKED" : names.length + " UNLOCKS")
      : (names.length === 1 ? "CHALLENGE COMPLETE" : names.length + " CHALLENGES COMPLETE");
    for (let i = 0; i < names.length; i += 2) {
      const page = {
        kind, names: names.slice(i, i + 2), durationMs: unlock ? 5000 : 3200,
        label: names.length > 2 ? label + "   ·   " + (i / 2 + 1) + "/" + Math.ceil(names.length / 2) : label,
        title: names.slice(i, i + 2).join("\n"),
      };
      if (!presentInRound(page)) menuPages.push(page);
    }
  }
  if (!menuTimer && menuPages.length) advanceMenu();
}

export function queueReward(text, kind = "unlock") {
  const name = kind === "unlock" ? text.replace(/ unlocked!$/, "") : text;
  if (!pending.length) queueMicrotask(flush);
  const batch = pending.find(item => item.kind === kind);
  if (!batch) pending.push({ kind, names: [name] });
  else if (!batch.names.includes(name)) batch.names.push(name);
}
