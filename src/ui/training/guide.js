import { lessons } from "./lessons.js";
import { showRing } from "../modeMotion.js";
import { enabled } from "../interfaceMotion.js";
import { CONFIG } from "../../config.js";
import { getInputMode } from "../../input.js";

const byId = id => document.getElementById(id);
const steps = lessons.map(() => byId("steps").appendChild(document.createElement("i")));
const keys = byId("keys");
const prompt = byId("prompt");
const status = byId("status");
const ringHud = { root: byId("hud"), zoneMeter: status };
const dial = byId("dial");
let drawBoost;
if (enabled()) import("../boostDial.js").then(m => m.createBoostDial()).then(draw => { drawBoost = draw; }).catch(() => {});
const devices = {
  keyboard: ["W", "Shift", "D", "Space", "S"],
  gamepad: ["↑", "RT", "→", "A", "↓"],
  touch: ["↑", "BOOST", "→", "HOP", "↓"],
};
const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };

export function startCard(index, passed) {
  const info = lessons[index];
  showRing(ringHud, null);
  dial.hidden = index !== 1;
  document.documentElement.style.setProperty("--accent", info.color);
  byId("number").textContent = "LESSON 0" + (index + 1) + " / 06";
  document.querySelector("h1").textContent = info.title.toUpperCase();
  byId("goal").textContent = info.goal;
  steps.forEach((step, i) => { step.className = i === index ? "current" : passed.has(i) ? "passed" : ""; });
  byId("finish").hidden = true;
  document.querySelector("nav").hidden = false;
  prompt.classList.remove("success");

  write(status, "");
}

export function endCard(passed) {
  prompt.classList.remove("success");
  byId("result").textContent = passed.size + " OF 6 LESSONS PASSED";
  document.querySelector("h2").textContent = passed.size === lessons.length ? "TRAINING COMPLETE" : "PRACTICE REVIEW";
  byId("repeat").textContent = passed.size === lessons.length ? "Replay" : "Practice skipped lessons";
  byId("finish").hidden = false;
  document.querySelector("nav").hidden = true;
  keys.replaceChildren();
  write(byId("hint"), getInputMode() === "gamepad" ? "A · Play Solo     X · Replay     B · Menu" : "Enter · Play Solo     R · Replay");
}

export function showResult(index, result) {
  keys.replaceChildren();
  if (index === 5) { showRing(ringHud, null); write(status, result === "passed" ? "+1 POINT" : ""); }
  if (result === "passed") {
    steps[index].className = "passed";
    prompt.classList.add("success");
    write(byId("hint"), lessons[index].success.toUpperCase());
  } else write(byId("hint"), result + " · Try again");
}

export function guide(state, axis, player, now) {
  const { index, z, zone, rush } = state;
  const mode = getInputMode();
  const pad = mode === "gamepad";
  const labels = devices[mode] || devices.keyboard;
  const flags = [axis.forward > .1, axis.boostHeld, axis.turn < -.1, now - player.lastHopAtMs < 300, axis.forward < -.1];
  const distance = z - player.body.translation().z;
  let actions = [0], hint = "Drive forward", detail = "";
  if (index === 0) detail = state.cleared + " / 3 GATES";
  if (index === 1) {
    const duration = CONFIG.cart.ramBoost.boostCharge.boostChargeTimeMs;
    const pct = player.isChargingBoost ? Math.min(100, Math.floor((now - player.boostChargeStartedAtMs) / duration * 100)) : 0;
    const fired = player.ramBoostActiveUntilMs > now && player.boostChargeMultiplier >= .99;
    detail = fired ? "BOOST" : "CHARGE   " + pct + "%";
    if (drawBoost && enabled()) {
      const fill = fired ? (player.ramBoostActiveUntilMs - now) / player.ramBoostDurationMs : pct / 100;
      try {
        drawBoost(dial, fired ? "active" : player.isChargingBoost ? "charging" : "ready", Math.round(fill * 200), now);
      } catch { drawBoost = null; dial.replaceChildren(); }
    }
    actions = fired ? [0] : pct < 50 ? [1] : [0, 1];
    hint = fired ? "Drive through the gold gate" : pct < 50 ? "Hold boost to charge" : "Drive and keep holding boost";
  }
  if (index === 2) {
    hint = "Build speed";
    if (distance > 11) {
      actions = [0, 2, 3];
      hint = distance < 21 ? "Get ready to turn and hop" : "Turn right and tap hop";
    }
    if (state.drifted) { actions = [0]; hint = "Straighten out"; detail = "DRIFT"; }
  }
  if (index === 3) {
    actions = state.hit ? [4] : [0];
    hint = state.hit ? "Brake" : "Drive straight at the bot";
  }
  if (rush) {
    detail = (rush.slots[0].receipt?.values.length ?? rush.slots[0].load) + " / 3 BAGS";
    hint = rush.slots[0].load === 3 ? "Cross the green scanner" : "Drive through the bags";
  }
  if (zone) {
    detail = Math.floor(zone.personalProgress01 * 100) + "%  " + (zone.personalInside ? "SCORING" : state.elapsed ? "HELD" : "BLUE LIGHT");
    showRing(ringHud, { ...zone, personalRemainingMs: (1 - zone.personalProgress01) * CONFIG.modes.blueLightSpecial.accrualMs });
    if (zone.personalInside || (distance > 3 && distance < 16 && player.body.linvel().z < -10)) {
      hint = "Release and stay in the ring";
    } else if (player.body.translation().z < zone.zoneZ) {
      actions = [4];
      hint = "Reverse into the ring";
    } else hint = "Drive into the blue ring";
  }
  if (state.waiting) { actions = []; hint = "Release controls to start"; }
  write(byId("again"), pad ? "X · Retry" : "Retry");
  write(byId("next"), (pad ? "RB · " : "") + (index === 5 ? "Finish" : "Skip"));
  actions.forEach((id, i) => {
    const key = keys.children[i] || keys.appendChild(document.createElement("kbd"));
    write(key, labels[id]);
    key.classList.toggle("down", flags[id]);
  });
  while (keys.children.length > actions.length) keys.lastElementChild.remove();
  write(status, detail);
  write(byId("hint"), hint);
}
