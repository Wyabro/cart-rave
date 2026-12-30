// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/bootstrap.js", async (original) => ({
  ...(await original()),
  isWorldBootstrapped: () => true,
}));

const HUD = await import("../../src/hud.js");
const netSlots = [
  { name: "RampRat", kind: "npc" },
  { name: "Wyatt", kind: "human", connId: "me" },
  { name: "CouponCrusher", kind: "npc" },
  { name: "WipeOut", kind: "npc" },
];

function tick(carts, scores = [8, 0, 18, 4], phase = "running", slots = netSlots) {
  HUD.update({
    netSlots: slots, allCarts: carts, youConnId: "me", menuVisible: false,
    roundState: { phase, scores, startedAtMs: 1000, totalRoundMs: 150000 },
  });
}

const levels = () => [...document.querySelectorAll(".hud-scoreBox")].map(box => {
  const meter = box.querySelector('[role="meter"]');
  return meter.hidden ? null : [box.querySelector(".hud-scoreLabel").textContent, Number(meter.getAttribute("aria-valuenow"))];
});

describe("scoreboard cargo", () => {
  let carts;
  beforeEach(() => {
    document.body.innerHTML = "";
    HUD.init({ detectGameMode: () => "friends", getIsTouchDevice: () => false });
    carts = [0, 3, 5, 8].map(lifeCargoPoints => ({ lifeCargoPoints }));
  });

  it.each(["menu", "podium", "lobby"])("clears cargo on %s and repaints the same load", phase => {
    tick(carts);
    const previous = levels();
    if (phase === "menu") HUD.hideGameplayElements();
    else tick(carts, undefined, phase);
    expect(levels()).toEqual([null, null, null, null]);
    tick(carts);
    expect(levels()).toEqual(previous);
  });

  it("follows seats through local-first ordering and changes of rank", () => {
    tick(carts);
    expect(levels()).toEqual([["Wyatt", 1], ["CouponCrusher", 2], ["RampRat", 0], ["WipeOut", 3]]);
    tick(carts, [22, 0, 18, 19]);
    expect(levels()).toEqual([["Wyatt", 1], ["RampRat", 0], ["WipeOut", 3], ["CouponCrusher", 2]]);
    const meter = document.querySelector('.hud-scoreBox.isLocal [role="meter"]');
    expect(meter.getAttribute("aria-label")).toContain("Wyatt");
    expect(meter.getAttribute("aria-valuemax")).toBe("3");
  });

  it("shows spills and restocks without changing the player's points", () => {
    tick(carts);
    for (const [points, level] of [[8, 3], [0, 0], [3, 1]]) {
      carts[1].lifeCargoPoints = points;
      tick(carts);
      expect(levels()[0]).toEqual(["Wyatt", level]);
      expect(document.querySelector(".hud-scoreBox.isLocal .hud-scoreValue").textContent).toBe("0");
    }
  });

  it("clears stale meters for missing carts, spectators and pregame rows", () => {
    tick(carts);
    tick([null, undefined, {}, { lifeCargoPoints: 8, isSuddenDeathSpectator: true }]);
    expect(levels()).toEqual([null, null, null, null]);
    tick(carts, undefined, "running", [null, netSlots[1], { kind: "empty" }]);
    expect(levels()).toEqual([["Wyatt", 1], null, null, null]);
    tick(carts);
    expect(levels()[0]).toEqual(["Wyatt", 1]);
    tick(carts, undefined, "countdown");
    expect(levels()).toEqual([null, null, null, null]);
  });
});
