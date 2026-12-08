// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import { canExecuteCoyoteHop } from "../../src/orchestration/cartOrchestration.js";
import { CONFIG } from "../../src/config.js";

describe("INPUT-COYOTE-1: 100ms Coyote Time hop forgiveness", () => {
  it("configures CONFIG.cart.hop.coyoteMs to 100ms", () => {
    expect(CONFIG.cart.hop.coyoteMs).toBe(100);
  });

  it("allows direct grounded hops regardless of coyote state", () => {
    expect(
      canExecuteCoyoteHop({
        isGrounded: true,
        nowMs: 5000,
        lastGroundedAtMs: 0,
        coyoteMs: 100,
        vy: 0,
        hoppedSinceGrounded: true,
      }),
    ).toBe(true);
  });

  it("allows exactly one coyote hop within 100ms of rolling off a ledge", () => {
    expect(
      canExecuteCoyoteHop({
        isGrounded: false,
        nowMs: 1085,
        lastGroundedAtMs: 1000,
        coyoteMs: 100,
        vy: -1.4,
        hoppedSinceGrounded: false,
      }),
    ).toBe(true);

    // Exact boundary (100ms) still permitted
    expect(
      canExecuteCoyoteHop({
        isGrounded: false,
        nowMs: 1100,
        lastGroundedAtMs: 1000,
        coyoteMs: 100,
        vy: 0,
        hoppedSinceGrounded: false,
      }),
    ).toBe(true);

    // Past 100ms denied
    expect(
      canExecuteCoyoteHop({
        isGrounded: false,
        nowMs: 1101,
        lastGroundedAtMs: 1000,
        coyoteMs: 100,
        vy: -2.0,
        hoppedSinceGrounded: false,
      }),
    ).toBe(false);
  });

  it("blocks double-hops, rising mid-air presses, and spawn-booth drop-ins", () => {
    // Already hopped since last grounded -> no chain-hop
    expect(
      canExecuteCoyoteHop({
        isGrounded: false,
        nowMs: 1040,
        lastGroundedAtMs: 1000,
        coyoteMs: 100,
        vy: -0.2,
        hoppedSinceGrounded: true,
      }),
    ).toBe(false);

    // Rising upward -> no mid-air jump
    expect(
      canExecuteCoyoteHop({
        isGrounded: false,
        nowMs: 1040,
        lastGroundedAtMs: 1000,
        coyoteMs: 100,
        vy: 1.2,
        hoppedSinceGrounded: false,
      }),
    ).toBe(false);

    // Unset lastGroundedAtMs (post-respawn / spawn booth drop-in) -> denied
    expect(
      canExecuteCoyoteHop({
        isGrounded: false,
        nowMs: 1040,
        lastGroundedAtMs: 0,
        coyoteMs: 100,
        vy: -1.0,
        hoppedSinceGrounded: false,
      }),
    ).toBe(false);
  });
});
