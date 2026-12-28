import { boostHint, boostReps, isShortBurst, lessons } from "./lessons.js";
import { showRing } from "../modeMotion.js";
import { enabled } from "../interfaceMotion.js";
import { CONFIG } from "../../config.js";
import {
  getEffectiveBoostChargeTimeMs,
  getEffectiveBoostCooldownMs,
} from "../../directives/directiveModifiers.js";
import { getInputMode } from "../../input.js";
import { updateBoostRing } from "../../touchControls.js";

const byId = id => document.getElementById(id);
const steps = lessons.map(() => byId("steps").appendChild(document.createElement("i")));
const keys = byId("keys");
const prompt = byId("prompt");
const status = byId("status");
const coach = byId("coach");
const ringHud = { root: byId("hud"), zoneMeter: status };
const dial = byId("dial");
const counters = byId("boost-reps");
const shortCount = byId("short-count");
const fullCount = byId("full-count");
let drawBoost;
if (enabled()) import("../boostDial.js").then(m => m.createBoostDial()).then(draw => { drawBoost = draw; }).catch(() => {});
const devices = {
  keyboard: ["W", "Shift", "D", "Space", "S"],
  gamepad: ["↑", "RT", "→", "A", "↓"],
  touch: ["↑", "BOOST", "→", "HOP", "↓"],
};
const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function repCount(el, count) {
  write(el, count + "/" + boostReps);
  el.parentElement.classList.toggle("complete", count === boostReps);
}

/** Kevin's line sits above the plain prompt. An empty line hides him. */
export function showCoach(line) {
  coach.hidden = !line;
  if (line) write(coach.querySelector("q"), line);
}

export function startCard({ index, info, short, full }, passed) {
  showRing(ringHud, null);
  dial.hidden = index !== 1 && index < lessons.length;
  document.documentElement.style.setProperty("--accent", info.color);
  byId("number").textContent = index >= lessons.length ? "OPEN DECK" : "LESSON 0" + (index + 1) + " / 06";
  document.querySelector("h1").textContent = info.title.toUpperCase();
  byId("goal").textContent = info.goal;
  counters.hidden = index !== 1;
  if (index === 1) {
    repCount(shortCount, short);
    repCount(fullCount, full);
  }
  steps.forEach((step, i) => { step.className = i === index ? "current" : passed.has(i) ? "passed" : ""; });
  byId("finish").hidden = true;
  document.querySelector("nav").hidden = false;
  prompt.classList.remove("success");

  write(status, "");
}

export function endCard(passed) {
  prompt.classList.remove("success");
  counters.hidden = true;
  dial.hidden = true;
  showRing(ringHud, null);
  write(status, "");
  byId("result").textContent = passed.size + " OF 6 LESSONS PASSED";
  document.querySelector("h2").textContent = passed.size === lessons.length ? "TRAINING COMPLETE" : "PRACTICE REVIEW";
  byId("repeat").textContent = passed.size === lessons.length ? "Replay" : "Practice skipped lessons";
  byId("finish").hidden = false;
  document.querySelector("nav").hidden = true;
  keys.replaceChildren();
  write(byId("hint"), getInputMode() === "gamepad" ? "Y · Practice   A · Solo   X · Replay   B · Menu" : "P · Practice   Enter · Solo   R · Replay");
}

export function showResult(index, result) {
  keys.replaceChildren();
  if (index === 5) { showRing(ringHud, null); write(status, result === "passed" ? "+1 POINT" : ""); }
  if (result === "passed") {
    if (index === 1) { dial.hidden = true; write(status, ""); }
    steps[index].className = "passed";
    prompt.classList.add("success");
    write(byId("hint"), lessons[index].success.toUpperCase());
  } else write(byId("hint"), "Returning to the deck");
}

export function guide(state, axis, player, now) {
  const { index, z, zone, rush } = state;
  const mode = getInputMode();
  const pad = mode === "gamepad";
  const labels = devices[mode] || devices.keyboard;
  const flags = [axis.forward > .1, axis.boostHeld, axis.turn < -.1, now - player.lastHopAtMs < 300, axis.forward < -.1];
  const distance = z - player.body.translation().z;
  let actions = [0], hint = "Drive forward", detail = "";
  if (index === 0) {
    detail = state.cleared + " / 3 GATES";
    if (state.cleared === 3) {
      actions = [4];
      hint = "Brake to stop";
    } else if (distance > state.gates[state.cleared] + .65) {
      actions = [];
      hint = "Circle back to the first lit gate";
    }
  }
  const boostChargeTimeMs = getEffectiveBoostChargeTimeMs();
  const boostCooldownMs = getEffectiveBoostCooldownMs();
  const pct = player.isChargingBoost ? Math.min(100, Math.floor((now - player.boostChargeStartedAtMs) / boostChargeTimeMs * 100)) : 0;
  const fired = player.ramBoostActiveUntilMs > now;
  const spent = fired || player.boostCooldownUntilMs > now;
  const boostState = fired ? "active" : spent ? "cooldown" : player.isChargingBoost ? "charging" : "ready";
  const fill = fired ? (player.ramBoostActiveUntilMs - now) / player.ramBoostDurationMs
    : spent ? 1 - (player.boostCooldownUntilMs - now) / boostCooldownMs
    : player.isChargingBoost ? pct / 100 : 1;
  updateBoostRing(fill * 100, boostState);
  if (index === 1 || index >= lessons.length) {
    if (spent) {
      detail = player.boostPoweredExit ? "POWERED EXIT" : player.boostChargeMultiplier >= 1 ? "FULL BOOST"
        : isShortBurst(player.boostChargeMultiplier) ? "SHORT BURST" : "PARTIAL BOOST";
      if (index === 1) detail += " · " + (Math.ceil((player.boostCooldownUntilMs - now) / 100) / 10).toFixed(1) + "s";
    } else if (player.driftUntilMs > now) {
      detail = player.isChargingBoost ? "DRIFT · " + pct + "%" : "DRIFT";
    } else detail = player.isChargingBoost ? "CHARGE " + pct + "%" : "BOOST READY";
    if (drawBoost && enabled()) {
      try {
        drawBoost(dial, boostState, Math.round(fill * 200), now);
      } catch { drawBoost = null; dial.replaceChildren(); }
    }
    actions = [1];
    if (index >= lessons.length) {
      actions = [0, 1, 3];
      hint = player.driftUntilMs > now ? "Hold boost through the turn" : "Drive · Boost · Hop";
    } else {
      repCount(shortCount, state.short);
      repCount(fullCount, state.full);
      if (spent) actions = [];
      hint = boostHint(state, player, spent, now);
    }
  }
  if (index === 2) {
    detail = state.cleared + " / 3 BARS";
    // Look along the player's travel, so a missed bar also works on the way back.
    const ahead = player.body.linvel().z > 2 ? -1 : 1;
    const gap = Math.min(...state.bars.map(bar => (bar - distance) * ahead).filter(d => d > -1.5));
    if (gap === Infinity) {
      actions = [];
      hint = "Turn back for the next bar";
    } else if (player.hopAirborne) {
      actions = [];
      hint = "Steer in the air";
    } else if (gap < 9) {
      actions = [0, 3];
      hint = "Hop now";
    } else hint = "Drive toward the next bar";
  }
  if (index === 3) {
    actions = state.hit ? [4] : [0];
    hint = state.hit ? "Brake" : "Drive straight at Kevin";
  }
  if (rush) {
    detail = state.banked + " BANKED · " + rush.slots[0].load + " ON BOARD";
    hint = state.banked + rush.slots[0].load >= 3 ? "Cross the green scanner" : "Drive through the bags";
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
  write(byId("next"), (pad ? "RB · " : "") + (index >= lessons.length ? "Results" : index === 5 ? "Finish" : "Skip"));
  actions.forEach((id, i) => {
    const key = keys.children[i] || keys.appendChild(document.createElement("kbd"));
    write(key, labels[id]);
    key.classList.toggle("down", flags[id]);
  });
  while (keys.children.length > actions.length) keys.lastElementChild.remove();
  write(status, detail);
  write(byId("hint"), hint);
}
