// @vitest-environment happy-dom
// Boost meter must read the local cart at update time, not capture it at init.
//
// MAIN-1 Lever H made localCartForConnId a late-bound `let` stub in main.js: the cart
// factory assigns the real lookup after HUD.init already ran. Passing the reference by
// value froze the stub, so the meter's show-gate never saw a cart and the slab stayed
// display:none for the whole session (playtest §8, "boost bar is missing").

import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLocalCombo } from "../../src/stores/gameStore.js";

vi.mock("../../src/bootstrap.js", async (importOriginal) => ({
  ...(await importOriginal()),
  isWorldBootstrapped: () => true,
}));

const HUD = await import("../../src/hud.js");

const RUNNING = { phase: "running" };
const BOOST_CFG = { enabled: true, boostChargeTimeMs: 1500, boostCooldownMs: 200 };

describe("boost meter late binding", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("shows a short RAM window and a 2× reward, then resumes the normal tier label", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(2000);
    try {
      const cart = { boostPoweredExit: true, lastRamBoostTimeMs: 1900,
        boostChargeMultiplier: .82, ramBoostActiveUntilMs: 3900 };
      HUD.init({ detectGameMode: () => "solo", getIsTouchDevice: () => false,
        getBoostChargeCfg: () => BOOST_CFG, getLocalCart: () => cart });
      const update = () => HUD.update({ roundState: RUNNING, netSlots: [], menuVisible: false });
      update();
      const label = document.querySelector(".hud-boost-label");
      expect(label.textContent).toBe("RAM");
      setLocalCombo(2, 7000);
      cart.comboTier = 2;
      HUD.notePowerCombo();
      update();
      expect(label.textContent).toBe("ACTIVE");
      expect(document.querySelector(".hud-combo-tier").textContent).toBe("POWER RAM");
      expect(document.querySelector(".hud-combo-multiplier").textContent).toBe("2.0X");
      clock.mockReturnValue(3150);
      update();
      expect(document.querySelector(".hud-combo-tier").textContent).toBe("SAVAGE COUPON");
      clock.mockReturnValue(7000);
      update();
      expect(document.querySelector(".hud-combo-badge").classList.contains("active")).toBe(false);
    } finally {
      clock.mockRestore();
      setLocalCombo(0, 0);
    }
  });

  it("shows the meter when the cart lookup is assigned after init", () => {
    // * Mirrors main.js: the stub is what exists while HUD.init runs.
    let localCartForConnId = () => null;

    HUD.init({
      detectGameMode: () => "solo",
      getIsTouchDevice: () => false,
      getBoostChargeCfg: () => BOOST_CFG,
      getLocalCart: () => localCartForConnId(),
    });

    HUD.update({ roundState: RUNNING, netSlots: [], menuVisible: false });
    expect(document.querySelector(".hud-boost").style.display).toBe("none");

    // * createCartOrchestration hands the real lookup back after HUD.init.
    const cart = { isChargingBoost: false, boostCooldownUntilMs: 0 };
    localCartForConnId = () => cart;

    HUD.update({ roundState: RUNNING, netSlots: [], menuVisible: false });
    expect(document.querySelector(".hud-boost").style.display).toBe("flex");
  });

  it("uses the live charge for the Versus arc, number and drift label", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(2000);
    try {
      const cart = { isChargingBoost: true, driftEnabled: true, boostChargeStartedAtMs: 1250, driftUntilMs: 2200 };
      HUD.init({
        detectGameMode: () => "solo",
        getIsTouchDevice: () => false,
        getBoostChargeCfg: () => BOOST_CFG,
        getLocalCart: () => cart,
      });
      const update = () => HUD.update({ roundState: RUNNING, netSlots: [], menuVisible: false });
      const gauge = document.querySelector(".hud-boost");
      update();
      expect(gauge.style.getPropertyValue("--charge-arc")).toBe("90deg");
      expect(gauge.querySelector(".hud-boost-value").textContent).toBe("50");
      expect(gauge.querySelector(".hud-boost-label").textContent).toBe("DRIFT");
      cart.driftChargeSec = 0.2;
      cart.driftHopSeen = 1400;
      clock.mockReturnValue(2300);
      update();
      expect(gauge.dataset.powered).toBe("1");
      expect(gauge.querySelector(".hud-boost-label").textContent).toBe("POWER");
      clock.mockReturnValue(2750);
      update();
      expect(gauge.style.getPropertyValue("--charge-arc")).toBe("180deg");
      expect(gauge.querySelector(".hud-boost-label").textContent).toBe("FULL");
      expect(gauge.dataset.powered).toBeUndefined();
      Object.assign(cart, { isChargingBoost: false, ramBoostDurationMs: 1000,
        ramBoostActiveUntilMs: 3750, boostCooldownUntilMs: 3950 });
      for (const [now, state, value] of [[2750, "active", "100"], [3250, "active", "50"],
        [3750, "cooldown", "0"], [3850, "cooldown", "50"], [3950, "ready", "100"]]) {
        clock.mockReturnValue(now);
        update();
        expect(gauge.dataset.state).toBe(state);
        expect(gauge.querySelector(".hud-boost-value").textContent).toBe(value);
      }
      // A press too short to fire asks for a longer one, then the label returns.
      const label = gauge.querySelector(".hud-boost-label");
      HUD.noteBoostCancel();
      update();
      expect(label.textContent).toBe("HOLD");
      clock.mockReturnValue(4650);
      update();
      expect(label.textContent).toBe("BOOST");
    } finally {
      clock.mockRestore();
    }
  });

  it("stays hidden when a caller freezes the stub by value", () => {
    let localCartForConnId = () => null;

    // * The regression: passing the reference itself captures the stub forever.
    HUD.init({
      detectGameMode: () => "solo",
      getIsTouchDevice: () => false,
      getBoostChargeCfg: () => BOOST_CFG,
      getLocalCart: localCartForConnId,
    });

    localCartForConnId = () => ({ isChargingBoost: false, boostCooldownUntilMs: 0 });

    HUD.update({ roundState: RUNNING, netSlots: [], menuVisible: false });
    expect(document.querySelector(".hud-boost").style.display).toBe("none");
  });
});
