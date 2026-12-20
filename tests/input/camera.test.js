// Chase, extreme launches, respawn handoff and cinematic warm-up.

import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { punchBoostCamera, beginCinematicPodium, endCinematicCountdown, beginDeathCamera, updateDeathCamera, endDeathCamera, initCameraFollow, updateCamera, getCinematicCountdownWarmupPose, shouldLimitCameraPitch } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";

it.each([30, 60, 144])("separates charge, boost and steady framing at %i Hz", hz => {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  const cart = { isChargingBoost: true, boostChargeStartedAtMs: 100, body: { linvel: () => new Vector3() } };
  const tick = (steady = false) => updateCamera(cam, cart, 1 / hz, new Vector3(), new Quaternion(),
    null, steady, false, { now: 1700 });
  for (let i = 0; i < hz; i++) tick();
  expect(cam.fov).toBeCloseTo(52.5, 1);
  cart.isChargingBoost = false;
  for (const [strength, peak] of [[1, 2.9], [0, 1.25], [1.2, 3.23]]) {
    const start = cam.fov;
    const distance = cam.position.z;
    punchBoostCamera(cam, strength);
    let max = 0;
    for (let i = 0; i < hz; i++) {
      const previous = cam.fov;
      tick();
      const state = cam.userData.followState;
      if (!i) {
        expect(cam.fov - start).toBeLessThan(1);
        expect(cam.position.z - distance).toBeLessThan(0.04);
      }
      expect(Math.abs(cam.fov - previous) * hz).toBeLessThan(43);
      max = Math.max(max, state.boostFovPunch);
    }
    expect(max).toBeCloseTo(peak, 2);
    expect(cam.fov).toBeCloseTo(55);
    expect(cam.position.z).toBeCloseTo(distance);
  }
  tick(true);
  punchBoostCamera(cam, 1);
  tick(true);
  expect(cam.userData.followState.boostKick).toBe(0);
});

it.each([30, 60, 144])("eases the active pullback on both edges at %i Hz", hz => {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  const cart = { ramBoostActiveUntilMs: 0 };
  const tick = () => updateCamera(cam, cart, 1 / hz, new Vector3(), new Quaternion(),
    null, false, false, { now: 100 });
  tick();
  const state = cam.userData.followState;
  cart.ramBoostActiveUntilMs = 1000;
  tick();
  expect(state.boost).toBeLessThan(0.1);
  for (let i = 1; i < hz / 2; i++) tick();
  expect(state.boost).toBeCloseTo(1 - 8.5 * Math.exp(-7.5), 6);
  cart.ramBoostActiveUntilMs = 0;
  tick();
  expect(state.boost).toBeGreaterThan(0.95);
  for (let i = 1; i < hz; i++) tick();
  expect(state.boost).toBeCloseTo(0, 2);
});

it("clears podium framing when chase resumes before stage disposal", () => {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  beginCinematicPodium(cam, new Vector3());
  cam.setViewOffset(1600, 900, 200, 0, 1600, 900);
  endCinematicCountdown(cam);
  expect(cam.view.enabled).toBe(false);
});

it.each([30, 60, 120])("keeps a tumbling cart framed and returns behind it at %i Hz", hz => {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  const position = new Vector3();
  const rotation = new Quaternion();
  const velocity = new Vector3();
  const cart = { body: { linvel: () => velocity } };
  const tick = () => {
    position.addScaledVector(velocity, 1 / hz);
    updateCamera(cam, cart, 1 / hz, position, rotation);
    cam.updateMatrixWorld();
  };
  for (let i = 0; i < hz; i++) tick();
  velocity.x = 125;
  for (let i = 0; i < hz / 2; i++) {
    rotation.setFromAxisAngle(new Vector3(1, 0, 0), i * 14 / hz);
    tick();
    const screen = position.clone().project(cam);
    expect(Math.abs(screen.x)).toBeLessThan(0.3);
    expect(Math.abs(screen.y)).toBeLessThan(0.65);
    expect(cam.position.y).toBeGreaterThan(3);
  }
  velocity.set(0, 0, 0);
  rotation.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  for (let i = 0; i < 1.2 * hz; i++) {
    const before = cam.quaternion.clone();
    tick();
    expect(before.angleTo(cam.quaternion)).toBeLessThan(10 / hz);
    expect(cam.position.distanceTo(position)).toBeGreaterThan(7);
  }
  expect(cam.position.z).toBeCloseTo(-CONFIG.camera.baseDistance, 1);
});

it.each([30, 60, 120])("keeps the Cart Rave floor in view during a slow nose-up collision at %i Hz", hz => {
  const cam = new PerspectiveCamera();
  initCameraFollow(cam, CONFIG.camera);
  const pos = new Vector3(11, .38, -11);
  const rot = new Quaternion();
  const right = new Vector3(1, 0, 0);
  const cart = { slotIndex: 0, body: { linvel: () => ({ x: 4, z: 0 }) } };
  cam.userData.followState.reset = true;
  for (let i = 0; i <= 2 * hz; i++) {
    rot.setFromAxisAngle(right, Math.sin(Math.min(i / hz, 1) * Math.PI) * Math.PI / 2);
    updateCamera(cam, cart, 1 / hz, pos, rot, null, false, shouldLimitCameraPitch("classicRecord"));
    expect(cam.position.y - pos.y).toBeGreaterThan(2);
  }
  expect(cam.position.y).toBeCloseTo(pos.y + CONFIG.camera.baseHeight, 2);
  expect(shouldLimitCameraPitch("zanzibar")).toBe(true);
  expect(shouldLimitCameraPitch("backrooms")).toBe(false);
});

it("keeps Sundial's chase point above the ramp without changing shallow slopes", () => {
  const camera = new PerspectiveCamera();
  const baseline = new PerspectiveCamera();
  for (const c of [camera, baseline]) initCameraFollow(c, CONFIG.camera);
  const pos = new Vector3(0, 1.5, 0);
  const rot = new Quaternion();
  for (let i = 0; i < 180; i++) {
    rot.setFromAxisAngle(new Vector3(1, 0, 0), Math.min(i / 120, 0.75));
    updateCamera(camera, null, 1 / 60, pos, rot, null, false, true);
    updateCamera(baseline, null, 1 / 60, pos, rot);
    if (i <= 20) expect(camera.position.equals(baseline.position)).toBe(true);
    if (i > 30) expect(camera.position.y - pos.y).toBeGreaterThan(2);
  }
  expect(baseline.position.y).toBeGreaterThan(pos.y);
  expect(camera.position.y).toBeGreaterThan(baseline.position.y);
});

it("leaves Steady Camera unchanged on Sundial during a roll", () => {
  const normal = new PerspectiveCamera();
  const sundial = new PerspectiveCamera();
  for (const c of [normal, sundial]) initCameraFollow(c, CONFIG.camera);
  for (let i = 0; i < 100; i++) {
    const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), i / 20);
    const pos = new Vector3(i / 10, 0, 0);
    updateCamera(normal, null, 1 / 60, pos, rot, null, true);
    updateCamera(sundial, null, 1 / 60, pos, rot, null, true, true);
    expect(sundial.position.equals(normal.position)).toBe(true);
    expect(sundial.quaternion.equals(normal.quaternion)).toBe(true);
  }
});

it("keeps the steady view level through banked circles without changing the cart pose", () => {
  const cam = new PerspectiveCamera();
  initCameraFollow(cam, CONFIG.camera);
  const up = new Vector3(0, 1, 0);
  const right = new Vector3(1, 0, 0);
  const bank = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.45);
  for (let i = 0; i < 360; i++) {
    const yaw = i / 20;
    const rot = new Quaternion().setFromAxisAngle(up, yaw).multiply(bank);
    const before = rot.clone();
    updateCamera(cam, null, 1 / 60, new Vector3(6 * Math.cos(yaw), 0, -6 * Math.sin(yaw)), rot, null, true);
    expect(rot.equals(before)).toBe(true);
    if (i > 100) {
      expect(Math.abs(right.clone().applyQuaternion(cam.quaternion).y)).toBeLessThan(0.001);
      expect(cam.position.y).toBeCloseTo(CONFIG.camera.baseHeight + 2.5, 2);
    }
  }
});

it("widens the chase view at nitro speed and stays above the rim during a vertical fall", () => {
  const normal = new PerspectiveCamera();
  const moving = new PerspectiveCamera();
  for (const cam of [normal, moving]) initCameraFollow(cam, CONFIG.camera);
  const cart = { body: { linvel: () => ({ x: 0, y: -55, z: -27 }) } };
  for (let i = 0; i < 30; i++) updateCamera(moving, cart, 1 / 60, new Vector3(), new Quaternion());
  expect(moving.fov - normal.fov).toBeGreaterThan(4);
  for (let i = 0; i < 30; i++) {
    const position = new Vector3(0, -i * 55 / 60, -i * 27 / 60);
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), i / 50);
    updateCamera(normal, null, 1 / 60, position, rotation);
    updateCamera(moving, cart, 1 / 60, position, rotation, null, false, false, { floorY: 0 });
    expect(moving.position.y).toBeGreaterThanOrEqual(2.6);
    expect(moving.position.z).toBeGreaterThan(normal.position.z);
    expect(moving.quaternion.length()).toBeCloseTo(1);
  }
  expect(moving.fov - normal.fov).toBeLessThan(1);
});

it.each([30, 60, 120])("keeps the falling cart and its explosion framed at %i Hz", hz => {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  const q = new Quaternion();
  const pos = new Vector3(-22, 0, -28);
  const ctx = { arena: "slickrockDivide", floorY: 0 };
  const cart = { body: { linvel: () => ({ x: -8, y: -31, z: 1 }) } };
  for (let i = 0; i <= 2 * hz; i++) {
    const t = i / hz;
    pos.set(-22 - 8 * t, -15.5 * t * t, -28 + t);
    q.setFromAxisAngle(new Vector3(1, 0, 0), t * 10);
    const before = cam.quaternion.clone();
    updateCamera(cam, cart, 1 / hz, pos, q, null, false, false, ctx);
    if (i) expect(before.angleTo(cam.quaternion)).toBeLessThan(.6);
    if (pos.y < -6) {
      cam.updateMatrixWorld();
      const center = pos.clone().project(cam);
      expect(Math.max(Math.abs(center.x), Math.abs(center.y))).toBeLessThan(.25);
      expect(center.z).toBeLessThan(1);
    }
  }
  expect(cam.position.distanceTo(pos)).toBeLessThan(12);
  beginDeathCamera(cam, pos, null, 1000);
  updateDeathCamera(cam, .22, 1220);
  expect(cam.userData.followState.aim.distanceTo(pos)).toBeLessThan(.01);
  updateDeathCamera(cam, 0, 1960);
  expect(cam.position.y).toBeGreaterThan(3);
  endDeathCamera(cam);
  for (let i = 0; i < hz; i++) {
    updateCamera(cam, cart, 1 / hz, new Vector3(21, 2, 0), new Quaternion(), null, false, false, ctx);
    expect(cam.position.y).toBeGreaterThan(0);
  }
  expect(cam.userData.followState.fall).toBeNull();
});

it.each([
  ["classicRecord", 1, 0, null],
  ["backrooms", 23, 20, null],
  ["zanzibar", -40, 0, -6],
])("protects the %s shaft or waterline with a steady horizon", (arena, x, z, waterY) => {
  const cam = new PerspectiveCamera(65, 9 / 16);
  initCameraFollow(cam, CONFIG.camera);
  const ctx = { arena, floorY: 0, centerRadius: 3.63, waterY,
    holes: { squareHoles: [{ x: 20, z: 20 }], squareHalf: 4.25 } };
  for (let i = 0; i < 50; i++) {
    const p = new Vector3(x, -i / 2, z);
    updateCamera(cam, null, 1 / 60, p, new Quaternion(), null, true, false, ctx);
    expect(cam.quaternion.length()).toBeCloseTo(1);
    expect(cam.userData.followState.roll).toBe(0);
    if (waterY != null) expect(cam.position.y).toBeGreaterThan(waterY);
    if (cam.position.y < 0 && arena === "classicRecord") expect(Math.hypot(cam.position.x, cam.position.z)).toBeLessThan(3.63);
    if (cam.position.y < 0 && arena === "backrooms") expect(Math.max(Math.abs(cam.position.x - 20), Math.abs(cam.position.z - 20))).toBeLessThan(4.25);
  }
});

it("clears the shaft before crossing the floor on an early guest respawn", () => {
  const cam = new PerspectiveCamera(55, 16 / 9);
  initCameraFollow(cam, CONFIG.camera);
  const ctx = { arena: "classicRecord", centerRadius: 3.63, floorY: 0 };
  const q = new Quaternion();
  const p = new Vector3(0, -48, 0);
  updateCamera(cam, null, 1 / 60, p, q, null, false, false, ctx);
  beginDeathCamera(cam, p);
  updateDeathCamera(cam, .1);
  endDeathCamera(cam);
  expect(cam.position.y).toBeLessThan(-30);
  for (let i = 0; i < 60; i++) {
    updateCamera(cam, null, 1 / 60, new Vector3(21, 1, 0), q, null, false, false, ctx);
    if (cam.position.y < 0) expect(Math.hypot(cam.position.x, cam.position.z)).toBeLessThan(3.63);
  }
  // The lens can still move by 15 mm at idle. The follow anchor must settle.
  expect(cam.userData.followState.anchor.x).toBeCloseTo(21);
  expect(Math.abs(cam.position.x - 21)).toBeLessThanOrEqual(.015);
  expect(cam.userData.followState.transition).toBeNull();
});

it("drops the launch direction on respawn even while the hold is active", () => {
  const cam = new PerspectiveCamera();
  initCameraFollow(cam, CONFIG.camera);
  const cart = { body: { linvel: () => ({ x: 120, z: 0 }) } };
  updateCamera(cam, cart, 1 / 60, new Vector3(2, 0, 0), new Quaternion());
  beginDeathCamera(cam, new Vector3(2, -10, 0), -6);
  endDeathCamera(cam);
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  for (let i = 0; i < 30; i++) updateCamera(cam, null, 1 / 60, new Vector3(), turn);
  expect(cam.position.x).toBeCloseTo(CONFIG.camera.baseDistance);
  expect(cam.position.z).toBeCloseTo(0, 1);
});

it("blends to a short respawn and resumes ordinary tracking after the blend", () => {
  const cam = new PerspectiveCamera();
  initCameraFollow(cam, CONFIG.camera);
  cam.position.set(25, -4, 0);
  beginDeathCamera(cam, new Vector3(25, -10, -3), -6);
  expect(cam.userData.deathState.lookTarget.y).toBe(-6);
  expect(cam.userData.deathState.driftEndPos.y).toBeGreaterThan(0);
  endDeathCamera(cam);
  updateCamera(cam, null, 1 / 60, new Vector3(), new Quaternion());
  expect(cam.position.x).toBeGreaterThan(24);
  for (let i = 0; i < 30; i++) updateCamera(cam, null, 1 / 60, new Vector3(), new Quaternion());
  expect(cam.position.x).toBeCloseTo(0, 1);
  expect(cam.position.z).toBeCloseTo(CONFIG.camera.baseDistance);
  expect(cam.userData.followState.transition).toBeNull();
  updateCamera(cam, null, 1 / 60, new Vector3(5, 0, 0), new Quaternion());
  expect(cam.position.x).toBeGreaterThan(0);
  expect(cam.position.x).toBeLessThan(5);
});

it("uses the interpolated local pose for chase on both host and guest", () => {
  // A raw body sample here moves at 60 Hz while the cart mesh moves every render.
  const boot = readFileSync(new URL("../../src/orchestration/gameBoot.js", import.meta.url), "utf8");
  const frame = boot.slice(boot.indexOf("frameCtx.physicsAlpha = physicsStep.alpha"), boot.indexOf("onVisualUpdate(frameCtx)"));
  expect(frame).toMatch(/prepareLocalCartDisplayPose\(\s*localCart, physicsStep\.alpha/);
  expect(frame).toContain("cameraCartPosition.copy(localCart._displayPos)");
  expect(frame).toContain("followCart(localCart, cameraCartPosition, localCart._displayQuat");
  expect(frame).not.toMatch(/localCart\.body\.(translation|rotation)\(/);
});

describe("getCinematicCountdownWarmupPose", () => {
  it("matches the default fly-over config (radius 28, height 14, lookAt y 1.5)", () => {
    const { position, lookAt } = getCinematicCountdownWarmupPose();
    expect(position.x).toBeCloseTo(28, 5);
    expect(position.y).toBeCloseTo(14, 5);
    expect(position.z).toBeCloseTo(0, 5);
    expect(lookAt.x).toBeCloseTo(0, 5);
    expect(lookAt.y).toBeCloseTo(1.5, 5);
    expect(lookAt.z).toBeCloseTo(0, 5);
  });

  it("honors per-arena overrides (Sundial's wider/higher orbit) the same way beginRoundFlyover does", () => {
    const { position } = getCinematicCountdownWarmupPose({ radius: 32.53, height: 16 });
    expect(position.x).toBeCloseTo(32.53, 2);
    expect(position.y).toBeCloseTo(16, 5);
    expect(position.z).toBeCloseTo(0, 5);
  });

  it("stays on the orbit circle at the configured radius regardless of startAngle", () => {
    const { position } = getCinematicCountdownWarmupPose({ startAngle: Math.PI / 3 });
    const radiusFromOrigin = Math.hypot(position.x, position.z);
    expect(radiusFromOrigin).toBeCloseTo(28, 5);
  });

  it("is pure — repeated calls return equal but distinct Vector3 instances", () => {
    const a = getCinematicCountdownWarmupPose();
    const b = getCinematicCountdownWarmupPose();
    expect(a.position).not.toBe(b.position);
    expect(a.position.equals(b.position)).toBe(true);
  });
});

// * CAM-OPEN-1: the solo opening hold. The pre-roll runs BEFORE syncRoundPhase
// * ("countdown"), which is a window nothing used to occupy — so both the cancel path and
// * the quit funnel need to invalidate it, and neither did. The camera work is a live
// * setTimeout inside a game_start handler, so these are source asserts; all four fail
// * against the pre-fix files.
describe("CAM-OPEN-1 solo fly-over pre-roll", () => {
  const cameraSrc = readFileSync(new URL("../../src/camera.js", import.meta.url), "utf8");
  // * BUNDLE-1 Lever B moved the game_start handlers out of main() into gameBoot.js.
  const mainSrc = readFileSync(new URL("../../src/orchestration/gameBoot.js", import.meta.url), "utf8");

  /**
   * Slice between two anchors, failing loudly if either moved — a missed indexOf
   * returns -1 and slice() would silently hand back a passage wide enough to match
   * anything.
   */
  function between(src, startAnchor, endAnchor) {
    const start = src.indexOf(startAnchor);
    const end = src.indexOf(endAnchor, start + 1);
    expect(start, `anchor not found: ${startAnchor}`).toBeGreaterThan(-1);
    expect(end, `anchor not found: ${endAnchor}`).toBeGreaterThan(start);
    return src.slice(start, end);
  }

  it("slows the opening orbit 15% without touching the podium orbit", () => {
    const cinematic = between(
      cameraSrc,
      "const DEFAULT_CINEMATIC_CONFIG",
      "* Allocates cinematic fly-over scratch state",
    );
    expect(cinematic).toMatch(/angularSpeed:\s*0\.51\b/);
    const podium = cameraSrc.slice(cameraSrc.indexOf("const DEFAULT_PODIUM_CONFIG"));
    expect(podium).not.toMatch(/angularSpeed:\s*0\.51\b/);
  });

  it("holds the arena before the countdown without lengthening the countdown", () => {
    expect(mainSrc).toMatch(/const SOLO_FLYOVER_PREROLL_MS = 2000;/);
    expect(mainSrc).toMatch(/\}, SOLO_FLYOVER_PREROLL_MS\);/);
    // * COUNTDOWN_MS is shared with the server's game_start arming timer — a pre-roll
    // * implemented by growing it would desync every MP client's digits.
    const shared = readFileSync(
      new URL("../../shared/roundConstants.js", import.meta.url),
      "utf8",
    );
    expect(shared).toMatch(/COUNTDOWN_MS\s*=\s*3600\b/);
  });

  it("cancel invalidates the solo defer and ends the cinematic unconditionally", () => {
    const cancel = between(
      mainSrc,
      "onCountdownCancelledRef = () => {",
      'syncRoundPhase("lobby");',
    );
    expect(cancel).toMatch(/soloCountdownDeferGen \+= 1;/);
    // * Outside the phase branch: during the pre-roll the camera is already cinematic
    // * while the phase is still pre-countdown.
    expect(cancel).toMatch(/CameraMod\.endCinematicCountdown\(camera\);/);
  });

  it("the quit funnel invalidates the solo defer too", () => {
    const reset = between(mainSrc, "resetRoundState: () => {", "hideEscOverlay:");
    expect(reset).toMatch(/soloCountdownDeferGen \+= 1;/);
    expect(reset).toMatch(/CameraMod\.endCinematicCountdown\(camera\);/);
  });
});

// * CAM-PT-MP-1: the same opening hold in multiplayer, driven by the server's absolute
// * game_start anchor instead of a local timer — every client holds to the same
// * wall-clock instant, so no client's countdown is delayed relative to its peers (that
// * would be the reverted c8df8fd). Source asserts for the same reason as CAM-OPEN-1:
// * the hold is a live setTimeout inside the game_start handler.
describe("CAM-PT-MP-1 multiplayer fly-over pre-roll", () => {
  // * BUNDLE-1 Lever B moved the game_start handlers out of main() into gameBoot.js.
  const mainSrc = readFileSync(new URL("../../src/orchestration/gameBoot.js", import.meta.url), "utf8");
  const netcodeSrc = readFileSync(new URL("../../src/netcode.js", import.meta.url), "utf8");
  const hudSrc = readFileSync(new URL("../../src/hud.js", import.meta.url), "utf8");
  const partySrc = readFileSync(new URL("../../party/index.ts", import.meta.url), "utf8");
  const sharedSrc = readFileSync(
    new URL("../../shared/roundConstants.js", import.meta.url),
    "utf8",
  );

  function between(src, startAnchor, endAnchor) {
    const start = src.indexOf(startAnchor);
    const end = src.indexOf(endAnchor, start + 1);
    expect(start, `anchor not found: ${startAnchor}`).toBeGreaterThan(-1);
    expect(end, `anchor not found: ${endAnchor}`).toBeGreaterThan(start);
    return src.slice(start, end);
  }

  const hostBranch = () => between(
    mainSrc,
    "hostMpCountdownDeferGen += 1;",
    "nonHostCountdownApplyGen += 1;",
  );
  const nonHostBranch = () => between(
    mainSrc,
    "nonHostCountdownApplyGen += 1;",
    // * MAIN-1 Lever D moved lastResultsOverlayKey into roundLifecycle; the game_start
    // * handler still ends immediately before the carts/labels section.
    "// --- Carts, labels, gameplay helpers ---",
  );

  it("adds the pre-roll as its own constant instead of growing the countdown", () => {
    expect(sharedSrc).toMatch(/FLYOVER_PREROLL_MS\s*=\s*2000\b/);
    // * COUNTDOWN_MS is shared with the client's digit cadence — absorbing the pre-roll
    // * into it would stretch 3-2-1 to ~5.6s instead of adding a hold before it.
    expect(sharedSrc).toMatch(/COUNTDOWN_MS\s*=\s*3600\b/);
  });

  it("the server pushes the shared anchor and widens the arm window by the same amount", () => {
    expect(partySrc).toMatch(
      /startsAtMs = this\.#serverNowMs\(\) \+ FLYOVER_PREROLL_MS \+ COUNTDOWN_MS;/,
    );
    // * The arm window gates aborts (#abortArmedCountdown) and the host-quality
    // * rebalance guard — leaving it at COUNTDOWN_MS would disarm mid-pre-roll.
    expect(partySrc).toMatch(/\}, FLYOVER_PREROLL_MS \+ COUNTDOWN_MS\);/);
    expect(partySrc).toMatch(/import \{ COUNTDOWN_MS, FLYOVER_PREROLL_MS \}/);
  });

  it("the host holds the arena when the anchor is further out than one countdown", () => {
    const host = hostBranch();
    expect(host).toMatch(/starts - now > CONFIG\.round\.countdownMs/);
    expect(host).toMatch(/beginRoundFlyover\(starts\);/);
    expect(host).toMatch(/HUD\.showReadyHold\(\);/);
    expect(host).toMatch(/hostMpHoldPending = true;/);
    // * Hands off at T−countdownMs, and still starts the countdown against the absolute
    // * server anchor — not a fresh local now + countdownMs.
    expect(host).toMatch(/startCountdown\(starts\);/);
    expect(host).toMatch(/starts - CONFIG\.round\.countdownMs - now/);
  });

  it("the non-host holds too, keeping its pending flag up until the hold fires", () => {
    const nonHost = nonHostBranch();
    expect(nonHost).toMatch(/startsAtLocalMs - now > CONFIG\.round\.countdownMs/);
    expect(nonHost).toMatch(/HUD\.showReadyHold\(\);/);
    expect(nonHost).toMatch(/beginRoundFlyover\(startsAtLocalMs\);/);
    expect(nonHost).toMatch(/startsAtLocalMs - CONFIG\.round\.countdownMs - now/);
    // * The pre-roll branch must NOT clear the flag at arm time — netcode reads it to
    // * route a mid-hold abort while local phase is still lobby.
    const holdBranch = between(
      nonHost,
      "startsAtLocalMs - now > CONFIG.round.countdownMs",
      "startsAtLocalMs - CONFIG.round.countdownMs - now",
    );
    const beforeTimeout = holdBranch.slice(0, holdBranch.indexOf("setTimeout("));
    expect(beforeTimeout).not.toMatch(/nonHostCountdownApplyPending = false;/);
    expect(holdBranch).toMatch(/nonHostCountdownApplyPending = false;/);
  });

  it("a cancel during the hold is not a no-op just because phase is still lobby", () => {
    const cancel = between(netcodeSrc, "if (type === MSG.countdownCancel) {", "maybeAutoReadyLobby();");
    expect(cancel).toMatch(/hasPendingNonHostCountdownApply\?\.\(\)/);
    expect(cancel).toMatch(/hasPendingHostMpHold\?\.\(\)/);
    // * Only flip phase when there was a countdown phase to flip.
    expect(cancel).toMatch(/if \(cancelPrevPhase === "countdown"\) GameState\.setRoundPhase\("lobby"\);/);
    expect(netcodeSrc).toMatch(/hasPendingHostMpHold: \(\) => false,/);
  });

  it("both cleanup funnels invalidate the MP holds", () => {
    const cancelRef = between(mainSrc, "onCountdownCancelledRef = () => {", 'syncRoundPhase("lobby");');
    expect(cancelRef).toMatch(/hostMpHoldPending = false;/);
    expect(cancelRef).toMatch(/nonHostCountdownApplyPending = false;/);
    const reset = between(mainSrc, "resetRoundState: () => {", "hideEscOverlay:");
    expect(reset).toMatch(/hostMpCountdownDeferGen \+= 1;/);
    expect(reset).toMatch(/hostMpHoldPending = false;/);
    expect(reset).toMatch(/nonHostCountdownApplyGen \+= 1;/);
    expect(reset).toMatch(/nonHostCountdownApplyPending = false;/);
  });

  it("the HUD status tick leaves the GET READY banner alone", () => {
    // * updateStatus's fallback branch runs every frame while phase is pre-countdown,
    // * which wiped the hold banner one tick after showReadyHold() set it.
    expect(hudSrc).toMatch(/\} else if \(_lastBannerKey !== "ready-hold"\) \{/);
  });
});
