import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { setQualityTier, getQualityTier } from "../../src/utils/qualityMode.js";

const roomEnvTexture = new THREE.Texture();
const environmentIntensity = 0.85;
/** @type {Array<{ texture: THREE.Texture, dispose: ReturnType<typeof vi.fn> }>} */
const createdTargets = [];

vi.mock("../../src/scene.js", () => ({
  getArenaEnvironmentInputs: () => ({
    roomEnvTexture,
    environmentIntensity,
    webgpuBackendModule: null,
  }),
  isWebGpuRenderer: () => false,
}));

describe("syncArenaCapture dynamic quality reconciliation (S15)", () => {
  /** @type {"low" | "medium" | "high" | "ultra"} */
  let prevTier = "high";
  /** @type {typeof import("../../src/graphics/arenaEnvironment.js")} */
  let arenaEnv;
  /** @type {ReturnType<typeof vi.spyOn>} */
  let fromSceneSpy;
  /** @type {ReturnType<typeof vi.spyOn>} */
  let disposeGenSpy;

  beforeEach(async () => {
    prevTier = getQualityTier();
    createdTargets.length = 0;
    fromSceneSpy = vi.spyOn(THREE.PMREMGenerator.prototype, "fromScene").mockImplementation(() => {
      const target = {
        texture: new THREE.Texture(),
        dispose: vi.fn(),
      };
      createdTargets.push(target);
      return /** @type {any} */ (target);
    });
    disposeGenSpy = vi.spyOn(THREE.PMREMGenerator.prototype, "dispose").mockImplementation(() => {});
    arenaEnv = await import("../../src/graphics/arenaEnvironment.js");
  });

  afterEach(() => {
    const scene = new THREE.Scene();
    scene.environment = roomEnvTexture;
    arenaEnv.releaseArenaEnvironment(scene);
    setQualityTier(prevTier);
    fromSceneSpy.mockRestore();
    disposeGenSpy.mockRestore();
  });

  it("ignores null scene without throwing", () => {
    const renderer = /** @type {any} */ ({
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
    });
    expect(() => arenaEnv.syncArenaCapture(renderer, /** @type {any} */ (null), "classicRecord")).not.toThrow();
  });

  it("releases captured arena PMREM back to roomEnvTexture on Low step-down and recaptures on High", () => {
    setQualityTier("high");
    const scene = new THREE.Scene();
    scene.environment = roomEnvTexture;
    const renderer = /** @type {any} */ ({
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
    });

    // Capture on High for an arena listed in CONFIG.postFx.arenaEnvironment.
    expect(arenaEnv.captureArenaEnvironment(renderer, scene, "classicRecord")).toBe(true);
    expect(createdTargets).toHaveLength(1);
    expect(scene.environment).toBe(createdTargets[0].texture);

    // Staying on Medium keeps the same config (no redundant recapture).
    setQualityTier("medium");
    arenaEnv.syncArenaCapture(renderer, scene, "classicRecord");
    expect(createdTargets).toHaveLength(1);
    expect(createdTargets[0].dispose).not.toHaveBeenCalled();

    // Stepping down to Low disables arenaEnvironment -> disposes capture and restores roomEnvTexture.
    setQualityTier("low");
    arenaEnv.syncArenaCapture(renderer, scene, "classicRecord");
    expect(createdTargets[0].dispose).toHaveBeenCalledOnce();
    expect(scene.environment).toBe(roomEnvTexture);
    expect(scene.environmentIntensity).toBe(environmentIntensity);

    // Stepping back up to High recaptures the arena environment.
    setQualityTier("high");
    arenaEnv.syncArenaCapture(renderer, scene, "classicRecord");
    expect(createdTargets).toHaveLength(2);
    expect(scene.environment).toBe(createdTargets[1].texture);
  });
});
