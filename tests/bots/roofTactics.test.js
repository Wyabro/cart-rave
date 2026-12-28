import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gameStore } from "../../src/stores/gameStore.js";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import { getActiveAiDifficulty, setActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { setLevelHazards } from "../../src/simulation.js";
import { _scratchLinvel, _scratchPos, _scratchRot, setStepRoundNowMs } from "../../src/physics/stepState.js";
import { getAiAxis } from "../../src/bots/brain.js";
import { pickAiTarget, setAiZoneObjective } from "../../src/bots/goals.js";
import { roofTactic } from "../../src/bots/roofTactics.js";

const roof = getNightShiftBlockoutHazards();
const start = 50000;
const slots = [{kind:"human", connId:"player"}, {kind:"npc"}];
const previous = getActiveAiDifficulty();
function cart(slotIndex, x, z, vz = 0) {
  const p = { x, y: roof.sampleFloorY(x, z) + .375, z };
  return { slotIndex, body: { translation: () => p, linvel: () => ({ x:0, y:0, z:vz }) } };
}
function choose(bot, player, elapsed, difficulty = "hard") {
  setStepRoundNowMs(start + elapsed);
  return roofTactic(roof, bot, bot.body.translation(), [player, bot], {humanSlot:0}, difficulty);
}

beforeEach(() => {
  setLevelHazards(roof, "rooftop");
  gameStore.setState({roundStartedAtMs:start});
  setActiveAiDifficulty("hard");
});
afterEach(() => {
  setLevelHazards(null);
  setAiZoneObjective(null);
  setStepRoundNowMs(undefined);
  gameStore.getState().resetRoundToLobby();
  setActiveAiDifficulty(previous);
  vi.restoreAllMocks();
});

it("uses real driver inputs to hold, ram inward and release the goal after contact", () => {
  vi.spyOn(Math,"random").mockReturnValue(.5);
  const player = cart(0,0,12), bot = cart(1,0,22);
  Object.assign(_scratchPos,bot.body.translation());
  Object.assign(_scratchLinvel,bot.body.linvel());
  Object.assign(_scratchRot,{x:0,y:0,z:0,w:1});
  const tick = elapsed => {
    setStepRoundNowMs(start + elapsed);
    return getAiAxis(elapsed,bot,[player,bot],slots);
  };
  expect(tick(11900).forward).toBe(0);
  expect(bot.aiTarget?.tactic).toBe("fanWait");
  expect(tick(12850).forward).toBeGreaterThan(.8);
  expect(bot.aiTarget).toMatchObject({tactic:"fanRam", targetSlot:0});
  bot.lastRamTimeMs = 12855;
  tick(12870);
  expect(bot.aiTarget?.tactic).toBe("roofRunUp");
});

it("sets up from a flank and avoids chasing a missed launch", () => {
  const player = cart(0,0,12);
  expect(choose(cart(1,9,14),player,10400)).toMatchObject({tactic:"fanSetup",x:0,z:18});
  for (const t of [1000,13490,13750]) expect(choose(cart(1,0,22),player,t)).toBeNull();
  for (const mode of ["easy","medium"]) expect(choose(cart(1,0,22),player,12700,mode)).toBeNull();
  player.body.translation().y = 12;
  expect(choose(cart(1,0,22),player,12700)).toBeNull();
});

it("sidesteps a real inbound threat but ignores a pass, retreat or Easy difficulty", () => {
  const bot = cart(1,0,12);
  const incoming = cart(0,0,21,-18);
  for (const mode of ["medium","hard"]) {
    const goal = choose(bot,incoming,12200,mode);
    expect(goal?.tactic).toBe("fanDodge");
    expect(Math.abs(goal.x)).toBeGreaterThan(4);
    expect(goal.z).toBeGreaterThan(12);
  }
  expect(choose(bot,incoming,12200,"easy")).toBeNull();
  expect(choose(bot,cart(0,6,21,-18),12200)).toBeNull();
  expect(choose(bot,cart(0,0,21,18),12200)).toBeNull();
});

it("takes a side ramp at a bank defender and avoids an outward dive", () => {
  for (const side of [-1,1]) {
    const player = cart(0,side*28,6);
    expect(choose(cart(1,side*28,26),player,3000)?.tactic).toBe("bankRam");
    expect(choose(cart(1,side*12,6),player,3000)).toBeNull();
  }
});

it("keeps the zone objective even with a perfect fan line", () => {
  const bot = cart(1,0,22);
  Object.assign(_scratchPos,bot.body.translation());
  setStepRoundNowMs(start + 12700);
  setAiZoneObjective(() => ({count:5, index:0, zoneX:23.1, zoneZ:0, remainingMs:15000}));
  getAiAxis(12700,bot,[cart(0,0,12),bot],slots);
  expect(bot.aiTarget.zoneIndex).toBe(0);
});

function match() {
  const carts = [cart(0, 0, 12), cart(1, 0, 22), cart(2, 5, 21), cart(3, -14, 12)];
  const seats = [...slots, {kind:"npc"}, {kind:"npc"}];
  const bot = carts[1];
  vi.spyOn(Math, "random").mockReturnValue(.05);
  const decide = now => {
    setStepRoundNowMs(start + now);
    bot.aiTarget = pickAiTarget(bot, bot.body.translation(), carts, seats, now, 1);
    return bot.aiTarget;
  };
  return { carts, bot, decide };
}

it("redirects the third hunter, commits briefly and releases a lost rival", () => {
  const { carts, decide } = match();
  carts[2].aiTarget = carts[3].aiTarget = {targetSlot:0};
  const first = decide(2000);
  expect(first).toMatchObject({ tactic:"roofDuel", targetSlot:2, aiDriveIntent:"chase" });
  carts[2].aiTarget = carts[3].aiTarget = null;
  expect(decide(2300)).toMatchObject({ targetSlot:2, untilMs:first.untilMs });
  carts[2].respawnAtMs = 4500;
  expect(decide(2500).targetSlot).toBe(0);
});

it("takes a closer bot over a contested player but keeps a clean fan attack", () => {
  const { carts, decide } = match();
  carts[2].aiTarget = {targetSlot:0};
  expect(decide(2000).targetSlot).toBe(2);
  expect(decide(12850)).toMatchObject({ tactic:"fanRam", targetSlot:0 });
  carts[3].aiTarget = {targetSlot:0};
  expect(decide(12900).targetSlot).toBe(2);
});

it("ignores launched, falling and spectator rivals and leaves lower tiers alone", () => {
  const { carts, decide } = match();
  carts[2].aiTarget = carts[3].aiTarget = {targetSlot:0};
  carts[2].body.translation().y = 35;
  carts[3].body.translation().y = -4;
  expect(decide(2000).targetSlot).toBe(0);
  carts[2].body.translation().y = .375;
  carts[2].isSuddenDeathSpectator = true;
  expect(decide(2500).targetSlot).toBe(0);
  carts[2].isSuddenDeathSpectator = false;
  carts[3].body.translation().y = .375;
  for (const tier of ["medium","easy"]) {
    setActiveAiDifficulty(tier);
    expect(decide(3000).targetSlot).toBe(0);
  }
});
