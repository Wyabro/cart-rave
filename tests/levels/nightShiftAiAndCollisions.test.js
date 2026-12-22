import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { getNightShiftBlockoutHazards } from "../../src/levels/rooftop.js";
import {
  applyBoxKeepOutAvoidance,
  boostSegmentExitsSquareArena,
  boxKeepOutTangentEscape,
  clampSquareArenaAiTarget,
  computeWallKeepOutBounce,
  findElevationWaypointForTarget,
  findRouteAcLauncherForTarget,
  getEdgeVictimBias,
  isNpcNearHazardEdge,
  isOnPodiumHighGround,
  isSquareArenaActive,
  resolveWallKeepOutDeltaV,
  isOverRaisedStage,
  routeAroundAcLauncher,
  routeAroundBlockingBox,
  setLevelHazards,
  squareArenaSecondsToEdge,
} from "../../src/simulation.js";

afterEach(() => {
  setLevelHazards(null);
});

describe("Night Shift square-arena AI & obstacle physics", () => {
  it("activates square-arena mode with box keep-outs for plinths only", () => {
    const hazards = getNightShiftBlockoutHazards();
    setLevelHazards(hazards);

    expect(isSquareArenaActive()).toBe(true);
    expect(hazards.arenaHalf).toBe(36);
    expect(hazards.boxKeepOuts).toHaveLength(2);
    for (const x of [-29.7, 29.7]) {
      for (const z of [-29.7, 29.7]) {
        expect(computeWallKeepOutBounce(x, z, 5, 5, 0.8)).toBeNull();
      }
    }
  });

  it("clamps targets inside the safe square roof and pushes them out of solid plinths", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Outer edge clamp
    const rim = clampSquareArenaAiTarget(40, -40, false);
    expect(Math.abs(rim.x)).toBeLessThanOrEqual(31);
    expect(Math.abs(rim.z)).toBeLessThanOrEqual(31);

    // Inside west plinth (x=-23, z=0, hx=5, hz=5) → pushed outside
    const pushed = clampSquareArenaAiTarget(-23, 0, false);
    const insidePlinth = Math.abs(pushed.x - -23) < 5 && Math.abs(pushed.z) < 5;
    expect(insidePlinth).toBe(false);

    // allowHighRoof keeps chase target on the elevated deck
    const highRoof = clampSquareArenaAiTarget(-23, 0, false, { allowHighRoof: true });
    expect(highRoof).toEqual({ x: -23, z: 0 });
  });

  it("steers ground carts around plinths but ignores plinths when elevated on the high roof", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Ground cart heading straight into west plinth face at x=-19.5
    const groundDir = new THREE.Vector3(-1, 0, 0);
    applyBoxKeepOutAvoidance(-17, 1.0, 0.8, groundDir, -30, 4);
    expect(groundDir.x).toBeGreaterThan(-0.95);
    expect(Math.abs(groundDir.z)).toBeGreaterThan(0.1);

    // Elevated cart on the high roof (y=4.1 > maxY=3.1) is unaffected
    const highDir = new THREE.Vector3(-1, 0, 0);
    applyBoxKeepOutAvoidance(-20, 0, 4.1, highDir, -25, 0);
    expect(highDir.x).toBeCloseTo(-1, 5);
    expect(highDir.z).toBeCloseTo(0, 5);
  });

  it("applies wall keep-out bounce against plinths on the ground, never on top of the high roof", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(computeWallKeepOutBounce(-17.4, 0, -5, 0, 0.8)).toBeNull();
    const groundBounce = computeWallKeepOutBounce(-18.9, 0, -5, 0, 0.8);
    expect(groundBounce).not.toBeNull();
    expect(groundBounce.outX).toBeGreaterThan(0.9);
    expect(groundBounce.isBox).toBe(true);
    const dv = resolveWallKeepOutDeltaV(-6, 0, groundBounce, 1 / 60);
    expect(dv.dvx).toBeGreaterThan(2.5);

    const roofBounce = computeWallKeepOutBounce(-23, 0, 0, 0, 4.1);
    expect(roofBounce).toBeNull();
  });

  it("proactively routes ground bots around a blocking stage plinth corner", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Ground bot on inner side of west plinth chasing a target behind it
    const waypoint = routeAroundBlockingBox(-10, 2, -32, 2, 0.8);
    expect(waypoint).not.toBeNull();
    expect(Math.abs(waypoint.z)).toBeGreaterThan(6);

    // Clear path needs no detour
    expect(routeAroundBlockingBox(0, -10, 0, 10, 0.8)).toBeNull();
    // Elevated bot on the high roof is not blocked by its own plinth
    expect(routeAroundBlockingBox(-20, 0, -26, 0, 4.1)).toBeNull();
  });

  it("denies unsafe boosts off the square roof or through solid plinths", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Safe open mid-roof boost
    expect(boostSegmentExitsSquareArena(0, -10, 0, -2, 0.8)).toBe(false);
    // Boost off the north edge
    expect(boostSegmentExitsSquareArena(0, 30, 0, 37, 0.8)).toBe(true);
    // Ground boost straight through west plinth (x=-23 ± 5)
    expect(boostSegmentExitsSquareArena(-14, 0, -26, 0, 0.8)).toBe(true);
    // Elevated boost across the west high roof (y=4.1 > maxY) is clear
    expect(boostSegmentExitsSquareArena(-20, 0, -26, 0, 4.1)).toBe(false);
  });

  it("reports edge victim bias, near-hazard edge, and seconds-to-edge on all four roof sides", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(getEdgeVictimBias(0, 0)).toBe(0);
    expect(getEdgeVictimBias(34.5, 0)).toBeGreaterThan(0.5);
    expect(getEdgeVictimBias(0, -35)).toBeGreaterThan(0.7);

    expect(isNpcNearHazardEdge(0, 0, 3.2)).toBe(false);
    expect(isNpcNearHazardEdge(34, 0, 3.2)).toBe(true);
    expect(isNpcNearHazardEdge(0, -34, 3.2)).toBe(true);

    expect(squareArenaSecondsToEdge(30, 0, 12, 0, 36)).toBeCloseTo(0.5, 5);
    expect(squareArenaSecondsToEdge(0, -30, 0, -20, 36)).toBeCloseTo(0.3, 5);
    expect(squareArenaSecondsToEdge(0, 0, 0, 0, 36)).toBe(Infinity);
  });

  it("picks the matching route AC launcher for elevated targets and tangent-escapes plinths", () => {
    const hazards = getNightShiftBlockoutHazards();
    setLevelHazards(hazards);

    expect(findRouteAcLauncherForTarget(-23, 1)?.id).toBe("west-route");
    expect(findRouteAcLauncherForTarget(23, -2)?.id).toBe("east-route");

    const westPlinth = hazards.boxKeepOuts[0];
    const esc = boxKeepOutTangentEscape(-16, 1, westPlinth, -25, 10);
    expect(esc.z).toBeGreaterThan(0.5);
  });

  it("credits HIGH GROUND on raised Night Shift stages only when elevated (y >= 2.8)", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    expect(isOnPodiumHighGround(-23, 0, 3.4)).toBe(true);
    expect(isOnPodiumHighGround(23, 2, 3.4)).toBe(true);
    expect(isOnPodiumHighGround(-23, 0, 0.7)).toBe(false);
    expect(isOnPodiumHighGround(0, 0, 3.4)).toBe(false);
  });

  it("routes bots up the closer stage ramp or route AC launcher for elevated targets", () => {
    setLevelHazards(getNightShiftBlockoutHazards());

    // Near the west ramp toe (+z): pick the ramp approach rather than the north-west vent.
    const nearWestRamp = findElevationWaypointForTarget(-22, 26, -23, 0);
    expect(nearWestRamp?.kind).toBe("ramp");

    // Already on the west ramp lane: climb straight toward the crest.
    const onWestRamp = findElevationWaypointForTarget(-23, 14, -23, 0);
    expect(onWestRamp?.kind).toBe("ramp");
    expect(onWestRamp?.z).toBeLessThan(6);

    // Near the west route AC launcher (-13, -23): pick the launcher.
    const nearWestVent = findElevationWaypointForTarget(-12, -21, -23, 0);
    expect(nearWestVent?.kind).toBe("launcher");
    expect(nearWestVent?.x).toBe(-13);
    expect(nearWestVent?.z).toBe(-23);

    // On the wall side of the west ramp (-33, 21): return to the straight approach.
    const nearWestWallEntry = findElevationWaypointForTarget(-33, 21, -23, 0);
    expect(nearWestWallEntry?.kind).toBe("ramp");
    expect(nearWestWallEntry?.x).toBe(-23);

    // On the wall side of the east ramp (33, -21): return to the straight approach.
    const nearEastWallEntry = findElevationWaypointForTarget(33, -21, 23, 0);
    expect(nearEastWallEntry?.kind).toBe("ramp");
    expect(nearEastWallEntry?.x).toBe(23);
  });

  it("drives beside a launch grille unless the target is standing on it", () => {
    setLevelHazards(getNightShiftBlockoutHazards());
    const beside = routeAroundAcLauncher(0, 14, 1, -20);
    expect(Math.max(Math.abs(beside.x), Math.abs(beside.z))).toBeGreaterThan(2.5);
    // Passes on the side the target line already favors.
    expect(beside.x).toBeGreaterThan(0);
    expect(routeAroundAcLauncher(0, 14, 0, 0)).toBeNull();
    expect(routeAroundAcLauncher(20, 14, 20, -20)).toBeNull();
    // Already past it.
    expect(routeAroundAcLauncher(0, -4, 0, -20)).toBeNull();
  });

  it("separates a cart on a stage from one flying over the deck", () => {
    const hazards = getNightShiftBlockoutHazards();
    setLevelHazards(hazards);
    expect(isOverRaisedStage(-23, 0)).toBe(true);
    const ramp = hazards.stageRamps[0];
    expect(isOverRaisedStage(ramp.x, (ramp.toeZ + ramp.crestZ) / 2)).toBe(true);
    expect(isOverRaisedStage(0, 0)).toBe(false);
  });
});
