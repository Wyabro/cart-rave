import * as THREE from "three";
import { CONFIG } from "../config.js";
import { getArenaEnvironmentInputs, isWebGpuRenderer } from "../scene.js";
import { getDebugParams } from "../utils/debugParams.js";
import { mark } from "../utils/perfSpans.js";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import { aimReflections, reflectionCapture } from "./arenaLighting.js";

// === ARENA-CAPTURED IBL ===
// RoomEnvironment is a neutral grey studio. In a neon arena that makes every glossy
// surface (carts, booths, props) reflect a room that is not there. Arenas listed in
// CONFIG.postFx.arenaEnvironment instead get a PMREM rendered from inside the arena
// itself after its shaders compile, so reflections carry the arena's own neon, haze and
// silhouettes. Arenas that author their own environment (Sundial) are left alone.

/** @type {THREE.RenderTarget | null} Current arena capture, owned by this module. */
let arenaEnvTarget = null;
const _arenaProbePosition = new THREE.Vector3();

/**
 * @param {THREE.Scene} scene
 * @param {THREE.Texture | null} roomEnvTexture
 * @returns {boolean} whether scene.environment is the room probe or our capture
 */
function sceneUsesModuleEnvironment(scene, roomEnvTexture) {
  const env = scene.environment;
  return env === roomEnvTexture || (arenaEnvTarget !== null && env === arenaEnvTarget.texture);
}

/** The arena last offered a capture, and the settings used if it got one. @type {{ level: string | null, cfg: any }} */
const arenaCapture = { level: null, cfg: null };

/**
 * Resolves the desired arena capture config for `levelId`, or `null` when arena IBL is
 * disabled by quality tier, debug ablation, or missing config.
 * @param {string | null | undefined} levelId
 */
function resolveWantedCapture(levelId) {
  const cfg = levelId ? CONFIG.postFx.arenaEnvironment?.[levelId] ?? reflectionCapture(levelId) : undefined;
  if (!cfg) return null;
  const { ablate } = getDebugParams();
  const wanted = getQualityKnobs().arenaEnvironment
    && !ablate.has("arenaenv")
    && !ablate.has("all");
  return wanted ? cfg : null;
}

/**
 * Restores the RoomEnvironment probe and frees the arena capture. Call right after a
 * level is disposed, before the next level saves `scene.environment` for its own restore.
 *
 * @param {THREE.Scene} scene
 */
export function releaseArenaEnvironment(scene) {
  const { roomEnvTexture, environmentIntensity, webgpuBackendModule } = getArenaEnvironmentInputs();
  if (!scene || !roomEnvTexture) return;
  webgpuBackendModule?.setArenaEnvironment(scene, null);
  arenaCapture.level = arenaCapture.cfg = null;
  if (sceneUsesModuleEnvironment(scene, roomEnvTexture)) {
    scene.environment = roomEnvTexture;
    scene.environmentIntensity = environmentIntensity;
  }
  // * A level that swapped in its own environment has already saved ours for its restore;
  // * only free the capture once nothing can point back at it.
  if (arenaEnvTarget && scene.environment !== arenaEnvTarget.texture) {
    arenaEnvTarget.dispose();
    arenaEnvTarget = null;
  }
}

/**
 * Renders the loaded arena into a PMREM from a probe above its centre and makes it the
 * scene environment. Run after the arena's programs have compiled: the capture renders
 * into a render target, so it shares the composer's program cache keys and links nothing.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @param {string | null | undefined} levelId
 * @returns {boolean} true when a capture was applied
 */
export function captureArenaEnvironment(renderer, scene, levelId) {
  const { roomEnvTexture, environmentIntensity, webgpuBackendModule } = getArenaEnvironmentInputs();
  if (!renderer || !scene || !roomEnvTexture) return false;
  if (!sceneUsesModuleEnvironment(scene, roomEnvTexture)) return false;
  const cfg = levelId ? CONFIG.postFx.arenaEnvironment?.[levelId] ?? reflectionCapture(levelId) : undefined;
  const wanted = Boolean(resolveWantedCapture(levelId));

  // * The capture itself is lit by the neutral probe, so repeat captures are identical.
  scene.environment = roomEnvTexture;
  scene.environmentIntensity = environmentIntensity;
  aimReflections(null);
  const reflects = cfg && reflectionCapture(levelId) === cfg;
  webgpuBackendModule?.setArenaEnvironment(scene, reflects ? roomEnvTexture : null);
  // The cart pass follows the arena pass with the same PMREM dimensions.
  // WebGPU bind groups from the first pass can still hold that texture.
  // Refill it in place. A different arena or a disabled probe releases it.
  const reuse = wanted && isWebGpuRenderer(renderer) && arenaCapture.level === levelId
    ? arenaEnvTarget : null;
  if (arenaEnvTarget && !reuse) {
    arenaEnvTarget.dispose();
    arenaEnvTarget = null;
  }
  arenaCapture.level = levelId ?? null;
  arenaCapture.cfg = null;
  if (!wanted || !cfg) return false;

  const generator = isWebGpuRenderer(renderer) && webgpuBackendModule
    ? webgpuBackendModule.createPmremGenerator(renderer)
    : new THREE.PMREMGenerator(renderer);
  const prevTarget = renderer.getRenderTarget();
  try {
    _arenaProbePosition.set(0, cfg.probeHeight, 0);
    arenaEnvTarget = mark("warm.arenaEnv", () =>
      generator.fromScene(scene, 0, 0.1, cfg.far, {
        position: _arenaProbePosition,
        ...(reuse && { renderTarget: /** @type {import("three/webgpu").CubeRenderTarget} */ (reuse) }),
      }),
    );
  } catch (err) {
    console.warn("[CartRave] arena environment capture failed:", err);
    reuse?.dispose();
    arenaEnvTarget = null;
  } finally {
    generator.dispose();
    renderer.setRenderTarget(prevTarget);
  }
  if (!arenaEnvTarget) return false;
  scene.environment = arenaEnvTarget.texture;
  scene.environmentIntensity = cfg.intensity;
  arenaCapture.cfg = cfg;
  if (reflects) {
    aimReflections(levelId, cfg.probeHeight);
    webgpuBackendModule?.setArenaEnvironment(scene, arenaEnvTarget.texture, cfg.intensity);
  }
  return true;
}

/**
 * Adds or drops the High and Ultra reflection capture after a live tier change.
 * Before the arena's own warm-up makes the first capture, this only lets
 * WebGPU materials compile with the capture's shader.
 * @param {THREE.WebGLRenderer} renderer @param {THREE.Scene} scene @param {string | null} levelId
 */
export function syncArenaCapture(renderer, scene, levelId) {
  if (!scene) return;
  const { roomEnvTexture, webgpuBackendModule } = getArenaEnvironmentInputs();
  const { level, cfg } = arenaCapture;
  if (!level) {
    if (reflectionCapture(levelId) && !CONFIG.postFx.arenaEnvironment?.[levelId ?? ""] && sceneUsesModuleEnvironment(scene, roomEnvTexture)) {
      webgpuBackendModule?.setArenaEnvironment(scene, roomEnvTexture);
    }
    return;
  }
  const wanted = resolveWantedCapture(level);
  if (wanted === cfg) return;
  captureArenaEnvironment(renderer, scene, level);
}
