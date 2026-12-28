// @vitest-environment happy-dom
import { applyTapShove, correctAngle } from "../../src/physics/cartRaveCombat.js";
import { afterEach, expect, it, vi } from "vitest";
import { setLevelHazards, clearActiveCartContactsForCart, applyRammingImpulse, resolveCartRamCollision } from "../../src/simulation.js";
import { clearHostCollisionBatch, drainHostCollisionBatch } from "../../src/hostCollisionBatch.js";
import * as state from "../../src/stores/gameStore.js";

afterEach(() => {
  setLevelHazards(null);
  clearHostCollisionBatch();
  vi.restoreAllMocks();
  state.resetRoundToLobby();
});

function pair(a, b, liveA = 0, liveB = 0) {
  function cart(slot, speed, live) {
    const sign = slot ? 1 : -1;
    return {
      slotIndex: slot, _preStepLinvel: { x: 0, y: 0, z: sign * speed },
      body: {
        translation: () => ({ x: 0, y: 1, z: -sign }),
        rotation: () => ({ x: 0, y: slot, z: 0, w: 1 - slot }),
        linvel: () => ({ x: 0, y: 0, z: sign * live }),
        mass: () => 2,
      },
    };
  }
  return [cart(0, a, liveA), cart(1, b, liveB)];
}

function hit([a, b], host = true, initial = true, extra = {}) {
  const r = resolveCartRamCollision(a, b, 1000);
  const onRamContact = vi.fn();
  const onLocalHit = vi.fn();
  applyRammingImpulse(r.rammer, r.victim, r.rammerState, r.victimState,
    { localCart: r.rammer, onRamContact, onLocalHit, ...extra }, host, 1000, initial);
  if (!host && extra.localCart === r.victim) expect(onRamContact).not.toHaveBeenCalled();
  else expect(onRamContact).toHaveBeenCalledOnce();
  return Object.assign(r.rammer, { _testContact: onRamContact.mock.calls[0]?.[0], _testLocalHit: onLocalHit });
}

it("uses pre-contact horizontal motion to reject matched speeds in either order", () => {
  const [rear, front] = pair(22.6, -22.4, 19, -23);
  front._preStepLinvel.y = 9;
  expect(resolveCartRamCollision(rear, front)).toBeNull();
  expect(resolveCartRamCollision(front, rear)).toBeNull();
});

it("opens at 2× only on a powered, manually released launch with a fast direct shove", () => {
  function launch({ age = 110, speed = 21, powered = true, charge = .8, tier = 0, classic = true,
    initial = true, host = true, local = true } = {}) {
    const [a, b] = pair(speed, 0, speed, 0);
    Object.assign(a, { lastRamBoostTimeMs: 1000 - age, ramBoostActiveUntilMs: 2000,
      boostChargeMultiplier: charge, boostPoweredExit: powered, comboTier: tier });
    const onPowerCombo = vi.fn();
    hit([a, b], host, initial, { localCart: local ? a : b, allowsPowerCombo: () => classic, onPowerCombo });
    return { tier: a.comboTier, impulse: b.pendingRam?.impulse.z, cue: onPowerCombo.mock.calls.length };
  }
  const power = launch();
  expect(power).toMatchObject({ tier: 2, cue: 1 });
  expect(state.gameStore.getState().localComboMultiplier).toBe(2);
  expect(launch({ age: 500 })).toEqual(power);
  expect(launch({ classic: false })).toEqual({ ...power, tier: 1, cue: 0 });
  for (const options of [{ age: 501 }, { age: -1 }, { speed: 15 }, { powered: false },
    { charge: 1 }, { initial: false }]) {
    expect(launch(options)).toMatchObject({ tier: 1, cue: 0 });
  }
  expect(launch({ tier: 1 })).toMatchObject({ tier: 2, cue: 0 });
  expect(launch({ tier: 3 })).toMatchObject({ tier: 3, cue: 0 });
  expect(launch({ local: false })).toMatchObject({ tier: 2, cue: 0 });
  expect(launch({ host: false })).toEqual({ tier: 2, impulse: undefined, cue: 1 });
  expect(launch({ host: false, local: false })).toEqual({ tier: 0, impulse: undefined, cue: 0 });
});

it("limits the extra shove just above the tap threshold on both first and sustained hits", () => {
  for (const initial of [true, false]) {
    for (const boost of [false, true]) {
      for (const delta of [0.61, 1, 2]) {
        const [rear, front] = pair(22, delta - 22, 21, -21);
        front.cargoFullness01 = 3 / 8;
        if (boost) rear.ramBoostActiveUntilMs = 1100;
        const attacker = hit([rear, front], true, initial);
        const impulse = -front.pendingRam.impulse.z;
        expect(impulse).toBeGreaterThan(0);
        expect(impulse).toBeLessThanOrEqual(2 * 3.15 * delta * (boost ? 2.55 : 1) + 1e-6);
        expect(attacker._testContact.intensity).toBeCloseTo(impulse / 200);
      }
    }
  }
});

it("brings the shove back progressively between 2 and 4 m/s without exceeding a full hit", () => {
  const impulses = [2, 2.5, 3, 3.5, 4].map(delta => {
    const [rear, front] = pair(22, delta - 22, 20, -20);
    front.cargoFullness01 = 3 / 8;
    hit([rear, front]);
    return -front.pendingRam.impulse.z;
  });
  expect(impulses[1]).toBeGreaterThan(impulses[0]);
  expect(impulses[2]).toBeGreaterThan(impulses[1]);
  expect(impulses[2]).toBeLessThan(impulses[4]);
  expect(impulses[3]).toBeGreaterThanOrEqual(impulses[2]);
  expect(impulses[3]).toBeLessThanOrEqual(impulses[4]);
});

it("eases nitro into full force on first and sustained hits, with matching impact intensity", () => {
  // Baseline cargo, 2 kg target, 20 m/s live speed. At 3 m/s the ordinary
  // impulse is the floor for nitro. At 4 m/s the full multiplier applies.
  for (const [delta, expected] of [[2, 32.13], [2.5, 61.78846], [3, 109.45], [4, 321.3]]) {
    for (const initial of [true, false]) {
      const [rear, front] = pair(22, delta - 22, 20, -20);
      rear.ramBoostActiveUntilMs = 1100;
      front.cargoFullness01 = 3 / 8;
      const { _testContact: contact } = hit([rear, front], true, initial);
      expect(-front.pendingRam.impulse.z).toBeCloseTo(expected, 4);
      expect(contact.boosted).toBe(true);
      expect(contact.intensity).toBeCloseTo(Math.min(expected / 200, 1.35), 5);
    }
  }
});

it("uses the nitro ramp for an arrested impact cue without adding another shove", () => {
  const [rear, front] = pair(22, -19, 0, -20);
  rear.ramBoostActiveUntilMs = 1100;
  front.cargoFullness01 = 3 / 8;
  const { _testContact: contact } = hit([rear, front]);
  expect(front.pendingRam).toBeUndefined();
  expect(contact.intensity).toBeCloseTo(109.45 / 200, 5);
});

it("keeps full ordinary and boosted impacts for committed rear and glancing hits", () => {
  for (const boost of [false, true]) {
    for (const [forward, side] of [[0, 0], [18, 0], [22, 12]]) {
      const [rear, front] = pair(22, -forward, 20, -22);
      front._preStepLinvel.x = side;
      front.cargoFullness01 = 3 / 8;
      if (boost) rear.ramBoostActiveUntilMs = 1100;
      const { _testContact: contact } = hit([rear, front]);
      const expected = 2 * 3.15 * 20 * (boost ? 2.55 : 1);
      expect(front.pendingRam.impulse.z).toBeCloseTo(-expected);
      expect(contact.intensity).toBeCloseTo(Math.min(expected / 200, 1.35));
    }
  }
});

it("subtracts solver transfer and never adds the full floor to a live shove", () => {
  // Target 19 m/s, already gained 7 m/s, mass 2 kg.
  for (const live of [0, 1]) {
    const [a, b] = pair(10, 0, live, -7);
    hit([a, b]);
    expect(b.pendingRam.impulse.z).toBeCloseTo(-24);
  }
  const [a, b] = pair(10, 0, 0, -20);
  hit([a, b]);
  expect(b.pendingRam).toBeUndefined();
  expect(a.comboTier).toBeUndefined();
});

it("keeps weaker opposition one-sided in either contact order", () => {
  for (const reverse of [false, true]) {
    const [a, b] = pair(20, 2);
    expect(hit(reverse ? [b, a] : [a, b])).toBe(a);
    expect(a.pendingRam).toBeUndefined();
    expect(b.pendingRam.impulse.z).toBeLessThan(0);
  }
});

it("rebounds both carts, credits one hit and sends one collision", () => {
  const record = vi.spyOn(state, "recordHit");
  const [a, b] = pair(16, 16, -4, -4);
  hit([b, a]);
  // Each target is 13.6 m/s. Rapier already supplied 4 m/s to each cart.
  expect(a.pendingRam.impulse.z).toBeCloseTo(19.2);
  expect(b.pendingRam.impulse.z).toBeCloseTo(-19.2);
  expect(record).toHaveBeenCalledOnce();
  expect(drainHostCollisionBatch()).toMatchObject([{ clash: true }]);
});

it("caps a boosted hit at 20 m/s without equalizing the two rebounds", () => {
  const [a, b] = pair(20, 20);
  a.ramBoostActiveUntilMs = 1100;
  hit([a, b]);
  expect(a.pendingRam.impulse.z / 2).toBeCloseTo(17);
  expect(b.pendingRam.impulse.z / 2).toBeCloseTo(-20);
});

it("caps both boosted rebound targets at 20 m/s", () => {
  const [a, b] = pair(26, 26);
  a.ramBoostActiveUntilMs = b.ramBoostActiveUntilMs = 1100;
  hit([a, b]);
  expect(a.pendingRam.impulse.z / 2).toBeCloseTo(20);
  expect(b.pendingRam.impulse.z / 2).toBeCloseTo(-20);
});

it("requires nose alignment and skips extra force on sustained touches", () => {
  for (const initial of [false, true]) {
    const [a, b] = pair(16, 16);
    if (initial) a.body.rotation = b.body.rotation;
    hit([a, b], true, initial);
    expect(a.pendingRam).toBeUndefined();
    expect(b.pendingRam).toBeUndefined();
  }
});

it("never queues predicted rebounds or sends guest collisions", () => {
  const carts = pair(16, 16);
  hit(carts, false);
  for (const cart of carts) expect(cart.pendingRam).toBeUndefined();
  expect(drainHostCollisionBatch()).toHaveLength(0);
});

it("gives the heavier cart a smaller rebound speed", () => {
  const [a, b] = pair(16, 16);
  a.body.mass = () => 3;
  hit([a, b]);
  expect(a.pendingRam.impulse.z / 3).toBeLessThan(-b.pendingRam.impulse.z / 2);
});

it("keeps the original live shove when it exceeds the deficit", () => {
  const [a, b] = pair(10, 0, 6, -7);
  hit([a, b]);
  expect(b.pendingRam.impulse.z).toBeLessThan(-24);
});

it("only fills missing fast tap shoves in Cart Rave on the first host contact", () => {
  for (const level of ["classicRecord", "backrooms", "zanzibar", "rooftop", "testArena", "slickrockDivide", "lastCheckout"]) {
    setLevelHazards(null, level);
    for (const initial of [true, false]) {
      const [a, b] = pair(20, 0, 0, -60);
      a.ramBoostActiveUntilMs = 1100;
      a.boostChargeMultiplier = .3;
      hit([a, b], true, initial);
      if (level === "classicRecord" && initial) expect(b.pendingRam.impulse.z).toBe(-10);
      else expect(b.pendingRam).toBeUndefined();
      expect(b.raveRecoverySteps).toBeUndefined();
    }
  }
});

it("clears strong-hit recovery on reset and leaves other arenas alone", () => {
  for (const level of ["classicRecord", "backrooms"]) {
    setLevelHazards(null, level);
    const [a, b] = pair(22, 0);
    hit([a, b]);
    expect(b.raveRecoverySteps ?? 0).toBe(level === "classicRecord" ? 12 : 0);
    clearActiveCartContactsForCart(b);
    expect(b.raveRecoverySteps).toBe(0);
  }
});

it("keeps symmetric head-on clashes free of slot-order recovery asymmetry on Cart Rave", () => {
  setLevelHazards(null, "classicRecord");
  const [a, b] = pair(26, 26);
  hit([a, b]);
  expect(a.raveRecoverySteps ?? 0).toBe(0);
  expect(b.raveRecoverySteps ?? 0).toBe(0);
});

it("restores only reversed glancing shoves without adding momentum", () => {
  const [a, b] = pair(0, 0);
  a.body.translation = () => ({ x: 9, y: 1, z: 0 });
  b.body.translation = () => ({ x: 10, y: 1, z: 0 });
  a._preStepLinvel = { x: 12, y: 0, z: 16 };
  b.pendingRam = { impulse: { x: -6, y: 1, z: 8 } };
  expect(correctAngle(a, b)).toBe(true);
  expect(b.pendingRam.impulse).toEqual({ x: 6, y: 1, z: 8 });
  expect(b.pendingRam.moment).toBe(8);
  expect(correctAngle(a, b)).toBe(false);
  a._preStepLinvel.x = -12;
  b.pendingRam.impulse.x = -6;
  expect(correctAngle(a, b)).toBe(false);
});

it("leaves slow taps and fully charged hits alone", () => {
  const [a, b] = pair(15, 0);
  a.ramBoostActiveUntilMs = 1100;
  a.boostChargeMultiplier = .3;
  applyTapShove(a, b, 1000);
  expect(b.pendingRam).toBeUndefined();
  a._preStepLinvel.z = -30;
  a.boostChargeMultiplier = 1;
  applyTapShove(a, b, 1000);
  expect(b.pendingRam).toBeUndefined();
});

it("emits boosted clash presentation when an unboosted faster rammer clashes with a boosting victim", () => {
  const [a, b] = pair(20, 16);
  b.ramBoostActiveUntilMs = 1100;
  const r = resolveCartRamCollision(a, b, 1000);
  expect(r.rammer).toBe(a);
  expect(r.victim).toBe(b);
  const onRamContact = vi.fn();
  const onLocalHit = vi.fn();
  applyRammingImpulse(r.rammer, r.victim, r.rammerState, r.victimState,
    { localCart: r.rammer, onRamContact, onLocalHit }, true, 1000, true);
  expect(onRamContact).toHaveBeenCalledOnce();
  expect(onRamContact.mock.calls[0][0]).toMatchObject({ boosted: true, clash: true });
  expect(onRamContact.mock.calls[0][0].intensity).toBeGreaterThan(1);
  expect(drainHostCollisionBatch()).toMatchObject([{ isBoosting: true, clash: true }]);
  expect(onLocalHit).toHaveBeenCalledWith(b.slotIndex, false, onRamContact.mock.calls[0][0].intensity);
});

it("breaks exact-speed head-on ties in favor of the boosting cart regardless of slot index", () => {
  for (const boostSlot of [0, 1]) {
    for (const reverse of [false, true]) {
      const [a, b] = pair(18, 18);
      (boostSlot === 0 ? a : b).ramBoostActiveUntilMs = 1100;
      const r = resolveCartRamCollision(reverse ? b : a, reverse ? a : b, 1000);
      expect(r.rammer.slotIndex).toBe(boostSlot);
    }
  }
});

it("guards zero and non-finite body mass or live velocity from producing NaN clash impulses", () => {
  for (const badMass of [0, -2, NaN, Infinity]) {
    const [a, b] = pair(16, 16);
    a.body.mass = () => badMass;
    b.body.mass = () => badMass;
    const r = resolveCartRamCollision(a, b, 1000);
    const onRamContact = vi.fn();
    applyRammingImpulse(r.rammer, r.victim, r.rammerState, r.victimState,
      { localCart: r.rammer, onRamContact }, true, 1000, true);
    expect(Number.isFinite(a.pendingRam.impulse.z)).toBe(true);
    expect(Number.isFinite(b.pendingRam.impulse.z)).toBe(true);
    expect(Number.isFinite(onRamContact.mock.calls[0][0].intensity)).toBe(true);
  }
  clearHostCollisionBatch();
  const [a, b] = pair(16, 16);
  a.body.linvel = () => ({ x: 0, y: 0, z: NaN });
  b.body.linvel = () => ({ x: 0, y: 0, z: NaN });
  const r = resolveCartRamCollision(a, b, 1000);
  const onRamContact = vi.fn();
  applyRammingImpulse(r.rammer, r.victim, r.rammerState, r.victimState,
    { localCart: r.rammer, onRamContact }, true, 1000, true);
  expect(a.pendingRam).toBeUndefined();
  expect(b.pendingRam).toBeUndefined();
  expect(Number.isFinite(onRamContact.mock.calls[0][0].intensity)).toBe(true);
  const events = drainHostCollisionBatch();
  expect(events).toHaveLength(1);
  expect(Number.isFinite(events[0].intensity)).toBe(true);
});

it("does not asymmetrically apply Cart Rave tap shove on a symmetric head-on clash", () => {
  setLevelHazards(null, "classicRecord");
  const [a, b] = pair(20, 20, -25, -25);
  a.ramBoostActiveUntilMs = b.ramBoostActiveUntilMs = 1100;
  a.boostChargeMultiplier = b.boostChargeMultiplier = .3;
  hit([a, b], true, true);
  expect(a.pendingRam).toBeUndefined();
  expect(b.pendingRam).toBeUndefined();
});
