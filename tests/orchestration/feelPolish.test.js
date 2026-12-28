// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as animations from "../../src/animations.js";
import { Object3D, PerspectiveCamera } from "three";
import { initCameraFollow } from "../../src/camera.js";
import { contactPresentation } from "../../src/orchestration/simPresentation.js";
import {
  createCartOrchestration,
  killConfirmRateForComboTier,
} from "../../src/orchestration/cartOrchestration.js";
import * as Netcode from "../../src/netcode.js";
import * as HUD from "../../src/hud.js";
import * as AudioManager from "../../src/audioManager.js";
import * as GameState from "../../src/stores/gameStore.js";
import * as Input from "../../src/input.js";
import { CONFIG } from "../../src/config.js";

describe("FEEL-POLISH-1", () => {
  let cart;
  let orch;
  let camera;
  let nowMs;

  function makeCart() {
    return {
      slotIndex: 0,
      lastHopAtMs: 0,
      comboTier: 0,
      comboExpiryMs: 0,
      spawn: { x: 0, y: 1, z: 0 },
      body: {
        translation: () => ({ x: 0, y: 1, z: 0 }),
        rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
        applyImpulse: vi.fn(),
        setTranslation: vi.fn(),
        setRotation: vi.fn(),
        setLinvel: vi.fn(),
        setAngvel: vi.fn(),
        wakeUp: vi.fn(),
      },
    };
  }

  beforeEach(() => {
    nowMs = 1000;
    GameState.setRoundPhase("running");
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.spyOn(Netcode, "getYouConnId").mockReturnValue("me");
    vi.spyOn(Netcode, "strictSlotIndexForConn").mockReturnValue(0);
    vi.spyOn(AudioManager, "playSfx").mockImplementation(() => null);
    vi.spyOn(AudioManager, "duckMusic").mockImplementation(() => {});
    vi.spyOn(AudioManager, "pulseMusicLowPass").mockImplementation(() => {});
    vi.spyOn(Input, "requestHop").mockImplementation(() => {});

    cart = makeCart();
    camera = new PerspectiveCamera(55);
    initCameraFollow(camera, CONFIG.camera);
    orch = createCartOrchestration({
      camera,
      getAllCartsRef: () => [cart],
      getWorld: () => null,
      getFxPass: () => null,
      getHud: () => ({
        showKillConfirm: vi.fn(),
        showScoreFloat: vi.fn(),
        showDoomedFeedback: vi.fn(),
      }),
    });
  });

  afterEach(() => {
    GameState.resetRoundToLobby();
    vi.restoreAllMocks();
  });

  it("directs local recoil away from the contact and ignores remote-only rams", () => {
    const { onRamContact, onEnvironmentImpact } = contactPresentation({
      onCartImpactSquash: orch.squashCartsOnImpact,
    });
    const other = makeCart();
    const { kickVelocity } = camera.userData.followState;
    const hit = { isHost: true, localCart: cart, fromX: 1, fromZ: 0, intensity: 0.5 };
    onRamContact({ ...hit, rammer: other, victim: makeCart() });
    expect(kickVelocity.length()).toBe(0);
    onRamContact({ ...hit, rammer: other, victim: cart });
    expect(kickVelocity.x).toBeLessThan(0);
    kickVelocity.setScalar(0);
    onRamContact({ ...hit, rammer: cart, victim: other });
    expect(kickVelocity.x).toBeGreaterThan(0);
    cart._preStepLinvel = { x: 0, y: 0, z: -9 };
    cart.body.linvel = () => ({ x: 0, y: 0, z: -1 });
    onEnvironmentImpact({ cart, intensity: 0.8, type: "edge" });
    expect(kickVelocity.z).toBeGreaterThan(0);
    expect(cart.body.applyImpulse).not.toHaveBeenCalled();
  });

  describe("hop input buffer", () => {
    it("buffers a hop pressed just before cooldown ends and fires on the first eligible tick", () => {
      cart.lastHopAtMs = 580; // 420ms elapsed (< 500ms cooldown)
      expect(orch.attemptLocalHop(1000)).toBe(false);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();

      // Still on cooldown at 1050ms.
      expect(orch.drainBufferedLocalHop(1050)).toBe(false);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();

      // Cooldown clears at 1080ms (within 110ms buffer window ending 1110ms).
      expect(orch.drainBufferedLocalHop(1080)).toBe(true);
      expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);
      expect(Input.requestHop).toHaveBeenCalledTimes(1);

      // Buffer is consumed — subsequent ticks do not re-fire.
      expect(orch.drainBufferedLocalHop(1090)).toBe(false);
      expect(cart.body.applyImpulse).toHaveBeenCalledTimes(1);
    });

    it("expires buffered hop after bufferMs without firing", () => {
      cart.lastHopAtMs = 700; // cooldown won't clear until 1200ms
      expect(orch.attemptLocalHop(1000)).toBe(false);
      expect(orch.drainBufferedLocalHop(1120)).toBe(false);
      expect(orch.drainBufferedLocalHop(1250)).toBe(false);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();
    });

    it("clears buffered hop on death or respawn", () => {
      cart.lastHopAtMs = 580;
      orch.attemptLocalHop(1000);
      orch.onLocalDoomed({ victimSlotIndex: 0 });
      expect(orch.drainBufferedLocalHop(1090)).toBe(false);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();

      orch.attemptLocalHop(1000);
      orch.teleportCartToSpawn(0);
      expect(orch.drainBufferedLocalHop(1090)).toBe(false);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();
    });
  });

  it("resolves a guest T-bone in each cart's local axes without a camera target", () => {
    const pulse = vi.spyOn(animations, "animateCartImpactSquash").mockReturnValue(null);
    const a = { mesh: new Object3D(), slotIndex: 1 };
    const b = { mesh: new Object3D(), slotIndex: 2 };
    a.mesh.position.x = -2;
    a.mesh.rotation.y = -Math.PI / 2;
    orch.squashCartsOnImpact(a, b, 1);
    expect(pulse).toHaveBeenCalledWith(b.mesh, 1.1, { axis: "x" });
    expect(pulse).toHaveBeenCalledWith(a.mesh, .6, { axis: "z" });
  });

  describe("2-tier presentation-only hitstop", () => {
    it("shortens the freeze for lighter boosted impacts without changing the rigid body", () => {
      orch.triggerLocalRamShake(.55, true);
      expect(orch.getHitStop().until).toBe(1017);
      expect(orch.getHitStop().blendUntil).toBe(1050);
      nowMs += 700;
      orch.triggerLocalRamShake(.65, true);
      expect(orch.getHitStop().until).toBe(1723);
      expect(cart.body.applyImpulse).not.toHaveBeenCalled();
    });

    it("bases a KO on the last shove of that victim and the earned tier", () => {
      const other = makeCart();
      other.slotIndex = 1;
      const pair = createCartOrchestration({
        camera, getAllCartsRef: () => [cart, other], getWorld: () => null,
        getFxPass: () => null, getHud: () => null,
      });
      pair.squashCartsOnImpact(cart, other, .2, 1, 0);
      pair.onLocalKoConfirm(1);
      expect(pair.getHitStop().until).toBe(1056);
      const light = pair.getKillFlash().strength;
      nowMs += 4000;
      cart.comboTier = 3;
      cart.comboExpiryMs = nowMs + 1500;
      pair.squashCartsOnImpact(cart, other, 1, 1, 0);
      pair.onLocalKoConfirm(1);
      expect(pair.getHitStop().until).toBe(5080);
      expect(pair.getKillFlash().strength).toBeGreaterThan(light);
    });

    it("arms a 30ms micro-hitstop on heavy boosted rams only", () => {
      // Non-boosted high intensity: no hitstop.
      orch.triggerLocalRamShake(0.9, false);
      expect(orch.getHitStop().until).toBe(0);

      // Boosted below threshold: no hitstop.
      orch.triggerLocalRamShake(0.4, true);
      expect(orch.getHitStop().until).toBe(0);

      // Boosted above threshold: arms 30ms micro-hitstop + 60ms blend.
      orch.triggerLocalRamShake(0.75, true);
      expect(orch.getHitStop().until).toBe(1000 + CONFIG.ramming.fx.heavyHitStopMs);
      expect(orch.getHitStop().blendUntil).toBe(
        1000 + CONFIG.ramming.fx.heavyHitStopMs + CONFIG.ramming.fx.heavyHitStopBlendMs,
      );
    });

    it("spaces boosted freezes by 600 ms and lets a KO override the cooldown", () => {
      orch.triggerLocalRamShake(.9, true);
      nowMs = 1599;
      orch.triggerLocalRamShake(.9, true);
      expect(orch.getHitStop().until).toBe(1030);
      nowMs = 1600;
      orch.triggerLocalRamShake(.9, true);
      expect(orch.getHitStop().until).toBe(1630);
      nowMs = 1610;
      orch.onLocalKoConfirm(1);
      expect(orch.getHitStop().until).toBe(1690);
    });

    it("uses 600 ms between heavy freezes when the cooldown is omitted", () => {
      const fx = CONFIG.ramming.fx;
      const previous = fx.heavyHitStopCooldownMs;
      try {
        delete fx.heavyHitStopCooldownMs;
        orch.triggerLocalRamShake(.9, true);
        nowMs = 1599;
        orch.triggerLocalRamShake(.9, true);
        expect(orch.getHitStop().until).toBe(1030);
        nowMs = 1600;
        orch.triggerLocalRamShake(.9, true);
        expect(orch.getHitStop().until).toBe(1630);
      } finally {
        fx.heavyHitStopCooldownMs = previous;
      }
    });

    it("never shortens an active 80ms KO hitstop when a heavy ram fires right after", () => {
      orch.onLocalKoConfirm(1);
      const koUntil = orch.getHitStop().until;
      expect(koUntil).toBe(1080);

      nowMs = 1010;
      orch.triggerLocalRamShake(0.9, true);
      expect(orch.getHitStop().until).toBe(koUntil);
    });

    it("skips hitstop under prefers-reduced-motion", () => {
      vi.spyOn(window, "matchMedia").mockReturnValue(
        /** @type {any} */ ({ matches: true }),
      );
      orch.triggerLocalRamShake(0.9, true);
      expect(orch.getHitStop().until).toBe(0);
    });
  });

  describe("incoming ram feedback", () => {
    it.each([[0, -1, "FRONT"], [0, 1, "REAR"], [-1, 0, "LEFT"], [1, 0, "RIGHT"], [0, 0, ""]])(
      "labels a hit from %s, %s with the attacking slot",
      (x, z, side) => {
        vi.spyOn(Netcode, "getNetSlots").mockReturnValue([{ name: "Me" }, { name: "Rival", color: "p2" }]);
        const cue = vi.spyOn(HUD, "showIncomingRam").mockImplementation(() => {});
        orch.triggerLocalHitTaken(0.65, true, x, z, 1);
        expect(cue).toHaveBeenCalledWith(expect.objectContaining({
          name: "Rival", side, intensity: 0.65, isBoosting: true,
        }));
      },
    );

    it("ignores glancing hits, unknown attackers, self hits and respawn contacts", () => {
      vi.spyOn(Netcode, "getNetSlots").mockReturnValue([{ name: "Me" }, { name: "Rival" }]);
      const cue = vi.spyOn(HUD, "showIncomingRam").mockImplementation(() => {});
      orch.triggerLocalHitTaken(0.01, false, 1, 0, 1);
      orch.triggerLocalHitTaken(0.4, false, 1, 0, 0);
      orch.triggerLocalHitTaken(0.4, false, 1, 0);
      cart.respawnAtMs = 1800;
      orch.triggerLocalHitTaken(0.4, false, 1, 0, 1);
      expect(cue).not.toHaveBeenCalled();
    });
  });

  describe("audio feedback polish", () => {
    it("escalates killConfirm playback rate by combo tier and clamps at tier 4+", () => {
      expect(killConfirmRateForComboTier(0)).toBe(1.0);
      expect(killConfirmRateForComboTier(1)).toBe(1.0);
      expect(killConfirmRateForComboTier(2)).toBe(1.08);
      expect(killConfirmRateForComboTier(3)).toBe(1.16);
      expect(killConfirmRateForComboTier(4)).toBe(1.25);
      expect(killConfirmRateForComboTier(9)).toBe(1.25);

      orch.onLocalKillConfirm(1, 3, { reward: 2, cause: "ram" });
      expect(AudioManager.playSfx).toHaveBeenCalledWith(
        "killConfirm",
        undefined,
        { rate: 1.16 },
      );
    });

    it("pulses BGM low-pass on heavy local hit taken only", () => {
      orch.triggerLocalHitTaken(0.25, false, 1, 0);
      expect(AudioManager.pulseMusicLowPass).not.toHaveBeenCalled();

      orch.triggerLocalHitTaken(0.6, true, 1, 0);
      expect(AudioManager.pulseMusicLowPass).toHaveBeenCalledWith(Math.round(CONFIG.ramming.fx.hitLowPassMs * 0.6));
      orch.triggerLocalHitTaken(1, true, 1, 0);
      expect(AudioManager.pulseMusicLowPass).toHaveBeenCalledWith(
        CONFIG.ramming.fx.hitLowPassMs,
      );
    });
  });
});
