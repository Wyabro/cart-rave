import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { setupSceneEnvironment, getArenaEnvironmentInputs } from "../src/scene.js";

describe("setupSceneEnvironment disposal (S11)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("disposes roomTarget render target idempotently on teardown and preserves gameplay probe for preview", () => {
    const tex1 = new THREE.Texture();
    const tex2 = new THREE.Texture();
    const target1 = { texture: tex1, dispose: vi.fn() };
    const target2 = { texture: tex2, dispose: vi.fn() };
    const targets = [target1, target2];

    vi.spyOn(THREE.PMREMGenerator.prototype, "compileEquirectangularShader").mockImplementation(() => {});
    vi.spyOn(THREE.PMREMGenerator.prototype, "fromScene").mockImplementation(
      () => /** @type {any} */ (targets.shift()),
    );
    vi.spyOn(THREE.PMREMGenerator.prototype, "dispose").mockImplementation(() => {});

    const renderer = /** @type {any} */ ({
      getContext: () => ({}),
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
    });

    const mainScene = new THREE.Scene();
    const mainEnv = setupSceneEnvironment(renderer, mainScene, { preview: false });
    expect(getArenaEnvironmentInputs().roomEnvTexture).toBe(tex1);

    // Preview teardown must dispose its roomTarget without clearing the gameplay roomEnvTexture.
    const previewScene = new THREE.Scene();
    const previewEnv = setupSceneEnvironment(renderer, previewScene, { preview: true });
    expect(getArenaEnvironmentInputs().roomEnvTexture).toBe(tex1);

    previewEnv.dispose();
    previewEnv.dispose(); // re-entrant safety
    expect(target2.dispose).toHaveBeenCalledOnce();
    expect(getArenaEnvironmentInputs().roomEnvTexture).toBe(tex1);

    // Gameplay teardown disposes roomTarget and clears roomEnvTexture idempotently.
    mainEnv.dispose();
    mainEnv.dispose();
    expect(target1.dispose).toHaveBeenCalledOnce();
    expect(getArenaEnvironmentInputs().roomEnvTexture).toBeNull();
  });
});
